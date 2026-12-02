/**
 * Compras Tecnosmart · Verificación de usuarios por correo @tecnosmart.com.ec
 *
 * - Envía un código de 7 dígitos al correo corporativo (válido 4 minutos, máx. 5 intentos).
 * - Máximo 3 envíos por correo cada 4 horas.
 * - Al verificar, entrega un pase firmado (HMAC) válido DIAS_SESION días; la app lo revisa al abrir.
 * - Registra cada envío y activación en la hoja «Accesos Compras Tecnosmart».
 *
 * Publicación (una sola vez): ver compras/gas/LEEME.md
 * Para revocar TODOS los accesos: borre la propiedad SECRET en Configuración del proyecto ▸ Propiedades del script.
 */
const DOMINIO_RX = /^[a-z0-9._%+-]+@tecnosmart\.com\.ec$/;
const TTL_CODIGO = 240;            // segundos (4 min)
const MAX_INTENTOS = 5;            // intentos por código
const MAX_ENVIOS = 3;              // envíos por correo…
const VENTANA_ENVIOS = 4 * 3600;   // …cada 4 horas (segundos)
const DIAS_SESION = 90;            // duración del pase en cada equipo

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
function email_(e) { e = String(e || "").trim().toLowerCase(); return DOMINIO_RX.test(e) ? e : ""; }
function texto_(n) { return String(n || "").replace(/[<>&"]/g, "").replace(/\s+/g, " ").trim().slice(0, 60); }
function codigo7_() {
  var n = parseInt(Utilities.getUuid().replace(/-/g, "").slice(0, 12), 16);
  return String(1000000 + (n % 9000000));
}

function doGet(e) {
  var p = (e && e.parameter) || {};
  if (p.a === "ping") return out_({ ok: true });
  if (p.a === "check") return out_(check_(p.t));
  return out_({ ok: false, error: "Acción no válida" });
}
function doPost(e) {
  var b = {};
  try { b = JSON.parse((e && e.postData && e.postData.contents) || "{}"); } catch (x) { return out_({ ok: false, error: "Solicitud no válida" }); }
  var lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    if (b.a === "enviar") return out_(enviar_(b));
    if (b.a === "verificar") return out_(verificar_(b));
    return out_({ ok: false, error: "Acción no válida" });
  } finally { lock.releaseLock(); }
}

function enviar_(b) {
  var email = email_(b.email), nom = texto_(b.nombre), ape = texto_(b.apellido);
  if (!email) return { ok: false, error: "Use su correo @tecnosmart.com.ec" };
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
  var email = email_(b.email), codigo = String(b.codigo || "").trim();
  if (!email) return { ok: false, error: "Correo no válido" };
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
  return { ok: true, token: token, exp: exp, email: email, nombre: c.n, apellido: c.a };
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

function check_(t) {
  try {
    var parts = String(t || "").split(".");
    if (parts.length !== 2) return { ok: false };
    var payload = Utilities.newBlob(Utilities.base64DecodeWebSafe(parts[0])).getDataAsString("UTF-8");
    if (hmac_(payload) !== parts[1]) return { ok: false };
    var f = payload.split("|");
    if (Number(f[3]) < Date.now()) return { ok: false, vencido: true };
    return { ok: true, email: f[0], nombre: f[1], apellido: f[2], exp: Number(f[3]) };
  } catch (x) { return { ok: false }; }
}

function log_(evento, email, nombre) {
  try {
    var id = props_().getProperty("SHEET_ID"), ss;
    if (id) ss = SpreadsheetApp.openById(id);
    else { ss = SpreadsheetApp.create("Accesos Compras Tecnosmart"); props_().setProperty("SHEET_ID", ss.getId()); ss.getSheets()[0].appendRow(["Fecha", "Evento", "Correo", "Nombre"]); }
    ss.getSheets()[0].appendRow([new Date(), evento, email, nombre]);
  } catch (x) { /* el registro nunca debe impedir el acceso */ }
}

/** Ejecute esta función una vez desde el editor para autorizar el envío de correos y crear la hoja de registro. */
function probar() {
  secret_();
  log_("prueba de instalación", Session.getActiveUser().getEmail() || "-", "-");
  var de = props_().getProperty("REMITENTE") || "(cuenta de Google)";
  enviarCorreo_(Session.getActiveUser().getEmail(), "Compras Tecnosmart: verificación instalada",
    "<p>El servicio de verificación por correo quedó listo.</p><p>Remitente configurado: <b>" + de + "</b>. Alias disponibles en Gmail: " +
    (GmailApp.getAliases().join(", ") || "ninguno") + "</p>");
}
