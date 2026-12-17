# OMNIA

Portal de acceso a las herramientas de la Parroquia San Sebastián Mártir, publicado en **omnia.sansebastianmartir.es** con GitHub Pages.

Para añadir o cambiar una herramienta, edita la lista `HERRAMIENTAS` al principio del `<script>` de `index.html`. Si una entrada tiene `url: ""`, aparece como "próximamente".

## Puesta en marcha (una sola vez)

1. **GitHub → este repositorio → Settings → General → Danger Zone → Change visibility → Public** (GitHub Pages gratis solo funciona en repos públicos).
2. **Settings → Pages**: *Source* = "Deploy from a branch", rama `main`, carpeta `/ (root)`. En *Custom domain* debe aparecer `omnia.sansebastianmartir.es` (viene del archivo `CNAME`).
3. **IONOS → Dominios y SSL → sansebastianmartir.es → DNS → Añadir registro**: tipo **CNAME**, nombre `omnia`, apunta a `javierscervera-rgb.github.io`. No toques los registros de correo.
4. Cuando GitHub detecte el DNS (de minutos a unas horas), marca **Enforce HTTPS** en Settings → Pages.
