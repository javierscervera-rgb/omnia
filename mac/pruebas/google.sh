#!/bin/bash
# Comprueba, sin entrar en ninguna cuenta, que Google reconoce el cliente de la app y su dirección de vuelta.
C=$(/usr/libexec/PlistBuddy -c "Print :ClienteGoogle" "$(dirname "$0")/../Info.plist")
V="com.googleusercontent.apps.${C%.apps.googleusercontent.com}:/oauth2redirect"
F=$(curl -sL --max-time 20 -o /dev/null -w '%{url_effective}' -G https://accounts.google.com/o/oauth2/v2/auth \
  --data-urlencode "client_id=$C" --data-urlencode "redirect_uri=$V" -d response_type=code -d state=x \
  --data-urlencode "scope=https://www.googleapis.com/auth/drive.file" -d code_challenge=E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM -d code_challenge_method=S256)
case "$F" in
  *oauth/error*) echo "FALLO Google reconoce la app: $(echo "$F" | sed 's/.*authError=//;s/&.*//' | python3 -c 'import sys,base64,urllib.parse as u;print(base64.urlsafe_b64decode(u.unquote(sys.stdin.read().strip())+"===")[:160])')" ;;
  *signin*|*identifier*) echo "BIEN Google reconoce la app" ;;
  *) echo "FALLO Google reconoce la app: respuesta inesperada ${F%%\?*}" ;;
esac
