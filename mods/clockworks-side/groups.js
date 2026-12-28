// Groups of spaces, as plain data: no import from "herdr" here, spaces.js reads and writes the
// shared state. A group holds space ids; the order inside it is always Herdr's own order of spaces.
import { spaceState } from "./logic.js";

export const GROUPS = "clockworks.groups"; // shared: { version, groups: [{ id, name, color, icon, folded, spaces }] }
export const LOOKS = "clockworks.looks"; // shared: space -> { color?, icon? }, only what the person picked

// The first six are the theme's, under the names Herdr's own sidebars store; the others are this
// mod's, as [on a dark theme, on a light one].
const THEME_COLORS = [
  ["ansi6", "Cyan"], ["ansi3", "Yellow"], ["ansi4", "Blue"],
  ["ansi5", "Magenta"], ["ansi2", "Green"], ["ansi1", "Red"],
];
export const PALETTE = [
  ...THEME_COLORS,
  ["orange", "Orange"], ["pink", "Pink"], ["indigo", "Indigo"],
  ["turquoise", "Turquoise"], ["lime", "Lime"], ["gray", "Gray"],
];
export const OWN_COLORS = {
  orange: ["#e39a5f", "#b5651d"], pink: ["#e6a0d0", "#b4488a"], indigo: ["#8488e0", "#4f52c0"],
  turquoise: ["#58cbb0", "#1f8a70"], lime: ["#c9d85f", "#717a10"], gray: ["#a3a5aa", "#686b72"],
};
export const DEFAULT_COLOR = PALETTE[0][0];
// What a space gets on its own: only what every sidebar of Herdr can draw.
export const AUTOMATIC = THEME_COLORS.map(([token]) => token);
// Herdr's sidebars know the theme's names and #rrggbb, nothing else.
export const sharedColor = (token, dark = true) => OWN_COLORS[token]?.[dark ? 0 : 1] ?? token;

// Never rename an id: they are stored. The pictures are icons/groups/<id>.svg.
export const ICON_THEMES = [
  ["Code", [["code", "Code"], ["terminal", "Terminal"], ["wrench", "Wrench"], ["bug", "Bug"], ["branch", "Branch"], ["cpu", "Chip"], ["bot", "Robot"]]],
  ["Servers and network", [["server", "Server"], ["database", "Database"], ["disk", "Disk"], ["cloud", "Cloud"], ["network", "Network"], ["wifi", "Wi-Fi"], ["globe", "Globe"], ["shield", "Shield"]]],
  ["Home", [["house", "House"], ["lamp", "Lamp"], ["key", "Key"], ["car", "Car"]]],
  ["Business", [["case", "Briefcase"], ["bag", "Bag"], ["cart", "Cart"], ["card", "Credit card"], ["coins", "Coins"], ["chart", "Chart"]]],
  ["Media", [["palette", "Palette"], ["pen", "Pen"], ["camera", "Camera"], ["film", "Film"], ["music", "Music"], ["book", "Book"]]],
  ["Games and leisure", [["game", "Game"], ["dice", "Dice"], ["trophy", "Trophy"], ["beer", "Beer"], ["coffee", "Coffee"]]],
  ["Nature", [["leaf", "Leaf"], ["tree", "Tree"], ["sun", "Sun"], ["mountain", "Mountain"], ["paw", "Paw"]]],
  ["Science", [["flask", "Flask"], ["atom", "Atom"], ["microscope", "Microscope"], ["brain", "Brain"]]],
  ["Other", [["map", "Map"], ["plane", "Plane"], ["star", "Star"], ["spark", "Sparkle"], ["heart", "Heart"], ["bell", "Bell"]]],
];
export const ICONS = ICON_THEMES.flatMap(([, icons]) => icons);
const DEFAULT_ICON = "server";
const known = (list, value) => list.some(([id]) => id === value);
const isObject = value => Boolean(value) && typeof value === "object" && !Array.isArray(value);

export const pack = groups => ({ version: 1, groups });

// Whatever is stored -> groups that are safe to draw: a broken entry is left out, a space is in
// one group at most, and an id Herdr doesn't know (closed, or on a machine that is away) stays.
export function readGroups(value) {
  const seen = new Set(), taken = new Set();
  return (Array.isArray(value?.groups) ? value.groups : []).flatMap(g => {
    if (!isObject(g) || typeof g.id !== "string" || !g.id || seen.has(g.id)) return [];
    seen.add(g.id);
    const mine = (Array.isArray(g.spaces) ? g.spaces : []).filter(id => {
      if (typeof id !== "string" || taken.has(id)) return false;
      taken.add(id);
      return true;
    });
    return [{
      id: g.id, name: (typeof g.name === "string" && g.name.trim()) || "Group",
      color: known(PALETTE, g.color) ? g.color : DEFAULT_COLOR, icon: known(ICONS, g.icon) ? g.icon : DEFAULT_ICON,
      folded: g.folded === true, spaces: mine,
    }];
  });
}

export function readLooks(value) {
  if (!isObject(value)) return {};
  return Object.fromEntries(Object.entries(value).filter(([, look]) => isObject(look)).map(([id, { color, icon }]) =>
    [id, { ...(known(PALETTE, color) && { color }), ...(known(ICONS, icon) && { icon }) }]));
}

export const groupOf = (groups, space) => groups.find(g => g.spaces.includes(space)) ?? null;

// Into `id`, or out of any group when it is null.
export const putSpace = (groups, space, id) => groups.map(g => {
  const rest = g.spaces.filter(s => s !== space);
  return { ...g, spaces: g.id === id ? [...rest, space] : rest };
});

const without = (list, i) => [...list.slice(0, i), ...list.slice(i + 1)];
const moved = (list, from, to) => { const rest = without(list, from); return [...rest.slice(0, to), list[from], ...rest.slice(to)]; };

// `id` at `index` (0-based) among the groups.
export function moveGroup(groups, id, index) {
  const from = groups.findIndex(g => g.id === id);
  return from < 0 ? groups : moved(groups, from, index);
}

export const foldGroup = (groups, id, folded) => groups.map(g => g.id === id ? { ...g, folded } : g);
export const dissolve = (groups, id) => groups.filter(g => g.id !== id);

// The edit window's result, on the groups as they are by now: only what was changed there counts.
export function saveGroup(groups, { id, name, color, icon, added, removed }) {
  const all = groups.some(g => g.id === id) ? groups : [...groups, { id, folded: false, spaces: [] }];
  const saved = all.map(g => g.id === id
    ? { ...g, name, color, icon, spaces: g.spaces.filter(s => !removed.includes(s)) } : g);
  return added.reduce((list, space) => putSpace(list, space, id), saved);
}

// A new group starts with a color and an icon no other has, while there are some.
export function newLook(groups) {
  const free = (list, key) => (list.find(([id]) => !groups.some(g => g[key] === id)) ?? list[0])[0];
  return { color: free(PALETTE, "color"), icon: free(ICONS, "icon") };
}

// An icon at random for a space made in a group: one no space or group shows yet, while there are some.
export function randomIcon(groups, looks, random = Math.random) {
  const used = new Set([...groups, ...Object.values(looks)].map(x => x.icon));
  const free = ICONS.filter(([id]) => !used.has(id)), list = free.length ? free : ICONS;
  return list[Math.floor(random() * list.length)][0];
}

// The space that `space.new` made since `before` (ids): it says none, but shows it at once.
export const madeSince = (spaces, before) => spaces.find(s => s.active && !before.has(s.id)) ?? null;

// The color a space shows. `automatic`: the one it was given when it appeared.
export const colorOf = (look, group, automatic) => look?.color ?? group?.color ?? automatic;

// The tree, split: spaces without a group first, then each group with its own.
export function arrange(tree, groups) {
  const owner = new Map(groups.flatMap(g => g.spaces.map(id => [id, g.id])));
  return {
    loose: tree.filter(r => !owner.has(r.space.id)),
    groups: groups.map(g => {
      const rows = tree.filter(r => owner.get(r.space.id) === g.id);
      return { ...g, rows, state: spaceState(rows.flatMap(r => r.all)) };
    }),
  };
}

// ---------------------------------------------------------------- dropping

// 0-based place for what is dropped before or after another one, once it has left its own place.
export const dropIndex = (from, to, after) => to + (after ? 1 : 0) - (from < to ? 1 : 0);

// What dropping the space `id` there would do: { group, index }, `index` null when Herdr's order
// stays as it is; null when nothing on screen would change. What isn't planned isn't announced.
// over: { kind: "beside", id, after }, { kind: "into", id: a group } or { kind: "out" }.
export function planSpace(spaces, groups, id, over) {
  const from = spaces.findIndex(s => s.id === id), mine = groupOf(groups, id)?.id ?? null;
  if (from < 0) return null;
  if (over.kind === "out") return mine === null ? null : { group: null, index: null };
  if (over.kind === "into") return over.id === mine || !groups.some(g => g.id === over.id) ? null : { group: over.id, index: null };
  const to = spaces.findIndex(s => s.id === over.id), group = groupOf(groups, over.id)?.id ?? null;
  // Herdr orders spaces within their machine only: no place can be promised among another's.
  if (to < 0 || to === from || (spaces[from].machine ?? null) !== (spaces[to].machine ?? null)) return null;
  const index = dropIndex(from, to, over.after);
  if (group !== mine) return { group, index: index === from ? null : index };
  const shown = list => list.filter(s => (groupOf(groups, s.id)?.id ?? null) === mine).map(s => s.id).join("\n");
  return shown(spaces) === shown(moved(spaces, from, index)) ? null : { group, index };
}

// The same for a group, dropped before or after another one: its new index, or null.
export function planGroup(groups, id, over) {
  const from = groups.findIndex(g => g.id === id), to = groups.findIndex(g => g.id === over.id);
  if (from < 0 || to < 0 || from === to) return null;
  const index = dropIndex(from, to, over.after);
  return index === from ? null : { index };
}
