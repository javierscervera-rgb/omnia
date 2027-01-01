#!/bin/bash
# Construye OMNIA.app en mac/salida. Solo hacen falta las herramientas de Apple:
#   xcode-select --install
# Con PRUEBAS=1 incluye además las comprobaciones automáticas.
set -euo pipefail
cd "$(dirname "$0")"
APP=salida/OMNIA.app
rm -rf salida && mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Resources"
cp Info.plist "$APP/Contents/Info.plist"
cp vidrio/*.css vidrio/puente.js "$APP/Contents/Resources/"
EXTRA=(Fuentes/*.swift)
OPC=()
if [ "${PRUEBAS:-}" = 1 ]; then
  EXTRA+=(pruebas/Pruebas.swift); OPC+=(-D PRUEBAS)
  /usr/libexec/PlistBuddy -c "Add :NSAppTransportSecurity dict" -c "Add :NSAppTransportSecurity:NSAllowsLocalNetworking bool true" "$APP/Contents/Info.plist"
fi
ARQ=$(uname -m)
xcrun swiftc -O -swift-version 5 -parse-as-library -target "$ARQ-apple-macos13.0" ${OPC[@]+"${OPC[@]}"} -o "$APP/Contents/MacOS/OMNIA" "${EXTRA[@]}"
# Icono: el de Omnia, en todos los tamaños que pide el Mac.
I=salida/icono.iconset; mkdir -p "$I"
for t in 16 32 128 256 512; do
  sips -z $t $t ../public/apple-touch-icon.png --out "$I/icon_${t}x${t}.png" >/dev/null
  sips -z $((t*2)) $((t*2)) ../public/apple-touch-icon.png --out "$I/icon_${t}x${t}@2x.png" >/dev/null
done
iconutil -c icns "$I" -o "$APP/Contents/Resources/OMNIA.icns"; rm -rf "$I"
codesign --force --sign - "$APP"
codesign --verify --strict "$APP"
echo "Lista: $PWD/$APP"
