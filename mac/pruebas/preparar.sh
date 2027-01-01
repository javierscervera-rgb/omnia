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
(cd "$T/certificados" && python3 -m http.server 8801 >/dev/null 2>&1 &)
(cd "$T/omnia" && python3 -m http.server 8802 >/dev/null 2>&1 &)
(cd "$T/promultis" && python3 -m http.server 8803 >/dev/null 2>&1 &)
sleep 2
