// Descarga el inventario de Tecnomega y lo guarda CIFRADO en compras/data/tecnomega.enc.json.
// El repositorio es público: el archivo solo se puede leer con el token de Tecnomega
// (PBKDF2-SHA256 200.000 iteraciones -> AES-256-GCM, compatible con WebCrypto del navegador).
//
// Uso:  TECNOMEGA_TOKEN=xxxx node scripts/tecnomega-sync.mjs
// Sin dependencias (Node 18+).

import { createCipheriv, createHmac, pbkdf2Sync, randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

const TOKEN = process.env.TECNOMEGA_TOKEN || "";
const OUT = process.env.OUT || "compras/data/tecnomega.enc.json";
const URL_FEED = "https://www.tecnomega.com/sync/AREA01.php?token=" + encodeURIComponent(TOKEN);
const ITER = 200000;

if (!TOKEN) { console.error("Falta TECNOMEGA_TOKEN"); process.exit(1); }

let raw;
if (process.env.FEED_FILE) {
  raw = JSON.parse(readFileSync(process.env.FEED_FILE, "utf8")); // feed ya descargado (pruebas)
} else {
  const res = await fetch(URL_FEED, { headers: { Accept: "application/json" } });
  if (!res.ok) { console.error("Tecnomega respondió", res.status); process.exit(1); }
  raw = await res.json();
}
if (!Array.isArray(raw) || raw.length < 50) { console.error("Respuesta inesperada de Tecnomega; no se actualiza"); process.exit(1); }

const s = (v) => (v == null ? "" : String(v).trim());
const productos = raw.map((p) => ({
  n: s(p.Nombre), c: s(p.Codigo), sku: s(p.SKU), pn: s(p.Num_Parte),
  l: s(p.Linea), m: s(p.Marca), st: s(p.Stock), p: Number(p.Precio) || 0,
})).filter((p) => p.c && p.p > 0);

const plain = JSON.stringify(productos);
// Huella para detectar cambios sin revelar el contenido (HMAC con el token).
const mac = createHmac("sha256", TOKEN).update(plain).digest("hex");
if (existsSync(OUT)) {
  try {
    if (JSON.parse(readFileSync(OUT, "utf8")).mac === mac) { console.log("Sin cambios en Tecnomega"); process.exit(0); }
  } catch { /* se reescribe */ }
}

const salt = randomBytes(16), iv = randomBytes(12);
const key = pbkdf2Sync(TOKEN, salt, ITER, 32, "sha256");
const cipher = createCipheriv("aes-256-gcm", key, iv);
const data = Buffer.concat([cipher.update(plain, "utf8"), cipher.final(), cipher.getAuthTag()]);

mkdirSync(dirname(OUT), { recursive: true });
writeFileSync(OUT, JSON.stringify({
  v: 1, alg: "PBKDF2-SHA256/AES-256-GCM", iter: ITER,
  salt: salt.toString("base64"), iv: iv.toString("base64"), data: data.toString("base64"),
  mac, actualizado: new Date().toISOString(), total: productos.length,
}) + "\n");
console.log(`Tecnomega: ${productos.length} productos cifrados en ${OUT}`);
