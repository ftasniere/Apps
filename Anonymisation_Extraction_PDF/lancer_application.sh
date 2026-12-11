#!/bin/sh
# Lanceur local (macOS / Linux) — même principe que Lancer_application.bat :
# profil de navigateur dédié + --allow-file-access-from-files (OCR en file://). Aucun serveur.
DIR="$(cd "$(dirname "$0")" && pwd)"
URL="file://$DIR/index.html"
PROFIL="$HOME/.anon-extract/profil-navigateur"
for NAV in "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge" \
           "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \
           "$(command -v microsoft-edge 2>/dev/null)" "$(command -v google-chrome 2>/dev/null)" "$(command -v chromium 2>/dev/null)"; do
  if [ -n "$NAV" ] && [ -x "$NAV" ]; then
    exec "$NAV" --user-data-dir="$PROFIL" --allow-file-access-from-files --no-first-run --no-default-browser-check --app="$URL"
  fi
done
echo "Microsoft Edge ou Google Chrome est introuvable." >&2
exit 1
