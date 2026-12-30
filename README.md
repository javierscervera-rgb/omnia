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

## Probar y publicar

```
npm install
npm test
npm run deploy
```

Subir cambios a GitHub no los publica: hay que ejecutar `npm run deploy`.
