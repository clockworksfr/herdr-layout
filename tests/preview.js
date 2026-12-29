// An approximate picture of the sidebar for a look without the app: node tests/preview.js <out.html> <appHome>
// With "cover" after them: only the bar and the journal, as in preview.png, a 922x1088 window at
// twice the size: chrome --headless --hide-scrollbars --force-device-scale-factor=2
//   --window-size=922,1088 --screenshot=preview.png file:///<out.html>
// The colors, sizes and texts are the mod's; the layout engine is a browser's, not GPUI's.
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { html, load as start } from "./stub.js";

// What the mod reads as it starts has arrived.
const load = async name => { const it = await start(name); await new Promise(done => setImmediate(done)); return it; };

const [out, app, cover] = process.argv.slice(2);
const icons = src => src.startsWith("mods/clockworks-side/") ? fileURLToPath(new URL(`../${src}`, import.meta.url)) : `${app}/${src}`;
const bars = cover ? [["cover-terminals-ask", 330]] : [["groups", 360], ["groups-folded", 360], ["filter-groups", 360], ["groups-rail", 60], ["quiet", 330], ["quiet-narrow", 200], ["quiet-rail", 60], ["drag-space", 330], ["drag-folded", 330], ["drag-into", 330], ["drag-out", 330], ["drag-group", 330], ["full", 330], ["plain", 330], ["many", 330], ["machines", 330], ["resting", 330], ["read", 330], ["rail", 60], ["update", 330], ["update-narrow", 200], ["update-rail", 60], ["terminals-off", 330], ["terminals-running", 330], ["terminals-all", 330], ["terminals-open", 330], ["terminals-apart", 330], ["terminals-narrow", 200], ["terminals-ask", 330], ["terminals-ask-folded", 330], ["terminals-ask-rail", 60], ["drag-terminals", 330]];
let body = "";
for (const [name, width] of bars) {
  const part = async p => {
    const { view, fixture } = await load(`${name}:${p}`);
    if (view.list) view.list.filter = fixture.filter;
    globalThis.localStorage = { getItem: key => key === "shells.open" && fixture.unfolded ? JSON.stringify(fixture.unfolded) : null, setItem() {} };
    if (view.list?.drag && fixture.dragging) Object.assign(view.list.drag, fixture.dragging);
    return html(view.render(), icons);
  };
  body += `<aside style="width:${width}px"><div style="height:46px;flex:none">${await part("top")}</div><div style="flex:1;min-height:0">${await part("list")}</div><div style="height:68px;flex:none">${await part("foot")}</div></aside>`;
}
for (const [name, width] of cover ? [] : [["update-window-clone", 480], ["update-window-manual", 480], ["update-window-changes", 480], ["update-window-asking", 480], ["update-window-none", 480], ["groups-edit", 520], ["groups-new", 520], ["groups-menu-group", 240], ["groups-menu-color", 240], ["groups-menu-icon", 240], ["groups-menu-head", 240]]) {
  const { view, fixture } = await load(name);
  if (fixture.menuPart) view.menu.toggle(fixture.menuPart);
  body += `<aside style="width:${width}px;height:auto;align-self:flex-start;background:#25272b">${html(view.render(), icons)}</aside>`;
}
for (const name of cover ? ["journal-rich"] : ["journal-rich", "journal", "journal-run"]) {
  body += `<aside style="width:520px;background:#17191d;${name === "journal-rich" ? "height:auto;align-self:flex-start" : ""}">${html((await load(`${name}:journal`)).view.render(), icons)}</aside>`;
}
writeFileSync(out, `<!doctype html><meta charset="utf-8"><style>*{box-sizing:border-box}body{margin:0;background:#000;display:flex;gap:20px;font-family:Geist,sans-serif;color:#eeeeef;white-space:pre-wrap;height:940px}aside{background:#101114;display:flex;flex-direction:column;height:940px;flex:none}::-webkit-scrollbar{width:0}${cover ? "body{background:#101114;height:1088px;padding:24px;gap:24px;overflow:hidden}aside{height:1040px!important;overflow:hidden}" : ""}</style>${body}`);
