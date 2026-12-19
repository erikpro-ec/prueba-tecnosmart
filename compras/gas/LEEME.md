# Servidor de Compras Tecnosmart (Google Apps Script)

Este script es el **único lugar donde viven las llaves de los proveedores**. Además:
- verifica a cada usuario con un código de 7 dígitos a su correo `@tecnosmart.com.ec` (solo correos autorizados);
- solo los **compradores** (erik, sebastian, miguel, jonathan, carlos) pueden subir pedidos;
- avisa por correo a bodega y gerencia de cada pedido subido por API;
- registra accesos y pedidos en la hoja «Accesos Compras Tecnosmart».

## Publicar (una sola vez, ~10 minutos)
1. Entre a https://script.google.com con la cuenta de Google que enviará los correos → **Nuevo proyecto**
   («Compras Tecnosmart – Servidor»). Borre el contenido, pegue todo `Code.gs` y guarde.
2. **Configuración del proyecto (⚙) ▸ Propiedades del script ▸ Agregar** (las llaves van SOLO aquí):
   | Propiedad | Valor |
   |---|---|
   | `CARTIMEX_KEY` | API key de Cartimex (`ck_…`) |
   | `TECNOMEGA_TOKEN` | token de Tecnomega (lo que va después de `token=`) |
   | `IDC_TOKEN` | token de IDC (`stock_precio_…`) |
   | `XPC_USUARIO` | usuario de la API de XPC (pruebas: el de su documentación) |
   | `XPC_CLAVE` | clave de la API de XPC |
   | `XPC_URL` | (opcional) por defecto la de PRODUCCIÓN `http://190.57.190.196:20200/api`. Si antes puso la de pruebas (:83), bórrela |
   | `REMITENTE` | (opcional) `compras@tecnosmart.com.ec`, ver más abajo |
3. En el editor elija la función **`probar`** ▸ **Ejecutar** y autorice los permisos.
   Le llega un correo con el estado de cada llave (Cartimex 200, Tecnomega e IDC con su número de productos).
4. **Implementar ▸ Nueva implementación ▸ Aplicación web** — Ejecutar como: **Yo** · Acceso: **Cualquier usuario**.
5. Copie la URL que termina en `/exec` y envíesela a Claude (o péguela en `compras/auth-config.json`).

Si cambia `Code.gs`: **Implementar ▸ Administrar implementaciones ▸ ✏ ▸ Versión: Nueva** (la URL no cambia).

## Intcomex PRODUCCIÓN (desde el servidor Odoo, IP registrada en Intcomex)
1. Propiedad del script `IX_SUBIR_CLAVE` = una clave larga inventada (mín. 16 caracteres).
2. En el servidor Odoo: copie `scripts/intcomex_odoo_sync.py` a `/opt/tecnosmart/` y cree `/etc/tecnosmart/intcomex.env`
   (permisos 600) con `IWS_API_KEY`, `IWS_ACCESS_KEY` (de producción), `COMPRAS_URL` (URL /exec) e `IX_SUBIR_CLAVE`.
3. Pruébelo: `python3 /opt/tecnosmart/intcomex_odoo_sync.py` y luego programe el cron cada hora (ver el encabezado del script).
Desde la primera subida, la app muestra Intcomex sin la marca PRUEBAS y la sincronización de pruebas deja de ejecutarse.

## Intcomex (ambiente de PRUEBAS)
1. Propiedades del script: `IWS_API_KEY` (pública) e `IWS_ACCESS_KEY` (privada). Opcional `IWS_ENV` = `test` (por defecto).
2. En el editor ejecute **`instalarIntcomex`** una vez: descarga catálogo + precios (~1–2 min) a un archivo de su Drive
   y programa la actualización **cada hora** (límite de Intcomex).
3. Producción (`IWS_ENV=prod`) exige IP fija registrada en Intcomex: Google no la tiene; requerirá el VPS.

## JV Global Import (Contífico)
- Propiedades: `JV_API_KEY` (la API key de Contífico que entregue JV) y `JV_PVP` = nivel de precio de Tecnosmart
  (`pvp1`, `pvp2`, `pvp3` o `pvp4`; por defecto `pvp1`).
- Se listan solo productos activos (no servicios); precio sin IVA; IVA 0 % si Contífico lo indica.
- Ojo: la API key de Contífico da acceso a TODA la cuenta de JV (contabilidad incluida). Lo ideal es que JV cree
  un usuario/llave de solo lectura de inventario.

## Megamicro
Propiedades: `MM_USUARIO` (usrCodigo) y `MM_TOKEN` (token). Opcional `MM_CAJA` (por defecto 13).
Devuelve los productos publicados en su tienda con stock de su bodega de **Quito**; precios sin IVA.

## Tecnomega por sucursal
La consulta por código usa las 4 sucursales (s3 Matriz, s2 Quito Sur, g1 GYE Norte, g2 GYE Sur) y calcula el total con ellas.

## XPC Mayoristas
- El servidor se autentica con `XPC_USUARIO`/`XPC_CLAVE`, guarda el token mientras sea válido y lo renueva solo si vence.
- La API de XPC usa **HTTP sin cifrar** sobre una IP: usuario, clave y precios viajan sin protección entre Google y XPC.
  Pida a XPC una dirección **HTTPS** con dominio propio para Producción y póngala en `XPC_URL`.
- Si `probar` muestra error de conexión con XPC, puede ser que su servidor no acepte conexiones desde Google
  (pida a XPC permitir las IP de Google Apps Script) o que el puerto 83 esté bloqueado: se resuelve con HTTPS en el puerto 443.

## Usuarios y permisos (al inicio de `Code.gs`)
- `AUTORIZADOS`: quién puede entrar. `COMPRADORES`: quién puede enviar pedidos. `COPIAS_PEDIDOS`: copias de cada pedido.
- Quitar a alguien: bórrelo de la lista e implemente una nueva versión → pierde el acceso de inmediato.
- `DIAS_SESION = 3`: el acceso de cada equipo dura 3 días; después pide un código nuevo.
- Revocar a TODOS: Propiedades del script ▸ borre `SECRET`.

## Que los códigos salgan desde un correo @tecnosmart.com.ec (Zoho)
Apps Script no usa SMTP directamente. Gmail envía «como» su correo de Zoho y la contraseña SMTP queda guardada en
Gmail (cifrada por Google): **nunca en el código, en GitHub ni en un chat**.

1. **Zoho Mail**: use el buzón remitente (ej. `compras@tecnosmart.com.ec`). Con verificación en dos pasos, genere una
   **contraseña de aplicación**: Zoho ▸ Mi cuenta ▸ Seguridad ▸ Contraseñas específicas de aplicación.
2. **Gmail** (la misma cuenta que publica el script) ▸ ⚙ Ver todos los ajustes ▸ **Cuentas** ▸ «Enviar correo como» ▸
   **Añadir otra dirección**: SMTP `smtp.zoho.com` (o `smtppro.zoho.com` en Zoho Workplace de pago), puerto **465 SSL**,
   usuario = el buzón, contraseña = la de aplicación. Confirme con el código que Gmail envía a ese buzón.
3. En Propiedades del script agregue `REMITENTE` = `compras@tecnosmart.com.ec` y ejecute `probar` otra vez.

Sin `REMITENTE` (o si el alias no está confirmado en Gmail) los correos salen desde la cuenta de Google.

## Límites de Google (cuenta gratuita)
~100 correos/día (los códigos), 20.000 consultas externas/día y 30 usuarios simultáneos: suficiente para 15 usuarios.
Tecnomega e IDC se guardan 5 minutos en caché para no repetir descargas.
