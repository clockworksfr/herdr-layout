#!/bin/sh
# Copies the layout and its mod into Herdr's folder; run it again after `git pull` to update.
# It selects nothing, changes no setting, and never touches Claude Code's files.
#   ./install.sh [herdr folder]      default: $HERDR_APP_HOME, else ~/.config/herdr-app
#   QUOTA='~/.claude-other/quota.json' ./install.sh      another Claude Code profile's limits
# An earlier copy goes to <herdr folder>/clockworks-backups/<time>/ first.
set -eu
TESTED=0.1.21
root=$(cd "$(dirname "$0")" && pwd)
app=${1:-${HERDR_APP_HOME:-$HOME/.config/herdr-app}}

if [ ! -d "$app/layouts" ] || [ ! -d "$app/mods" ]; then
  echo "Not a Herdr folder: $app" >&2
  echo "Install the Herdr desktop app and open it once, or give its folder: ./install.sh <folder>" >&2
  exit 1
fi
for mod in sheet-tabs sheet-pane files changes workspace-chrome; do
  [ -d "$app/mods/$mod" ] && continue
  echo "Herdr's own mod \"$mod\" is missing from $app/mods: this layout needs it. Update Herdr first." >&2
  exit 1
done
if command -v herdr-app >/dev/null 2>&1; then
  version=$(herdr-app --version 2>/dev/null | sed -n 's/.* \([0-9][0-9.]*\).*/\1/p' | head -n 1)
  [ "$version" = "$TESTED" ] || echo "Note: tested with Herdr $TESTED; this is ${version:-an unknown version}."
else
  echo "Note: herdr-app isn't in PATH, so its version wasn't checked (tested with $TESTED)."
fi

# An update keeps the quota file chosen before.
old=$app/layouts/cw-herdr.json
quota=${QUOTA:-}
[ -n "$quota" ] || [ ! -f "$old" ] || quota=$(sed -n 's/.*"quota" *: *"\([^"]*\)".*/\1/p' "$old" | head -n 1)
quota=${quota:-"~/.claude/quota.json"}
case $quota in *[\"\\\|\&]*) echo "Unusual characters in the quota path: $quota" >&2; exit 1 ;; esac

stamp=$(date +%Y%m%d-%H%M%S)
backup=$app/clockworks-backups/$stamp
n=1
while [ -e "$backup" ]; do n=$((n + 1)); backup=$app/clockworks-backups/$stamp-$n; done
for item in layouts/cw-herdr.json layouts/cw-herdr.svg mods/clockworks-side; do
  [ -e "$app/$item" ] || continue
  mkdir -p "$backup/$(dirname "$item")"
  cp -Rp "$app/$item" "$backup/$item"
  echo "Saved: $backup/$item"
done

# The mod first: a layout naming a missing mod would be refused.
rm -rf "$app/.clockworks-side.new"
cp -R "$root/mods/clockworks-side" "$app/.clockworks-side.new"
rm -rf "$app/mods/clockworks-side"
mv "$app/.clockworks-side.new" "$app/mods/clockworks-side"
cp "$root/layouts/cw-herdr.svg" "$app/layouts/cw-herdr.svg"
sed "s|\"~/.claude/quota.json\"|\"$quota\"|" "$root/layouts/cw-herdr.json" > "$app/layouts/.cw-herdr.json.new"
mv "$app/layouts/.cw-herdr.json.new" "$app/layouts/cw-herdr.json"

# Where "Update now" finds this clone again. Stays on this computer; a plain copy leaves none.
rm -f "$app/clockworks-source"
[ ! -e "$root/.git" ] || printf '%s\n' "$root" > "$app/clockworks-source"

echo "Installed in $app."
echo "Show it:  herdr-app do layout.switch --name cw-herdr"
echo
echo "Optional, for the Claude Code limits at the bottom ($quota):"
command -v jq >/dev/null 2>&1 || echo "  - install jq first: it isn't in PATH"
echo "  - with a status line of your own, add this line once it has read its input into \$input:"
echo "      printf '%s' \"\$input\" | sh \"$app/mods/clockworks-side/quota.sh\""
echo "  - without one, see \"Claude Code limits\" in README.md"
