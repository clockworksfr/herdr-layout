#!/bin/sh
# Runs `herdr-app check` on the mod as it is, then once per scenario of fixture.js, in a throwaway
# HERDR_APP_HOME: every state goes through the app's real element builder. The person's own
# config and terminals are never touched. Usage: tests/check.sh [scenario...]
root=$(cd "$(dirname "$0")/.." && pwd)
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
export HERDR_APP_HOME="$work"
mkdir -p "$work/mods"
fail=0

check() { # label folder
  if out=$(herdr-app check "$2" 2>&1); then echo "ok    $1"; else echo "FAIL  $1"; echo "$out"; fail=1; fi
}

cp -r "$root/mods/clockworks-side" "$work/mods/"
[ $# -gt 0 ] || check "clockworks-side" "$work/mods/clockworks-side"

[ $# -gt 0 ] || set -- full:list resting:list pinned:list active-ask:list calm:list many:list machines:list folded:list plain:list letters:list \
  norecords:list narrow:list empty:list filter-ask:list filter-run:list rail:list rail:top rail:foot full:top full:foot \
  read:list read-click:list read-finish:list journal-finish:journal journal:journal journal-run:journal journal-read:journal journal-cut:journal journal-missing:journal journal-wait:journal journal-rich:journal \
  narrow:foot noquota:foot stale:foot highquota:foot menu-space menu-machines \
  groups:list groups-folded:list groups-broken:list groups-machines:list groups-letters:list groups:top groups:foot quiet:list quiet-narrow:list quiet-rail:list drag-space:list drag-folded:list drag-into:list drag-out:list drag-group:list filter-groups:list groups-rail:list \
  terminals-off:list terminals-running:list terminals-all:list terminals-open:list terminals-apart:list terminals-folded:list terminals-narrow:list terminals-rail:list terminals-machines:list filter-terminals:list terminals-ask:list terminals-ask-folded:list terminals-ask-rail:list terminals-ask-narrow:list filter-ask-terminals:list terminals-moving:list drag-terminals:list \
  update:list update-narrow:list update-rail:list update-skipped:list update-off:list update-window-clone update-window-manual update-window-changes update-window-none update-window-asking \
  groups-menu groups-menu-group groups-menu-color groups-menu-icon groups-menu-head groups-edit groups-new groups-gone
for scenario; do
  mod="$work/mods/clockworks-side"
  rm -rf "$mod"
  cp -r "$root/mods/clockworks-side" "$mod"
  sed "s/\"SCENARIO\"/\"$scenario\"/" "$root/tests/fixture.js" > "$mod/fixture.js"
  for file in "$mod"/main.js "$mod"/list.js "$mod"/panel.js "$mod"/editor.js "$mod"/menus.js "$mod"/probe.js "$mod"/sidebar.js "$mod"/spaces.js "$mod"/drag.js "$mod"/updates.js "$mod"/ui.js; do
    sed 's/from "herdr"/from ".\/fixture.js"/' "$file" > "$file.new" && mv "$file.new" "$file"
  done
  # What the live app fills in later (a transcript read, the machines, the quota) is given at once.
  cat >> "$mod/main.js" <<'JS'
import * as fixture from "./fixture.js";
import { readJournal } from "./journal.js";
const start = ClockWorksSide.prototype.init;
ClockWorksSide.prototype.init = function (p, cx) {
  start.call(this, p, cx);
  this.quotaText = fixture.quotaText;
  if (this.panel && fixture.journalText) this.panel.show(readJournal(fixture.journalText));
  if (fixture.menuPart) this.menu.toggle(fixture.menuPart);
  if (this.menu?.look) Object.assign(this.menu, { installed: fixture.installed, clone: fixture.clone, check: fixture.cloneCheck });
  if (!this.list) return;
  this.list.updates.installed = fixture.installed;
  this.list.prober.logs = fixture.logs;
  this.list.prober.subs = fixture.memory;
  this.list.prober.asks = fixture.asking;
  this.list.facts.machines = fixture.fixtureMachines;
  this.list.filter = fixture.filter;
  if (fixture.unfolded) localStorage.setItem("shells.open", JSON.stringify(fixture.unfolded));
  if (fixture.unfolded && !localStorage.getItem("shells.open")) throw new Error("no local storage: nothing unfolded");
  if (fixture.dragging) Object.assign(this.list.drag, fixture.dragging);
  if (fixture.scenario.startsWith("many")) this.list.more = true;
  // One draw without a row, then the real one: it comes in.
  if (fixture.scenario === "terminals-moving:list") {
    const draw = this.render;
    this.render = function (cx) { draw.call(this, cx); this.list.motion.known.splice(3, 2); this.list.motion.known.push({ key: "x/gone" }); return draw.call(this, cx); };
  }
  if (fixture.scenario.startsWith("resting")) this.list.hovered = "t1";
};
JS
  check "$scenario" "$mod"
done
exit $fail
