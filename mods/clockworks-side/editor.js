// The window to make or change a group. Nothing is stored before "Enregistrer".
import { div } from "gpui-kit";
import { h_flex, v_flex, Input, InputState } from "gpui-base";
import { closeOverlay, props, settings, shared, spaces } from "herdr";
import { ICON_THEMES, PALETTE, colorOf, dissolve, groupOf, newLook, saveGroup } from "./groups.js";
import { changeGroups, currentGroups, groupIcon, groupTile, looks, markFill, spaceLabel, spaceMark } from "./spaces.js";
import { icon } from "./menus.js";

export class GroupEditor {
  constructor(cx, { group: id, space }) {
    const groups = currentGroups(), group = groups.find(g => g.id === id);
    this.group = group ?? null;
    this.gone = Boolean(id) && !group; // dissolved meanwhile
    this.id = group?.id ?? `g${Date.now().toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`;
    const { color, icon } = group ?? newLook(groups);
    this.color = color;
    this.icon = icon;
    this.spaces = new Set(group?.spaces ?? (space ? [space] : []));
    this.name = group?.name ?? "";
    this.input = InputState.new({ value: this.name, placeholder: "Nom du groupe" });
    this.input.on("change", (_e, cx) => { this.name = this.input.value(); cx.notify(); });
    this.input.on("submit", () => this.save());
    this.typing = true;
    this.input.on("focus", (_e, cx) => { this.typing = true; cx.notify(); });
    this.input.on("blur", (_e, cx) => { this.typing = false; cx.notify(); });
    this.focus = cx.focus_handle();
    this.input.focus();
    // As the shipped prompt does: the popup it was opened from gives the keyboard back late.
    cx.timer.after(600, () => this.input.focus());
  }

  close() { closeOverlay(props().overlay); }

  save() {
    const name = this.name.trim();
    if (!name || this.gone) return;
    const before = this.group?.spaces ?? [], { id, color, icon } = this;
    const added = [...this.spaces].filter(s => !before.includes(s)), removed = before.filter(s => !this.spaces.has(s));
    this.close();
    changeGroups(groups => this.group && !groups.some(g => g.id === id) ? groups : saveGroup(groups, { id, name, color, icon, added, removed }));
  }

  chip(t, space, groups, picked) {
    const on = this.spaces.has(space.id), other = groupOf(groups, space.id), look = picked[space.id];
    const color = colorOf(look, on ? this : other, shared("space.colors")?.[space.id]);
    const elsewhere = !on && other && other.id !== this.id;
    return h_flex().id(`edit-space-${space.id}`).flex_none().h(28).px(10).gap(7).items_center().rounded(7).max_w(200).cursor_pointer()
      .border(1).border_color(on ? "#00000000" : t.input).bg(on ? t.raised : "#00000000").hover(s => s.bg(t.selected))
      .text_size(12.5).text_color(on ? t.foreground : t.muted)
      .tooltip(on ? "Retirer du groupe" : elsewhere ? `Prendre dans « ${other.name} »` : "Ajouter au groupe")
      .accessibility_label(`${space.name} : ${on ? "dans le groupe" : "hors du groupe"}`)
      .on_click((_e, cx) => { if (on) this.spaces.delete(space.id); else this.spaces.add(space.id); cx.notify(); })
      .child(spaceMark(space, t, color, look?.icon))
      .child(div().min_w(0).truncate().child(spaceLabel(space)))
      .when(on, el => el.child(icon("check", 11).text_color(t.muted)));
  }

  render(t) {
    const fill = markFill(t, this.color), ready = Boolean(this.name.trim()) && !this.gone;
    const groups = currentGroups(), picked = looks();
    const label = text => div().text_size(12).text_color(t.muted).child(text);
    const field = (text, el, shrinks) => v_flex().when(!shrinks, box => box.flex_none()).when(Boolean(shrinks), box => box.min_h(0)).gap(6).child(label(text)).child(el);
    const button = (id, text, bg, color, action) => h_flex().id(id).flex_none().h(34).px(14).items_center().rounded(8).bg(bg).text_color(color)
      .text_size(13).font_semibold().cursor_pointer().hover(s => s.opacity(0.88)).on_click(action).child(text);
    const colors = h_flex().gap(4).children(PALETTE.map(([token, name]) =>
      h_flex().id(`edit-color-${token}`).flex_1().h(34).p(2).rounded(10).border(2).border_color(token === this.color ? t.foreground : "#00000000")
        .cursor_pointer().tooltip(name).accessibility_label(name).on_click((_e, cx) => { this.color = token; cx.notify(); })
        .child(div().size_full().rounded(6).bg(markFill(t, token)))));
    const iconCell = ([name, title]) => {
      const on = name === this.icon;
      return h_flex().id(`edit-icon-${name}`).flex_none().w(48).h(34).items_center().justify_center().rounded(8).border(1.5)
        .border_color(on ? fill : "#00000000").bg(on ? `${fill}2e` : t.hover).hover(s => s.bg(on ? `${fill}2e` : t.selected))
        .cursor_pointer().tooltip(title).accessibility_label(title).on_click((_e, cx) => { this.icon = name; cx.notify(); })
        .child(groupIcon(name, 17).text_color(on ? fill : t.muted));
    };
    // The icons take what the window leaves them, so that the buttons always show.
    const room = globalThis.window?.viewport_size?.().height / (settings().zoom || 1) - 430;
    const icons = v_flex().id("edit-icons").h(Math.max(60, Math.min(290, room || 176))).pr(10).gap(9).overflow_y_scrollbar().children(ICON_THEMES.map(([theme, list]) =>
      v_flex().flex_none().gap(4).child(div().text_size(11).text_color(t.muted).child(theme))
        .child(h_flex().flex_wrap().gap(6).children(list.map(iconCell)))));
    return v_flex().id("group-edit").track_focus(this.focus).w_full().min_h(0).p(20).gap(13).bg(t.popover).text_color(t.foreground)
      .on_key_down((e, cx) => { if (e.key === "escape") { this.close(); cx.stop_propagation(); } })
      .child(h_flex().flex_none().gap(12).items_center().child(groupTile(this, t, 32))
        .child(div().text_size(18).font_semibold().child(this.group ? "Modifier le groupe" : "Nouveau groupe")))
      .when(this.gone, el => el.child(label("Ce groupe n’existe plus.")))
      .child(field("Nom", Input.new(this.input).h(36).px(11).rounded(8).border_1().border_color(this.typing ? t.accent : t.input)
        .bg(t.background).text_size(14).text_color(t.foreground)))
      .child(field("Couleur", colors))
      .child(field("Icône, ou un emoji au début du nom", icons, true))
      .child(field("Spaces du groupe", h_flex().id("edit-spaces").flex_wrap().gap(6).max_h(64).overflow_y_scrollbar().mode("hover")
        .children(spaces().map(space => this.chip(t, space, groups, picked)))))
      .child(h_flex().flex_none().gap(8).items_center()
        .when(Boolean(this.group), el => el.child(button("edit-dissolve", "Dissoudre le groupe", "#00000000", t.blocked, () => {
          this.close();
          changeGroups(all => dissolve(all, this.id));
        }).tooltip("Ses spaces restent ouverts, sans groupe.")))
        .child(div().flex_1())
        .child(button("edit-cancel", "Annuler", t.raised, t.foreground, () => this.close()))
        .child(button("edit-save", "Enregistrer", t.accent, t.accent_foreground, () => { if (ready) this.save(); }).opacity(ready ? 1 : 0.5)));
  }
}
