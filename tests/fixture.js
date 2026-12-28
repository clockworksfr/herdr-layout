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
  S("carnet", "Carnet", { active: name !== "resting" }), S("vitrine", "Vitrine"), S("board", "tableau-de-bord"), S("recettes", "recettes"),
  S("cartes", "jeu-de-cartes", { active: name === "resting" }), S("potager", "🍀 Potager"), S("stockage", "Stockage"), S("scripts", "Scripts"), S("atelier", "Atelier"), S("sable", "bac-a-sable"),
];
if (name.endsWith("machines")) list.push(S("vps/web", "web", { machine: "vps" }));
const agent = (address, space, title, status, since, extra = {}) => ({
  address, pane: `p-${address}`, space, space_name: space, tab: `tab-${space}`, tab_index: 1, tab_name: "1", status, since,
  app: "claude-code", program: claude, title, pane_name: null, seq: 1, pinned: false, focused: false, ...extra,
});
const A = list.length ? [
  agent("t1", "carnet", "✳ Refonte du site", "working", min(4), { focused: name !== "resting" }),
  agent("t2", "carnet", "✳ Alerte de sauvegarde", "idle", day(5), { pinned: name === "pinned" }),
  agent("t3", "vitrine", "✳ Formulaire de contact", name === "calm" ? "idle" : "blocked", name === "calm" ? day(1) : min(2)),
  agent("t4", "board", "✳ Import des relevés", "working", min(12)),
  agent("t5", "board", "✳ Graphiques du mois", "idle", day(5)),
  agent("t6", "recettes", "✳ Idées pour l’accueil", "done", min(8)),
  agent("t7", "cartes", "✳ Équilibrage des règles", "idle", day(4)),
  agent("t8", "potager", "✳ Mise à jour du contenu", "idle", day(3)),
  agent("t9", "stockage", "✳ Nettoyage des copies", "idle", null),
  agent("ta", "scripts", "✳ Raccourcis du menu", name === "many" ? "done" : "idle", day(2)),
  ...(name === "many" ? ["b", "c", "d", "e"].flatMap(x => [agent(`t${x}`, "stockage", `✳ Bloqué ${x}`, "blocked", min(9)), agent(`u${x}`, "stockage", `✳ Fini ${x}`, "done", min(30))]) : []),
  ...(name.endsWith("machines") ? [agent("vps/t1", "vps/web", "✳ Déploiement", "working", min(3))] : []),
] : [];
// Everything at rest but the first space, with long titles: what the list looks like most of the time.
const quiet = /^(quiet|drag)/.test(name);
if (quiet) A.forEach((a, i) => {
  if (a.space === "carnet") return;
  Object.assign(a, { status: "idle", since: a.since ?? day(9) }, i % 2 ? { title: `${a.title} et tout ce qui reste à vérifier avant la mise en ligne` } : {});
  a.since = Math.min(a.since, min(180 + i * 400));
});
const rec = (state, title) => ({ app: "claude-code", state, title });
const T = A.map(a => ({
  address: a.address, state: "live", parent: null, status: a.status, report: { app: "claude-code", state: a.status }, program: claude,
  labels: {}, foreground: { pid: 1 }, records: undefined, name: null, created_ms: NOW,
}));
const term = id => T.find(t => t.address === id) ?? {};
if (A.length && name !== "norecords") {
  term("t1").records = { a1111111111111111: rec("working", "Inspecter les sauvegardes"), a2222222222222222: rec("working", "Relire la maquette"), b33333333: rec("working", "Serveur de dev") };
  if (!quiet) term("t4").records = { a4444444444444444: rec("working", "Tester l’API sandbox") };
  if (!quiet) T.push({ address: "th", state: "live", parent: "t6", status: "working", report: { app: "codex", state: "working", msg: "Compile le projet" }, program: { ...claude, name: "Codex" }, name: "assistant hc run", status_ms: min(2), labels: {} });
}
term("t3").report = { app: "claude-code", state: "blocked", msg: "veut lancer « docker ps »" };

export const logs = {
  t1: { at: min(3), phase: "ended", activity: "Lance un sous-agent" },
  t4: { at: min(6), phase: "delegated", activity: "Lance un sous-agent" },
  "t1:a1111111111111111": { at: min(0), phase: "busy", activity: "Lit les journaux de la nuit" },
  "t1:a2222222222222222": { at: min(1), phase: "busy", activity: "Lit build.py" },
  "t4:a4444444444444444": { at: min(6), phase: "busy", activity: "Lance les tests" },
};
export const memory = A.length && name !== "norecords" ? {
  "t1:a5555555555555555": { address: "t1", id: "a5555555555555555", title: "Statut des dépôts", parent: null, state: "done", startedAt: min(4), goneAt: min(2), doneAt: min(2) },
  "t1:a1111111111111111": { startedAt: min(3) }, "t1:a2222222222222222": { startedAt: min(1) }, "t4:a4444444444444444": { startedAt: min(11) },
} : {};

export const theme = () => ({
  accent: "#a7b4c6", accent_foreground: "#17191d", ansi1: "#dc8c95", ansi2: "#a6bd91", ansi3: "#d8be87", ansi4: "#96b2d7", ansi5: "#b5a2ce", ansi6: "#8cbdc3",
  ansi10: "#bad5a2", ansi12: "#b0cbef", background: "#17191d", blocked: "#f0705f", border: "#ffffff18", chrome: "#101114", dim: "#696a6d", done: "#76a8ff",
  foreground: "#eeeeef", hover: "#ffffff0e", idle: "#696a6d", input: "#ffffff24", muted: "#98999b", popover: "#25272b", raised: "#2c2e31",
  selected: "#ffffff17", unknown: "#696a6d", working: "#e5c07b",
});
const width = name.endsWith("rail") ? 60 : name.endsWith("narrow") ? 200 : 330;
const menu = { "menu-space": { menu: "space", space: "carnet" }, "menu-machines": { menu: "machines" },
  "groups-menu": { menu: "space", space: "vitrine" }, "groups-menu-group": { menu: "space", space: "vitrine" },
  "groups-menu-color": { menu: "space", space: "vitrine" }, "groups-menu-icon": { menu: "space", space: "vitrine" },
  "groups-menu-head": { menu: "group", group: "projets" }, "groups-edit": { menu: "group-edit", group: "projets" },
  "groups-new": { menu: "group-edit", space: "carnet" }, "groups-gone": { menu: "group-edit", group: "nope" } }[name];
export const menuPart = /^groups-menu-(group|color|icon)$/.exec(name)?.[1] ?? null;
// A drag under way, as drag.js keeps it.
const held = (kind, id, over, y) => ({ on: true, pressed: { kind, id }, over, at: { x: 120, y, width: 330, height: 820 } });
export const dragging = {
  "drag-space": held("space", "board", { kind: "beside", id: "vitrine", after: false }, 372),
  "drag-folded": held("space", "carnet", { kind: "into", id: "maison", after: false }, 382),
  "drag-into": held("space", "carnet", { kind: "into", id: "jardin", after: false }, 630),
  "drag-out": held("space", "recettes", { kind: "out", after: false }, 770),
  "drag-group": held("group", "projets", { kind: "order", id: "maison", after: false }, 700),
}[name] ?? null;
export const filter = { "filter-ask": "ask", "filter-run": "run", "filter-groups": "ask" }[name] ?? null;
export const props = () => ({ part, overlay: "o1", ...(part === "journal" && { tab: "tab-carnet" }), ...menu });
export const layout = () => ({ id: "root", children: [{ id: "sidebar", size: { px: width } }] });
export const layoutOptions = () => ({
  activity_line: name !== "plain", helpers: name === "folded" ? "folded" : "show", space_marks: name.endsWith("letters") ? "letter" : "color", sidebar_button: "rail",
});
export const spaces = () => list;
export const agents = () => A;
export const terminals = () => T;
const panel = name.startsWith("journal") ? [{ pane: "p-journal", terminal: null, mod: "clockworks-side", tab: "tab-carnet", title: "clockworks-side", name: null, focused: false, zoomed: false }] : [];
export const panes = () => [...panel, ...A.map(a => ({ pane: a.pane, terminal: a.address, tab: a.tab, title: a.title, program: claude, cwd: `${P}/${a.space}`, focused: a.focused, status: a.status }))];
export const focused = () => null;
export const machines = () => [{ name: null, layout: "ready" }, ...(name.endsWith("machines") ? [{ name: "vps", layout: "ready" }] : [])];
export const screen = { visible: true, active: true };
export const window = () => ({ platform: "linux", titlebar: "none", buttons: true, ...screen });
export const updates = () => ({ app: { ready: null, available: null }, mode: "auto" });
export const keys = () => [{ section: "global", keys: "ctrl-shift-p", action: "app.palette" }];
export const settings = () => ({ zoom: 1 });
// A finished subagent, or one still running, as journal.sh prints it.
const said = (n, type, content, stop_reason) => JSON.stringify({ type, uuid: `u${n}`, timestamp: new Date(min(5) + n * 1000).toISOString(), message: { content, stop_reason } });
const asked = said(0, "user", "Vérifie que chaque sauvegarde de la nuit est complète.\n\n**Ne supprime rien.**");
const steps = [
  asked,
  said(1, "assistant", [{ type: "text", text: "Je regarde d’abord la liste des sauvegardes." }], "tool_use"),
  said(2, "assistant", [{ type: "tool_use", id: "c1", name: "Bash", input: { command: "ls -l /srv/backups", description: "Liste les sauvegardes" } }], "tool_use"),
  said(3, "user", [{ type: "tool_result", tool_use_id: "c1", content: "lundi.tar\nmardi.tar\nmercredi.tar\njeudi.tar\nvendredi.tar" }]),
  said(4, "assistant", [{ type: "tool_use", id: "c2", name: "Read", input: { file_path: "/srv/backups/logs/2026/12/nuit.log" } }], "tool_use"),
];
const over = [
  said(5, "user", [{ type: "tool_result", tool_use_id: "c2", is_error: true, content: "Fichier introuvable" }]),
  said(6, "assistant", [{ type: "text", text: "Les cinq sauvegardes sont là.\n\nLe journal de la nuit manque." }], "end_turn"),
];
// Every kind of tool, output and Markdown, some of it badly formed.
const tool = (n, id, tool, input, content, failed = false) => [said(n, "assistant", [{ type: "tool_use", id, name: tool, input }], "tool_use"),
  ...(content === null ? [] : [said(n, "user", [{ type: "tool_result", tool_use_id: id, is_error: failed, content }])])];
const RESULT = `## Bilan

Les **trois correctifs** sont en place, et \`npm test\` passe.

1. Le délai vient de \`settings.timeout\`, plus d’une constante.
2. Un échec est réessayé **deux fois** au plus.
   - la seconde attente est doublée
   - \`AbortError\` n’est jamais réessayé

| Fichier | Changement | Lignes |
|---|---|---:|
| \`src/api/client.js\` | Délai et nouvel essai | 24 |
| \`tests/client.test.js\` | Trois cas de plus | 41 |

> À relire : le délai par défaut passe de 10 à 30 s.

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

Voir [la doc](https://exemple.fr/doc) et ![schéma](https://exemple.fr/x.png). Un ** isolé et un \` seul restent tels quels.`;
const richJournal = stamp => `@@ journal ${stamp} 0\n@@ meta\n${JSON.stringify({ description: "x", finished: true })}\n@@ head\n${richAsk}\n@@ tail\n${[richAsk,
  said(1, "assistant", [{ type: "text", text: "Je commence par **lire le client**, puis je cherche qui appelle `request()`." }], "tool_use"),
  ...tool(2, "r1", "Read", { file_path: `${P}/app/src/api/client.js` }, "1  import { settings } from \"../settings.js\";\n2  const TIMEOUT = 10000; // error after this"),
  ...tool(3, "r2", "Grep", { pattern: "request\\(", path: `${P}/app/src` }, "src/api/client.js:12:export function request(url) {\nsrc/pages/home.js:40:  request(\"/me\")"),
  ...tool(4, "r3", "Edit", { file_path: `${P}/app/src/api/client.js` }, "Le fichier a été modifié."),
  ...tool(5, "r4", "Bash", { command: "cd app && git diff --stat | cat; git diff src/api/client.js", description: "Relit les changements" }, "diff --git a/src/api/client.js b/src/api/client.js\n@@ -1,4 +1,4 @@\n-const TIMEOUT = 10000;\n+const TIMEOUT = settings.timeout;"),
  ...tool(6, "r5", "Bash", { command: "NODE_ENV=test npm test -- --grep 'client' > /tmp/out.log" }, "✖ client : délai dépassé\nTests: 1 failed, 11 passed\nvoir /tmp/out.log", true),
  said(7, "user", "Garde aussi l’ancien nom de l’option, `delay`."),
  ...tool(8, "r6", "WebFetch", { url: "https://developer.mozilla.org/fr/docs/Web/API/AbortSignal" }, "AbortSignal : interrompt une requête."),
  ...tool(9, "r7", "mcp__sentry__search_issues", { query: "timeout client" }, "3 résultats"),
  ...tool(10, "r8", "Agent", { description: "Vérifier les appels de request()", prompt: "…" }, "Aucun autre appel."),
  ...tool(11, "r9", "Bash", { command: "npm test", description: "Relance les tests" }, "✔ client (12 tests)\nℹ pass 12\nℹ fail 0"),
  said(12, "assistant", [{ type: "text", text: RESULT }], "end_turn")].join("\n")}\n`;
const richAsk = said(0, "user", "# Fiabiliser le client\n\nDans `src/api/client.js` :\n- lire le délai dans les **réglages**\n- réessayer une fois en cas d’échec\n\nNe change pas l’API publique.");
export const journal = (done, stamp = done ? "2:2" : "1:1") => name === "journal-missing" ? "@@ missing\n"
  : name === "journal-rich" ? richJournal(stamp)
  : `@@ journal ${stamp} ${name === "journal-cut" ? 1 : 0}\n@@ meta\n${JSON.stringify({ description: "x", finished: done })}\n@@ head\n${asked}\n@@ tail\n${[...steps, ...(done ? over : [])].join("\n")}\n`;
const shownSub = name === "journal-run" ? "a1111111111111111" : "a5555555555555555";
const store = new Map([["layout", "clockworks"]]);
// Four groups; a space nobody knows any more in one of them.
if (/groups|quiet|drag/.test(name)) {
  const folded = name === "groups-folded" || name === "drag-folded" || name === "filter-groups";
  const group = (id, title, color, icon, spaces) => ({ id, name: title, color, icon, folded, spaces });
  store.set("clockworks.groups", name === "groups-broken" ? { groups: [null, 3, { id: 4 }, { id: "ok", name: 5, color: "pink", spaces: "x" }] } : { version: 1, groups: [
    group("projets", "Projets", "ansi4", "globe", ["vitrine", "recettes", "board", "cartes", "closed-long-ago", ...(name === "groups-machines" ? ["vps/web"] : [])]),
    group("jardin", "Jardin", "ansi2", "leaf", ["potager"]),
    group("maison", "Maison", "ansi3", "server", ["scripts", "stockage", "atelier"]),
    group("essais", "Essais", "ansi5", "flask", ["sable"]),
    ...(name === "groups-machines" ? [group("empty", "🧪 Vide", "ansi1", "case", [])] : []),
  ] });
  store.set("space.colors", Object.fromEntries(list.map((s, i) => [s.id, ["ansi6", "ansi3", "ansi4", "ansi5", "ansi2", "ansi1"][i % 6]])));
  store.set("clockworks.looks", { recettes: { icon: "beer" }, cartes: { icon: "map", color: "ansi1" } });
}
if (name.startsWith("journal")) store.set("clockworks.journals", { "tab-carnet": { id: shownSub, address: "t1", title: name === "journal-run" ? "Inspecter les sauvegardes" : "Statut des dépôts" } });
if (name === "read" || name === "journal-read") store.set("clockworks.read", { "t1:a5555555555555555": NOW });
export const journalText = part === "journal" && name !== "journal-wait" ? journal(name !== "journal-run") : null;
export const shared = key => store.get(key);
export const setShared = (key, value) => { store.set(key, value); return null; };
export const checking = () => true;
export const home = () => P;
export const appHome = () => `${P}/.config/herdr-app`;
export const run = (command, args) => { calls.push([command, args]); return null; };
export const setAgentOrder = order => { calls.push(["order", order]); return null; };
export const openOverlay = spec => { calls.push(["overlay", spec]); return "o1"; };
export const closeOverlay = () => null;
const machineList = { machines: name.endsWith("machines") && !name.startsWith("menu") ? [{ name: "vps", state: "connected", target: "vps" }, { name: "pi", state: "needs_login", target: "pi" }, { name: "old", state: "unreachable", why: 'a different core answers there ("x")', target: "old" }] : [] };
export const fixtureMachines = machineList.machines;
export const hc = async () => ({ code: 0, stdout: JSON.stringify(machineList), stderr: "" });
export const exec = async () => ({ code: 1, stdout: "", stderr: "not a git repository" });
export const watchFolder = () => Object.assign(new Promise(() => {}), { cancel() {} });
export const quotaText = name === "noquota" ? null : JSON.stringify({
  version: 1, updated_at: Math.floor(min(1) / 1000),
  five_hour: { used_percentage: name === "highquota" ? 93.4 : 42, resets_at: Math.floor((name === "stale" ? min(5) : NOW + 164.5 * 60000) / 1000) },
  seven_day: { used_percentage: 78, resets_at: Math.floor((NOW + 3 * 86400000) / 1000) },
});
export const readTextFile = async () => quotaText;
