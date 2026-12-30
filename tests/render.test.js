// What the person reads and what clicks do, on the made-up world of fixture.js.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { byId, cx, ids, load, seedJournal, texts, walk } from "./stub.js";

globalThis.localStorage = (() => { let m = new Map(); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), clear: () => m.clear() }; })();
const show = async scenario => { localStorage.clear(); const { view, fixture } = await load(scenario); fixture.calls.length = 0; return { view, fixture, calls: fixture.calls, draw: () => view.render() }; };
const said = el => texts(el).join(" | ");

test("the whole list: counters, For you, tree", async () => {
  const { draw } = await show("full:list");
  const el = draw();
  assert.deepEqual(["ask", "run", "mute", "done"].map(id => texts(byId(el, `count-${id}`))[0]), ["1", "3", "1", "2"]);
  assert.match(said(byId(el, "ask-t3")), /Contact form \| 2m \| Storefront · wants to run “docker ps” \| Open/);
  assert.match(said(byId(el, "done-t6")), /Home page ideas \| recipes · 8m/);
  assert.match(said(byId(el, "row-t1")), /Site redesign \| 4m \| 2 subagents working/);
  assert.match(said(byId(el, "row-t4:a4444444444444444")), /Quiet · 6m \| Last: Running the tests/);
  assert.deepEqual(ids(el, "space-").filter(id => !id.includes("fold")).slice(0, 5), ["space-notebook", "space-storefront", "space-board", "space-recipes", "space-cards"]);
  assert.ok(!said(el).includes("At rest"), "a space at rest stays in its place");
  assert.equal(ids(el, "group-").length, 0);
  assert.ok(!said(el).includes("Dev server"), "a background command is no subagent");
});

test("clicks: focus only, never a key sent to a terminal", async () => {
  const { draw, calls } = await show("full:list");
  const el = draw();
  byId(el, "ask-open-t3").on.on_click({}, cx);
  byId(el, "row-t1:a1111111111111111").on.on_click({}, cx);
  byId(el, "row-th").on.on_click({}, cx);
  const sub = { id: "a1111111111111111", address: "t1", title: "Inspect the backups" };
  const at = calls.find(([c]) => c === "pane.split")[1].props.at;
  assert.ok(Math.abs(Date.now() - at) < 5000);
  assert.deepEqual(calls.filter(([c]) => c !== "order"), [["pane.focus", { pane: "p-t3" }], ["pane.focus", { pane: "p-t1" }],
    ["pane.split", { pane: "p-t1", direction: "right", mod: "clockworks-side", props: { part: "journal", tab: "tab-notebook", sub, from: "p-t1", at } }], ["terminal.peek", { terminal: "th" }]]);
});

test("a counter filters, and a second click shows everything again", async () => {
  const { draw } = await show("full:list");
  byId(draw(), "count-mute").on.on_click({}, cx);
  const el = draw();
  assert.deepEqual(ids(el, "row-"), ["row-t4", "row-t4:a4444444444444444"]);
  assert.equal(byId(el, "for-you"), undefined);
  byId(el, "count-mute").on.on_click({}, cx);
  assert.ok(byId(draw(), "row-t1"));
});

test("folds: a space, a space at rest, an agent's subagents", async () => {
  const { view, draw } = await show("full:list");
  byId(draw(), "space-fold-notebook").on.on_click({}, cx);
  assert.equal(byId(draw(), "row-t1"), undefined);
  assert.ok(byId(draw(), "row-t7"), "a space at rest starts open");
  byId(draw(), "space-fold-cards").on.on_click({}, cx);
  assert.equal(byId(draw(), "row-t7"), undefined);
  view.list.hovered = "t4";
  byId(draw(), "fold-t4").on.on_click({}, cx);
  assert.equal(byId(draw(), "row-t4:a4444444444444444"), undefined);
});

test("dragging a space moves it; a plain click shows it", async () => {
  const { draw, calls } = await show("full:list");
  const move = { pressed_button: "left", position: { x: 50, y: 50 }, local_position: { x: 50, y: 25 }, bounds: { width: 330, height: 28 } };
  const down = id => byId(draw(), id).on["on_mouse_down:left"]({ position: { x: 0, y: 0 } }, cx), whole = () => byId(draw(), "clockworks-list").on;
  down("space-notebook");
  whole().on_window_mouse_move(move, cx);
  byId(draw(), "aim-board").on.on_mouse_move(move, cx);
  whole()["on_window_mouse_up:left"]({}, cx);
  down("space-recipes");
  whole()["on_window_mouse_up:left"]({}, cx);
  assert.deepEqual(calls.filter(([c]) => c !== "order"), [["space.move", { id: "notebook", index: 3 }], ["space.select", { id: "recipes" }]]);
});

test("drawing never moves a space or touches a terminal", async () => {
  for (const s of ["full:list", "machines:list", "rail:list", "many:list"]) {
    const { draw, calls } = await show(s);
    draw(); draw();
    assert.deepEqual([...new Set(calls.map(([c]) => c))], ["order"], s);
  }
});

test("options: no activity line, subagents folded", async () => {
  assert.ok(!said((await show("plain:list")).draw()).includes("subagents working"));
  assert.equal(byId((await show("folded:list")).draw(), "row-t1:a1111111111111111"), undefined);
});

test("without `records` the list still works", async () => {
  const el = (await show("norecords:list")).draw();
  assert.ok(byId(el, "row-t1"));
  assert.equal(ids(el, "row-t1:").length, 0);
});

test("For you: gone when there is nothing, capped when there is a lot", async () => {
  const many = (await show("many:list")).draw();
  assert.equal(ids(many, "ask-open-").length, 3);
  assert.match(said(byId(many, "for-you-more")), /and \d+ more/);
  assert.equal(byId((await show("empty:list")).draw(), "for-you"), undefined);
});

test("For you: as tall as its cards, scrolls only past its limit", async () => {
  const one = byId((await show("full:list")).draw(), "for-you");
  assert.equal(one.set.overflow_y_scrollbar, undefined);
  assert.equal(one.set.h ?? one.set.max_h, undefined);
  const { draw } = await show("many:list");
  assert.equal(byId(draw(), "for-you").set.overflow_y_scrollbar, undefined, "folded, everything fits");
  byId(draw(), "for-you-more").on.on_click({}, cx);
  const all = byId(draw(), "for-you").set;
  assert.deepEqual([all.h, all.overflow_y_scrollbar], [360, true]);
});

test("rail: one cell per space with its most urgent state", async () => {
  const { draw, calls } = await show("rail:list");
  const el = draw();
  assert.equal(ids(el, "rail-").length, 10);
  assert.match(byId(el, "rail-storefront").set.tooltip, /Needs you/);
  assert.match(byId(el, "rail-notebook").set.tooltip, /Working/);
  byId(el, "rail-storefront").on.on_click({}, cx);
  assert.deepEqual(calls.at(-1), ["pane.focus", { pane: "p-t3" }]);
});

test("quota in the footer", async () => {
  assert.match(said((await show("full:foot")).draw()), /5h \| 42% \| 2h 4\dm left \| 7d \| 78%/);
  assert.match(said((await show("noquota:foot")).draw()), /5h \| – \| not set up \| 7d \| –/);
  assert.match(said((await show("stale:foot")).draw()), /5h \| – \| ended \| 7d \| 78%/);
});

test("journal: a second subagent reuses the pane", async () => {
  const { draw, calls, fixture } = await show("journal:list");
  byId(draw(), "row-t1:a2222222222222222").on.on_click({}, cx);
  assert.deepEqual(calls.filter(([c]) => c !== "order"), [["pane.focus", { pane: "p-t1" }]]);
  assert.equal(fixture.shared("clockworks.journals")["tab-notebook"].id, "a2222222222222222");
});

test("journal: instructions, messages, tools, result", async () => {
  const { draw, calls } = await show("journal:journal");
  const el = draw(), text = said(el);
  assert.match(text, /Repo status \| Done \| Subagent, read-only/);
  assert.match(text, /Instructions \| Check that every backup.* \| Delete nothing\./);
  assert.match(text, /Bash \| List the backups \| ls \| -l \| \/srv\/backups \| monday\.tar/);
  assert.match(text, /Read \| failed \| …\/2026\/12\/night\.log \| File not found/);
  assert.match(text, /Result \| All five backups are there\./);
  byId(el, "journal-close").on.on_click({}, cx);
  assert.deepEqual(calls.at(-1), ["pane.close", { pane: "p-journal" }]);
  assert.match(said((await show("journal-run:journal")).draw()), /Working/);
  assert.match(said((await show("journal-cut:journal")).draw()), /only the end is shown/);
  assert.match(said((await show("journal-missing:journal")).draw()), /Journal not found/);
  assert.match(said((await show("journal-wait:journal")).draw()), /Reading the journal/);
});

test("journal: rich content, analysed once per version", async () => {
  const { view, fixture, draw } = await show("journal-rich:journal");
  const { panel } = view, t = fixture.theme(), el = draw(), text = said(el).replace(/\u00a0/g, " ");
  const color = value => walk(el).find(e => texts(e).length === 1 && texts(e)[0].replace(/\u00a0/g, " ") === value && e.set.text_color)?.set.text_color;
  assert.match(text, /Result \| Summary/);
  assert.equal(color("Edit"), t.ansi5);
  assert.equal(color("git"), t.ansi3);
  assert.equal(color("+const TIMEOUT = settings.timeout;"), t.ansi10);
  assert.equal(color("-const TIMEOUT = 10000;"), t.blocked);
  assert.equal(color("export"), t.ansi5);
  assert.match(text, /See \[the docs\]\(https:\/\/example\.com\/doc\) and !\[diagram\]/, "a link stays text");
  assert.ok(walk(el).every(e => !["image", "link"].includes(e.kind) && (!e.on.on_click || e.set.id === "journal-close")));
  const before = panel.view;
  draw();
  assert.equal(panel.view, before);
  assert.equal(panel.view.length, panel.blocks(panel.data).length, "following the end counts on it");
});

test("journal: follows the end only from the end", async () => {
  const { view, fixture } = await show("journal-run:journal");
  const { panel } = view, { scroll } = panel;
  await seedJournal(panel, fixture.journal(false, "3:3"), "journal-run:journal");
  assert.equal(scroll.at, panel.blocks(panel.data).length);
  Object.assign(scroll, { at: null, content_size: () => ({ height: 2000 }), viewport_size: () => ({ height: 500 }), offset: () => ({ y: 300 }) });
  await seedJournal(panel, fixture.journal(false, "4:4"), "journal-run:journal");
  assert.equal(scroll.at, null);
  scroll.offset = () => ({ y: 1495 });
  await seedJournal(panel, fixture.journal(false, "5:5"), "journal-run:journal");
  assert.ok(scroll.at);
});

test("journal: read after five seconds in front, for the sidebar too", async () => {
  const { view, fixture } = await show("journal:journal");
  const { panel } = view, READ = "clockworks.read", at = Date.now();
  for (let ms = 0; ms <= 4750; ms += 250) panel.reading(at + ms);
  fixture.screen.active = false; panel.reading(at + 5000);
  fixture.screen.active = true;
  for (let ms = 5250; ms <= 10000; ms += 250) panel.reading(at + ms);
  assert.equal(fixture.shared(READ), undefined, "leaving the window starts again");
  panel.reading(at + 10250);
  assert.deepEqual(fixture.shared(READ), { "t1:a5555555555555555": at + 10250 });
  assert.equal(panel.onScreen(), true);
  fixture.screen.visible = false;
  assert.equal(panel.onScreen(), false);
});

test("a read subagent leaves the counter and the filter, not the tree", async () => {
  const { draw } = await show("read:list");
  const el = draw();
  assert.equal(texts(byId(el, "count-done"))[0], "1");
  const row = byId(el, "row-t1:a5555555555555555");
  assert.equal(row.set.opacity, 0.65);
  assert.ok(row.on.on_click);
  byId(el, "count-done").on.on_click({}, cx);
  assert.equal(byId(draw(), "row-t1:a5555555555555555"), undefined);
});

test("read on click: a finished one at once, not one still at work", async () => {
  const { fixture, draw, calls } = await show("read-click:list"), done = "t1:a5555555555555555";
  assert.equal(texts(byId(draw(), "count-done"))[0], "2");
  byId(draw(), "row-t1:a1111111111111111").on.on_click({}, cx);
  assert.equal(fixture.shared("clockworks.read"), undefined);
  byId(draw(), `row-${done}`).on.on_click({}, cx);
  assert.deepEqual(Object.keys(fixture.shared("clockworks.read")), [done]);
  assert.ok(calls.some(([c]) => c === "pane.split"), "its journal opens all the same");
  assert.equal(texts(byId(draw(), "count-done"))[0], "1");
  const five = await show("full:list");
  byId(five.draw(), `row-${done}`).on.on_click({}, cx);
  assert.equal(five.fixture.shared("clockworks.read"), undefined, "by default a click isn't enough");
});

test("read when it finishes: never stands out, stays in the tree", async () => {
  const { fixture, draw } = await show("read-finish:list"), el = draw();
  assert.equal(texts(byId(el, "count-done"))[0], "1", "the agent only");
  const row = byId(el, "row-t1:a5555555555555555");
  assert.equal(row.set.opacity, 0.65);
  assert.doesNotMatch(said(row), /Done/);
  assert.equal(fixture.shared("clockworks.read"), undefined);
  assert.match(said((await show("journal-finish:journal")).draw()), /Done, read/);
});

test("counters: two lines of two where four labels don't fit", async () => {
  const lines = async scenario => { const bar = walk((await show(scenario)).draw()).find(e => e.kind === "v" && ids(e, "count-").length === 4 && e.set.pb === 10); return bar.kids.map(k => ids(k, "count-").length); };
  assert.deepEqual(await lines("full:list"), [4]);
  assert.deepEqual(await lines("narrow:list"), [2, 2]);
});

test("everything shown is in English", () => {
  const mod = new URL("../mods/clockworks-side/", import.meta.url);
  // rich.js also recognizes errors in the outputs of tools that speak French.
  for (const f of readdirSync(mod).filter(f => f.endsWith(".js") && f !== "rich.js")) assert.doesNotMatch(readFileSync(new URL(f, mod), "utf8"), /[À-ÿœ«»]/, f);
  assert.doesNotMatch(readFileSync(new URL("../layouts/cw-herdr.json", import.meta.url), "utf8"), /[À-ÿœ«»]/);
});

test("the active row is filled with its state's color, stronger than news elsewhere", async () => {
  const plain = (await show("full:list")).draw(), fill = (el, id) => byId(el, id).set.bg;
  assert.equal(fill(plain, "row-t1"), "#e5c07b47", "at work");
  assert.equal(fill(plain, "row-t3"), "#f0705f21");
  assert.equal(fill(plain, "row-t6"), "#bad5a21a");
  assert.equal(fill(plain, "row-t2"), "#00000000");
  assert.equal(fill((await show("active-ask:list")).draw(), "row-t3"), "#f0705f47");
  assert.equal(fill((await show("terminals-open:list")).draw(), "terms-notebook"), "#a7b4c647", "a free shell");
  const rail = (await show("rail:list")).draw();
  assert.equal(fill(rail, "rail-notebook"), "#e5c07b47");
  assert.equal(fill(rail, "rail-storefront"), "#f0705f21");
  const grouped = (await show("groups-rail:list")).draw();
  for (const id of ids(grouped, "railgroup-")) assert.equal(fill(grouped, id), "#00000000", "an open group leaves it to its spaces");
});

test("a group's title is a heading in its color, filled only when folded over the active row", async () => {
  const el = (await show("groups:list")).draw(), heads = ids(el, "group-").filter(id => !id.includes("terms"));
  assert.ok(heads.length > 1);
  for (const id of heads) {
    const head = byId(el, id);
    assert.equal(head.set.bg, "#00000000");
    assert.ok(head.kids.some(k => k.set?.h === 1), "its line");
    assert.notEqual(head.kids.find(k => k.set?.font_semibold).set.text_color, "#eeeeef");
  }
});
