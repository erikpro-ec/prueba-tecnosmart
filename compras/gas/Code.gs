/**
 * Compras Tecnosmart · Servidor (Google Apps Script)
 *
 * 1. Verificación de usuarios: código de 7 dígitos al correo @tecnosmart.com.ec autorizado
 *    (vence en 4 min, máx. 5 intentos, máx. 3 envíos cada 4 h). Pase firmado válido DIAS_SESION días.
 * 2. Intermediario con los proveedores: las llaves de Cartimex, Tecnomega, IDC y XPC viven SOLO aquí
 *    (Propiedades del script). Los usuarios nunca las ven.
 * 3. Permisos: solo AUTORIZADOS usan el portal; solo COMPRADORES suben pedidos.
 * 4. Registro en la hoja «Accesos Compras Tecnosmart» y aviso por correo a bodega y gerencia de cada pedido por API.
 *
 * Publicación y llaves: ver compras/gas/LEEME.md
 * Revocar TODOS los accesos: borre la propiedad SECRET. Quitar a una persona: bórrela de AUTORIZADOS y vuelva a implementar.
 */
var DOMINIO = "@tecnosmart.com.ec";
var AUTORIZADOS = ["angie", "sebastian", "asesor3", "asesor1", "carlos", "guillermo", "erik", "hmendoza", "jzurita",
  "jcruz", "contador", "jonathan", "miguel", "daniel", "ronny"];
var COMPRADORES = ["erik", "sebastian", "miguel", "jonathan", "carlos"];
var COPIAS_PEDIDOS = ["bodega@tecnosmart.com.ec", "erik@tecnosmart.com.ec"];

var TTL_CODIGO = 240;            // segundos (4 min)
var MAX_INTENTOS = 5;            // intentos por código
var MAX_ENVIOS = 3;              // envíos por correo…
var VENTANA_ENVIOS = 4 * 3600;   // …cada 4 horas (segundos)
var DIAS_SESION = 3;             // el pase dura 3 días como máximo
var CACHE_LISTAS = 300;          // segundos que se reutiliza el inventario de Tecnomega / IDC (5 min)

var CX_BASE = "https://www.cartimex.com/api/v1";
var TM_FEED = "https://www.tecnomega.com/sync/AREA01.php?token=";
var TM_SKU = "https://www.tecnomega.com/sync/AREA01_stockActual.php?token=";
var IDC_URL = "https://infinytek.ec/api/productos_stock_pvp4/productos?limit=5000";
var XPC_BASE_DEF = "http://190.57.190.196:20200/api"; // PRODUCCIÓN de XPC (pruebas era :83); cambie con XPC_URL
var MM_URL = "https://megamicroec.com:9173/Identity/serviceExterno";
var TM_SUCURSALES = { s3: "Matriz", s2: "Quito Sur", g1: "GYE Norte", g2: "GYE Sur" }; // ambiente de PRUEBAS documentado por XPC; cambie con la propiedad XPC_URL

/* ------------------------------------------------------------------ utilidades */
function props_() { return PropertiesService.getScriptProperties(); }
function cache_() { return CacheService.getScriptCache(); }
function out_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
function hex_(bytes) { return bytes.map(function (b) { return ("0" + (b & 255).toString(16)).slice(-2); }).join(""); }
function secret_() {
  var s = props_().getProperty("SECRET");
  if (!s) { s = Utilities.getUuid() + Utilities.getUuid(); props_().setProperty("SECRET", s); }
  return s;
}
function hmac_(txt) { return hex_(Utilities.computeHmacSha256Signature(txt, secret_())); }
function sha_(txt) { return hex_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, txt)); }
function usuario_(email) {
  email = String(email || "").trim().toLowerCase();
  if (email.slice(-DOMINIO.length) !== DOMINIO) return "";
  var u = email.slice(0, -DOMINIO.length);
  return AUTORIZADOS.indexOf(u) >= 0 ? u : "";
}
function esComprador_(email) { return COMPRADORES.indexOf(usuario_(email)) >= 0; }
function texto_(n) { return String(n || "").replace(/[<>&"]/g, "").replace(/\s+/g, " ").trim().slice(0, 60); }
function codigo7_() {
  var n = parseInt(Utilities.getUuid().replace(/-/g, "").slice(0, 12), 16);
  return String(1000000 + (n % 9000000));
}
function llave_(nombre) {
  var v = (props_().getProperty(nombre) || "").trim();
  if (!v) throw { http: 503, error: "Falta configurar la llave " + nombre + " en el servidor (Propiedades del script)." };
  return v;
}
// CacheService admite máx. 100 KB por clave: se guarda en trozos
function cachePut_(key, str) {
  var parts = [], n = 90000, map = {};
  for (var i = 0; i < str.length; i += n) parts.push(str.slice(i, i + n));
  if (parts.length > 30) return;
  parts.forEach(function (p, i) { map[key + ":" + i] = p; });
  map[key + ":n"] = String(parts.length);
  cache_().putAll(map, CACHE_LISTAS);
}
function cacheGet_(key) {
  var n = Number(cache_().get(key + ":n") || 0);
  if (!n) return null;
  var keys = []; for (var i = 0; i < n; i++) keys.push(key + ":" + i);
  var got = cache_().getAll(keys), out = "";
  for (var j = 0; j < n; j++) { if (got[keys[j]] == null) return null; out += got[keys[j]]; }
  return out;
}

/* ------------------------------------------------------------------ entrada */
function doGet(e) {
  var p = (e && e.parameter) || {};
  if (p.a === "ping") return out_({ ok: true });
  if (p.a === "check") return out_(check_(p.t));
  if (p.a === "estado") return out_(estado_());
  return out_({ ok: false, error: "Acción no válida" });
}
function doPost(e) {
  var b = {};
  try { b = JSON.parse((e && e.postData && e.postData.contents) || "{}"); } catch (x) { return out_({ ok: false, error: "Solicitud no válida" }); }
  try {
    if (b.a === "enviar" || b.a === "verificar") {
      var lock = LockService.getScriptLock(); lock.waitLock(15000);
      try { return out_(b.a === "enviar" ? enviar_(b) : verificar_(b)); } finally { lock.releaseLock(); }
    }
    if (b.a === "ixsubir") return out_(ixSubir_(b));
    // consulta-t1: micrositio público de Tecnomega (sin llaves ni sesión; solo lectura y con caché)
    if (b.a === "t1cat") return out_(tecnomega_());
    if (b.a === "t1det") return out_(t1Detalle_(b));
    var ses = check_(b.t);
    if (!ses.ok) return out_({ ok: false, auth: false, error: "Su acceso venció o fue revocado. Vuelva a verificar su correo." });
    if (b.a === "perfil") return out_({ ok: true, email: ses.email, nombre: ses.nombre, apellido: ses.apellido, exp: ses.exp, comprador: esComprador_(ses.email) });
    if (b.a === "cx") return out_(cartimex_(b, ses));
    if (b.a === "tm") return out_(tecnomega_());
    if (b.a === "tmsku") return out_(tecnomegaSku_(b));
    if (b.a === "idc") return out_(idc_());
    if (b.a === "xpc") return out_(xpc_());
    if (b.a === "ix") return out_(intcomex_());
    if (b.a === "mm") return out_(megamicro_());
    if (b.a === "jv") return out_(jvGlobal_());
    return out_({ ok: false, error: "Acción no válida" });
  } catch (err) {
    return out_({ ok: false, status: (err && err.http) || 500, error: (err && err.error) || String(err) });
  }
}

/* ------------------------------------------------------------------ verificación */
function enviar_(b) {
  var email = String(b.email || "").trim().toLowerCase(), nom = texto_(b.nombre), ape = texto_(b.apellido);
  if (email.slice(-DOMINIO.length) !== DOMINIO) return { ok: false, error: "Use su correo @tecnosmart.com.ec" };
  if (!usuario_(email)) { log_("correo no autorizado", email, nom + " " + ape); return { ok: false, error: "Este correo no está autorizado para Compras Tecnosmart. Pida acceso a gerencia." }; }
  if (nom.length < 2 || ape.length < 2) return { ok: false, error: "Escriba su nombre y apellido" };
  var key = "envios:" + email, ahora = Date.now();
  var envios = JSON.parse(props_().getProperty(key) || "[]").filter(function (t) { return ahora - t < VENTANA_ENVIOS * 1000; });
  if (envios.length >= MAX_ENVIOS) {
    var min = Math.ceil((VENTANA_ENVIOS * 1000 - (ahora - envios[0])) / 60000);
    return { ok: false, error: "Ya se enviaron 3 códigos en las últimas 4 horas. Podrá pedir otro en " + min + " min.", espera: min };
  }
  var codigo = codigo7_();
  cache_().put("cod:" + email, JSON.stringify({ h: sha_(codigo + "|" + email), exp: ahora + TTL_CODIGO * 1000, i: 0, n: nom, a: ape }), TTL_CODIGO);
  envios.push(ahora);
  props_().setProperty(key, JSON.stringify(envios));
  enviarCorreo_(email, "Su código de acceso a Compras Tecnosmart: " + codigo,
    "<p>Hola " + nom + ",</p><p>Su código para activar <b>Compras Tecnosmart</b> es:</p>" +
    "<p style='font-size:28px;font-weight:bold;letter-spacing:4px'>" + codigo + "</p>" +
    "<p>Vence en <b>4 minutos</b>. Si usted no lo pidió, ignore este correo y avise a gerencia.</p>");
  log_("código enviado", email, nom + " " + ape);
  return { ok: true, expira: TTL_CODIGO, restantes: MAX_ENVIOS - envios.length };
}

function verificar_(b) {
  var email = String(b.email || "").trim().toLowerCase(), codigo = String(b.codigo || "").trim();
  if (!usuario_(email)) return { ok: false, error: "Correo no autorizado" };
  if (!/^\d{7}$/.test(codigo)) return { ok: false, error: "El código tiene 7 dígitos" };
  var raw = cache_().get("cod:" + email);
  if (!raw) return { ok: false, error: "El código venció o no existe. Solicite uno nuevo.", vencido: true };
  var c = JSON.parse(raw), ahora = Date.now();
  if (c.exp < ahora) { cache_().remove("cod:" + email); return { ok: false, error: "El código venció. Solicite uno nuevo.", vencido: true }; }
  if (sha_(codigo + "|" + email) !== c.h) {
    c.i++;
    if (c.i >= MAX_INTENTOS) { cache_().remove("cod:" + email); log_("código bloqueado por intentos", email, c.n + " " + c.a); return { ok: false, error: "Demasiados intentos. Solicite un código nuevo.", vencido: true }; }
    cache_().put("cod:" + email, JSON.stringify(c), Math.max(1, Math.floor((c.exp - ahora) / 1000)));
    return { ok: false, error: "Código incorrecto. Le quedan " + (MAX_INTENTOS - c.i) + " intentos." };
  }
  cache_().remove("cod:" + email);
  var exp = ahora + DIAS_SESION * 86400000;
  var payload = email + "|" + c.n + "|" + c.a + "|" + exp;
  var token = Utilities.base64EncodeWebSafe(payload, Utilities.Charset.UTF_8) + "." + hmac_(payload);
  log_("acceso activado", email, c.n + " " + c.a);
  return { ok: true, token: token, exp: exp, email: email, nombre: c.n, apellido: c.a, comprador: esComprador_(email) };
}

function check_(t) {
  try {
    var parts = String(t || "").split(".");
    if (parts.length !== 2) return { ok: false };
    var payload = Utilities.newBlob(Utilities.base64DecodeWebSafe(parts[0])).getDataAsString("UTF-8");
    if (hmac_(payload) !== parts[1]) return { ok: false };
    var f = payload.split("|");
    if (Number(f[3]) < Date.now()) return { ok: false, vencido: true };
    if (!usuario_(f[0])) return { ok: false, revocado: true }; // ya no está en AUTORIZADOS
    return { ok: true, email: f[0], nombre: f[1], apellido: f[2], exp: Number(f[3]) };
  } catch (x) { return { ok: false }; }
}

/* ------------------------------------------------------------------ proveedores */
var CX_RUTAS = { "GET /cuenta": 1, "GET /productos": 1, "POST /stock/bulk": 1, "GET /direcciones": 1, "GET /ordenes": 1, "POST /ordenes": 1 };

function cartimex_(b, ses) {
  var metodo = String(b.method || "GET").toUpperCase(), ruta = String(b.path || "");
  if (!CX_RUTAS[metodo + " " + ruta]) return { ok: false, status: 400, error: "Consulta a Cartimex no permitida" };
  var esPedido = metodo === "POST" && ruta === "/ordenes";
  if (esPedido && !esComprador_(ses.email)) return { ok: false, status: 403, error: "Su usuario no está autorizado para subir pedidos." };
  var qs = [];
  var params = b.params || {};
  Object.keys(params).forEach(function (k) { if (/^[a-z_]+$/.test(k)) qs.push(encodeURIComponent(k) + "=" + encodeURIComponent(String(params[k]).slice(0, 100))); });
  var opt = { method: metodo.toLowerCase(), muteHttpExceptions: true, headers: { "X-API-Key": llave_("CARTIMEX_KEY"), Accept: "application/json" } };
  if (metodo === "POST") { opt.contentType = "application/json"; opt.payload = JSON.stringify(b.body || {}); }
  var r = UrlFetchApp.fetch(CX_BASE + ruta + (qs.length ? "?" + qs.join("&") : ""), opt);
  var data; try { data = JSON.parse(r.getContentText()); } catch (x) { data = { detail: r.getContentText().slice(0, 300) }; }
  var code = r.getResponseCode();
  if (esPedido) {
    log_("pedido Cartimex " + (code < 300 ? "creado " + (data.orden || "") : "rechazado " + code), ses.email, ses.nombre + " " + ses.apellido);
    if (code < 300) avisarPedido_("Cartimex", b.body, data, ses);
  }
  return { ok: code < 300, status: code, data: data };
}

function tecnomega_() {
  var hit = cacheGet_("tm");
  if (hit) return { ok: true, items: JSON.parse(hit), cache: true };
  var r = UrlFetchApp.fetch(TM_FEED + encodeURIComponent(llave_("TECNOMEGA_TOKEN")), { muteHttpExceptions: true });
  if (r.getResponseCode() !== 200) return { ok: false, status: 502, error: "Tecnomega respondió " + r.getResponseCode() };
  var raw = JSON.parse(r.getContentText());
  if (!Array.isArray(raw)) return { ok: false, status: 502, error: "Respuesta inesperada de Tecnomega" };
  var items = raw.map(function (p) {
    return { c: String(p.Codigo || "").trim(), n: String(p.Nombre || "").trim(), sku: String(p.SKU || "").trim(), pn: String(p.Num_Parte || "").trim(),
      l: String(p.Linea || "").trim(), m: String(p.Marca || "").trim(), st: String(p.Stock || "").trim(), p: Number(p.Precio) || 0 };
  }).filter(function (x) { return x.c && x.p > 0; });
  cachePut_("tm", JSON.stringify(items));
  props_().setProperty("TM_ULTIMA", new Date().toISOString());
  return { ok: true, items: items };
}

// Precio y stock al momento por código de Tecnomega, total y por sucursal (s3 Matriz, s2 Quito Sur, g1 GYE Norte, g2 GYE Sur).
// Máx. 30 códigos por consulta (5 llamadas por código, en paralelo). Se guarda 5 min en caché por código.
function tecnomegaSku_(b) {
  var skus = (b.skus || []).map(String).filter(function (s) { return /^[A-Za-z0-9\-_.\/]{3,40}$/.test(s); }).slice(0, 30);
  var tok = encodeURIComponent(llave_("TECNOMEGA_TOKEN")), out = {}, pend = [];
  skus.forEach(function (s) { var c = cache_().get("tmsku:" + s); if (c) out[s] = JSON.parse(c); else pend.push(s); });
  var sucs = Object.keys(TM_SUCURSALES), reqs = [];
  pend.forEach(function (s) { // Tecnomega exige la sucursal: el total se calcula con las 4
    sucs.forEach(function (k) { reqs.push({ url: TM_SKU + tok + "&sku=" + encodeURIComponent(s) + "&sucursal=" + k, muteHttpExceptions: true }); });
  });
  var resp = reqs.length ? UrlFetchApp.fetchAll(reqs) : [];
  var leer = function (r) { try { var d = JSON.parse(r.getContentText()); return Array.isArray(d) && d[0] ? { p: Number(d[0].priceD) || 0, st: String(d[0].stock || "").trim() } : null; } catch (x) { return null; } };
  pend.forEach(function (s, i) {
    var suc = {}, precio = 0, hay = false;
    sucs.forEach(function (k, j) { var v = leer(resp[i * sucs.length + j]); if (v) { hay = true; suc[k] = v.st; if (v.p) precio = v.p; } else suc[k] = ""; });
    var vals = sucs.map(function (k) { return suc[k]; });
    var total = vals.indexOf(">=5") >= 0 ? ">=5" : vals.filter(function (v) { return v === "<5"; }).length >= 2 ? ">=2" : vals.indexOf("<5") >= 0 ? "<5" : "0";
    var tot = hay && precio ? { p: precio, st: total, suc: suc } : null; // null = código no existe
    out[s] = tot;
    cache_().put("tmsku:" + s, JSON.stringify(tot), CACHE_LISTAS);
  });
  return { ok: true, items: out, sucursales: TM_SUCURSALES };
}

function idc_() {
  var hit = cacheGet_("idc");
  if (hit) return { ok: true, items: JSON.parse(hit), cache: true };
  var r = UrlFetchApp.fetch(IDC_URL, { muteHttpExceptions: true, headers: { Authorization: llave_("IDC_TOKEN") } });
  if (r.getResponseCode() !== 200) return { ok: false, status: 502, error: "IDC respondió " + r.getResponseCode() };
  var items = JSON.parse(r.getContentText());
  cachePut_("idc", JSON.stringify(items));
  props_().setProperty("IDC_ULTIMA", new Date().toISOString());
  return { ok: true, items: items };
}

/* XPC Mayoristas: usuario y clave → token (JWT) → productos. Se guarda el token mientras sea válido. */
function xpcBase_() { return (props_().getProperty("XPC_URL") || XPC_BASE_DEF).replace(/\/+$/, ""); }
function xpcToken_(forzar) {
  if (!forzar) { var t = cache_().get("xpc:token"); if (t) return t; }
  var r = UrlFetchApp.fetch(xpcBase_() + "/Autenticar", {
    method: "post", contentType: "application/json", muteHttpExceptions: true,
    payload: JSON.stringify({ nombreUsuario: llave_("XPC_USUARIO"), clave: llave_("XPC_CLAVE") }),
  });
  var d; try { d = JSON.parse(r.getContentText()); } catch (x) { d = {}; }
  if (r.getResponseCode() !== 200 || !d.token || d.resultado === false) throw { http: 502, error: "XPC rechazó el usuario o la clave (" + r.getResponseCode() + " " + (d.mensaje || "") + ")" };
  var ttl = 3000; // 50 min por defecto; si el JWT trae vencimiento se usa hasta 1 min antes
  try {
    var exp = JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(d.token.split(".")[1])).getDataAsString()).exp;
    if (exp) ttl = Math.max(60, Math.min(21600, Math.floor(exp - Date.now() / 1000 - 60)));
  } catch (x) { /* token sin vencimiento legible */ }
  cache_().put("xpc:token", d.token, ttl);
  return d.token;
}
function xpcGet_(ruta) {
  var r;
  for (var intento = 0; intento < 2; intento++) {
    r = UrlFetchApp.fetch(xpcBase_() + ruta, { muteHttpExceptions: true, headers: { Authorization: "Bearer " + xpcToken_(intento > 0), Accept: "application/json" } });
    if (r.getResponseCode() !== 401) break; // token vencido: se pide uno nuevo una vez
  }
  if (r.getResponseCode() !== 200) throw { http: 502, error: "XPC respondió " + r.getResponseCode() + " en " + ruta };
  return JSON.parse(r.getContentText());
}
function xpc_() {
  var hit = cacheGet_("xpc");
  if (hit) return { ok: true, items: JSON.parse(hit), cache: true };
  var cats = {};
  try { xpcGet_("/Categorias").forEach(function (c) { cats[String(c.codigo)] = String(c.categoria || c.codigo); }); } catch (x) { /* sin nombres de categoría */ }
  var raw = xpcGet_("/Productos");
  if (!Array.isArray(raw)) return { ok: false, status: 502, error: "Respuesta inesperada de XPC" };
  var items = raw.map(function (p) {
    var img = (p.imagenes || []).map(function (i) { return String((i && i.imagen) || ""); }).filter(function (u) { return /^https:\/\//.test(u); })[0] || "";
    return { c: String(p.sku || "").trim(), pn: String(p.nro_parte || "").trim(), n: String(p.descripcion || "").trim(),
      m: String(p.marca || p.etiqueta || "").trim(), l: cats[String(p.categoria)] || String(p.categoria || "").trim(),
      st: Number(p.stock) || 0, p: Number(p.precio) || 0, iva: p.iva != null ? Number(p.iva) : null,
      peso: Number(p.peso_kg) || null, img: img, gar: String(p.garantia || "").trim() };
  }).filter(function (x) { return x.c && x.p > 0; });
  cachePut_("xpc", JSON.stringify(items));
  props_().setProperty("XPC_ULTIMA", new Date().toISOString());
  return { ok: true, items: items };
}

// Megamicro puede envolver la lista (p. ej. {data: [...]}, {result: {productos: [...]}} o un texto JSON): se busca el arreglo de productos
function mmLista_(v, nivel) {
  if (nivel > 4 || v == null) return null;
  if (typeof v === "string") { try { return mmLista_(JSON.parse(v), nivel + 1); } catch (x) { return null; } }
  if (Array.isArray(v)) return v.length && typeof v[0] === "object" && ("skU_Mayorista" in v[0] || "nombre" in v[0] || "precio" in v[0]) ? v : (v.length ? null : v);
  if (typeof v === "object") { for (var k in v) { var l = mmLista_(v[k], nivel + 1); if (l) return l; } }
  return null;
}
/* JV Global Import (sistema Contífico): GET /producto/ con Authorization: <API_KEY>.
 * JV_API_KEY = llave que entregue JV; JV_PVP = nivel de precio asignado a Tecnosmart (pvp1..pvp4, por defecto pvp1). */
var JV_BASE = "https://api.contifico.com/sistema/api/v1/";
function jvGet_(ruta) {
  var r = UrlFetchApp.fetch(JV_BASE + ruta, { muteHttpExceptions: true, headers: { Authorization: llave_("JV_API_KEY"), Accept: "application/json" } });
  if (r.getResponseCode() === 401 || r.getResponseCode() === 403) throw { http: 502, error: "JV Global (Contífico) rechazó la llave JV_API_KEY (" + r.getResponseCode() + ")" };
  if (r.getResponseCode() !== 200) throw { http: 502, error: "JV Global (Contífico) respondió " + r.getResponseCode() + " en " + ruta };
  return JSON.parse(r.getContentText());
}
function jvGlobal_() {
  var hit = cacheGet_("jv");
  if (hit) return { ok: true, items: JSON.parse(hit), cache: true };
  var nivel = (props_().getProperty("JV_PVP") || "pvp1").trim().toLowerCase();
  var cats = {};
  try { (jvGet_("categoria/") || []).forEach(function (c) { cats[c.id] = c.nombre || c.descripcion || ""; }); } catch (x) { /* sin nombres */ }
  var raw = jvGet_("producto/");
  if (!Array.isArray(raw)) raw = raw.results || raw.data || [];
  var items = raw.filter(function (p) { return p.estado === "A" && (p.tipo || "PRO") === "PRO"; }).map(function (p) {
    var img = typeof p.imagen === "string" ? p.imagen : (p.imagen && (p.imagen.url || p.imagen.imagen)) || "";
    return { c: String(p.codigo || p.id).trim(), pn: String(p.codigo_proveedor || p.codigo_barra || "").trim(), n: String(p.nombre || "").trim(),
      m: String(p.marca_nombre || "").trim(), l: cats[p.categoria_id] || "", st: Math.max(0, Number(p.cantidad_stock) || 0),
      p: Number(p[nivel]) || 0, iva: Number(p.porcentaje_iva) === 0 ? 0 : 15, img: /^https:\/\//.test(img) ? img : "", id: p.id };
  }).filter(function (x) { return x.c && x.p > 0; });
  cachePut_("jv", JSON.stringify(items));
  props_().setProperty("JV_ULTIMA", new Date().toISOString());
  return { ok: true, items: items };
}

/* Megamicro: un POST devuelve todos los productos publicados con stock de su bodega de Quito (precio sin IVA). */
/* Detalle público para consulta-t1: stock por bodega (tecnomegaSku_) + foto desde la tienda web de Tecnomega. */
function t1Detalle_(b) {
  var skus = (b.skus || []).map(String).filter(function (s) { return /^[A-Za-z0-9\-_.\/]{3,40}$/.test(s); }).slice(0, 20);
  var det = tecnomegaSku_({ skus: skus }).items, img = {}, pend = [];
  skus.forEach(function (s) { var c = cache_().get("tmimg:" + s); if (c !== null) img[s] = c; else pend.push(s); });
  var resp = pend.length ? UrlFetchApp.fetchAll(pend.map(function (s) { return { url: "https://tecnomegastore.ec/product/x?code=" + encodeURIComponent(s), muteHttpExceptions: true, followRedirects: true }; })) : [];
  pend.forEach(function (s, i) {
    var m = resp[i].getResponseCode() === 200 ? resp[i].getContentText().match(new RegExp("assets/images/main/(\\d+)/" + s.replace(/[^A-Za-z0-9]/g, "\\$&") + "\\.webp")) : null;
    img[s] = m ? "https://coretms.tecnomegastore.ec/" + m[0] : "";
    cache_().put("tmimg:" + s, img[s], 21600);
  });
  var out = {};
  skus.forEach(function (s) { out[s] = { det: det[s] || null, img: img[s] || "" }; });
  return { ok: true, items: out };
}

function megamicro_() {
  var hit = cacheGet_("mm");
  if (hit) return { ok: true, items: JSON.parse(hit), cache: true };
  var r = UrlFetchApp.fetch(MM_URL, { method: "post", contentType: "application/json", muteHttpExceptions: true,
    payload: JSON.stringify({ codigoCaja: Number(props_().getProperty("MM_CAJA") || 13), banLiqOfeDes: 0, precioIncluyeIva: false,
      usrCodigo: llave_("MM_USUARIO"), token: llave_("MM_TOKEN") }) });
  if (r.getResponseCode() !== 200) return { ok: false, status: 502, error: "Megamicro respondió " + r.getResponseCode() };
  var resp = JSON.parse(r.getContentText());
  var raw = mmLista_(resp, 0);
  if (!raw) return { ok: false, status: 502, error: "Megamicro: no encontré la lista de productos. Campos recibidos: " +
    (resp && typeof resp === "object" ? Object.keys(resp).join(", ") : typeof resp) + " · " + r.getContentText().slice(0, 200) };
  var num = function (v) { return Number(String(v == null ? "" : v).replace(",", ".")) || 0; };
  var items = raw.map(function (p) {
    var img = ((p.imagenes || [])[0] || {}).src || "";
    return { c: String(p.skU_Mayorista || p.sku_Mayorista || "").trim(), pn: String(p.skU_Fabrica || p.skU_Mayorista || "").trim(),
      n: String(p.nombre || p.descripcion || "").trim(), m: String(p.marca || "").trim(), l: String(p["categoría"] || p.categoria || "").trim(),
      st: num(p.inventario), p: num(p.precio), peso: num(p.peso) || null, img: /^https:\/\//.test(img) ? img : "" };
  }).filter(function (x) { return x.c && x.p > 0; });
  cachePut_("mm", JSON.stringify(items));
  props_().setProperty("MM_ULTIMA", new Date().toISOString());
  return { ok: true, items: items };
}

/* Intcomex (IWS, ambiente de PRUEBAS). Catálogo + precio/stock se arman 1 vez por hora con un activador
 * (función sincronizarIntcomex) y se guardan en un archivo de Drive; las búsquedas leen ese archivo. */
var IX_BASE = { test: "https://intcomex-test.apigee.net/v1/", prod: "https://intcomex-prod.apigee.net/v1/" };
function ixGet_(ruta) {
  var ts = new Date().toISOString().replace(/\.\d{3}Z$/, "Z");
  var api = llave_("IWS_API_KEY"), firma = sha_(api + "," + llave_("IWS_ACCESS_KEY") + "," + ts);
  var base = IX_BASE[(props_().getProperty("IWS_ENV") || "test")] || IX_BASE.test;
  return { url: base + ruta, muteHttpExceptions: true, headers: { Authorization: "Bearer apiKey=" + api + "&utcTimeStamp=" + ts + "&signature=" + firma, Accept: "application/json" } };
}
function sincronizarIntcomex() {
  if (props_().getProperty("IX_AMBIENTE") === "prod") return 0; // ya llega producción desde el servidor Odoo
  try { return sincronizarIntcomex_(); }
  catch (e) { props_().setProperty("IX_ERROR", new Date().toISOString() + " " + String((e && (e.error || e.message)) || e).slice(0, 300)); throw e; }
}
function sincronizarIntcomex_() {
  var r = UrlFetchApp.fetch(ixGet_("getcatalog?locale=es&format=json").url, ixGet_("getcatalog?locale=es&format=json"));
  if (r.getResponseCode() !== 200) throw new Error("Intcomex GetCatalog " + r.getResponseCode() + ": " + r.getContentText().slice(0, 200));
  var cat = JSON.parse(r.getContentText().replace(/^\uFEFF/, "")).filter(function (x) { return x.Type === "Physical"; });
  var info = {}, lotes = [];
  for (var i = 0; i < cat.length; i += 100) lotes.push(cat.slice(i, i + 100).map(function (x) { return encodeURIComponent(x.Sku); }).join(","));
  for (var j = 0; j < lotes.length; j += 8) { // 8 consultas en paralelo por vez
    var reqs = lotes.slice(j, j + 8).map(function (l) { return ixGet_("getproducts?skusList=" + l + "&locale=es&includePriceData=true&includeInventoryData=true"); });
    UrlFetchApp.fetchAll(reqs).forEach(function (resp) {
      if (resp.getResponseCode() !== 200) return;
      try { JSON.parse(resp.getContentText().replace(/^\uFEFF/, "")).forEach(function (p) { info[p.Sku] = p; }); } catch (x) { /* lote omitido */ }
    });
  }
  var items = cat.map(function (x) {
    var p = info[x.Sku] || {}, sub = x.Category && x.Category.Subcategories && x.Category.Subcategories[0];
    return { c: x.Sku, pn: x.Mpn || "", n: x.Description || "", m: (x.Brand && x.Brand.Description) || "",
      l: sub ? sub.Description : (x.Category && x.Category.Description) || "",
      p: p.Price ? Math.round(p.Price.UnitPrice * 100) / 100 : 0, st: typeof p.InStock === "number" ? p.InStock : null };
  }).filter(function (x) { return x.p > 0; });
  var json = JSON.stringify({ actualizado: new Date().toISOString(), items: items });
  var id = props_().getProperty("IX_FILE_ID");
  if (id) DriveApp.getFileById(id).setContent(json);
  else props_().setProperty("IX_FILE_ID", DriveApp.createFile("intcomex-compras-tecnosmart.json", json, "application/json").getId());
  cache_().remove("ix:n");
  props_().setProperties({ IX_ULTIMA: new Date().toISOString(), IX_TOTAL: String(items.length), IX_ERROR: "" });
  Logger.log("Intcomex: " + items.length + " productos con precio");
  return items.length;
}
/* Intcomex PRODUCCIÓN: el servidor Odoo (IP registrada en Intcomex) sube el catálogo cada hora con IX_SUBIR_CLAVE. */
function ixSubir_(b) {
  var clave = props_().getProperty("IX_SUBIR_CLAVE") || "";
  if (clave.length < 16 || String(b.clave || "") !== clave) return { ok: false, error: "Clave de subida inválida" };
  var items = (b.items || []).filter(function (x) { return x && x.c && Number(x.p) > 0; });
  if (items.length < 100) return { ok: false, error: "Catálogo incompleto (" + items.length + " productos); se conserva el anterior" };
  var json = JSON.stringify({ actualizado: new Date().toISOString(), ambiente: "prod", items: items });
  var id = props_().getProperty("IX_FILE_ID");
  if (id) DriveApp.getFileById(id).setContent(json);
  else props_().setProperty("IX_FILE_ID", DriveApp.createFile("intcomex-compras-tecnosmart.json", json, "application/json").getId());
  cache_().remove("ix:n");
  props_().setProperties({ IX_ULTIMA: new Date().toISOString(), IX_TOTAL: String(items.length), IX_ERROR: "", IX_AMBIENTE: "prod" });
  return { ok: true, productos: items.length };
}
function intcomex_() {
  var hit = cacheGet_("ix");
  if (hit) return JSON.parse(hit);
  var id = props_().getProperty("IX_FILE_ID");
  if (!id) return { ok: false, status: 503, error: "Intcomex aún no está sincronizado: ejecute instalarIntcomex en el servidor." };
  var d = JSON.parse(DriveApp.getFileById(id).getBlob().getDataAsString());
  var out = { ok: true, items: d.items, actualizado: d.actualizado, ambiente: d.ambiente || "test" };
  cachePut_("ix", JSON.stringify(out));
  return out;
}
/* Estado público (solo fechas, sin datos): cuándo se actualizó cada proveedor y si el activador horario existe. */
function estado_() {
  var trig = ScriptApp.getProjectTriggers().filter(function (t) { return t.getHandlerFunction() === "sincronizarIntcomex"; }).length;
  return { ok: true, ahora: new Date().toISOString(),
    intcomex: { ambiente: props_().getProperty("IX_AMBIENTE") || "test", ultima: props_().getProperty("IX_ULTIMA") || null, productos: Number(props_().getProperty("IX_TOTAL") || 0), activador_horario: trig > 0, error: props_().getProperty("IX_ERROR") || null },
    tecnomega: { ultima: props_().getProperty("TM_ULTIMA") || null, modo: "en vivo con caché de 5 min" },
    idc: { ultima: props_().getProperty("IDC_ULTIMA") || null, modo: "en vivo con caché de 5 min" },
    xpc: { ultima: props_().getProperty("XPC_ULTIMA") || null, modo: "en vivo con caché de 5 min" },
    megamicro: { ultima: props_().getProperty("MM_ULTIMA") || null, modo: "en vivo con caché de 5 min" },
    jvglobal: { ultima: props_().getProperty("JV_ULTIMA") || null, modo: "en vivo con caché de 5 min" } };
}

/** Ejecute UNA vez desde el editor: sincroniza Intcomex ahora y programa la actualización cada hora. */
function instalarIntcomex() {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === "sincronizarIntcomex") ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger("sincronizarIntcomex").timeBased().everyHours(1).create();
  return sincronizarIntcomex();
}

/* ------------------------------------------------------------------ correo y registro */
function avisarPedido_(prov, enviado, resp, ses) {
  try {
    var items = ((enviado && enviado.items) || []).map(function (i) { return "<li>" + i.cantidad + " × " + texto_(i.codigo) + "</li>"; }).join("");
    enviarCorreo_(COPIAS_PEDIDOS.concat([ses.email]).join(","), "Pedido " + prov + " " + (resp.orden || "") + " · ref. " + texto_(enviado && enviado.referencia),
      "<p><b>" + ses.nombre + " " + ses.apellido + "</b> (" + ses.email + ") subió un pedido a " + prov + ".</p>" +
      "<p>Orden: <b>" + texto_(resp.orden) + "</b> · Estado: " + texto_(resp.estado) + " · Total estimado: $" + (resp.total_estimado || "") + "</p>" +
      "<ul>" + items + "</ul><p>Nota: " + texto_(enviado && enviado.nota) + "</p>");
  } catch (x) { /* el aviso nunca debe impedir el pedido */ }
}

/**
 * Envía el correo. Si existe la propiedad REMITENTE (ej. compras@tecnosmart.com.ec) y ese correo está configurado
 * en Gmail como «Enviar como» (con el SMTP de Zoho), sale desde esa dirección. Si no, sale desde la cuenta de Google.
 * La contraseña SMTP NUNCA va en este código: se guarda en la configuración de Gmail (ver LEEME.md).
 */
function enviarCorreo_(to, asunto, html) {
  var de = (props_().getProperty("REMITENTE") || "").trim().toLowerCase();
  if (de && GmailApp.getAliases().map(function (a) { return a.toLowerCase(); }).indexOf(de) >= 0) {
    GmailApp.sendEmail(to, asunto, "", { htmlBody: html, from: de, name: "Compras Tecnosmart" });
  } else {
    MailApp.sendEmail({ to: to, subject: asunto, htmlBody: html, name: "Compras Tecnosmart" });
  }
}

function log_(evento, email, nombre) {
  try {
    var id = props_().getProperty("SHEET_ID"), ss;
    if (id) ss = SpreadsheetApp.openById(id);
    else { ss = SpreadsheetApp.create("Accesos Compras Tecnosmart"); props_().setProperty("SHEET_ID", ss.getId()); ss.getSheets()[0].appendRow(["Fecha", "Evento", "Correo", "Nombre"]); }
    ss.getSheets()[0].appendRow([new Date(), evento, email, nombre]);
  } catch (x) { /* el registro nunca debe impedir el acceso */ }
}

/** Ejecute esta función una vez desde el editor: autoriza permisos, crea la hoja y revisa las llaves. */
function probar() {
  secret_();
  var estado = ["CARTIMEX_KEY", "TECNOMEGA_TOKEN", "IDC_TOKEN", "XPC_USUARIO", "XPC_CLAVE", "MM_USUARIO", "MM_TOKEN", "JV_API_KEY"].map(function (k) { return k + ": " + (props_().getProperty(k) ? "configurada ✓" : "FALTA ✗"); });
  try { estado.push("Cartimex: " + JSON.stringify(cartimex_({ method: "GET", path: "/cuenta" }, { email: "", nombre: "", apellido: "" }).status)); } catch (x) { estado.push("Cartimex: " + (x.error || x)); }
  try { estado.push("Tecnomega: " + (tecnomega_().items || []).length + " productos"); } catch (x) { estado.push("Tecnomega: " + (x.error || x)); }
  try { estado.push("IDC: " + (idc_().items || []).length + " productos"); } catch (x) { estado.push("IDC: " + (x.error || x)); }
  try { estado.push("JV Global (" + (props_().getProperty("JV_PVP") || "pvp1") + "): " + (jvGlobal_().items || []).length + " productos"); } catch (x) { estado.push("JV Global: " + (x.error || x)); }
  try { estado.push("Megamicro: " + (megamicro_().items || []).length + " productos"); } catch (x) { estado.push("Megamicro: " + (x.error || x)); }
  try { estado.push("XPC (" + xpcBase_() + "): " + (xpc_().items || []).length + " productos"); } catch (x) { estado.push("XPC: " + (x.error || x)); }
  log_("prueba de instalación", Session.getActiveUser().getEmail() || "-", estado.join(" · "));
  enviarCorreo_(Session.getActiveUser().getEmail(), "Compras Tecnosmart: servidor instalado",
    "<p>El servidor quedó listo.</p><ul><li>" + estado.join("</li><li>") + "</li></ul>" +
    "<p>Remitente: <b>" + (props_().getProperty("REMITENTE") || "(cuenta de Google)") + "</b>. Alias en Gmail: " + (GmailApp.getAliases().join(", ") || "ninguno") + "</p>");
  Logger.log(estado.join("\n"));
}
