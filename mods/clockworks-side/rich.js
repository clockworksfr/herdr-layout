// A journal's text -> what to draw: a light reading of Markdown, code, commands and outputs.
// Pure: no "herdr" import. The text is untrusted: nothing here opens, loads or runs anything, a
// link or a picture stays the characters it is written with, and every scan is linear.
// A piece of text is { t, s }: `s`, its style, is null or one of the keys of STYLES in panel.js.

export const LONG_LINE = 2000; // characters: a longer line is shown as it is
export const MAX_PIECES = 6000; // styled pieces in one journal; past it, the oldest text is plain
const MAX_ROWS = 60, MAX_COLUMNS = 12;

const push = (list, t, s = null) => {
  if (!t) return;
  const last = list.at(-1);
  if (last && last.s === s) last.t += t;
  else list.push({ t, s });
};
const isSpace = c => c === undefined || c === " ";
const isWord = c => c !== undefined && /[\p{L}\p{N}_]/u.test(c);

// ---------------------------------------------------------------- Markdown

// `code` and **bold** in one line; a mark that isn't closed stays as written.
export function inline(line) {
  if (line.length > LONG_LINE) return [{ t: line, s: null }];
  const out = [], open = new Set(); // lengths of backtick runs known to have no closing one
  let bold = false, from = 0, i = 0;
  const flush = to => push(out, line.slice(from, to), bold ? "bold" : null);
  while (i < line.length) {
    if (line[i] === "`") {
      let end = i;
      while (line[end] === "`") end++;
      const size = end - i;
      const close = open.has(size) ? -1 : closing(line, end, size);
      if (close < 0) { open.add(size); i = end; continue; }
      flush(i);
      const code = line.slice(end, close);
      push(out, size > 1 ? code.trim() || code : code, "code");
      i = from = close + size;
    } else if (line.startsWith("**", i)) {
      const starts = !bold && !isSpace(line[i + 2]) && line[i + 2] !== "*" && !isWord(line[i - 1]) && line.indexOf("**", i + 3) > 0;
      const ends = bold && !isSpace(line[i - 1]);
      if (starts || ends) {
        flush(i);
        bold = !bold;
        i = from = i + 2;
      } else i += 2;
    } else i++;
  }
  flush(line.length);
  return out;
}

// The next run of exactly `size` backticks.
function closing(line, from, size) {
  for (let i = line.indexOf("`", from); i >= 0; i = line.indexOf("`", i)) {
    let end = i;
    while (line[end] === "`") end++;
    if (end - i === size) return i;
    i = end;
  }
  return -1;
}

const isRule = line => { // the line under a table's header
  let dash = false, bar = false;
  for (const c of line) {
    if (c === "-") dash = true;
    else if (c === "|") bar = true;
    else if (c !== ":" && c !== " ") return false;
  }
  return dash && bar;
};
const cellsOf = line => {
  const cells = [""];
  let code = false;
  const row = line.trim();
  for (let i = 0; i < row.length; i++) {
    if (row[i] === "\\" && row[i + 1] === "|") { cells[cells.length - 1] += "|"; i++; }
    else if (row[i] === "|" && !code) cells.push("");
    else { if (row[i] === "`") code = !code; cells[cells.length - 1] += row[i]; }
  }
  if (row.startsWith("|")) cells.shift();
  if (cells.length > 1 && !cells.at(-1).trim()) cells.pop();
  return cells.slice(0, MAX_COLUMNS).map(c => c.trim());
};
const fenceOf = line => {
  const m = /^ {0,12}(`{3,}|~{3,})(.*)$/.exec(line);
  return m && !(m[1][0] === "`" && m[2].includes("`")) ? { mark: m[1], lang: m[2].trim().split(" ")[0].toLowerCase() } : null;
};

// -> blocks: { type: "line" | "heading" | "item" | "quote", spans, ... }, { type: "gap" | "rule" },
//   { type: "code", lang, lines: [pieces] }, { type: "table", widths, rows: [[pieces]] }
export function markdown(text) {
  const lines = String(text ?? "").split("\n"), out = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line.trim()) { if (out.length && out.at(-1).type !== "gap") out.push({ type: "gap" }); continue; }
    if (line.length > LONG_LINE) { out.push({ type: "line", spans: [{ t: line, s: null }] }); continue; }
    const fence = fenceOf(line);
    if (fence) {
      const code = [];
      // Never closed: the rest is code, as in any Markdown reader.
      while (++i < lines.length) {
        const end = lines[i].length <= 200 ? lines[i].trim() : "";
        if (end.length >= fence.mark.length && [...end].every(c => c === fence.mark[0])) break;
        code.push(lines[i]);
      }
      out.push({ type: "code", lang: fence.lang, lines: highlight(code, fence.lang) });
      continue;
    }
    if (line.includes("|") && (lines[i + 1]?.length ?? Infinity) <= LONG_LINE && isRule(lines[i + 1])) {
      const rows = [cellsOf(line)];
      i++;
      while (rows.length < MAX_ROWS && lines[i + 1]?.includes("|") && lines[i + 1].length <= LONG_LINE) rows.push(cellsOf(lines[++i]));
      out.push(table(rows));
      continue;
    }
    let m;
    if ((m = /^ {0,3}(#{1,6}) +(\S.*)$/.exec(line))) out.push({ type: "heading", level: m[1].length, spans: inline(m[2]) });
    else if (/^ {0,3}([-*_])(?: ?\1){2,} *$/.test(line)) out.push({ type: "rule" });
    else if ((m = /^( *)([-*+]|\d{1,4}[.)]) +(\S.*)$/.exec(line))) {
      out.push({ type: "item", depth: Math.min(4, Math.floor(m[1].length / 2)), mark: m[2].length === 1 ? "•" : m[2], spans: inline(m[3]) });
    } else if ((m = /^ {0,3}> ?(.*)$/.exec(line))) out.push({ type: "quote", spans: inline(m[1]) });
    else out.push({ type: "line", spans: inline(line) });
  }
  while (out.at(-1)?.type === "gap") out.pop();
  return out;
}

// Columns share the width by their longest cell, none squeezed to nothing.
function table(rows) {
  const count = Math.max(...rows.map(r => r.length));
  const sizes = Array.from({ length: count }, (_, c) => Math.max(6, ...rows.map(r => Math.min(48, r[c]?.length ?? 0))));
  const sum = sizes.reduce((a, b) => a + b, 0);
  return { type: "table", widths: sizes.map(n => Math.round(n / sum * 1000) / 10), rows: rows.map(r => sizes.map((_, c) => inline(r[c] ?? ""))) };
}

// -------------------------------------------------------------------- code

const words = text => new Set(text.split(" "));
const C_WORDS = words("abstract as async await bool boolean break case catch char class const continue default defer delete do double else enum export extends false final finally float fn for from func function if impl implements import in instanceof int interface let long loop match mod mut namespace new nil null number package private protected pub public readonly return self short static string struct super switch this throw throws trait true try type typeof undefined unsafe use var void while yield");
const PY_WORDS = words("and as assert async await break case class continue def del elif else except False finally for from global if import in is lambda match None nonlocal not or pass raise return self True try while with yield begin end module require then unless do nil true false");
const SH_WORDS = words("if then elif else fi for while until do done case esac in function return local export readonly unset set shift exit trap source true false");
const SQL_WORDS = words("select from where and or not null insert into values update set delete create table index view drop alter add column primary key foreign references join left right inner outer full on as group by order having limit offset union all distinct exists in is like between case when then else end begin commit rollback with returning default constraint unique if local function return true false nil elseif for while do repeat until");
const CONF_WORDS = words("true false null yes no on off none");
const LANGS = {};
const speak = (names, spec) => names.split(" ").forEach(name => { LANGS[name] = spec; });
speak("js jsx mjs cjs ts tsx javascript typescript json jsonc json5 c h cpp c++ hpp cs csharp java kotlin kt swift go golang rust rs php dart scala zig css scss less groovy", { line: "//", block: true, words: C_WORDS });
speak("py python rb ruby r elixir ex", { line: "#", words: PY_WORDS });
speak("sh bash zsh fish shell console shellsession dockerfile docker makefile make ps1 powershell", { line: "#", words: SH_WORDS });
speak("yaml yml toml ini conf cfg env properties nginx hcl tf", { line: "#", words: CONF_WORDS });
speak("sql psql postgres mysql sqlite lua haskell hs", { line: "--", words: SQL_WORDS, fold: true });
speak("html xml svg vue svelte", { words: new Set() });

const isDiff = lines => lines.some(l => l.startsWith("diff --git ") || /^@@ -\d+(,\d+)? \+\d+/.test(l.slice(0, 60)))
  || (lines.some(l => l.startsWith("--- ")) && lines.some(l => l.startsWith("+++ ")));
const diffStyle = line => line.startsWith("+++") || line.startsWith("---") || line.startsWith("diff ") || line.startsWith("index ") ? "comment"
  : line[0] === "+" ? "added" : line[0] === "-" ? "removed" : line.startsWith("@@") ? "path" : null;

// Lines of code -> lines of pieces. An unknown language stays plain.
export function highlight(lines, lang = "") {
  if (lang === "diff" || lang === "patch" || isDiff(lines)) return lines.map(l => [{ t: l, s: diffStyle(l) }]);
  const spec = Object.hasOwn(LANGS, lang) ? LANGS[lang] : null;
  if (!spec) return lines.map(l => [{ t: l, s: null }]);
  let comment = false; // inside /* */
  return lines.map(line => {
    if (line.length > LONG_LINE) return [{ t: line, s: null }];
    const out = [];
    let i = 0;
    while (i < line.length) {
      const c = line[i];
      let end = i + 1, style = null;
      if (comment || (spec.block && line.startsWith("/*", i))) {
        const close = line.indexOf("*/", comment ? i : i + 2);
        comment = close < 0;
        end = comment ? line.length : close + 2;
        style = "comment";
      } else if (spec.line && line.startsWith(spec.line, i) && (spec.line !== "#" || isSpace(line[i - 1]))) {
        end = line.length;
        style = "comment";
      } else if (c === '"' || c === "'" || c === "`") {
        while (end < line.length && line[end] !== c) end += line[end] === "\\" ? 2 : 1;
        end = Math.min(line.length, end + 1);
        style = "string";
      } else if (/[A-Za-z_$]/.test(c)) {
        while (end < line.length && /[\w$]/.test(line[end])) end++;
        const word = line.slice(i, end);
        if (spec.words.has(spec.fold ? word.toLowerCase() : word)) style = "keyword";
      } else if (c >= "0" && c <= "9") {
        while (end < line.length && /[\w.]/.test(line[end])) end++;
        style = "number";
      }
      push(out, line.slice(i, end), style);
      i = end;
    }
    return out;
  });
}

// ------------------------------------------------------------------- tools

const FAMILIES = [
  ["read", "file-text", ["Read", "NotebookRead", "LS"]],
  ["read", "search", ["Grep", "Glob", "LSP", "ToolSearch"]],
  ["edit", "square-pen", ["Edit", "MultiEdit", "Write", "NotebookEdit"]],
  ["run", "terminal", ["Bash", "BashOutput", "KillShell", "KillBash", "PowerShell", "Monitor"]],
  ["web", "globe", ["WebFetch", "WebSearch"]],
  ["agent", "layers", ["Agent", "Task", "SendMessage", "SubagentHandback"]],
];
// What a tool is for, by its raw name: a color, and one of the app's icons.
export function familyOf(name) {
  const found = FAMILIES.find(([, , names]) => names.includes(name));
  if (found) return { family: found[0], icon: found[1] };
  return String(name ?? "").startsWith("mcp__") ? { family: "web", icon: "server" } : { family: "other", icon: "square" };
}

// A word that can only be a path: "and/or" or "12/2026" isn't one.
export function isPath(word) {
  if (word.length > 400 || !word.includes("/") || word.includes("//") || !/^[\p{L}\p{N}_./@+~:…-]+$/u.test(word)) return false;
  if (/^(?:~|\.{1,2}|…)?\//.test(word)) return word.length > 2;
  const parts = word.split("/");
  return /^[^.].*\.[a-z][a-z0-9]{0,7}(?::\d+)*:?$/i.test(parts.at(-1)) || (parts.length > 2 && !/^[\d/.:-]+$/.test(word));
}

const splitWords = line => line.split(/( +)/); // words, and the spaces between them
function withPaths(line, style = null) {
  if (line.length > LONG_LINE) return [{ t: line, s: style }];
  const out = [];
  for (const word of splitWords(line)) {
    // "src/a.js:12:const" in a search: only the place is a path.
    const place = word.length <= 400 && /^[^:]+:\d+:(?=.)/.exec(word)?.[0];
    if (style === null && place && isPath(place)) { push(out, place, "path"); push(out, word.slice(place.length)); continue; }
    push(out, word, style === null && isPath(word) ? "path" : style);
  }
  return out;
}

const AROUND = new Set(["sudo", "env", "time", "nohup", "exec", "command", "xargs"]);
// A shell command: its programs, strings and paths. Read, never run.
export function command(line) {
  if (line.length > LONG_LINE) return [{ t: line, s: null }];
  const out = [];
  let first = true, i = 0; // `first`: a program's name comes next
  while (i < line.length) {
    const c = line[i];
    let end = i + 1;
    if (c === " ") { push(out, c); i = end; continue; }
    if (c === '"' || c === "'") {
      while (end < line.length && line[end] !== c) end += c === '"' && line[end] === "\\" ? 2 : 1;
      end = Math.min(line.length, end + 1);
      push(out, line.slice(i, end), "string");
      first = false;
    } else if ("|&;(){}".includes(c)) {
      push(out, c, "comment");
      first = true;
    } else {
      while (end < line.length && !" |&;()\"'".includes(line[end])) end++;
      const word = line.slice(i, end), assigned = first && /^\w+=/.test(word);
      push(out, word, first && !assigned && !word.startsWith("-") ? "program" : isPath(word) ? "path" : null);
      if (!assigned && !AROUND.has(word) && !(first && word.startsWith("-"))) first = false;
    }
    i = end;
  }
  return out;
}

const NOTHING_BAD = /\b(?:0|no|aucune?) (?:errors?|failures?|failed|erreurs?|échecs?)\b|\b(?:errors?|failures?|failed|fail|erreurs?)[:=]? ?0\b/i;
const BAD = /\b(?:errors?|erreurs?|failed|failures?|fail|fatal|exception|traceback|denied|refusée?)\b|échec|✖|✗|✘/i;
const GOOD = /\b(?:ok|pass|passed|success|successful|successfully|succeeded|réussie?s?)\b|succès|✔|✓/i;

// A tool's output, a line at a time. Only a program's own words say what went well or not: a file
// that was read may well contain "error".
export function outputLines(text, { family, failed } = {}) {
  const lines = text.split("\n"), diff = isDiff(lines);
  return lines.map(line => {
    if (diff) return [{ t: line, s: diffStyle(line) }];
    if (failed) return withPaths(line, "bad");
    if (family !== "read" && line.length <= LONG_LINE) {
      const clean = NOTHING_BAD.test(line);
      if (!clean && BAD.test(line)) return withPaths(line, "bad");
      if (clean || GOOD.test(line)) return withPaths(line, "good");
    }
    return withPaths(line);
  });
}

// ----------------------------------------------------------------- journal

// How many elements a view takes: one for a line in a single style, else one a word.
const count = view => {
  if (!Array.isArray(view)) return count(view.spans ?? view.lines ?? view.rows ?? []);
  if (view[0]?.t === undefined) return view.reduce((n, v) => n + count(v), 1);
  return view.length === 1 ? 1 : view.reduce((n, { t }) => n + t.split(" ").length, 0);
};
const plainView = text => text.split("\n").map(t => t.trim() ? { type: "line", spans: [{ t, s: null }] } : { type: "gap" });

// The panel's blocks, each with what to draw (`view`, or `about`, `run` and `out` for a tool).
// Done once per version of the journal. The latest text is styled first.
export function dress(blocks) {
  let left = MAX_PIECES;
  const dressed = blocks.slice().reverse().map(b => {
    if (b.kind === "note") return b;
    if (b.kind === "tool") {
      const about = b.shell && !b.command ? command(b.target) : withPaths(b.target);
      const run = b.command ? command(b.command) : null, out = b.output ? outputLines(b.output, b) : [];
      left -= count(about) + count(run ?? []) + count(out);
      return { ...b, about, run, out };
    }
    if (left <= 0) return { ...b, view: plainView(b.text) };
    const view = markdown(b.text), size = count(view);
    if (size > left) { left = 0; return { ...b, view: plainView(b.text) }; }
    left -= size;
    return { ...b, view };
  });
  return dressed.reverse();
}

// For a line that wraps between words: [[piece]], a word being pieces that touch. A line in one
// style isn't cut: the app wraps it itself.
export function wordsOf(pieces) {
  const out = [[]];
  // Short code stays in one piece, on one background.
  for (const { t, s } of pieces) (s === "code" && t.length <= 40 ? [t] : t.split(/ +/)).forEach((part, i) => {
    if (i) out.push([]);
    if (part) out.at(-1).push({ t: part, s });
  });
  return out.filter(w => w.length);
}
