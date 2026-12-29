// "Update available": what is believed, when it asks, what a click does. Never the real network.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { DAY, VERSION_URL, announced, isDue, isNewer, parseVersion, readState, shellQuote, switchedOff } from "../mods/clockworks-side/version.js";
import { byId, cx, ids, load, texts, walk } from "./stub.js";

globalThis.localStorage = { getItem: () => null, setItem() {} };
let asked = [], answer = null;
globalThis.fetch = async (url, options) => { asked.push([url, options]); return answer(url); };
const says = (body, extra = {}) => { asked = []; answer = async url => ({ ok: true, status: 206, url, text: async () => body, ...extra }); };
const settle = () => new Promise(done => setImmediate(done));
const HOUR = DAY / 24, NOW = 1800000000000, KEY = "clockworks.update";
const show = async scenario => { const { view, fixture } = await load(scenario); await settle(); fixture.calls.length = 0; return { view, fixture, draw: () => view.render(), calls: () => fixture.calls.filter(([c]) => c !== "order") }; };
const fresh = async (scenario = "update:list") => { const w = await show(scenario); w.fixture.setShared(KEY, undefined); w.fixture.screen.visible = true; w.updates = w.view.list.updates; w.state = () => w.fixture.shared(KEY); return w; };
const said = el => texts(el).join(" | ");

test("one version, the same everywhere", () => {
  const read = path => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
  const version = parseVersion(read("mods/clockworks-side/VERSION"));
  assert.ok(version);
  assert.equal(JSON.parse(read("package.json")).version, version);
  assert.ok(VERSION_URL.endsWith("/main/mods/clockworks-side/VERSION"));
});

test("a version is three numbers and nothing else", () => {
  for (const ok of ["1.2.3", "0.0.1\n", "10.20.3000\r\n"]) assert.equal(parseVersion(ok), ok.trim());
  for (const bad of ["", "1.2", "v1.2.3", "1.2.3-rc", "01.2.3", "1.2.3\n\n", " 1.2.3", "1.2.3\n9.9.9", "1.2.3; rm -rf ~", "$(id)", "<html>404", "99999.0.0", "1.2.3".padEnd(5000), "9".repeat(1e6), "\u0661.2.3", null, undefined, 1.2, ["1.2.3"], {}]) assert.equal(parseVersion(bad), null, String(bad).slice(0, 30));
  for (const [a, b, newer] of [["1.0.1", "1.0.0", true], ["1.10.0", "1.9.9", true], ["2.0.0", "1.99.99", true], ["1.0.0", "1.0.0", false], ["1.0.0", "1.0.1", false], ["0.9.9", "1.0.0", false], ["x", "1.0.0", false], ["1.0.1", null, false]]) assert.equal(isNewer(a, b), newer, `${a} ${b}`);
});

test("announced: newer than what is installed, and than what was skipped", () => {
  assert.equal(announced({ version: "1.1.0" }, "1.0.0"), "1.1.0");
  for (const [s, installed] of [[{ version: "1.0.0" }, "1.0.0"], [{ version: "0.9.0" }, "1.0.0"], [{ version: null }, "1.0.0"], [{ version: "1.1.0" }, null], [{ version: "1.1.0", skipped: "1.1.0" }, "1.0.0"]]) assert.equal(announced(s, installed), null);
  assert.equal(announced({ version: "1.2.0", skipped: "1.1.0" }, "1.0.0"), "1.2.0", "a later one shows again");
});

test("unreadable memory is a blank one; when a check is due", () => {
  for (const bad of [undefined, null, 3, "x", [], { version: "<b>", at: "x", fails: -1, skipped: {} }]) assert.deepEqual(readState(bad), { version: null, at: 0, fails: 0, skipped: null });
  const due = (ago, fails = 0) => isDue({ at: NOW - ago, fails }, NOW);
  assert.ok(isDue({ at: 0, fails: 0 }, NOW));
  assert.deepEqual([due(DAY - 1), due(DAY), due(HOUR - 1, 1), due(HOUR, 1), due(2 * HOUR - 1, 2), due(2 * HOUR, 2), due(DAY - 1, 500), due(DAY, 500), due(-HOUR)], [false, true, false, true, false, true, false, true, true]);
});

test("one plain request a day, remembered and shared", async () => {
  const { updates, state, draw } = await fresh();
  says("1.1.0\n");
  await Promise.all([updates.check(cx, NOW), updates.check(cx, NOW)]);
  assert.deepEqual(asked, [[VERSION_URL, { headers: { Range: "bytes=0-31" } }]], "two copies, one request, nothing about the person");
  assert.equal(new URL(VERSION_URL).search, "");
  assert.deepEqual(state(), { version: "1.1.0", at: NOW, fails: 0, skipped: null });
  assert.equal(said(byId(draw(), "update-notice")), "Update available | 1.1.0");
  await updates.check(cx, NOW + DAY - 1);
  assert.equal(asked.length, 1);
  await updates.check(cx, NOW + DAY);
  assert.equal(asked.length, 2);
});

test("offline, hostile or huge answers: silence, and later tries", async () => {
  for (const [body, extra] of [["<script>9.9.9</script>"], ["9.9.9 && rm -rf ~"], ["9".repeat(5e6)], ["9.9.9", { ok: false, status: 404 }], ["9.9.9", { url: "https://evil.example/VERSION" }], [null], ["", { text: async () => { throw new Error("cut"); } }]]) {
    const { updates, state, draw } = await fresh();
    says(body, extra);
    await updates.check(cx, NOW);
    assert.deepEqual(state(), { version: null, at: NOW, fails: 1, skipped: null });
    assert.equal(byId(draw(), "update-notice"), undefined);
  }
  const { updates, state } = await fresh();
  says(""); answer = async () => { throw new Error("offline"); };
  for (const at of [0, HOUR - 1, HOUR, 2 * HOUR, 3 * HOUR]) await updates.check(cx, NOW + at);
  assert.equal(asked.length, 3);
  assert.equal(state().fails, 3);
  answer = () => new Promise(() => {}); // never answers
  await updates.check({ timer: { after: (ms, f) => { assert.equal(ms, 10000); f(); } } }, NOW + 10 * HOUR);
  assert.equal(state().fails, 4);
  says("1.1.0"); await updates.check(cx, NOW + 40 * HOUR);
  assert.deepEqual([state().version, state().fails], ["1.1.0", 0]);
});

test("off, hidden, no known version, or under `herdr-app check`: no request", async () => {
  says("1.1.0");
  const off = await fresh("update-off:list");
  await off.updates.check(cx, NOW);
  assert.equal(off.state(), undefined, "nothing written either");
  off.fixture.setShared(KEY, { version: "1.1.0", at: NOW });
  assert.equal(byId(off.draw(), "update-notice"), undefined, "a version seen before turning it off");
  const w = await fresh();
  w.fixture.screen.visible = false; await w.updates.check(cx, NOW); w.fixture.screen.visible = true;
  w.updates.installed = null; await w.updates.check(cx, NOW);
  assert.deepEqual(asked, []);
  const { Updates } = await import("../mods/clockworks-side/updates.js?update:list");
  const timers = [], timed = { ...cx, timer: { after: ms => timers.push(ms), every: ms => timers.push(ms) } };
  new Updates(timed, false);
  assert.deepEqual(timers, []);
  new Updates(timed, true);
  assert.deepEqual(timers, [5000, 60000]);
});

const later = () => { const due = []; return { due, cx: { ...cx, timer: { every() {}, after: (ms, f) => due.push([ms, f]) } } }; };

test("a window that comes back looks at once, if a check is due", async () => {
  const { updates, fixture } = await fresh(), t = later();
  says("1.1.0");
  Object.assign(updates, { live: true, look: cx => updates.check(cx, NOW) });
  updates.follow(t.cx);
  assert.equal(t.due.length, 0, "shown since the start");
  fixture.screen.visible = false; updates.follow(t.cx); updates.follow(t.cx);
  assert.equal(t.due.length, 0);
  fixture.screen.visible = true; updates.follow(t.cx); updates.follow(t.cx);
  assert.deepEqual(t.due.map(([ms]) => ms), [0], "once per return");
  await t.due[0][1](cx);
  assert.equal(asked.length, 1);
  await updates.look(cx);
  assert.equal(asked.length, 1, "still once a day");
});

test("settings.json: the switch goes off, nothing else moves", () => {
  assert.equal(switchedOff('{\n\t"a": true, "layouts": {"cw-herdr": {"check_updates" : true, "b":true}}}\n'), '{\n\t"a": true, "layouts": {"cw-herdr": {"check_updates" : false, "b":true}}}\n');
  for (const none of [null, undefined, "", "{}", '{"check_updates": false}', '{"check_updates": "true"}', '{"no_check_updates": true}']) assert.equal(switchedOff(none), null, String(none));
});

test("Check for updates now: one window per click, and the switch comes back", async () => {
  const { updates, fixture, calls } = await fresh(), t = later(), opened = () => calls().filter(([c]) => c === "overlay").map(([, a]) => a.props);
  updates.live = true;
  const turn = async on => { fixture.wish.on = on; updates.follow(t.cx); updates.follow(t.cx); for (const [, f] of t.due.splice(0)) f(cx); await settle(); };
  await turn(false);
  assert.deepEqual(opened(), []);
  await turn(true);
  assert.deepEqual(opened(), [{ menu: "update", ask: true }]);
  assert.match(fixture.file.settings, /"check_updates": false/);
  await turn(false);
  fixture.file.locked = true; fixture.file.settings = fixture.file.settings.replace("false", "true");
  await turn(true);
  assert.equal(opened().length, 2, "read-only settings: the click still works");
  updates.seenOff = false; updates.serving = false;
  await turn(true);
  assert.equal(opened().length, 2, "left on by an earlier run: nothing by itself");
  Object.assign(fixture.file, { locked: false }); fixture.wish.on = false;
});

test("the window asks when told to, notice on or off, and says what it got", async () => {
  const { view, fixture, draw } = await show("update-window-asking"), press = () => byId(draw(), "update-check").on.on_click({}, cx);
  assert.match(said(draw()), /Looking for a new version/);
  assert.equal(byId(draw(), "update-check"), undefined, "one at a time");
  fixture.check.on = false; view.menu.asking = false;
  fixture.setShared(KEY, { version: "1.0.0", at: NOW, fails: 0, skipped: "1.1.0" });
  assert.match(said(draw()), /up to date/);
  says("nothing"); press(); await settle();
  assert.match(said(draw()), /didn’t answer/);
  says("1.1.0"); press(); await settle();
  assert.equal(asked.length, 1);
  assert.match(said(draw()), /Available \| 1\.1\.0/, "even a skipped one");
  assert.equal(byId(draw(), "update-check"), undefined);
  fixture.check.on = true;
});

test("only version.js names an address, only updates.js asks", () => {
  const mod = new URL("../mods/clockworks-side/", import.meta.url);
  for (const f of readdirSync(mod).filter(f => /\.(js|sh)$/.test(f))) {
    const code = readFileSync(new URL(f, mod), "utf8");
    if (f !== "updates.js") assert.doesNotMatch(code, /\bfetch\(/, f);
    assert.doesNotMatch(code, /\b(curl|wget|websocket)\b/i, f);
  }
});

test("the notice: bar, narrow bar, rail; gone once skipped", async () => {
  for (const s of ["update:list", "update-narrow:list", "update-rail:list"]) {
    const { fixture, draw, calls } = await show(s);
    fixture.setShared(KEY, { version: "1.1.0", at: NOW });
    const row = byId(draw(), "update-notice");
    assert.match(row.set.tooltip, /cw-herdr 1\.1\.0/);
    row.on.on_click({}, cx);
    assert.deepEqual(calls().map(([c, a]) => [c, a.props]), [["overlay", { menu: "update" }]]);
  }
  assert.equal(byId((await show("update-skipped:list")).draw(), "update-notice"), undefined);
  const { fixture, draw } = await show("update-window-manual");
  byId(draw(), "update-skip").on.on_click({}, cx);
  assert.equal(fixture.shared(KEY).skipped, "1.1.0");
});

test("window with a clone: a new tab here, each argument apart", async () => {
  const { draw, calls, fixture } = await show("update-window-clone"), app = "/home/x/.config/herdr-app";
  assert.match(said(draw()), /Installed \| 1\.0\.0 \| Available \| 1\.1\.0/);
  assert.deepEqual(fixture.executed, [["sh", `${app}/mods/clockworks-side/update.sh`, "--check", "/home/x/herdr-layout"]]);
  assert.deepEqual(calls(), [], "nothing runs before the click");
  byId(draw(), "update-now").on.on_click({}, cx);
  assert.deepEqual(calls(), [["tab.new", { space: "notebook", name: "Update cw-herdr", folder: "/home/x", argv: ["sh", `${app}/mods/clockworks-side/update.sh`, "/home/x/herdr-layout", app] }]]);
});

test("window without a usable clone: what to run, and what to ask an agent", async () => {
  const copied = [], copy = { ...cx, write_to_clipboard: text => copied.push(text) };
  const manual = await show("update-window-manual"), el = manual.draw();
  assert.equal(byId(el, "update-now"), undefined);
  byId(el, "update-copy-commands").on.on_click({}, copy);
  byId(el, "update-copy-agent").on.on_click({}, copy);
  assert.equal(copied[0], "git clone https://github.com/clockworksfr/herdr-layout.git\ncd herdr-layout && ./install.sh");
  assert.match(copied[1], /^Update the cw-herdr layout from https:\/\/github\.com\/clockworksfr\/herdr-layout,/);
  assert.equal(said(byId(manual.draw(), "update-copy-agent")), "Copied");
  const changed = (await show("update-window-changes")).draw();
  assert.match(said(changed), /~\/my work\/it's here has local changes/);
  assert.match(said(changed), /cd '\/home\/x\/my work\/it'\\''s here'/);
  assert.equal(byId(changed, "update-now"), undefined);
  const none = (await show("update-window-none")).draw();
  assert.match(said(none), /up to date/);
  assert.deepEqual(ids(none, "update-").filter(id => id !== "update-window"), ["update-check", "update-close"]);
  assert.equal(shellQuote("a'b $(x)"), "'a'\\''b $(x)'");
  assert.ok(walk(none).length);
});
