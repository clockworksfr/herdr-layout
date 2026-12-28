// The space, group and machine menus. Adapted from Herdr's shipped sheet-side mod (Apache-2.0, see NOTICE).
import { div, svg } from "gpui-kit";
import { h_flex, v_flex, ScrollHandle } from "gpui-base";
import { closeOverlay, exec, keys, machines, openOverlay, panes, props, run, shared, spaces, window } from "herdr";
import { ICONS, PALETTE, colorOf, dissolve, foldGroup, groupOf, putSpace } from "./groups.js";
import {
  changeGroups, coreMachines, currentGroups, groupIcon, groupLabel, looks, markFill, openGroupEditor, place, setLook, setSharedColor,
} from "./spaces.js";

export function formatShortcut(keys, mac) {
  const labels = mac
    ? { control: "⌃", alt: "⌥", shift: "⇧", platform: "⌘", function: "Fn" }
    : { control: "Ctrl", alt: "Alt", shift: "Maj", platform: "Super", function: "Fn" };
  const modifier = new Map([
    ["ctrl", "control"], ["alt", "alt"], ["shift", "shift"], ["fn", "function"],
    ["cmd", "platform"], ["super", "platform"], ["win", "platform"],
    ["secondary", mac ? "platform" : "control"],
  ]);
  const keyLabels = new Map([...Object.entries(labels), ["escape", "Échap"], ["pageup", "Page Up"], ["pagedown", "Page Down"]]);
  const lowerAscii = text => text.replace(/[A-Z]/g, letter => letter.toLowerCase());

  return (keys ?? "").split(/\p{White_Space}+/u).filter(Boolean).map(stroke => {
    const parts = stroke.split("-");
    const held = new Set();
    let key;
    for (let i = 0; i < parts.length; i++) {
      const part = parts[i];
      const lower = lowerAscii(part);
      const mod = modifier.get(lower);
      if (mod) {
        held.add(mod);
      } else if (i === parts.length - 1) {
        if (/^[A-Z]$/.test(part)) held.add("shift");
        key = lower;
      } else if (parts[i + 1] === "" && stroke.endsWith("-")) {
        key = "-";
        break;
      } else if (parts[i + 1].length > 1 && parts[i + 1].startsWith(">")) {
        key = part;
        i++;
      } else {
        return stroke;
      }
    }
    // A modifier-only stroke presses the first held key in GPUI's priority order.
    if (key === undefined) {
      key = ["shift", "control", "alt", "platform", "function"].find(mod => held.has(mod));
      if (key === undefined) return stroke;
      held.delete(key);
    }
    const first = [...key][0] ?? "";
    const label = keyLabels.get(key) ?? first.toUpperCase() + key.slice(first.length);
    return [...Object.keys(labels).filter(mod => held.has(mod)).map(mod => labels[mod]), label].join(mac ? "" : " ");
  }).join(", ");
}

export function icon(name, size) {
  return svg(`mods/workspace-chrome/${name}.svg`).size(size).flex_none();
}

export class SidebarMenu {
  constructor(options, cx) {
    this.options = options;
    this.at = 0;
    this.sub = null; // the space menu's open part: "group", "color" or "icon"
    this.cell = -1; // the color or icon chosen with the arrows
    this.focus = cx.focus_handle();
    this.focus.focus();
    this.scroll = ScrollHandle.new();
    if (options.menu === "group") return;
    if (options.menu !== "space") {
      cx.spawn(async cx => {
        try { this.coreMachines = await coreMachines(); cx.notify(); } catch {}
      });
      return;
    }
    const space = spaces().find(s => s.id === options.space);
    const cwd = space && place(space, panes());
    if (!cwd) return;
    cx.spawn(async cx => {
      try {
        const on = space.machine;
        const [top, common] = await Promise.all([
          exec("git", ["rev-parse", "--path-format=absolute", "--show-toplevel"], { cwd, on }),
          exec("git", ["rev-parse", "--path-format=absolute", "--git-common-dir"], { cwd, on }),
        ]);
        if (top.code === 0 && common.code === 0) {
          this.git = common.stdout.replace(/\n$/, "") === `${top.stdout.replace(/\n$/, "")}/.git` ? "main" : "linked";
          cx.notify();
        }
      } catch {}
    });
  }

  machines() {
    const close = () => closeOverlay(props().overlay);
    const active = spaces().find(s => s.active)?.machine ?? null;
    const next = machinesFromSpaces();
    const names = new Set([...machines(), ...(this.coreMachines ?? [])].map(m => m.name).filter(Boolean));
    for (const remote of [...names].sort()) {
      if (!next.has(remote)) next.set(remote, null);
    }
    return [
      ...[...next].map(([name, space]) => ({
        label: name ?? "Cet ordinateur", icon: name ? "server" : "monitor", checked: name === active,
        action: () => {
          close();
          if (space) run("space.select", { id: space.id });
          else run("space.new", { machine: name ?? "" });
        },
      })),
      { label: "Ajouter une machine", icon: "plus", action: () => { close(); run("mod.open", { name: "machine-add" }); } },
      { label: "Gérer les machines", icon: "settings", action: () => { close(); run("app.settings", { section: "machines" }); } },
    ];
  }

  spaceItems() {
    const { space: id } = this.options;
    const command = (label, icon, name) => ({ label, icon, hint: formatShortcut(keys().find(b => b.section === "global"
      && (b.action === name || b.action === `${name}:${id}`))?.keys, window()?.platform === "macos"), action: () => {
      closeOverlay(props().overlay);
      run(name, { id });
    } });
    const worktree = (label, action) => ({ label, icon: "git-branch", action: () => {
      closeOverlay(props().overlay);
      openOverlay({ mod: "worktree", kind: "dialog",
        ...(action === "open" ? { width: 560, height: 480 } : { width: 440, height: 260 }),
        props: { space: id, action } });
    } });
    return [
      command("Renommer", "square-pen", "space.rename"),
      ...(this.git ? [worktree("Nouveau worktree", "new"), worktree("Ouvrir un worktree", "open")] : []),
      ...(this.git === "linked" ? [worktree("Supprimer le worktree", "remove")] : []),
      ...this.part("group", "Groupe", "layers", () => this.groupItems(id)),
      ...this.part("color", "Couleur", "circle-check"),
      ...this.part("icon", "Icône", "square"),
      { ...command("Fermer", "x", "space.close"), separated: true },
    ];
  }

  // A line that opens on more: items under it, or cells drawn by `cells`.
  part(sub, label, icon, items) {
    return [{ label, icon, sub, action: () => this.toggle(sub) }, ...(items && this.sub === sub ? items() : [])];
  }

  toggle(sub) {
    this.sub = this.sub === sub ? null : sub;
    this.cell = -1;
    this.at = this.items().findIndex(item => item.sub === sub);
  }

  groupItems(id) {
    const groups = currentGroups(), mine = groupOf(groups, id);
    const put = group => () => { closeOverlay(props().overlay); changeGroups(all => putSpace(all, id, group)); };
    return [
      ...groups.map(g => ({ label: groupLabel(g), group: g, inner: true, checked: g === mine, action: put(g.id) })),
      { label: "Nouveau groupe…", icon: "plus", inner: true, action: () => { closeOverlay(props().overlay); openGroupEditor({ space: id }); } },
      ...(mine ? [{ label: "Retirer du groupe", icon: "minus", inner: true, action: put(null) }] : []),
    ];
  }

  groupMenu() {
    const group = currentGroups().find(g => g.id === this.options.group);
    if (!group) return [];
    const item = (label, icon, action) => ({ label, icon, action: () => { closeOverlay(props().overlay); action(); } });
    return [
      item("Modifier", "square-pen", () => openGroupEditor({ group: group.id })),
      item(group.folded ? "Déplier" : "Replier", group.folded ? "chevron-down" : "chevron-right",
        () => changeGroups(all => foldGroup(all, group.id, !group.folded))),
      { ...item("Dissoudre", "x", () => changeGroups(all => dissolve(all, group.id))), separated: true },
    ];
  }

  items() {
    return this.options.menu === "space" ? this.spaceItems() : this.options.menu === "group" ? this.groupMenu() : this.machines();
  }

  // The colors or icons on offer, the last one going back to the usual one.
  cells(t) {
    const id = this.options.space, look = looks()[id], group = groupOf(currentGroups(), id);
    const pick = action => () => { if (spaces().some(s => s.id === id)) action(); closeOverlay(props().overlay); };
    const color = colorOf(look, group, shared("space.colors")?.[id]);
    const swatch = (fill, checked) => h_flex().size(16).items_center().justify_center().rounded(4).bg(fill)
      .when(checked, el => el.child(icon("check", 11).text_color(t.chrome)));
    if (this.sub === "color") return [
      ...PALETTE.map(([token, name]) => ({ id: `swatch-${token}`, name, el: swatch(markFill(t, token), token === color), action: pick(() => {
        setLook(id, { color: token });
        setSharedColor(id, token);
      }) })),
      ...(group ? [{ id: "swatch-group", name: "Couleur du groupe", action: pick(() => setLook(id, { color: null })),
        el: h_flex().size(18).items_center().justify_center().rounded(5).border_1().border_color(look?.color ? t.input : t.foreground)
          .child(div().size(10).rounded(3).bg(markFill(t, group.color))) }] : []),
    ];
    if (this.sub === "icon") return [
      ...ICONS.map(([name, label]) => ({ id: `icon-${name}`, name: label, el: groupIcon(name, 15).text_color(look?.icon === name ? markFill(t, color) : t.muted),
        checked: look?.icon === name, action: pick(() => setLook(id, { icon: name })) })),
      { id: "icon-none", name: "Sans icône", el: icon("x", 13).text_color(t.dim), action: pick(() => setLook(id, { icon: null })) },
    ];
    return [];
  }

  render(t) {
    const menu = this.items(), cells = this.cells(t);
    const columns = this.sub === "icon" ? 9 : 7; // what fits a line of the space menu
    const tall = menu.length * 31 + Math.ceil(cells.length / columns) * 28 + 20;
    return v_flex().id("clockworks-side-menu").track_focus(this.focus).w_full().min_h(0).p(5).bg(t.popover).text_size(12.8)
      .when(tall > (this.options.menu === "space" ? 440 : 300), el => el.h(this.options.menu === "space" ? 440 : 300)
        .overflow_y_scrollbar().mode("hover").track_scroll(this.scroll))
      .on_key_down((e, cx) => {
        if (e.key === "escape") {
          if (this.sub) this.toggle(this.sub);
          else closeOverlay(props().overlay);
        } else if (this.cell >= 0 && cells[this.cell + (e.key === "down" ? columns : e.key === "up" ? -columns : NaN)]) {
          this.cell += e.key === "down" ? columns : -columns;
        } else if (e.key === "up" || e.key === "down") {
          this.cell = -1;
          this.at = (this.at + (e.key === "down" ? 1 : menu.length - 1)) % menu.length;
          this.scroll.scroll_to_item(this.at);
        } else if (cells.length && (e.key === "left" || e.key === "right")) {
          const count = cells.length;
          this.cell = this.cell < 0 ? (e.key === "right" ? 0 : count - 1)
            : (this.cell + (e.key === "right" ? 1 : count - 1)) % count;
        } else if (e.key === "enter") {
          if (cells[this.cell]) cells[this.cell].action();
          else menu[this.at]?.action();
        } else return;
        cx.stop_propagation();
        cx.notify();
      })
      .children(menu.flatMap((item, i) => {
        const row = h_flex().id(`menu-item-${i}`).h(31).px(8).gap(9).rounded(7).items_center().flex_none()
          .when(Boolean(item.inner), el => el.pl(22))
          .text_color(t.foreground).when(i === this.at, el => el.bg(t.selected)).hover(s => s.bg(t.hover)).cursor_pointer()
          .on_click((_e, cx) => {
            this.at = i;
            item.action();
            cx.notify();
          })
          .child(item.group ? groupIcon(item.group.icon, 14).text_color(markFill(t, item.group.color)) : icon(item.icon, 14).text_color(t.muted))
          .child(div().flex_1().truncate().child(item.label))
          .when(Boolean(item.hint), el => el.child(div().flex_none().text_size(11).text_color(t.dim).child(item.hint)))
          .when(Boolean(item.checked), el => el.child(icon("check", 14)))
          .when(Boolean(item.sub), el => el.child(icon(`chevron-${this.sub === item.sub ? "down" : "right"}`, 11).text_color(t.dim)));
        if (item.separated) return [v_flex().flex_none().child(div().mx(7).my(4).h(1).bg(t.border)).child(row)];
        if (!item.sub || this.sub !== item.sub || !cells.length) return [row];
        return [row, h_flex().flex_none().flex_wrap().px(6).py(2).gap(2).items_center().children(cells.map((cell, j) =>
          h_flex().id(cell.id).size(item.sub === "icon" ? 22 : 26).items_center().justify_center().rounded(5)
            .tooltip(cell.name).accessibility_label(cell.name).cursor_pointer().hover(s => s.bg(t.hover))
            .when(j === this.cell || Boolean(cell.checked), el => el.bg(t.selected))
            .on_click(cell.action).child(cell.el)))];
      }));
  }
}

function machinesFromSpaces() {
  const result = new Map([[null, null]]);
  for (const space of spaces()) {
    const name = space.machine ?? null;
    if (!result.get(name) || space.active) result.set(name, space);
  }
  return result;
}
