#!/bin/bash
# Sirve copias locales de las webs, con datos inventados, para las comprobaciones.
set -euo pipefail
cd "$(dirname "$0")/../.."
T=$(mktemp -d)
git clone -q --depth 1 https://github.com/javierscervera-rgb/certificados-parroquiales "$T/certificados"
cp -R public "$T/omnia"
sed -i '' 's#content="/api/misas"#content=""#' "$T/omnia/misas/index.html"
# El código de Promultis es privado: aquí solo una página con sus mismas clases.
mkdir "$T/promultis"; cp mac/pruebas/promultis.html "$T/promultis/index.html"
(cd "$T/certificados" && python3 -m http.server --bind 127.0.0.1 8801 >/dev/null 2>&1 &)
cp src/entrada.js "$T/entrada.mjs"
node -e "import('$T/entrada.mjs').then(m => process.stdout.write(m.paginaEntrada()))" > "$T/entrada.html"
(python3 mac/pruebas/omnia.py "$T/omnia" "$T/entrada.html" >/dev/null 2>&1 &)
(cd "$T/promultis" && python3 -m http.server --bind 127.0.0.1 8803 >/dev/null 2>&1 &)
for p in 8801 8802/logo.png 8803; do curl -s --max-time 5 --retry 30 --retry-delay 1 --retry-all-errors -o /dev/null "http://localhost:$p"; done
