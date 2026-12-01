// Descarga catálogo, precio y stock de Intcomex (IWS) y los guarda CIFRADOS en compras/data/intcomex.enc.json.
// El repositorio es público: el archivo solo se abre con la Access Key de Intcomex
// (PBKDF2-SHA256 -> AES-256-GCM, contenido comprimido con gzip; compatible con WebCrypto del navegador).
//
// Uso:  IWS_API_KEY=... IWS_ACCESS_KEY=... [IWS_ENV=test|prod] node scripts/intcomex-sync.mjs
// Sin dependencias (Node 18+). Respeta los límites de IWS: GetCatalog máx. 1 vez por hora,
// GetProducts en lotes de 100.
// OJO: Producción exige IP fija registrada en Intcomex; los servidores de GitHub Actions no la tienen.

import { createCipheriv, createHash, createHmac, pbkdf2Sync, randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { gzipSync } from "node:zlib";

const API = process.env.IWS_API_KEY || "", ACCESS = process.env.IWS_ACCESS_KEY || "";
const ENV = process.env.IWS_ENV === "prod" ? "prod" : "test";
const BASE = `https://intcomex-${ENV}.apigee.net/v1/`;
const OUT = process.env.OUT || "compras/data/intcomex.enc.json";
const ITER = 200000, LOTE = 100;

if (!API || !ACCESS) { console.log("Intcomex: faltan IWS_API_KEY / IWS_ACCESS_KEY; se omite."); process.exit(0); }

function token() {
  const ts = new Date().toISOString().replace(/\.\d{3}Z$/, "Z");
  const sig = createHash("sha256").update(`${API},${ACCESS},${ts}`).digest("hex");
  return `Bearer apiKey=${API}&utcTimeStamp=${ts}&signature=${sig}`;
}
async function iws(path) {
  for (let intento = 1; intento <= 3; intento++) {
    const r = await fetch(BASE + path, { headers: { Authorization: token(), Accept: "application/json" } });
    const txt = await r.text();
    if (r.ok) return JSON.parse(txt.replace(/^﻿/, ""));
    if (r.status >= 500 && intento < 3) { await new Promise((ok) => setTimeout(ok, 3000 * intento)); continue; }
    throw new Error(`IWS ${path.split("?")[0]} → HTTP ${r.status}: ${txt.slice(0, 200)}`);
  }
}

const catalogo = await iws("getcatalog?locale=es&format=json");
if (!Array.isArray(catalogo) || catalogo.length < 100) throw new Error("Catálogo inesperado");
const fisicos = catalogo.filter((x) => x.Type === "Physical");
console.log(`Intcomex (${ENV}): ${fisicos.length} productos físicos; consultando precio y stock…`);

const info = new Map();
for (let i = 0; i < fisicos.length; i += LOTE) {
  const skus = fisicos.slice(i, i + LOTE).map((x) => encodeURIComponent(x.Sku)).join(",");
  try {
    const d = await iws(`getproducts?skusList=${skus}&locale=es&includePriceData=true&includeInventoryData=true`);
    for (const p of d) info.set(p.Sku, p);
  } catch (e) { console.log("  lote omitido:", e.message); }
}

const s = (v) => (v == null ? "" : String(v).trim());
const productos = fisicos.map((x) => {
  const p = info.get(x.Sku) || {};
  const sub = x.Category && x.Category.Subcategories && x.Category.Subcategories[0];
  return {
    c: s(x.Sku), pn: s(x.Mpn), n: s(x.Description), m: s(x.Brand && x.Brand.Description),
    l: s(sub ? sub.Description : x.Category && x.Category.Description),
    p: p.Price ? Math.round(p.Price.UnitPrice * 100) / 100 : 0, cur: p.Price ? s(p.Price.CurrencyId) : "",
    st: Number.isFinite(p.InStock) ? p.InStock : null,
  };
}).filter((x) => x.c && x.p > 0);

const plain = JSON.stringify(productos);
const mac = createHmac("sha256", ACCESS).update(plain).digest("hex");
if (existsSync(OUT)) {
  try { if (JSON.parse(readFileSync(OUT, "utf8")).mac === mac) { console.log("Intcomex: sin cambios"); process.exit(0); } } catch { /* se reescribe */ }
}
const salt = randomBytes(16), iv = randomBytes(12);
const key = pbkdf2Sync(ACCESS, salt, ITER, 32, "sha256");
const cipher = createCipheriv("aes-256-gcm", key, iv);
const data = Buffer.concat([cipher.update(gzipSync(plain)), cipher.final(), cipher.getAuthTag()]);
mkdirSync(dirname(OUT), { recursive: true });
writeFileSync(OUT, JSON.stringify({
  v: 1, alg: "PBKDF2-SHA256/AES-256-GCM", gzip: true, iter: ITER, ambiente: ENV,
  salt: salt.toString("base64"), iv: iv.toString("base64"), data: data.toString("base64"),
  mac, actualizado: new Date().toISOString(), total: productos.length,
}) + "\n");
console.log(`Intcomex: ${productos.length} productos con precio cifrados en ${OUT} (${Math.round(data.length / 1024)} KB)`);
