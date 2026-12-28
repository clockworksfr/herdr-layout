// Groups of spaces: the pure rules, then what the person sees and does.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import * as G from "../mods/clockworks-side/groups.js";
import { byId, cx, ids, load, texts, walk } from "./stub.js";

globalThis.localStorage = (() => { let m = new Map(); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), clear: () => m.clear() }; })();
const show = async (scenario, stored) => {
  localStorage.clear();
  const { view, fixture } = await load(scenario);
  // One world per scenario, shared by the tests here: start from its first state.
  const keys = ["clockworks.groups", "clockworks.looks", "space.colors"];
  const begin = start.get(scenario) ?? keys.map(k => structuredClone(fixture.shared(k)));
  start.set(scenario, begin);
  keys.forEach((k, i) => fixture.setShared(k, structuredClone(begin[i])));
  if (stored !== undefined) fixture.setShared("clockworks.groups", stored);
  fixture.calls.length = 0;
  return { view, fixture, draw: () => view.render(), calls: () => fixture.calls.filter(([c]) => c !== "order"), groups: () => G.readGroups(fixture.shared("clockworks.groups")) };
};
const start = new Map();
const said = el => texts(el).join(" | ");
const spacesIn = el => ids(el, "space-").filter(id => !id.includes("fold")).map(id => id.slice(6));
const members = groups => Object.fromEntries(groups.map(g => [g.id, g.spaces.filter(id => id !== "closed-long-ago")]));
// The pointer's way: down on `from`, over `to`, where the list's own handlers hear of it too.
const at = (share = 0.2, extra = {}) => ({ pressed_button: "left", position: { x: 50, y: 50 }, local_position: { x: 50, y: 28 * share }, bounds: { width: 330, height: 28 }, ...extra });
const list = draw => byId(draw(), "clockworks-list").on;
const grab = (draw, from) => {
  byId(draw(), from).on["on_mouse_down:left"]({ position: { x: 0, y: 0 } }, cx);
  list(draw).on_window_mouse_move(at(), cx);
};
const aim = (draw, to, share) => {
  list(draw).on_window_mouse_move(at(share), cx);
  if (to) byId(draw(), to).on.on_mouse_move(at(share), cx);
  list(draw).on_mouse_move(at(share), cx);
};
const drop = draw => list(draw)["on_window_mouse_up:left"]({}, cx);
const drag = (draw, from, to, share) => { grab(draw, from); aim(draw, to, share); drop(draw); };
const plainClick = (draw, id) => { byId(draw(), id).on["on_mouse_down:left"]({ position: { x: 0, y: 0 } }, cx); drop(draw); };

const S = (id, name) => ({ id, name });
test("unreadable or missing groups: none, and no error", () => {
  for (const bad of [undefined, null, "", "x", 3, [], {}, { groups: "x" }, { groups: [null, 1, [], { name: "sans id" }] }]) assert.deepEqual(G.readGroups(bad), []);
  assert.deepEqual(G.readGroups({ groups: [{ id: "a", name: " ", color: "#123456", icon: "../x", spaces: ["s1", 2, "s1"] }, { id: "a" }, { id: "b", spaces: ["s1", "s2"] }] }).map(g => [g.id, g.name, g.color, g.icon, g.spaces]),
    [["a", "Groupe", "ansi6", "server", ["s1"]], ["b", "Groupe", "ansi6", "server", ["s2"]]]);
  for (const bad of [undefined, 3, [], { s: null, r: { color: "x", icon: 4 } }]) assert.doesNotThrow(() => G.readLooks(bad));
});

const g = (id, spaces = [], extra = {}) => ({ id, name: id, color: "ansi4", icon: "globe", folded: false, spaces, ...extra });
test("putting, moving, dissolving, saving", () => {
  const groups = [g("a", ["1", "2"]), g("b", ["3"]), g("c")];
  assert.deepEqual(members(G.putSpace(groups, "1", "b")), { a: ["2"], b: ["3", "1"], c: [] });
  assert.deepEqual(members(G.putSpace(groups, "1", null)), { a: ["2"], b: ["3"], c: [] });
  assert.deepEqual(G.moveGroup(groups, "a", 2).map(x => x.id), ["b", "c", "a"]);
  assert.deepEqual(G.moveGroup(groups, "c", 0).map(x => x.id), ["c", "a", "b"]);
  assert.equal(G.moveGroup(groups, "nope", 1), groups);
  assert.deepEqual(G.dissolve(groups, "a").map(x => x.id), ["b", "c"]);
  const edit = { name: "B", color: "ansi1", icon: "leaf", added: ["1"], removed: ["3"] };
  assert.deepEqual(G.saveGroup(groups, { id: "b", ...edit }).map(x => [x.name, x.spaces]), [["a", ["2"]], ["B", ["1"]], ["c", []]]);
  assert.deepEqual(members(G.saveGroup(groups, { id: "new", ...edit })), { a: ["2"], b: ["3"], c: [], new: ["1"] });
  assert.deepEqual(G.newLook(groups), { color: "ansi6", icon: "code" });
});

test("a dropped space lands before or after the one it is dropped on", () => {
  const order = ["a", "b", "c", "d"];
  for (const from of [0, 1, 2, 3]) for (const to of [0, 1, 2, 3]) for (const after of [false, true]) {
    if (from === to) continue;
    const list = order.filter((_, i) => i !== from);
    list.splice(G.dropIndex(from, to, after), 0, order[from]);
    assert.equal(list.indexOf(order[from]) - list.indexOf(order[to]), after ? 1 : -1);
  }
});

test("color: the person's choice, else the group's, else the automatic one", () => {
  assert.equal(G.colorOf(undefined, null, "ansi1"), "ansi1");
  assert.equal(G.colorOf({}, g("a"), "ansi1"), "ansi4");
  assert.equal(G.colorOf({ color: "ansi2" }, g("a"), "ansi1"), "ansi2");
});

test("sections: loose spaces first, then groups, in Herdr's order whatever the state", async () => {
  const { draw } = await show("groups:list");
  const el = draw();
  assert.deepEqual(spacesIn(el), ["carnet", "vitrine", "board", "recettes", "cartes", "potager", "stockage", "scripts", "atelier", "sable"]);
  assert.deepEqual(ids(el, "group-"), ["group-projets", "group-jardin", "group-maison", "group-essais"]);
  const all = walk(el).map(e => e.set.id).filter(Boolean);
  assert.ok(all.indexOf("space-carnet") < all.indexOf("group-projets") && all.indexOf("group-projets") < all.indexOf("space-vitrine"));
  assert.ok(!said(el).includes("Au repos"));
  assert.ok(byId(el, "row-t7"), "a space at rest is open too");
});

test("a grouped space takes the group's color, the stored ones stay", async () => {
  const { draw, fixture, view } = await show("groups:list");
  const t = fixture.theme(), before = structuredClone(fixture.shared("space.colors"));
  const mark = (el, id) => { const m = byId(el, id).kids[0]; return m.set.bg ?? m.set.text_color; };
  const el = draw();
  assert.equal(before.vitrine, "ansi3");
  assert.equal(mark(el, "space-vitrine"), t.ansi4);
  assert.equal(mark(el, "space-cartes"), t.ansi1, "its own color, picked later");
  assert.equal(mark(el, "space-carnet"), t.ansi6);
  assert.match(byId(el, "space-recettes").kids[0].src, /groups\/beer\.svg$/);
  assert.deepEqual(fixture.shared("space.colors"), before);
  assert.ok(view.list);
});

test("fold: remembered, and the header shows the most urgent state", async () => {
  const { draw, groups } = await show("groups:list");
  const icons = id => walk(byId(draw(), id)).map(e => e.src).filter(s => s?.includes("clockworks-side/icons/") && !s.includes("groups/"));
  assert.deepEqual(icons("group-projets"), []);
  plainClick(draw, "group-projets");
  assert.equal(groups()[0].folded, true);
  assert.equal(byId(draw(), "space-vitrine"), undefined);
  assert.match(icons("group-projets")[0], /ask\.svg/);
  plainClick(draw, "group-projets");
  assert.ok(byId(draw(), "space-vitrine"));
});

test("the most urgent state of a group counts those who wait", () => {
  const row = (id, ...states) => ({ space: { id }, all: states.map(state => ({ kind: "agent", state })) });
  const state = (...rows) => G.arrange(rows, [g("a", rows.map(r => r.space.id))]).groups[0].state;
  assert.equal(state(row("1", "idle"), row("2", "wait")), "wait");
  assert.equal(state(row("1", "wait"), row("2", "run")), "run");
  assert.equal(state(row("1", "run"), row("2", "done", "mute"), row("3", "ask")), "ask");
  assert.equal(state(row("1")), null);
});

test("a filter opens the groups that match, hides the others, keeps the folds", async () => {
  const { view, draw, groups } = await show("filter-groups:list");
  assert.equal(byId(draw(), "space-vitrine"), undefined);
  view.list.filter = "ask";
  const el = draw();
  assert.deepEqual(ids(el, "group-"), ["group-projets"]);
  assert.deepEqual(spacesIn(el), ["vitrine"]);
  assert.ok(byId(el, "row-t3"));
  plainClick(draw, "group-projets");
  assert.ok(groups().every(x => x.folded));
  assert.deepEqual(["ask", "run", "mute", "done"].map(id => texts(byId(el, `count-${id}`))[0]), ["1", "3", "1", "2"]);
});

test("drag: onto a group, between its spaces, out of it", async () => {
  const { draw, groups, calls } = await show("groups:list");
  drag(draw, "space-carnet", "aim-group-maison");
  assert.deepEqual(members(groups()).maison, ["scripts", "stockage", "atelier", "carnet"]);
  assert.deepEqual(calls(), [], "Herdr's order doesn't change");
  drag(draw, "space-carnet", "aim-board", 0.8);
  assert.deepEqual(members(groups()).projets, ["vitrine", "recettes", "board", "cartes", "carnet"]);
  assert.deepEqual(calls(), [["space.move", { id: "carnet", index: 3 }]]);
  drag(draw, "space-potager", "drop-out");
  assert.deepEqual(members(groups()).jardin, []);
  assert.match(said(draw()), /Glisse un space ici/);
  drag(draw, "space-atelier", "aim-vitrine-1");
  assert.ok(members(groups()).projets.includes("atelier"), "an agent's row stands for its space");
});

// What the person sees of a drag: the line, the label, the way out, what is dimmed.
const shown = draw => {
  const el = draw(), all = walk(el).map(e => e.set.id).filter(Boolean), line = all.indexOf("drop-line");
  return {
    line: line < 0 ? null : all.slice(0, line).findLast(id => /^(space|group)-(?!fold)/.test(id)) ?? "top",
    label: said(byId(el, "drag-label")), out: all.includes("drop-out"),
    dimmed: walk(el).filter(e => e.set.opacity === 0.35).length,
  };
};
test("drag: the place announced is the place obtained, for every pair", async () => {
  const world = await show("groups:list"), { draw, fixture } = world;
  const order = fixture.spaces().map(s => s.id), stored = structuredClone(fixture.shared("clockworks.groups"));
  let landed = 0;
  for (const from of order) for (const to of order) for (const share of [0.1, 0.9]) {
    fixture.setShared("clockworks.groups", structuredClone(stored));
    fixture.calls.length = 0;
    const before = spacesIn(draw());
    grab(draw, `space-${from}`);
    aim(draw, `aim-${to}`, share);
    const all = walk(draw()).map(e => e.set.id).filter(Boolean), line = all.indexOf("drop-line");
    // The spaces above the line, but for the one that leaves its place.
    const above = line < 0 ? null : all.slice(0, line).filter(id => /^space-(?!fold)/.test(id)).map(id => id.slice(6)).filter(id => id !== from);
    drop(draw);
    const move = world.calls().find(([c]) => c === "space.move")?.[1], real = [...order];
    if (move) { real.splice(real.indexOf(from), 1); real.splice(move.index - 1, 0, from); }
    const rows = G.arrange(real.map(id => ({ space: { id }, all: [] })), world.groups());
    const after = [...rows.loose, ...rows.groups.flatMap(x => x.rows)].map(x => x.space.id);
    if (above) { landed++; assert.deepEqual(after.slice(0, above.length + 1), [...above, from], `${from} on ${to}`); }
    else assert.deepEqual(after, before, `${from} on ${to}: nothing announced, nothing done`);
  }
  assert.ok(landed > 100);
});

test("drag: what has no effect announces nothing", async () => {
  const { draw, groups, calls } = await show("groups:list");
  const before = groups();
  for (const [from, to, share] of [["space-vitrine", "aim-vitrine"], ["space-vitrine", "aim-group-projets"], ["space-vitrine", "aim-board", 0.1],
    ["group-projets", "aim-group-projets"], ["group-projets", "aim-group-jardin", 0.1], ["group-maison", "aim-carnet"], ["space-vitrine", null]]) {
    grab(draw, from); aim(draw, to, share);
    assert.equal(shown(draw).line, null, `${from} on ${to}`);
    assert.ok(shown(draw).dimmed > 0);
    drop(draw);
  }
  assert.deepEqual(groups(), before);
  assert.deepEqual(calls(), []);
});

test("drag: a group goes before or after another one", async () => {
  const { draw, groups } = await show("groups:list");
  grab(draw, "group-projets"); aim(draw, "aim-group-maison", 0.9);
  assert.deepEqual([shown(draw).line, shown(draw).label, shown(draw).out], ["space-atelier", "Projets", false]);
  drop(draw);
  assert.deepEqual(groups().map(x => x.id), ["jardin", "maison", "projets", "essais"]);
  drag(draw, "group-essais", "aim-group-jardin", 0.1);
  assert.deepEqual(groups().map(x => x.id), ["essais", "jardin", "maison", "projets"]);
  assert.ok(groups().every(x => !x.folded));
});

test("drag: label, way out for a grouped space only, folded group opened for the drag only", async () => {
  const { view, draw, groups } = await show("groups-folded:list");
  grab(draw, "space-carnet");
  assert.deepEqual([shown(draw).label, shown(draw).out], ["Carnet", false]);
  aim(draw, "aim-group-maison");
  assert.equal(view.list.drag.over.kind, "into");
  assert.equal(byId(draw(), "space-atelier"), undefined);
  view.list.drag.hover.since -= 5000;
  view.list.drag.tick(cx);
  assert.ok(byId(draw(), "space-atelier"));
  aim(draw, null);
  drop(draw);
  assert.equal(byId(draw(), "space-atelier"), undefined);
  assert.ok(groups().every(x => x.folded));
  const open = await show("groups:list");
  grab(open.draw, "space-atelier");
  assert.equal(shown(open.draw).out, true);
  drop(open.draw);
});

test("drag: cancelled, nothing is left of it", async () => {
  const { view, draw, groups, calls, fixture } = await show("groups:list");
  const before = groups();
  const cancels = {
    "let go outside the window": () => list(draw).on_window_mouse_move(at(0.2, { pressed_button: null }), cx),
    "let go out of the list": () => { list(draw).on_window_mouse_move(at(0.2, { local_position: { x: 900, y: 10 } }), cx); drop(draw); },
    "window left": () => { fixture.screen.active = false; view.list.drag.tick(cx); fixture.screen.active = true; },
    "space closed": () => { view.list.drag.pressed.id = "gone"; view.list.drag.tick(cx); },
  };
  for (const [how, cancel] of Object.entries(cancels)) {
    grab(draw, "space-vitrine"); aim(draw, "aim-group-maison");
    assert.ok(view.list.drag.over, how);
    cancel();
    assert.deepEqual(shown(draw), { line: null, label: "", out: false, dimmed: 0 }, how);
    drop(draw);
  }
  assert.deepEqual(groups(), before);
  assert.deepEqual(calls(), []);
});

test("drag: near an edge the list scrolls row by row", async () => {
  const { view, draw } = await show("groups:list");
  grab(draw, "space-carnet"); aim(draw, "aim-board");
  byId(draw(), "clockworks-tree").on.on_window_mouse_move({ local_position: { x: 9, y: 595 }, bounds: { width: 330, height: 600 } });
  const { drag } = view.list, row = drag.row;
  drag.tick(cx); drag.tick(cx);
  assert.equal(drag.scroll.at, row + 1);
  drop(draw);
});

test("colors: the new ones are stored as #rrggbb for Herdr's sidebars, and never given on their own", async () => {
  const { draw, fixture } = await show("groups-menu");
  click(draw, "Couleur");
  byId(draw(), "swatch-orange").on.on_click({}, cx);
  assert.equal(fixture.shared("clockworks.looks").vitrine.color, "orange");
  assert.match(fixture.shared("space.colors").vitrine, /^#[0-9a-f]{6}$/);
  assert.equal(new Set(G.PALETTE.map(([c]) => G.sharedColor(c))).size, 12);
  assert.deepEqual(G.AUTOMATIC, ["ansi6", "ansi3", "ansi4", "ansi5", "ansi2", "ansi1"]);
});

test("groups stored before the new colors and icons read the same; unknown ones fall back", () => {
  const old = G.pack([g("a", ["1"], { color: "ansi5", icon: "globe" }), g("b", [], { color: "ansi3", icon: "beer", folded: true })]);
  assert.deepEqual(G.pack(G.readGroups(old)), old);
  const [odd] = G.readGroups({ groups: [{ id: "a", name: "A", color: "mauve", icon: "licorne", spaces: [] }] });
  assert.deepEqual([odd.color, odd.icon], ["ansi6", "server"]);
  assert.deepEqual(G.readLooks({ s: { color: "mauve", icon: "licorne" } }).s ?? {}, {});
});

test("a space gone from Herdr doesn't break its group; broken data draws too", async () => {
  const { draw, groups } = await show("groups:list");
  assert.ok(groups()[0].spaces.includes("closed-long-ago"));
  assert.ok(!said(draw()).includes("closed-long-ago"));
  const broken = await show("groups-broken:list");
  assert.deepEqual(ids(broken.draw(), "group-"), ["group-ok"]);
  assert.equal(spacesIn((await show("groups:list", "illisible")).draw()).length, 10);
});

test("a new installation has no group, and one way in to make the first", async () => {
  const { view, draw, fixture } = await show("full:list");
  view.list.live = true;
  assert.deepEqual(ids(draw(), "group-"), []);
  assert.equal(fixture.shared("clockworks.groups"), undefined, "drawing stores none");
  byId(draw(), "new-group").on.on_click({}, cx);
  assert.deepEqual(fixture.calls.at(-1), ["overlay", { mod: "clockworks-side", kind: "dialog", modal: true, width: 520, props: { menu: "group-edit", group: undefined, space: undefined } }]);
  view.list.filter = "ask";
  assert.equal(byId(draw(), "new-group"), undefined);
});

test("groups stored by an earlier version stay as they are", async () => {
  const stored = { version: 1, groups: [
    { id: "projets", name: "Projets", color: "ansi5", icon: "globe", spaces: ["vitrine", "recettes", "board", "cartes", "carnet"], folded: false },
    { id: "jardin", name: "Jardin", color: "ansi3", icon: "beer", spaces: ["potager"], folded: false },
    { id: "g1abc", name: "Ailleurs", color: "ansi6", icon: "server", spaces: ["fermé"], folded: true }] };
  const { view, draw, fixture } = await show("full:list", structuredClone(stored));
  fixture.setShared("clockworks.looks", { vitrine: { icon: "code" }, potager: { icon: "leaf" } });
  view.list.live = true;
  assert.deepEqual(ids(draw(), "group-"), ["group-projets", "group-jardin", "group-g1abc"]);
  assert.match(byId(draw(), "space-vitrine").kids[0].src, /groups\/code\.svg$/);
  assert.deepEqual(fixture.shared("clockworks.groups"), stored);
  assert.deepEqual(G.pack(G.readGroups(stored)), stored);
});

test("rail: groups set apart, a folded one stands for its spaces", async () => {
  const { draw, groups } = await show("groups-rail:list");
  assert.equal(ids(draw(), "rail-").length, 10);
  assert.equal(ids(draw(), "railgroup-").length, 4);
  byId(draw(), "railgroup-projets").on.on_click({}, cx);
  assert.equal(groups()[0].folded, true);
  assert.equal(ids(draw(), "rail-").length, 6);
  assert.match(byId(draw(), "railgroup-projets").set.tooltip, /Projets · À valider/);
});

test("machines: a group can hold a space from another one", async () => {
  const el = (await show("groups-machines:list")).draw();
  assert.ok(spacesIn(el).includes("vps/web"));
  assert.match(said(byId(el, "space-vps/web")), /vps/);
  assert.match(said(byId(el, "group-empty")), /🧪 \| Vide/);
});

const click = (draw, label) => walk(draw()).find(e => e.set.id?.startsWith("menu-item-") && texts(e)[0] === label).on.on_click({}, cx);
test("space menu: into a group, a new one, out of it", async () => {
  const { draw, groups, fixture } = await show("groups-menu");
  click(draw, "Groupe");
  assert.match(said(draw()), /Groupe \| Projets \| Jardin \| Maison \| Essais \| Nouveau groupe… \| Retirer du groupe \| Couleur/);
  click(draw, "Maison");
  assert.ok(members(groups()).maison.includes("vitrine") && !members(groups()).projets.includes("vitrine"));
  click(draw, "Retirer du groupe");
  assert.ok(groups().every(x => !x.spaces.includes("vitrine")));
  click(draw, "Nouveau groupe…");
  assert.deepEqual(fixture.calls.at(-1)[1].props, { menu: "group-edit", group: undefined, space: "vitrine" });
});

test("space menu: its own color and icon, and back to the group's", async () => {
  const { draw, fixture } = await show("groups-menu");
  const look = () => fixture.shared("clockworks.looks").vitrine;
  click(draw, "Couleur");
  byId(draw(), "swatch-ansi5").on.on_click({}, cx);
  assert.deepEqual([look(), fixture.shared("space.colors").vitrine], [{ color: "ansi5" }, "ansi5"]);
  byId(draw(), "swatch-group").on.on_click({}, cx);
  assert.deepEqual(look(), {});
  click(draw, "Icône");
  assert.equal(ids(draw(), "icon-").length, G.ICONS.length + 1);
  byId(draw(), "icon-server").on.on_click({}, cx);
  assert.deepEqual(look(), { icon: "server" });
  byId(draw(), "icon-none").on.on_click({}, cx);
  assert.deepEqual(look(), {});
});

test("group menu: change, fold, dissolve without closing a space", async () => {
  const { draw, groups, calls, fixture } = await show("groups-menu-head");
  click(draw, "Modifier");
  assert.equal(fixture.calls.at(-1)[1].props.group, "projets");
  click(draw, "Replier");
  assert.equal(groups()[0].folded, true);
  click(draw, "Dissoudre");
  assert.deepEqual(groups().map(x => x.id), ["jardin", "maison", "essais"]);
  assert.ok(!calls().some(([c]) => c.startsWith("space.")));
  assert.equal(texts(draw()).length, 0, "a menu left open on it has nothing to offer");
});

test("edit window: nothing before Enregistrer, then everything at once", async () => {
  const { view, draw, groups } = await show("groups-edit");
  const before = groups();
  view.menu.input.type("  Sites ");
  byId(draw(), "edit-color-ansi1").on.on_click({}, cx);
  byId(draw(), "edit-icon-map").on.on_click({}, cx);
  byId(draw(), "edit-space-cartes").on.on_click({}, cx);
  byId(draw(), "edit-space-atelier").on.on_click({}, cx);
  assert.deepEqual(groups(), before);
  byId(draw(), "edit-save").on.on_click({}, cx);
  const [first, , local] = groups();
  assert.deepEqual([first.name, first.color, first.icon, first.spaces], ["Sites", "ansi1", "map", ["vitrine", "recettes", "board", "closed-long-ago", "atelier"]]);
  assert.deepEqual(local.spaces, ["scripts", "stockage"]);
  byId(draw(), "edit-dissolve").on.on_click({}, cx);
  assert.equal(groups().length, 3);
});

test("edit window: a new group needs a name; one dissolved meanwhile isn't made again", async () => {
  const { view, draw, groups } = await show("groups-new");
  byId(draw(), "edit-save").on.on_click({}, cx);
  assert.equal(groups().length, 4);
  view.menu.input.type("Bureau");
  byId(draw(), "edit-save").on.on_click({}, cx);
  assert.deepEqual([groups()[4].name, groups()[4].spaces], ["Bureau", ["carnet"]]);
  const gone = await show("groups-gone");
  gone.view.menu.input.type("x");
  byId(gone.draw(), "edit-save").on.on_click({}, cx);
  assert.equal(gone.groups().length, 4);
});

test("the icons, each with its picture", () => {
  const dir = new URL("../mods/clockworks-side/icons/groups/", import.meta.url);
  assert.deepEqual(readdirSync(dir).sort(), G.ICONS.map(([n]) => `${n}.svg`).sort());
  for (const f of readdirSync(dir)) assert.match(readFileSync(new URL(f, dir), "utf8"), /^<svg xmlns/);
});
