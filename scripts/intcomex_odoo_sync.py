#!/usr/bin/env python3
"""Sincroniza el catálogo de Intcomex (PRODUCCIÓN) desde el servidor Odoo de Tecnosmart.

Intcomex solo acepta consultas desde la IP registrada (la del servidor Odoo). Este script corre allí cada hora:
  1. GetCatalog + GetPriceList + GetInventory (3 consultas; Intcomex permite 1 vez por hora cada una).
  2. Sube el resultado al servidor de Compras (Google Apps Script), que lo entrega a la app.

Solo usa la biblioteca estándar de Python 3. Configuración en /etc/tecnosmart/intcomex.env (permisos 600):
  IWS_API_KEY=...            (llave pública de Intcomex)
  IWS_ACCESS_KEY=...         (llave privada de Intcomex)
  COMPRAS_URL=https://script.google.com/macros/s/.../exec
  IX_SUBIR_CLAVE=...         (la misma clave puesta en Propiedades del script del Apps Script)

Cron (cada hora, minuto 7):
  7 * * * * /usr/bin/python3 /opt/tecnosmart/intcomex_odoo_sync.py >> /var/log/intcomex_sync.log 2>&1
"""
import hashlib
import json
import os
import sys
import time
import urllib.request
from datetime import datetime, timezone

CONF = os.environ.get("INTCOMEX_CONF", "/etc/tecnosmart/intcomex.env")
BASE = "https://intcomex-prod.apigee.net/v1/"


def leer_conf(ruta):
    conf = {}
    with open(ruta, encoding="utf-8") as f:
        for linea in f:
            linea = linea.strip()
            if linea and not linea.startswith("#") and "=" in linea:
                k, v = linea.split("=", 1)
                conf[k.strip()] = v.strip().strip('"').strip("'")
    return conf


def iws(conf, ruta, timeout=180):
    ts = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    firma = hashlib.sha256(f"{conf['IWS_API_KEY']},{conf['IWS_ACCESS_KEY']},{ts}".encode()).hexdigest()
    req = urllib.request.Request(BASE + ruta, headers={
        "Authorization": f"Bearer apiKey={conf['IWS_API_KEY']}&utcTimeStamp={ts}&signature={firma}",
        "Accept": "application/json",
    })
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return json.loads(r.read().decode("utf-8-sig"))


def productos_por_lotes(conf, skus):
    """Respaldo si GetPriceList/GetInventory fallan: GetProducts en lotes de 100."""
    info = {}
    for i in range(0, len(skus), 100):
        lote = ",".join(urllib.request.quote(s) for s in skus[i:i + 100])
        try:
            for p in iws(conf, f"getproducts?skusList={lote}&locale=es&includePriceData=true&includeInventoryData=true"):
                info[p["Sku"]] = {"p": (p.get("Price") or {}).get("UnitPrice"), "st": p.get("InStock")}
        except Exception as e:  # noqa: BLE001
            print("  lote omitido:", e)
        time.sleep(0.5)
    return info


def main():
    conf = leer_conf(CONF)
    t0 = time.time()
    catalogo = [x for x in iws(conf, "getcatalog?locale=es&format=json") if x.get("Type") == "Physical"]
    print(f"{datetime.now():%Y-%m-%d %H:%M} catálogo: {len(catalogo)} productos físicos")
    try:
        precios = {p["Sku"]: (p.get("Price") or {}).get("UnitPrice") for p in iws(conf, "getpricelist")}
        stock = {s["Sku"]: s.get("InStock") for s in iws(conf, "getinventory")}
        info = {k: {"p": precios.get(k), "st": stock.get(k)} for k in precios}
    except Exception as e:  # noqa: BLE001
        print("GetPriceList/GetInventory fallaron, uso GetProducts:", e)
        info = productos_por_lotes(conf, [x["Sku"] for x in catalogo])

    items = []
    for x in catalogo:
        d = info.get(x["Sku"]) or {}
        precio = d.get("p")
        if not precio:
            continue
        sub = ((x.get("Category") or {}).get("Subcategories") or [None])[0]
        st = d.get("st")
        try:
            st = int(float(st)) if st is not None else None
        except (TypeError, ValueError):
            st = None
        items.append({
            "c": x["Sku"], "pn": x.get("Mpn") or "", "n": x.get("Description") or "",
            "m": (x.get("Brand") or {}).get("Description") or "",
            "l": (sub or {}).get("Description") or (x.get("Category") or {}).get("Description") or "",
            "p": round(float(precio), 2), "st": st,
        })

    cuerpo = json.dumps({"a": "ixsubir", "clave": conf["IX_SUBIR_CLAVE"], "ambiente": "prod", "items": items}).encode()
    req = urllib.request.Request(conf["COMPRAS_URL"], data=cuerpo, headers={"Content-Type": "text/plain"})
    with urllib.request.urlopen(req, timeout=300) as r:  # Apps Script responde con una redirección que urllib sigue
        resp = json.loads(r.read().decode())
    print(f"subido: {len(items)} productos con precio · respuesta {resp} · {time.time() - t0:.0f} s")
    if not resp.get("ok"):
        sys.exit(1)


if __name__ == "__main__":
    main()
