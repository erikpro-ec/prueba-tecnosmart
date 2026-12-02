# Verificación por correo · Compras Tecnosmart (Google Apps Script)

Activa el ingreso con nombre, apellido y código de 7 dígitos enviado al correo `@tecnosmart.com.ec`.

## Publicar (una sola vez, ~5 minutos)
1. Entre a https://script.google.com → **Nuevo proyecto**. Nómbrelo «Compras Tecnosmart – Verificación».
2. Borre el contenido y pegue todo `Code.gs`. Guarde.
3. Elija la función **`probar`** y pulse **Ejecutar**. Autorice los permisos (enviar correo y crear hoja).
   Debe llegarle un correo de prueba y se crea la hoja «Accesos Compras Tecnosmart» en su Drive.
4. **Implementar ▸ Nueva implementación ▸ Aplicación web**
   - Ejecutar como: **Yo**
   - Quién tiene acceso: **Cualquier usuario**
5. Copie la URL que termina en `/exec` y péguela en `compras/auth-config.json`:
   `{"url": "https://script.google.com/macros/s/…/exec"}` (o envíesela a Claude para que la suba).

Desde ese momento, ningún equipo puede usar el portal sin verificar su correo.

## Reglas
- Solo correos `@tecnosmart.com.ec`.
- Código de 7 dígitos, vence en 4 minutos, máximo 5 intentos.
- Máximo 3 envíos por correo cada 4 horas.
- El acceso dura 90 días por equipo (configurable en `DIAS_SESION`).
- **Revocar todos los accesos:** Configuración del proyecto ▸ Propiedades del script ▸ borre `SECRET`.

## Que los códigos salgan desde un correo @tecnosmart.com.ec (Zoho)
Google Apps Script no puede usar SMTP directamente. La forma segura es que **Gmail** envíe "como" su correo de Zoho;
la contraseña SMTP queda guardada en la configuración de Gmail (cifrada por Google), **nunca en el código ni en GitHub**.

1. En **Zoho Mail**: cree (o use) el buzón remitente, por ejemplo `compras@tecnosmart.com.ec`.
   Si tiene activada la verificación en dos pasos, genere una **contraseña de aplicación**:
   Zoho ▸ Mi cuenta ▸ Seguridad ▸ Contraseñas específicas de aplicación ▸ "Gmail SMTP".
2. En la **misma cuenta de Google que publica el script**, abra Gmail ▸ ⚙ Ver todos los ajustes ▸ **Cuentas** ▸
   "Enviar correo como" ▸ **Añadir otra dirección de correo**:
   - Nombre: `Compras Tecnosmart` · Correo: `compras@tecnosmart.com.ec` · desmarque "Tratar como alias" si prefiere.
   - Servidor SMTP: `smtp.zoho.com` (o `smtppro.zoho.com` si su dominio está en Zoho Workplace de pago)
   - Puerto: **465** con **SSL** (o 587 con TLS) · Usuario: `compras@tecnosmart.com.ec` · Contraseña: la de aplicación del paso 1.
   - Gmail envía un código de confirmación a ese buzón de Zoho: ábralo y confírmelo.
3. En el editor del script: **Configuración del proyecto ▸ Propiedades del script ▸ Agregar**:
   `REMITENTE` = `compras@tecnosmart.com.ec`
4. Ejecute `probar` otra vez: el correo de prueba debe llegar desde `compras@tecnosmart.com.ec`.

Si `REMITENTE` no está o el alias no está confirmado en Gmail, los códigos salen desde la cuenta de Google (funciona igual).
