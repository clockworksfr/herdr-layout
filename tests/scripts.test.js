// The shell scripts, run for real in throwaway folders: never the person's own.
import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { readQuota } from "../mods/clockworks-side/logic.js";

const root = fileURLToPath(new URL("..", import.meta.url));
const temp = t => { const dir = mkdtempSync(join(tmpdir(), "clockworks test ")); t.after(() => rmSync(dir, { recursive: true, force: true })); return dir; };
const sh = (script, args = [], { env = {}, input = "" } = {}) => {
  const { HERDR_APP_HOME, QUOTA, CLAUDE_CONFIG_DIR, ...rest } = process.env;
  return spawnSync("sh", [script, ...args], { encoding: "utf8", input, env: { ...rest, ...env } });
};
const write = (path, text) => { mkdirSync(join(path, ".."), { recursive: true }); writeFileSync(path, text); };

test("quota.sh: keeps the latest limits, whatever it is given", { skip: spawnSync("jq", ["--version"]).status !== 0 }, t => {
  const dir = temp(t), file = join(dir, "quota.json"), env = { CLAUDE_CONFIG_DIR: dir }, script = `${root}/mods/clockworks-side/quota.sh`;
  const later = Math.floor(Date.now() / 1000) + 7200;
  const send = (used, resets_at = later) => {
    const r = sh(script, [], { env, input: JSON.stringify({ model: {}, rate_limits: { five_hour: { used_percentage: used, resets_at }, seven_day: { used_percentage: 12.5, resets_at: later + 9e5 } } }) });
    assert.deepEqual([r.status, r.stdout, r.stderr], [0, "", ""]);
    return JSON.parse(readFileSync(file, "utf8"));
  };
  assert.equal(send(40).five_hour.used_percentage, 40);
  assert.equal(readQuota(readFileSync(file, "utf8"), Date.now()).fiveHour.percent, 40);
  assert.equal(send(30).five_hour.used_percentage, 40, "an older session says less");
  assert.equal(send(3, later + 18000).five_hour.used_percentage, 3, "a new window");
  const before = readFileSync(file, "utf8");
  for (const input of ["", "nope", "{}", '{"rate_limits":null}']) assert.equal(sh(script, [], { env, input }).status, 0);
  assert.equal(readFileSync(file, "utf8"), before);
  writeFileSync(file, "unreadable");
  assert.equal(send(50).five_hour.used_percentage, 50);
  assert.deepEqual(readdirSync(dir), ["quota.json"], "no temporary file left");
  assert.equal(sh(script, [], { env: { CLAUDE_CONFIG_DIR: join(dir, "absent") }, input: "{}" }).status, 0);
});

test("the quota file written before quota.sh existed still reads", () => {
  const now = Date.now(), at = Math.floor(now / 1000);
  const q = readQuota(JSON.stringify({ version: 1, five_hour: { used_percentage: 9, resets_at: at + 240 }, seven_day: { used_percentage: 9, resets_at: at + 4e5 }, updated_at: at }), now);
  assert.deepEqual([q.known, q.fiveHour.percent, q.sevenDay.percent], [true, 9, 9]);
});

test("asks.sh: silent about what it can't see", () => {
  const run = (...args) => sh(`${root}/mods/clockworks-side/asks.sh`, args);
  for (const args of [[], ["t1"], ["t1", "abc"], ["t1", "999999999"], ["t1", "1"], ["t1", "$(id)"]]) {
    const r = run(...args);
    assert.deepEqual([r.status, r.stdout, r.stderr], [0, "", ""], args.join(" "));
  }
});

// macOS's stat, played by GNU's: `-c` refused, `-f` with its own letters.
test("probe.sh and journal.sh read the same with macOS's stat", { skip: spawnSync("stat", ["-c", "%s", "/"]).status !== 0 }, t => {
  const home = temp(t), id = "a0123456789abcdef", bin = join(home, "bin"), log = join(home, ".claude/projects/-p/s1.jsonl");
  write(join(home, ".claude/sessions/42.json"), '{"sessionId":"s1"}');
  write(log, '{"type":"user","message":{"content":"x"}}\n');
  write(join(home, `.claude/projects/-p/s1/subagents/agent-${id}.jsonl`), '{"type":"user","message":{"content":"go"}}\n');
  write(join(home, `.claude/projects/-p/s1/subagents/agent-${id}.meta.json`), '{"description":"d"}');
  const real = spawnSync("sh", ["-c", "command -v stat"], { encoding: "utf8" }).stdout.trim();
  write(join(bin, "stat"), `#!/bin/sh\n[ "$1" = -f ] || exit 1\nf=$(printf '%s' "$2" | sed 's/%m/%Y/;s/%B/%W/;s/%z/%s/')\nshift 2\nexec ${real} -c "$f" "$@"\n`);
  chmodSync(join(bin, "stat"), 0o755);
  for (const [script, args] of [["probe.sh", ["1000", "t1", "42", id]], ["journal.sh", [id, "-"]]]) {
    const run = PATH => sh(`${root}/mods/clockworks-side/${script}`, args, { env: { HOME: home, PATH } });
    const gnu = run(process.env.PATH), mac = run(`${bin}:${process.env.PATH}`);
    assert.match(gnu.stdout, /@@ \w+ .*\d/);
    assert.deepEqual([mac.status, mac.stdout, mac.stderr], [gnu.status, gnu.stdout, gnu.stderr], script);
  }
});

test("install, update, uninstall, from a path with a space", t => {
  const dir = temp(t), clone = join(dir, "my clone"), app = join(dir, "herdr app"), at = p => join(app, p);
  cpSync(root, clone, { recursive: true, filter: p => !/[\\/](\.git|node_modules|design)$/.test(p) });
  const install = (env = {}) => sh(join(clone, "install.sh"), [], { env: { HERDR_APP_HOME: app, ...env } });
  assert.equal(install().status, 1);
  assert.match(install().stderr, /Not a Herdr folder/);
  for (const mod of ["sheet-tabs", "sheet-pane", "files", "changes"]) mkdirSync(at(`mods/${mod}`), { recursive: true });
  mkdirSync(at("layouts"));
  assert.match(install().stderr, /"workspace-chrome" is missing/);
  assert.ok(!existsSync(at("mods/clockworks-side")));
  mkdirSync(at("mods/workspace-chrome"));
  const shared = '{"layout":"main","clockworks.groups":{"version":1,"groups":[]}}';
  writeFileSync(at("shared.json"), shared);
  const first = install({ QUOTA: "~/.claude-other/quota.json" });
  assert.equal(first.status, 0, first.stderr);
  assert.match(readFileSync(at("layouts/cw-herdr.json"), "utf8"), /~\/\.claude-other\/quota\.json/);
  assert.ok(!existsSync(at("clockworks-source")), "not a clone: nothing to remember");
  mkdirSync(join(clone, ".git"));
  assert.ok(existsSync(at("mods/clockworks-side/main.js")) && !existsSync(at("clockworks-backups")));
  write(at("mods/clockworks-side/old.js"), "");
  const again = install();
  assert.equal(again.status, 0, again.stderr);
  assert.match(readFileSync(at("layouts/cw-herdr.json"), "utf8"), /~\/\.claude-other\/quota\.json/, "an update keeps the quota file");
  assert.ok(!existsSync(at("mods/clockworks-side/old.js")));
  assert.equal(install().status, 0);
  assert.equal(readdirSync(at("clockworks-backups")).length, 2, "one copy per update");
  assert.equal(readFileSync(at("shared.json"), "utf8"), shared);
  assert.equal(readFileSync(at("clockworks-source"), "utf8"), `${clone}\n`);
  const remove = () => sh(join(clone, "uninstall.sh"), [app]);
  writeFileSync(at("shared.json"), '{ "layout": "cw-herdr" }');
  assert.equal(remove().status, 1);
  writeFileSync(at("shared.json"), shared);
  assert.equal(remove().status, 0);
  assert.ok(!existsSync(at("clockworks-source")));
  assert.deepEqual([readdirSync(at("layouts")), readdirSync(at("mods")).sort()], [[], ["changes", "files", "sheet-pane", "sheet-tabs", "workspace-chrome"]]);
});

// GitHub played by a local bare repository: `git config url.<local>.insteadOf` would show through
// `remote get-url`, so a stand-in `git` answers that one question and sends `pull` to the local one.
const REAL_GIT = spawnSync("sh", ["-c", "command -v git"], { encoding: "utf8" }).stdout.trim();
test("update.sh: a clean clone, and everything that makes it stop", { skip: !REAL_GIT }, t => {
  const dir = temp(t), bare = join(dir, "github.git"), dev = join(dir, "dev"), clone = join(dir, "my clone"), app = join(dir, "herdr app"), bin = join(dir, "bin");
  const env = { HOME: dir, PATH: `${bin}:${process.env.PATH}`, GIT_CONFIG_NOSYSTEM: "1", GIT_AUTHOR_NAME: "a", GIT_AUTHOR_EMAIL: "a@x", GIT_COMMITTER_NAME: "a", GIT_COMMITTER_EMAIL: "a@x", GIT_ALLOW_PROTOCOL: "file" };
  const git = (where, ...args) => { const r = spawnSync(REAL_GIT, ["-C", where, ...args], { encoding: "utf8", env: { ...process.env, ...env } }); assert.equal(r.status, 0, `${args.join(" ")}: ${r.stderr}`); return r.stdout.trim(); };
  const script = `${root}/mods/clockworks-side/update.sh`;
  let origin = "https://github.com/clockworksfr/herdr-layout.git";
  const as = url => { origin = url; writeFileSync(join(bin, "origin"), url); };
  write(join(bin, "git"), `#!/bin/sh\ncase " $* " in *" remote get-url origin "*) cat "${bin}/origin"; exit ;; *" pull "*) printf '%s\\n' "$*" >> "${bin}/pulls" ;; esac\nexec ${REAL_GIT} "$@"\n`);
  write(join(bin, "ssh"), `#!/bin/sh\n[ "$1" = -G ] || exit 1\ncase $2 in github-work) echo "hostname github.com" ;; *) echo "hostname $2" ;; esac\n`);
  for (const f of ["git", "ssh"]) chmodSync(join(bin, f), 0o755);
  as(origin);
  cpSync(root, dev, { recursive: true, filter: p => !/[\\/](\.git|node_modules|design|\.codegraph)$/.test(p) });
  writeFileSync(join(dev, "mods/clockworks-side/VERSION"), "1.0.0\n"); // whatever this repository is at
  git(dir, "init", "-q", "--bare", "-b", "main", bare); git(dev, "init", "-q", "-b", "main"); git(dev, "add", "-A"); git(dev, "commit", "-qm", "1");
  git(dev, "push", "-q", bare, "main"); git(dir, "clone", "-q", bare, clone);
  for (const mod of ["sheet-tabs", "sheet-pane", "files", "changes", "workspace-chrome"]) mkdirSync(join(app, "mods", mod), { recursive: true });
  mkdirSync(join(app, "layouts"));
  const check = (where = clone) => sh(script, ["--check", where], { env }).status;
  const update = () => { const r = sh(script, [clone, app], { env }); return [r.status, r.stdout + r.stderr]; };
  const installed = () => { try { return readFileSync(join(app, "mods/clockworks-side/VERSION"), "utf8").trim(); } catch { return null; } };
  const release = v => { writeFileSync(join(dev, "mods/clockworks-side/VERSION"), `${v}\n`); git(dev, "commit", "-qam", v); git(dev, "push", "-q", bare, "main"); };

  assert.equal(sh(join(clone, "install.sh"), [app], { env: { ...env, QUOTA: "~/.claude-other/quota.json" } }).status, 0);
  release("1.1.0");
  assert.equal(check(), 0);
  // From the installed copy, which the update replaces while it runs.
  const running = sh(join(app, "mods/clockworks-side/update.sh"), [clone, app], { env });
  assert.equal(running.status, 0, running.stdout + running.stderr);
  assert.match(running.stdout, /cw-herdr 1\.1\.0 is installed\.\s*$/);
  assert.equal(installed(), "1.1.0");
  assert.match(readFileSync(join(app, "layouts/cw-herdr.json"), "utf8"), /claude-other\/quota\.json/);
  assert.match(readFileSync(join(bin, "pulls"), "utf8"), /^-C .*my clone pull --ff-only origin main\n$/);
  assert.equal(readFileSync(join(app, "clockworks-source"), "utf8").trim(), clone);

  release("1.2.0");
  const refused = (code, message) => {
    const head = git(clone, "rev-parse", "HEAD"), status = git(clone, "status", "--porcelain");
    assert.equal(check(), code);
    const [got, out] = update();
    assert.equal(got, code, out); assert.match(out, message); assert.match(out, /Nothing was changed/);
    assert.deepEqual([git(clone, "rev-parse", "HEAD"), git(clone, "status", "--porcelain"), installed()], [head, status, "1.1.0"]);
  };
  writeFileSync(join(clone, "README.md"), "mine"); refused(12, /local changes[^]*README\.md/); git(clone, "checkout", "-q", "README.md");
  writeFileSync(join(clone, "notes.txt"), "mine"); refused(12, /notes\.txt/); rmSync(join(clone, "notes.txt"));
  git(clone, "switch", "-qc", "try"); refused(11, /on "try", not on main/); git(clone, "switch", "-q", "main");
  for (const url of ["https://github.com/someone/herdr-layout.git", "https://evil.example/clockworksfr/herdr-layout.git", "https://github.com.evil.example/clockworksfr/herdr-layout", "git@evil.example:clockworksfr/herdr-layout.git", "git@-oProxyCommand=x:clockworksfr/herdr-layout", "git@github.com:other/clockworksfr/herdr-layout.git", "file:///clockworksfr/herdr-layout", "http://github.com/clockworksfr/herdr-layout.git", "/x/clockworksfr/herdr-layout", ""]) { as(url); assert.equal(check(), 10, url); }
  refused(10, /Not a clone of github\.com\/clockworksfr\/herdr-layout/);
  for (const url of ["https://github.com/clockworksfr/herdr-layout", "git@github.com:clockworksfr/herdr-layout.git", "ssh://git@github.com/clockworksfr/herdr-layout.git", "ssh://git@ssh.github.com:443/clockworksfr/herdr-layout.git", "git@github-work:clockworksfr/herdr-layout.git"]) { as(url); assert.equal(check(), 0, url); }
  assert.deepEqual([check(join(dir, "absent")), check(dir), check(join(clone, "mods")), check("")], [10, 10, 10, 10]);

  // Commits of one's own, and others upstream.
  git(clone, "commit", "-q", "--allow-empty", "-m", "mine");
  const head = git(clone, "rev-parse", "HEAD"), [code, out] = update();
  assert.equal(code, 1); assert.match(out, /Nothing was installed/);
  assert.deepEqual([git(clone, "rev-parse", "HEAD"), git(clone, "status", "--porcelain"), installed()], [head, "", "1.1.0"]);
  const text = readFileSync(script, "utf8").replace(/^\s*#.*$/gm, "");
  assert.doesNotMatch(text, /\b(reset|stash|checkout|switch|clean|eval|rm)\b/);
});
