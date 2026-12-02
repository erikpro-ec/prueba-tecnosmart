"use strict";
/* Compras a proveedores · Tecnosmart — versión estática (GitHub Pages).
 * Cartimex: API en vivo desde el navegador (CORS permitido). La API key la pega el usuario y queda en su navegador.
 * Tecnomega e Intcomex: sus APIs no permiten CORS. Una GitHub Action guarda el inventario CIFRADO en compras/data/;
 *            el navegador lo descifra con la llave del proveedor, que también queda solo en el navegador (bóveda). */

const CX = "https://www.cartimex.com/api/v1";
const RAW = "https://raw.githubusercontent.com/erikpro-ec/prueba-tecnosmart/main/compras/";
// Proveedores con inventario cifrado (copia periódica): cómo se llama su llave y cómo leer sus datos
const SNAP_CFG = {
  tecnomega: { nombre: "Tecnomega", archivo: "data/tecnomega.enc.json", cred: "tm",
    llave: "token de Tecnomega", ayuda: "el texto después de <code>token=</code> en el enlace que le dio Tecnomega" },
  intcomex: { nombre: "Intcomex", archivo: "data/intcomex.enc.json", cred: "ix",
    llave: "Access Key de Intcomex", ayuda: "la clave privada (Access Key) que le entregó Intcomex" },
  idc: { nombre: "IDC", cred: "idc", vivo: "https://infinytek.ec/api/productos_stock_pvp4/productos?limit=5000",
    llave: "token de IDC Mayoristas", ayuda: "el token de la API de stock y precio, empieza con <code>stock_precio_</code>" },
};
// Sin claves ni hashes en este archivo: la clave de acceso CIFRA las llaves guardadas en el navegador
// (bóveda local: PBKDF2-SHA256 + AES-256-GCM, sal aleatoria por equipo).
const K_VAULT = "ts_vault_v1", K_SESS = "ts_vault_sess", K_LOG = "ts_cx_log_v1", K_PROV = "ts_prov";
const emailKey = (prov) => "ts_" + (prov === "tecnomega" ? "tm" : prov) + "_email";
const K_LEGACY = ["ts_cx_key", "ts_tm_token"]; // versiones anteriores guardaban las llaves sin cifrar
const VAULT_ITER = 250000;
const cartKey = (prov) => (prov === "cartimex" ? "ts_cx_cart_v1" : "ts_" + prov + "_cart_v1");
const NOTA_MAX = 200;
const SNAP_IVA = 15; // Tecnomega e Intcomex no informan el IVA: se asume 15 % (precios vienen sin IVA). IDC sí lo informa.
const PAGE = 50;

const $ = (s) => document.querySelector(s);
const money = (n) => "$" + (Number(n) || 0).toLocaleString("es-EC", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const state = { prov: "cartimex", q: "", page: 1, cart: [], key: "", creds: {}, sending: false, hits: [] };
const SNAP = Object.fromEntries(Object.keys(SNAP_CFG).map((k) => [k, { items: null, actualizado: null, ambiente: null, loading: null }]));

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

/* ---------- Cartimex ---------- */
async function cx(method, path, { params, body, key } = {}) {
  const url = new URL(CX + path);
  for (const [k, v] of Object.entries(params || {})) url.searchParams.set(k, v);
  let res;
  try {
    res = await fetch(url, {
      method, mode: "cors", cache: "no-store", referrerPolicy: "no-referrer",
      headers: { "X-API-Key": key || state.key, ...(body ? { "Content-Type": "application/json" } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw Object.assign(new Error("No se pudo conectar con Cartimex. Revise su internet."), { status: 0 });
  }
  let data = {};
  try { data = await res.json(); } catch { /* sin cuerpo */ }
  if (!res.ok) {
    if (res.status === 401 && !key) { forgetKey(); throw Object.assign(new Error("La API key fue rechazada o venció: " + detailText(data.detail)), { status: 401 }); }
    if (res.status === 429) throw Object.assign(new Error("Demasiadas consultas en un minuto. Espere un momento."), { status: 429 });
    throw Object.assign(new Error(detailText(data.detail) || `Error ${res.status} de Cartimex`), { status: res.status, data });
  }
  return data;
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

/* ---------- Proveedores con inventario cifrado (Tecnomega, Intcomex) ---------- */
const b64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
async function snapDecrypt(file, secret) {
  const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), "PBKDF2", false, ["deriveKey"]);
  const key = await crypto.subtle.deriveKey({ name: "PBKDF2", hash: "SHA-256", salt: b64(file.salt), iterations: file.iter },
    base, { name: "AES-GCM", length: 256 }, false, ["decrypt"]);
  let plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: b64(file.iv) }, key, b64(file.data));
  if (file.gzip) plain = await new Response(new Blob([plain]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
  return JSON.parse(new TextDecoder().decode(plain));
}
async function snapFetchFile(prov) {
  let last;
  for (const u of [RAW + SNAP_CFG[prov].archivo, SNAP_CFG[prov].archivo]) {
    try {
      const r = await fetch(u + "?t=" + Date.now(), { cache: "no-store" });
      if (r.ok) return await r.json();
      last = new Error("HTTP " + r.status);
    } catch (e) { last = e; }
  }
  throw new Error(`No se pudo descargar el inventario de ${SNAP_CFG[prov].nombre} (${last && last.message})`);
}
const norm = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase();
const alnum = (s) => norm(s).replace(/[^A-Z0-9]/g, "");
function snapProducto(prov, x) {
  const num = typeof x.st === "number";
  const iva = x.iva ?? SNAP_IVA;
  return {
    prov, codigo: x.c, pn: x.pn || "", sku: x.sku || "", nombre: x.n, marca: x.m || "", categoria: x.l || "",
    encontrado: true, precio: round2(x.p), iva_pct: iva, iva_real: x.iva != null,
    precio_iva: x.pi != null ? round2(x.pi) : round2(x.p * (1 + iva / 100)),
    stock_n: num ? x.st : null, stock_txt: num ? String(x.st) : String(x.st || "—"),
    pocos: num ? x.st < 5 : String(x.st).includes("<"),
    _h: norm(`${x.n} ${x.c} ${x.sku || ""} ${x.pn || ""} ${x.l || ""} ${x.m || ""}`), _a: alnum(`${x.c} ${x.sku || ""} ${x.pn || ""} ${x.n}`),
  };
}
async function snapLoad(prov, secret, force = false) {
  const S = SNAP[prov];
  if (S.items && !force) return S.items;
  if (S.loading && !force) return S.loading;
  S.loading = (async () => {
    if (SNAP_CFG[prov].vivo) return liveLoad(prov, secret);
    const file = await snapFetchFile(prov);
    let rows;
    try { rows = await snapDecrypt(file, secret); }
    catch { throw Object.assign(new Error(`La llave no abre el inventario de ${SNAP_CFG[prov].nombre}. Revísela.`), { badToken: true }); }
    S.items = rows.map((x) => snapProducto(prov, x));
    S.actualizado = file.actualizado; S.ambiente = file.ambiente || null;
    return S.items;
  })();
  try { return await S.loading; } finally { S.loading = null; }
}
// IDC: API en vivo con CORS habilitado para este sitio (lista completa de productos con stock)
async function liveLoad(prov, secret) {
  const S = SNAP[prov], c = SNAP_CFG[prov];
  let r;
  try { r = await fetch(c.vivo, { headers: { Authorization: secret }, cache: "no-store", referrerPolicy: "no-referrer" }); }
  catch { throw new Error(`No se pudo conectar con ${c.nombre}. Revise su internet.`); }
  if (r.status === 401 || r.status === 403) throw Object.assign(new Error(`${c.nombre} rechazó el token. Revíselo.`), { badToken: true });
  if (!r.ok) throw new Error(`${c.nombre} respondió con error ${r.status}. Intente más tarde.`);
  const rows = await r.json();
  S.items = rows.map((x) => snapProducto(prov, {
    c: String(x.codigo), n: String(x.nombre || ""), l: x.categoria || "", st: Number(x.stock_total) || 0,
    p: Number(x.pvp4_neto) || 0, pi: Number(x.pvp4_con_iva) || 0,
    iva: x.pvp4_neto > 0 ? Math.round((x.pvp4_con_iva / x.pvp4_neto - 1) * 100) : 15,
  })).filter((p) => p.precio > 0);
  S.actualizado = new Date().toISOString(); S.ambiente = "vivo";
  return S.items;
}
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
  if (S.ambiente === "vivo") return `Precios y stock en vivo · ${S.items.length} productos con stock (consultado ${d.toLocaleTimeString("es-EC", { timeStyle: "short" })})`;
  const test = S.ambiente === "test" ? "⚠ AMBIENTE DE PRUEBAS de Intcomex: precios y stock NO reales · " : "";
  return `${test}Inventario actualizado ${when}${mins > 90 ? " ⚠ hace más de " + Math.floor(mins / 60) + " h" : ""} · ${S.items.length} productos`;
}

/* ---------- acceso: bóveda local cifrada ---------- */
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
  const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: b64(v.iv) }, key, b64(v.data));
  return JSON.parse(dec.decode(plain));
}
async function saveVault() {
  const v = readVault();
  if (!vaultKey || !v) return;
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, vaultKey, enc.encode(JSON.stringify({ cx: state.key, ...state.creds })));
  store.set(K_VAULT, JSON.stringify({ v: 1, salt: v.salt, iv: toB64(iv), data: toB64(data) }));
}
async function rememberSession() { // la llave derivada vive solo en esta pestaña (se borra al cerrarla)
  try { store.set(K_SESS, toB64(await crypto.subtle.exportKey("raw", vaultKey)), sessionStorage); } catch { /* sin sesión */ }
}
async function resumeSession() {
  const raw = store.get(K_SESS, sessionStorage), v = readVault();
  if (!raw || !v) return false;
  try {
    vaultKey = await crypto.subtle.importKey("raw", b64(raw), { name: "AES-GCM" }, true, ["encrypt", "decrypt"]);
    const d = await openVault(v, vaultKey);
    state.key = d.cx || ""; state.creds = { tm: d.tm || "", ix: d.ix || "", idc: d.idc || "" };
    return true;
  } catch { store.del(K_SESS, sessionStorage); vaultKey = null; return false; }
}
function lock() { vaultKey = null; state.key = ""; state.creds = {}; for (const k in SNAP) SNAP[k].items = null; store.del(K_SESS, sessionStorage); }

function show(id) { for (const s of ["#login", "#keySetup", "#app"]) $(s).hidden = s !== id; }
function prepLogin() {
  const first = !readVault();
  $("#loginTitle").textContent = first ? "Crear clave de acceso" : "Acceso";
  $("#loginHint").textContent = first
    ? "Primera vez en este equipo: la clave que escriba protegerá (cifrará) las llaves de sus proveedores guardadas en este navegador. Use al menos 8 caracteres."
    : "Escriba su clave para abrir las llaves guardadas en este equipo.";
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
      vaultKey = key; state.key = d.cx || ""; state.creds = { tm: d.tm || "", ix: d.ix || "", idc: d.idc || "" };
    } else {
      if (pw.length < 5) return setMsg($("#loginMsg"), "Use una clave de al menos 5 caracteres (recomendado 8 o más).", "error");
      const salt = toB64(crypto.getRandomValues(new Uint8Array(16)));
      vaultKey = await deriveVaultKey(pw, salt);
      store.set(K_VAULT, JSON.stringify({ v: 1, salt, iv: "", data: "" }));
      // migrar llaves que versiones anteriores dejaron sin cifrar
      state.key = store.get(K_LEGACY[0]) || store.get(K_LEGACY[0], sessionStorage) || "";
      state.creds = { tm: store.get(K_LEGACY[1]) || "" };
      await saveVault();
    }
    for (const k of K_LEGACY) { store.del(k); store.del(k, sessionStorage); }
    setMsg($("#loginMsg"), "");
    await rememberSession();
    next();
  } catch { setMsg($("#loginMsg"), "Este navegador no permite cifrar datos (use Chrome, Edge, Safari o Firefox actualizados).", "error"); }
});
$("#keyForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const key = $("#apikey").value.trim();
  setMsg($("#keyMsg"), "Verificando con Cartimex…");
  try {
    await cx("GET", "/cuenta", { key });
    state.key = key; await saveVault();
    $("#apikey").value = "";
    next();
  } catch (err) { setMsg($("#keyMsg"), err.message, "error"); }
});
function forgetKey() { state.key = ""; saveVault(); }
$("#forgetKey").addEventListener("click", () => {
  if (!confirm("¿Borrar de este navegador las llaves de los proveedores y la clave de acceso? Tendrá que crearlas de nuevo.")) return;
  lock(); store.del(K_VAULT); booted = false; show("#login"); prepLogin();
});
$("#logout").addEventListener("click", () => { lock(); booted = false; show("#login"); prepLogin(); });

async function next() {
  if (!vaultKey && !(await resumeSession())) { show("#login"); prepLogin(); return; }
  if (!state.key) return show("#keySetup");
  show("#app"); boot();
}

let booted = false;
function boot() {
  if (booted) return; booted = true;
  newReference();
  cx("GET", "/cuenta").then((c) => {
    $("#cuenta").textContent = `${c.cliente} · Cartimex nivel ${c.nivel_precio} · clave vence ${c.vence}`;
  }).catch((err) => setMsg($("#searchMsg"), err.message, "error"));
  cx("GET", "/direcciones").then((d) => {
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
  document.querySelector("#results .col-gye").textContent = snap ? "Stock" : "GYE";
  document.querySelector("#cart .col-gye").textContent = snap ? "Stock" : "GYE";
  $("#ordersCard").hidden = snap;
  $("#notaHint").hidden = snap;
  $("#tmEmailField").hidden = !snap;
  $("#copyOrder").hidden = !snap;
  $("#waOrder").hidden = !snap;
  $("#submitOrder").textContent = snap ? "Preparar correo de pedido" : "Subir orden a Cartimex";
  $("#tLabel").colSpan = snap ? 6 : 7;
  if (snap) {
    $("#tmEmailLabel").textContent = `Correo de su vendedor en ${nombre} (se recuerda en este equipo)`;
    $("#tmEmailHint").textContent = `${nombre} aún no recibe pedidos desde este portal: el pedido se arma como correo o WhatsApp listo para enviar.`;
    $("#tmEmail").value = store.get(emailKey(prov)) || "";
    $("#tmSetupHint").innerHTML = `Pegue la <b>${SNAP_CFG[prov].llave}</b> (${SNAP_CFG[prov].ayuda}). Se guarda cifrada con su clave de acceso, solo en este navegador, y sirve para descifrar el inventario.`;
    $("#tmToken").placeholder = SNAP_CFG[prov].llave;
    $("#tmSetupBtn").textContent = "Conectar " + nombre;
  }
  // opciones de entrega del proveedor (se conservan las direcciones de Cartimex)
  const sel = $("#entrega");
  [...sel.options].forEach((o) => { if (!o.dataset.prov) o.remove(); else o.hidden = o.dataset.prov !== prov; });
  for (const [v, t] of ENTREGAS[prov].slice().reverse()) sel.prepend(el("option", { value: v }, t));
  sel.selectedIndex = 0;
  // resultados y carrito del proveedor elegido
  $("#results tbody").replaceChildren(); $("#results").hidden = true; $("#more").hidden = true;
  setMsg($("#searchMsg"), ""); setMsg($("#orderMsg"), "");
  loadCart(); renderCart();
  if (snap) initSnap(); else { $("#tmSetup").hidden = true; $("#provInfo").textContent = "Precios y stock en vivo"; loadOrders(); }
  if ($("#q").value.trim().length >= 2) search(1);
}

async function initSnap() {
  const prov = state.prov, secret = state.creds[SNAP_CFG[prov].cred];
  $("#tmSetup").hidden = !!secret; setMsg($("#tmMsg"), "");
  $("#provInfo").textContent = secret ? "Cargando inventario…" : "";
  if (!secret) { $("#tmToken").focus(); return; }
  try {
    await snapLoad(prov, secret);
    if (state.prov !== prov) return;
    $("#provInfo").textContent = snapInfo(prov);
    if ($("#q").value.trim().length >= 2) search(1);
  } catch (err) {
    $("#provInfo").textContent = "";
    if (err.badToken) { state.creds[SNAP_CFG[prov].cred] = ""; saveVault(); $("#tmSetup").hidden = false; }
    setMsg($("#tmSetup").hidden ? $("#searchMsg") : $("#tmMsg"), err.message, "error");
  }
}
$("#tmSetup").addEventListener("submit", async (e) => {
  e.preventDefault();
  const prov = state.prov;
  const secret = $("#tmToken").value.trim().replace(/^.*token=/, "");
  setMsg($("#tmMsg"), `Abriendo inventario de ${SNAP_CFG[prov].nombre}…`);
  try {
    await snapLoad(prov, secret, true);
    state.creds[SNAP_CFG[prov].cred] = secret; await saveVault(); $("#tmToken").value = "";
    $("#tmSetup").hidden = true; setMsg($("#tmMsg"), "");
    $("#provInfo").textContent = snapInfo(prov);
    $("#q").focus();
    if ($("#q").value.trim().length >= 2) search(1);
  } catch (err) { setMsg($("#tmMsg"), err.message, "error"); }
});
$("#tmEmail").addEventListener("change", () => store.set(emailKey(state.prov), $("#tmEmail").value.trim()));

/* ---------- búsqueda ---------- */
$("#searchForm").addEventListener("submit", (e) => { e.preventDefault(); search(1); });
$("#soloDisp").addEventListener("change", () => { if ($("#q").value.trim().length >= 2) search(1); });
$("#more").addEventListener("click", () => search(state.page + 1, true));

async function search(page, append = false) {
  const q = $("#q").value.trim();
  if (q.length < 2) return;
  state.q = q; state.page = page;
  $("#more").hidden = true;
  if (isSnap()) {
    const prov = state.prov, nombre = cfg().nombre;
    if (!SNAP[prov].items) { setMsg($("#searchMsg"), state.creds[cfg().cred] ? `Cargando inventario de ${nombre}…` : `Primero conecte ${nombre} con su llave.`, "error"); return; }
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

function stockCells(p) {
  if (isSnap(p.prov)) {
    const tip = p.prov === "tecnomega" ? "Tecnomega solo informa si hay 5 o más, o menos de 5" : `Unidades disponibles informadas por ${SNAP_CFG[p.prov].nombre} (todas sus bodegas)`;
    return [
      el("td", { class: "num col-gye stock-txt" + (p.pocos ? " stock-low" : "") + (p.stock_n === 0 ? " stock-0" : ""), title: tip },
        p.stock_txt.replace(">=", "≥ ").replace("<", "< ")),
      el("td", { class: "num col-uio" }, "—"),
    ];
  }
  const cell = (main, other, cls) => el("td", { class: "num " + cls + (main + other ? "" : " stock-0"), title: `Mostrador: ${main} · Otras bodegas: ${other}` },
    String(main + other), other ? el("span", { class: "sub" }, `${main} mostr. + ${other}`) : null);
  return [cell(p.gye_mostrador, p.gye_otras, "col-gye"), cell(p.uio_mostrador, p.uio_otras, "col-uio")];
}
function priceCells(p) {
  const lista = p.promocion && p.precio_lista > p.precio ? el("span", { class: "strike" }, money(p.precio_lista)) : null;
  return [
    el("td", { class: "num" }, lista, money(p.precio)),
    el("td", { class: "num" }, money(p.precio_iva), el("span", { class: "sub" }, `IVA ${p.iva_pct}%${isSnap(p.prov) && !p.iva_real ? " (supuesto)" : ""}`)),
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
  if (l.prov === "intcomex" || l.prov === "idc") return l.stock_n != null && l.cantidad > l.stock_n ? `${SNAP_CFG[l.prov].nombre} informa ${l.stock_n} disponibles: confirme stock` : "";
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
  if (isSnap()) {
    const prov = state.prov;
    await snapLoad(prov, state.creds[cfg().cred], true);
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
    `${i + 1}. ${l.cantidad} x ${l.codigo}${l.pn && alnum(l.pn) !== alnum(l.codigo) ? " (PN " + l.pn + ")" : ""} - ${l.nombre}\n   Precio ref. ${money(l.precio)} + IVA${l.comentario ? "\n   Nota: " + l.comentario.trim() : ""}`);
  return [
    `Pedido TECNOSMART · Ref. ${$("#ref").value.trim()}`,
    "",
    ...lines,
    "",
    `Subtotal referencial: ${money(sub)} + IVA (total aprox. ${money(tot)})`,
    `Entrega: ${$("#entrega").selectedOptions[0].textContent}`,
    $("#comentario").value.trim() ? `Comentario: ${$("#comentario").value.trim()}` : null,
    "",
    "Por favor confirmar disponibilidad, precio y número de pedido. Gracias.",
  ].filter((x) => x !== null).join("\n");
}

$("#copyOrder").addEventListener("click", async () => {
  if (!(await validateOrder())) return;
  try { await navigator.clipboard.writeText(orderText()); setMsg($("#orderMsg"), "Pedido copiado. Péguelo en el correo o chat de su vendedor.", "ok"); }
  catch { setMsg($("#orderMsg"), "No se pudo copiar automáticamente.", "error"); }
});
$("#waOrder").addEventListener("click", async () => {
  if (!(await validateOrder())) return;
  window.open("https://wa.me/?text=" + encodeURIComponent(orderText()), "_blank", "noopener");
  logOrder({ medio: "whatsapp" });
});

$("#orderForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  if (state.sending || !state.cart.length) return;
  if (!(await validateOrder())) return;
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
  const href = "mailto:" + encodeURIComponent(to).replace("%40", "@") + "?subject=" + encodeURIComponent(subject) + "&body=" + encodeURIComponent(orderText());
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
    $("#orders").hidden = !list.length;
    $("#ordersMsg").textContent = list.length ? "" : "No hay órdenes en los últimos 60 días.";
  } catch (err) { $("#ordersMsg").textContent = "No se pudieron cargar las órdenes: " + err.message; }
}

next();
