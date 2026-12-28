// The pane beside a terminal that shows one of its subagents' journal, read-only.
// One per tab: `clockworks.journals` says which subagent each tab's pane shows, so a click on
// another one changes the pane instead of adding one. Nothing is ever sent to a terminal.
import { div } from "gpui-kit";
import { h_flex, v_flex, ScrollHandle } from "gpui-base";
import { appHome, exec, focused, home, layoutOptions, panes, props, run, setShared, settings, shared, spaces, terminals, window } from "herdr";
import { dwell, readJournal, readRule } from "./journal.js";
import { STATES, agentState, duration, isSubagentId, splitRecords, subKey } from "./logic.js";
import { dress, wordsOf } from "./rich.js";
import { icon } from "./menus.js";
import { groupIcon } from "./spaces.js";
import { iconButton, stateColor, stateIcon, text } from "./ui.js";

const MOD = "clockworks-side";
const SHOWN = "clockworks.journals"; // tab -> { id, address, title }
export const READ = "clockworks.read"; // subKey -> when it was read
const HAND_BACK = 2000; // a new pane takes the keyboard a moment after pane.split
const LOOK = 250, REREAD = 1500, REREAD_DONE = 10000;

// What each style of rich.js means, one color a meaning: blue for files, yellow for programs,
// green and red for what went well or not.
const STYLES = t => ({
  bold: { color: t.foreground, bold: true }, code: { color: t.foreground, fill: t.raised },
  path: { color: t.ansi4 }, program: { color: t.ansi3 }, string: { color: t.ansi2 }, keyword: { color: t.ansi5 },
  number: { color: t.ansi3 }, comment: { color: t.muted }, added: { color: t.ansi10, fill: `${t.ansi10}14` },
  removed: { color: t.blocked, fill: `${t.blocked}14` }, good: { color: t.ansi10 }, bad: { color: t.blocked },
});
const FAMILY = t => ({ read: t.ansi4, edit: t.ansi5, run: t.ansi3, web: t.ansi6, agent: t.accent });
const mono = () => settings().font_family ?? "JetBrains Mono";

export const markRead = (key, now) => setShared(READ, { ...(shared(READ) ?? {}), [key]: now });

const panelIn = (all, tab) => all.find(p => p.mod === MOD && p.tab === tab);

// Shows a subagent's journal at the right of its parent's terminal, the keyboard staying there.
export function openJournal({ id, address, title, pane, tab }) {
  if (!pane) return;
  const parent = { pane };
  if (!isSubagentId(id)) { run("pane.focus", parent); return; }
  const all = panes(), open = panelIn(all, tab), sub = { id, address, title };
  // Forget the tabs whose pane is gone.
  const kept = Object.entries(shared(SHOWN) ?? {}).filter(([k]) => k !== tab && panelIn(all, k));
  setShared(SHOWN, { ...Object.fromEntries(kept), [tab]: sub });
  // A zoomed pane would hide the journal.
  const zoomed = all.find(p => p.tab === tab && p.zoomed && p.pane !== open?.pane);
  if (zoomed) run("pane.zoom", { pane: zoomed.pane });
  run("pane.focus", parent);
  if (open) return;
  run("pane.split", { ...parent, direction: "right", mod: MOD, props: { part: "journal", tab, sub, from: pane, at: Date.now() } });
}

export class JournalPanel {
  constructor(cx, live, options) {
    this.home = options?.tab; // where it was opened
    this.first = options?.sub;
    this.from = options?.from;
    this.openedAt = options?.at ?? 0;
    this.scroll = ScrollHandle.new();
    this.data = null; // readJournal's answer for `this.id`
    if (live) cx.timer.every(LOOK, cx => this.look(cx));
  }

  // A pane isn't told its own tab. If the one it was opened in has no journal, take the only other.
  get tab() {
    const all = panes();
    if (panelIn(all, this.home)) return this.home;
    const others = all.filter(p => p.mod === MOD);
    return others.length === 1 ? others[0].tab : this.home;
  }

  sub() {
    return shared(SHOWN)?.[this.tab] ?? this.first ?? {};
  }

  // Its tab is the one on screen, and no other pane is zoomed over it.
  onScreen() {
    const { tab: mine } = this;
    if (!window()?.visible) return false;
    const space = spaces().find(s => s.active);
    if (space?.tabs.find(tab => tab.active)?.id !== mine) return false;
    return !panes().some(p => p.tab === mine && p.zoomed && p.mod !== MOD);
  }

  look(cx) {
    const { id } = this.sub(), now = Date.now(), seen = this.onScreen();
    if (id !== this.id) {
      Object.assign(this, { id, data: null, readAt: 0, wait: null, marked: null });
      cx.notify();
    }
    this.name();
    this.handBack(now);
    if (!seen) { this.wait = null; return; }
    this.reading(now);
    if (now - (this.readAt ?? 0) < (this.state() === "done" ? REREAD_DONE : REREAD)) return;
    this.readAt = now;
    this.read(cx, id);
  }

  // Finished, on screen in the window in front, long enough: read, for the sidebar too.
  reading(now) {
    const done = this.data?.stamp && this.state() === "done" && window()?.active;
    const { needed } = readRule(layoutOptions().read_after);
    this.wait = dwell(this.wait, done ? `${this.id} ${this.data.stamp}` : null, now, needed);
    if (!this.wait?.read || this.marked === this.wait.what) return;
    this.marked = this.wait.what;
    markRead(subKey(this.sub().address, this.id), now);
  }

  // Just opened: the keyboard goes back to the terminal it was opened from, once.
  handBack(now) {
    if (!this.from || now - this.openedAt > HAND_BACK) return;
    const mine = panelIn(panes(), this.tab);
    if (!mine || focused()?.pane !== mine.pane) return;
    run("pane.focus", { pane: this.from });
    this.from = null;
  }

  // The app's own pane header shows the pane's name, else the mod's.
  name() {
    if (this.named) return;
    const all = panes(), pane = panelIn(all, this.tab);
    if (!pane) return;
    this.named = true;
    if (!pane.name) run("pane.rename", { pane: pane.pane, name: "Journal" });
  }

  read(cx, id) {
    if (this.busy) return;
    if (!isSubagentId(id ?? "")) { this.data = { missing: true }; cx.notify(); return; }
    this.busy = true;
    cx.spawn(async cx => {
      let data = null;
      try {
        const r = await exec("sh", [`${appHome()}/mods/${MOD}/journal.sh`, id, this.data?.stamp ?? "-"], { timeout: 15000 });
        data = readJournal(r.stdout, { home: home() });
      } catch (e) {
        console.log(`${MOD}: ${e?.message ?? e}`);
      } finally {
        this.busy = false;
      }
      if (id !== this.id) { this.readAt = 0; return; } // another one was asked for meanwhile
      if (data?.same) return;
      // A failed read keeps what is on screen.
      if (!data || (data.missing && this.data)) { if (this.data) return; data = { missing: true }; }
      this.show(data);
      cx.notify();
    });
  }

  show(data) {
    const follow = !this.data?.stamp || this.atEnd();
    this.data = data;
    this.view = data.stamp ? dress(this.blocks(data)) : []; // read once per version, drawn often
    // The list ends with a hairline: showing it shows the end.
    if (follow && data.stamp) this.scroll.scroll_to_item(this.blocks(data).length);
  }

  atEnd() {
    const size = this.scroll.content_size().height;
    return !size || this.scroll.offset().y + this.scroll.viewport_size().height >= size - 24;
  }

  // null: its journal stops short, and nothing runs it any more.
  state() {
    const { id, address } = this.sub(), { data } = this;
    if (!data?.stamp) return null;
    const terminal = terminals().find(t => t.address === address && t.state === "live");
    const record = splitRecords(terminal?.records).subagents.find(s => s.id === id);
    if (record && record.state !== "done") return agentState({
      status: record.state, log: data.log, helpers: data.log.phase === "delegated" ? 1 : 0, since: null, now: Date.now(),
    });
    if (data.finished || data.log.phase === "ended" || data.entries.at(-1)?.kind === "result") return "done";
    return terminal && data.log.phase === "delegated" ? "wait" : null;
  }

  // ------------------------------------------------------------- drawing

  // One piece of text. Never a link, never a picture: characters with a color.
  piece(t, { t: value, s }, keep) {
    const style = STYLES(t)[s];
    // `keep`: a piece of a line whose spaces count.
    return div().min_w(0).max_w_full().when(Boolean(style), el => el.text_color(style.color))
      .when(Boolean(style?.bold), el => el.font_semibold())
      .when(s === "code", el => el.px(4).rounded(4).font_family(mono()))
      .when(Boolean(style?.fill), el => el.bg(style.fill)).child(keep ? value.replace(/ /g, "\u00a0") : value);
  }

  // A line that wraps between words. In one style, the app does it.
  prose(t, spans, gap = 4) {
    if (spans.length === 1 && spans[0].s !== "code") return this.piece(t, spans[0]);
    return h_flex().min_w(0).flex_wrap().gap_x(gap).children(wordsOf(spans).map(word => word.length === 1 ? this.piece(t, word[0])
      : h_flex().min_w(0).max_w_full().flex_wrap().children(word.map(p => this.piece(t, p)))));
  }

  // Lines whose spaces count.
  code(t, lines, size, height, color) {
    return v_flex().min_w(0).font_family(mono()).text_size(size).line_height(`${height}px`).text_color(color).children(lines.map(line => {
      if (!line.some(p => p.t.trim())) return div().h(height);
      // A line in one style: the app wraps it between words.
      return line.length === 1 ? this.piece(t, line[0]) : h_flex().min_w(0).flex_wrap().children(line.map(p => this.piece(t, p, true)));
    }));
  }

  markdown(t, view, color) {
    const line = (v, i) => {
      switch (v.type) {
        case "gap": return div().h(7);
        case "rule": return div().h(1).my(8).bg(t.border);
        case "heading": return div().min_w(0).mt(i ? 6 : 0).mb(2).text_size(v.level < 3 ? 15 : 14).font_semibold().text_color(t.foreground).child(this.prose(t, v.spans));
        case "item": return h_flex().min_w(0).items_start().gap(7).pl(v.depth * 14 + 2)
          .child(div().flex_none().text_color(t.muted).child(v.mark)).child(div().flex_1().min_w(0).child(this.prose(t, v.spans)));
        case "quote": return div().min_w(0).pl(10).border_l(2).border_color(t.input).text_color(t.muted).child(this.prose(t, v.spans));
        case "code": return div().min_w(0).my(4).px(10).py(7).rounded(6).bg(t.hover).child(this.code(t, v.lines, 12, 18, t.foreground));
        case "table": return v_flex().min_w(0).my(4).rounded(6).border(1).border_color(t.border).children(v.rows.map((row, n) =>
          h_flex().min_w(0).items_start().when(n > 0, el => el.border_t(1).border_color(t.border)).when(n === 0, el => el.bg(t.hover).font_semibold())
            .children(row.map((cell, c) => div().flex_none().w(`${v.widths[c]}%`).min_w(0).px(8).py(3).text_size(12.5).child(cell.length ? this.prose(t, cell) : "")))));
        default: return this.prose(t, v.spans);
      }
    };
    return v_flex().min_w(0).text_size(13.5).line_height("21px").text_color(color).children(view.map(line));
  }

  // [{ id, kind, ... }] in order, so the scroll can name the one after the last.
  blocks(data) {
    return [
      ...(data.prompt || data.fork ? [{ kind: "prompt", text: data.prompt || "It went on from its parent’s conversation: this journal has no instructions of its own." }] : []),
      ...(data.cut ? [{ kind: "note", text: "Long journal: only the end is shown." }] : []),
      ...data.entries,
      ...(data.entries.length ? [] : [{ kind: "note", text: "Nothing written yet." }]),
    ];
  }

  block(t, b, i, running) {
    const box = v_flex().id(`entry-${i}`).flex_none().min_w(0).gap(2);
    const label = (value, color) => div().text_size(12).line_height("20px").text_color(color).child(value);
    switch (b.kind) {
      case "prompt": return box.pl(12).border_l(2).border_color(t.input).child(label("Instructions", t.muted)).child(this.markdown(t, b.view, t.muted));
      case "user": return box.px(12).py(8).rounded(8).bg(t.hover).child(label("Message received", t.muted)).child(this.markdown(t, b.view, t.foreground));
      case "result": return box.px(12).py(10).rounded(8).bg(`${t.ansi10}14`).child(label("Result", t.ansi10)).child(this.markdown(t, b.view, t.foreground));
      case "note": return box.child(label(b.text, t.muted));
      case "tool": return this.tool(t, box, b, running);
      default: return box.child(this.markdown(t, b.view, t.foreground));
    }
  }

  // Smaller and in the terminal's font, so that what it did and what it says are told apart.
  tool(t, box, b, running) {
    const color = b.failed ? t.blocked : FAMILY(t)[b.family] ?? t.muted;
    const under = () => v_flex().min_w(0).ml(6).pl(14).border_l(1.5).border_color(b.failed ? t.blocked : t.input);
    return box.font_family(mono()).text_size(12).line_height("19px").text_color(t.muted)
      .child(h_flex().min_w(0).gap(8).items_start()
        .child(h_flex().flex_none().h(19).items_center().child((b.icon === "globe" ? groupIcon : icon)(b.icon, 13).text_color(color)))
        .child(div().flex_none().max_w(220).truncate().font_semibold().text_color(color).child(b.name))
        .when(b.failed, el => el.child(div().flex_none().text_color(t.blocked).child("failed")))
        .when(b.pending && running, el => el.child(h_flex().flex_none().h(19).items_center().child(stateIcon(t, "run", 11))))
        .when(Boolean(b.target), el => el.child(div().flex_1().min_w(0).text_color(t.foreground).child(this.prose(t, b.about, 7)))))
      .when(Boolean(b.run), el => el.child(under().child(this.prose(t, b.run, 7))))
      .when(b.out.length > 0, el => el.child(under().child(this.code(t, b.out, 11.5, 18, t.muted))));
  }

  close() {
    const pane = panelIn(panes(), this.tab);
    if (pane) run("pane.close", { pane: pane.pane });
  }

  render(t) {
    const sub = this.sub(), { data } = this, state = this.state(), now = Date.now();
    const read = state === "done" && Boolean(shared(READ)?.[subKey(sub.address, sub.id)] || readRule(layoutOptions().read_after).onFinish);
    const age = state === "mute" ? ` · ${duration(now - data.log.at)}` : "";
    const status = !data ? "" : data.missing ? "" : state ? `${STATES[state].label}${read ? ", read" : ""}${age}` : "Interrupted";
    const shown = state ?? "idle";
    const head = h_flex().flex_none().h(38).pl(14).pr(8).gap(9).items_center().border_b(1).border_color(t.border).text_size(13)
      .child(stateIcon(t, shown, 14, read ? t.muted : undefined))
      .child(text().flex_initial().font_semibold().text_color(t.foreground).tooltip(sub.title || "").child(sub.title || "Subagent"))
      .child(div().flex_none().text_size(11.5).text_color(read ? t.muted : stateColor(t, shown)).child(status))
      .child(text().flex_1().text_size(12).text_color(t.muted).child("Subagent, read-only"))
      .child(iconButton(t, "journal-close", "x", "Close journal", () => this.close()));
    const message = (title, body) => v_flex().flex_1().items_center().justify_center().gap(6).px(24).text_size(13)
      .child(div().text_color(t.foreground).child(title)).when(Boolean(body), el => el.child(div().text_color(t.muted).child(body)));
    const root = v_flex().id("journal").size_full().min_h(0).bg(t.background).child(head);
    if (!data) return root.child(message("Reading the journal…"));
    if (data.missing) return root.child(message("Journal not found", "Claude Code may have deleted it. You can close this pane."));
    return root.child(v_flex().id("journal-body").flex_1().min_h(0).px(20).py(14).gap(12)
      .overflow_y_scrollbar().mode("hover").track_scroll(this.scroll)
      .children(this.view.map((b, i) => this.block(t, b, i, state && state !== "done")))
      .child(div().id("journal-end").flex_none().h(1)));
  }
}
