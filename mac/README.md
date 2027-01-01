# OMNIA para el Mac

App con seis ventanas de cristal que flotan sobre el escritorio: Misas, Cámaras, Kiosco, Pantalla, Promultis y
Certificados. Cada una se minimiza en su botón de la barra con efecto Aladino (`Fuentes/Genio.swift`). La barra se
estrecha hasta quedarse en iconos, que crecen al pasar el ratón como en el Dock.

Cada ventana abre la web de verdad y solo le cambia el aspecto (`vidrio/*.css`). Por eso conserva todas
sus funciones, los datos son los mismos y se puede seguir desde el navegador en cualquier momento.
Las webs no se tocan: si una cambia, la app lo recoge sola.

- **Construir:** `mac/construir.sh` (necesita `xcode-select --install`). Deja `mac/salida/OMNIA.app`.
- **Entrar:** Omnia, con su contraseña. Promultis, desde el navegador del Mac (`Fuentes/Entrada.swift`, el mismo
  camino que `cloudflared access login`) o con la página de Cloudflare. Certificados, con Google
  en el navegador del Mac (`Fuentes/Google.swift`).
- **Cliente de Google:** en el mismo proyecto de Google Cloud que Certificados, un ID de cliente de tipo «iOS»
  con el identificador `es.sansebastianmartir.omnia`. Se pone en `ClienteGoogle`, en `Info.plist`. No es secreto.
  Tiene que ser el mismo proyecto para que vea los registros que ya hay en Drive.
- **Qué hace la app y no la web:** imprimir y abrir PDF (`vidrio/puente.js` y `Fuentes/Panel.swift`), guardar en
  Descargas, los avisos de confirmar y los enlaces a WhatsApp, correo u otras webs, que se abren fuera.
- **Pruebas:** al subir cambios a la rama `app-mac` se compila y se prueba en un Mac de GitHub con datos
  inventados. El resultado y las fotos quedan en la rama `mac-pruebas`.
