// A subagent's journal (JSON lines) -> what the panel shows. Pure: no "herdr" import.
// Its content is untrusted text: it is cut, never interpreted.
import { readTranscript } from "./logic.js";
import { familyOf } from "./rich.js";

export const READ_AFTER = 5000; // a finished journal on screen this long is read
// The option `read_after`: how long that is; "click": at once, a click on its row being enough;
// "finish": from its end on, whether seen or not.
export const readRule = option => ({
  needed: option === "click" || option === "finish" ? 0 : Number(option) * 1000 || READ_AFTER,
  onClick: option === "click", onFinish: option === "finish",
});
const MAX_ENTRIES = 150; // drawn at once
const MAX_TEXT = 6000, MAX_RESULT = 24000; // characters of a message, of the final result
const OUTPUT_LINES = 4, OUTPUT_CHARS = 400; // of a tool's output

const cutText = (text, max) => text.length > max ? `${text.slice(0, max).trimEnd()}…` : text;
// Terminal colors and control characters have nothing to say here.
const plain = text => String(text ?? "").replace(/\u001b\[[0-9;?]*[ -/]*[@-~]/g, "").replace(/\r\n?/g, "\n").replace(/\t/g, "  ")
  .replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, "").trim();
// Claude Code wraps its own notes for the model in these.
const spoken = text => plain(text).replace(/<system-reminder\b[^>]*>[\s\S]*?<\/system-reminder\b[^>]*>/g, "").trim();
const oneLine = (text, max = 160) => cutText(plain(text).replace(/\s*\n\s*/g, " "), max);

const blocksOf = content => (Array.isArray(content) ? content : [{ type: "text", text: content }]).filter(b => b && typeof b === "object");
const textOf = content => blocksOf(content).map(b => b.type === "text" && typeof b.text === "string" ? b.text : b.type === "image" ? "[image]" : "")
  .filter(Boolean).join("\n");

function path(value, home) {
  if (typeof value !== "string") return "";
  const clean = oneLine(value), parts = clean.split("/").filter(Boolean);
  if (parts.length > 4) return `…/${parts.slice(-3).join("/")}`;
  return home && clean.startsWith(`${home}/`) ? `~${clean.slice(home.length)}` : clean;
}

// A tool call: { name, target, family, icon, and for a shell: shell, command }. Unlike the sidebar, the panel shows the command: the person
// opened the journal to read it.
export function describeCall(name, input, home) {
  const i = input && typeof input === "object" ? input : {};
  const mcp = /^mcp__(.+?)__(.+)$/.exec(name ?? "");
  const label = mcp ? `${mcp[1].replace(/_/g, " ")}: ${mcp[2].replace(/_/g, " ")}` : oneLine(name || "Tool", 60);
  const file = i.file_path ?? i.notebook_path, about = familyOf(name);
  if (about.family === "run" && typeof i.command === "string") {
    const said = oneLine(i.description ?? ""), command = oneLine(i.command, 240);
    return { ...about, name: label, target: said || command, shell: true, command: said ? command : "" };
  }
  if (file) return { ...about, name: label, target: path(file, home) };
  if (i.pattern) return { ...about, name: label, target: `“${oneLine(i.pattern, 80)}”${i.path ? ` in ${path(i.path, home)}` : ""}` };
  const said = i.description || i.command || i.url || i.query || i.skill || i.prompt || Object.values(i).find(v => typeof v === "string") || "";
  return { ...about, name: label, target: oneLine(said) };
}

function output(content) {
  const lines = plain(textOf(content)).split("\n").filter(l => l.trim());
  const shown = cutText(lines.slice(0, OUTPUT_LINES).join("\n"), OUTPUT_CHARS);
  return lines.length > OUTPUT_LINES && !shown.endsWith("…") ? `${shown}\n…` : shown;
}

const parse = text => String(text ?? "").split("\n").flatMap(line => {
  if (!line.startsWith("{")) return [];
  try {
    const e = JSON.parse(line);
    return (e.type === "user" || e.type === "assistant") && e.message && !e.isMeta ? [e] : [];
  } catch { return []; }
});

// journal.sh's output -> null (unreadable), { missing }, { same }, or
//   { stamp, cut, finished, fork, prompt, entries, log }
// entries: { kind: "text" | "user" | "result", text } or
//   { kind: "tool", name, target, output, failed, pending }
// `log` is readTranscript's answer, for the state.
export function readJournal(stdout, { home = "" } = {}) {
  const parts = {};
  let into = null, head = null;
  for (const line of String(stdout ?? "").split("\n")) {
    const mark = /^@@ (missing|same|journal|meta|head|tail)(?: (\S+))?(?: ([01]))?$/.exec(line);
    if (!mark) { into?.push(line); continue; }
    if (mark[1] === "missing") return { missing: true };
    if (mark[1] === "same") return { same: true };
    if (mark[1] === "journal") head = { stamp: mark[2], cut: mark[3] === "1" };
    else into = parts[mark[1]] = [];
  }
  if (!head) return null;
  let meta = {};
  try { meta = JSON.parse((parts.meta ?? []).join("\n")) ?? {}; } catch {}
  const fork = meta.isFork === true;

  const first = parse(parts.head?.join("\n")).find(e => e.type === "user" && spoken(textOf(e.message.content)));
  // A fork's journal opens on its parent's conversation: that isn't what it was asked.
  const prompt = first && !fork ? cutText(spoken(textOf(first.message.content)), MAX_RESULT) : "";

  const tail = parts.tail?.join("\n") ?? "";
  const calls = new Map(), entries = [];
  let last = null;
  for (const e of parse(tail)) {
    if (!fork && first && (e.uuid ? e.uuid === first.uuid : e.timestamp === first.timestamp && e.type === "user")) continue;
    if (e.type === "user") {
      for (const b of blocksOf(e.message.content)) {
        const call = b.type === "tool_result" && calls.get(b.tool_use_id);
        if (call) Object.assign(call, { output: call.quiet ? "" : output(b.content), failed: b.is_error === true, pending: false });
      }
      const text = spoken(blocksOf(e.message.content).filter(b => b.type !== "tool_result").map(b => textOf([b])).join("\n"));
      if (text) { entries.push({ kind: "user", text: cutText(text, MAX_TEXT) }); last = null; }
      continue;
    }
    for (const b of blocksOf(e.message.content)) {
      if (b.type === "text" && plain(b.text)) {
        entries.push(last = { kind: "text", text: plain(b.text) });
        last.ends = e.message.stop_reason === "end_turn";
      } else if (b.type === "tool_use" && b.name === "SubagentHandback" && typeof b.input?.message === "string") {
        entries.push(last = { kind: "result", text: plain(b.input.message) });
      } else if (b.type === "tool_use") {
        const call = { kind: "tool", ...describeCall(b.name, b.input, home), output: "", failed: false, pending: true };
        calls.set(b.id, call);
        entries.push(call);
        last = null;
      }
    }
  }
  if (last?.kind === "text" && last.ends) last.kind = "result";
  const log = readTranscript(tail, { sidechain: true });
  for (const x of entries) {
    if (x.kind === "tool" && log.phase === "ended") x.pending = false;
    if (x.text) x.text = cutText(x.text, x.kind === "result" ? MAX_RESULT : MAX_TEXT);
    delete x.ends;
  }
  return {
    ...head, cut: head.cut || entries.length > MAX_ENTRIES, finished: meta.finished === true, fork,
    prompt, entries: entries.slice(-MAX_ENTRIES), log,
  };
}

// ------------------------------------------------------------------- read

// Is a finished journal read? Called often. `before`: the last answer, or null.
// `what`: the finished journal on screen now (its id and version), or null: running, another tab,
// the window in the background... Any break starts the wait again.
export function dwell(before, what, now, needed = READ_AFTER) {
  if (!what) return null;
  // A gap between two looks (the computer slept) isn't reading.
  const going = before && before.what === what && now - before.at < 3000 && now >= before.at;
  const since = going ? before.since : now;
  return { what, since, at: now, read: now - since >= needed };
}
