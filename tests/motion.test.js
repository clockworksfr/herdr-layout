// Rows that open and close: only heights, and every draw right without them.
import test from "node:test";
import assert from "node:assert/strict";
import { byId, ids, load } from "./stub.js";

globalThis.localStorage = { getItem: () => null, setItem() {} };
await load("full:list");
const { Motion } = await import("../mods/clockworks-side/motion.js");
const row = key => ({ el: key, key, height: 20 });
const heights = ({ els }) => els.map(e => [e.set.id.slice(5), e.set.h]);
const waker = () => { const asked = []; return { asked, timer: { after: ms => asked.push(ms) } }; };

test("a row comes in closed, opens at the next draw, and leaves its room closed for a moment", () => {
  const m = new Motion(), cx = waker(), draw = (keys, now, scene = "a") => m.place(keys.map(row), { scene, now, cx });
  assert.deepEqual(heights(draw(["a", "c"], 0)), [["a", 20], ["c", 20]], "the first draw: nothing moves");
  assert.deepEqual(heights(draw(["a", "b", "c"], 1)), [["a", 20], ["b", 0], ["c", 20]]);
  assert.equal(cx.asked.length, 1);
  assert.deepEqual(heights(draw(["a", "b", "c"], 40)), [["a", 20], ["b", 20], ["c", 20]]);
  const placed = draw(["b", "c"], 100);
  assert.deepEqual(heights(placed), [["a", 0], ["b", 20], ["c", 20]]);
  assert.equal(placed.at(1), 2, "where the rows went");
  assert.deepEqual(heights(draw(["b"], 200)), [["a", 0], ["b", 20], ["c", 0]]);
  assert.deepEqual(heights(draw(["b"], 550)), [["b", 20], ["c", 0]]);
  assert.deepEqual(heights(draw(["b"], 700)), [["b", 20]]);
  assert.deepEqual(heights(draw(["x", "y"], 800, "b")), [["x", 20], ["y", 20]], "another scene");
  assert.deepEqual(heights(draw(["z"], 900, null)), [["z", 20]], "still");
  assert.equal(cx.asked.length, 1);
});

test("without a second draw, rows open at once", () => {
  const m = new Motion();
  m.place([row("a")], { scene: "a", now: 0 });
  assert.deepEqual(heights(m.place([row("a"), row("b"), row("b")].slice(0, 2), { scene: "a", now: 1 })), [["a", 20], ["b", 20]]);
});

test("the sidebar: every row has its height, and For you keeps its place when empty", async () => {
  for (const scenario of ["groups:list", "terminals-ask:list", "terminals-open:list"]) {
    const { view } = await load(scenario), el = view.render();
    const rooms = ids(el, "room-");
    assert.ok(rooms.length > 5 && new Set(rooms).size === rooms.length);
    for (const id of rooms) assert.ok(byId(el, id).set.h >= 24, id);
    if (scenario !== "terminals-open:list") assert.ok(byId(el, "for-you-room").set.h > 0);
    view.list.filter = "run";
    assert.equal(byId(view.render(), "for-you-room").set.h, 0);
  }
});
