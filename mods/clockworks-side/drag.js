// Dragging a space or a group in the list. gpui-kit has no drag of its own inside the app (only
// files, to and from outside): this follows the pointer from the window's mouse events.
// `over` is where a release would land. It is null when that would change nothing, so what isn't
// announced doesn't happen, and what is announced is exactly what `release` does.
// Escape isn't seen: keys go to the terminal that has the keyboard, and a drag doesn't take it away.
import { run, settings, spaces, window } from "herdr";
import { groupOf, moveGroup, planGroup, planSpace, putSpace } from "./groups.js";
import { changeGroups, currentGroups } from "./spaces.js";

const THRESHOLD = 4; // px before a press becomes a drag
const TICK = 90, SPRING = 600; // ms
const EDGE = 28; // px at the top and bottom of the list that scroll it

export class SidebarDrag {
  constructor(scroll) {
    this.scroll = scroll;
    this.reset();
  }

  reset() {
    this.timer?.cancel();
    this.timer = null;
    this.pressed = null; // { kind: "space" | "group", id, x, y, click }: the button is down on it
    this.on = false; // it has moved: this is a drag
    this.over = null; // { kind, id, after }
    this.at = null; // the pointer in the list, for the label
    this.aimed = false; // a row answered for the pointer during this move
    this.hover = null; // { id, since }: the group's header under the pointer
    this.sprung = new Set(); // folded groups opened for this drag only
    this.edge = 0;
    this.row = null;
    this.lastY = undefined;
  }

  is(kind, id) { return this.on && this.pressed.kind === kind && this.pressed.id === id; }
  // Can be let go out of its group.
  get grouped() { return this.on && this.pressed.kind === "space" && groupOf(currentGroups(), this.pressed.id) !== null; }

  press(kind, id, e, click) {
    this.reset();
    this.pressed = { kind, id, x: e.position?.x ?? 0, y: e.position?.y ?? 0, click };
  }

  // Every move in the window, against the whole list's box.
  move(e, cx) {
    if (!this.pressed) return;
    // Let go outside the window: no release was seen.
    if (e.pressed_button !== "left") { this.cancel(cx); return; }
    const zoom = settings().zoom || 1;
    if (!this.on) {
      if (Math.hypot(e.position.x - this.pressed.x, e.position.y - this.pressed.y) < THRESHOLD * zoom) return;
      this.on = true;
      this.next(cx);
    }
    const { local_position: at, bounds } = e;
    this.at = { x: at.x / zoom, y: at.y / zoom, width: bounds.width / zoom, height: bounds.height / zoom };
    // Out of the list there is nowhere to land.
    if (at.x < 0 || at.y < 0 || at.x > bounds.width || at.y > bounds.height) this.over = this.hover = null;
    cx.notify();
  }

  // The same moves, against the part that scrolls.
  moveInTree({ local_position: at, bounds }) {
    if (!this.on) return;
    const edge = EDGE * (settings().zoom || 1), inside = at.x >= 0 && at.x <= bounds.width;
    this.edge = !inside || at.y < 0 || at.y > bounds.height ? 0 : at.y < edge ? -1 : at.y > bounds.height - edge ? 1 : 0;
  }

  // The pointer is over a row that stands for `over`. `row`: its index in the list.
  aim(over, row, cx) {
    if (!this.on) return;
    this.aimed = true;
    if (row !== null) this.row = row;
    if (over?.header) { if (this.hover?.id !== over.id) this.hover = { id: over.id, since: Date.now() }; } else this.hover = null;
    this.over = over && this.plan(over) ? { kind: over.kind, id: over.id, after: Boolean(over.after) } : null;
    cx.notify();
  }

  // After the rows, for the whole list: over none of them, there is nowhere to land.
  settle(cx) {
    if (!this.on) return;
    if (!this.aimed && (this.over || this.hover)) { this.over = this.hover = null; cx.notify(); }
    this.aimed = false;
  }

  plan(over) {
    const { kind, id } = this.pressed, groups = currentGroups();
    if (kind === "group") return over.kind === "order" ? planGroup(groups, id, over) : null;
    return over.kind === "order" ? null : planSpace(spaces(), groups, id, over);
  }

  release(cx) {
    const { pressed, on, over } = this;
    if (!pressed) return;
    const plan = over && this.plan(over);
    this.reset();
    if (!on) pressed.click?.();
    else if (plan && pressed.kind === "group") changeGroups(groups => moveGroup(groups, pressed.id, plan.index));
    else if (plan) {
      const { group, index } = plan, { id } = pressed;
      if ((groupOf(currentGroups(), id)?.id ?? null) !== group) changeGroups(groups => putSpace(groups, id, group));
      if (index !== null) run("space.move", { id, index: index + 1 });
    }
    cx.notify();
  }

  cancel(cx) {
    if (!this.pressed) return;
    this.reset();
    cx.notify();
  }

  next(cx) { this.timer = cx.timer.after(TICK, cx => this.tick(cx)); }

  tick(cx) {
    if (!this.on) return;
    // Another window took over, or what is dragged was closed.
    const { kind, id } = this.pressed, there = kind === "space" ? spaces() : currentGroups();
    if (window()?.active === false || !there.some(x => x.id === id)) { this.cancel(cx); return; }
    if (this.hover && Date.now() - this.hover.since >= SPRING && kind === "space" && !this.sprung.has(this.hover.id)) {
      this.sprung.add(this.hover.id);
      cx.notify();
    }
    this.autoscroll(cx);
    this.next(cx);
  }

  // A list can only be asked to show a row: near an edge, the next one, then the next.
  autoscroll(cx) {
    const y = this.scroll.offset().y;
    // The rows went by under a still pointer: nothing is aimed at until it moves.
    if (this.lastY !== undefined && y !== this.lastY && this.over) { this.over = null; cx.notify(); }
    this.lastY = y;
    if (!this.edge || this.row === null || this.row < 0 || this.row >= this.count) return;
    this.scroll.scroll_to_item(this.row);
    this.row += this.edge;
    cx.notify();
  }
}
