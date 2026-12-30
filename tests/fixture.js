// A made-up world standing in for the "herdr" module: every state, a filter, a rail, two machines.
// tests/check.sh puts it in a throwaway copy of the mod so `herdr-app check` builds the real
// elements for each scenario; render.test.js uses it under Node.
export const scenario = globalThis.__scenario ?? "SCENARIO";
export const calls = [];
const NOW = Date.now(), min = n => NOW - n * 60000, day = n => NOW - n * 86400000;
const [name, part = "list"] = scenario.split(":");
const P = "/home/x";

const claude = { key: "claude", name: "Claude Code", icon: "icons/claude.svg", tint: false, agent: true, shell: false };
const S = (id, title, extra = {}) => ({
  id, index: 0, name: title, named: true, folder: `${P}/${id}`, machine: null, branch: null, active: false, status: null,
  tabs: [{ id: `tab-${id}`, index: 1, name: "1", named: false, active: true, status: null, panes: 1 }], ...extra,
});
let list = name === "empty" ? [] : [
  S("notebook", "Notebook", { active: name !== "resting" }), S("storefront", "Storefront"), S("board", "dashboard"), S("recipes", "recipes"),
  S("cards", "card-game", { active: name === "resting" }), S("veggies", "🍀 Veggies"), S("storage", "Storage"), S("scripts", "Scripts"), S("workshop", "Workshop"), S("sandbox", "sandbox"),
];
if (name.endsWith("machines")) list.push(S("vps/web", "web", { machine: "vps" }));
const agent = (address, space, title, status, since, extra = {}) => ({
  address, pane: `p-${address}`, space, space_name: space, tab: `tab-${space}`, tab_index: 1, tab_name: "1", status, since,
  app: "claude-code", program: claude, title, pane_name: null, seq: 1, pinned: false, focused: false, ...extra,
});
const A = list.length ? [
  agent("t1", "notebook", "✳ Site redesign", "working", min(4), { focused: !["resting", "terminals-open", "active-ask"].includes(name) }),
  agent("t2", "notebook", "✳ Backup alert", "idle", day(5), { pinned: name === "pinned" }),
  agent("t3", "storefront", "✳ Contact form", name === "calm" ? "idle" : "blocked", name === "calm" ? day(1) : min(2), { focused: name === "active-ask" }),
  agent("t4", "board", "✳ Statement import", "working", min(12)),
  agent("t5", "board", "✳ Monthly charts", "idle", day(5)),
  agent("t6", "recipes", "✳ Home page ideas", "done", min(8)),
  agent("t7", "cards", "✳ Rule balancing", "idle", day(4)),
  agent("t8", "veggies", "✳ Content update", "idle", day(3)),
  agent("t9", "storage", "✳ Old copies cleanup", "idle", null),
  agent("ta", "scripts", "✳ Menu shortcuts", name === "many" ? "done" : "idle", day(2)),
  ...(name === "many" ? ["b", "c", "d", "e"].flatMap(x => [agent(`t${x}`, "storage", `✳ Blocked ${x}`, "blocked", min(9)), agent(`u${x}`, "storage", `✳ Finished ${x}`, "done", min(30))]) : []),
  ...(name.endsWith("machines") ? [agent("vps/t1", "vps/web", "✳ Deployment", "working", min(3))] : []),
] : [];
// Everything at rest but the first space, with long titles: what the list looks like most of the time.
const quiet = /^(quiet|drag|terminals|update)/.test(name);
if (quiet) A.forEach((a, i) => {
  if (a.space === "notebook") return;
  Object.assign(a, { status: "idle", since: a.since ?? day(9) }, i % 2 ? { title: `${a.title} and everything left to check before it goes live` } : {});
  a.since = Math.min(a.since, min(180 + i * 400));
});
const rec = (state, title) => ({ app: "claude-code", state, title });
const T = A.map(a => ({
  address: a.address, state: "live", parent: null, status: a.status, report: { app: "claude-code", state: a.status }, program: claude,
  labels: {}, foreground: { pid: 1 }, records: undefined, name: null, created_ms: NOW,
}));
const term = id => T.find(t => t.address === id) ?? {};
if (A.length && name !== "norecords") {
  term("t1").records = { a1111111111111111: rec("working", "Inspect the backups"), a2222222222222222: rec("working", "Review the mockup"), b33333333: rec("working", "Dev server") };
  if (!quiet) term("t4").records = { a4444444444444444: rec("working", "Test the sandbox API") };
  if (!quiet) T.push({ address: "th", state: "live", parent: "t6", status: "working", report: { app: "codex", state: "working", msg: "Building the project" }, program: { ...claude, name: "Codex" }, name: "hc run helper", status_ms: min(2), labels: {} });
}
// Terminals without an agent. `argv` null: Herdr gave no command, only the program.
const shell = { key: "shell", name: "zsh", icon: null, tint: true, shell: true, agent: false };
const extra = [];
const plain = (address, space, argv, { program, folder = "", pane = true, label = null, ...rest } = {}) => {
  const cwd = `${P}/${space}${folder}`, p = program ?? (argv?.length === 1 && argv[0] === "/bin/zsh" ? shell : { key: "program", name: argv?.[0].split("/").pop() ?? "node", shell: false, agent: false });
  T.push({ address, state: "live", parent: null, status: null, report: null, program: p, labels: { "herdr.space": space.split("/").pop() }, name: null, created_ms: min(90),
    foreground: argv ? { pid: 2, argv, cwd, name: p.name } : undefined, ...rest });
  if (pane) extra.push({ pane: `p-${address}`, terminal: address, tab: `tab-${space}`, title: `${argv?.join(" ") ?? "x@host:~"}`, name: label, program: p, cwd, focused: address === "s3" && name === "terminals-open", status: null });
};
const zsh = ["/bin/zsh"], SECRET = "hunter2";
if (name.includes("terminals")) {
  plain("s1", "notebook", ["npm run dev"]);
  plain("s2", "notebook", zsh); plain("s3", "notebook", zsh, { folder: "/drafts" }); plain("s4", "notebook", zsh);
  plain("s5", "storefront", ["docker", "compose", "--profile", "dev", "logs", "-f", "web"]);
  plain("s6", "storefront", ["node", `${P}/storefront/node_modules/.bin/vite`, "--port", "5173"], { folder: "/apps/shop" });
  plain("s7", "storefront", zsh);
  // Made without a folder: Herdr leaves it empty.
  for (const s of list) if (["cards", "veggies"].includes(s.id)) s.folder = "";
  plain("sj", "cards", zsh); plain("sk", "veggies", zsh, { folder: "/seeds" });
  plain("s8", "board", ["env", `DB_PASSWORD=${SECRET}`, "make", `TOKEN=${SECRET}`, "import"]);
  plain("s9", "board", ["mysql", "-u", "root", `-p${SECRET}`, SECRET]);
  plain("sa", "board", ["curl", "-H", `Authorization: Bearer ${SECRET}`, `https://me:${SECRET}@example.com`], { label: "Rates feed" });
  plain("sb", "recipes", zsh, { label: "Scratch" }); plain("sc", "recipes", zsh);
  plain("sd", "sandbox", ["python3", "train.py", "--key", SECRET], { pane: false });
  plain("se", "scripts", null);
  plain("sf", "sandbox", ["claude"], { program: claude }); // an agent starting: no status yet
  if (!name.startsWith("cover")) plain("sg", "notebook", ["cargo", "build"], { pane: false, parent: "t1" }); // a helper: under its agent, not here
  plain("sh", "storage", zsh, { state: "exited" });
  plain("si", "storage", zsh, { labels: {}, pane: false }); // another app's
  if (name.endsWith("machines")) { plain("vps/s1", "vps/web", ["journalctl", "-f"]); plain("vps/s2", "vps/web", zsh, { pane: false }); }
}
// Since when a terminal waits for an answer.
export const asking = /ask/.test(name) && name.includes("terminals") ? { s8: min(2) } : {};
export const unfolded = name === "terminals-open" ? { notebook: true } : null;
export const secret = SECRET;
term("t3").report = { app: "claude-code", state: "blocked", msg: "wants to run “docker ps”" };

export const logs = {
  t1: { at: min(3), phase: "ended", activity: "Starting a subagent" },
  t4: { at: min(6), phase: "delegated", activity: "Starting a subagent" },
  "t1:a1111111111111111": { at: min(0), phase: "busy", activity: "Reading last night’s logs" },
  "t1:a2222222222222222": { at: min(1), phase: "busy", activity: "Reading build.py" },
  "t4:a4444444444444444": { at: min(6), phase: "busy", activity: "Running the tests" },
};
export const memory = A.length && name !== "norecords" ? {
  "t1:a5555555555555555": { address: "t1", id: "a5555555555555555", title: "Repo status", parent: null, state: "done", startedAt: min(4), goneAt: min(2), doneAt: min(2) },
  "t1:a1111111111111111": { startedAt: min(3) }, "t1:a2222222222222222": { startedAt: min(1) }, "t4:a4444444444444444": { startedAt: min(11) },
} : {};

export const theme = () => ({
  accent: "#a7b4c6", accent_foreground: "#17191d", ansi1: "#dc8c95", ansi2: "#a6bd91", ansi3: "#d8be87", ansi4: "#96b2d7", ansi5: "#b5a2ce", ansi6: "#8cbdc3",
  ansi10: "#bad5a2", ansi12: "#b0cbef", background: "#17191d", blocked: "#f0705f", border: "#ffffff18", chrome: "#101114", dim: "#696a6d", done: "#76a8ff",
  foreground: "#eeeeef", hover: "#ffffff0e", idle: "#696a6d", input: "#ffffff24", muted: "#98999b", popover: "#25272b", raised: "#2c2e31",
  selected: "#ffffff17", unknown: "#696a6d", working: "#e5c07b",
});
const width = name.endsWith("rail") ? 60 : name.endsWith("narrow") ? 200 : 330;
const menu = { "menu-space": { menu: "space", space: "notebook" }, "menu-machines": { menu: "machines" },
  "groups-menu": { menu: "space", space: "storefront" }, "groups-menu-group": { menu: "space", space: "storefront" },
  "groups-menu-color": { menu: "space", space: "storefront" }, "groups-menu-icon": { menu: "space", space: "storefront" },
  "groups-menu-head": { menu: "group", group: "projects" }, "groups-edit": { menu: "group-edit", group: "projects" },
  "update-window-clone": { menu: "update" }, "update-window-manual": { menu: "update" }, "update-window-changes": { menu: "update" }, "update-window-none": { menu: "update" }, "update-window-asking": { menu: "update", ask: true },
  "groups-new": { menu: "group-edit", space: "notebook" }, "groups-gone": { menu: "group-edit", group: "nope" } }[name];
export const menuPart = /^groups-menu-(group|color|icon)$/.exec(name)?.[1] ?? null;
// A drag under way, as drag.js keeps it.
const held = (kind, id, over, y) => ({ on: true, pressed: { kind, id }, over, at: { x: 120, y, width: 330, height: 820 } });
export const dragging = {
  "drag-space": held("space", "board", { kind: "beside", id: "storefront", after: false }, 372),
  "drag-folded": held("space", "notebook", { kind: "into", id: "homelab", after: false }, 382),
  "drag-into": held("space", "notebook", { kind: "into", id: "garden", after: false }, 630),
  "drag-terminals": held("space", "storefront", { kind: "beside", id: "board", after: true }, 520),
  "drag-out": held("space", "recipes", { kind: "out", after: false }, 770),
  "drag-group": held("group", "projects", { kind: "order", id: "homelab", after: false }, 700),
}[name] ?? null;
export const filter = { "filter-ask": "ask", "filter-run": "run", "filter-groups": "ask", "filter-terminals": "run", "filter-ask-terminals": "ask" }[name] ?? null;
export const props = () => ({ part, overlay: "o1", ...(part === "journal" && { tab: "tab-notebook" }), ...menu });
export const layout = () => ({ id: "root", children: [{ id: "sidebar", size: { px: width } }] });
export const wish = { on: false }; // "Check for updates now"
export const layoutOptions = () => ({
  activity_line: name !== "plain", helpers: name === "folded" ? "folded" : "show", space_marks: name.endsWith("letters") ? "letter" : "color", sidebar_button: "rail", update_notice: name !== "update-off", check_updates: wish.on, group_shells: name !== "terminals-apart",
  read_after: { "read-click": "click", "read-finish": "finish", "journal-finish": "finish" }[name] ?? "5",
  terminals: name === "terminals-running" ? "running" : name === "terminals-off" || !name.includes("terminals") ? "off" : "all",
});
export const spaces = () => list;
export const agents = () => A;
export const terminals = () => T;
const panel = name.startsWith("journal") ? [{ pane: "p-journal", terminal: null, mod: "clockworks-side", tab: "tab-notebook", title: "clockworks-side", name: null, focused: false, zoomed: false }] : [];
export const panes = () => [...panel, ...A.map(a => ({ pane: a.pane, terminal: a.address, tab: a.tab, title: a.title, program: claude, cwd: `${P}/${a.space}`, focused: a.focused, status: a.status })), ...extra];
export const focused = () => null;
export const machines = () => [{ name: null, layout: "ready" }, ...(name.endsWith("machines") ? [{ name: "vps", layout: "ready" }] : [])];
export const screen = { visible: true, active: true };
export const window = () => ({ platform: "linux", titlebar: "none", buttons: true, ...screen });
export const updates = () => ({ app: { ready: null, available: null }, mode: "auto" });
export const keys = () => [{ section: "global", keys: "ctrl-shift-p", action: "app.palette" }];
export const settings = () => ({ zoom: 1 });
// A finished subagent, or one still running, as journal.sh prints it.
const said = (n, type, content, stop_reason) => JSON.stringify({ type, uuid: `u${n}`, timestamp: new Date(min(5) + n * 1000).toISOString(), message: { content, stop_reason } });
const brief = said(0, "user", "Check that every backup of the night is complete.\n\n**Delete nothing.**");
const steps = [
  brief,
  said(1, "assistant", [{ type: "text", text: "I’ll look at the list of backups first." }], "tool_use"),
  said(2, "assistant", [{ type: "tool_use", id: "c1", name: "Bash", input: { command: "ls -l /srv/backups", description: "List the backups" } }], "tool_use"),
  said(3, "user", [{ type: "tool_result", tool_use_id: "c1", content: "monday.tar\ntuesday.tar\nwednesday.tar\nthursday.tar\nfriday.tar" }]),
  said(4, "assistant", [{ type: "tool_use", id: "c2", name: "Read", input: { file_path: "/srv/backups/logs/2026/12/night.log" } }], "tool_use"),
];
const over = [
  said(5, "user", [{ type: "tool_result", tool_use_id: "c2", is_error: true, content: "File not found" }]),
  said(6, "assistant", [{ type: "text", text: "All five backups are there.\n\nThe night’s log is missing." }], "end_turn"),
];
// Every kind of tool, output and Markdown, some of it badly formed.
const tool = (n, id, tool, input, content, failed = false) => [said(n, "assistant", [{ type: "tool_use", id, name: tool, input }], "tool_use"),
  ...(content === null ? [] : [said(n, "user", [{ type: "tool_result", tool_use_id: id, is_error: failed, content }])])];
const RESULT = `## Summary

The **three fixes** are in, and \`npm test\` passes.

1. The timeout comes from \`settings.timeout\`, no longer from a constant.
2. A failure is retried **twice** at most.
   - the second wait is doubled
   - \`AbortError\` is never retried

| File | Change | Lines |
|---|---|---:|
| \`src/api/client.js\` | Timeout and retry | 24 |
| \`tests/client.test.js\` | Three more cases | 41 |

> To review: the default timeout goes from 10 to 30 s.

\`\`\`js
// Doubled each time, never past a minute.
export async function retry(call, { times = 2, wait = 500 } = {}) {
  for (let i = 0; ; i++) {
    try { return await call(); } catch (e) {
      if (i >= times || e.name === "AbortError") throw e;
      await sleep(Math.min(60000, wait * 2 ** i));
    }
  }
}
\`\`\`

See [the docs](https://example.com/doc) and ![diagram](https://example.com/x.png). A lone ** and a single \` stay as they are.`;
const richJournal = stamp => `@@ journal ${stamp} 0\n@@ meta\n${JSON.stringify({ description: "x", finished: true })}\n@@ head\n${richAsk}\n@@ tail\n${[richAsk,
  said(1, "assistant", [{ type: "text", text: "I’ll start by **reading the client**, then look for what calls `request()`." }], "tool_use"),
  ...tool(2, "r1", "Read", { file_path: `${P}/app/src/api/client.js` }, "1  import { settings } from \"../settings.js\";\n2  const TIMEOUT = 10000; // error after this"),
  ...tool(3, "r2", "Grep", { pattern: "request\\(", path: `${P}/app/src` }, "src/api/client.js:12:export function request(url) {\nsrc/pages/home.js:40:  request(\"/me\")"),
  ...tool(4, "r3", "Edit", { file_path: `${P}/app/src/api/client.js` }, "The file was updated."),
  ...tool(5, "r4", "Bash", { command: "cd app && git diff --stat | cat; git diff src/api/client.js", description: "Review the changes" }, "diff --git a/src/api/client.js b/src/api/client.js\n@@ -1,4 +1,4 @@\n-const TIMEOUT = 10000;\n+const TIMEOUT = settings.timeout;"),
  ...tool(6, "r5", "Bash", { command: "NODE_ENV=test npm test -- --grep 'client' > /tmp/out.log" }, "✖ client: timed out\nTests: 1 failed, 11 passed\nsee /tmp/out.log", true),
  said(7, "user", "Keep the option’s old name too, `delay`."),
  ...tool(8, "r6", "WebFetch", { url: "https://developer.mozilla.org/en-US/docs/Web/API/AbortSignal" }, "AbortSignal: aborts a request."),
  ...tool(9, "r7", "mcp__sentry__search_issues", { query: "timeout client" }, "3 results"),
  ...tool(10, "r8", "Agent", { description: "Check the calls to request()", prompt: "…" }, "No other call."),
  ...tool(11, "r9", "Bash", { command: "npm test", description: "Run the tests again" }, "✔ client (12 tests)\nℹ pass 12\nℹ fail 0"),
  said(12, "assistant", [{ type: "text", text: RESULT }], "end_turn")].join("\n")}\n`;
const richAsk = said(0, "user", "# Make the client reliable\n\nIn `src/api/client.js`:\n- read the timeout from the **settings**\n- retry once after a failure\n\nDon’t change the public API.");
export const journal = (done, stamp = done ? "2:2" : "1:1") => name === "journal-missing" ? "@@ missing\n"
  : name === "journal-rich" ? richJournal(stamp)
  : `@@ journal ${stamp} ${name === "journal-cut" ? 1 : 0}\n@@ meta\n${JSON.stringify({ description: "x", finished: done })}\n@@ head\n${brief}\n@@ tail\n${[...steps, ...(done ? over : [])].join("\n")}\n`;
const shownSub = name === "journal-run" ? "a1111111111111111" : "a5555555555555555";
const store = new Map([["layout", "cw-herdr"]]);
// Four groups; a space nobody knows any more in one of them.
if (/groups|quiet|drag|terminals|update/.test(name)) {
  const folded = name === "groups-folded" || /^terminals.*-folded$/.test(name) || name === "drag-folded" || name === "filter-groups";
  const group = (id, title, color, icon, spaces) => ({ id, name: title, color, icon, folded, spaces });
  store.set("clockworks.groups", name === "groups-broken" ? { groups: [null, 3, { id: 4 }, { id: "ok", name: 5, color: "pink", spaces: "x" }] } : { version: 1, groups: [
    group("projects", "Projects", "ansi4", "globe", ["storefront", "recipes", "board", "cards", "closed-long-ago", ...(name === "groups-machines" ? ["vps/web"] : [])]),
    group("garden", "Garden", "ansi2", "leaf", ["veggies"]),
    group("homelab", "Home", "ansi3", "server", ["scripts", "storage", "workshop"]),
    group("labs", "Labs", "ansi5", "flask", ["sandbox"]),
    ...(name === "groups-machines" ? [group("empty", "🧪 Empty", "ansi1", "case", [])] : []),
  ] });
  store.set("space.colors", Object.fromEntries(list.map((s, i) => [s.id, ["ansi6", "ansi3", "ansi4", "ansi5", "ansi2", "ansi1"][i % 6]])));
  store.set("clockworks.looks", { recipes: { icon: "beer" }, cards: { icon: "map", color: "ansi1" } });
}
if (name.startsWith("journal")) store.set("clockworks.journals", { "tab-notebook": { id: shownSub, address: "t1", title: name === "journal-run" ? "Inspect the backups" : "Repo status" } });
if (name === "read" || name === "journal-read") store.set("clockworks.read", { "t1:a5555555555555555": NOW });
export const journalText = part === "journal" && name !== "journal-wait" ? journal(name !== "journal-run") : null;
export const shared = key => store.get(key);
export const setShared = (key, value) => { store.set(key, value); return null; };
export const check = { on: true };
export const checking = () => check.on;
export const home = () => P;
export const appHome = () => `${P}/.config/herdr-app`;
export const run = (command, args) => { calls.push([command, args]); return null; };
export const setAgentOrder = order => { calls.push(["order", order]); return null; };
export const openOverlay = spec => { calls.push(["overlay", spec]); return "o1"; };
export const closeOverlay = () => null;
const machineList = { machines: name.endsWith("machines") && !name.startsWith("menu") ? [{ name: "vps", state: "connected", target: "vps" }, { name: "pi", state: "needs_login", target: "pi" }, { name: "old", state: "unreachable", why: 'a different core answers there ("x")', target: "old" }] : [] };
export const fixtureMachines = machineList.machines;
export const asked = [];
export const answers = {}, screens = []; // asks.sh's, and the screens read
export const hc = async args => {
  if (args?.[0] === "read") { screens.push(args[1]); return { code: 0, stdout: JSON.stringify({ text: answers[args[1]] ?? "" }), stderr: "" }; }
  if (args?.[0] !== "get") return { code: 0, stdout: JSON.stringify(machineList), stderr: "" };
  asked.push(args[1]);
  return { code: 0, stdout: JSON.stringify({ pid: 8, foreground: { pid: 9, argv: ["node", "server.js", "--key", SECRET] } }), stderr: "" };
};
// A new version seen, and how this one was installed.
if (name.startsWith("update")) store.set("clockworks.update", { version: name === "update-window-none" ? "1.0.0" : "1.1.0", at: NOW, fails: 0, skipped: name === "update-skipped" ? "1.1.0" : null });
export const installed = "1.0.0";
export const clone = { "update-window-clone": `${P}/herdr-layout`, "update-window-changes": `${P}/my work/it's here` }[name] ?? null;
export const cloneCheck = { "update-window-clone": 0, "update-window-changes": 12 }[name] ?? 10;
export const executed = [];
export const exec = async (command, args) => args?.[0]?.endsWith("/asks.sh") ? { code: 0, stdout: answers.asks ?? "", stderr: "" } : args?.[1] === "--check" ? (executed.push([command, ...args]), { code: cloneCheck, stdout: "", stderr: "" }) : ({ code: 1, stdout: "", stderr: "not a git repository" });
export const watchFolder = () => Object.assign(new Promise(() => {}), { cancel() {} });
export const quotaText = name === "noquota" ? null : JSON.stringify({
  version: 1, updated_at: Math.floor(min(1) / 1000),
  five_hour: { used_percentage: name === "highquota" ? 93.4 : 42, resets_at: Math.floor((name === "stale" ? min(5) : NOW + 164.5 * 60000) / 1000) },
  seven_day: { used_percentage: 78, resets_at: Math.floor((NOW + 3 * 86400000) / 1000) },
});
export const file = { settings: `{ "layouts": { "cw-herdr": { "check_updates": true } } }`, locked: false };
export const writeTextFile = async (path, text, expected) => { if (file.locked || expected !== file.settings) throw new Error("stale"); file.settings = text; return null; };
export const readTextFile = async path => path.endsWith("/settings.json") ? file.settings : path.endsWith("/VERSION") ? `${installed}\n` : path.endsWith("/clockworks-source") ? clone && `${clone}\n` : quotaText;
