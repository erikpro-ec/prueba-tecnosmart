# Exportador de conversaciones Kommo · TECNOSMART

Marcador (bookmarklet) que corre dentro de tu sesión de Kommo en Chrome Android o en Chrome de escritorio. Descarga conversaciones completas a **XLSX**, con un ZIP aparte para las imágenes.

- **Instalación paso a paso:** abre `instalar.html` en el teléfono.
- **Código fuente:** `src/exportador.js`. `dist/marcador.txt` e `instalar.html` se generan con `node build.js` (requiere `terser`).
- **Privacidad:** todo se guarda en el navegador del teléfono (IndexedDB). No hay servidor intermedio.

## Funciones
| Requisito | Cómo se cumple |
|---|---|
| Filtrar por origen | Tras escanear, se listan los orígenes encontrados (WhatsApp, Instagram, Facebook, TikTok, Web…) con su conteo, y eliges cuáles descargar. |
| Mensajes del cliente entre N y M | Solo cuentan los mensajes de **texto** del cliente. Hay un prefiltro con los eventos de Kommo y un filtro exacto al exportar. |
| Primera y última interacción (opcional) | Se calculan con el historial real de mensajes del chat. |
| XLSX con dos vistas | Hoja **Conversaciones** (1 fila por chat, con la conversación completa en una celda), hoja **Mensajes** (1 fila por mensaje) y hoja **Resumen** con los filtros usados. |
| Imágenes | Se guardan en `…_imagenes.zip`. La columna «Archivo imagen» de la hoja Mensajes indica el archivo correspondiente. |
| Ritmo lento, anti-bloqueo | ~1 petición cada 1,2–1,8 s, espera aleatoria de 4–8 s entre conversaciones, pausa de 3 min cada 50. Si Kommo responde 429, espera de forma progresiva. Todo es configurable. |
| Continuar si se interrumpe | Guarda el avance después de cada conversación. Vuelve a abrir el marcador y toca «Continuar sesión». |
| Excluir lo ya descargado | Lleva un registro de chats exportados. Se puede respaldar e importar como JSON para pasarlo a otro teléfono. |

## Cómo funciona (técnico)
1. **Escaneo:** `GET /api/v4/events` (tipos `incoming_chat_message` y `outgoing_chat_message`) en ventanas de 7 días. Agrupa por contacto u lead y origen, y calcula primera y última actividad y cantidad de mensajes entrantes.
2. **Chat:** `GET /api/v4/talks/{id}` → `chat_id`.
3. **Mensajes:** la API pública de Kommo no entrega el texto de los chats. La herramienta **captura la petición que hace la propia interfaz** al abrir un chat (servidor amojo, con su token) y la reutiliza con cada `chat_id`. Pagina por `offset` o `page` si existen. Si el token vence (401), pide abrir otro chat y continúa.
4. **Cliente o agente:** se usan, en este orden, la dirección explícita del mensaje, los nombres de los usuarios de Kommo, los bots, y los autores que aparecen en varios chats (son personal).
5. **Enriquecimiento:** contacto, teléfono, lead, etapa, responsable y valor, en lotes de 50.

## Si algo falla
En el panel, toca **«Diagnóstico (para soporte)»**. Se descarga `kommo_diagnostico.json`, sin tokens y con los textos recortados. Ese archivo muestra el formato real de tu cuenta para ajustar la herramienta.
