// "Update available": the one network request of this mod, the notice, and its window.
// Nothing is installed without a click, and the answer only ever gives a version number.
import { div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { appHome, checking, closeOverlay, exec, home, layoutOptions, openOverlay, props, readTextFile, run, setShared, settings, shared, spaces, window, writeTextFile } from "herdr";
import { LONGEST, VERSION_URL, announced, isDue, parseVersion, readState, shellQuote, switchedOff } from "./version.js";
import { quiet, text } from "./ui.js";

const STATE = "clockworks.update";
const TIMEOUT = 10000, START = 5000, LOOK = 60000; // LOOK: how often to see whether a check is due
const REPO = "https://github.com/clockworksfr/herdr-layout";
const FOLDER = () => `${appHome()}/mods/clockworks-side`;
const SOURCE = () => `${appHome()}/clockworks-source`; // written by install.sh

// Only a plain yes: without the option (another layout, options not read yet), no request.
const wanted = () => layoutOptions().update_notice === true;
const state = () => readState(shared(STATE));
const readInstalled = async () => { try { return parseVersion(await readTextFile(`${FOLDER()}/VERSION`)); } catch { return null; } };

async function ask() {
  const answer = await fetch(VERSION_URL, { headers: { Range: `bytes=0-${LONGEST - 1}` } });
  return answer.ok && answer.url === VERSION_URL ? parseVersion(await answer.text()) : null;
}

// One request, and what it says remembered. False without an answer.
async function askNow(cx, now) {
  // Counted as a failure until it answers. Every copy of this mod sees it at once, and so does
  // the next start: neither asks again.
  const before = state();
  setShared(STATE, { ...before, at: now, fails: before.fails + 1 });
  let version = null;
  try {
    // No way to cancel a request here: a late answer is ignored.
    version = await Promise.race([ask(), new Promise(done => cx.timer.after(TIMEOUT, () => done(null)))]);
  } catch {}
  if (version) setShared(STATE, { ...state(), version, fails: 0 });
  return Boolean(version);
}

export class Updates {
  constructor(cx, live) {
    this.live = live;
    this.visible = true; // the start has its own look
    this.installed = null;
    cx.spawn(async cx => { this.installed = await readInstalled(); cx.notify(); });
    if (!live) return;
    this.look = cx => cx.spawn(cx => this.check(cx));
    cx.timer.after(START, this.look);
    cx.timer.every(LOOK, this.look);
  }

  // At each drawing. A window shown for a few seconds at a time would miss every timer: coming
  // back is a moment to look too.
  follow(cx) {
    if (!this.live) return;
    const visible = window()?.visible === true, wish = layoutOptions().check_updates;
    if (visible && !this.visible) cx.timer.after(0, this.look);
    this.visible = visible;
    if (wish === false) Object.assign(this, { seenOff: true, serving: false });
    if (wish !== true || this.serving) return;
    this.serving = true;
    cx.timer.after(0, cx => cx.spawn(() => this.serve()));
  }

  // Settings has no button for a mod: a switch that goes back off by itself is one. If it can't
  // (settings.json is read-only), it works once per click, never by itself at the next start.
  async serve() {
    const path = `${appHome()}/settings.json`;
    let off = null;
    try {
      const text = await readTextFile(path);
      off = switchedOff(text);
      if (off) await writeTextFile(path, off, text);
    } catch { off = null; }
    if (off || this.seenOff) openUpdateWindow(true);
  }

  async check(cx, now = Date.now()) {
    if (!wanted() || !this.installed || !window()?.visible || !isDue(state(), now)) return;
    await askNow(cx, now);
  }

  version() { return wanted() ? announced(state(), this.installed) : null; }

  notice(t, narrow) {
    const version = this.version();
    if (!version) return null;
    const label = `Update available: cw-herdr ${version}`;
    const row = quiet(h_flex().id("update-notice").flex_none().h(30).items_center().rounded(8).cursor_pointer()
      .text_size(12).text_color(t.muted).hover(s => s.bg(t.hover).text_color(t.foreground)).tooltip(label).accessibility_label(label))
      .on_click(() => openUpdateWindow())
      .child(svg("mods/clockworks-side/icons/update.svg").size(14).flex_none().text_color(t.accent));
    return narrow ? row.mx(6).mb(4).justify_center()
      : row.mx(7).mb(6).px(8).gap(8).child(text().flex_1().child("Update available")).child(div().flex_none().text_size(11.5).text_color(t.dim).child(version));
  }
}

export const openUpdateWindow = ask => openOverlay({ mod: "clockworks-side", kind: "dialog", width: 480, props: { menu: "update", ...(ask && { ask: true }) } });

// update.sh --check says why a clone can't be updated from here.
const CLONE_PROBLEMS = {
  11: "is on another branch. Switch it to main, then run:",
  12: "has local changes. Commit them or put them away, then run:",
};
const AGENT = `Update the cw-herdr layout from ${REPO}, following "Layouts and mods other people made" in Herdr's AGENTS.md. Keep the quota path of my layouts/cw-herdr.json.`;

export class UpdateWindow {
  constructor(cx) {
    this.installed = null;
    this.clone = null; // where install.sh ran from
    this.check = null; // update.sh --check's exit code; null until it's known
    this.copied = null;
    this.focus = cx.focus_handle();
    this.focus.focus();
    cx.spawn(async cx => { await this.look(); cx.notify(); });
    this.asking = false;
    this.silent = false; // the last request had no answer
    if (props().ask) this.ask(cx);
  }

  // Asked for by a click, so whatever the notice option says.
  ask(cx) {
    if (this.asking) return;
    Object.assign(this, { asking: true, silent: false });
    if (checking()) return;
    cx.spawn(async cx => {
      this.silent = !(await askNow(cx, Date.now()));
      this.asking = false;
      cx.notify();
    });
  }

  async look() {
    this.installed = await readInstalled();
    let clone = null, check = 10;
    try {
      clone = (await readTextFile(SOURCE()))?.replace(/\n$/, "") || null;
      if (clone && window()?.platform !== "windows") check = (await exec("sh", [`${FOLDER()}/update.sh`, "--check", clone], { timeout: 10000 })).code;
    } catch {}
    Object.assign(this, { clone, check });
  }

  close() { closeOverlay(props().overlay); }

  // In a new tab on this computer, where the person sees it run. The path is an argument of its own.
  update() {
    const argv = ["sh", `${FOLDER()}/update.sh`, this.clone, appHome()], here = spaces().filter(s => !s.machine);
    const space = here.find(s => s.active) ?? here[0];
    this.close();
    if (space) run("tab.new", { space: space.id, name: "Update cw-herdr", folder: home(), argv });
    else run("space.new", { machine: "", name: "Update cw-herdr", folder: home(), argv });
  }

  skip(version) {
    this.close();
    setShared(STATE, { ...state(), skipped: version });
  }

  copyBox(t, id, content, mono) {
    const done = this.copied === id;
    return h_flex().flex_none().gap(10).items_start().p(10).rounded(8).bg(t.background).border(1).border_color(t.border)
      .child(v_flex().flex_1().min_w(0).gap(2).text_size(12).line_height("18px").text_color(t.foreground)
        .when(mono, el => el.font_family(settings().font_family ?? "JetBrains Mono"))
        .children(content.split("\n").map(line => div().min_w(0).child(line))))
      .child(h_flex().id(`update-copy-${id}`).flex_none().h(24).px(9).items_center().rounded(6).bg(t.raised).text_size(11.5).text_color(done ? t.ansi10 : t.foreground)
        .cursor_pointer().hover(s => s.bg(t.selected)).on_click((_e, cx) => { cx.write_to_clipboard(content); this.copied = id; cx.notify(); })
        .child(done ? "Copied" : "Copy"));
  }

  render(t) {
    const version = state().version, newer = !this.asking && !this.silent && Boolean(announced({ version }, this.installed));
    const about = value => div().text_size(13).line_height("19px").text_color(t.muted).child(value);
    const button = (id, label, bg, color, action) => h_flex().id(id).flex_none().h(34).px(14).items_center().rounded(8).bg(bg).text_color(color)
      .text_size(13).font_semibold().cursor_pointer().hover(s => s.opacity(0.88)).on_click(action).child(label);
    const fact = (label, value, color) => h_flex().gap(10).text_size(13).child(div().w(76).flex_none().text_color(t.muted).child(label))
      .child(div().font_semibold().text_color(color).child(value ?? "…"));
    const where = this.clone && (this.clone.startsWith(`${home()}/`) ? `~${this.clone.slice(home().length)}` : this.clone);
    const ready = this.check === 0, problem = CLONE_PROBLEMS[this.check];
    const body = this.asking ? [about("Looking for a new version…")]
      : this.silent ? [about("GitHub didn’t answer. Try again in a moment.")]
      : this.check === null ? [about("Looking at how it was installed…")]
      : !newer ? [about(this.installed ? "cw-herdr is up to date." : "The installed version can’t be read.")]
      : ready ? [about(`Updates your clone in ${where}, then installs it, in a new tab where you can follow it. Your groups, options and quota path are kept, and the version it replaces is saved.`)]
      : [
        about(problem ? `Your clone in ${where} ${problem}` : "No clone to update from here. In a folder of your choice, run:"),
        this.copyBox(t, "commands", problem ? `cd ${shellQuote(this.clone)}\ngit pull --ff-only origin main && ./install.sh`
          : `git clone ${REPO}.git\ncd herdr-layout && ./install.sh`, true),
        about("Or ask an agent in Herdr:"),
        this.copyBox(t, "agent", AGENT, false),
      ];
    return v_flex().id("update-window").track_focus(this.focus).w_full().min_h(0).p(20).gap(14).bg(t.popover).text_color(t.foreground)
      .on_key_down((e, cx) => { if (e.key === "escape") { this.close(); cx.stop_propagation(); } })
      .child(div().text_size(18).font_semibold().child(newer ? "Update available" : "cw-herdr"))
      .child(v_flex().gap(4).child(fact("Installed", this.installed, t.foreground)).when(newer, el => el.child(fact("Available", version, t.ansi10))))
      .children(body)
      .child(h_flex().flex_none().gap(8).items_center()
        .when(newer, el => el.child(button("update-skip", "Skip this version", "#00000000", t.muted, () => this.skip(version))))
        .when(!newer && !this.asking, el => el.child(button("update-check", "Check now", "#00000000", t.muted, (_e, cx) => { this.ask(cx); cx.notify(); })))
        .child(div().flex_1())
        .child(button("update-close", ready && newer ? "Later" : "Close", t.raised, t.foreground, () => this.close()))
        .when(ready && newer, el => el.child(button("update-now", "Update now", t.accent, t.accent_foreground, () => this.update()))));
  }
}
