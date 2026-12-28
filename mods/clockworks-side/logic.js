// Everything the sidebar deduces, as pure functions: no "herdr" import, so `node --test` runs it.
// Times are epoch milliseconds unless a name says otherwise.

export const MINUTE = 60000;
export const SILENT_AFTER = 5 * MINUTE; // running, yet nothing written for this long
export const KEEP_DONE = 10 * MINUTE; // how long a finished subagent stays listed
const GONE_GRACE = 15000; // a subagent left `records` and nothing says why: finished after this long

// The six states. `urgency` picks the one a folded space shows.
export const STATES = {
  ask: { label: "Needs you", icon: "ask", urgency: 6 },
  mute: { label: "Quiet", icon: "mute", urgency: 5 },
  done: { label: "Done", icon: "done", urgency: 4 },
  run: { label: "Working", frames: [..."⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏"], every: 90, urgency: 3 },
  wait: { label: "Waiting on subagents", frames: ["•\u00a0\u00a0", "••\u00a0", "•••"], every: 450, urgency: 2 },
  idle: { label: "Idle", icon: "idle", urgency: 1 },
};
export const FILTERS = [
  { id: "ask", label: "Needs you", states: ["ask"] },
  // Not "wait": it always has a subagent under it, listed and counted for itself (see agentState).
  { id: "run", label: "Working", states: ["run"] },
  { id: "mute", label: "Quiet", states: ["mute"] },
  { id: "done", label: "Done", states: ["done"] },
];

export const mostUrgent = states => states.reduce(
  (top, s) => (STATES[s]?.urgency ?? 0) > (STATES[top]?.urgency ?? 0) ? s : top, null);

export function duration(ms) {
  const minutes = Math.floor(ms / MINUTE);
  if (!(minutes >= 1)) return "<1m";
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  return hours < 24 ? `${hours}h` : `${Math.floor(hours / 24)}d`;
}

// ---------------------------------------------------------------- records

// Claude Code reports subagents and background shell commands in the same `records`.
// Its task ids start with a letter for the kind: "a" for agents, "b" for shells.
export const isSubagentId = id => /^a[0-9a-z_-]{8,}$/i.test(id);

export function splitRecords(records) {
  const subagents = [], tasks = [];
  if (records && typeof records === "object" && !Array.isArray(records)) {
    for (const [id, r] of Object.entries(records)) {
      const item = { id, title: typeof r?.title === "string" ? r.title : "", state: r?.state ?? "working" };
      (isSubagentId(id) ? subagents : tasks).push(item);
    }
  }
  return { subagents, tasks };
}

// -------------------------------------------------------------- transcripts

const file = path => typeof path === "string" ? path.replace(/\/+$/, "").split(/[\\/]/).pop() : "";
const short = (text, max = 60) => {
  const line = String(text ?? "").trim().split("\n")[0].trim();
  return line.length > max ? `${line.slice(0, max - 1)}…` : line;
};

// What a tool call is doing, for people. Never the raw command: it may hold a secret.
export function describeTool(name, input = {}) {
  switch (name) {
    case "Bash": case "PowerShell": return short(input.description) || "Running a command";
    case "Read": return `Reading ${file(input.file_path) || "a file"}`;
    case "Edit": case "MultiEdit": return `Editing ${file(input.file_path) || "a file"}`;
    case "NotebookEdit": return `Editing ${file(input.notebook_path) || "a notebook"}`;
    case "Write": return `Writing ${file(input.file_path) || "a file"}`;
    case "Grep": case "Glob": return input.pattern ? `Searching for “${short(input.pattern, 40)}”` : "Searching files";
    case "WebSearch": return "Searching the web";
    case "WebFetch": {
      const host = /^https?:\/\/([^/?#:]+)/.exec(input.url ?? "")?.[1];
      return host ? `Fetching ${host}` : "Fetching a web page";
    }
    case "Agent": case "Task": return "Starting a subagent";
    case "Skill": return input.skill ? `Using ${short(input.skill, 40)}` : "Using a skill";
  }
  const mcp = /^mcp__(.+?)__(.+)$/.exec(name ?? "");
  if (mcp) return `${mcp[1].replace(/_/g, " ")}: ${mcp[2].replace(/_/g, " ")}`;
  return name || "";
}

const DELEGATES = new Set(["Agent", "Task"]);
// "tool_use" goes on, everything else hands the turn back.
const ENDS = new Set(["end_turn", "stop_sequence", "max_tokens", "refusal"]);

// The end of a Claude Code transcript (JSON lines) -> what the agent is at:
//   phase "ended"      its turn is over: whatever still runs, runs without it
//         "delegated"  its only calls in flight are subagents
//         "busy"       it is thinking or running a tool itself
//         null         nothing readable in this tail
//   at        when it last wrote a message. The file's own mtime won't do: Claude Code
//             also appends bookkeeping lines to sessions at rest.
//   activity  its last tool call, in words.
export function readTranscript(text, { sidechain = false } = {}) {
  let at = null, phase = null, activity = "";
  const pending = new Map();
  for (const line of String(text ?? "").split("\n")) {
    if (!line.startsWith("{")) continue;
    let entry;
    try { entry = JSON.parse(line); } catch { continue; }
    if (entry.type !== "assistant" && entry.type !== "user") continue;
    if (entry.isMeta || (entry.isSidechain && !sidechain)) continue;
    const content = entry.message?.content;
    const blocks = Array.isArray(content) ? content : [{ type: "text", text: String(content ?? "") }];
    const said = blocks.find(b => b?.type === "text")?.text ?? "";
    // A local slash command (/cost, /status) isn't a turn.
    if (entry.type === "user" && /^<(local-command|command-name|command-message|bash-)/.test(said)) continue;
    const time = Date.parse(entry.timestamp);
    if (time) at = time;
    if (entry.type === "user") {
      for (const b of blocks) if (b?.type === "tool_result") pending.delete(b.tool_use_id);
      phase = said.startsWith("[Request interrupted") ? "ended" : "busy";
      if (phase === "ended") pending.clear();
      continue;
    }
    for (const b of blocks) {
      if (b?.type !== "tool_use") continue;
      pending.set(b.id, b.name);
      activity = describeTool(b.name, b.input ?? {}) || activity;
    }
    if (ENDS.has(entry.message?.stop_reason)) { phase = "ended"; pending.clear(); }
    else phase = "busy";
  }
  if (phase === "busy" && pending.size && [...pending.values()].every(name => DELEGATES.has(name))) phase = "delegated";
  return { at, phase, activity };
}

// probe.sh's output -> [{ kind: "log" | "meta", address, id, mtime, birth, size, body }]
export function parseProbe(stdout) {
  const files = [];
  for (const line of String(stdout ?? "").split("\n")) {
    const head = /^@@ (log|meta) (\S+) (\S+) (\d+) (-?\d+) (\d+)$/.exec(line);
    if (head) {
      const [, kind, address, id, mtime, birth, size] = head;
      files.push({ kind, address, id, mtime: mtime * 1000, birth: birth > 0 ? birth * 1000 : null, size: Number(size), body: [] });
    } else if (line) files.at(-1)?.body.push(line);
  }
  return files.map(f => ({ ...f, body: f.body.join("\n") }));
}

// --------------------------------------------------------- subagents' memory

export const subKey = (address, id) => `${address}:${id}`;

// `memory`: key -> { address, id, title, parent, state, startedAt, runAt, goneAt, doneAt }.
// `runAt`: when one that had finished was seen running again, else 0.
// A finished subagent leaves `records`, so what was seen is kept for KEEP_DONE.
// `metas`: key -> { title, parent, finished, finishedAt, startedAt } from Claude Code's own files, when read.
// Returns a new memory; `terminals` are the live world.
export function trackSubagents(memory, terminals, metas, now) {
  const next = {};
  const live = new Map(terminals.filter(t => t.state === "live").map(t => [t.address, t]));
  for (const t of live.values()) {
    for (const r of splitRecords(t.records).subagents) {
      const key = subKey(t.address, r.id), old = memory[key], meta = metas[key];
      next[key] = {
        address: t.address, id: r.id,
        title: r.title || meta?.title || old?.title || "Subagent",
        parent: meta?.parent ?? old?.parent ?? null,
        state: r.state,
        startedAt: meta?.startedAt ?? old?.startedAt ?? now,
        runAt: old?.doneAt ? now : old?.runAt ?? 0,
        goneAt: null, doneAt: null,
      };
    }
  }
  const missing = Object.entries(memory).filter(([key, m]) => !next[key] && live.has(m.address));
  for (const [key, m] of missing) {
    const meta = metas[key];
    if (m.doneAt) { if (now - m.doneAt < KEEP_DONE) next[key] = m; continue; }
    // An older "finished" is the previous run's, until the file is read again.
    if (meta?.finished && (meta.finishedAt ?? now) >= (m.runAt ?? 0)) {
      const doneAt = Math.min(meta.finishedAt ?? now, now);
      if (now - doneAt < KEEP_DONE) next[key] = { ...m, state: "done", goneAt: m.goneAt ?? now, doneAt };
      continue;
    }
    // Claude Code drops a subagent from its report while that one waits on its own subagents.
    const children = Object.values(next).some(k => k.address === m.address && k.parent === m.id && !k.doneAt);
    if (children) { next[key] = { ...m, state: "working", goneAt: null }; continue; }
    const goneAt = m.goneAt ?? now;
    next[key] = now - goneAt >= GONE_GRACE ? { ...m, state: "done", goneAt, doneAt: goneAt } : { ...m, goneAt };
  }
  return next;
}

// `read`: key -> when the person had read its journal. Kept only for the subagents still
// remembered; the same object when nothing goes.
export function pruneRead(read, memory) {
  const kept = Object.entries(read).filter(([key]) => memory[key]);
  return kept.length === Object.keys(read).length ? read : Object.fromEntries(kept);
}

// ------------------------------------------------------------------ states

// One agent's state. `status`: Herdr's word. `log`: readTranscript's answer, or null when the
// agent can't be read (another program, another machine): then nothing is deduced.
// `helpers`: how many subagents still run under it; `own`: those inside its own process, which it
// always resumes for (a terminal it started with `hc run` may outlive its interest).
export function agentState({ status, log, helpers, own = helpers, since, now }) {
  if (status === "blocked" || status === "error") return "ask";
  if (status !== "working") return own > 0 && status ? "wait" : status === "done" ? "done" : "idle";
  if (helpers > 0 && (log?.phase === "ended" || log?.phase === "delegated")) return "wait";
  // Its turn is over and only a background command holds it: no message is due, so no silence.
  if (log?.phase === "ended") return "run";
  const last = Math.max(log?.at ?? 0, since ?? 0);
  return log?.at && now - last >= SILENT_AFTER ? "mute" : "run";
}

const plural = (n, one, many) => `${n} ${n > 1 ? many : one}`;

// The second line of a row, or "".
export function activityOf({ state, log, msg, helpers, tasks }) {
  if (state === "wait") return plural(helpers, "subagent working", "subagents working");
  if (state === "mute") return log?.activity ? `Last: ${log.activity}` : "";
  if (state !== "run") return "";
  if (log?.phase === "ended" && tasks?.length) return `In the background: ${short(tasks[0].title) || "a command"}`;
  return short(msg, 90) || log?.activity || "";
}

// ------------------------------------------------------------------ titles
// Same rules as the shipped Agents list (Apache-2.0, see NOTICE).

const clean = s => (s ?? "").replace(/^(?:\[ [!.] \] |[✋⏳]\uFE0F?(?=\s)|(?!(?:\p{Emoji}\uFE0F|[#*]\u20E3))[^\p{L}\p{N}\p{Ps}\p{Pi}\p{Emoji_Presentation}])+/u, "").trim();

export function agentTitles(agents, panes, spaces) {
  const leads = new Map();
  for (const pane of panes) {
    if (!pane.terminal) continue;
    const lead = leads.get(pane.tab);
    if (!lead || (!lead.program?.agent && (pane.program?.agent || (!lead.focused && pane.focused)))) leads.set(pane.tab, pane);
  }
  const tabs = new Map(spaces.flatMap(s => s.tabs ?? []).map(tab => [tab.id, tab]));
  const counts = new Map();
  for (const a of agents) counts.set(a.tab, (counts.get(a.tab) ?? 0) + 1);
  return new Map(agents.map(a => {
    const tab = tabs.get(a.tab);
    const many = counts.get(a.tab) > 1;
    const lead = many ? a : leads.get(a.tab) ?? a;
    const program = lead.program?.name;
    const live = clean(lead.title);
    const path = /^[~/]|^[A-Za-z]:\\/.test((lead.title ?? "").replace(/^[^\p{L}\p{N}~/]+/u, ""));
    const telling = live && live !== (lead.terminal ?? lead.address) && live !== program && !path && !live.includes("@")
      && live.toLowerCase() !== lead.program?.key;
    const label = tab ? ((tab.name === program || !tab.named || many) && telling ? live : tab.name) : a.title || "";
    return [a.address, !label || /^\d+$/.test(label) ? a.program?.name || label || a.address : label];
  }));
}

// -------------------------------------------------------------------- tree

export const flatten = nodes => nodes.flatMap(n => [n, ...flatten(n.children)]);

// What a folded space shows. A finished subagent is news only once nothing else is.
export function spaceState(all) {
  const top = mostUrgent(all.filter(n => n.kind === "agent" || n.state !== "done").map(n => n.state)) ?? (all.length ? "idle" : null);
  return top === "idle" && all.some(n => newsOf(n) === "done") ? "done" : top;
}

// A state as news: a finished subagent already read is no more than one at rest.
export const newsOf = n => n.read ? "idle" : n.state;

// Spaces with their agents and, under each, its subagents: Claude Code's own (`subs`, the
// memory above) and terminals started with `hc run` (they have a `parent`).
// `logs`: key -> readTranscript's answer. A key is an address, or subKey(address, id).
// `read`: key -> when a subagent's journal was read; a later finish makes it news again.
// `readAll`: every finished subagent counts as read.
export function buildTree({ spaces, agents, terminals, panes, subs, logs, read = {}, readAll = false, now }) {
  const titles = agentTitles(agents, panes, spaces);
  const listed = new Map(agents.map(a => [a.address, a]));
  const byAddress = new Map(terminals.map(t => [t.address, t]));
  const families = new Map();
  for (const t of terminals) {
    if (!t.parent || t.state !== "live") continue;
    if (!families.has(t.parent)) families.set(t.parent, []);
    families.get(t.parent).push(t);
  }
  const ownSubs = new Map();
  for (const s of Object.values(subs)) {
    if (!ownSubs.has(s.address)) ownSubs.set(s.address, []);
    ownSubs.get(s.address).push(s);
  }
  const running = nodes => nodes.filter(n => n.state !== "done" && n.state !== "idle").length;

  const subNode = (s, all, owner, seen) => {
    const key = subKey(s.address, s.id);
    const inner = all.filter(k => k.parent === s.id && !seen.has(k.id));
    inner.forEach(k => seen.add(k.id));
    const children = inner.map(k => subNode(k, all, owner, seen));
    const helpers = running(children), log = logs[key] ?? null;
    const state = s.doneAt ? "done" : agentState({ status: s.state === "done" ? "working" : s.state, log, helpers, since: s.startedAt, now });
    return {
      kind: "sub", key, id: s.id, title: s.title, address: s.address, pane: owner.pane, space: owner.space, tab: owner.tab,
      state, read: Boolean(s.doneAt) && (readAll || read[key] >= s.doneAt), at: s.doneAt ?? (state === "mute" ? log.at : s.startedAt),
      activity: activityOf({ state, log, helpers }), children,
    };
  };
  const childrenOf = (address, owner, path) => {
    const all = (ownSubs.get(address) ?? []).slice().sort((a, b) =>
      (a.doneAt ?? 0) - (b.doneAt ?? 0) || a.startedAt - b.startedAt || (a.id < b.id ? -1 : 1));
    const known = new Set(all.map(s => s.id)), seen = new Set();
    const own = all.filter(s => !s.parent || !known.has(s.parent));
    own.forEach(s => seen.add(s.id));
    const helpers = (families.get(address) ?? []).filter(t => !path.has(t.address) && nestedIn(t, owner));
    return [...own.map(s => subNode(s, all, owner, seen)),
      ...helpers.map(t => helperNode(t, owner, new Set([...path, t.address])))];
  };
  // A helper that was given a pane in another space belongs there.
  const nestedIn = (t, owner) => !listed.has(t.address) || listed.get(t.address).space === owner.space;
  const statusOf = t => (typeof t.status === "string" ? t.status : t.status?.state) ?? null;
  const helperNode = (t, owner, path) => {
    const a = listed.get(t.address);
    const at = a?.since ?? t.status_ms ?? t.created_ms ?? null;
    let status = a?.status ?? statusOf(t);
    // Its result goes to its parent: worth a "finished" for a moment, not an unread one.
    if (!a && status === "done" && !(at && now - at < KEEP_DONE)) status = "idle";
    return node(t.address, "helper", t.name || t.template || t.program?.name || t.address, status, at, owner, path, a);
  };
  const node = (address, kind, title, status, since, owner, path, agent) => {
    const t = byAddress.get(address), log = logs[address] ?? null;
    const children = childrenOf(address, owner, path);
    const helpers = running(children), own = running(children.filter(n => n.kind === "sub"));
    const state = agentState({ status, log, helpers, own, since, now });
    const report = t?.report ?? t?.status;
    return {
      kind, key: address, title, address, pane: agent?.pane ?? null, space: owner.space,
      state, at: state === "mute" ? log.at : since,
      read: readAll && kind === "helper" && !agent && state === "done", // one with a row in Herdr is news there too
      msg: short(report?.msg, 90),
      activity: activityOf({ state, log, helpers, msg: report?.state && report.state !== status ? "" : report?.msg, tasks: splitRecords(t?.records).tasks }),
      program: agent?.program ?? t?.program ?? null, pinned: Boolean(agent?.pinned), focused: Boolean(agent?.focused), children,
    };
  };

  // Nested under a listed agent of the same space: not a row of its own (unless pinned).
  const nested = new Set();
  for (const a of agents) {
    if (a.pinned) continue;
    for (let t = byAddress.get(a.address), hops = 0; t?.parent && hops < 20; t = byAddress.get(t.parent), hops++) {
      const parent = listed.get(t.parent);
      if (parent && parent.space === a.space) { nested.add(a.address); break; }
    }
  }
  return spaces.map(space => {
    const mine = agents.filter(a => a.space === space.id && !nested.has(a.address));
    const rows = [...mine.filter(a => a.pinned), ...mine.filter(a => !a.pinned)]
      .map(a => node(a.address, "agent", titles.get(a.address), a.status, a.since, a, new Set([a.address]), a));
    const all = flatten(rows);
    return {
      space, agents: rows, all, state: spaceState(all),
      at: all.reduce((top, n) => Math.max(top, n.at ?? 0), 0) || null,
    };
  });
}

// Which spaces are in the active part. Order never changes: both parts keep Herdr's.
// `before`: the ids that were active, so the space you are in doesn't drop away
// the moment you read its finished agent.
export function activeSpaces(tree, before, now) {
  return new Set(tree.filter(({ space, all }) =>
    all.some(n => n.state !== "idle" || n.pinned || (n.at && now - n.at < KEEP_DONE))
    || (space.active && before.has(space.id))).map(r => r.space.id));
}

export function countStates(tree) {
  const all = tree.flatMap(r => r.all);
  return Object.fromEntries(FILTERS.map(f => [f.id, all.filter(n => !n.read && f.states.includes(n.state)).length]));
}

// Only what matches, with the agents above it so a subagent keeps its place. `kept`: ids of the
// spaces that stay without an agent, for a terminal.
export function filterTree(tree, id, kept = new Set()) {
  const states = FILTERS.find(f => f.id === id)?.states;
  if (!states) return tree;
  const keep = nodes => nodes.map(n => ({ ...n, children: keep(n.children) }))
    .filter(n => (!n.read && states.includes(n.state)) || n.children.length);
  return tree.map(r => ({ ...r, agents: keep(r.agents) })).filter(r => r.agents.length || kept.has(r.space.id));
}

// "For you": who waits for an answer (the longest first), then agents finished and unread (the
// latest first). A finished subagent reports to its parent, so it isn't here. `shells`: terminals
// without an agent that wait for an answer.
export function forYou(tree, shells = []) {
  const all = tree.flatMap(r => r.all.map(n => ({ ...n, spaceName: r.space.name })));
  return {
    asks: [...all.filter(n => n.state === "ask"), ...shells].sort((a, b) => (a.at ?? 0) - (b.at ?? 0)),
    dones: all.filter(n => n.state === "done" && n.kind === "agent").sort((a, b) => (b.at ?? 0) - (a.at ?? 0)),
  };
}

// ------------------------------------------------------------------- quota

const QUOTA_OLD = 30 * MINUTE;

// quota.json, as quota.sh writes it, -> what the footer shows.
// Each window: { percent: null when unknown, left: ms or null, expired }.
export function readQuota(text, now) {
  let data = null;
  try { data = JSON.parse(text); } catch {}
  const updatedAt = Number(data?.updated_at) * 1000 || null;
  const window = w => {
    const percent = typeof w?.used_percentage === "number" && Number.isFinite(w.used_percentage)
      ? Math.max(0, Math.min(100, Math.round(w.used_percentage))) : null;
    const resetsAt = Number(w?.resets_at) * 1000 || null;
    const expired = resetsAt !== null && resetsAt <= now;
    // Past its end the percentage describes a window that no longer exists.
    return { percent: expired ? null : percent, left: resetsAt && !expired ? resetsAt - now : null, expired };
  };
  return {
    known: Boolean(data && (data.five_hour || data.seven_day)),
    updatedAt, old: updatedAt !== null && now - updatedAt > QUOTA_OLD,
    fiveHour: window(data?.five_hour), sevenDay: window(data?.seven_day),
  };
}

export function timeLeft(ms) {
  const minutes = Math.max(0, Math.floor(ms / MINUTE));
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  return hours < 24 ? `${hours}h ${minutes % 60}m` : `${Math.floor(hours / 24)}d ${hours % 24}h`;
}
export const quotaLevel = percent => percent === null ? "none" : percent >= 90 ? "high" : percent >= 75 ? "warn" : "ok";
