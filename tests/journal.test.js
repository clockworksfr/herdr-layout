// Every journal here is invented.
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { appendFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { dwell, readJournal, readRule } from "../mods/clockworks-side/journal.js";
import * as L from "../mods/clockworks-side/logic.js";

let n = 0;
const line = (type, content, extra = {}) => JSON.stringify({ type, uuid: `u${++n}`, timestamp: "2026-12-28T10:00:00Z", message: { content, stop_reason: extra.stop }, ...extra });
const wrap = (head, tail, meta = {}, cut = 0) => `@@ journal 1:2 ${cut}\n@@ meta\n${JSON.stringify(meta)}\n@@ head\n${head.join("\n")}\n@@ tail\n${tail.join("\n")}\n`;
const text = t => [{ type: "text", text: t }];

test("instructions, a tool and its output, the result handed back", () => {
  const ask = line("user", "Count the files");
  const j = readJournal(wrap([line("user", "note", { isMeta: true }), ask], [
    ask, line("assistant", [{ type: "thinking", thinking: "secret" }, ...text("Counting.")], { stop: "tool_use" }),
    line("assistant", [{ type: "tool_use", id: "1", name: "Bash", input: { command: "ls\n| wc" } }]),
    line("user", [{ type: "tool_result", tool_use_id: "1", content: text(Array(50).fill("line").join("\n")) }]),
    line("assistant", [{ type: "tool_use", id: "2", name: "SubagentHandback", input: { message: "There are 12." } }]),
    line("user", [{ type: "tool_result", tool_use_id: "2", content: "ok" }]),
  ], { finished: true }));
  assert.equal(j.prompt, "Count the files");
  assert.equal(j.finished, true);
  assert.deepEqual(j.entries.map(e => e.kind), ["text", "tool", "result"]);
  assert.equal(j.entries[1].target, "ls | wc");
  assert.equal(j.entries[1].output.split("\n").length, 5);
  assert.equal(j.entries[2].text, "There are 12.");
  assert.ok(!JSON.stringify(j).includes("secret"));
});

test("without a hand-back, the last message that ends the turn is the result", () => {
  const kinds = tail => readJournal(wrap([], tail)).entries.map(e => e.kind);
  assert.deepEqual(kinds([line("assistant", text("a"), { stop: "tool_use" }), line("assistant", text("b"), { stop: "end_turn" })]), ["text", "result"]);
  assert.deepEqual(kinds([line("assistant", text("b"), { stop: "end_turn" }), line("user", "more")]), ["text", "user"]);
});

test("cut lines, invalid JSON, odd shapes and escapes do not break it", () => {
  const j = readJournal(wrap(["{oops"], ['ncated"}', '{"type":"user"', "null", line("assistant", [null, 3, { type: "tool_use", id: "1" }]), line("user", 12),
    line("assistant", text("\u001b[31mred\u001b[0m\u0000")), line("user", "<system-reminder>hidden</system-reminder>")]));
  assert.deepEqual(j.entries.map(e => e.text ?? e.name), ["Tool", "red"]);
  assert.equal(readJournal(""), null);
  assert.deepEqual(readJournal("@@ missing"), { missing: true });
  assert.deepEqual(readJournal("@@ same 1:2"), { same: true });
});

test("a long journal is cut, a fork's instructions are not guessed", () => {
  const many = Array.from({ length: 400 }, (_, i) => line("assistant", text(`${i} ${"x".repeat(9000)}`)));
  const j = readJournal(wrap([line("user", "parent")], many, { isFork: true }));
  assert.equal(j.cut, true);
  assert.equal(j.prompt, "");
  assert.equal(j.entries.length, 150);
  assert.ok(j.entries[0].text.length <= 6001);
});

test("journal.sh: bounded, unchanged files skipped, ids checked", () => {
  const home = mkdtempSync(join(tmpdir(), "clockworks-")), dir = join(home, ".claude-two/projects/-p/s1/subagents"), id = "a0123456789abcdef";
  const sh = (...args) => execFileSync("sh", [new URL("../mods/clockworks-side/journal.sh", import.meta.url).pathname, ...args], { env: { ...process.env, HOME: home }, encoding: "utf8", stdio: "pipe", maxBuffer: 8e6 });
  try {
    mkdirSync(dir, { recursive: true });
    const log = join(dir, `agent-${id}.jsonl`);
    writeFileSync(log, `${JSON.stringify({ type: "attachment", x: "y".repeat(300000) })}\n${line("user", "Instructions")}\n`);
    for (let i = 0; i < 15; i++) appendFileSync(log, `${line("assistant", text(`${i}${"z".repeat(60000)}`))}\n`);
    appendFileSync(log, `${line("assistant", text("w".repeat(400000)))}\n${line("assistant", text("end"), { stop: "end_turn" })}\n{"type":"assistant","mess`);
    const out = sh(id, "-"), j = readJournal(out);
    assert.ok(out.length < 1.1e6);
    assert.equal(j.prompt, "Instructions");
    assert.equal(j.cut, true);
    assert.equal(j.entries.at(-1).text, "end");
    assert.deepEqual(readJournal(sh(id, j.stamp)), { same: true });
    appendFileSync(log, "\n");
    assert.ok(readJournal(sh(id, j.stamp)).stamp);
    assert.deepEqual(readJournal(sh("a9999999999999999", "-")), { missing: true });
    for (const bad of ["../../../x", "a12345678;id", "a1234567/../x", "a********", "b01234567", ""]) assert.throws(() => sh(bad, "-"), undefined, bad);
  } finally { rmSync(home, { recursive: true, force: true }); }
});

test("read: after the delay without a break", () => {
  const look = (times, what = () => "a 1") => times.reduce((d, t) => dwell(d, what(t), t), null);
  const every = (from, to) => Array.from({ length: (to - from) / 250 + 1 }, (_, i) => from + i * 250);
  assert.equal(look(every(0, 4750)).read, false);
  assert.equal(look(every(0, 5000)).read, true);
  assert.equal(look(every(0, 8000), t => t === 4000 ? null : "a 1").read, false, "interrupted");
  assert.equal(look(every(0, 6000), t => t < 3000 ? "a 1" : "b 1").read, false, "another subagent");
  assert.equal(look([0, 250, 60000]).read, false, "asleep");
  assert.equal(dwell(dwell(null, "a", 0, 3000), "a", 2900, 3000).read, false);
});

test("the reading option", () => {
  assert.deepEqual(["3", "10", undefined, "x"].map(o => readRule(o).needed), [3000, 10000, 5000, 5000]);
  assert.deepEqual(readRule("click"), { needed: 0, onClick: true, onFinish: false });
  assert.deepEqual(readRule("finish"), { needed: 0, onClick: false, onFinish: true });
  assert.equal(dwell(null, "a", 0, 0).read, true, "at the first look");
});

test("read, then sent on again: news again once it finishes", () => {
  const t0 = 1e12, id = "a0123456789abcdef", key = `t1:${id}`;
  const term = records => [{ address: "t1", state: "live", status: "working", records }];
  const on = { [id]: { app: "claude-code", state: "working", title: "X" } };
  const world = (subs, read, now) => L.countStates(L.buildTree({
    spaces: [{ id: "s", tabs: [] }], agents: [{ address: "t1", pane: "p", space: "s", tab: "t", status: "working", title: "A" }],
    terminals: term({}), panes: [], subs, logs: {}, read, now,
  })).done;
  let subs = L.trackSubagents({}, term(on), {}, t0);
  const first = { [key]: { finished: true, finishedAt: t0 + 1000 } };
  subs = L.trackSubagents(subs, term({}), first, t0 + 2000);
  assert.equal(subs[key].doneAt, t0 + 1000);
  assert.equal(world(subs, {}, t0 + 2000), 1);
  const read = { [key]: t0 + 8000 };
  assert.equal(world(subs, read, t0 + 9000), 0);
  subs = L.trackSubagents(subs, term(on), first, t0 + 20000);
  subs = L.trackSubagents(subs, term({}), first, t0 + 30000);
  assert.equal(subs[key].doneAt, null, "the first run's end is not this one's");
  subs = L.trackSubagents(subs, term({}), { [key]: { finished: true, finishedAt: t0 + 29000 } }, t0 + 31000);
  assert.equal(world(subs, read, t0 + 31000), 1);
  assert.equal(L.pruneRead(read, subs), read);
  assert.deepEqual(L.pruneRead(read, {}), {});
});
