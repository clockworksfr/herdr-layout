// A stand-in for gpui-kit under Node: it records what the mod describes, as text, as handlers to
// call, and as approximate HTML (preview.js). `herdr-app check` is what validates the real calls.
import { registerHooks } from "node:module";
import { readFileSync } from "node:fs";

const MOD = new URL("../mods/clockworks-side/", import.meta.url).href;
const FIXTURE = new URL("./fixture.js", import.meta.url).href;
registerHooks({
  resolve(specifier, context, next) {
    if (specifier === "herdr") return { url: `${FIXTURE}?${globalThis.__scenario}`, shortCircuit: true };
    if (specifier === "gpui-kit" || specifier === "gpui-base") return { url: import.meta.url, shortCircuit: true };
    const found = next(specifier, context);
    return found.url.startsWith(MOD) && !found.url.includes("?") ? { ...found, url: `${found.url}?${globalThis.__scenario}` } : found;
  },
});

const HANDLERS = new Set(["on_click", "on_mouse_down", "on_mouse_up", "on_mouse_move", "on_hover", "on_key_down", "on_window_mouse_move", "on_window_mouse_up"]);
class El {
  constructor(kind, src) { this.kind = kind; this.src = src; this.kids = []; this.set = {}; this.on = {}; }
}
const make = (kind, src) => {
  const el = new El(kind, src);
  return new Proxy(el, {
    get(target, key, self) {
      if (key in target || typeof key === "symbol") return target[key];
      if (key === "then") return undefined;
      return (...args) => {
        if (key === "child") target.kids.push(args[0]);
        else if (key === "children") target.kids.push(...args[0]);
        else if (key === "when") { if (args[0]) return args[1](self); }
        else if (key === "hover") { /* a style for later */ }
        else if (HANDLERS.has(key)) target.on[typeof args[0] === "string" ? `${key}:${args[0]}` : key] = args.at(-1);
        else target.set[key] = args[0] ?? true;
        return self;
      };
    },
  });
};
export class View {}
export const div = () => make("div");
export const h_flex = () => make("h");
export const v_flex = () => make("v");
export const svg = src => make("svg", src);
export const image = src => make("image", src);
export const ScrollHandle = { new: () => ({ scroll_to_item(i) { this.at = i; }, offset: () => ({ y: 0 }), content_size: () => ({ height: 0 }), viewport_size: () => ({ height: 0 }) }) };

export const InputState = { new: ({ value = "" } = {}) => ({ on(event, f) { this[`on_${event}`] = f; }, focus() {}, value: () => value, type(text) { value = text; this.on_change({}, cx); } }) };
export const Input = { new: state => make("div").child(state.value()) };

export const cx = { notify() {}, spawn(fn) { fn(cx); }, stop_propagation() {}, focus_handle: () => ({ focus() {} }), timer: { every() {}, after() {} } };

export async function seedJournal(panel, text, scenario) {
  const { readJournal } = await import(`${MOD}journal.js?${scenario}`);
  panel.id = panel.sub().id;
  panel.show(readJournal(text));
}

export async function load(scenario) {
  globalThis.__scenario = scenario;
  const fixture = await import("herdr");
  const { default: Side } = await import(`${MOD}main.js?${scenario}`);
  const view = new Side();
  view.init(null, cx);
  view.quotaText = fixture.quotaText;
  if (view.panel && fixture.journalText) await seedJournal(view.panel, fixture.journalText, scenario);
  if (view.list) {
    view.list.prober.logs = fixture.logs;
    view.list.prober.subs = fixture.memory;
    view.list.prober.asks = fixture.asking;
    view.list.facts.machines = fixture.fixtureMachines;
  }
  return { view, fixture };
}

export const walk = el => el instanceof El ? [el, ...el.kids.flatMap(walk)] : [];
export const texts = el => el instanceof El ? el.kids.flatMap(texts) : el == null || el === "" ? [] : [String(el)];
export const byId = (el, id) => walk(el).find(e => e.set.id === id);
export const ids = (el, prefix) => walk(el).map(e => e.set.id).filter(id => id?.startsWith(prefix));

const px = v => typeof v === "number" ? `${v}px` : v;
const CSS = {
  h: v => `height:${px(v)}`, w: v => `width:${px(v)}`, size: v => `width:${px(v)};height:${px(v)}`, p: v => `padding:${px(v)}`,
  px: v => `padding-left:${px(v)};padding-right:${px(v)}`, py: v => `padding-top:${px(v)};padding-bottom:${px(v)}`,
  pt: v => `padding-top:${px(v)}`, pb: v => `padding-bottom:${px(v)}`, pl: v => `padding-left:${px(v)}`, pr: v => `padding-right:${px(v)}`,
  mt: v => `margin-top:${px(v)}`, mb: v => `margin-bottom:${px(v)}`, ml: v => `margin-left:${px(v)}`, mr: v => `margin-right:${px(v)}`,
  mx: v => `margin-left:${px(v)};margin-right:${px(v)}`, my: v => `margin-top:${px(v)};margin-bottom:${px(v)}`, gap: v => `gap:${px(v)}`,
  min_w: v => `min-width:${px(v)}`, max_w: v => `max-width:${px(v)}`, min_h: v => `min-height:${px(v)}`, max_h: v => `max-height:${px(v)}`,
  bg: v => `background:${v}`, text_color: v => `color:${v}`, text_size: v => `font-size:${px(v)}`, line_height: v => `line-height:${v}`,
  rounded: v => `border-radius:${px(v)}`, rounded_full: () => "border-radius:99px", border: v => `border:${px(v)} solid`,
  border_t: v => `border-top:${px(v)} solid`, border_l: v => `border-left:${px(v)} solid`, border_1: () => "border:1px solid", border_color: v => `border-color:${v}`,
  items_center: () => "align-items:center", items_start: () => "align-items:flex-start", justify_center: () => "justify-content:center",
  justify_between: () => "justify-content:space-between", justify_end: () => "justify-content:flex-end",
  flex_1: () => "flex:1 1 0%", flex_none: () => "flex:none", flex_auto: () => "flex:1 1 auto", flex_initial: () => "flex:0 1 auto",
  size_full: () => "width:100%;height:100%", w_full: () => "width:100%", truncate: () => "overflow:hidden;text-overflow:ellipsis;white-space:nowrap",
  whitespace_nowrap: () => "white-space:nowrap", overflow_hidden: () => "overflow:hidden", overflow_y_scrollbar: () => "overflow-y:auto",
  shadow_lg: () => "box-shadow:0 8px 24px #000a", border_dashed: () => "border-style:dashed", font_medium: () => "font-weight:500", font_semibold: () => "font-weight:600", font_bold: () => "font-weight:700", opacity: v => `opacity:${v}`,
  gap_x: v => `column-gap:${px(v)}`, max_w_full: () => "max-width:100%", border_b: v => `border-bottom:${px(v)} solid`, font_family: v => `font-family:'${v}','Noto Sans Mono',monospace`, flex_wrap: () => "flex-wrap:wrap", relative: () => "position:relative", absolute: () => "position:absolute", top: v => `top:${px(v)}`, bottom: v => `bottom:${px(v)}`, left: v => `left:${px(v)}`, right: v => `right:${px(v)}`,
};
export function html(el, icons) {
  if (!(el instanceof El)) return el == null ? "" : String(el).replace(/&/g, "&amp;").replace(/</g, "&lt;");
  const flow = { h: "display:flex;", v: "display:flex;flex-direction:column;" }[el.kind] ?? "";
  const style = flow + Object.entries(el.set).map(([k, v]) => CSS[k]?.(v)).filter(Boolean).join(";");
  if (el.kind !== "svg") return `<div style="${style}">${[el.set.frames].flat().at(-1) ?? ""}${el.kids.map(k => html(k, icons)).join("")}</div>`;
  // Tinted by shape, as the app does: the picture is only a mask.
  const uri = `data:image/svg+xml;base64,${readFileSync(icons(el.src)).toString("base64")}`;
  return `<div style="${style};background:currentColor;-webkit-mask:url('${uri}') center/contain no-repeat"></div>`;
}
