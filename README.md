# OMNIA

Portal de acceso a las herramientas de la Parroquia San Sebastián Mártir, en **omnia.sansebastianmartir.es**. Se entra con una contraseña común y funciona en Cloudflare Workers (antes, en GitHub Pages).

- `public/`: el portal. Las herramientas están en la lista `HERRAMIENTAS` de `index.html` y las webs incrustadas en `VISTAS`. Si una herramienta tiene `url: ""`, aparece como "próximamente".
- `src/`: el servidor. Comprueba la contraseña antes de entregar cualquier página y hace de intermediario con las cámaras.
- **Este repositorio es público: nunca guardes aquí contraseñas ni claves.**

## Secretos

Se guardan en Cloudflare (Workers → omnia → Settings → Variables and Secrets) o con `npx wrangler secret put NOMBRE`:

| Nombre | Qué es |
| --- | --- |
| `CLAVE_OMNIA` | La contraseña de entrada. Al cambiarla se cierran todas las sesiones. |
| `SECRETO_SESION` | Texto aleatorio largo (`openssl rand -hex 32`). |
| `TURN_KEY_ID`, `TURN_KEY_API_TOKEN` | Opcional. Claves de Cloudflare Realtime TURN, para redes móviles que no permiten conexión directa. |
| `MISAS_URL`, `MISAS_CLAVE` | Dirección (`/exec`) y clave del script de Google de Misas. |
| `ENLACE_PANTALLA` | Enlace de Claude del botón «Editar en Claude» de la pantalla de la entrada. Sin él, el botón no sale. |

Sin `CLAVE_OMNIA` o `SECRETO_SESION`, la web queda cerrada.

## Cámaras

Cámara → Mac mini (go2rtc, red local) → navegador, cifrado con WebRTC. El vídeo no pasa por IMOU ni por la web de Cloudflare: por el túnel privado solo va el saludo inicial. Si el Mac está apagado, Omnia lo dice.

En el Mac hacen falta:

- **go2rtc**, con una entrada por cámara. El nombre de la entrada es el que se ve en Omnia, y las claves de las cámaras se quedan en ese archivo, fuera de este repositorio:

  ```yaml
  api: { listen: "127.0.0.1:1984", allow_paths: [/api/streams, /api/webrtc] }
  rtsp: { listen: "" }
  streams:
    Altar: rtsp://admin:CLAVE@IP:554/cam/realmonitor?channel=1&subtype=1
  ```

  `subtype=1` es la calidad normal; el vídeo debe ser H.264.
- **cloudflared**, con un túnel sin dirección pública, y un servicio de Workers VPC que apunte a `127.0.0.1:1984`. Su identificador va en `vpc_services` de `wrangler.jsonc`, con el nombre `MAC`.

Cada vídeo se para a los 30 minutos (`MINUTOS` en `public/camaras.js`) para no ocupar la conexión de la parroquia.

## Misas

Navegador → Omnia → script de Google → calendario «Misas y confesiones». El script tiene creadas las misas de un año, con sus confesiones (el día 1 de cada mes añade un mes más), y recoge lo que se cambie desde el móvil. **Las intenciones llevan nombres: están solo en una hoja privada de Google, nunca en este repositorio.**

Instalación, una sola vez, con la cuenta sansebastianmartir@gmail.com:

1. En https://script.google.com, **Nuevo proyecto**. Borra lo que haya, pega `google/misas.gs` y guarda.
2. Elige la función **configurar**, pulsa **Ejecutar** y acepta los permisos. Copia las citas «INTENCIONES n» del calendario principal, sin tocarlas, y crea la hoja «Misas · intenciones mensuales y clave».
3. **Implementar → Nueva implementación → Aplicación web**. Ejecutar como: **Yo**. Acceso: **Cualquier usuario**. Copia la dirección que acaba en `/exec`.
4. Guarda en Cloudflare los secretos `MISAS_URL` (esa dirección) y `MISAS_CLAVE` (pestaña **Panel** de la hoja).

Si cambia `google/misas.gs`: pégalo entero en el proyecto, guarda y, en **Implementar → Gestionar implementaciones**, edita la que hay y elige **Nueva versión** (así la dirección no cambia).

`public/misas/nucleo.js` y el bloque «NÚCLEO» de `google/misas.gs` deben ser idénticos. `public/misas/liturgia.json` sale, para 2027, del Calendario litúrgico-pastoral de la CEE con el propio de Madrid; 2028 es provisional. Cada día es `[nombre, color, grado, [memorias libres], 1 si la misa de tarde es de víspera]`. El script lo lee de este repositorio.

## Probar y publicar

```
npm install
npm test
npm run deploy
```

Subir cambios a GitHub no los publica: hay que ejecutar `npm run deploy`.
