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

Los correos salen desde la cuenta de Google que publica el script.
