#!/bin/sh
# Removes what install.sh copied, nothing else. Usage: ./uninstall.sh [herdr folder]
set -eu
app=${1:-${HERDR_APP_HOME:-$HOME/.config/herdr-app}}
[ -d "$app/layouts" ] || { echo "Not a Herdr folder: $app" >&2; exit 1; }
if grep -Eq '"layout" *: *"cw-herdr"' "$app/shared.json" 2>/dev/null; then
  echo "The cw-herdr layout is showing. Go back to another one first:" >&2
  echo "  herdr-app do layout.switch --name main" >&2
  exit 1
fi
rm -f "$app/layouts/cw-herdr.json" "$app/layouts/cw-herdr.svg" "$app/layouts/.state/cw-herdr.json"
rm -rf "$app/mods/clockworks-side"
rm -f "$app/clockworks-source"
echo "Removed from $app."
echo "Close any \"Journal\" pane still open in a tab: it has nothing to show any more."
echo "If a status line calls quota.sh, take that line out. Your groups stay in Herdr's shared.json."
[ ! -d "$app/clockworks-backups" ] || echo "Earlier copies stay in $app/clockworks-backups."
