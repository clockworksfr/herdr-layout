// The sidebar's body: counters, "For you", then the tree: spaces without a group, and the groups.
import { div, svg } from "gpui-kit";
import { h_flex, v_flex, ScrollHandle } from "gpui-base";
import { agents, focused, home, layoutOptions, machines, panes, run, setAgentOrder, setShared, shared, spaces, terminals, window } from "herdr";
import {
  FILTERS, STATES, activeSpaces, buildTree, countStates, duration, filterTree, flatten, forYou, mostUrgent, newsOf, pruneRead,
} from "./logic.js";
import { arrange, colorOf, foldGroup, madeSince, putSpace, randomIcon } from "./groups.js";
import { readRule } from "./journal.js";
import { READ, markRead, openJournal } from "./panel.js";
import { Prober } from "./probe.js";
import { mostPressing, terminalsBySpace, terminalsMode } from "./shells.js";
import { SidebarDrag } from "./drag.js";
import { Motion, slide } from "./motion.js";
import { SpaceFacts, changeGroups, currentGroups, groupLabel, groupTile, looks, markFill, openGroupEditor, openGroupMenu, setLook, spaceLabel, spaceMark } from "./spaces.js";
import { Updates } from "./updates.js";
import { icon } from "./menus.js";
import { chevron, iconButton, mono, promptIcon, quiet, rowFill, stateColor, stateIcon, text } from "./ui.js";

const COUNTERS_IN_LINE = 320; // px: the narrowest list where the four labels fit side by side
const SHOWN_ASKS = 3, SHOWN_DONES = 2; // before "For you" folds the rest
const ASK = 76, DONE = 36, MORE = 24, CARD_GAP = 4, CARDS_MAX = 360; // px: the heights in "For you"
const TERM = 24, TITLE = 28, GROUP = 34, ABOVE = 14; // px: the heights in the tree, with the agents' own in rows()
const MAKING = 10000; // ms a new space is waited for, to put it in its group
// Each level starts one step further: space, agent, subagent. A group's spaces start at INSET.
const PAD = 8, STEP = 13, INSET = 14;
const LABELLED = new Set(["ask", "mute", "done"]); // states written out next to the time
const BESIDE = "b8"; // alpha of the titles the person isn't on, so that the active one stands out

function stored(key) {
  try {
    const value = JSON.parse(localStorage.getItem(key) ?? "{}");
    return value && typeof value === "object" && !Array.isArray(value) ? value : {};
  } catch { return {}; }
}

const lowerHalf = e => Boolean(e.bounds) && e.local_position.y > e.bounds.height / 2;

export class SideList {
  constructor(cx, live) {
    this.live = live;
    this.prober = new Prober(cx, live);
    this.facts = new SpaceFacts(cx, live);
    this.updates = new Updates(cx, live);
    this.scroll = ScrollHandle.new();
    this.drag = new SidebarDrag(this.scroll);
    this.motion = new Motion();
    this.filter = null;
    this.active = new Set();
    this.more = false;
    this.making = null; // { group, before, until }: a space asked for in a group, not there yet
    // The times on screen.
    if (live) cx.timer.every(30000, cx => {
      this.forget();
      if (window()?.visible) cx.notify();
    });
  }

  // "Read" goes with the subagent. No terminals: the core isn't connected yet.
  forget() {
    const known = shared(READ) ?? {}, read = pruneRead(known, this.prober.subs);
    if (terminals().length && read !== known) setShared(READ, read);
  }

  // The person's own folds, read fresh: another copy of this mod may have changed them.
  fold(store, id, value, cx) {
    localStorage.setItem(store, JSON.stringify({ ...stored(store), [id]: value }));
    cx.notify();
  }

  // A new space in a group. `run` gives no id back: adopt() knows it when it shows up.
  newSpace(group, cx) {
    if (this.making && Date.now() < this.making.until) return; // a double click makes one
    const before = new Set(spaces().map(s => s.id));
    run("space.new");
    this.making = { group, before, until: Date.now() + MAKING };
    this.filter = null; // it has no agent yet: a counter would hide it
    cx.notify();
  }

  adopt(sp, now) {
    if (!this.making) return;
    const { group, before, until } = this.making, made = madeSince(sp, before);
    if (!made && now < until) return;
    this.making = null;
    const groups = currentGroups();
    if (!made || now >= until || !groups.some(g => g.id === group)) return;
    setLook(made.id, { icon: randomIcon(groups, looks()) });
    changeGroups(all => foldGroup(putSpace(all, made.id, group), group, false));
  }

  model() {
    const now = Date.now(), sp = spaces(), all = terminals();
    this.adopt(sp, now);
    const subs = this.prober.track(all, now);
    const tree = buildTree({ spaces: sp, agents: agents(), terminals: all, panes: panes(), subs, logs: this.prober.logs, read: shared(READ) ?? {}, now,
      readAll: readRule(layoutOptions().read_after).onFinish });
    this.active = activeSpaces(tree, this.active, now);
    const { loose, groups } = arrange(tree, currentGroups());
    // alt-up / alt-down follow the spaces from top to bottom.
    const order = [...loose, ...groups.flatMap(g => g.rows)];
    setAgentOrder(order.flatMap(r => r.all).filter(n => n.pane && n.kind !== "sub").map(n => n.address));
    // What the space rows on screen will ask for: see terms().
    this.prober.wanted = [];
    return { now, sp, tree, groups };
  }

  // What the rows need to know, read once per drawing.
  world(now, sp) {
    return { now, colors: this.facts.colors(sp, machines()), looks: looks(), ps: panes(), terms: new Map() };
  }

  // Terminals without an agent, by space, and those of them that wait for an answer.
  terminals(tree, sp, ps) {
    const watched = [], found = this.findTerminals(tree, sp, ps, watched), names = new Map(sp.map(s => [s.id, s.name]));
    const running = [...found].flatMap(([id, e]) => e.running.map(n => ({ ...n, key: `term-${n.address}`, spaceName: names.get(id), space: id })));
    const labels = new Map(running.map(n => [n.address, n.label]));
    this.prober.watched = watched.map(w => ({ ...w, label: labels.get(w.address) ?? "" }));
    return { found, asks: running.filter(n => n.kind === "ask") };
  }

  // Under a counter: only what it counts.
  filtered(found) {
    if (!this.filter) return found;
    if (this.filter !== "ask") return new Map();
    return new Map([...found].map(([id, e]) => [id, { running: e.running.filter(n => n.kind === "ask"), free: [] }]).filter(([, e]) => e.running.length));
  }

  findTerminals(tree, sp, ps, watched) {
    const mode = terminalsMode(layoutOptions().terminals);
    if (mode === "off") return new Map();
    const listed = new Set(tree.flatMap(r => r.all).filter(n => n.kind !== "sub").map(n => n.address));
    return terminalsBySpace({ mode, spaces: sp, terminals: terminals(), panes: ps, listed, commands: this.prober.commands, hidden: this.prober.hidden, asks: this.prober.asks, watched, home: home(),
      titleOf: space => { const git = this.facts.gitOf(space, ps); return [spaceLabel(space), space.name, git?.name, git?.branch]; } });
  }

  openSub(node) {
    // One still at work isn't read: its journal will be, once finished on screen.
    if (node.state === "done" && !node.read && readRule(layoutOptions().read_after).onClick) markRead(node.key, Date.now());
    openJournal(node);
  }

  open(node) {
    if (node.pane) run("pane.focus", { pane: node.pane });
    else run("terminal.peek", { terminal: node.address });
  }

  // ------------------------------------------------------------- counters

  counters(t, counts, width) {
    const tiles = FILTERS.map(({ id, label }) => {
      const n = counts[id], on = this.filter === id, color = stateColor(t, id), hot = id === "ask" && n > 0, fresh = id === "done" && n > 0;
      const ink = hot ? t.chrome : n || on ? color : t.muted;
      return v_flex().id(`count-${id}`).flex_1().min_w(0).h(50).px(6).gap(1).justify_center().rounded(9)
        .bg(hot ? t.blocked : fresh ? `${t.ansi10}24` : t.hover).border(1.5).border_color(on ? (hot ? t.foreground : color) : hot ? t.blocked : "#00000000")
        .cursor_pointer().when(!hot, el => el.hover(s => s.bg(fresh ? `${t.ansi10}33` : t.selected)))
        .tooltip(on ? "Show everything" : `Show only: ${label}`)
        .accessibility_label(`${label}: ${n}`)
        .on_click((_e, cx) => { this.filter = on ? null : id; cx.notify(); })
        .child(div().text_size(18).line_height("21px").font_semibold().text_color(ink).child(String(n)))
        .child(text().text_size(11).line_height("14px").font_medium().text_color(ink).child(label));
    });
    const row = list => h_flex().gap(6).children(list);
    return v_flex().flex_none().px(8).pt(2).pb(10).gap(6)
      .children(width >= COUNTERS_IN_LINE ? [row(tiles)] : [row(tiles.slice(0, 2)), row(tiles.slice(2))]);
  }

  // ------------------------------------------------------------ "For you"

  cards(t, tree, shells, now) {
    const { asks, dones } = forYou(tree, shells);
    if (!asks.length && !dones.length) return { height: 0, el: null };
    const shownAsks = this.more ? asks : asks.slice(0, SHOWN_ASKS);
    const shownDones = this.more ? dones : dones.slice(0, SHOWN_DONES);
    const hidden = asks.length + dones.length - shownAsks.length - shownDones.length;
    const time = n => n.at ? duration(now - n.at) : "";
    const lines = shownAsks.length + shownDones.length, more = hidden > 0 || this.more;
    const tall = shownAsks.length * ASK + shownDones.length * DONE + (more ? MORE : 0) + (lines + (more ? 1 : 0) - 1) * CARD_GAP;
    // An area that scrolls takes all the height it may have, not its content's: only when it overflows.
    const el = v_flex().id("for-you").flex_none().mx(8).mb(8).gap(CARD_GAP)
      .when(tall > CARDS_MAX, el => el.h(CARDS_MAX).overflow_y_scrollbar().mode("hover"))
      .children(shownAsks.map(n => v_flex().id(`ask-${n.key}`).flex_none().h(ASK).px(12).py(10).gap(7).rounded(10).bg(`${t.blocked}22`)
        .cursor_pointer().on_click(() => this.open(n))
        .child(h_flex().h(21).items_center().gap(8).child(stateIcon(t, "ask", 15))
          .child(text().flex_1().font_semibold().text_color(t.foreground).child(n.title))
          .child(div().flex_none().text_size(11.5).text_color(t.blocked).child(time(n))))
        .child(h_flex().items_center().justify_between().gap(10)
          .child(text().flex_1().text_size(12.5).text_color(t.muted).tooltip(n.msg || "Waiting for your answer")
            .child(`${n.spaceName} · ${n.msg || "waiting for your answer"}`))
          .child(h_flex().id(`ask-open-${n.key}`).flex_none().h(28).px(12).items_center().rounded(7).bg(t.blocked).text_color(t.chrome)
            .text_size(12.5).font_semibold().cursor_pointer().hover(s => s.opacity(0.88))
            .on_click((_e, cx) => { cx.stop_propagation(); this.open(n); }).child("Open")))))
      .children(shownDones.map(n => h_flex().id(`done-${n.key}`).flex_none().h(DONE).px(12).gap(8).items_center().rounded(10).bg(`${t.ansi10}24`)
        .cursor_pointer().hover(s => s.bg(`${t.ansi10}33`)).on_click(() => this.open(n))
        .child(stateIcon(t, "done", 15))
        .child(text().flex_1().font_semibold().text_color(t.foreground).child(n.title))
        .child(text().flex_none().max_w(140).text_size(11.5).text_color(t.ansi10).child([n.spaceName, time(n)].filter(Boolean).join(" · ")))))
      .when(more, el => el.child(h_flex().id("for-you-more").flex_none().h(MORE).px(12).items_center().rounded(7)
        .text_size(11.5).text_color(t.muted).cursor_pointer().hover(s => s.bg(t.hover).text_color(t.foreground))
        .on_click((_e, cx) => { this.more = !this.more; cx.notify(); })
        .child(this.more ? "Show less" : `and ${hidden} more`)));
    return { height: Math.min(tall, CARDS_MAX) + 8, el };
  }

  // ----------------------------------------------------------------- rows

  // The rows of the tree are { el, key, height }: see motion.js.

  // An agent or a subagent, then those under it. `depth` 0: an agent.
  rows(t, node, now, depth = 0, last = true) {
    const sub = depth > 0, { state } = node;
    const under = node.children, urgent = under.some(n => flatten([n]).some(k => k.state === "ask"));
    const choice = stored("helpers.folded")[node.key];
    const folded = under.length > 0 && !this.filter && !urgent && (choice ?? layoutOptions().helpers === "folded");
    const activity = layoutOptions().activity_line !== false ? node.activity : "";
    const shown = node.focused || (node.kind === "helper" && focused()?.terminal === node.address);
    const news = newsOf(node), color = shown && news === "idle" ? `${t.foreground}cc` : stateColor(t, news), named = LABELLED.has(news);
    const [fill, hover] = rowFill(t, { active: shown, state: news });
    const time = node.at ? duration(now - node.at) : "";
    const line = activity ? 24 : 26, height = activity ? 43 : 26, over = !this.drag.on && this.hovered === node.key;
    const ink = shown || news === "ask" || news === "done" ? t.foreground : sub || state === "idle" ? t.muted : `${t.foreground}${BESIDE}`;
    const machine = !sub && node.address.includes("/") ? node.address.split("/")[0] : null;

    const foldable = under.length > 0 && !this.filter && !urgent && (folded || over);
    const foldButton = () => quiet(h_flex().id(`fold-${node.key}`).flex_none().h(18).px(3).gap(2).items_center().rounded(4).text_size(11.5)
      .text_color(folded ? stateColor(t, mostUrgent(flatten(under).map(newsOf))) : t.dim)
      .hover(s => s.bg(t.hover)).tooltip(folded ? "Show subagents" : "Hide subagents"))
      .on_click((_e, cx) => { cx.stop_propagation(); this.fold("helpers.folded", node.key, !folded, cx); })
      .child(chevron(t, !folded)).when(folded, el => el.child(String(under.length)));
    const pinButton = () => quiet(h_flex().id(`pin-${node.key}`).flex_none().p(2).rounded(4).text_color(t.dim)
      .hover(s => s.bg(t.hover).text_color(t.foreground)).tooltip(node.pinned ? "Unpin" : "Pin to the top of its space"))
      .on_click((_e, cx) => { cx.stop_propagation(); run("terminal.pin", { terminal: node.address, pinned: !node.pinned }); })
      .child(svg(`mods/workspace-chrome/${node.pinned && over ? "pin-off" : "pin"}.svg`).size(12));

    const first = h_flex().h(line).items_center().gap(6)
      .child(text().flex_1().text_size(sub ? 12 : 12.5).text_color(ink).when(shown, el => el.font_semibold()).child(node.title))
      .when(Boolean(machine), el => el.child(text().flex_none().max_w(60).text_size(10.5).text_color(t.dim).child(machine)))
      .when(foldable, el => el.child(foldButton()))
      .when(node.kind === "agent" && (node.pinned || over), el => el.child(pinButton()))
      .child(div().flex_none().text_size(11.5).text_color(color).when(named, el => el.font_semibold())
        .child([named && STATES[state].label, time].filter(Boolean).join(" · ")));
    const second = () => text().h(16).text_size(11.5).line_height("16px").text_color(state === "wait" ? t.working : shown ? `${t.foreground}cc` : t.muted).child(activity);
    // From under its parent's icon.
    const branch = () => div().absolute().left(PAD + STEP * depth + 6).top(0).w(2).h(last ? 13 : height).border_l(1.5).border_color(t.input);

    const row = h_flex().id(`row-${node.key}`).relative().flex_none().h(height).pl(PAD + STEP * (depth + 1)).pr(8).gap(7).items_start().rounded(7)
      .bg(fill).when(!this.drag.on, el => el.hover(s => s.bg(hover))).cursor_pointer()
      .when(Boolean(node.read) && !shown, el => el.opacity(0.65))
      .tooltip([node.title, node.read ? "Done, read" : STATES[state].label, node.activity].filter(Boolean).join("\n"))
      .on_hover((entered, cx) => {
        if (entered) this.hovered = node.key;
        else if (this.hovered === node.key) this.hovered = null;
        cx.notify();
      })
      .on_click(() => node.kind === "sub" ? this.openSub(node) : this.open(node))
      .when(sub, el => el.child(branch()))
      .child(h_flex().flex_none().h(line).items_center().child(stateIcon(t, state, 13, color)))
      .child(v_flex().flex_1().min_w(0).child(first).when(Boolean(activity), el => el.child(second())));
    return [{ el: row, key: `row-${node.key}`, height }, ...(folded ? [] : under.flatMap((n, i) => this.rows(t, n, now, depth + 1, i === under.length - 1)))];
  }

  // Terminals without an agent: smaller and quieter than agents, a command in the terminal's font.
  terms(t, space, { running, free }) {
    const open = Boolean(stored("shells.open")[space.id]), alone = free.length === 1;
    const loose = free.filter(n => n.named || alone), same = free.filter(n => !n.named && !alone);
    this.prober.wanted.push(...running.filter(n => n.ask).map(n => ({ address: n.address, program: n.program })));
    const rows = [...running, ...loose].map(n => this.termLine(t, n));
    if (same.length < 2 || layoutOptions().group_shells === false) return [...rows, ...same.map(n => this.termLine(t, n))];
    const inside = !open && same.some(n => n.focused);
    const head = this.termRow(t, `terms-${space.id}`, { kind: "free", shown: inside })
      .tooltip(open ? "Hide these shells" : "Show these shells").accessibility_label(`${same.length} shells`)
      .on_click((_e, cx) => this.fold("shells.open", space.id, !open, cx))
      .child(text().flex_1().text_size(12).text_color(inside ? t.foreground : t.muted).when(inside, el => el.font_semibold()).child(`${same.length} shells`))
      .child(h_flex().flex_none().w(18).justify_center().child(chevron(t, open)));
    return [...rows, { el: head, key: `terms-${space.id}`, height: TERM }, ...(open ? same.map(n => this.termLine(t, n, 1)) : [])];
  }

  // Its row, for the list.
  termLine(t, n, depth) { return { el: this.term(t, n, depth), key: `term-${n.address}`, height: TERM }; }

  termRow(t, id, { kind, shown, depth = 0 }) {
    const [fill, hover] = rowFill(t, { active: shown, state: kind });
    return h_flex().id(id).flex_none().h(TERM).pl(PAD + STEP * (depth + 1)).pr(8).gap(7).items_center().rounded(7)
      .bg(fill).when(!this.drag.on, el => el.hover(s => s.bg(hover))).cursor_pointer()
      .child(promptIcon(t, kind, 13));
  }

  term(t, n, depth = 0) {
    const ask = n.kind === "ask", said = { ask: "Needs you", free: "Free", open: "Open" }[n.kind] ?? "Running";
    const ink = n.focused ? t.foreground : n.free ? t.muted : `${t.foreground}cc`;
    const where = n.cwd && home() && (n.cwd === home() || n.cwd.startsWith(`${home()}/`)) ? `~${n.cwd.slice(home().length)}` : n.cwd;
    return this.termRow(t, `term-${n.address}`, { kind: n.kind, shown: n.focused, depth })
      .tooltip([n.title, n.named && n.label, said, where].filter(Boolean).join("\n"))
      .accessibility_label(`Terminal ${n.title}, ${said.toLowerCase()}`).on_click(() => this.open(n))
      .child(text().flex_1().text_size(n.named ? 12 : 11.5).when(!n.named && !n.free, el => el.font_family(mono()))
        .text_color(ink).when(n.focused, el => el.font_semibold()).child(n.title))
      .when(Boolean(n.machine), el => el.child(text().flex_none().max_w(60).text_size(10.5).text_color(t.dim).child(n.machine)))
      .when(Boolean(n.folder) && !ask, el => el.child(text().flex_none().max_w(110).text_size(11).text_color(t.dim).child(n.folder)))
      .when(n.kind === "server", el => el.child(h_flex().id(`server-${n.address}`).flex_none().w(18).justify_center().child(div().size(6).rounded_full().bg(t.ansi6))))
      .when(ask, el => el.child(div().flex_none().text_size(11.5).font_semibold().text_color(t.blocked).child(`Needs you · ${duration(Date.now() - n.at)}`)));
  }

  // On a folded title: what its terminals are at.
  termsMark(t, id, kind) {
    return h_flex().id(id).flex_none().tooltip(kind === "ask" ? "A terminal needs you" : "A terminal is running").child(promptIcon(t, kind));
  }

  space(t, r, world, group) {
    const { space } = r, { now, colors, ps } = world, look = world.looks[space.id];
    const resting = !this.filter && !this.active.has(space.id);
    // Everything starts open; the person's own folds are kept ("spaces.rest": from when spaces at
    // rest were a section of their own).
    const open = Boolean(this.filter) || (stored("spaces.active")[space.id] ?? stored("spaces.rest")[space.id] ?? true);
    const git = this.facts.gitOf(space, ps);
    const terms = world.terms.get(space.id) ?? null, below = r.agents.length > 0 || Boolean(terms);
    const highlight = space.active && !(open && (r.all.some(n => n.focused) || terms && [...terms.running, ...terms.free].some(n => n.focused)));
    const [fill, hover] = rowFill(t, { active: highlight, state: open ? null : mostPressing([terms]) === "ask" ? "ask" : r.state });
    // A title even at rest: that shows on its agents first.
    const head = h_flex().id(`space-${space.id}`).flex_none().h(TITLE).px(PAD).gap(8).items_center().rounded(7)
      .bg(fill).when(!this.drag.on, el => el.hover(s => s.bg(hover))).cursor_pointer()
      .on_mouse_down("left", e => this.drag.press("space", space.id, e, () => run("space.select", { id: space.id })))
      .on_mouse_down("right", () => this.facts.menu(space))
      .child(spaceMark(space, t, colorOf(look, group, colors[space.id]), look?.icon))
      .when(Boolean(git?.linked), el => el.child(svg("mods/workspace-chrome/branch.svg").size(12).flex_none().text_color(t.dim)))
      .child(text().flex_initial().text_size(13).font_semibold().text_color(space.active ? t.foreground : `${t.foreground}${BESIDE}`)
        .child(spaceLabel(space)))
      .when(Boolean(group && space.machine), el => el.child(text().flex_none().max_w(60).text_size(10.5).text_color(t.dim).child(space.machine)))
      .child(git ? this.facts.gitTail(git, space.name, t) : div().flex_1())
      .when(resting && !open && Boolean(r.agents.length), el => el.child(h_flex().flex_none().gap(5).items_center().text_size(11.5).text_color(t.muted)
        .child(stateIcon(t, "idle", 12)).when(Boolean(r.at), el => el.child(duration(now - r.at)))))
      .child(below ? quiet(h_flex().id(`space-fold-${space.id}`).flex_none().size(18).items_center().justify_center().rounded(4)
        .hover(s => s.bg(t.hover)).tooltip(open ? "Fold" : "Expand"))
        .on_click((_e, cx) => { cx.stop_propagation(); if (!this.filter) this.fold("spaces.active", space.id, !open, cx); })
        .child(chevron(t, open)) : div().flex_none().w(18));
    // A folded space still says what is most urgent in it.
    const closed = !open && !resting && r.state && r.state !== "idle";
    if (closed) head.child(stateIcon(t, r.state, 13));
    // And, beside it, what its terminals are at.
    const pressing = open ? null : mostPressing([terms]);
    if (pressing) head.child(this.termsMark(t, `space-terms-${space.id}`, pressing));
    return [{ el: head, key: "title", height: TITLE }, ...(open ? r.agents.flatMap(n => this.rows(t, n, now)) : []), ...(open && terms ? this.terms(t, space, terms) : [])];
  }

  // What a drag aims at from a space's title or the rows under it: before the space, or after all of it.
  // A dragged group goes around the whole group instead.
  overSpace({ space }, group, after, index, cx) {
    if (!this.drag.on) return;
    if (this.drag.pressed.kind === "group") this.drag.aim(group && { kind: "order", id: group.id, after: true }, index, cx);
    else this.drag.aim({ kind: "beside", id: space.id, after }, index, cx);
  }

  // Where what is dragged will be: takes no room, so nothing moves under the pointer.
  dropLine(t, left) {
    return div().relative().flex_none().h(0).child(h_flex().id("drop-line").absolute().left(left).right(2).top(0).h(9).items_center()
      .child(div().flex_none().size(9).rounded_full().border(2.5).border_color(t.foreground).bg(t.chrome))
      .child(div().flex_1().h(3).rounded(2).bg(t.foreground)));
  }

  // Spaces added to `rows`, `wrap` drawing the line of the group they are in. The boxes that
  // answer a drag are the whole rows, gaps included, so that the mark doesn't blink between them.
  spaces(t, list, world, rows, group = null, wrap = el => el) {
    const { over } = this.drag, aimed = r => over?.kind === "beside" && over.id === r.space.id;
    list.forEach((r, i) => {
      if (aimed(r) && !over.after) rows.push({ el: wrap(this.dropLine(t, PAD - 4)) });
      if (r.space.active) this.activeAt = rows.length;
      const at = rows.length, away = this.drag.is("space", r.space.id);
      this.space(t, r, world, group).forEach(({ el, key, height }, n) => {
        const above = n ? 0 : group && i === 0 ? 3 : 8;
        rows.push({ key: `${r.space.id}/${key}`, height: height + above, el: v_flex().id(`aim-${r.space.id}${n ? `-${n}` : ""}`).flex_none()
          .on_mouse_move((e, cx) => this.overSpace(r, group, n > 0 || lowerHalf(e), at + n, cx))
          .child(wrap(v_flex().flex_none().pt(above).child(away ? el.opacity(0.35) : el))) });
      });
      if (aimed(r) && over.after) rows.push({ el: wrap(this.dropLine(t, PAD - 4)) });
    });
  }

  group(t, g, world, rows) {
    const { drag } = this, { over } = drag, fill = markFill(t, g.color);
    const open = Boolean(this.filter) || !g.folded || drag.sprung.has(g.id), active = g.rows.some(r => r.space.active);
    const lit = over?.kind === "into" && over.id === g.id, away = drag.is("group", g.id);
    const order = over?.kind === "order" && over.id === g.id;
    if (order && !over.after) rows.push({ el: this.dropLine(t, 0) });
    if (active) this.activeAt = rows.length;
    const from = rows.length;
    rows.push({ key: `group-${g.id}`, height: GROUP + ABOVE, el: this.groupHead(t, g, { open, lit, fill, active: active && !open, index: from,
      pressing: open ? null : mostPressing(g.rows.map(r => world.terms.get(r.space.id))) }) });
    const wrap = el => v_flex().flex_none().ml(INSET + 5).pl(1).border_l(1.5).border_color(`${fill}${lit ? "ff" : "4d"}`).child(el);
    if (open && g.rows.length) this.spaces(t, g.rows, world, rows, g, wrap);
    else if (open) {
      const at = rows.length;
      rows.push({ el: v_flex().flex_none().on_mouse_move((_e, cx) => this.overGroup(g, true, at, cx))
        .child(wrap(div().px(PAD).py(5).text_size(12).text_color(t.dim).child("Drag a space here."))) });
    }
    // Aimed at as a whole, or taken away as a whole.
    if (lit || away) for (let i = from; i < rows.length; i++) {
      const { el } = rows[i], end = i === rows.length - 1;
      rows[i].el = away ? el.opacity(0.35) : v_flex().relative().flex_none().bg(i === from ? "#00000000" : `${fill}26`).child(el)
        .when(i > from, box => box.child(div().absolute().left(0).top(0).bottom(0).w(2).bg(fill)).child(div().absolute().right(0).top(0).bottom(0).w(2).bg(fill)))
        .when(i > from && end, box => box.child(div().absolute().left(0).right(0).bottom(0).h(2).bg(fill)));
    }
    if (order && over.after) rows.push({ el: this.dropLine(t, 0) });
  }

  overGroup(g, after, index, cx) {
    if (!this.drag.on) return;
    this.drag.aim(this.drag.pressed.kind === "group" ? { kind: "order", id: g.id, after } : { kind: "into", id: g.id, header: true }, index, cx);
  }

  // A heading, not a block: behind a row, a color says where the person is or what is news.
  groupHead(t, g, { open, lit, fill, active, index, pressing }) {
    const label = groupLabel(g), [here, hover] = rowFill(t, { active, state: pressing === "ask" ? "ask" : g.state });
    // A filter keeps every group open.
    const click = () => { if (!this.filter) changeGroups(groups => foldGroup(groups, g.id, !g.folded)); };
    return v_flex().id(`aim-group-${g.id}`).flex_none().pt(ABOVE).on_mouse_move((e, cx) => this.overGroup(g, lowerHalf(e), index, cx))
      .child(h_flex().id(`group-${g.id}`).h(GROUP).px(PAD).gap(9).items_center().rounded(8)
      .border(2).border_color(lit ? fill : "#00000000")
      .bg(active ? here : lit ? `${fill}40` : "#00000000")
      .when(!this.drag.on, el => el.hover(s => s.bg(active ? hover : `${fill}24`))).cursor_pointer()
      .tooltip([g.name, g.state && STATES[g.state].label].filter(Boolean).join(" · ")).accessibility_label(`Group ${label}`)
      .on_mouse_down("left", e => this.drag.press("group", g.id, e, click))
      .on_mouse_down("right", () => openGroupMenu(g))
      .child(groupTile(g, t))
      .child(text().flex_initial().text_size(13).font_semibold().text_color(active ? t.foreground : fill).child(label))
      .child(div().flex_1().min_w(12).h(1).bg(`${fill}59`))
      // A folded group still says what is most urgent in it.
      .when(!open && Boolean(g.state) && !(pressing && g.state === "idle"), el => el.child(stateIcon(t, g.state, 14)))
      .when(Boolean(pressing), el => el.child(this.termsMark(t, `group-terms-${g.id}`, pressing)))
      .child(iconButton(t, `new-space-${g.id}`, "plus", "New space in this group", (_e, cx) => this.newSpace(g.id, cx), 22))
      .child(chevron(t, open)));
  }

  // What is dragged, beside the pointer.
  dragLabel(t, sp, groups, world) {
    const { pressed: { kind, id }, at } = this.drag, space = sp.find(s => s.id === id), group = groups.find(g => g.id === id);
    if (!at || !(kind === "space" ? space : group)) return null;
    const owner = kind === "space" ? groups.find(g => g.spaces.includes(id)) : group, look = world.looks[id];
    const color = kind === "space" ? colorOf(look, owner, world.colors[id]) : group.color;
    const name = kind === "space" ? spaceLabel(space) : groupLabel(group);
    const width = Math.min(230, at.width - 8, 56 + 7.5 * name.length); // kept inside the list: nothing is drawn beyond it
    return h_flex().id("drag-label").absolute().left(Math.max(4, Math.min(at.x + 14, at.width - width - 4))).top(Math.max(4, Math.min(at.y + 12, at.height - 40)))
      .h(34).max_w(width).px(10).gap(8).items_center().rounded(8).bg(t.popover).border(1.5).border_color(markFill(t, color)).shadow_lg()
      .child(kind === "space" ? spaceMark(space, t, color, look?.icon) : groupTile(group, t, 20))
      .child(text().text_size(13).font_semibold().text_color(t.foreground).child(name));
  }

  newGroup(t) {
    return h_flex().id("new-group").flex_none().h(28).mt(8).px(PAD).gap(8).items_center().rounded(7).text_size(12).text_color(t.dim)
      .cursor_pointer().hover(s => s.bg(t.hover).text_color(t.foreground)).on_click(() => openGroupEditor({}))
      .child(icon("plus", 13)).child("New group");
  }

  // Below the list, so that showing it moves no row.
  dropOut(t) {
    const lit = this.drag.over?.kind === "out";
    return h_flex().id("drop-out").flex_none().h(42).mx(8).my(6).gap(8).items_center().justify_center().rounded(9)
      .border(lit ? 2 : 1.5).when(!lit, el => el.border_dashed()).border_color(lit ? t.foreground : t.muted).bg(lit ? t.selected : t.hover)
      .text_size(12.5).font_medium().text_color(lit ? t.foreground : t.muted)
      .on_mouse_move((_e, cx) => this.drag.aim({ kind: "out" }, null, cx))
      .child(icon("minus", 14)).child("Remove from group");
  }

  render(t, width, cx) {
    const { now, sp, tree, groups } = this.model();
    const ms = machines(), counts = countStates(tree), world = this.world(now, sp);
    const { found, asks } = this.terminals(tree, sp, world.ps);
    counts.ask += asks.length;
    world.terms = this.filtered(found);
    const { loose, groups: shown } = arrange(filterTree(tree, this.filter, new Set(world.terms.keys())), groups);
    const sections = this.facts.machineSections(sp);
    const rows = [];
    this.activeAt = -1;
    if (!sections.length) this.spaces(t, loose, world, rows);
    else for (const name of sections) {
      const mine = loose.filter(r => (r.space.machine ?? null) === name);
      if (this.filter && !mine.length) continue;
      const head = this.facts.machineHead(name, t, ms, !sp.some(s => (s.machine ?? null) === name));
      rows.push(...head.rows.map(el => ({ el })));
      if (head.open) this.spaces(t, mine, world, rows);
    }
    // A group can hold spaces of several machines: groups come after them all.
    for (const g of shown) if (!this.filter || g.rows.length) this.group(t, g, world, rows);
    this.drag.count = rows.length;
    // Nothing moves by itself during a drag, whose rows are counted, nor when a counter is clicked.
    const placed = this.motion.place(rows, { scene: this.drag.on || !sp.length ? null : `tree ${this.filter ?? ""}`, now, cx });
    this.activeAt = placed.at(this.activeAt);
    // Another space came on screen: bring its row into view.
    const active = sp.find(s => s.active)?.id;
    if (active !== this.revealed && this.activeAt >= 0) {
      this.revealed = active;
      this.scroll.scroll_to_item(this.activeAt);
    }
    const cards = this.filter ? { height: 0, el: null } : this.cards(t, tree, asks, now);
    return v_flex().size_full().min_h(0).text_size(13)
      .id("clockworks-list").relative().when(this.drag.on, el => el.cursor_grabbing())
      .on_window_mouse_move((e, cx) => this.drag.move(e, cx))
      .on_window_mouse_up("left", (_e, cx) => this.drag.release(cx))
      .on_mouse_move((_e, cx) => this.drag.settle(cx))
      .child(this.counters(t, counts, width))
      // Always there, so that it opens and closes.
      .child(slide(v_flex().id("for-you-room").flex_none(), cards.height).children([cards.el].filter(Boolean)))
      .child(v_flex().id("clockworks-tree").flex_1().min_h(0).px(7).pb(8).overflow_y_scrollbar().mode("hover").track_scroll(this.scroll)
        .on_window_mouse_move(e => this.drag.moveInTree(e))
        .children(placed.els)
        .when(rows.length === 0, el => el.child(div().px(9).py(8).text_size(12).text_color(t.muted)
          .child(this.filter ? "Nothing in this state." : "No open space.")))
        .when(!this.filter && sp.length > 0, el => el.child(this.newGroup(t))))
      .when(this.drag.grouped, el => el.child(this.dropOut(t)))
      .children([this.updates.notice(t, false)].filter(Boolean))
      .children(this.drag.on ? [this.dragLabel(t, sp, groups, world)].filter(Boolean) : []);
  }

  // ----------------------------------------------------------------- rail

  rail(t) {
    const { now, sp, tree, groups } = this.model();
    const world = this.world(now, sp), { loose } = arrange(tree, groups);
    world.asks = this.terminals(tree, sp, world.ps).asks;
    const cells = v_flex().id("clockworks-rail").flex_1().min_h(0).px(6).gap(4).overflow_y_scrollbar().mode("hover").track_scroll(this.scroll)
      .children([...loose.map(r => this.railSpace(t, r, world)),
        ...groups.flatMap(g => [this.railGroup(t, g, world), ...(g.folded ? [] : g.rows.map(r => this.railSpace(t, r, world, g)))])]);
    return v_flex().size_full().min_h(0).child(cells).children([this.updates.notice(t, true)].filter(Boolean));
  }

  railSpace(t, { space, all, state }, world, group = null) {
    // The rail shows no terminal, but one that waits for an answer.
    const agent = all.find(n => n.state === "ask"), shell = agent ? null : world.asks.find(n => n.space === space.id), ask = agent ?? shell;
    const look = world.looks[space.id];
    const label = [space.name, space.machine, shell ? "A terminal needs you" : state && STATES[state].label].filter(Boolean).join(" · ");
    const [fill, hover] = rowFill(t, { active: space.active, state: ask ? "ask" : state });
    return h_flex().id(`rail-${space.id}`).flex_none().h(34).gap(8).items_center().justify_center().rounded(7)
      .bg(fill).hover(s => s.bg(hover)).cursor_pointer()
      .tooltip(label).accessibility_label(label)
      .on_click(() => ask ? this.open(ask) : run("space.select", { id: space.id }))
      .on_mouse_down("right", () => this.facts.menu(space))
      .child(spaceMark(space, t, colorOf(look, group, world.colors[space.id]), look?.icon, 10))
      .child(shell ? promptIcon(t, "ask", 15) : state ? stateIcon(t, state, 15) : div().size(15).flex_none());
  }

  // A line, then the group's tile over its spaces; folded, the tile stands for them all.
  railGroup(t, g, world) {
    const shell = g.folded && g.state !== "ask" && g.rows.some(r => world.asks.some(n => n.space === r.space.id));
    const label = [g.name, shell ? "A terminal needs you" : g.folded && g.state && STATES[g.state].label].filter(Boolean).join(" · ");
    const active = g.folded && g.rows.some(r => r.space.active), [fill, hover] = rowFill(t, { active, state: shell ? "ask" : g.folded ? g.state : null });
    return v_flex().flex_none().pt(4).border_t(1).border_color(t.border).child(
      h_flex().id(`railgroup-${g.id}`).flex_none().h(30).gap(6).items_center().justify_center().rounded(7)
        .bg(fill).hover(s => s.bg(hover)).cursor_pointer().tooltip(label).accessibility_label(`Group ${label}`)
        .on_click(() => changeGroups(groups => foldGroup(groups, g.id, !g.folded)))
        .on_mouse_down("right", () => openGroupMenu(g))
        .child(groupTile(g, t)).when(shell, el => el.child(promptIcon(t, "ask", 15)))
        .when(g.folded && Boolean(g.state) && !shell, el => el.child(stateIcon(t, g.state, 15))));
  }
}
