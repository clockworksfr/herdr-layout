// Small drawing parts shared by the list and the footer.
import { div, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { settings } from "herdr";
import { STATES } from "./logic.js";
import { icon } from "./menus.js";

// Theme colors only. `done` is the terminals' green, not the theme's `done`: that one is blue,
// too close to Silencieux once both are on screen.
export const stateColor = (t, state) => ({
  ask: t.blocked, run: t.working, wait: t.working, mute: t.ansi12, done: t.ansi10,
})[state] ?? t.muted;

export function stateIcon(t, state, size, color = stateColor(t, state)) {
  const { icon: glyph, frames, every } = STATES[state];
  const box = h_flex().size(size).flex_none().items_center().justify_center();
  // At work: characters, like a tool in a terminal. They may be wider than the box.
  if (frames) return box.child(div().flex_none().whitespace_nowrap().font_family(mono()).text_size(state === "run" ? size : size * 0.6)
    .line_height(`${size}px`).text_color(color).frames(frames, every));
  const el = svg(own(glyph)).size(size).flex_none().text_color(color);
  return state === "ask" ? box.loop("opacity", { from: 1, to: 0.45, period: 1800 }).child(el) : el;
}

// Behind a row of the list, then under the pointer. The active row: its state's color, strong; `accent`
// at rest. The others: only what is news, faint. `state`: an agent's, or a terminal's `kind`.
export function rowFill(t, { active = false, state } = {}) {
  if (active) {
    const color = ["task", "server", "open"].includes(state) ? t.ansi6 : !state || state === "idle" || state === "free" ? t.accent : stateColor(t, state);
    return [`${color}47`, `${color}52`];
  }
  if (state === "ask") return [`${t.blocked}21`, `${t.blocked}2e`];
  if (state === "done") return [`${t.ansi10}1a`, `${t.ansi10}26`];
  return ["#00000000", t.hover];
}

export const mono = () => settings().font_family ?? "JetBrains Mono";
const own = name => `mods/clockworks-side/icons/${name}.svg`;

// A terminal without an agent: a prompt. Its cursor blinks while a command works ("task"); "ask":
// a question mark instead. "server", "open" and "free" stand still.
export function promptIcon(t, kind, size = 14) {
  const color = { ask: t.blocked, free: t.dim }[kind] ?? t.ansi6;
  const part = name => svg(own(name)).size(size).text_color(color);
  const end = div().absolute().left(0).top(0).size(size).child(part(kind === "ask" ? "question" : "cursor"));
  return div().relative().flex_none().size(size).child(part("prompt"))
    .child(kind === "ask" || kind === "task" ? end.loop("opacity", { from: 1, to: 0, period: 900 }) : end);
}

export const chevron = (t, open) => svg(`mods/workspace-chrome/chevron-${open ? "down" : "right"}.svg`).size(12).flex_none().text_color(t.muted);

// Presses stay out of the window drag and the row under the button.
export const quiet = el => el.on_mouse_down("left", (_e, cx) => cx.stop_propagation()).on_mouse_up("left", (_e, cx) => cx.stop_propagation());

export function iconButton(t, id, glyph, label, action, size = 26) {
  return quiet(h_flex().id(id).size(size).flex_none().items_center().justify_center().rounded(7)
    .text_color(t.muted).hover(s => s.bg(t.hover).text_color(t.foreground)).cursor_pointer().tooltip(label).accessibility_label(label))
    .on_click(action).child(icon(glyph, 15));
}

export const text = () => div().min_w(0).truncate();
