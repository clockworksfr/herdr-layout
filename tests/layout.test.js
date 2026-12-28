// `herdr-app check` doesn't read layouts: this compares ours with the shipped one it comes from.
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { homedir } from "node:os";

const layout = JSON.parse(readFileSync(new URL("../layouts/cw-herdr.json", import.meta.url), "utf8"));
const walk = n => [n, ...(n.children ?? []).flatMap(walk)];
const shippedPath = `${process.env.HERDR_APP_HOME ?? `${homedir()}/.config/herdr-app`}/layouts/main.json`;

test("node ids are unique, and those the shipped tab bar looks for are there", () => {
  const ids = walk(layout).map(n => n.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const id of ["sidebar", "sheet-left-margin", "panel", "panel-body", "files", "changes", "main", "sheet"]) assert.ok(ids.includes(id), id);
});

test("options follow the guide's rules and only patch nodes that exist", () => {
  const ids = new Set(walk(layout).map(n => n.id));
  for (const [key, o] of Object.entries(layout.options)) {
    assert.match(key, /^[a-z_][a-z0-9_]*$/);
    assert.ok(o.label);
    if (o.kind === "switch") assert.equal(typeof o.default, "boolean");
    else assert.ok(o.choices.some(c => c.value === o.default));
    for (const patch of Object.values(o.set ?? {})) for (const id of Object.keys(patch)) assert.ok(ids.has(id), id);
  }
});

test("outside the sidebar, nothing differs from the shipped layout", { skip: !existsSync(shippedPath) }, () => {
  const shipped = JSON.parse(readFileSync(shippedPath, "utf8"));
  assert.deepEqual(layout.children[1], shipped.children[1]);
  assert.deepEqual(layout.options.pane_gaps.choices.map(c => c.value), shipped.options.pane_gaps.choices.map(c => c.value));
  assert.deepEqual(layout.options.pane_gaps.set, shipped.options.pane_gaps.set);
});

test("every picture the mod names exists", { skip: !existsSync(shippedPath) }, () => {
  const mod = new URL("../mods/clockworks-side/", import.meta.url), chrome = new URL("../mods/workspace-chrome/", `file://${shippedPath}`);
  const code = readdirSync(mod).filter(f => f.endsWith(".js")).map(f => readFileSync(new URL(f, mod), "utf8")).join("\n");
  for (const [, name] of code.matchAll(/mods\/workspace-chrome\/([a-z-]+)\.svg/g)) assert.ok(existsSync(new URL(`${name}.svg`, chrome)), name);
  for (const state of ["ask", "mute", "done", "idle", "prompt", "cursor", "question"]) assert.ok(existsSync(new URL(`icons/${state}.svg`, mod)), state);
});
