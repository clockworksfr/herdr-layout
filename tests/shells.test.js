// Terminals without an agent: safe names, which ones are listed, what the person sees.
import test from "node:test";
import assert from "node:assert/strict";
import { commandLabel, folderLabel, isAtWork, isFreeShell, isQuestion, isServer, terminalsBySpace, terminalsMode } from "../mods/clockworks-side/shells.js";
import { byId, cx, ids, load, texts, walk } from "./stub.js";

globalThis.localStorage = (() => { let m = new Map(); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), clear: () => m.clear() }; })();
const show = async scenario => { localStorage.clear(); const { view, fixture } = await load(scenario); fixture.calls.length = 0; if (view.list) view.list.filter = fixture.filter; return { view, fixture, draw: () => view.render(), calls: () => fixture.calls.filter(([c]) => c !== "order") }; };
const said = el => texts(el).join(" | ");
const said1 = (el, id) => said(byId(el, id));
const everything = el => walk(el).flatMap(e => [...texts(e), ...Object.values(e.set)].map(String)).join("\n");

test("a command: the program and a known subcommand", () => {
  for (const [line, label] of [
    ["npm run dev", "npm run dev"], ["/usr/bin/npm run build:prod -- --watch", "npm run build:prod"], ["yarn dev", "yarn dev"], ["pnpm --filter web dev", "pnpm dev"],
    ["docker compose logs -f web", "docker compose logs"], ["docker compose -f dev.yml up", "docker compose up"], ["docker run -e A=b img", "docker run"],
    ["git -C /srv/x log", "git log"], ["cargo build --release", "cargo build"], ["make -C lib test", "make test"],
    ["node /x/node_modules/.bin/vite --port 1", "vite"], ["node /x/node_modules/vite/bin/vite.js build", "vite build"], ["node /usr/lib/node_modules/npm/bin/npm-cli.js run dev", "npm run dev"],
    ["node --inspect server.js", "node server.js"], ["python3 -m http.server 8000", "python3 http.server"], ["python manage.py runserver", "python manage.py runserver"],
    ["php artisan serve", "php artisan serve"], ["bash ./deploy.sh prod", "bash deploy.sh"], ["sudo systemctl restart nginx", "systemctl restart"], ["vim +3 ~/notes/todo.md", "vim todo.md"],
    ["tail -f /var/log/app.log", "tail app.log"], ["ssh me@vps", "ssh vps"], ["htop", "htop"], ["nginx: master process", "nginx"], ["-zsh", "zsh"], ["./server --port 3", "server"],
  ]) assert.equal(commandLabel(line.split(" ")), label, line);
  assert.equal(commandLabel(["npm run dev   "]), "npm run dev", "a whole command written over the name");
  for (const bad of [undefined, null, [], "npm run dev", [3], [""], [{}]]) assert.equal(commandLabel(bad), "");
});

test("a command: nothing that could be a secret", () => {
  const S = "hunter2", KEY = "sk-ant-abc123DEF456", HEX = "9f86d081884c7d659a2feaa0c55ad015";
  for (const argv of [
    ["mysql", "-uroot", `-p${S}`], ["mysql", "--password", S], ["psql", `postgres://me:${S}@db/x`], ["redis-cli", "-a", S], ["sshpass", "-p", S, "ssh", "vps"],
    ["env", `TOKEN=${S}`, "npm", "run", "dev"], [`TOKEN=${S}`, "npm"], ["curl", "-H", `Authorization: Bearer ${S}`, "https://x"], ["curl", "-u", `me:${S}`, "https://x"], ["vault", "login", S],
    ["docker", "login", "-u", "me", "-p", S], ["docker", "-H", S, "ps"], ["docker", `--token=${S}`, "ps"], ["kubectl", "--token", S, "get"], ["npm", "--otp", S, "publish"], ["npm", "run", "deploy", S], ["npm", "run", "--", S],
    ["git", "clone", `https://me:${S}@github.com/x/y`], ["git", "-c", `http.extraheader=${S}`, "push"], ["make", `PASSWORD=${S}`, "deploy"], ["make", "deploy", `K=${S}`], ["node", "-e", `login("${S}")`], ["node", "app.js", S],
    ["bash", "-c", `echo ${S}.sh`], ["zsh", "-ic", `export K=${S}`], ["python3", "-c", S], ["python3", "app.py", "--key", S], ["htpasswd", "-b", "f", "me", S], ["echo", S], ["sudo", "-u", S, "ls"], ["sudo", `K=${S}`, "ls"],
    [`npm run dev --token ${S}`], [`worker: ${S}`], ["just", KEY], ["make", HEX], ["npm", "run", HEX], ["ssh", KEY], ["ssh", "-i", S, "vps"], ["tail", "-f", `${HEX}.log`], [KEY], ["node", "/x/bin/tool", KEY, S], ["openssl", "enc", "-k", S], ["vim", "-c", `let p='${S}.txt'`],
  ]) {
    const label = commandLabel(argv);
    for (const secret of [S, KEY, HEX]) assert.ok(!label.includes(secret), `${argv.join(" ")} -> ${label}`);
  }
  assert.equal(commandLabel(["make", `TOKEN=${S}`, "deploy"]), "make deploy");
});

test("free shells, folders, unknown option values", () => {
  for (const argv of [["/bin/zsh"], ["-zsh"], ["bash", "-l"], ["fish", "--login"]]) assert.ok(isFreeShell(argv), argv.join(" "));
  for (const argv of [["bash", "x.sh"], ["zsh", "-c", "sleep 9"], ["node"], [], null]) assert.ok(!isFreeShell(argv));
  assert.deepEqual([["/h/p", "/h/p"], ["/h/p/a/b/c", "/h/p"], ["/h/other", "/h/p"], ["/h", "/h/p"], ["/", "/h/p"], [null, "/h/p"], ["/h/pq", "/h/p"], ["/h/p", null]].map(([c, f]) => folderLabel(c, f, "/h")), ["", "b/c", "other", "~", "/", "", "pq", "p"]);
  assert.deepEqual(["off", "running", "all", "ALL", "", null, undefined, true, 3].map(terminalsMode), ["off", "running", "all", "off", "off", "off", "off", "off", "off"]);
});

test("a terminal becomes an agent and back: always one row, in one place", () => {
  const base = { mode: "all", spaces: [{ id: "s", folder: "/p", tabs: [{ id: "tab" }] }], panes: [{ pane: "p", terminal: "t", tab: "tab", name: null, cwd: "/p", program: null }] };
  const at = (program, argv, listed = []) => { const e = terminalsBySpace({ ...base, listed: new Set(listed), terminals: [{ address: "t", state: "live", program, foreground: argv && { argv } }] }).get("s"); return e && [e.running.map(n => n.title), e.free.map(n => n.title)]; };
  const sh = { name: "zsh", shell: true }, claude = { name: "Claude Code", agent: true };
  assert.deepEqual(at(sh, ["zsh"]), [[], ["zsh"]]);
  assert.deepEqual(at(claude, ["claude", "--resume"]), [["Claude Code"], []], "starting: no status yet");
  assert.equal(at(claude, ["claude"], ["t"]), undefined, "an agent now");
  assert.deepEqual(at(sh, ["zsh"]), [[], ["zsh"]]);
  assert.deepEqual(at(sh, null), [[], ["zsh"]], "no command given");
  assert.deepEqual(at({ name: "node --token x", shell: false }, null), [["node"], []]);
  assert.deepEqual(at(null, null), [[], ["shell"]]);
});

test("at work: commands, not what waits for the person", () => {
  const busy = argv => isAtWork(commandLabel(argv), argv);
  for (const argv of [["yay", "-Syu"], ["sudo", "pacman", "-Syu"], ["bash", "x.sh"], ["zsh", "-c", "sleep 9"], ["python3", "train.py"], ["npm run dev"], ["make"]]) assert.ok(busy(argv), argv.join(" "));
  for (const argv of [["vim", "a.md"], ["sudo", "nano", "/etc/fstab"], ["less"], ["ssh", "vps"], ["htop"], ["python3"], ["node"]]) assert.ok(!busy(argv), argv.join(" "));
  assert.ok(isAtWork("yay", undefined) && !isAtWork("htop", undefined), "only the program is known");
});

const marked = (el, id) => walk(byId(el, id)).map(e => e.src).filter(Boolean).map(src => src.match(/(\w+)\.svg/)[1]);
const blinks = (el, id) => walk(byId(el, id)).some(e => e.set.loop);

test("a prompt: its cursor blinks at work, a dot for a server, still for the rest", async () => {
  const { fixture, draw } = await show("terminals-all:list"), el = draw();
  for (const id of ["s8", "sa", "sd", "se"]) assert.ok(blinks(el, `term-${id}`) && !byId(el, `server-${id}`), id);
  for (const id of ["s1", "s5", "s6"]) assert.ok(!blinks(el, `term-${id}`) && byId(el, `server-${id}`), id);
  for (const id of ["s7", "s9", "sb", "sf"]) assert.ok(!blinks(el, `term-${id}`) && !byId(el, `server-${id}`), id);
  assert.equal(ids(el, "space-terms-").length, 0, "open: the lines say it");
  localStorage.setItem("spaces.active", JSON.stringify(Object.fromEntries(fixture.spaces().map(s => [s.id, false]))));
  const folded = draw();
  assert.ok(blinks(folded, "space-terms-board") && !blinks(folded, "space-terms-notebook"));
  assert.ok(!byId(folded, "space-terms-veggies"), "a free shell isn't work");
});

test("a folded group says what its terminals are at", async () => {
  const el = (await show("terminals-folded:list")).draw();
  assert.deepEqual(ids(el, "group-terms-").sort(), ["group-terms-homelab", "group-terms-labs", "group-terms-projects"], "Garden has a free shell only");
  const ask = (await show("terminals-ask-folded:list")).draw();
  assert.deepEqual(marked(ask, "group-terms-projects"), ["prompt", "question"]);
});

test("servers, told by their command", () => {
  for (const l of ["npm run dev", "pnpm dev:web", "yarn start", "vite", "next dev", "docker compose up", "python3 http.server", "python manage.py runserver", "node server.js", "tail app.log", "php artisan serve"]) assert.ok(isServer(l), l);
  for (const l of ["npm run build", "npm test", "vite build", "docker compose build", "yay", "make", "python3 train.py", "cargo build", "next build"]) assert.ok(!isServer(l), l);
});

test("a question on screen, or not", () => {
  const read = ["Name of the project:", ":: Install? [Y/n]", "Overwrite x?", "==>", "[sudo] password for me:"];
  for (const s of read) assert.ok(isQuestion("read", `building\n${s}\n\n`), s);
  for (const s of ["", "building", "loaded 3 modules", "mysql>", "(gdb)"]) assert.ok(!isQuestion("read", s), s);
  for (const s of [":: Proc\u00e9der ? [O/n]", "Continue? (y/N)", "Are you sure (yes/no/[fingerprint])?", "Proceed [y/N]:", "Press Enter to continue...", "Press any key", "? Project name: \u203a",
    "? Pick one\n\u276f React\n  Vue", "\u25c6 Pick one\n\u2502 \u25cf Yes\n\u2502 \u25cb No\n\u2514"]) assert.ok(isQuestion("unsure", s), s);
  for (const s of ["Compiling (1/2)", "press h + enter to show help", "Name:", "done [src/lib]", "\u2714 Project name: x", "Press Enter to trigger a test run.", "\u276f", "Proceed? [Y/n] y\nresolving"]) assert.ok(!isQuestion("unsure", s), s);
  assert.ok(isQuestion("secret", "[sudo] Mot de passe :") && !isQuestion("secret", "working"));
  for (const how of ["busy", undefined, "x\u0000"]) assert.ok(how === "x\u0000" || !isQuestion(how, "Sure? [Y/n]"));
  const t0 = performance.now();
  for (const c of ["(y/", "press ", "[y/n", "? ", " "]) isQuestion("unsure", c.repeat(100000));
  assert.ok(performance.now() - t0 < 200, "hostile text: fast");
});

test("a terminal that waits: like an agent that does", async () => {
  const { view, draw, calls } = await show("terminals-ask:list"), el = draw(), plain = (await show("terminals-all:list")).draw();
  assert.equal(said1(el, "term-s8"), "make import | Needs you \u00b7 2m");
  assert.deepEqual(marked(el, "term-s8"), ["prompt", "question"]);
  const n = e => Number(texts(byId(e, "count-ask"))[0]);
  assert.equal(n(el), n(plain) + 1);
  byId(el, "ask-open-term-s8").on.on_click({}, cx);
  assert.deepEqual(calls().at(-1), ["pane.focus", { pane: "p-s8" }]);
  view.list.filter = "ask";
  assert.deepEqual(ids(draw(), "term-"), ["term-s8"], "the counter keeps it, and only it");
  view.list.filter = "run";
  assert.equal(ids(draw(), "term-").length, 0);
  const rail = (await show("terminals-ask-rail:list")).draw();
  assert.deepEqual(marked(rail, "rail-board").slice(-2), ["prompt", "question"]);
});

test("the screen is read only when a question is possible, and never kept", async () => {
  const { view, fixture, draw } = await show("terminals-all:list"), { prober } = view.list;
  draw();
  for (const [id, free] of [["s8", false], ["s7", true], ["s9", false]]) assert.equal(prober.watched.find(w => w.address === id).free, free, id);
  assert.ok(!prober.watched.some(w => w.address === "sf"), "an agent isn't looked at");
  Object.assign(fixture.answers, { asks: "s8 read\nsa busy\nsd unsure\ns7 unsure\ns9 unsure\n", s8: `token ${fixture.secret}\nSure?`, sd: "training" });
  assert.equal(await prober.refresh(), true);
  assert.deepEqual(fixture.screens.sort(), ["s8", "sd"], "not the busy one");
  assert.deepEqual(Object.keys(prober.asks), ["s8"]);
  const since = prober.asks.s8;
  await prober.refresh();
  assert.equal(prober.asks.s8, since, "the time doesn't restart");
  assert.ok(!JSON.stringify([prober.asks, prober.signature()]).includes(fixture.secret));
  fixture.answers.asks = "s8 busy\n";
  await prober.refresh();
  assert.deepEqual(prober.asks, {});
  fixture.asked.length = 0; // the next tests share this world
});

test("off: nothing, and nothing asked", async () => {
  const { view, fixture, draw } = await show("terminals-off:list");
  assert.equal(ids(draw(), "term").length, 0);
  await view.list.prober.refresh();
  assert.deepEqual(fixture.asked, []);
  const other = await show("full:list");
  assert.equal(ids(other.draw(), "term").length, 0);
});

test("running only: processes, no shell, never a secret", async () => {
  const { fixture, draw } = await show("terminals-running:list");
  const el = draw();
  assert.deepEqual(ids(el, "term"), ["term-s1", "term-s5", "term-s6", "term-s8", "term-s9", "term-sa", "term-se", "term-sf", "term-sd"].sort((a, b) => ids(el, "term").indexOf(a) - ids(el, "term").indexOf(b)));
  assert.equal(said1(el, "term-s1"), "npm run dev");
  assert.equal(said1(el, "term-s5"), "docker compose logs");
  assert.equal(said1(el, "term-s6"), "vite | apps/shop");
  assert.equal(said1(el, "term-s8"), "make import");
  assert.equal(said1(el, "term-s9"), "mysql");
  assert.equal(said1(el, "term-sa"), "Rates feed");
  assert.equal(said1(el, "term-sf"), "Claude Code");
  assert.ok(!everything(el).includes(fixture.secret), "tooltips and labels included");
});

test("all: free shells together, opened by a click that is remembered", async () => {
  const { draw } = await show("terminals-all:list");
  const el = draw();
  assert.equal(said1(el, "terms-notebook"), "3 shells");
  assert.equal(byId(el, "term-s2"), undefined);
  assert.equal(said1(el, "term-s7"), "zsh", "alone: no group");
  assert.deepEqual([said1(el, "term-sb"), said1(el, "term-sc")], ["Scratch", "zsh"], "a named one stands apart");
  for (const gone of ["sg", "sh", "si", "th"]) assert.equal(byId(el, `term-${gone}`), undefined, gone);
  assert.equal(ids(el, "row-sg").length, 1, "the helper is under its agent only");
  const order = walk(byId(el, "clockworks-tree")).map(e => e.set.id).filter(id => /^(space|row|term|terms)-(?!fold)/.test(id ?? ""));
  assert.ok(order.indexOf("term-s1") > order.indexOf("row-t2") && order.indexOf("terms-notebook") > order.indexOf("term-s1"));
  byId(el, "terms-notebook").on.on_click({}, cx);
  assert.deepEqual(ids(draw(), "term-").slice(0, 4).sort(), ["term-s1", "term-s2", "term-s3", "term-s4"]);
  assert.equal(said1(draw(), "term-s3"), "zsh | drafts");
  assert.equal(JSON.parse(localStorage.getItem("shells.open")).notebook, true);
});

test("free shells each on their line, when they aren't grouped", async () => {
  const el = (await show("terminals-apart:list")).draw();
  assert.equal(ids(el, "terms-").length, 0);
  assert.ok(["term-s2", "term-s3", "term-s4"].every(id => byId(el, id)));
});

test("a click goes to the pane, or peeks without one", async () => {
  const { draw, calls } = await show("terminals-all:list");
  byId(draw(), "term-s1").on.on_click({}, cx);
  byId(draw(), "term-sd").on.on_click({}, cx);
  assert.deepEqual(calls(), [["pane.focus", { pane: "p-s1" }], ["terminal.peek", { terminal: "sd" }]]);
});

test("counters, For you, agent order and groups don't know about them", async () => {
  const read = async s => { const { fixture, draw } = await show(s), el = draw(); return [["ask", "run", "mute", "done"].map(id => said1(el, `count-${id}`)), fixture.calls.find(([c]) => c === "order")[1], ids(el, "ask-"), ids(el, "done-"), ids(el, "group-").map(id => byId(el, id).set.tooltip)]; };
  const off = await read("terminals-off:list"), all = await read("terminals-all:list");
  assert.deepEqual(all, off);
});

test("a filter hides them, the rail doesn't show them", async () => {
  const { view, draw } = await show("filter-terminals:list");
  assert.equal(ids(draw(), "term").length, 0);
  assert.ok(ids(draw(), "row-").length);
  view.list.filter = null;
  assert.ok(ids(draw(), "term").length);
  assert.equal(ids((await show("terminals-rail:list")).draw(), "term").length, 0);
});

test("a folded space hides them, and one with only terminals can be folded", async () => {
  const { fixture, draw } = await show("terminals-all:list");
  byId(draw(), "space-fold-storefront").on.on_click({}, cx);
  assert.equal(byId(draw(), "term-s5"), undefined);
  assert.ok(!fixture.agents().some(a => a.space === "sandbox"));
  byId(draw(), "space-fold-sandbox").on.on_click({}, cx);
  assert.equal(byId(draw(), "term-sd"), undefined);
});

test("a command Herdr didn't give is asked once, only for a row on screen, and kept safe", async () => {
  const { view, fixture, draw } = await show("terminals-all:list"), { prober } = view.list;
  assert.equal(said1(draw(), "term-se"), "node");
  assert.equal(await prober.refresh(), true, "a redraw is due");
  assert.equal(said1(draw(), "term-se"), "node server.js");
  await prober.refresh();
  assert.deepEqual(fixture.asked, ["se", "se"], "its command, and once for all the pid it started with");
  assert.ok(!JSON.stringify(prober.commands).includes(fixture.secret));
  prober.commands.se.at -= 21000;
  await prober.refresh();
  assert.equal(fixture.asked.length, 3);
  byId(draw(), "space-fold-scripts").on.on_click({}, cx);
  draw(); await prober.refresh();
  assert.equal(fixture.asked.length, 3);
  assert.deepEqual(prober.commands, {}, "forgotten once off screen");
});

test("sudo: Herdr sees a free shell, the terminal says otherwise", async () => {
  for (const scenario of ["terminals-all:list", "terminals-running:list"]) {
    const { view, fixture, draw } = await show(scenario), { prober } = view.list;
    draw();
    Object.assign(fixture.answers, { asks: `s7 secret\tsudo\tpacman\t-S\t${fixture.secret}\n`, s7: "[sudo] password for me:" });
    assert.equal(await prober.refresh(), true);
    assert.match(said1(draw(), "term-s7"), /^pacman \| Needs you/, scenario);
    assert.ok(!everything(draw()).includes(fixture.secret) && !JSON.stringify(prober.hidden).includes(fixture.secret));
    fixture.answers.asks = "s7 unsure\tsudo\tpacman\t-S\n";
    fixture.answers.s7 = "downloading";
    await prober.refresh();
    assert.equal(said1(draw(), "term-s7"), "pacman");
    assert.ok(blinks(draw(), "term-s7"), "at work");
    fixture.answers.asks = "s7 secret\tsudo\tvim\tx\n"; fixture.answers.s7 = "Password:";
    await prober.refresh();
    assert.match(said1(draw(), "term-s7"), /^vim \| Needs you/, "an editor behind a password");
    fixture.answers.asks = "s7 unsure\n";
    await prober.refresh();
    assert.deepEqual([prober.asks, prober.hidden], [{}, {}], "back to the shell");
    fixture.asked.length = 0;
  }
});

test("another machine's terminals, with or without a pane", async () => {
  const { draw } = await show("terminals-machines:list"), el = draw();
  assert.equal(said1(el, "term-vps/s1"), "journalctl");
  assert.equal(said1(el, "term-vps/s2"), "zsh");
});

test("dragging over a terminal's row aims after its space", async () => {
  const { draw, calls } = await show("terminals-all:list");
  const move = (share = 0.2) => ({ pressed_button: "left", position: { x: 50, y: 50 }, local_position: { x: 50, y: 28 * share }, bounds: { width: 330, height: 28 } });
  const whole = () => byId(draw(), "clockworks-list").on;
  const boxOf = id => walk(draw()).filter(e => e.set.id?.startsWith("aim-") && byId(e, id)).at(-1);
  byId(draw(), "space-storefront").on["on_mouse_down:left"]({ position: { x: 0, y: 0 } }, cx);
  whole().on_window_mouse_move(move(), cx);
  assert.match(boxOf("term-s8").set.id, /^aim-board-\d+$/);
  boxOf("term-s8").on.on_mouse_move(move(), cx);
  const tree = walk(draw()).map(e => e.set.id);
  assert.ok(tree.indexOf("drop-line") > tree.indexOf("term-sa"), "the line is under the last terminal");
  whole()["on_window_mouse_up:left"]({}, cx);
  assert.deepEqual(calls(), [["space.move", { id: "storefront", index: 3 }]]);
});

test("the folder only when it says something new", () => {
  const H = "/h", sh = { shell: true, name: "zsh" };
  const at = (space, cwds, titleOf) => {
    const s = { id: "s", tabs: [{ id: "tab" }], ...space }, listed = new Set(["t0"]); // t0: the agent
    const panes = cwds.map((cwd, i) => ({ pane: `p${i}`, terminal: `t${i}`, tab: "tab", cwd, program: sh }));
    return (terminalsBySpace({ mode: "all", spaces: [s], panes, terminals: panes.map(p => ({ address: p.terminal, state: "live" })), listed, home: H, ...(titleOf && { titleOf }) }).get("s")?.free ?? []).map(n => n.folder);
  };
  assert.deepEqual(at({ name: "beer", folder: "" }, ["/h/dev/beer", "/h/dev/beer"]), [""], "made without a folder");
  assert.deepEqual(at({ name: "Beer", folder: "" }, ["/h", "/h/dev/beer"]), [""], "the space's own name");
  assert.deepEqual(at({ name: "Deploy", folder: "" }, ["/h", "/h/dev/deploy_vps"], () => ["Deploy", "deploy_vps", undefined]), [""], "in the title already");
  assert.deepEqual(at({ name: "x", folder: "" }, ["/h/a", "/h/b", "/h/b"]), ["b", "b"]);
  assert.deepEqual(at({ name: "x", folder: "/h/a" }, ["/h/z", "/h/a", "/h/a/web/api", "/h"]), ["", "web/api", "~"]);
  assert.deepEqual(at({ name: "x", folder: "" }, ["/h/a", "/h/a/web"]), ["web"], "under where the space is");
  assert.deepEqual(at({ name: "x", folder: "/h" }, ["/h/a", "/h/a/web"]), ["web"], "made at home");
});
