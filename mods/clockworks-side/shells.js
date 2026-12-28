// Terminals without an agent: which ones to list, under which space, and what to call them.
// Pure functions.

export const TERMINALS = ["off", "running", "all"];
export const terminalsMode = value => TERMINALS.includes(value) ? value : "off";

// ------------------------------------------------------------- commands
// A command line may hold a password anywhere, and nothing tells it from a word. So nothing is
// masked after the fact: only what is known to be harmless is shown. That is the program, and
// the subcommand of the programs listed here; every other argument stays out of sight.

const SHELLS = new Set(["sh", "bash", "zsh", "fish", "dash", "ksh", "mksh", "ash", "tcsh", "csh", "nu", "pwsh", "elvish", "xonsh"]);
const INTERPRETERS = new Set([...SHELLS, "node", "nodejs", "bun", "deno", "tsx", "ts-node", "python", "ruby", "perl", "php"]);
// They only start another program.
const WRAPPERS = new Set(["env", "sudo", "doas", "nohup", "time", "exec", "command", "setsid", "caffeinate"]);
// The first word after the program, or two when that word calls for another one.
const RUN = ["run", "run-script", "exec", "dlx", "x"];
const SUBCOMMANDS = {
  npm: RUN, pnpm: RUN, yarn: RUN, bun: RUN, deno: ["task"], uv: ["run"], poetry: ["run"], pipenv: ["run"], hatch: ["run"],
  npx: [], bunx: [], uvx: [], docker: ["compose"], podman: ["compose"], "docker-compose": [], "podman-compose": [],
  git: [], gh: [], cargo: [], go: [], make: [], just: [], task: [], gradle: [], gradlew: [], mvn: [], cmake: [], bazel: [], nix: [],
  kubectl: [], helm: [], terraform: [], tofu: [], ansible: [], systemctl: [], vercel: [], wrangler: [], supabase: [],
  rails: [], rake: [], bundle: ["exec"], composer: ["run", "run-script"], artisan: [], "manage.py": [], flask: [], dotnet: [], mix: [], flutter: [],
  vite: [], next: [], astro: [], nuxt: [], turbo: ["run"], nx: [], ng: [], hugo: [], jekyll: [],
};
// Options whose value comes before the subcommand. Any other option ends the reading.
const VALUED = {
  docker: ["-f", "--file", "-p", "--project-name", "--profile", "--env-file", "--project-directory", "--context", "-c"],
  git: ["-C"], make: ["-C", "-f"], npm: ["--prefix", "-w", "--workspace"], pnpm: ["-C", "--dir", "--filter", "-F"], yarn: ["--cwd"],
  kubectl: ["-n", "--namespace", "--context"], cargo: ["--manifest-path"], just: ["-f", "--justfile"], uv: ["--directory", "--project"],
};
VALUED.podman = VALUED["docker-compose"] = VALUED["podman-compose"] = VALUED.docker;
const FILES = new Set(["vim", "nvim", "vi", "view", "nano", "hx", "helix", "emacs", "micro", "less", "more", "tail", "bat"]);
const CODE = /\.(?:[mc]?[jt]sx?|py|rb|pl|php|sh|bash|zsh|fish)$/i;

const base = path => path.replace(/[\\/]+$/, "").split(/[\\/]/).pop();
// Letters and digits all mixed up, a long hexadecimal, a known prefix: a key, not a name.
export const looksSecret = word => /^(?:sk|pk|rk|gh[a-z]|github_pat|glpat|hvs|xox[a-z]|AKIA|eyJ)[-_A-Z0-9]/.test(word)
  || word.length > 40 || /^[0-9a-f-]{16,}$/i.test(word) || (word.length >= 12 && (word.match(/[a-z]\d|\d[a-z]/gi) ?? []).length >= 3);
const plain = word => /^[\w.][\w.:/-]*$/.test(word) && !word.includes("//") && !looksSecret(word);
const program = word => {
  const name = base(word).replace(/^-/, "").replace(/:$/, "").replace(/\.exe$/i, "");
  return /^[\w.+-]+$/.test(name) && !looksSecret(name) ? name : "";
};

function subcommand(name, args) {
  const words = [], more = SUBCOMMANDS[name], valued = VALUED[name] ?? [];
  let wanted = 1;
  for (let i = 0; i < args.length && words.length < wanted; i++) {
    const a = args[i];
    if (valued.includes(a)) i++;
    else if (/^--[\w-]+=/.test(a) || /^\w+=/.test(a)) continue;
    else if (!plain(a)) break; // another option, or something that is no name
    else if (words.push(a) === 1 && more.includes(a)) wanted = 2;
  }
  return words;
}

// "npm run dev", "docker compose logs", "python app.py", "vim notes.md"; "" when nothing is safe.
export function commandLabel(argv, depth = 0) {
  if (!Array.isArray(argv) || argv.some(a => typeof a !== "string") || !argv.length || depth > 4) return "";
  // Some programs write their whole command over their name.
  const [first, ...args] = argv.length === 1 ? argv[0].trim().split(/\s+/) : argv;
  const name = program(first), key = name.replace(/^(python|ruby|perl|php)[\d.]+$/, "$1");
  if (WRAPPERS.has(key)) {
    const at = args.findIndex(a => !/^\w+=/.test(a));
    return at >= 0 && !args[at].startsWith("-") && commandLabel(args.slice(at), depth + 1) || name;
  }
  if (Object.hasOwn(SUBCOMMANDS, key)) {
    const words = subcommand(key, args);
    if (words.length || !INTERPRETERS.has(key)) return [name, ...words].join(" ");
  }
  if (INTERPRETERS.has(key)) {
    for (let i = 0; i < args.length; i++) {
      if (/^(?:-m|--module)$/.test(args[i]) && key === "python") return [name, ...[args[i + 1] ?? ""].filter(m => /^[a-z_][\w.]*$/i.test(m) && !looksSecret(m))].join(" ");
      if (/^-(?:[a-z]*[cep]|-eval|-print|-command)$/i.test(args[i])) return name; // code, not a file
      const file = program(args[i]);
      if (args[i].startsWith("-") || !file) continue;
      // A tool installed as a script goes by its own name.
      if (/[\\/](?:bin|node_modules)[\\/]/.test(args[i])) return commandLabel([file.replace(/(?:-cli)?\.[mc]?js$/, ""), ...args.slice(i + 1)], depth + 1) || name;
      if (Object.hasOwn(SUBCOMMANDS, file)) return [name, file, ...subcommand(file, args.slice(i + 1))].join(" ");
      if (CODE.test(file)) return `${name} ${file}`;
    }
    return name;
  }
  if (key === "ssh" || key === "mosh") {
    const host = args[0]?.split("@").pop() ?? "";
    return !args[0]?.startsWith("-") && /^[\w.-]+$/.test(host) && !looksSecret(host) ? `${name} ${host}` : name;
  }
  if (FILES.has(key)) {
    const file = args.filter(a => !a.startsWith("-")).map(base).find(f => plain(f) && /\.[a-z]\w{0,7}$/i.test(f));
    return file ? `${name} ${file}` : name;
  }
  return name;
}

// A shell waiting for a command: no argument but those of a login shell.
export const isFreeShell = argv => Array.isArray(argv) && argv.length > 0 && SHELLS.has(program(String(argv[0])))
  && argv.slice(1).every(a => /^(?:-[il]+|--login|--interactive)$/.test(a));

// Programs that mostly wait for the person: open, but not at work.
const INTERACTIVE = new Set(["vim", "nvim", "vi", "view", "nano", "hx", "helix", "emacs", "micro", "less", "more", "man", "most",
  "ssh", "mosh", "tmux", "screen", "zellij", "top", "htop", "btop", "nvtop", "lazygit", "lazydocker", "tig", "k9s", "fzf",
  "ranger", "yazi", "nnn", "lf", "mc", "psql", "mysql", "mariadb", "sqlite3", "redis-cli", "mongosh", "ipython", "irb",
  "sudo", "doas", "su"]); // alone: a root shell

// Those that stay up: nothing to wait for. Read from the label only.
const SERVERS = [
  /^(?:npm|pnpm|yarn|bun|deno|turbo|nx|just|make|task|composer)(?: (?:run|run-script|task))? (?:dev|start|serve|watch|preview|storybook)(?:[:.-][\w:.-]*)?$/,
  /^(?:docker|podman)[ -]compose (?:up|logs|watch)$/, /^(?:vite|next|astro|nuxt|wrangler|vercel)(?: (?:dev|start|serve|preview))?$/,
  /^(?:ng|jekyll|hugo|artisan|php artisan) (?:serve|server)$/, /^rails (?:s|server)$/, /^flask run$/, /manage\.py runserver$/, /^cargo watch$/, /^kubectl port-forward$/,
  /^python[\d.]* (?:http\.server|uvicorn|gunicorn)$/, /^(?:nodemon|uvicorn|gunicorn|caddy|nginx|http-server|serve|webpack-dev-server|tail|journalctl|watch)\b/,
  /^(?:node|nodejs|bun|deno|tsx|ts-node|python[\d.]*|ruby|php) (?:server|serve|watch)\.\w+$/,
];
export const isServer = label => SERVERS.some(r => r.test(label));

// ----------------------------------------------------------- questions
// The end of a screen is read to tell a question, then forgotten: it is never shown nor kept.

const ANSWER = "(?:\\p{L}|yes|no|oui|non|ja|nein|s[i\\u00ed]|\\[?fingerprint\\]?)";
const CHOICE = new RegExp(`[\\[(<]\\s?${ANSWER}(?:\\s?[/|]\\s?${ANSWER})+\\s?[\\])>]\\s?[?:]?$`, "iu"); // "[Y/n]", "(yes/no)?"
const KEY = /\b(?:press|hit) \W?(?:enter|return|any key)\W?(?: to (?:continue|proceed|exit|quit|close|confirm))?\W*$/i;
const PICKED = /^\s*(?:│\s*)?[❯●◉›]\s/, ASKED = /^\s*[?◆]\s/;

// Which answers of asks.sh are worth reading the screen for. An editor or a pager shows any text:
// only a hidden password counts there. A remote shell may ask like a program here.
export const mayAsk = (how, label) => how === "secret" || Boolean(how) && how !== "busy" && (isAtWork(label) || /^(?:ssh|mosh)\b/.test(label));

// `how`: what asks.sh said. Only a program seen reading may ask in any words.
export function isQuestion(how, screen) {
  if (how === "busy" || !how) return false;
  const lines = String(screen ?? "").slice(-4000).split("\n").map(l => l.slice(-300).trimEnd()).filter(l => l.trim());
  const last = lines.at(-1) ?? "";
  if (how === "secret") return last.endsWith(":");
  if (CHOICE.test(last) || KEY.test(last) || /^\s*==>$/.test(last)) return true;
  if (how === "read") return /[?:\u203a\u00bb\]]$/.test(last);
  // A menu drawn by the program: its question, and the line it is on.
  const end = lines.slice(-14), asked = end.findLastIndex(l => ASKED.test(l));
  return asked >= 0 && (/[?:\u203a\u00bb\u2026]$/.test(last) && asked === end.length - 1 || end.slice(asked + 1).some(l => PICKED.test(l)));
}

// Something is being done: a build, a script, a server. `label`: from commandLabel, else the program's name.
export function isAtWork(label, argv) {
  const name = label.split(" ")[0].replace(/^(python|ruby|perl|php)[\d.]+$/, "$1");
  if (INTERACTIVE.has(name)) return false;
  // An interpreter without a file is a prompt.
  return !(argv?.length === 1 && !/\s/.test(argv[0].trim()) && INTERPRETERS.has(name));
}

// ----------------------------------------------------------------- list

// Under `folder`: what follows it. Elsewhere: the folder's own name. Same place: nothing.
export function folderLabel(cwd, folder, home) {
  if (!cwd || cwd === folder) return "";
  if (cwd === home) return "~";
  if (folder && folder !== "/" && folder !== home && cwd.startsWith(`${folder}/`)) return cwd.slice(folder.length + 1).split("/").slice(-2).join("/");
  return base(cwd) || "/";
}

// Map of space id -> { running, free }. `listed`: the addresses the tree already shows.
// `asks`: address -> since when it waits for an answer. `titleOf`: what a space's title already says.
// `hidden`: address -> label of a program Herdr doesn't see, sudo's. `watched` receives what the prober may look at. `commands`: address -> { program, label }, for those whose command had to be asked for.
export function terminalsBySpace({ mode, spaces, terminals, panes, listed, commands = {}, hidden = {}, asks = {}, watched = [], home = "", titleOf = s => [s.name] }) {
  const found = new Map();
  if (mode === "off") return found;
  const byTab = new Map(spaces.flatMap(s => (s.tabs ?? []).map(tab => [tab.id, s])));
  const byId = new Map(spaces.map(s => [s.id, s]));
  const paneOf = new Map(), rank = new Map();
  panes.forEach((p, i) => { if (p.terminal && !paneOf.has(p.terminal)) { paneOf.set(p.terminal, p); rank.set(p.terminal, i); } });
  const placed = new Map(); // space id -> [terminal, folder] of its panes
  for (const p of panes) {
    const id = p.terminal && p.cwd && byTab.get(p.tab)?.id;
    if (id) placed.set(id, [...(placed.get(id) ?? []), [p.terminal, p.cwd]]);
  }
  // Worth a word only when it isn't where the space is, nor what its title says. A space made
  // without a folder has an empty one: its first terminal tells where it is.
  const folderOf = (space, address, cwd) => {
    const mine = placed.get(space.id) ?? [], first = mine[0]?.[1], others = mine.filter(([a]) => a !== address);
    if (!cwd || cwd === space.folder || (cwd === first && mine.length > 1) || (others.length && others.every(([, c]) => c === cwd))) return "";
    const inside = [space.folder, first].find(f => f && f !== home && cwd.startsWith(`${f}/`));
    const label = folderLabel(cwd, inside ?? space.folder, home);
    return titleOf(space).some(said => said?.toLowerCase() === label.toLowerCase()) ? "" : label;
  };
  for (const t of terminals) {
    if (t.state !== "live" || listed.has(t.address)) continue;
    const pane = paneOf.get(t.address);
    // Started by another terminal and never given a pane: a helper, its parent's business.
    if (!pane && t.parent) continue;
    const machine = t.address.includes("/") ? `${t.address.split("/")[0]}/` : "";
    const space = pane ? byTab.get(pane.tab) : byId.get(`${machine}${t.labels?.["herdr.space"]}`);
    if (!space) continue;
    const p = pane?.program ?? t.program ?? null, argv = t.foreground?.argv;
    const unseen = machine ? null : hidden[t.address];
    const free = unseen ? false : argv?.length ? isFreeShell(argv) : p?.shell ?? true;
    if (!machine && !p?.agent) watched.push({ address: t.address, free: free || Boolean(unseen) });
    if (free && mode !== "all") continue;
    const own = pane?.name || t.name || "", known = commands[t.address];
    const process = program(String(p?.name ?? "").split(/\s+/)[0]);
    const label = unseen ? unseen : free ? process || "shell" : p?.agent ? p.name
      : (argv?.length ? commandLabel(argv) : known?.program === p?.name && known?.label) || process || "process";
    const cwd = pane?.cwd ?? t.cwd ?? null, busy = !free && !p?.agent && isAtWork(label, unseen ? null : argv);
    const since = !free && !machine && !p?.agent ? asks[t.address] ?? null : null;
    if (!found.has(space.id)) found.set(space.id, { running: [], free: [] });
    found.get(space.id)[free ? "free" : "running"].push({
      address: t.address, pane: pane?.pane ?? null, focused: Boolean(pane?.focused), title: own || label, label, named: Boolean(own), free, cwd,
      kind: since ? "ask" : free ? "free" : !busy ? "open" : isServer(label) ? "server" : "task", at: since,
      folder: folderOf(space, t.address, cwd), machine: machine && !space.machine ? machine.slice(0, -1) : "",
      program: p?.name ?? null, ask: !unseen && !free && !p?.agent && !argv?.length,
    });
  }
  const order = (a, b) => (rank.get(a.address) ?? panes.length) - (rank.get(b.address) ?? panes.length);
  for (const entry of found.values()) { entry.running.sort(order); entry.free.sort(order); }
  return found;
}

// What a folded space or group says of its terminals: the most pressing of "ask", "task", "server".
export const mostPressing = entries => ["ask", "task", "server"].find(kind => entries.some(e => e?.running.some(n => n.kind === kind))) ?? null;
