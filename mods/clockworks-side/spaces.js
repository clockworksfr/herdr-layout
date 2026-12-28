// Spaces: their colors, git facts, machines, menu and drag. Adapted from Herdr's shipped
// sheet-side mod (Apache-2.0, see NOTICE): the list itself is drawn by list.js, and spaces are
// never reordered here on their own (the shipped one moves worktrees under their checkout).

import { div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { spaces, machines, panes, run, openOverlay, exec, hc, shared, setShared, watchFolder, window, layoutOptions, settings } from "herdr";
import { AUTOMATIC, DEFAULT_COLOR, GROUPS, LOOKS, OWN_COLORS, pack, readGroups, readLooks, sharedColor } from "./groups.js";

// Where a space is now: its first terminal's live folder, else where it was made.
// `ps`: panes(), read once by the caller (each read copies every pane).
export function place(s, ps) {
  const tabs = new Set((s.tabs ?? []).map((c) => c.id));
  return ps.find((p) => tabs.has(p.tab) && p.cwd)?.cwd || s.folder;
}

function spaceLocations(sp, ps) {
  const spaceByTab = new Map();
  const cwdBySpace = new Map();
  for (const s of sp) for (const tab of s.tabs ?? []) spaceByTab.set(tab.id, s.id);
  // Pane order decides the first live folder, even for a space with multiple tabs.
  for (const pane of ps) {
    const id = spaceByTab.get(pane.tab);
    if (id && pane.cwd && !cwdBySpace.has(id)) cwdBySpace.set(id, pane.cwd);
  }
  const locations = sp.map(s => {
    const machine = s.machine ?? null;
    const cwd = cwdBySpace.get(s.id) ?? s.folder;
    return { machine, cwd, key: JSON.stringify([machine, cwd]) };
  });
  return { spaceByTab, locations };
}
// A space's name and its git tail never shrink below this, so a short one ("api")
// stays readable instead of turning into an ellipsis next to a long branch.
const SIDE_MIN = 48;
const base = (path) => path.replace(/\/+$/, "").split("/").pop();
// A repo's name from its git folder: the folder holding .git, a bare repo's own
// name, or the folder holding a hidden bare repo (<project>/.bare).
const repoName = (common) => {
  if (common.endsWith("/.git")) return base(common.slice(0, -5));
  const own = base(common);
  return own === ".bare" ? base(common.slice(0, -own.length - 1)) : own.replace(/\.git$/, "");
};
// Changes made outside Herdr (an editor's save, a commit in another app): looked
// for this often, in repos the list shows, while the window is in front.
const FALLBACK = 60000;
// Places looked at together (two git runs each). All at once, a few hundred spaces
// run out of the app's open files (256 when started from the Dock on macOS) or
// past a machine core's 16 running execs, and those spaces wait for FALLBACK.
const AT_ONCE = 6;

// Both runs, finished: a place isn't done while one of its runs still holds a slot.
async function both(a, b) {
  const done = await Promise.allSettled([a, b]);
  const failed = done.find((d) => d.status === "rejected");
  if (failed) throw failed.reason;
  return done.map((d) => d.value);
}

// A colored square with the space's first letter, or its leading emoji. Theme colors can be
// too pale under a letter, so color names map to one strong color per hue, light and dark alike.
const STRONG = { ansi6: "#1b8a7e", ansi3: "#c8653a", ansi4: "#3f74d9", ansi5: "#7461e0", ansi2: "#2f8f55", ansi1: "#c24f84",
  ...Object.fromEntries(Object.entries(OWN_COLORS).map(([token, [, light]]) => [token, light])) };
const lettersOn = () => layoutOptions().space_marks === "letter";
// The color a space shows: the swatches in its menu use the same one.
export const markFill = (t, color) => lettersOn() && STRONG[color ?? DEFAULT_COLOR] || colorFill(t, color);
const luminance = hex => {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map(c => c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const letterMark = (name, fill, size, text) => h_flex().size(size).flex_none().rounded(5).bg(fill)
  .items_center().justify_center().text_size(text).font_bold()
  // White on the strong colors; on a custom color, whichever of white or near-black reads better.
  .text_color(/^#[0-9a-f]{6}$/i.test(fill) && !Object.values(STRONG).includes(fill) && luminance(fill) > 0.18 ? "#1b1b1b" : "#ffffff")
  .child(EMOJI.exec(name)?.[0] ?? ([...name][0]?.toUpperCase() ?? "?"));

const isDark = () => settings().dark !== false;
const colorFill = (t, color) => OWN_COLORS[color] ? sharedColor(color, isDark())
  : typeof color === "string" && /^#[0-9a-f]{6}$/i.test(color) ? color : t[color ?? DEFAULT_COLOR] ?? t[DEFAULT_COLOR];

// Keep the whole leading emoji in the avatar (same rule in spaces and picker).
// Newer pictographs such as 🖥 may be drawn as emoji without VS16. A trailing
// selector, modifier or joiner can signal that we matched only part of a glyph.
const EMOJI = /^(?:[#*0-9]\uFE0F?\u20E3|\p{Regional_Indicator}{2}|(?:\p{Emoji_Presentation}|(?=[\u{1F000}-\u{1FFFF}])\p{Extended_Pictographic}|\p{Extended_Pictographic}(?=\uFE0F)|\p{Emoji_Modifier_Base}(?=\p{Emoji_Modifier}))\uFE0F?[\p{Emoji_Modifier}\u{E0020}-\u{E007F}]*(?:\u200D\p{Extended_Pictographic}\uFE0F?\p{Emoji_Modifier}?)*)(?![\p{Grapheme_Extend}\p{Emoji_Modifier}\u200D])/u;

export const groupIcon = (name, size) => svg(`mods/clockworks-side/icons/groups/${name}.svg`).size(size).flex_none();

// A space's mark: the icon picked for it, its leading emoji, a colored dot, or a colored letter.
export function spaceMark(space, t, color, icon, size = 9) {
  const emoji = EMOJI.exec(space.name)?.[0], fill = markFill(t, color);
  if (icon) return lettersOn()
    ? h_flex().size(size + 8).flex_none().rounded(5).bg(fill).items_center().justify_center().text_color("#ffffff").child(groupIcon(icon, size + 3))
    : groupIcon(icon, size + 5).text_color(fill);
  if (lettersOn()) return letterMark(space.name, fill, size + 8, 10);
  return emoji ? div().flex_none().text_size(size + 3).child(emoji) : div().size(size).flex_none().rounded(3).bg(fill);
}

const withoutEmoji = name => name.slice(EMOJI.exec(name)?.[0].length ?? 0).trimStart() || name;
export const spaceLabel = space => lettersOn() ? space.name : withoutEmoji(space.name);
export const groupLabel = group => withoutEmoji(group.name);

// A group's tinted tile: the emoji its name starts with, else its icon.
export function groupTile({ name, color, icon }, t, size = 22) {
  const fill = markFill(t, color), emoji = EMOJI.exec(name)?.[0], inner = Math.round(size * 0.64);
  return h_flex().size(size).flex_none().rounded(Math.round(size * 0.27)).bg(`${fill}2e`).items_center().justify_center()
    .child(emoji ? div().text_size(inner - 1).child(emoji) : groupIcon(icon, inner).text_color(fill));
}

// The groups and what the person picked for a space, in Herdr's shared state: the sidebar, its
// menus and the edit window are separate copies of this mod.
export const currentGroups = () => readGroups(shared(GROUPS));
export const changeGroups = change => setShared(GROUPS, pack(change(currentGroups())));
export const looks = () => readLooks(shared(LOOKS));
// Also in the store the shipped sidebar reads, in a form it can draw.
export const setSharedColor = (space, token) =>
  setShared("space.colors", { ...(shared("space.colors") ?? {}), [space]: sharedColor(token, isDark()) });
export function setLook(space, patch) {
  const all = looks(), look = Object.fromEntries(Object.entries({ ...all[space], ...patch }).filter(([, value]) => value));
  setShared(LOOKS, { ...all, [space]: look });
}

export const openGroupMenu = group => openOverlay({ mod: "clockworks-side", kind: "popup", width: 240, height: 160, props: { menu: "group", group: group.id } });
// `group`: the one to change; none: a new one, with `space` in it. A click beside it keeps it open.
export const openGroupEditor = ({ group, space }) =>
  openOverlay({ mod: "clockworks-side", kind: "dialog", modal: true, width: 520, props: { menu: "group-edit", group, space } });

const MACHINE_STATES = { unreachable: "injoignable", asleep: "en veille", connecting: "connexion…", needs_login: "connexion requise" };

export async function coreMachines() {
  const result = await hc(["machine", "ls", "--json"]);
  return result.code === 0 ? (JSON.parse(result.stdout).machines ?? []).filter(m => !m.temporary) : null;
}

export class SpaceFacts {
  constructor(cx, live) {
    this.persist = live;
    this.git = {}; // location key -> { name, branch, ahead, behind, repo, linked }, null: not a repo
    this.checked = {}; // location key -> when it was last looked at
    this.unsure = new Set(); // locations git couldn't answer for (a machine away)
    this.pending = new Set(); // locations to look at next
    this.busy = {}; // pane -> an agent working or a program in front of its shell
    this.ready = {}; // machine -> its layout was readable at the last look
    this.at = {}; // space -> its location key at the last look
    this.watching = new Map(); // local repos' pending folder watches
    this.machines = [];
    this.machinesLoaded = false;
    try {
      this.reconnecting = JSON.parse(localStorage.getItem("machines.reconnecting") ?? "{}");
      if (!this.reconnecting || typeof this.reconnecting !== "object" || Array.isArray(this.reconnecting)) this.reconnecting = {};
      for (const state of Object.values(this.reconnecting)) state.busy = false;
    } catch { this.reconnecting = {}; }
    try { this.folded = new Set(JSON.parse(localStorage.getItem("machines.folded") ?? "[]")); } catch { this.folded = new Set(); }
    if (!live) return;
    this.refreshMachines(cx);
    cx.timer.every(15000, cx => { if (window()?.visible) this.refreshMachines(cx); });
    // Refresh only when the refs could have changed (see `due`).
    cx.timer.every(250, cx => { if (window()?.visible) this.checkNew(cx); });
  }

  save(key, value) {
    if (this.persist) localStorage.setItem(key, JSON.stringify(value));
  }

  checkNew(cx) {
    const now = Date.now();
    const sp = spaces(), ms = machines();
    const due = this.due(now, sp, panes(), ms);
    if (due.size) this.refreshGit(due, cx);
  }

  // Places whose git could have changed: new ones (a new space, a cd), where a
  // command or an agent's turn just ended (a checkout, a commit, edits), those on
  // a machine that is back, and repos in view whose fallback is due.
  due(now, sp, ps, ms) {
    // Moved there: what it knew of that place may be old.
    const { spaceByTab, locations } = spaceLocations(sp, ps);
    const at = Object.fromEntries(sp.map((s, i) => [s.id, locations[i].key]));
    const placeByKey = new Map();
    for (const loc of locations) if (loc.cwd) placeByKey.set(loc.key, loc.machine);
    const keys = new Set(placeByKey.keys());
    for (const k of Object.keys(this.git)) if (!keys.has(k)) {
      delete this.git[k];
      delete this.checked[k];
      this.unsure.delete(k);
    }
    const repos = new Set(Object.values(this.git).filter(Boolean).map((g) => g.repo));
    for (const [repo, pending] of this.watching) if (!repos.has(JSON.stringify([null, repo]))) {
      this.watching.delete(repo);
      pending.cancel();
    }
    const due = new Set([...keys].filter((k) => !(k in this.git)));
    for (const [id, k] of Object.entries(at)) if (this.at[id] && this.at[id] !== k && keys.has(k)) due.add(k);
    this.at = at;
    const busy = {};
    for (const p of ps) {
      const space = spaceByTab.get(p.tab);
      if (!p.terminal || !space) continue;
      busy[p.pane] = p.status === "working" || !(p.program?.shell || p.program?.agent);
      if (this.busy[p.pane] && !busy[p.pane]) this.sameRepo(at[space], keys).forEach((k) => due.add(k));
    }
    this.busy = busy;
    const returned = new Set();
    for (const m of ms) {
      const ready = m.layout === "ready";
      if (ready && this.ready[m.name] === false) returned.add(m.name);
      this.ready[m.name] = ready;
    }
    const active = window()?.active;
    for (const [key, machine] of placeByKey) {
      if (returned.has(machine)) due.add(key);
      if (active && (this.git[key] || this.unsure.has(key)) && !this.folded.has(machine)
        && now - (this.checked[key] ?? 0) > FALLBACK) due.add(key);
    }
    return due;
  }

  // `key` and the other places in its repo (a commit there moves their ahead/behind).
  sameRepo(key, keys) {
    const repo = this.git[key]?.repo;
    return [key, ...(repo ? [...keys].filter((k) => this.git[k]?.repo === repo) : [])];
  }

  refreshMachines(cx) {
    cx.spawn(async cx => {
      try {
        const known = await coreMachines();
        if (known) {
          this.machines = known;
          this.machinesLoaded = true;
          // Another version may have re-paired the machine while this store was inactive.
          let repaired = false;
          for (const machine of known) {
            if (machine.state !== "connected" || !Object.hasOwn(this.reconnecting, machine.name)) continue;
            if (this.reconnecting[machine.name].busy) continue;
            delete this.reconnecting[machine.name];
            repaired = true;
          }
          if (repaired) this.save("machines.reconnecting", this.reconnecting);
        }
      } catch {}
      cx.notify();
    });
  }

  rebuilt(machine) {
    return machine?.state === "unreachable" && /^a different core answers there \("[^"]+"\)$/.test(machine.why ?? "");
  }

  reconnect(machine, cx) {
    const name = machine.name;
    if (this.reconnecting[name]?.busy) return;
    const state = this.reconnecting[name] ??= { machine, removed: false };
    state.busy = true;
    state.error = null;
    this.save("machines.reconnecting", this.reconnecting);
    cx.notify();
    cx.spawn(async cx => {
      try {
        const ask = async args => {
          const r = await hc([...args, "--json"]);
          if (r.code !== 0) {
            let error;
            try { error = JSON.parse(r.stdout || r.stderr).error?.message; } catch {}
            throw new Error(error || r.stderr || r.stdout || "Connexion impossible.");
          }
        };
        if (!state.removed) {
          await ask(["machine", "rm", name]);
          state.removed = true;
          this.save("machines.reconnecting", this.reconnecting);
        }
        const args = ["machine", "add"];
        if (machine.via) args.push("--via", machine.target);
        else args.push(machine.target);
        args.push("--name", name);
        if (machine.session) args.push("--session", machine.session);
        if (machine.temporary) args.push("--temp");
        await ask(args);
        this.folded.delete(name);
        this.save("machines.folded", [...this.folded]);
        delete this.reconnecting[name];
      } catch (e) {
        state.error = String(e.message ?? e);
        state.busy = false;
      }
      this.save("machines.reconnecting", this.reconnecting);
      this.refreshMachines(cx);
      cx.notify();
    });
  }

  // One look at a time, each place once however often it was asked for meanwhile.
  refreshGit(keys, cx) {
    for (const k of keys) this.pending.add(k);
    if (this.refreshing) return;
    this.refreshing = true;
    cx.spawn(async (cx) => {
      while (this.pending.size) {
        const keys = [...this.pending];
        this.pending.clear();
        let next = 0;
        await Promise.all(Array.from({ length: Math.min(AT_ONCE, keys.length) }, async () => {
          while (next < keys.length) await this.check(keys[next++], cx);
        }));
      }
      this.refreshing = false;
      cx.notify();
    });
  }

  // One place's git: branch, ahead/behind, its repo.
  async check(key, cx) {
    const [on, cwd] = JSON.parse(key);
    this.checked[key] = Date.now();
    this.unsure.delete(key);
    try {
      // Ref-only reads avoid scanning the worktree or waking its index watch.
      // Two reads: a folder name may itself contain a newline.
      const [r, common] = await both(
        exec("git", ["rev-parse", "--path-format=absolute", "--show-toplevel"], { cwd, on }),
        exec("git", ["rev-parse", "--path-format=absolute", "--git-common-dir"], { cwd, on }),
      );
      if (r.code !== 0 || common.code !== 0) {
        // Only git's own "no" is remembered as no repo; anything else is asked again.
        if (!/not a git repository/i.test(r.code !== 0 ? r.stderr : common.stderr)) {
          this.unsure.add(key);
          this.git[key] ??= null;
        } else this.git[key] = null;
        return;
      }
      // The repo's own .git folder names it; a worktree's top differs from it.
      const top = r.stdout.replace(/\n$/, ""), repo = common.stdout.replace(/\n$/, "");
      const [branch, counts] = await both(
        exec("git", ["symbolic-ref", "-q", "HEAD"], { cwd, on }),
        exec("git", ["rev-list", "--left-right", "--count", "HEAD...@{upstream}"], { cwd, on }),
      );
      const name = repoName(repo);
      const [ahead, behind] = counts.code === 0 ? counts.stdout.trim().split(/\s+/).map(Number) : [0, 0];
      const info = { name, branch: branch.code === 0 ? branch.stdout.trim().replace(/^refs\/heads\//, "") : "(detached)", ahead, behind, repo: JSON.stringify([on, repo]), linked: repo !== `${top}/.git` };
      this.git[key] = info;
      if (!on) this.watch(repo, cx);
    } catch {
      // Couldn't ask (the machine is away): keep what it showed, look again later.
      this.git[key] ??= null;
      this.unsure.add(key);
    }
  }

  watch(repo, cx) {
    if (this.watching.has(repo)) return;
    const pending = watchFolder(repo);
    this.watching.set(repo, pending);
    cx.spawn(async (cx) => {
      let current = pending;
      try {
        for (;;) {
          await current;
          if (this.watching.get(repo) !== current) return;
          const mine = JSON.stringify([null, repo]);
          const keys = Object.keys(this.git).filter((k) => this.git[k]?.repo === mine);
          if (!keys.length) break;
          this.refreshGit(keys, cx);
          current = watchFolder(repo);
          this.watching.set(repo, current);
        }
      } catch {}
      if (this.watching.get(repo) === current) this.watching.delete(repo);
    });
  }

  menu(w) {
    openOverlay({ mod: "clockworks-side", kind: "popup", width: 240, height: 460, props: { menu: "space", space: w.id } });
  }

  // Its git facts, or null (not a repo, or not known yet).
  gitOf(space, ps) {
    const { locations } = spaceLocations([space], ps);
    return this.git[locations[0].key] ?? null;
  }

  // Only what's unusual, after the name: "herdr \u00b7 spike \u21912 \u21931". The repo or
  // branch goes when the name already says it (a worktree is named after its branch),
  // and master/main go: nearly every space is on one. When the row is full, it
  // and the name both start from their text's width and give way in proportion.
  gitTail(g, name, t) {
    const raw = g.branch ?? "détaché";
    const fullName = name.toLowerCase();
    const emoji = EMOJI.exec(name)?.[0];
    const label = emoji ? name.slice(emoji.length).trim().toLowerCase() : fullName;
    const same = (a) => {
      const text = a.toLowerCase();
      return text === fullName || text === label;
    };
    const branch = same(raw) || raw === "master" || raw === "main" ? "" : raw;
    const repo = same(g.name) ? "" : g.name;
    const where = [repo, branch].filter(Boolean).join(" \u00b7 ");
    return h_flex()
      .flex_auto()
      .min_w(where ? SIDE_MIN : 0)
      .gap(5)
      .justify_end()
      .items_center()
      .text_size(11.5)
      .text_color(t.dim)
      .when(Boolean(where), (el) => el.child(div().min_w(0).max_w(110).truncate().tooltip(where).child(where)))
      .when(g.ahead > 0, (el) => el.child(div().flex_none().child(`\u2191${g.ahead}`)))
      .when(g.behind > 0, (el) => el.child(div().flex_none().child(`\u2193${g.behind}`)));
  }

  // The machines to split the list by: [] while everything is on this computer.
  machineSections(sp) {
    const remote = [...new Set([...sp.map(s => s.machine).filter(Boolean), ...this.machines.map(m => m.name), ...Object.keys(this.reconnecting)])].sort();
    return remote.length ? [null, ...remote] : [];
  }

  // A machine's header, with what it needs from the person: { rows, open }.
  machineHead(name, t, ms, empty) {
    const repair = this.reconnecting[name];
    const machine = this.machines.find(k => k.name === name) ?? repair?.machine;
    const connected = !name || machine?.state === "connected";
    const rebuilt = this.rebuilt(machine) || Boolean(repair);
    const login = machine?.state === "needs_login" ? `hc machine login ${name}` : null;
    const folded = this.folded.has(name);
    const layout = ms.find(k => k.name === name)?.layout;
    const loading = layout === "loading" || (!layout && Boolean(name) && connected);
    const id = name ?? "local";
    const add = () => run("space.new", { machine: name ?? "" });
    const head = h_flex().id(`machine-${id}`).mt(6).h(26).flex_none().px(8).gap(7).items_center().rounded(7).text_size(11.5).text_color(t.muted)
      .cursor_pointer().hover(s => s.bg(t.hover))
      .on_click((_e, cx) => {
        if (folded) this.folded.delete(name); else this.folded.add(name);
        this.save("machines.folded", [...this.folded]);
        cx.notify();
      })
      .when(machine?.keeps_running_after_logout === false, el => el.child(div().id(`machine-logout-${id}`)
        .flex_none().text_color(t.blocked).tooltip("Les agents s’arrêtent quand tu te déconnectes. Clique pour corriger.")
        .on_click((_e, cx) => { cx.stop_propagation(); openOverlay({ mod: "machine-add", kind: "dialog", width: 560 }); }).child("⚠")))
      .child(svg(`mods/workspace-chrome/${name ? "server" : "monitor"}.svg`).size(13).flex_none())
      .child(div().flex_1().min_w(0).truncate().child(name ?? "Cet ordinateur"))
      .when(!connected && !rebuilt && !login, el => el.child(div().flex_none().child(MACHINE_STATES[machine?.state] ?? "en veille")))
      .when(rebuilt, el => el.child(h_flex().flex_none().gap(4).items_center()
        .child(div().max_w(120).truncate().child(repair?.error || "réinstallée"))
        .child(div().id(`machine-connect-${id}`).text_color(repair?.error ? t.blocked : t.foreground)
          .tooltip(repair?.error || "Cette machine a été réinstallée ou remplacée. Clique pour te connecter à la nouvelle.")
          .on_click((_e, cx) => { cx.stop_propagation(); this.reconnect(machine, cx); })
          .child(repair?.busy ? "Connexion…" : "Connecter"))))
      .when(connected, el => el.child(div().id(`machine-add-${id}`).flex_none().px(4).rounded(4).hover(s => s.bg(t.hover).text_color(t.foreground))
        .tooltip("Nouveau space sur cette machine").on_click((_e, cx) => { cx.stop_propagation(); add(); }).child("+")))
      .child(div().size(6).rounded(3).flex_none().bg(connected ? t.ansi2 : t.dim))
      .child(svg(`mods/workspace-chrome/chevron-${folded ? "right" : "down"}.svg`).size(11).flex_none());
    const rows = [head];
    if (rebuilt) return { rows, open: false };
    if (login) rows.push(v_flex().px(8).pb(6).gap(3).flex_none()
      .child(div().text_size(11.5).text_color(t.blocked).child("Connexion requise, lance :"))
      .child(h_flex().gap(5).items_center()
        .child(div().flex_1().min_w(0).truncate().tooltip(login).text_size(11.5).text_color(t.muted).child(login))
        .child(div().id(`machine-login-copy-${id}`).flex_none().px(5).py(2).rounded(4)
          .text_size(11.5).text_color(t.foreground).bg(t.raised).cursor_pointer().hover(s => s.bg(t.hover))
          .on_click((_e, cx) => { cx.stop_propagation(); cx.write_to_clipboard(login); this.copiedLogin = login; cx.notify(); })
          .child(this.copiedLogin === login ? "Copié" : "Copier"))));
    if (!folded && empty) rows.push(loading
      ? h_flex().h(28).flex_none().px(8).items_center().text_size(12).text_color(t.dim).child("Chargement…")
      : h_flex().id(`machine-new-${id}`).h(28).flex_none().px(8).gap(7).items_center().rounded(7).text_size(12).text_color(t.dim)
        .cursor_pointer().hover(s => s.bg(t.hover).text_color(t.foreground)).on_click(add)
        .child(svg("mods/workspace-chrome/plus.svg").size(12)).child("Nouveau space ici"));
    return { rows, open: !folded };
  }

  // Every space's color, giving the least used one to a new space. Same shared store as the shipped sidebar.
  colors(sp, ms) {
    const colors = { ...(shared("space.colors") ?? {}) };
    let changed = false;
    // Absent spaces can be on a machine whose layout has not loaded yet.
    if (sp.length && this.machinesLoaded && ms.length && ms.every(m => m.layout === "ready")
      && this.machines.every(m => m.state === "connected" && ms.some(slot => slot.name === m.name))) {
      const ids = new Set(sp.map(p => p.id));
      for (const id of Object.keys(colors)) {
        if (ids.has(id)) continue;
        delete colors[id];
        changed = true;
      }
    }
    const counts = new Map(AUTOMATIC.map(token => [token, 0]));
    for (const color of Object.values(colors)) if (counts.has(color)) counts.set(color, counts.get(color) + 1);
    for (const p of sp) {
      if (colors[p.id] || p.name === "~") continue;
      let color = DEFAULT_COLOR;
      for (const [token, count] of counts) if (count < counts.get(color)) color = token;
      colors[p.id] = color;
      counts.set(color, counts.get(color) + 1);
      changed = true;
    }
    if (changed) setShared("space.colors", colors);
    return colors;
  }
}
