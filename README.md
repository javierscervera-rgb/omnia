# OMNIA

Portal de acceso a las herramientas de la Parroquia San Sebastián Mártir, en **omnia.sansebastianmartir.es**. Se entra con una contraseña común y funciona en Cloudflare Workers (antes, en GitHub Pages).

- `public/`: el portal. Las herramientas están en la lista `HERRAMIENTAS` de `index.html` y las webs incrustadas en `VISTAS`. Si una herramienta tiene `url: ""`, aparece como "próximamente".
- `src/`: el servidor. Comprueba la contraseña antes de entregar cualquier página y pide el vídeo a IMOU.
- **Este repositorio es público: nunca guardes aquí contraseñas ni claves.**

## Secretos

Se guardan en Cloudflare (Workers → omnia → Settings → Variables and Secrets) o con `npx wrangler secret put NOMBRE`:

| Nombre | Qué es |
| --- | --- |
| `CLAVE_OMNIA` | La contraseña de entrada. Al cambiarla se cierran todas las sesiones. |
| `SECRETO_SESION` | Texto aleatorio largo (`openssl rand -hex 32`). |
| `IMOU_APP_ID`, `IMOU_APP_SECRET` | Claves de la cuenta de desarrollador de IMOU. Sin ellas las cámaras salen como "próximamente". |

Sin `CLAVE_OMNIA` o `SECRETO_SESION`, la web queda cerrada. `IMOU_HOST` (en `wrangler.jsonc`) es el servidor de IMOU para Europa.

## Cámaras

Salen solas todas las de la cuenta de IMOU. Se ven en calidad normal y se paran a los 5 minutos (`MINUTOS` en `public/camaras.js`), porque IMOU incluye gratis 2 GB de vídeo y 30.000 consultas al mes.

## Probar y publicar

```
npm install
npm test
npm run deploy
```

Subir cambios a GitHub no los publica: hay que ejecutar `npm run deploy`.
