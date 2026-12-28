// Rows that come and go open and close instead of making the list jump. The movement is native:
// this only gives heights. Every draw is right without it, so nothing depends on it.
import { v_flex } from "gpui-base";

const SLIDE = { duration: 170, easing: "ease-out" };
const GONE = 400; // ms the room of a row that left is kept, closed
const FRAME = 32; // ms before a new row, first drawn closed, opens

export const slide = (el, height) => el.h(height).overflow_hidden().transition("height", SLIDE);
const room = (key, height) => slide(v_flex().id(`room-${key}`).flex_none(), height);

export class Motion {
  constructor() {
    this.known = []; // the last draw's rows, in order: { key, until: when a gone one is forgotten }
    this.scene = null;
  }

  // `rows`: { el, key, height } (no key: drawn as it is). `scene`: when it changes, or is null,
  // nothing moves. `cx`: render's, to draw once more. Gives the elements, and where each row went.
  place(rows, { scene = null, now, cx }) {
    const still = scene === null || scene !== this.scene || !this.known.length;
    const before = new Set(this.known.map(k => k.key)), seen = new Set(), out = [];
    const fresh = [];
    for (const row of rows) {
      const key = row.key && !seen.has(row.key) ? row.key : null;
      if (key) seen.add(key);
      if (key && !still && !before.has(key)) fresh.push(key);
      out.push({ ...row, key });
    }
    // Closed for one draw. Without that second draw they would stay so: open at once then.
    let closed = new Set(fresh);
    if (fresh.length) try { cx.timer.after(FRAME, cx => cx.notify()); } catch { closed = new Set(); }
    if (!still) {
      let after = null; // the row above, in the last draw
      for (const { key, until } of this.known) {
        const end = until ?? now + GONE;
        if (!seen.has(key) && now < end) out.splice(after === null ? 0 : out.findIndex(r => r.key === after) + 1, 0, { key, gone: end });
        if (seen.has(key) || now < end) after = key;
      }
    }
    this.scene = scene;
    this.known = out.filter(r => r.key).map(r => ({ key: r.key, until: r.gone }));
    return {
      els: out.map(r => !r.key ? r.el : r.gone ? room(r.key, 0) : room(r.key, closed.has(r.key) ? 0 : r.height).child(r.el)),
      at: index => index < 0 ? index : out.findIndex(r => r.el === rows[index]?.el),
    };
  }
}
