import test from "node:test";
import assert from "node:assert/strict";
import * as L from "../mods/clockworks-side/logic.js";

const NOW = Date.UTC(2026, 11, 28, 12), MIN = 60000;
const line = o => JSON.stringify(o);
const assistant = (min, stop_reason, ...content) => line({ type: "assistant", timestamp: new Date(NOW - min * MIN).toISOString(), message: { stop_reason, content } });
const user = (min, content, extra = {}) => line({ type: "user", timestamp: new Date(NOW - min * MIN).toISOString(), message: { content }, ...extra });
const use = (id, name, input = {}) => ({ type: "tool_use", id, name, input });
const result = id => [{ type: "tool_result", tool_use_id: id }];
const read = (...lines) => L.readTranscript(lines.join("\n"));

test("records: background shell commands are not subagents", () => {
  const { subagents, tasks } = L.splitRecords({
    a235358f378656de0: { app: "claude-code", state: "working", title: "Sous-agent" },
    b28wgx7x0: { app: "claude-code", state: "working", title: "Serveur" },
  });
  assert.deepEqual(subagents.map(s => s.title), ["Sous-agent"]);
  assert.deepEqual(tasks.map(s => s.title), ["Serveur"]);
  for (const odd of [undefined, null, [], "x", { a235358f378656de0: null }]) assert.doesNotThrow(() => L.splitRecords(odd));
});

test("transcript: a parent that works is told from one that only waits", () => {
  assert.equal(read(assistant(1, "tool_use", use("1", "Bash"))).phase, "busy");
  assert.equal(read(assistant(1, "tool_use", use("1", "Agent"))).phase, "delegated");
  assert.equal(read(assistant(1, "tool_use", use("1", "Agent"), use("2", "Read"))).phase, "busy");
  assert.equal(read(assistant(1, "tool_use", use("1", "Agent"), use("2", "Read")), user(1, result("2"))).phase, "delegated", "only the subagent is left");
  assert.equal(read(assistant(2, "tool_use", use("1", "Agent")), user(2, result("1")), assistant(1, "end_turn", { type: "text", text: "x" })).phase, "ended");
  assert.equal(read(assistant(2, "end_turn"), user(1, "suite")).phase, "busy");
  assert.equal(read(assistant(2, "end_turn"), user(1, "<local-command-stdout>x")).phase, "ended");
  assert.equal(read(assistant(2, "tool_use", use("1", "Bash")), user(1, [{ type: "text", text: "[Request interrupted by user]" }])).phase, "ended");
});

test("transcript: bookkeeping lines, cut lines and other shapes are skipped", () => {
  const log = read('ncated"}', assistant(7, "tool_use", use("1", "Read", { file_path: "/a/b.js" })), line({ type: "file-history-snapshot", timestamp: new Date(NOW).toISOString() }), "{oops");
  assert.equal(log.at, NOW - 7 * MIN);
  assert.equal(log.activity, "Lit b.js");
  assert.deepEqual(read(""), { at: null, phase: null, activity: "" });
});

test("activity never shows a raw command", () => {
  assert.equal(L.describeTool("Bash", { command: "curl -H token=secret" }), "Lance une commande");
  assert.equal(L.describeTool("Bash", { command: "x", description: "Lance les tests" }), "Lance les tests");
  assert.equal(L.describeTool("WebFetch", { url: "https://a.dev/x?k=secret" }), "Consulte a.dev");
  assert.equal(L.describeTool("mcp__easel__chart"), "easel : chart");
});

test("states", () => {
  const s = o => L.agentState({ status: "working", log: null, helpers: 0, since: NOW - 60 * MIN, now: NOW, ...o });
  const log = (min, phase = "busy") => ({ at: NOW - min * MIN, phase, activity: "" });
  assert.equal(s({ status: "blocked" }), "ask");
  assert.equal(s({ status: "error" }), "ask");
  assert.equal(s({ status: "done" }), "done");
  assert.equal(s({ status: "idle" }), "idle");
  assert.equal(s({ status: null }), "idle");
  assert.equal(s({}), "run", "unreadable: nothing is deduced, however old");
  assert.equal(s({ log: log(4) }), "run");
  assert.equal(s({ log: log(5) }), "mute");
  assert.equal(s({ log: log(9), since: NOW - 2 * MIN }), "run", "the turn itself is younger than the silence");
  assert.equal(s({ log: log(9, "ended"), helpers: 1 }), "wait");
  assert.equal(s({ log: log(9, "delegated"), helpers: 1 }), "wait");
  assert.equal(s({ log: log(1), helpers: 1 }), "run", "it works alongside its subagent");
  assert.equal(s({ log: log(9), helpers: 1 }), "mute");
  assert.equal(s({ log: log(60, "ended") }), "run", "held by a background command only");
  assert.equal(s({ status: "done", helpers: 1, own: 0 }), "done", "an `hc run` helper doesn't hide a finished agent");
});

const term = (address, records) => ({ address, state: "live", records });
const rec = title => ({ app: "claude-code", state: "working", title });
const A = "a1111111111111111", B = "a2222222222222222";

test("subagents: a finished one is remembered for ten minutes", () => {
  const key = L.subKey("t1", A);
  let m = L.trackSubagents({}, [term("t1", { [A]: rec("Lire") })], {}, NOW);
  assert.equal(m[key].startedAt, NOW);
  m = L.trackSubagents(m, [term("t1")], {}, NOW + MIN);
  assert.equal(m[key].doneAt, null, "gone, but not sure yet");
  m = L.trackSubagents(m, [term("t1")], {}, NOW + MIN + 20000);
  assert.equal(m[key].doneAt, NOW + MIN);
  assert.ok(L.trackSubagents(m, [term("t1")], {}, NOW + 10 * MIN)[key]);
  assert.equal(L.trackSubagents(m, [term("t1")], {}, NOW + 12 * MIN)[key], undefined);
  assert.deepEqual(L.trackSubagents(m, [], {}, NOW + 2 * MIN), {}, "its terminal is gone");
});

test("subagents: Claude Code's own file settles it, and its times win", () => {
  const key = L.subKey("t1", A), metas = { [key]: { finished: true, finishedAt: NOW - MIN, startedAt: NOW - 5 * MIN } };
  let m = L.trackSubagents({}, [term("t1", { [A]: rec("Lire") })], metas, NOW);
  assert.equal(m[key].startedAt, NOW - 5 * MIN);
  m = L.trackSubagents(m, [term("t1")], metas, NOW);
  assert.equal(m[key].doneAt, NOW - MIN);
});

test("subagents: one that waits on its own subagent is not finished", () => {
  const metas = { [L.subKey("t1", B)]: { parent: A } };
  let m = L.trackSubagents({}, [term("t1", { [A]: rec("Parent") })], metas, NOW);
  m = L.trackSubagents(m, [term("t1", { [B]: rec("Enfant") })], metas, NOW + 5 * MIN);
  assert.equal(m[L.subKey("t1", A)].doneAt, null);
  m = L.trackSubagents(m, [term("t1", { [B]: rec("Enfant") })], metas, NOW + 6 * MIN);
  const tree = build({ agents: [agent("t1", "s1", "working")], subs: m, logs: { [L.subKey("t1", A)]: { at: NOW, phase: "delegated", activity: "" } } });
  const [parent] = tree[0].agents[0].children;
  assert.equal(parent.state, "wait");
  assert.equal(parent.children[0].title, "Enfant");
});

const space = (id, extra = {}) => ({ id, name: id, tabs: [{ id: `tab-${id}`, name: "1", named: false }], active: false, machine: null, ...extra });
const agent = (address, sp, status, extra = {}) => ({ address, pane: `p-${address}`, space: sp, tab: `tab-${sp}`, title: `Agent ${address}`, status, since: NOW - 60 * MIN, program: { name: "Claude Code", key: "claude", agent: true }, ...extra });
const build = ({ spaces = [space("s1"), space("s2")], agents = [], terminals, subs = {}, logs = {} }) => L.buildTree({
  spaces, agents, terminals: terminals ?? agents.map(a => ({ address: a.address, state: "live", status: a.status })), panes: agents.map(a => ({ ...a, terminal: a.address })), subs, logs, now: NOW,
});

test("tree: an `hc run` helper nests under its parent, once", () => {
  const agents = [agent("t1", "s1", "working"), agent("t2", "s1", "working"), agent("t3", "s2", "idle")];
  const terminals = [{ address: "t1", state: "live" }, { address: "t2", state: "live", parent: "t1" }, { address: "t3", state: "live", parent: "t1" }, { address: "t4", state: "live", parent: "t1", status: "working", name: "aide" }];
  const tree = build({ agents, terminals });
  assert.deepEqual(tree[0].agents.map(n => n.address), ["t1"]);
  assert.deepEqual(tree[0].agents[0].children.map(n => n.address), ["t2", "t4"]);
  assert.deepEqual(tree[1].agents.map(n => n.address), ["t3"], "its pane is in another space: it stays there");
});

test("tree: a loop of parents doesn't hang", () => {
  const agents = [agent("t1", "s1", "idle"), agent("t2", "s2", "idle")];
  assert.doesNotThrow(() => build({ agents, terminals: [{ address: "t1", state: "live", parent: "t2" }, { address: "t2", state: "live", parent: "t1" }] }));
});

test("active and at rest: the order of spaces never changes", () => {
  const spaces = ["s1", "s2", "s3", "s4"].map(id => space(id));
  const tree = build({ spaces, agents: [agent("t1", "s3", "working"), agent("t2", "s1", "idle"), agent("t3", "s4", "idle", { since: NOW - 3 * MIN })] });
  assert.deepEqual(tree.map(r => r.space.id), ["s1", "s2", "s3", "s4"]);
  assert.deepEqual([...L.activeSpaces(tree, new Set(), NOW)], ["s3", "s4"]);
});

test("active and at rest: reading a finished agent doesn't move the space you are in", () => {
  const tree = active => build({ spaces: [space("s1", { active })], agents: [agent("t1", "s1", "idle")] });
  assert.equal(L.activeSpaces(tree(true), new Set(["s1"]), NOW).size, 1);
  assert.equal(L.activeSpaces(tree(true), new Set(), NOW).size, 0, "choosing a space at rest doesn't move it either");
  assert.equal(L.activeSpaces(tree(false), new Set(["s1"]), NOW).size, 0);
});

test("counters, filter and Pour toi", () => {
  const subs = { x: { address: "t1", id: A, title: "Fini", state: "done", startedAt: NOW, doneAt: NOW }, y: { address: "t1", id: B, title: "En route", state: "working", startedAt: NOW, doneAt: null } };
  const tree = build({
    agents: [agent("t1", "s1", "working"), agent("t2", "s2", "blocked", { since: NOW - MIN }), agent("t3", "s2", "blocked", { since: NOW - 9 * MIN }), agent("t4", "s2", "done")],
    subs, logs: { t1: { at: NOW, phase: "ended", activity: "" } },
  });
  assert.deepEqual(L.countStates(tree), { ask: 2, run: 1, mute: 0, done: 2 }, "a parent that only waits isn't counted");
  assert.equal(tree[0].agents[0].state, "wait");
  assert.deepEqual(L.filterTree(tree, "run").map(r => r.agents.map(n => [n.title, n.children.map(c => c.title)])), [[["Agent t1", ["En route"]]]]);
  assert.equal(tree[0].state, "run", "a finished subagent doesn't hide the work left");
  const done = L.filterTree(tree, "done");
  assert.deepEqual(done.map(r => r.agents.map(n => [n.title, n.children.map(c => c.title)])), [[["Agent t1", ["Fini"]]], [["Agent t4", []]]]);
  const { asks, dones } = L.forYou(tree);
  assert.deepEqual(asks.map(n => n.address), ["t3", "t2"]);
  assert.deepEqual(dones.map(n => n.address), ["t4"], "a finished subagent reports to its parent, not to you");
});

test("counter: whoever waits always has someone under it that is counted", () => {
  const agents = [agent("t1", "s1", "working")], sub = state => ({ x: { address: "t1", id: A, title: "Sous-agent", state, startedAt: NOW, doneAt: null } });
  const of = (subs, logs) => { const tree = build({ agents, subs, logs }); return [tree[0].agents[0].state, L.countStates(tree)]; };
  const waits = { t1: { at: NOW, phase: "delegated", activity: "" } };
  assert.deepEqual(of(sub("working"), waits), ["wait", { ask: 0, run: 1, mute: 0, done: 0 }]);
  assert.deepEqual(of({}, waits), ["run", { ask: 0, run: 1, mute: 0, done: 0 }], "its subagent isn't listed: it stands for it");
  assert.deepEqual(of({}, { t1: { at: NOW, phase: "ended", activity: "" } }), ["run", { ask: 0, run: 1, mute: 0, done: 0 }]);
  assert.deepEqual(of(sub("blocked"), waits), ["wait", { ask: 1, run: 0, mute: 0, done: 0 }]);
});

test("quota: known, missing, past its end, old", () => {
  const file = (o = {}) => JSON.stringify({ version: 1, updated_at: NOW / 1000 - 60, five_hour: { used_percentage: 41.6, resets_at: NOW / 1000 + 9840 }, seven_day: { used_percentage: 8, resets_at: NOW / 1000 + 86400 }, ...o });
  const q = L.readQuota(file(), NOW);
  assert.equal(q.fiveHour.percent, 42);
  assert.equal(L.timeLeft(q.fiveHour.left), "2 h 44");
  assert.equal(q.old, false);
  for (const bad of [null, undefined, "", "{", "null", "[]", "3"]) assert.equal(L.readQuota(bad, NOW).known, false);
  const over = L.readQuota(file(), NOW + 10 * 3600000);
  assert.deepEqual([over.fiveHour.percent, over.fiveHour.expired, over.sevenDay.percent, over.old], [null, true, 8, true]);
  assert.equal(L.readQuota(file({ five_hour: { used_percentage: 140 } }), NOW).fiveHour.percent, 100);
  assert.equal(L.readQuota(file({ five_hour: null }), NOW).fiveHour.percent, null);
});

test("durations", () => {
  assert.deepEqual([0, 4 * MIN, 125 * MIN, 5 * 24 * 60 * MIN, -5, NaN].map(L.duration), ["<1 min", "4 min", "2 h", "5 j", "<1 min", "<1 min"]);
});
