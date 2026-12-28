// Small drawing parts shared by the list and the footer.
import { div, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { STATES } from "./logic.js";
import { icon } from "./menus.js";

// Theme colors only. `done` is the terminals' green, not the theme's `done`: that one is blue,
// too close to Silencieux once both are on screen.
export const stateColor = (t, state) => ({
  ask: t.blocked, run: t.working, wait: t.working, mute: t.ansi12, done: t.ansi10,
})[state] ?? t.muted;

export function stateIcon(t, state, size, color = stateColor(t, state)) {
  const el = svg(`mods/clockworks-side/icons/${STATES[state].icon}.svg`).size(size).flex_none().text_color(color);
  return state === "run" ? el.spin(1100) : el;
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
