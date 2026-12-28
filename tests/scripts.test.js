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
  assert.match(readFileSync(at("layouts/clockworks.json"), "utf8"), /~\/\.claude-other\/quota\.json/);
  assert.ok(existsSync(at("mods/clockworks-side/main.js")) && !existsSync(at("clockworks-backups")));
  write(at("mods/clockworks-side/old.js"), "");
  const again = install();
  assert.equal(again.status, 0, again.stderr);
  assert.match(readFileSync(at("layouts/clockworks.json"), "utf8"), /~\/\.claude-other\/quota\.json/, "an update keeps the quota file");
  assert.ok(!existsSync(at("mods/clockworks-side/old.js")));
  assert.equal(install().status, 0);
  assert.equal(readdirSync(at("clockworks-backups")).length, 2, "one copy per update");
  assert.equal(readFileSync(at("shared.json"), "utf8"), shared);
  const remove = () => sh(join(clone, "uninstall.sh"), [app]);
  writeFileSync(at("shared.json"), '{ "layout": "clockworks" }');
  assert.equal(remove().status, 1);
  writeFileSync(at("shared.json"), shared);
  assert.equal(remove().status, 0);
  assert.deepEqual([readdirSync(at("layouts")), readdirSync(at("mods")).sort()], [[], ["changes", "files", "sheet-pane", "sheet-tabs", "workspace-chrome"]]);
});
