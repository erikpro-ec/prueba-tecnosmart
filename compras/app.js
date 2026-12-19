"use strict";
/* Compras a proveedores · Tecnosmart — app web (GitHub Pages) + servidor en Google Apps Script (compras/gas).
 * Las llaves de los proveedores viven SOLO en el servidor. Cada usuario entra con su correo @tecnosmart.com.ec
 * verificado (código de 7 dígitos) y una clave local que protege su pase en el equipo. */

// Proveedores que se descargan completos para buscar en el equipo (vía servidor)
const SNAP_CFG = {
  tecnomega: { nombre: "Tecnomega", via: "tm" },
  intcomex: { nombre: "Intcomex", via: "ix", pruebas: true }, // ambiente TEST de Intcomex: precios y stock no reales
  idc: { nombre: "IDC", via: "idc" },
  xpc: { nombre: "XPC", via: "xpc" },
  megamicro: { nombre: "Megamicro", via: "mm" }, // stock de su bodega de Quito
  jvglobal: { nombre: "JV Global", via: "jv" }, // JV Global Import (Contífico)
};
const K_VAULT = "ts_vault_v1", K_SESS = "ts_vault_sess", K_LOG = "ts_cx_log_v1", K_PROV = "ts_prov", K_ACT = "ts_last_activity";
const emailKey = (prov) => "ts_" + (prov === "tecnomega" ? "tm" : prov) + "_email";
const K_LEGACY = ["ts_cx_key", "ts_tm_token"]; // versiones anteriores guardaban llaves de proveedores en el equipo
const VAULT_ITER = 250000;
const cartKey = (prov) => (prov === "cartimex" ? "ts_cx_cart_v1" : "ts_" + prov + "_cart_v1");
const NOTA_MAX = 200;
const MIN_BUSQUEDA = 3;
const INACTIVIDAD_MS = 3 * 86400000; // la sesión queda abierta los 3 días que dura el acceso
const COPIAS_PEDIDOS = ["bodega@tecnosmart.com.ec", "erik@tecnosmart.com.ec"];
// Mismas listas que el servidor (compras/gas/Code.gs). En modo sin servidor se aplican solo en la app.
const AUTORIZADOS = ["angie", "sebastian", "asesor3", "asesor1", "carlos", "guillermo", "erik", "hmendoza", "jzurita",
  "jcruz", "contador", "jonathan", "miguel", "daniel", "ronny"];
const COMPRADORES = ["erik", "sebastian", "miguel", "jonathan", "carlos"];
const usuarioDe = (email) => String(email || "").toLowerCase().replace(/@tecnosmart\.com\.ec$/, "");
const RAW = "https://raw.githubusercontent.com/erikpro-ec/prueba-tecnosmart/main/compras/";
// Todos los proveedores entregan precios SIN IVA. Cartimex e IDC informan el % de IVA de cada producto;
// para Tecnomega e Intcomex se aplica 15 %, salvo los productos con IVA 0 % (generadores, paneles solares, baterías de litio…).
const SNAP_IVA = 15;
const IVA0_RX = /\b(GENERADOR|PANEL(ES)? SOLAR|PANEL FOTOVOLTAICO|FOTOVOLTAIC|MODULO SOLAR|BATERIA[S]?\b.*\bLITIO|LITIO|LIFEPO4|LI-ION)/;
const DESCUENTOS = { tecnomega: 5 }; // % de descuento comercial sobre el precio regular del proveedor
const PAGE = 50;

const $ = (s) => document.querySelector(s);
const money = (n) => "$" + (Number(n) || 0).toLocaleString("es-EC", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const state = { prov: "cartimex", tab: "todos", q: "", page: 1, cart: [], ident: null, perfil: null, local: {}, sending: false, hits: [], all: [], allPage: 1 };
const AUTH = { url: "", cargado: false }; // servidor (compras/auth-config.json)
const EMAIL_RX = /^[a-z0-9._%+-]+@tecnosmart\.com\.ec$/;
const SNAP = Object.fromEntries(Object.keys(SNAP_CFG).map((k) => [k, { items: null, actualizado: null, ambiente: null, loading: null }]));
const b64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

/* ---------- almacenamiento seguro ante bloqueos ---------- */
const store = {
  get(k, s = localStorage) { try { return s.getItem(k); } catch { return null; } },
  set(k, v, s = localStorage) { try { s.setItem(k, v); return true; } catch { return false; } },
  del(k, s = localStorage) { try { s.removeItem(k); } catch { /* nada */ } },
};

function el(tag, attrs = {}, ...children) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === "class") n.className = v;
    else if (k.startsWith("on")) n.addEventListener(k.slice(2), v);
    else n.setAttribute(k, v === true ? "" : v);
  }
  for (const c of children.flat()) if (c != null) n.append(c instanceof Node ? c : document.createTextNode(String(c)));
  return n;
}
function labelCells(table) {
  const heads = [...table.querySelectorAll("thead th")].map((th) => th.textContent.trim());
  table.querySelectorAll("tbody tr:not(.group)").forEach((tr) => {
    let i = 0;
    for (const td of tr.children) { const h = heads[i] || ""; if (h) td.dataset.label = h; else delete td.dataset.label; i += td.colSpan || 1; }
  });
}
function setMsg(node, text, kind = "") { node.textContent = text || ""; node.className = "msg" + (kind ? " " + kind : ""); }
function detailText(d) {
  if (!d) return "";
  if (typeof d === "string") return d;
  if (Array.isArray(d)) return d.map((x) => x.msg || JSON.stringify(x)).join("; ");
  if (typeof d === "object") return d.mensaje || d.message || JSON.stringify(d);
  return String(d);
}
const isSnap = (prov = state.prov) => prov in SNAP_CFG;
const cfg = () => SNAP_CFG[state.prov];
const round2 = (n) => Math.round(n * 100) / 100;

/* ---------- servidor (Google Apps Script) ---------- */
async function gas(body) {
  if (!AUTH.url) return localCall(body);
  if (!navigator.onLine) throw Object.assign(new Error("Sin conexión a internet: solo puede ver los pedidos armados."), { status: 0 });
  let r;
  try { r = await fetch(AUTH.url, { method: "POST", body: JSON.stringify({ ...body, t: state.ident && state.ident.token }) }); } // text/plain: sin preflight
  catch { throw Object.assign(new Error("No se pudo conectar con el servidor de Compras. Revise su internet."), { status: 0 }); }
  let d;
  try { d = await r.json(); } catch { throw Object.assign(new Error("Respuesta inválida del servidor de Compras."), { status: 502 }); }
  if (d && d.auth === false) { expireIdent(); throw Object.assign(new Error(d.error || "Su acceso venció."), { status: 401 }); }
  return d;
}

/* ---------- MODO SIN SERVIDOR (temporal): mientras no se publique el Apps Script ----------
 * Cartimex e IDC permiten llamadas desde este sitio; Tecnomega se lee de su copia cifrada (data/);
 * XPC necesita el servidor (su API es HTTP sin cifrar). Las llaves se guardan cifradas en la bóveda del equipo. */
async function localCall(b) {
  if (!navigator.onLine) throw Object.assign(new Error("Sin conexión a internet: solo puede ver los pedidos armados."), { status: 0 });
  const L = state.local || {};
  const falta = (n) => ({ ok: false, status: 401, error: `Falta ${n}. Use el botón 🔑 Llaves de proveedores.` });
  if (b.a === "perfil") return { ok: true, comprador: COMPRADORES.includes(usuarioDe(state.ident && state.ident.email)) };
  if (b.a === "cx") {
    if (!L.cx) return falta("la API key de Cartimex");
    const url = new URL("https://www.cartimex.com/api/v1" + b.path);
    for (const [k, v] of Object.entries(b.params || {})) url.searchParams.set(k, v);
    if (b.method === "POST" && b.path === "/ordenes" && !COMPRADORES.includes(usuarioDe(state.ident && state.ident.email)))
      return { ok: false, status: 403, error: "Su usuario no está autorizado para subir pedidos." };
    let r;
    try { r = await fetch(url, { method: b.method, cache: "no-store", referrerPolicy: "no-referrer", headers: { "X-API-Key": L.cx, ...(b.body ? { "Content-Type": "application/json" } : {}) }, body: b.body ? JSON.stringify(b.body) : undefined }); }
    catch { throw Object.assign(new Error("No se pudo conectar con Cartimex. Revise su internet."), { status: 0 }); }
    let data = {}; try { data = await r.json(); } catch { /* sin cuerpo */ }
    return { ok: r.ok, status: r.status, data };
  }
  if (b.a === "idc") {
    if (!L.idc) return falta("el token de IDC");
    const r = await fetch("https://infinytek.ec/api/productos_stock_pvp4/productos?limit=5000", { headers: { Authorization: L.idc }, cache: "no-store", referrerPolicy: "no-referrer" });
    if (!r.ok) return { ok: false, error: r.status === 403 || r.status === 401 ? "IDC rechazó el token. Revíselo en 🔑 Llaves." : "IDC respondió " + r.status };
    return { ok: true, items: await r.json() };
  }
  if (b.a === "tm") {
    if (!L.tm) return falta("el token de Tecnomega");
    let file = null;
    for (const u of [RAW + "data/tecnomega.enc.json", "data/tecnomega.enc.json"]) {
      try { const r = await fetch(u + "?t=" + Date.now(), { cache: "no-store" }); if (r.ok) { file = await r.json(); break; } } catch { /* siguiente */ }
    }
    if (!file) return { ok: false, error: "No se pudo descargar la copia de Tecnomega." };
    try { return { ok: true, items: await decryptCopia(file, L.tm), actualizado: file.actualizado }; }
    catch { return { ok: false, error: "El token de Tecnomega no abre su copia. Revíselo en 🔑 Llaves." }; }
  }
  if (b.a === "jv") return { ok: false, error: "JV Global necesita el servidor de Compras." };
  if (b.a === "mm") return { ok: false, error: "Megamicro necesita el servidor de Compras." };
  if (b.a === "ix") return { ok: false, error: "Intcomex necesita el servidor de Compras." };
  if (b.a === "xpc") return { ok: false, error: "XPC necesita el servidor de Compras (su API usa HTTP sin cifrar). Se activará al publicarlo." };
  return { ok: false, error: "Esta función necesita el servidor de Compras." };
}
async function decryptCopia(file, secret) {
  const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), "PBKDF2", false, ["deriveKey"]);
  const key = await crypto.subtle.deriveKey({ name: "PBKDF2", hash: "SHA-256", salt: b64(file.salt), iterations: file.iter },
    base, { name: "AES-GCM", length: 256 }, false, ["decrypt"]);
  let plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: b64(file.iv) }, key, b64(file.data));
  if (file.gzip) plain = await new Response(new Blob([plain]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
  return JSON.parse(new TextDecoder().decode(plain));
}

/* ---------- Cartimex (vía servidor) ---------- */
async function cx(method, path, { params, body } = {}) {
  const d = await gas({ a: "cx", method, path, params, body });
  if (d.ok) return d.data;
  const status = d.status || 500, data = d.data || {};
  if (status === 429) throw Object.assign(new Error("Demasiadas consultas a Cartimex en un minuto. Espere un momento."), { status });
  throw Object.assign(new Error(detailText(data.detail) || d.error || `Error ${status} de Cartimex`), { status, data });
}
function disp(stock, b) { return Number((stock && stock[b] && stock[b].disponible) || 0); }
function cxProducto(p) {
  const stock = p.stock || {};
  const precio = Number(p.precio_final ?? p.precio ?? 0);
  const iva = Number(p.iva_pct ?? 15);
  return {
    prov: "cartimex", codigo: p.codigo, nombre: p.nombre, marca: p.marca, categoria: p.categoria,
    encontrado: p.encontrado !== false, precio_lista: p.precio, promocion: p.promocion,
    precio: round2(precio), iva_pct: iva, precio_iva: round2(precio * (1 + iva / 100)),
    peso_kg: p.peso_kg, imagen: p.imagen, url: p.url,
    gye_mostrador: disp(stock, "mostrador_guayaquil"), gye_otras: disp(stock, "otras_guayaquil"),
    uio_mostrador: disp(stock, "mostrador_quito"), uio_otras: disp(stock, "otras_quito"),
  };
}

/* ---------- Tecnomega e IDC: inventario completo vía servidor; Intcomex pendiente ---------- */
const norm = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase();
const alnum = (s) => norm(s).replace(/[^A-Z0-9]/g, "");
function snapProducto(prov, x) {
  const num = typeof x.st === "number";
  const iva = x.iva ?? (IVA0_RX.test(norm(`${x.l || ""} ${x.n}`)) ? 0 : SNAP_IVA);
  const desc = DESCUENTOS[prov] || 0;
  const precio = round2(x.p * (1 - desc / 100));
  return {
    prov, codigo: x.c, pn: x.pn || "", sku: x.sku || "", nombre: x.n, marca: x.m || "", categoria: x.l || "",
    encontrado: true, precio, iva_pct: iva, iva_real: x.iva != null,
    precio_lista: desc ? round2(x.p) : undefined, desc_pct: desc || undefined,
    precio_iva: x.pi != null && !desc ? round2(x.pi) : round2(precio * (1 + iva / 100)),
    imagen: x.img || "", peso_kg: x.peso || undefined, garantia: x.gar || "",
    stock_n: num ? x.st : null, stock_txt: num ? String(x.st) : String(x.st || "—"),
    pocos: num ? x.st < 5 : String(x.st).includes("<"),
    _h: norm(`${x.n} ${x.c} ${x.sku || ""} ${x.pn || ""} ${x.l || ""} ${x.m || ""}`), _a: alnum(`${x.c} ${x.sku || ""} ${x.pn || ""} ${x.n}`),
  };
}
async function snapLoad(prov, force = false) {
  const S = SNAP[prov], c = SNAP_CFG[prov];
  if (c.pendiente) throw Object.assign(new Error(c.pendiente), { pendiente: true });
  if (S.items && !force) return S.items;
  if (S.loading && !force) return S.loading;
  S.loading = (async () => {
    const d = await gas({ a: c.via });
    if (!d.ok) throw new Error(d.error || `${c.nombre} no respondió. Intente más tarde.`);
    const rows = d.items || [];
    S.items = (prov === "idc" ? rows.map(idcFila) : rows).map((x) => snapProducto(prov, x)).filter((p) => p.precio > 0);
    S.actualizado = d.actualizado || new Date().toISOString(); S.ambiente = (d.ambiente ? d.ambiente !== "prod" : c.pruebas) ? "pruebas" : d.actualizado ? "copia" : "vivo";
    return S.items;
  })();
  try { return await S.loading; } finally { S.loading = null; }
}
function idcFila(x) {
  // IDC fija su precio como valor redondo (campo pvp4_con_iva) y su API lo "desglosa" en pvp4_neto = precio / 1,15.
  // Ese valor redondo es el precio del proveedor SIN IVA: se usa como precio y el IVA se suma aparte.
  // Productos exentos: IDC entrega neto = con_iva → IVA 0 %.
  const neto = Number(x.pvp4_neto) || 0, base = Number(x.pvp4_con_iva) || neto;
  return {
    c: String(x.codigo), n: String(x.nombre || ""), l: x.categoria || "", st: Number(x.stock_total) || 0,
    p: base, iva: neto > 0 && base / neto < 1.07 ? 0 : 15,
  };
}
const esPruebas = (prov) => !!(SNAP[prov] && SNAP[prov].ambiente === "pruebas");
function snapSearch(prov, q, soloStock = true) {
  const words = norm(q).split(/\s+/).filter(Boolean);
  const qa = alnum(q);
  // "Solo con stock": descarta los que el proveedor informa en 0 (Tecnomega solo informa rangos y no lista agotados)
  const hits = SNAP[prov].items.filter((p) => (!soloStock || p.stock_n == null || p.stock_n > 0) && words.every((w) => p._h.includes(w) || (alnum(w).length >= 3 && p._a.includes(alnum(w)))));
  const exact = (p) => (alnum(p.pn) === qa || alnum(p.codigo) === qa || alnum(p.sku) === qa ? 0 : 1);
  return hits.sort((a, b) => exact(a) - exact(b) || (b.stock_n ?? 0) - (a.stock_n ?? 0) || a.nombre.localeCompare(b.nombre));
}
function snapInfo(prov) {
  const S = SNAP[prov];
  if (!S.actualizado) return "";
  const d = new Date(S.actualizado);
  const mins = Math.round((Date.now() - d) / 60000);
  const when = d.toLocaleString("es-EC", { dateStyle: "short", timeStyle: "short" });
  if (S.ambiente === "pruebas") return `⚠ AMBIENTE DE PRUEBAS de ${SNAP_CFG[prov].nombre}: precios y stock NO reales · ${S.items.length} productos · datos del ${when}${mins > 90 ? " ⚠ hace más de " + Math.floor(mins / 60) + " h" : ""}`;
  if (S.ambiente === "vivo") return `Precios y stock en vivo · ${S.items.length} productos (consultado ${d.toLocaleTimeString("es-EC", { timeStyle: "short" })})`;
  const test = S.ambiente === "test" ? "⚠ AMBIENTE DE PRUEBAS de Intcomex: precios y stock NO reales · " : "";
  return `${test}Inventario actualizado ${when}${mins > 90 ? " ⚠ hace más de " + Math.floor(mins / 60) + " h" : ""} · ${S.items.length} productos`;
}

/* ---------- acceso: bóveda local cifrada (guarda solo el pase del usuario) ---------- */
const enc = new TextEncoder(), dec = new TextDecoder();
const toB64 = (u8) => btoa(String.fromCharCode(...new Uint8Array(u8)));
let vaultKey = null; // CryptoKey en memoria mientras está desbloqueado

async function deriveVaultKey(password, saltB64) {
  const base = await crypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey({ name: "PBKDF2", hash: "SHA-256", salt: b64(saltB64), iterations: VAULT_ITER },
    base, { name: "AES-GCM", length: 256 }, true, ["encrypt", "decrypt"]);
}
function readVault() { try { return JSON.parse(store.get(K_VAULT) || "null"); } catch { return null; } }
async function openVault(v, key) {
  if (!v.data) return {};
  const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: b64(v.iv) }, key, b64(v.data));
  return JSON.parse(dec.decode(plain));
}
async function saveVault() {
  const v = readVault();
  if (!vaultKey || !v) return;
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, vaultKey, enc.encode(JSON.stringify({ ident: state.ident, local: state.local })));
  store.set(K_VAULT, JSON.stringify({ v: 2, salt: v.salt, iv: toB64(iv), data: toB64(data) }));
}
async function rememberSession() { // la llave derivada vive solo en esta pestaña (se borra al cerrarla)
  try { store.set(K_SESS, toB64(await crypto.subtle.exportKey("raw", vaultKey))); } catch { /* sin sesión */ }
}
async function resumeSession() {
  const raw = store.get(K_SESS), v = readVault();
  if (!raw || !v) return false;
  if (inactivo()) { store.del(K_SESS); return false; }
  try {
    vaultKey = await crypto.subtle.importKey("raw", b64(raw), { name: "AES-GCM" }, true, ["encrypt", "decrypt"]);
    const dv = await openVault(v, vaultKey); state.ident = dv.ident || null; state.local = dv.local || {};
    return true;
  } catch { store.del(K_SESS); vaultKey = null; return false; }
}
function lock() { vaultKey = null; state.ident = null; state.perfil = null; state.local = {}; for (const k in SNAP) SNAP[k].items = null; store.del(K_SESS); store.del(K_SESS, sessionStorage); }

/* Bloqueo por inactividad (1 hora) */
function marcarActividad() { store.set(K_ACT, String(Date.now())); }
function inactivo() { const t = Number(store.get(K_ACT) || 0); return t > 0 && Date.now() - t > INACTIVIDAD_MS; }
["pointerdown", "keydown", "touchstart", "wheel"].forEach((ev) => window.addEventListener(ev, () => { if (vaultKey) marcarActividad(); }, { passive: true }));
setInterval(() => {
  if (vaultKey && inactivo()) { lock(); booted = false; show("#login"); prepLogin(); setMsg($("#loginMsg"), "Su sesión de 3 días terminó. Escriba su clave para continuar.", "error"); }
}, 30000);

function show(id) { for (const s of ["#login", "#identity", "#app"]) $(s).hidden = s !== id; }
function prepLogin() {
  const first = !readVault();
  $("#loginTitle").textContent = first ? "Crear clave de este equipo" : "Acceso";
  $("#loginHint").textContent = first
    ? "Primera vez en este equipo: cree una clave (mínimo 6 caracteres). La usará para desbloquear la app tras 1 hora sin uso. Luego verificará su correo de Tecnosmart."
    : "Escriba la clave de este equipo.";
  $("#password").value = ""; $("#password").focus();
}

$("#loginForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const pw = $("#password").value;
  const v = readVault();
  try {
    if (v) {
      const key = await deriveVaultKey(pw, v.salt);
      const d = await openVault(v, key).catch(() => null);
      if (!d) return setMsg($("#loginMsg"), "Clave incorrecta", "error");
      vaultKey = key; state.ident = d.ident || null; state.local = d.local || {};
    } else {
      if (pw.length < 6) return setMsg($("#loginMsg"), "Use una clave de al menos 6 caracteres.", "error");
      const salt = toB64(crypto.getRandomValues(new Uint8Array(16)));
      vaultKey = await deriveVaultKey(pw, salt);
      store.set(K_VAULT, JSON.stringify({ v: 2, salt, iv: "", data: "" }));
      await saveVault();
    }
    for (const k of K_LEGACY) { store.del(k); store.del(k, sessionStorage); } // llaves de proveedores ya no se guardan en equipos
    if (v && v.v === 1) await saveVault(); // bóveda antigua: se reescribe sin llaves de proveedores
    marcarActividad();
    setMsg($("#loginMsg"), "");
    await rememberSession();
    next();
  } catch { setMsg($("#loginMsg"), "Este navegador no permite cifrar datos (use Chrome, Edge, Safari o Firefox actualizados).", "error"); }
});
$("#forgetKey").addEventListener("click", () => {
  if (!confirm("¿Borrar de este equipo su acceso y su clave? Tendrá que verificar su correo de nuevo.")) return;
  lock(); store.del(K_VAULT); booted = false; show("#login"); prepLogin();
});
$("#logout").addEventListener("click", () => { lock(); booted = false; show("#login"); prepLogin(); });

async function next() {
  if (!vaultKey && !(await resumeSession())) { show("#login"); prepLogin(); return; }
  await loadAuthConfig();
  if (!identOk()) { prepIdentity(); return show("#identity"); }
  show("#app"); boot();
}

/* ---------- identificación por correo @tecnosmart.com.ec ---------- */
async function loadAuthConfig() {
  if (AUTH.cargado) return;
  try { const r = await fetch("auth-config.json?t=" + Date.now(), { cache: "no-store" }); if (r.ok) AUTH.url = ((await r.json()).url || "").trim(); } catch { /* sin config */ }
  if (!/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(AUTH.url)) AUTH.url = "";
  AUTH.cargado = true;
}
function identOk() {
  const i = state.ident;
  if (i && AUTH.url && i.local) return false; // al publicarse el servidor, se exige el código por correo
  return !!(i && i.nombre && i.apellido && EMAIL_RX.test(i.email || "") && i.token && i.exp > Date.now());
}
function expireIdent() {
  if (state.ident) { state.ident = { ...state.ident, token: "", exp: 0 }; saveVault(); }
  booted = false; prepIdentity(); show("#identity");
  setMsg($("#idMsg"), "Su acceso venció (dura 3 días) o fue revocado. Verifique su correo de nuevo.", "error");
}
async function authCall(body) {
  if (!AUTH.url) throw new Error("El servidor de Compras aún no está configurado. Avise a gerencia.");
  let r;
  try { r = await fetch(AUTH.url, { method: "POST", body: JSON.stringify(body) }); } // text/plain: sin preflight CORS
  catch { throw new Error("No se pudo conectar con el servidor de verificación. Revise su internet."); }
  return r.json();
}
let idTimer = null;
function prepIdentity() {
  const i = state.ident || {};
  $("#idNombre").value = i.nombre || ""; $("#idApellido").value = i.apellido || ""; $("#idEmail").value = i.email || "";
  $("#codeBox").hidden = true;
  setMsg($("#idMsg"), AUTH.url ? "" : "Modo sin servidor: por ahora se registra su nombre y correo sin código. La verificación por correo se activará al publicar el servidor.");
  $("#idSend").disabled = false;
  $("#idSend").textContent = AUTH.url ? "Enviar código" : "Continuar";
}
function startTimer(seg) {
  clearInterval(idTimer);
  const fin = Date.now() + seg * 1000;
  const tick = () => {
    const s = Math.max(0, Math.round((fin - Date.now()) / 1000));
    $("#idTimer").textContent = s ? `El código vence en ${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}` : "El código venció: solicite uno nuevo.";
    $("#idVerify").disabled = !s;
    if (!s) clearInterval(idTimer);
  };
  tick(); idTimer = setInterval(tick, 1000);
}
function identInput() {
  const nombre = $("#idNombre").value.trim().replace(/\s+/g, " "), apellido = $("#idApellido").value.trim().replace(/\s+/g, " ");
  const email = $("#idEmail").value.trim().toLowerCase();
  if (nombre.length < 2 || apellido.length < 2) throw new Error("Escriba su nombre y su apellido.");
  if (!EMAIL_RX.test(email)) throw new Error("Use su correo @tecnosmart.com.ec");
  return { nombre, apellido, email };
}
async function sendCode() {
  let d;
  try { d = identInput(); } catch (err) { return setMsg($("#idMsg"), err.message, "error"); }
  if (!AUTH.url) { // modo sin servidor: solo correos autorizados, sin código; acceso de 3 días
    if (!AUTORIZADOS.includes(usuarioDe(d.email))) return setMsg($("#idMsg"), "Este correo no está autorizado para Compras Tecnosmart. Pida acceso a gerencia.", "error");
    state.ident = { ...d, token: "local", exp: Date.now() + 3 * 86400000, local: true, comprador: COMPRADORES.includes(usuarioDe(d.email)) };
    await saveVault(); return next();
  }
  $("#idSend").disabled = true; $("#idResend").disabled = true;
  setMsg($("#idMsg"), "Enviando código a " + d.email + "…");
  try {
    const r = await authCall({ a: "enviar", ...d });
    if (!r.ok) return setMsg($("#idMsg"), r.error || "No se pudo enviar el código.", "error");
    $("#codeBox").hidden = false; $("#idCode").value = ""; $("#idCode").focus();
    startTimer(r.expira || 240);
    $("#idResend").textContent = r.restantes ? `Reenviar código (quedan ${r.restantes})` : "Sin reenvíos disponibles por 4 horas";
    $("#idResend").disabled = !r.restantes;
    setMsg($("#idMsg"), "Código enviado. Revise su correo (también la carpeta de spam).", "ok");
  } catch (err) { setMsg($("#idMsg"), err.message, "error"); }
  finally { $("#idSend").disabled = false; if (!/Sin reenv/.test($("#idResend").textContent)) $("#idResend").disabled = false; }
}
$("#identForm").addEventListener("submit", (e) => { e.preventDefault(); sendCode(); });
$("#idResend").addEventListener("click", sendCode);
$("#idCode").addEventListener("input", () => { $("#idCode").value = $("#idCode").value.replace(/\D/g, "").slice(0, 7); if ($("#idCode").value.length === 7) $("#idVerify").click(); });
$("#idVerify").addEventListener("click", async () => {
  let d;
  try { d = identInput(); } catch (err) { return setMsg($("#idMsg"), err.message, "error"); }
  const codigo = $("#idCode").value.trim();
  if (!/^\d{7}$/.test(codigo)) return setMsg($("#idMsg"), "El código tiene 7 dígitos.", "error");
  $("#idVerify").disabled = true; setMsg($("#idMsg"), "Verificando…");
  try {
    const r = await authCall({ a: "verificar", email: d.email, codigo });
    if (!r.ok) { if (r.vencido) { clearInterval(idTimer); $("#idTimer").textContent = "Solicite un código nuevo."; } else $("#idVerify").disabled = false; return setMsg($("#idMsg"), r.error || "Código incorrecto.", "error"); }
    clearInterval(idTimer);
    state.ident = { nombre: r.nombre || d.nombre, apellido: r.apellido || d.apellido, email: r.email || d.email, token: r.token, exp: r.exp, comprador: !!r.comprador };
    await saveVault();
    setMsg($("#idMsg"), "");
    next();
  } catch (err) { $("#idVerify").disabled = false; setMsg($("#idMsg"), err.message, "error"); }
});

/* ---------- permisos y conexión ---------- */
const esComprador = () => !!((state.perfil && state.perfil.comprador) ?? (state.ident && state.ident.comprador));
function aplicarPermisos() {
  const c = esComprador(), snap = isSnap(state.prov);
  $("#submitOrder").hidden = !c;
  $("#copyOrder").hidden = !c || !snap;
  $("#waOrder").hidden = false;
  $("#waOrder").textContent = c ? "WhatsApp" : "Compartir por WhatsApp";
  $("#noBuyer").hidden = c;
}
function actualizarConexion() {
  const b = $("#offlineBanner");
  if (b) b.hidden = navigator.onLine;
}
window.addEventListener("online", actualizarConexion);
window.addEventListener("offline", actualizarConexion);

let booted = false;
function boot() {
  if (booted) return; booted = true;
  marcarActividad();
  newReference();
  const i = state.ident || {};
  const dias = Math.max(0, Math.ceil(((i.exp || 0) - Date.now()) / 86400000));
  $("#usuario").textContent = `👤 ${i.nombre || ""} ${i.apellido || ""} · ${i.email || ""} · acceso ${dias} día(s)`;
  actualizarConexion();
  if (!AUTH.url) {
    if (!document.getElementById("localBanner")) {
      const btn = el("button", { class: "btn sm", type: "button" }, "🔑 Llaves de proveedores");
      btn.addEventListener("click", abrirLlaves);
      document.querySelector(".toolbar").after(el("p", { id: "localBanner", class: "banner-warn" },
        "⚠ Modo sin servidor: sin verificación por correo; Cartimex, Tecnomega (copia) e IDC usan las llaves guardadas en este equipo. XPC se activa al publicar el servidor. ", btn));
    }
    const L = state.local || {};
    if (!L.cx && !L.tm && !L.idc) setTimeout(abrirLlaves, 300);
  }
  selectTab(store.get("ts_tab") === "prov" ? "prov" : "todos");
  renderCartsSummary();
  gas({ a: "perfil" }).then((p) => { if (p.ok) { state.perfil = p; aplicarPermisos(); } }).catch(() => {});
  cx("GET", "/cuenta").then((c) => {
    $("#cuenta").textContent = `${c.cliente} · Cartimex nivel ${c.nivel_precio}`;
  }).catch(() => {});
  cx("GET", "/direcciones").then((d) => {
    [...$("#entrega").options].filter((o) => o.dataset.prov === "cartimex").forEach((o) => o.remove());
    for (const dir of d.direcciones || []) {
      const o = el("option", { value: "envio:" + dir.id, "data-prov": "cartimex" }, `Envío a ${dir.nombre} – ${dir.ciudad} (${dir.transporte || ""})`);
      o.hidden = state.prov !== "cartimex";
      $("#entrega").append(o);
    }
  }).catch(() => {});
  const saved = store.get(K_PROV);
  selectProv(isSnap(saved) ? saved : "cartimex");
}

/* ---------- selector de proveedor ---------- */
document.querySelectorAll(".prov-btn").forEach((b) => b.addEventListener("click", () => selectProv(b.dataset.prov)));

const ENTREGAS = {
  cartimex: [["retiro_gye", "Retiro en mostrador Guayaquil"], ["retiro_uio", "Retiro en mostrador Quito"]],
  tecnomega: [["retiro", "Retiro en Tecnomega (lo retiramos)"], ["envio", "Envío a Tecnosmart"]],
  intcomex: [["retiro", "Retiro en Intcomex (lo retiramos)"], ["envio", "Envío a Tecnosmart"]],
  idc: [["retiro", "Retiro en IDC (lo retiramos)"], ["envio", "Envío a Tecnosmart"]],
  xpc: [["retiro", "Retiro en XPC (lo retiramos)"], ["envio", "Envío a Tecnosmart"]],
  megamicro: [["retiro", "Retiro en Megamicro Quito (lo retiramos)"], ["envio", "Envío a Tecnosmart"]],
  jvglobal: [["retiro", "Retiro en JV Global Import (lo retiramos)"], ["envio", "Envío a Tecnosmart"]],
};

function selectProv(prov) {
  state.prov = prov; store.set(K_PROV, prov);
  const snap = isSnap(prov);
  document.body.classList.toggle("prov-snap", snap);
  document.querySelectorAll(".prov-btn").forEach((b) => b.setAttribute("aria-checked", String(b.dataset.prov === prov)));
  const nombre = snap ? SNAP_CFG[prov].nombre : "Cartimex";
  $("#provTitle").textContent = nombre;
  $("#provName2").textContent = nombre;
  $("#supplierPill").replaceChildren(prov === "cartimex"
    ? el("img", { src: "cartimex-logo.png", alt: "Cartimex", class: "cx-logo" })
    : el("span", { class: "word-" + prov + " sm" }, nombre.toUpperCase()));
  const tm = prov === "tecnomega";
  document.body.classList.toggle("prov-tm", tm);
  for (const t of ["#results", "#cart"]) {
    document.querySelector(t + " .col-gye").textContent = tm ? "GYE Norte" : snap ? "Stock" : "GYE";
    document.querySelector(t + " .col-uio").textContent = tm ? "Otras" : "UIO";
  }
  $("#ordersCard").hidden = snap;
  $("#notaHint").hidden = snap;
  $("#tmEmailField").hidden = !snap;
  $("#submitOrder").textContent = snap ? "Preparar correo de pedido" : "Subir orden a Cartimex";
  $("#tLabel").colSpan = snap && !tm ? 6 : 7;
  if (snap) {
    $("#tmEmailLabel").textContent = `Correo de su vendedor en ${nombre} (se recuerda en este equipo)`;
    $("#tmEmailHint").textContent = `${nombre} aún no recibe pedidos desde este portal: el pedido se arma como correo (con copia a bodega y gerencia) o WhatsApp.`;
    $("#tmEmail").value = store.get(emailKey(prov)) || "";
  }
  aplicarPermisos();
  // opciones de entrega del proveedor (se conservan las direcciones de Cartimex)
  const sel = $("#entrega");
  [...sel.options].forEach((o) => { if (!o.dataset.prov) o.remove(); else o.hidden = o.dataset.prov !== prov; });
  for (const [v, t] of ENTREGAS[prov].slice().reverse()) sel.prepend(el("option", { value: v }, t));
  sel.selectedIndex = 0;
  // resultados y carrito del proveedor elegido
  $("#results tbody").replaceChildren(); $("#results").hidden = true; $("#more").hidden = true;
  setMsg($("#searchMsg"), ""); setMsg($("#orderMsg"), "");
  loadCart(); renderCart();
  if (snap) initSnap(); else { $("#provInfo").textContent = "Precios y stock en vivo"; loadOrders(); }
  if (!snap && $("#q").value.trim().length >= MIN_BUSQUEDA) search(1);
}

async function initSnap() {
  const prov = state.prov;
  $("#provInfo").textContent = SNAP_CFG[prov].pendiente ? "" : "Cargando inventario…";
  try {
    await snapLoad(prov);
    if (state.prov !== prov) return;
    $("#provInfo").textContent = snapInfo(prov);
    if ($("#q").value.trim().length >= MIN_BUSQUEDA) search(1);
  } catch (err) {
    if (state.prov !== prov) return;
    $("#provInfo").textContent = "";
    setMsg($("#searchMsg"), err.message, err.pendiente ? "" : "error");
  }
}
$("#tmEmail").addEventListener("change", () => store.set(emailKey(state.prov), $("#tmEmail").value.trim()));

/* ---------- búsqueda ---------- */
$("#searchForm").addEventListener("submit", (e) => { e.preventDefault(); search(1); });
$("#soloDisp").addEventListener("change", () => { if ($("#q").value.trim().length >= MIN_BUSQUEDA) search(1); });
$("#more").addEventListener("click", () => search(state.page + 1, true));

async function search(page, append = false) {
  const q = $("#q").value.trim();
  if (q.replace(/\s/g, "").length < MIN_BUSQUEDA) return setMsg($("#searchMsg"), `Escriba al menos ${MIN_BUSQUEDA} letras o números.`, "error");
  state.q = q; state.page = page;
  $("#more").hidden = true;
  if (isSnap()) {
    const prov = state.prov, nombre = cfg().nombre;
    if (!SNAP[prov].items) { setMsg($("#searchMsg"), cfg().pendiente || `Cargando inventario de ${nombre}…`, cfg().pendiente ? "" : "error"); if (!cfg().pendiente) initSnap(); return; }
    if (page === 1) state.hits = snapSearch(prov, q, $("#soloDisp").checked);
    const slice = state.hits.slice((page - 1) * PAGE, page * PAGE);
    renderResults(slice, append);
    const shown = $("#results tbody").children.length;
    setMsg($("#searchMsg"), state.hits.length ? `${state.hits.length} producto(s) en ${nombre} · mostrando ${shown}` : `Sin resultados en ${nombre}. Pruebe con el part number o menos palabras.`);
    $("#more").hidden = shown >= state.hits.length;
    return;
  }
  setMsg($("#searchMsg"), "Buscando en Cartimex…");
  const params = { q, page, limit: PAGE };
  if ($("#soloDisp").checked) params.solo_disponibles = "true";
  try {
    let d;
    try { d = await cx("GET", "/productos", { params }); }
    catch (err) { if (err.status === 404) d = { productos: [], total: 0 }; else throw err; }
    if (isSnap()) return; // cambió de proveedor mientras buscaba
    renderResults((d.productos || []).map(cxProducto), append);
    const shown = $("#results tbody").children.length;
    setMsg($("#searchMsg"), d.total ? `${d.total} producto(s) encontrados · mostrando ${shown}` : "Sin resultados. Pruebe con el part number o menos palabras.");
    $("#more").hidden = !(d.has_next || (d.pages && page < d.pages));
  } catch (err) { setMsg($("#searchMsg"), err.message, "error"); }
}

/* Tecnomega: stock por sucursal (consulta en vivo vía servidor, se completa después de mostrar los resultados) */
const TM_SUC = { s3: "Matriz", s2: "Quito Sur", g1: "GYE Norte", g2: "GYE Sur" };
const SUC_CACHE = {};
function sucTxt(codigo) {
  const v = SUC_CACHE[codigo];
  if (!v || !v.suc) return "";
  const t = tmColumnas(codigo);
  return t ? `GYE Norte ${t.gye} · Otras ${t.otras}` : "";
}
const fmtSt = (v) => String(v || "").replace(">=", "≥ ").replace("<", "< ");
function tmColumnas(codigo) { // GYE Norte (g1) y Otras = Matriz (s3) + Quito Sur (s2) + GYE Sur (g2)
  const v = SUC_CACHE[codigo];
  if (!v || !v.suc) return null;
  const otras = ["s3", "s2", "g2"].map((k) => v.suc[k] || "0");
  const menos = otras.filter((x) => x === "<5").length;
  const o = otras.includes(">=5") ? "≥ 5" : menos > 1 ? `< 5 ×${menos}` : menos ? "< 5" : "0";
  return { gye: fmtSt(v.suc.g1 || "0"), otras: o, detalle: `Matriz ${fmtSt(v.suc.s3)} · Quito Sur ${fmtSt(v.suc.s2)} · GYE Sur ${fmtSt(v.suc.g2)}` };
}
async function cargarSucursales() {
  if (!AUTH.url) return;
  const celdas = [...document.querySelectorAll("[data-tmsuc]")];
  const cols = [...document.querySelectorAll("[data-tmcol]")].map((c) => c.dataset.tmcol);
  const pend = [...new Set(celdas.map((c) => c.dataset.tmsuc).concat(cols).filter((k) => !(k in SUC_CACHE)))].slice(0, 20);
  if (pend.length) {
    try { const d = await gas({ a: "tmsku", skus: pend }); if (d.ok) Object.assign(SUC_CACHE, d.items); } catch { return; }
  }
  for (const c of celdas) { const t = sucTxt(c.dataset.tmsuc); if (t) c.textContent = t; }
  for (const c of document.querySelectorAll("[data-tmcol]")) {
    const t = tmColumnas(c.dataset.tmcol); if (!t) continue;
    if (c.dataset.col === "gye") c.textContent = t.gye; else { c.textContent = t.otras; c.title = t.detalle; }
  }
}
const sucSpan = (p) => (p.prov === "tecnomega" ? el("span", { class: "sub suc", "data-tmsuc": p.codigo }, sucTxt(p.codigo) || (AUTH.url ? "sucursales…" : "")) : null);

function stockCells(p) {
  if (p.prov === "tecnomega") {
    const t = tmColumnas(p.codigo);
    return [
      el("td", { class: "num col-gye stock-txt", "data-tmcol": p.codigo, "data-col": "gye", title: "Sucursal GYE Norte" }, t ? t.gye : "…"),
      el("td", { class: "num col-uio stock-txt", "data-tmcol": p.codigo, "data-col": "otras", title: t ? t.detalle : "Matriz + Quito Sur + GYE Sur" }, t ? t.otras : "…"),
    ];
  }
  if (isSnap(p.prov)) {
    const tip = p.prov === "tecnomega" ? "Tecnomega solo informa si hay 5 o más, o menos de 5" : `Unidades disponibles informadas por ${SNAP_CFG[p.prov].nombre} (todas sus bodegas)`;
    return [
      el("td", { class: "num col-gye stock-txt" + (p.pocos ? " stock-low" : "") + (p.stock_n === 0 ? " stock-0" : ""), title: tip },
        p.stock_txt.replace(">=", "≥ ").replace("<", "< "), sucSpan(p)),
      el("td", { class: "num col-uio" }, "—"),
    ];
  }
  const cell = (main, other, cls) => el("td", { class: "num " + cls + (main + other ? "" : " stock-0"), title: `Mostrador: ${main} · Otras bodegas: ${other}` },
    String(main + other), other ? el("span", { class: "sub" }, `${main} mostr. + ${other}`) : null);
  return [cell(p.gye_mostrador, p.gye_otras, "col-gye"), cell(p.uio_mostrador, p.uio_otras, "col-uio")];
}
function priceCells(p) {
  const lista = (p.promocion || p.desc_pct) && p.precio_lista > p.precio
    ? el("span", { class: "strike", title: p.desc_pct ? "Precio regular" : "Precio sin promoción" }, money(p.precio_lista)) : null;
  const tag = p.desc_pct ? el("span", { class: "tag desc", title: `Descuento comercial de ${PROV_NOMBRE[p.prov]}` }, `-${p.desc_pct}%`) : null;
  return [
    el("td", { class: "num" }, lista, money(p.precio), tag),
    el("td", { class: "num" }, money(p.precio_iva), el("span", { class: "sub" + (p.iva_pct === 0 ? " iva0" : "") }, p.iva_pct === 0 ? "IVA 0% · exento" : `IVA ${p.iva_pct}%`)),
  ];
}
function codeCell(p) {
  const main = p.url ? el("a", { href: p.url, target: "_blank", rel: "noopener noreferrer" }, p.codigo) : p.codigo;
  const pn = isSnap(p.prov) && p.pn && alnum(p.pn) !== alnum(p.codigo) ? el("span", { class: "sub" }, "PN " + p.pn) : null;
  return el("td", { class: "code" }, main, pn);
}

function renderResults(list, append) {
  const tb = $("#results tbody");
  if (!append) tb.replaceChildren();
  for (const p of list) {
    const qty = el("input", { type: "number", class: "qty", min: "1", max: "9999", value: "1", "aria-label": "Cantidad" });
    const btn = el("button", { class: "btn primary", type: "button" }, "Agregar");
    btn.addEventListener("click", () => {
      addToCart(p, Math.max(1, parseInt(qty.value, 10) || 1));
      btn.textContent = "✓ Agregado"; btn.classList.add("added");
      setTimeout(() => { btn.textContent = "Agregar"; btn.classList.remove("added"); }, 1400);
    });
    let img = null;
    if (p.imagen && /^https:\/\//.test(p.imagen)) {
      img = el("img", { src: p.imagen, alt: "", class: "thumb", loading: "lazy", referrerpolicy: "no-referrer" });
      img.addEventListener("error", () => { img.style.visibility = "hidden"; });
    }
    const promo = p.promocion ? el("span", { class: "tag promo", title: `Precio promocional mientras queden ${p.promocion.unidades} u.` }, "PROMO") : null;
    tb.append(el("tr", {},
      el("td", {}, img),
      codeCell(p),
      el("td", { class: "pname" }, p.nombre || "", promo,
        el("small", {}, [p.marca, p.categoria, p.peso_kg ? `${p.peso_kg} kg` : null].filter(Boolean).join(" · "))),
      ...stockCells(p),
      ...priceCells(p),
      el("td", { class: "num" }, qty),
      el("td", {}, btn),
    ));
  }
  $("#results").hidden = tb.children.length === 0;
  labelCells($("#results"));
  cargarSucursales();
}

/* ---------- carrito (uno por proveedor) ---------- */
function loadCart() {
  try { state.cart = JSON.parse(store.get(cartKey(state.prov)) || "[]"); } catch { state.cart = []; }
  if (!Array.isArray(state.cart)) state.cart = [];
}
function saveCart() { store.set(cartKey(state.prov), JSON.stringify(state.cart)); }
function pick(p) {
  const { _h, _a, ...rest } = p; // sin índices de búsqueda
  return rest;
}
function addToCart(p, qty) {
  const line = state.cart.find((x) => x.codigo === p.codigo);
  if (line) { line.cantidad += qty; Object.assign(line, pick(p)); }
  else state.cart.push({ ...pick(p), cantidad: qty, comentario: "" });
  saveCart(); renderCart();
}
function entregaTipo() { return $("#entrega").value.split(":")[0]; }
function lineWarning(l) {
  if (l.encontrado === false) return "Ya no está en el inventario del proveedor";
  if (l.prov === "tecnomega") return l.pocos && l.cantidad >= 5 ? "Tecnomega reporta menos de 5: confirme stock" : "";
  if (l.prov === "intcomex" || l.prov === "idc" || l.prov === "xpc" || l.prov === "megamicro" || l.prov === "jvglobal") return l.stock_n != null && l.cantidad > l.stock_n ? `${SNAP_CFG[l.prov].nombre} informa ${l.stock_n} disponibles: confirme stock` : "";
  const tipo = entregaTipo();
  if (tipo === "retiro_gye" && l.cantidad > l.gye_mostrador) return `Mostrador GYE solo tiene ${l.gye_mostrador}`;
  if (tipo === "retiro_uio" && l.cantidad > l.uio_mostrador) return `Mostrador UIO solo tiene ${l.uio_mostrador}`;
  const total = l.gye_mostrador + l.gye_otras + l.uio_mostrador + l.uio_otras;
  if (l.cantidad > total) return `Cartimex solo tiene ${total} disponibles`;
  return "";
}

function renderCart() {
  const tb = $("#cart tbody");
  tb.replaceChildren();
  let sub = 0, tot = 0, peso = 0, pesoInc = false;
  state.cart.forEach((l, idx) => {
    const ls = l.precio * l.cantidad, lt = l.precio_iva * l.cantidad;
    sub += ls; tot += lt;
    if (l.peso_kg) peso += l.peso_kg * l.cantidad; else pesoInc = true;
    const warn = lineWarning(l);
    const qty = el("input", { type: "number", class: "qty", min: "1", max: "9999", value: String(l.cantidad), "aria-label": "Cantidad" });
    qty.addEventListener("change", () => { l.cantidad = Math.max(1, Math.min(9999, parseInt(qty.value, 10) || 1)); saveCart(); renderCart(); });
    const com = el("input", { class: "comment", maxlength: "100", placeholder: "Comentario…", value: l.comentario || "" });
    com.addEventListener("input", () => { l.comentario = com.value; saveCart(); updateNota(); });
    const del = el("button", { class: "btn ghost danger sm", type: "button", title: "Quitar" }, "✕");
    del.addEventListener("click", () => { state.cart.splice(idx, 1); saveCart(); renderCart(); });
    tb.append(el("tr", { class: warn ? "warn" : "" },
      codeCell(l),
      el("td", { class: "pname" }, l.nombre || "", l.promocion ? el("span", { class: "tag promo" }, "PROMO") : null,
        warn ? el("span", { class: "warn-txt" }, "⚠ " + warn) : el("small", {}, l.marca || "")),
      ...stockCells(l),
      el("td", { class: "num" }, qty),
      el("td", { class: "num" }, money(l.precio)),
      el("td", { class: "num" }, money(l.precio_iva)),
      el("td", { class: "num" }, money(ls)),
      el("td", { class: "num" }, money(lt)),
      el("td", {}, com),
      el("td", {}, del),
    ));
  });
  labelCells($("#cart"));
  if (state.prov === "tecnomega") cargarSucursales();
  const has = state.cart.length > 0;
  $("#cart").hidden = !has; $("#orderForm").hidden = !has; $("#cartEmpty").hidden = has;
  $("#cartCount").textContent = String(state.cart.reduce((a, l) => a + l.cantidad, 0));
  $("#tSub").replaceChildren(money(sub), el("span", { class: "sub" }, `IVA ${money(tot - sub)}`));
  $("#tTot").replaceChildren(el("b", {}, money(tot)));
  $("#tExtra").textContent = `${state.cart.length} línea(s)` + (isSnap() ? "" : ` · peso aprox. ${peso.toFixed(2)} kg${pesoInc ? " (incompleto)" : ""}`);
  updateNota();
}

function buildNota() {
  const parts = [];
  const g = $("#comentario").value.trim();
  if (g) parts.push(g);
  for (const l of state.cart) if ((l.comentario || "").trim()) parts.push(`${l.codigo}: ${l.comentario.trim()}`);
  return parts.join(" | ");
}
function updateNota() {
  const n = buildNota().length;
  $("#notaCount").textContent = String(n);
  $("#notaCount").style.color = n > NOTA_MAX ? "var(--danger)" : "";
}
$("#comentario").addEventListener("input", updateNota);
$("#entrega").addEventListener("change", renderCart);
$("#clear").addEventListener("click", () => {
  if (!state.cart.length || !confirm("¿Vaciar la orden?")) return;
  state.cart = []; saveCart(); renderCart();
});
$("#refresh").addEventListener("click", () => refreshCart(true).catch((err) => setMsg($("#orderMsg"), err.message, "error")));

async function refreshCart(verbose) {
  if (!state.cart.length) return { changed: [] };
  if (verbose) setMsg($("#orderMsg"), "Consultando precios y stock actuales…");
  let byCode;
  if (state.prov === "tecnomega" && AUTH.url) { // precio y stock al momento, código por código
    const d = await gas({ a: "tmsku", skus: state.cart.map((l) => l.codigo) });
    if (!d.ok) throw new Error(d.error || "Tecnomega no respondió.");
    byCode = {};
    for (const l of state.cart) {
      const v = d.items[l.codigo];
      byCode[l.codigo] = v ? snapProducto("tecnomega", { c: l.codigo, n: l.nombre, sku: l.sku, pn: l.pn, l: l.categoria, m: l.marca, st: v.st, p: v.p }) : null;
      if (v) SUC_CACHE[l.codigo] = v;
    }
  } else if (isSnap()) {
    const prov = state.prov;
    await snapLoad(prov, true);
    $("#provInfo").textContent = snapInfo(prov);
    byCode = Object.fromEntries(SNAP[prov].items.map((p) => [p.codigo, p]));
  } else {
    const d = await cx("POST", "/stock/bulk", { body: { codigos: state.cart.map((l) => l.codigo) } });
    byCode = Object.fromEntries((d.resultados || []).map((r) => [r.codigo, cxProducto(r)]));
  }
  const changed = [];
  for (const l of state.cart) {
    const r = byCode[l.codigo];
    if (!r || !r.encontrado) {
      Object.assign(l, { encontrado: false, gye_mostrador: 0, gye_otras: 0, uio_mostrador: 0, uio_otras: 0 });
      changed.push(`${l.codigo} sin stock`); continue;
    }
    if (Math.abs(r.precio - l.precio) > 0.004) changed.push(`${l.codigo}: ${money(l.precio)} → ${money(r.precio)}`);
    Object.assign(l, pick(r));
  }
  saveCart(); renderCart();
  if (verbose) setMsg($("#orderMsg"), changed.length ? "Cambios: " + changed.join(" · ") : "Precios y stock al día.", changed.length ? "error" : "ok");
  return { changed };
}

/* ---------- orden ---------- */
function newReference() {
  const d = new Date(), p = (n) => String(n).padStart(2, "0");
  $("#ref").value = `TS-${String(d.getFullYear()).slice(2)}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

async function validateOrder() {
  const msg = $("#orderMsg");
  if (!isSnap() && buildNota().length > NOTA_MAX) { setMsg(msg, `Los comentarios suman ${buildNota().length} caracteres; Cartimex acepta ${NOTA_MAX}. Acórtelos.`, "error"); return false; }
  try {
    const { changed } = await refreshCart(false);
    if (changed.length) { setMsg(msg, "Precios o stock cambiaron, revise antes de enviar: " + changed.join(" · "), "error"); return false; }
  } catch (err) { setMsg(msg, "No se pudo verificar el stock: " + err.message, "error"); return false; }
  const warns = state.cart.map((l) => [l.codigo, lineWarning(l)]).filter(([, w]) => w);
  if (warns.length && !isSnap()) { setMsg(msg, "Corrija antes de subir: " + warns.map(([c, w]) => `${c} (${w})`).join(" · "), "error"); return false; }
  return true;
}

function orderText() {
  const sub = state.cart.reduce((a, l) => a + l.precio * l.cantidad, 0);
  const tot = state.cart.reduce((a, l) => a + l.precio_iva * l.cantidad, 0);
  const lines = state.cart.map((l, i) =>
    `${i + 1}. ${l.cantidad} x ${l.codigo}${l.pn && alnum(l.pn) !== alnum(l.codigo) ? " (PN " + l.pn + ")" : ""} - ${l.nombre}\n   Precio ref. ${money(l.precio)}${l.desc_pct ? ` (regular ${money(l.precio_lista)}, -${l.desc_pct}%)` : ""} + IVA ${l.iva_pct}%${l.comentario ? "\n   Nota: " + l.comentario.trim() : ""}`);
  return [
    `${esComprador() ? "Pedido" : "Cotización"} TECNOSMART · ${PROV_NOMBRE[state.prov]} · Ref. ${$("#ref").value.trim()}`,
    "",
    ...lines,
    "",
    `Subtotal referencial: ${money(sub)} + IVA (total aprox. ${money(tot)})`,
    `Entrega: ${$("#entrega").selectedOptions[0].textContent}`,
    $("#comentario").value.trim() ? `Comentario: ${$("#comentario").value.trim()}` : null,
    "",
    state.ident ? `Solicitado por: ${state.ident.nombre} ${state.ident.apellido} (${state.ident.email})` : null,
    esComprador() ? "Por favor confirmar disponibilidad, precio y número de pedido. Gracias." : "Precios referenciales sin IVA, sujetos a disponibilidad.",
  ].filter((x) => x !== null).join("\n");
}

$("#copyOrder").addEventListener("click", async () => {
  if (!esComprador()) return;
  if (!(await validateOrder())) return;
  try { await navigator.clipboard.writeText(orderText()); setMsg($("#orderMsg"), "Pedido copiado. Péguelo en el correo o chat de su vendedor.", "ok"); }
  catch { setMsg($("#orderMsg"), "No se pudo copiar automáticamente.", "error"); }
});
$("#waOrder").addEventListener("click", async () => {
  if (esComprador() && !(await validateOrder())) return;
  window.open("https://wa.me/?text=" + encodeURIComponent(orderText()), "_blank", "noopener");
  logOrder({ medio: "whatsapp" });
});

$("#orderForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  if (state.sending || !state.cart.length) return;
  if (!(await validateOrder())) return;
  if (!esComprador()) return setMsg($("#orderMsg"), "Su usuario no está autorizado para enviar pedidos. Puede compartir por WhatsApp.", "error");
  if (isSnap()) return snapEmailOrder();

  const [tipo, dirId] = $("#entrega").value.split(":");
  const nota = buildNota();
  const sub = state.cart.reduce((a, l) => a + l.precio * l.cantidad, 0);
  const tot = state.cart.reduce((a, l) => a + l.precio_iva * l.cantidad, 0);
  $("#confirmBody").replaceChildren(el("dl", {},
    el("dt", {}, "Referencia"), el("dd", {}, $("#ref").value),
    el("dt", {}, "Entrega"), el("dd", {}, $("#entrega").selectedOptions[0].textContent),
    el("dt", {}, "Productos"), el("dd", {}, state.cart.map((l) => `${l.cantidad} × ${l.codigo}`).join(", ")),
    el("dt", {}, "Subtotal"), el("dd", {}, money(sub)),
    el("dt", {}, "Total con IVA"), el("dd", {}, el("b", {}, money(tot))),
    el("dt", {}, "Nota"), el("dd", {}, nota || "—"),
  ));
  const dlg = $("#confirm");
  dlg.returnValue = "";
  dlg.addEventListener("close", function onClose() {
    dlg.removeEventListener("close", onClose);
    if (dlg.returnValue === "ok") sendOrder(tipo, dirId, nota);
  });
  dlg.showModal();
});

function snapEmailOrder() {
  const to = $("#tmEmail").value.trim();
  store.set(emailKey(state.prov), to);
  const subject = `Pedido TECNOSMART ${$("#ref").value.trim()}`;
  const href = "mailto:" + encodeURIComponent(to).replace("%40", "@") + "?cc=" + COPIAS_PEDIDOS.join(",") +
    "&subject=" + encodeURIComponent(subject) + "&body=" + encodeURIComponent(orderText());
  logOrder({ medio: "correo", para: to });
  window.location.href = href;
  const msg = $("#orderMsg");
  const vaciar = el("button", { class: "btn ghost sm", type: "button" }, "Ya lo envié: vaciar orden");
  vaciar.addEventListener("click", () => { state.cart = []; saveCart(); renderCart(); $("#comentario").value = ""; newReference(); setMsg(msg, "Orden vaciada.", "ok"); });
  msg.replaceChildren(el("div", { class: "result" }, el("b", {}, "Se abrió su correo con el pedido. "),
    "Revíselo y envíelo. Si no se abrió, use “Copiar pedido”. ", vaciar));
  msg.className = "msg";
}

function logOrder(extra) {
  try {
    const arr = JSON.parse(store.get(K_LOG) || "[]");
    arr.unshift({ fecha: new Date().toISOString(), proveedor: state.prov, referencia: $("#ref").value.trim(),
      items: state.cart.map((l) => ({ codigo: l.codigo, cantidad: l.cantidad, precio: l.precio })), ...extra });
    store.set(K_LOG, JSON.stringify(arr.slice(0, 50)));
  } catch { /* nada */ }
}

async function sendOrder(tipo, dirId, nota) {
  const msg = $("#orderMsg"), btn = $("#submitOrder");
  const referencia = $("#ref").value.trim();
  if (!/^[A-Za-z0-9][A-Za-z0-9\-_/]{2,39}$/.test(referencia)) return setMsg(msg, "Referencia no válida.", "error");
  state.sending = true; btn.disabled = true; btn.textContent = "Subiendo…";
  setMsg(msg, "Enviando la orden a Cartimex…");
  const body = {
    referencia,
    items: state.cart.map((l) => ({ codigo: l.codigo, cantidad: l.cantidad, precio_esperado: l.precio })),
    entrega: tipo === "envio" ? { tipo, direccion_id: dirId } : { tipo },
    ...(nota ? { nota } : {}),
  };
  try {
    const r = await cx("POST", "/ordenes", { body });
    logOrder({ medio: "api", respuesta: r });
    msg.replaceChildren(el("div", { class: "result" },
      el("b", {}, r.repetida ? "Esta referencia ya existía en Cartimex (no se duplicó). " : "✓ Orden creada en Cartimex. "),
      `Orden ${r.orden || "—"} · estado ${r.estado || "—"} · total estimado ${money(r.total_estimado)}`));
    msg.className = "msg";
    state.cart = []; saveCart(); renderCart(); $("#comentario").value = ""; newReference(); loadOrders();
  } catch (err) {
    logOrder({ medio: "api", error: { status: err.status, detalle: err.message } });
    msg.replaceChildren(el("div", { class: "result bad" }, el("b", {}, `No se creó la orden (${err.status || "error"}). `), err.message));
    msg.className = "msg";
    if (err.status === 409) refreshCart(false).catch(() => {});
  } finally {
    state.sending = false; btn.disabled = false; btn.textContent = "Subir orden a Cartimex";
  }
}

/* ---------- órdenes recientes (Cartimex) ---------- */
$("#loadOrders").addEventListener("click", loadOrders);
async function loadOrders() {
  const tb = $("#orders tbody");
  try {
    const d = await cx("GET", "/ordenes", { params: { dias: 60 } });
    const list = d.ordenes || [];
    tb.replaceChildren(...list.map((o) => el("tr", {},
      el("td", { class: "code" }, o.referencia || ""),
      el("td", { class: "code" }, o.orden || ""),
      el("td", {}, o.estado || ""),
      el("td", {}, o.estado_detalle || ""),
      el("td", { class: "num" }, o.total_estimado != null ? money(o.total_estimado) : ""),
      el("td", {}, String(o.creada || "").replace("T", " ").slice(0, 16)),
    )));
    $("#orders").hidden = !list.length; labelCells($("#orders"));
    $("#ordersMsg").textContent = list.length ? "" : "No hay órdenes en los últimos 60 días.";
  } catch (err) { $("#ordersMsg").textContent = "No se pudieron cargar las órdenes: " + err.message; }
}


/* ---------- pestañas ---------- */
document.querySelectorAll(".tab").forEach((b) => b.addEventListener("click", () => selectTab(b.dataset.tab)));
function selectTab(tab) {
  state.tab = tab; store.set("ts_tab", tab);
  document.body.classList.toggle("tab-todos", tab === "todos");
  document.body.classList.toggle("tab-prov", tab === "prov");
  document.querySelectorAll(".tab").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.tab === tab)));
  if (tab === "todos") { renderCartsSummary(); $("#qa").focus(); }
  else { loadCart(); renderCart(); }
}

/* ---------- búsqueda en todos los mayoristas ---------- */
const PROV_NOMBRE = { cartimex: "Cartimex", tecnomega: "Tecnomega", intcomex: "Intcomex", idc: "IDC", xpc: "XPC", megamicro: "Megamicro", jvglobal: "JV Global" };
// Orden por categoría: equipos primero, luego escáneres, periféricos/componentes, accesorios, consumibles y repuestos
const CAT_GRUPOS = [
  ["Equipos", /\b(IMPRESOR|MULTIFUNCI|PLOTTER|LAPTOP|NOTEBOOK|PORTATIL|COMPUTADOR|DESKTOP|ALL IN ONE|TODO EN UNO|AIO|WORKSTATION|SERVIDOR|MONITOR|PROYECTOR|TELEVISOR|TV|TABLET|TABLETA|CELULAR|SMARTPHONE|CONSOLA)/],
  ["Escáneres", /\b(SCANER|SCANNER|ESCANER|ESCANNER|ESCANEO)/],
  ["Componentes y periféricos", /\b(UPS|REGULADOR|DISCO|SSD|HDD|MEMORIA|PROCESADOR|MAINBOARD|MOTHER|TARJETA DE VIDEO|ROUTER|SWITCH|ACCESS POINT|CAMARA|TECLADO|MOUSE|PARLANTE|AUDIFONO|HEADSET|FUENTE|CHASIS|CASE|NAS|PEN ?DRIVE|FLASH)/],
  ["Accesorios", /\b(ACCESORIO|CABLE|ADAPTADOR|SOPORTE|MOCHILA|MALETIN|FUNDA|CARGADOR|BASE|HUB|EXTENSION|KIT DE RIEL|PROTECTOR)/],
  ["Tintas y consumibles", /\b(TINTA|CARTUCHO|TONER|CINTA|PAPEL|SUMINISTRO|BOTELLA|CONSUMIBLE|RIBBON|ETIQUETA|DRUM|TAMBOR)/],
  ["Repuestos, licencias y servicios", /\b(REPUESTO|PIEZA|GARANTIA|LICENCIA|SOFTWARE|ANTIVIRUS|SERVICIO|MANTENIMIENTO|FUSOR|RODILLO)/],
];
function catGrupo(p) {
  const cat = norm(p.categoria).replace(/[-_]/g, " ").replace(/^\d+\s*/, "");
  const inicio = norm(p.nombre).split(/\s+/).slice(0, 3).join(" ");
  for (const fuente of [inicio, cat]) for (let g = 0; g < CAT_GRUPOS.length; g++) if (CAT_GRUPOS[g][1].test(fuente)) return g;
  return 3; // sin clasificar: junto a accesorios
}
function stockNum(p) {
  if (p.prov === "cartimex") return p.gye_mostrador + p.gye_otras + p.uio_mostrador + p.uio_otras;
  if (p.stock_n != null) return p.stock_n;
  return p.pocos ? 1 : 5; // Tecnomega solo informa "<5" o ">=5"
}
function stockTxt(p) {
  if (p.prov === "cartimex") { const g = p.gye_mostrador + p.gye_otras, u = p.uio_mostrador + p.uio_otras; return `${g + u}`; }
  return String(p.stock_txt).replace(">=", "≥ ").replace("<", "< ");
}

$("#allForm").addEventListener("submit", (e) => { e.preventDefault(); searchAll(); });
$("#sortAll").addEventListener("change", () => { if (state.all.length) renderAll(1); });
$("#soloDispAll").addEventListener("change", () => { if ($("#qa").value.trim().replace(/\s/g, "").length >= MIN_BUSQUEDA) searchAll(); });
$("#allMore").addEventListener("click", () => renderAll(state.allPage + 1, true));

async function searchAll() {
  const q = $("#qa").value.trim();
  if (q.replace(/\s/g, "").length < MIN_BUSQUEDA) return setMsg($("#allMsg"), `Escriba al menos ${MIN_BUSQUEDA} letras o números.`, "error");
  const solo = $("#soloDispAll").checked;
  setMsg($("#allMsg"), "Buscando en todos los mayoristas…");
  $("#allResults").hidden = true; $("#allMore").hidden = true;
  const chips = {};
  const chip = (prov, txt, cls = "") => { chips[prov] = el("span", { class: "pchip " + cls }, `${PROV_NOMBRE[prov]}: ${txt}`); $("#allStatus").replaceChildren(...Object.values(chips)); };
  ["cartimex", ...Object.keys(SNAP_CFG)].forEach((pv) => chip(pv, "buscando…"));
  const tareas = [
    (async () => { // Cartimex: 1 consulta a su API (límite 60/min)
      const params = { q, page: 1, limit: 100 };
      if (solo) params.solo_disponibles = "true";
      try { const d = await cx("GET", "/productos", { params }); const r = (d.productos || []).map(cxProducto); chip("cartimex", r.length + (d.total > r.length ? ` de ${d.total}` : ""), "ok"); return r; }
      catch (err) { if (err.status === 404) { chip("cartimex", "0", "ok"); return []; } chip("cartimex", "error", "err"); return []; }
    })(),
    ...Object.keys(SNAP_CFG).map(async (pv) => {
      if (SNAP_CFG[pv].pendiente) { chip(pv, "pendiente"); return []; }
      if (pv === "xpc" && !AUTH.url) { chip(pv, "requiere servidor"); return []; }
      try { await snapLoad(pv); const r = snapSearch(pv, q, solo); chip(pv, r.length + (esPruebas(pv) ? " (pruebas)" : ""), "ok"); return r; }
      catch (err) { chip(pv, /^Falta /.test(err.message) ? "falta llave 🔑" : "error", "err"); return []; }
    }),
  ];
  const res = await Promise.all(tareas);
  state.all = res.flat();
  if (!state.all.length) { setMsg($("#allMsg"), "Sin resultados en ningún mayorista. Pruebe con el part number o menos palabras."); return; }
  renderAll(1);
}

function sortAll(list) {
  const modo = $("#sortAll").value;
  const a = list.slice();
  if (modo === "precio_desc") a.sort((x, y) => y.precio - x.precio);
  else if (modo === "precio_asc") a.sort((x, y) => x.precio - y.precio);
  else if (modo === "stock_desc") a.sort((x, y) => stockNum(y) - stockNum(x) || x.precio - y.precio);
  else a.sort((x, y) => catGrupo(x) - catGrupo(y) || y.precio - x.precio);
  return a;
}

function renderAll(page, append = false) {
  state.allPage = page;
  const list = sortAll(state.all);
  const slice = list.slice((page - 1) * 100, page * 100);
  const tb = $("#allResults tbody");
  if (!append) tb.replaceChildren();
  const porCat = $("#sortAll").value === "cat";
  let ultimo = append && tb.lastElementChild ? tb.dataset.ultimo : null;
  for (const p of slice) {
    if (porCat) {
      const g = CAT_GRUPOS[catGrupo(p)][0];
      if (g !== ultimo) { tb.append(el("tr", { class: "group" }, el("td", { colspan: "8" }, g))); ultimo = g; }
    }
    const qty = el("input", { type: "number", class: "qty", min: "1", max: "9999", value: "1", "aria-label": "Cantidad" });
    const btn = el("button", { class: "btn primary", type: "button" }, "Agregar");
    btn.addEventListener("click", () => {
      addToCartFor(p, Math.max(1, parseInt(qty.value, 10) || 1));
      btn.textContent = "✓ Agregado"; btn.classList.add("added");
      setTimeout(() => { btn.textContent = "Agregar"; btn.classList.remove("added"); }, 1400);
    });
    const promo = p.promocion ? el("span", { class: "tag promo" }, "PROMO") : null;
    tb.append(el("tr", {},
      el("td", { class: "prov-cell " + p.prov, title: esPruebas(p.prov) ? "Ambiente de pruebas: precios no reales" : null },
        PROV_NOMBRE[p.prov].toUpperCase(), esPruebas(p.prov) ? el("span", { class: "tag test" }, "PRUEBAS") : null),
      codeCell(p),
      el("td", { class: "pname" }, p.nombre || "", promo, el("small", {}, [p.marca, p.categoria].filter(Boolean).join(" · "))),
      el("td", { class: "num stock-txt" + (stockNum(p) === 0 ? " stock-0" : p.pocos ? " stock-low" : "") }, stockTxt(p), sucSpan(p)),
      ...priceCells(p),
      el("td", { class: "num" }, qty),
      el("td", {}, btn),
    ));
  }
  tb.dataset.ultimo = ultimo || "";
  labelCells($("#allResults"));
  cargarSucursales();
  $("#allResults").hidden = false;
  const shown = Math.min(page * 100, list.length);
  setMsg($("#allMsg"), `${list.length} producto(s) en total · mostrando ${shown}. Toque “Agregar” para sumarlo al pedido de ese proveedor.`);
  $("#allMore").hidden = shown >= list.length;
}

function addToCartFor(p, qty) {
  let cart;
  try { cart = JSON.parse(store.get(cartKey(p.prov)) || "[]"); } catch { cart = []; }
  if (!Array.isArray(cart)) cart = [];
  const line = cart.find((x) => x.codigo === p.codigo);
  if (line) { line.cantidad += qty; Object.assign(line, pick(p)); }
  else cart.push({ ...pick(p), cantidad: qty, comentario: "" });
  store.set(cartKey(p.prov), JSON.stringify(cart));
  if (p.prov === state.prov) { state.cart = cart; renderCart(); }
  renderCartsSummary();
  toast(`Agregado al pedido de ${PROV_NOMBRE[p.prov]}`);
}
function renderCartsSummary() {
  const box = $("#cartsSummary");
  const items = Object.keys(PROV_NOMBRE).map((pv) => {
    let c = [];
    try { c = JSON.parse(store.get(cartKey(pv)) || "[]"); } catch { /* vacío */ }
    const u = Array.isArray(c) ? c.reduce((a, l) => a + (l.cantidad || 0), 0) : 0;
    if (!u) return null;
    const b = el("button", { class: "btn ghost sm", type: "button" }, `${PROV_NOMBRE[pv]}: ${u} u. → ver pedido`);
    b.addEventListener("click", () => { selectTab("prov"); selectProv(pv); window.scrollTo({ top: document.querySelector("#cart").getBoundingClientRect().top + scrollY - 80, behavior: "smooth" }); });
    return b;
  }).filter(Boolean);
  box.replaceChildren(...(items.length ? [el("b", {}, "Pedidos en curso:"), ...items] : []));
}
function toast(t) {
  const d = el("div", { class: "toast", role: "status" }, t);
  document.body.append(d); setTimeout(() => d.remove(), 2200);
}

next();

/* ---------- llaves del modo sin servidor ---------- */
function abrirLlaves() {
  const L = state.local || {};
  $("#lkCx").value = L.cx || ""; $("#lkTm").value = L.tm || ""; $("#lkIdc").value = L.idc || "";
  setMsg($("#lkMsg"), "");
  $("#llaves").showModal();
}
$("#llavesForm").addEventListener("submit", async (e) => {
  if (e.submitter && e.submitter.value === "cancel") return;
  e.preventDefault();
  state.local = { cx: $("#lkCx").value.trim(), tm: $("#lkTm").value.trim().replace(/^.*token=/, ""), idc: $("#lkIdc").value.trim() };
  await saveVault();
  for (const k in SNAP) SNAP[k].items = null;
  $("#llaves").close();
  toast("Llaves guardadas (cifradas) en este equipo");
  booted = false; boot();
});
