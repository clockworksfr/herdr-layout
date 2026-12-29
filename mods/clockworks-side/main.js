// "ClockWorks": one sidebar for spaces, their agents and their subagents.
// Built on Herdr's shipped sheet-side mod (Apache-2.0, see NOTICE). One mod: three blocks
// (props.part: "top", "list", "foot"), the pane showing a subagent's journal ("journal") and the
// popups it opens on itself (props.menu).
import { View, div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { checking, home, keys, layout, openOverlay, props, readTextFile, run, spaces, theme, updates, window } from "herdr";
import { GroupEditor } from "./editor.js";
import { SideList } from "./list.js";
import { quotaLevel, readQuota, timeLeft, duration } from "./logic.js";
import { SidebarMenu, formatShortcut } from "./menus.js";
import { DEFAULT_SIDEBAR_WIDTH, SIDEBAR, expanded, findNode, rememberWidth, sidebarMode, toggleSidebar } from "./sidebar.js";
import { JournalPanel } from "./panel.js";
import { UpdateWindow } from "./updates.js";
import { iconButton, quiet, text } from "./ui.js";

const QUOTA_FILE = "~/.claude/quota.json";

export default class ClockWorksSide extends View {
  init(_props, cx) {
    const options = props();
    if (options?.menu === "group-edit") { this.menu = new GroupEditor(cx, options); return; }
    if (options?.menu === "update") { this.menu = new UpdateWindow(cx); return; }
    if (options?.menu) { this.menu = new SidebarMenu(options, cx); return; }
    this.part = options?.part ?? "list";
    const live = !checking();
    if (this.part === "list") this.list = new SideList(cx, live);
    if (this.part === "journal") this.panel = new JournalPanel(cx, live, options);
    if (this.part === "foot") {
      this.quotaPath = (options?.quota ?? QUOTA_FILE).replace(/^~(?=\/)/, home());
      this.readQuota(cx);
      // Even while the window is hidden: one tiny file, and it is up to date when the person comes back.
      if (live) cx.timer.every(20000, cx => this.readQuota(cx));
    }
  }

  readQuota(cx) {
    cx.spawn(async cx => {
      let text = null;
      try { text = await readTextFile(this.quotaPath); } catch {}
      const minute = Math.floor(Date.now() / 60000);
      if (text === this.quotaText && minute === this.quotaMinute) return;
      this.quotaText = text;
      this.quotaMinute = minute; // the time left counts down
      cx.notify();
    });
  }

  // ------------------------------------------------------------------ top

  search(t, mac, width) {
    const hint = formatShortcut(keys().find(k => k.section === "global" && k.action === "app.palette")?.keys, mac);
    return quiet(h_flex().id("clockworks-search").h(28).flex_1().min_w(0).items_center().justify_between().px(10).gap(8).rounded(7)
      .bg(t.hover).text_color(t.muted).hover(s => s.bg(t.selected).text_color(t.foreground)).cursor_pointer())
      .on_click(() => run("app.palette"))
      .child(text().text_size(12.5).child("Search or run"))
      .when(Boolean(hint) && width >= 240, el => el.child(div().flex_none().text_size(11).text_color(t.muted).child(hint)));
  }

  top(t, narrow, width) {
    const mac = window()?.platform === "macos";
    const lights = mac && !window()?.fullscreen && window()?.titlebar === "none";
    if (narrow) return h_flex().size_full().pt(11).items_center().justify_center()
      .when(!lights, el => el.child(this.foldButton(t, true)));
    const add = iconButton(t, "clockworks-new-space", "plus", "New space", () => run("space.new"), 28);
    // macOS draws its window buttons over this row: the search keeps clear of them.
    return h_flex().size_full().pt(11).pl(lights ? 78 : 8).pr(8).gap(6).items_center().child(this.search(t, mac, width)).child(add);
  }

  foldButton(t, narrow, size = 26) {
    const label = narrow ? "Expand sidebar" : sidebarMode() === "hide" ? "Hide sidebar" : "Fold sidebar";
    return iconButton(t, "clockworks-fold", "sidebar", label, toggleSidebar, size);
  }

  // --------------------------------------------------------------- footer

  buttons(t, narrow) {
    const machine = spaces().find(s => s.active)?.machine ?? null;
    const { app, mode } = updates();
    const waiting = Boolean(app.ready || (app.available && !(mode === "auto" && app.downloading)));
    const list = [
      iconButton(t, "clockworks-machines", machine ? "server" : "monitor", `Machine: ${machine ?? "this computer"}`,
        () => openOverlay({ mod: "clockworks-side", kind: "popup", width: 232, height: 320, props: { menu: "machines" } }), 22),
      iconButton(t, "clockworks-settings", "settings", waiting ? "Settings (update available)" : "Settings", () => run("app.settings"), 22).relative()
        .when(waiting, el => el.child(div().absolute().top(2).right(2).size(5).rounded_full().bg(t.accent))),
    ];
    return narrow ? list : [...list, this.foldButton(t, false, 22)];
  }

  footer(t, narrow) {
    const now = Date.now(), quota = readQuota(this.quotaText, now);
    const windows = [["5h", quota.fiveHour], ["7d", quota.sevenDay]];
    const tone = (w, usual) => ({ high: t.blocked, warn: t.working, none: t.dim })[quotaLevel(w.percent)] ?? usual;
    const about = ([label, w]) => w.percent !== null
      ? `${label}: ${w.percent}% used${w.left === null ? "" : `, resets in ${timeLeft(w.left)}`}`
      : `${label}: ${w.expired ? "window ended, waiting for new figures" : "unknown"}`;
    const tip = quota.known
      ? ["Claude Code limits", ...windows.map(about), quota.updatedAt && `Updated ${duration(now - quota.updatedAt)} ago`].filter(Boolean).join("\n")
      : "Claude Code limits aren’t set up: see quota.sh in mods/clockworks-side.";
    const value = w => w.percent === null ? "–" : narrow ? String(w.percent) : `${w.percent}%`;

    if (narrow) return v_flex().size_full().px(4).pt(5).items_center().border_t(1).border_color(t.border)
      .child(v_flex().id("quota-rail").items_center().tooltip(tip).children(windows.map(([label, w]) =>
        h_flex().h(17).gap(4).text_size(11.5).text_color(t.muted).child(label)
          .child(div().font_semibold().text_color(tone(w, t.foreground)).child(value(w))))))
      .child(h_flex().mt(3).gap(2).children(this.buttons(t, true)));

    const row = ([label, w], side) => h_flex().h(22).gap(10).items_center().text_size(12).text_color(t.muted)
      .child(h_flex().id(`quota-${label}`).flex_1().min_w(0).h(22).gap(10).items_center().tooltip(tip).accessibility_label(about([label, w]))
        .child(div().w(22).flex_none().child(label))
        .child(div().flex_1().min_w(20).h(5).rounded(3).bg(t.selected).overflow_hidden()
          .when(w.percent !== null, el => el.child(div().h(5).w(`${Math.max(w.percent, 1)}%`).rounded(3).bg(tone(w, t.accent)).opacity(quota.old ? 0.5 : 1))))
        .child(h_flex().w(38).flex_none().justify_end().font_semibold().text_color(quota.old ? t.muted : tone(w, t.foreground)).child(value(w))))
      .child(side);
    const left = !quota.known ? "not set up" : quota.fiveHour.expired ? "ended" : quota.fiveHour.left === null ? "" : `${timeLeft(quota.fiveHour.left)} left`;
    return v_flex().size_full().px(14).pt(9).gap(2).border_t(1).border_color(t.border)
      .child(row(windows[0], h_flex().w(76).flex_none().justify_end().whitespace_nowrap().text_size(11.5).text_color(t.muted).child(left)))
      .child(row(windows[1], h_flex().w(76).flex_none().justify_end().gap(4).children(this.buttons(t, false))));
  }

  render(cx) {
    const t = theme();
    if (this.menu) return this.menu.render(t);
    if (this.panel) return this.panel.render(t);
    const root = layout(), node = findNode(root, SIDEBAR.id);
    const width = node?.size?.px ?? DEFAULT_SIDEBAR_WIDTH, narrow = !expanded(width);
    if (this.part === "top") { rememberWidth(root, node); return this.top(t, narrow, width); }
    if (this.part === "foot") return this.footer(t, narrow);
    this.list.updates.follow(cx);
    return narrow ? this.list.rail(t) : this.list.render(t, width, cx);
  }
}
