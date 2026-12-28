// Reads Claude Code's own files (through probe.sh) for what Herdr doesn't report: what an agent
// last did and when, and whether a subagent finished. Also tells which terminals without an agent
// wait for an answer (asks.sh). This computer only.
import { appHome, exec, hc, terminals, window } from "herdr";
import { parseProbe, readTranscript, splitRecords, subKey, trackSubagents } from "./logic.js";
import { commandLabel, isQuestion, mayAsk } from "./shells.js";

const EVERY = 4000;
const TAIL = 131072; // one tool result can fill a long line
const STORE = "subagents";
const ASK_AGAIN = 20000, ASK_AT_ONCE = 6; // commands of terminals without an agent
const WATCHED = 64; // terminals looked at for a question

export class Prober {
  constructor(cx, live) {
    this.logs = {}; // key -> { at, phase, activity }
    this.metas = {}; // key -> { title, parent, finished, finishedAt, startedAt }
    this.read = {}; // key -> [mtime:size, answer], so an unchanged file is parsed once
    this.pids = new Map();
    this.wanted = []; // terminals without an agent on screen whose command Herdr didn't give
    this.commands = {}; // address -> { program, label, at }; the command itself isn't kept
    this.watched = []; // terminals without an agent: { address, free, label }
    this.shells = new Map(); // address -> pid of what it was started with; that one never changes
    this.hidden = {}; // address -> label of the program in front, where Herdr sees none (sudo)
    this.asks = {}; // address -> since when it waits for an answer
    this.live = live;
    this.subs = {};
    if (!live) return;
    try {
      const saved = JSON.parse(localStorage.getItem(STORE) ?? "{}");
      if (saved && typeof saved === "object" && !Array.isArray(saved)) this.subs = saved;
    } catch {}
    cx.timer.every(EVERY, cx => { if (window()?.visible) this.look(cx); });
    this.look(cx);
  }

  // Called on every render, so a subagent shows as soon as Herdr reports it.
  track(all, now) {
    // An empty world is a core that isn't connected yet: keep what is remembered.
    if (!all.length) return this.subs;
    const next = trackSubagents(this.subs, all, this.metas, now);
    const text = JSON.stringify(next);
    if (this.live && text !== this.saved) localStorage.setItem(STORE, this.saved = text);
    return this.subs = next;
  }

  async pid(t) {
    if (t.foreground?.pid) return t.foreground.pid;
    const known = this.pids.get(t.address);
    if (known && Date.now() - known.at < 60000) return known.pid;
    let pid = null;
    try {
      const r = await hc(["get", t.address, "--json"]);
      if (r.code === 0) pid = JSON.parse(r.stdout).foreground?.pid ?? null;
    } catch {}
    this.pids.set(t.address, { pid, at: Date.now() });
    return pid;
  }

  look(cx) {
    if (this.busy) return;
    this.busy = true;
    cx.spawn(async cx => {
      try {
        if (await this.refresh()) cx.notify();
      } catch (e) {
        console.log(`clockworks-side: ${e?.message ?? e}`);
      } finally {
        this.busy = false;
      }
    });
  }

  // Only those on screen, a few at a time, and not again while their program stays the same.
  async askCommands() {
    const now = Date.now(), next = {};
    for (const { address, program } of this.wanted) if (this.commands[address]?.program === program) next[address] = this.commands[address];
    const due = this.wanted.filter(w => !w.address.includes("/") && !(now - next[w.address]?.at < ASK_AGAIN)).slice(0, ASK_AT_ONCE);
    await Promise.all(due.map(async ({ address, program }) => {
      let label = next[address]?.label ?? "";
      try {
        const r = await hc(["get", address, "--json"]);
        if (r.code === 0) label = commandLabel(JSON.parse(r.stdout).foreground?.argv);
      } catch {}
      next[address] = { program, label, at: Date.now() };
    }));
    this.commands = next;
  }

  // Asking the system comes first: most screens are never read. Nothing of them is kept.
  async askQuestions(all) {
    const args = [], next = {}, hidden = {}, here = new Map(this.watched.slice(0, WATCHED).map(w => [w.address, w]));
    for (const address of this.shells.keys()) if (!here.has(address)) this.shells.delete(address);
    let asked = 0;
    for (const address of here.keys()) {
      let pid = all.find(t => t.address === address)?.foreground?.pid ?? this.shells.get(address);
      if (!pid && asked < ASK_AT_ONCE) {
        asked++;
        try {
          const r = await hc(["get", address, "--json"]);
          if (r.code === 0) pid = JSON.parse(r.stdout).pid;
        } catch {}
        if (pid) this.shells.set(address, pid);
      }
      if (pid) args.push(address, String(pid));
    }
    if (args.length) {
      const r = await exec("sh", [`${appHome()}/mods/clockworks-side/asks.sh`, ...args], { timeout: 10000 });
      await Promise.all((r.stdout ?? "").split("\n").map(async line => {
        const [said, ...argv] = line.split("\t"), [address, how] = said.split(" "), one = here.get(address);
        if (!one) return;
        if (one.free && argv.length) hidden[address] = commandLabel(argv) || "process";
        if (one.free && !hidden[address] || !mayAsk(how, hidden[address] ?? one.label)) return;
        try {
          const screen = await hc(["read", address, "--json"]);
          if (screen.code === 0 && isQuestion(how, JSON.parse(screen.stdout).text)) next[address] = this.asks[address] ?? Date.now();
        } catch {}
      }));
    }
    this.asks = next;
    this.hidden = hidden;
  }

  async refresh() {
    const args = [], all = terminals();
    for (const t of all) {
      if (t.state !== "live" || t.address.includes("/")) continue;
      const report = t.report ?? t.status;
      const app = report?.app ?? t.agent ?? t.program?.key ?? "";
      if (!/^claude/.test(app)) continue;
      const remembered = Object.values(this.subs).filter(s => s.address === t.address && !s.doneAt).map(s => s.id);
      const ids = [...new Set([...splitRecords(t.records).subagents.map(s => s.id), ...remembered])];
      const status = typeof t.status === "string" ? t.status : t.status?.state;
      if (status !== "working" && !ids.length) continue;
      const pid = await this.pid(t);
      if (pid) args.push(t.address, String(pid), ids.join(",") || "-");
    }
    const before = this.signature();
    await this.askCommands();
    try { await this.askQuestions(all); } catch { this.asks = {}; this.hidden = {}; }
    const logs = {}, metas = {}, read = {};
    if (args.length) {
      const r = await exec("sh", [`${appHome()}/mods/clockworks-side/probe.sh`, String(TAIL), ...args], { timeout: 10000 });
      for (const f of parseProbe(r.stdout)) {
        const key = f.id === "main" ? f.address : subKey(f.address, f.id);
        const slot = `${f.kind} ${key}`, stamp = `${f.mtime}:${f.size}`;
        const known = this.read[slot]?.[0] === stamp ? this.read[slot][1] : null;
        if (f.kind === "log") {
          const log = logs[key] = known ?? readTranscript(f.body, { sidechain: f.id !== "main" });
          read[slot] = [stamp, log];
          (metas[key] ??= {}).startedAt = f.birth;
        } else {
          let meta = known;
          if (!meta) try {
            const m = JSON.parse(f.body);
            meta = { title: m.description ?? "", parent: m.parentAgentId ?? null, finished: m.finished === true, finishedAt: f.mtime };
          } catch { continue; }
          read[slot] = [stamp, meta];
          metas[key] = { ...metas[key], ...meta };
        }
      }
    }
    Object.assign(this, { logs, metas, read });
    return this.signature() !== before;
  }

  // What a redraw would show differently: not each new message, only what it changes on screen.
  signature() {
    return JSON.stringify([
      Object.entries(this.logs).map(([k, l]) => [k, l.phase, l.activity, l.at && Math.floor(l.at / 60000)]),
      Object.entries(this.metas).map(([k, m]) => [k, m.parent, m.finished, m.startedAt]),
      Object.entries(this.commands).map(([k, c]) => [k, c.label]),
      this.asks, this.hidden,
    ]);
  }
}
