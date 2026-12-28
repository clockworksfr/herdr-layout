// The journal's text made readable: Markdown, code, commands, outputs. Every text is invented.
import test from "node:test";
import assert from "node:assert/strict";
import * as R from "../mods/clockworks-side/rich.js";

const show = pieces => pieces.map(({ t, s }) => s ? `<${s}:${t}>` : t).join("");
const md = text => R.markdown(text).map(b => b.type === "code" ? `code(${b.lang})${b.lines.map(show).join("/")}`
  : b.type === "table" ? `table ${b.rows.map(r => r.map(show).join(",")).join("/")}` : `${b.type}${b.spans ? ` ${show(b.spans)}` : ""}`);
const raw = pieces => pieces.map(p => p.t).join("");

test("inline: bold and code; an open mark stays as written", () => {
  assert.equal(show(R.inline("a **bold**, some `code` and ``a`b``.")), "a <bold:bold>, some <code:code> and <code:a`b>.");
  for (const same of ["one ** alone", "`open", "2 ** 3 ** 4", "**", "****", "**open", "a ``b` c", "[link](https://x.dev) ![i](https://x.dev/a.png) <b>x</b>"]) assert.equal(show(R.inline(same)), same);
  assert.equal(show(R.inline("`**`")), "<code:**>");
});

test("blocks", () => {
  assert.deepEqual(md("# Title\n\n\ntext\n- a\n  * b\n12. c\n> said\n---\n#not a title"),
    ["heading Title", "gap", "line text", "item a", "item b", "item c", "quote said", "rule", "line #not a title"]);
  assert.deepEqual(R.markdown("  - b\n3) c").map(b => [b.depth, b.mark]), [[1, "•"], [0, "3)"]]);
  assert.deepEqual(md("| a | `b|c` |\n|---|:-:|\n| 1 \\| 2 |\nend"), ["table a,<code:b|c>/1 | 2,", "line end"]);
  assert.deepEqual(md("a | b\nc"), ["line a | b", "line c"]);
});

test("fences: closed, longer, never closed", () => {
  assert.deepEqual(md("```\n# x\n**y**\n```\nend"), ["code()# x/**y**", "line end"]);
  assert.deepEqual(md("````md\n```\n````"), ["code(md)```"]);
  assert.deepEqual(md("```js\nconst a = 1;"), ["code(js)<keyword:const> a = <number:1>;"]);
  assert.deepEqual(md("```"), ["code()"]);
  assert.deepEqual(md("```a``` b"), ["line <code:a> b"]);
});

test("code: comments, strings, keywords, numbers; nothing is lost", () => {
  const js = lang => R.highlight(['const a = "x // y"; // end', "/* open", "more */ return 12", "'not closed"], lang).map(show);
  assert.deepEqual(js("js"), ['<keyword:const> a = <string:"x // y">; <comment:// end>', "<comment:/* open>", "<comment:more */> <keyword:return> <number:12>", "<string:'not closed>"]);
  assert.deepEqual(js("unknown").join("").includes("<"), false);
  assert.equal(R.highlight(["x"], "constructor")[0][0].t, "x");
  assert.equal(show(R.highlight(["echo a#b # c"], "sh")[0]), "echo a#b <comment:# c>");
  assert.equal(show(R.highlight(["SELECT 1 -- x"], "sql")[0]), "<keyword:SELECT> <number:1> <comment:-- x>");
  assert.deepEqual(R.highlight(["@@ -1,2 +1,2 @@", "-a", "+b", " c"]).map(show), ["<path:@@ -1,2 +1,2 @@>", "<removed:-a>", "<added:+b>", " c"]);
  for (const lang of ["js", "py", "sh", "yaml", "sql", "html"]) for (const line of ['a "b\\', "`${x}` /* é 日本 */ 1.5e3", "\\'"]) assert.equal(raw(R.highlight([line], lang)[0]), line);
});

test("commands: programs, strings, paths", () => {
  assert.equal(show(R.command("A=1 sudo npm test -- 'x y' | grep -n a > /tmp/o.log && ./run.sh")),
    "A=1 <program:sudo> <program:npm> test -- <string:'x y'> <comment:|> <program:grep> -n a > <path:/tmp/o.log> <comment:&&> <program:./run.sh>");
  for (const odd of ['echo "open', "|||", "", "'", 'a "\\']) assert.equal(raw(R.command(odd)), odd);
});

test("outputs: diff, errors, successes, paths", () => {
  const out = (text, o) => R.outputLines(text, o).map(show);
  assert.deepEqual(out("1 error\n0 errors\n✔ finished\nnothing", { family: "run" }), ["<bad:1 error>", "<good:0 errors>", "<good:✔ finished>", "nothing"]);
  assert.deepEqual(out("src/a.js:3:throw error", { family: "read" }), ["<path:src/a.js:3:>throw error"]);
  assert.deepEqual(out("ok", { family: "run", failed: true }), ["<bad:ok>"]);
  assert.deepEqual(out("diff --git a/x b/x\n-a\n+b", { family: "run" }), ["<comment:diff --git a/x b/x>", "<removed:-a>", "<added:+b>"]);
  assert.deepEqual(["/etc/hosts", "~/a", "…/a/b.js", "src/a.js", "a/b/c"].map(R.isPath), [true, true, true, true, true]);
  assert.deepEqual(["and/or", "12/2026", "28/12/2026", "https://a.dev/b", "/", "a"].map(R.isPath), [false, false, false, false, false, false]);
});

test("tools have a family", () => {
  assert.deepEqual(["Read", "Grep", "Edit", "Bash", "WebFetch", "mcp__a__b", "Agent", "TodoWrite", undefined].map(n => R.familyOf(n).family),
    ["read", "read", "edit", "run", "web", "web", "agent", "other", "other"]);
});

test("hostile text: fast, and nothing is lost", () => {
  const n = 24000, nasty = ["`".repeat(n), "`a``b```".repeat(n / 8), "**a".repeat(n / 3), "* ".repeat(n / 2), "- - ".repeat(n / 4), "|".repeat(n), "| -".repeat(n / 3), "#".repeat(n), " ".repeat(n - 1) + "x",
    "> ".repeat(n / 2), "/".repeat(n), "a/".repeat(n / 2), "a.b/".repeat(n / 4), "0 error ".repeat(n / 8), "\"\\".repeat(n / 2), "/*".repeat(n / 2)];
  const started = performance.now();
  for (const bad of nasty) for (const text of [bad, bad.slice(0, 1999), `${bad.slice(0, 1990)}\n`.repeat(12), `\`\`\`js\n${bad}`, `a|b\n|-|\n${bad.slice(0, 1999)}`]) {
    R.dress([{ kind: "text", text }]);
    R.command(text); R.outputLines(text, { family: "run" });
  }
  assert.ok(performance.now() - started < 3000, `${performance.now() - started} ms`);
  const long = "word **bold** ".repeat(400);
  assert.deepEqual(R.markdown(long), [{ type: "line", spans: [{ t: long, s: null }] }]);
});

test("a journal styles its latest text first, within a limit", () => {
  const text = "a **word** `here` ".repeat(100).trim();
  const blocks = Array.from({ length: 60 }, () => ({ kind: "text", text }));
  const dressed = R.dress(blocks);
  assert.equal(dressed.length, 60);
  assert.equal(dressed[0].view[0].spans.length, 1);
  assert.ok(dressed.at(-1).view[0].spans.length > 100);
});

test("words: pieces that touch stay together, short code whole", () => {
  assert.deepEqual(R.wordsOf(R.inline("a `b c`, **d e**")).map(show), ["a", "<code:b c>,", "<bold:d>", "<bold:e>"]);
});
