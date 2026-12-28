# ClockWorks

One sidebar for the whole window: four counters by state, a short "for you" list of agents that wait or have finished, then the spaces, sorted by hand into named and colored groups, with their agents and each agent's subagents under them. Claude Code's limits sit at the bottom. A click on a subagent opens its journal beside its parent. Labels are in French.

![ClockWorks](preview.png)

## What you see

Herdr's `main` layout with a different sidebar, 330px wide (60px as a rail). Dark or light, every color is the theme's, except the six extra group colors below.

- **Top** (46px): a 28px search button ("Rechercher ou lancer" and the palette's shortcut), then `+` for a new space.
- **Counters**: four 50px tiles, "À valider", "En cours", "Silencieux", "Terminés": an 18px semibold number over an 11px label. "À valider" is filled with `blocked` when it isn't 0.
- **"For you"**: up to 3 red-tinted cards for agents waiting for an answer (title, time, space and message, an "Ouvrir" button), up to 2 green-tinted 36px rows for finished ones, then "et N de plus".
- **Spaces without a group** come first, then the groups.
- **Group header**: 34px, tinted with the group's color (alpha `14`), a 22px icon tile, a 13px semibold name, a chevron. Folded, it also shows the icon of the most urgent state inside. Its spaces are indented under a 1.5px line in the group's color.
- **Space title**: 28px with 8px above it, 13px semibold, always lighter than its agents (alpha `cc` at rest); before it a 9px square, the picked icon, or the name's own emoji; after it the branch and ahead/behind.
- **Agent row**: 26px, 12.5px regular, one 13px step further than its space: state icon, title, state and time. While it works, a second 11.5px line says what it is doing (43px in all).
- **Subagent row**: 12px, one more 13px step, joined to its parent by a thin line.
- **"+ Nouveau groupe"**: a dim 28px row at the end.
- **Footer** (68px): two 5px bars, "5 h" and "7 j", with the percentage and the time left; buttons for machines, settings and folding.
- **Rail** (60px): a mark and a state icon per space, a line and a tile per group, the two percentages.
- **Journal pane**, to the right of the parent's terminal: title and state, the instructions behind a side line, messages with light Markdown, one line per tool colored by family (files `ansi4`, edits `ansi5`, commands `ansi3`, web and MCP `ansi6`), at most 4 lines of output each, then the result in a green-tinted card.
- **Group window** (dialog, 520px): name, 12 swatches in a line, 51 icons under nine headings in an area that scrolls, the spaces as chips, then Dissolve, Cancel, Save. The icon area shrinks with the window, so the buttons always show.

## How it behaves

- **States**, most urgent first: blocked = "À valider", `blocked` color; working = "En cours", a turning ring, `working`; waiting for its subagents = an hourglass, not counted; quiet = "Silencieux", `ansi12`, working but nothing written for 5 minutes; done = "Terminé", `ansi10`; idle = "En pause", muted.
- **Click** a counter: only that state, with the groups that match open. Click it again to go back. The person's folds don't change.
- **Click** a space: select it. An agent: `pane.focus`. Claude Code's own subagent: its journal, reusing the tab's journal pane. A group header: fold.
- **Hover** an agent: a pin button, and a chevron if it has subagents.
- **Right-click** a space: rename, worktrees, group, color, icon, close. A group: edit, fold, dissolve (its spaces stay open).
- **Drag** a space or a group (after 4px): a label follows the pointer, the original dims to 35%, a 3px line with a ring at its left end shows where it lands. Over a group's header the whole group lights up, and a folded one opens after 600ms for this drag only. A dashed "Sortir du groupe" target shows under the list while a grouped space is dragged. No line means that letting go changes nothing. Near the top or bottom edge the list scrolls. Letting go outside the list, or leaving the window, cancels.
- A finished subagent counts as read after 5 seconds of its journal on screen, in the window in front; it stays listed, dimmed, until 10 minutes after its end.
- Everything starts unfolded. A space without activity for 10 minutes dims slightly and never moves.

## Built from

- `layouts/clockworks.json`: `main` with the `sidebar` column replaced by three blocks of one mod: `sidebar-top` (46px, `{"part":"top"}`), `sidebar-list` (`{"part":"list"}`), `sidebar-footer` (68px, `{"part":"foot","quota":"~/.claude/quota.json"}`). The rest is unchanged, node ids included. Added options: `activity_line`, `read_after`.
- `mods/clockworks-side/`: `main.js` routes on `props().part` (`top`, `list`, `foot`, and `journal` for the pane) and `props().menu` (`space`, `group`, `machines`, `group-edit`). `logic.js`, `groups.js`, `journal.js` and `rich.js` are pure. `spaces.js`, `menus.js` and `sidebar.js` come from the shipped `sheet-side`.
- Shipped mods it needs: `sheet-tabs`, `sheet-pane`, `files`, `changes`, the icons of `workspace-chrome`, and the `worktree` and `machine-add` dialogs.
- From `herdr`: `spaces`, `agents`, `terminals`, `panes`, `focused`, `machines`, `shared`/`setShared`, `layout`, `layoutOptions`, `theme`, `settings`, `keys`, `updates`, `window`, `readTextFile`, `watchFolder`, `openOverlay`, `setAgentOrder`, `exec`, `hc`.
- Commands: `space.select`, `space.new`, `space.move`, `space.rename`, `space.close`, `pane.focus`, `pane.split`, `pane.rename`, `pane.close`, `pane.zoom`, `terminal.peek`, `terminal.pin`, `layout.resize`, `layout.show`, `layout.hide`, `app.palette`, `app.settings`, `mod.open`.
- Programs: `sh` with `probe.sh` (every 4s while visible; the last 128 KB of the transcripts of working Claude Code sessions, found by process id in `~/.claude*/sessions`) and `journal.sh` (one subagent's journal, bounded); `git` (`rev-parse`, `symbolic-ref`, `rev-list`); `hc machine ls`, `hc get`, and `hc machine rm` then `add` when the person reconnects a rebuilt machine. No network of its own.
- `quota.sh`: the person adds it to their Claude Code status line. It writes `{version, five_hour, seven_day, updated_at}`, each window `{used_percentage, resets_at}`.
- Shared state: `clockworks.groups` `{version, groups: [{id, name, color, icon, folded, spaces}]}`, `clockworks.looks` (color and icon picked per space), `clockworks.journals`, `clockworks.read`, and Herdr's own `space.colors`.
- Art: 6 state icons and 51 group icons, 24px strokes of 2px; 35 of them are Lucide's (ISC, see `NOTICE`). Extra colors, dark/light: orange `#e39a5f`/`#b5651d`, pink `#e6a0d0`/`#b4488a`, indigo `#8488e0`/`#4f52c0`, turquoise `#58cbb0`/`#1f8a70`, lime `#c9d85f`/`#717a10`, gray `#a3a5aa`/`#686b72`.

## Watch out

- `terminals()[].records` isn't documented: ids starting with `a` are subagents, `b` background commands, and a line goes away when its work ends. Without it, show the list without subagents.
- A parent that only waits for its subagents stays `working` in Herdr. Its transcript's last message has `stop_reason: "end_turn"`: don't count it.
- A transcript's modification time isn't its last activity: read the time of the last `user` or `assistant` message.
- `space.colors` is shared with Herdr's sidebars, which only draw theme names and `#rrggbb`: write other colors as hex.
- gpui-kit has no drag inside the app. Follow `on_window_mouse_move` and `on_window_mouse_up`; a move without the left button means the release was missed. The label can't leave the mod's own block. Escape goes to the terminal, which has the keyboard.
- `ScrollHandle` can only bring a row into view: scroll near an edge one row at a time.
- `space.move` takes a 1-based index within the space's machine. Compute what a drop does once, and use it for both the line and the drop.
- `pane.split` gives the new pane the keyboard a moment later: the journal pane gives it back itself, once.
- A journal is untrusted text: no links, no pictures, bounded sizes, linear parsing.
- `stat` differs between Linux and macOS. The macOS path hasn't been tried on a Mac.
- Dragging an agent does nothing. Subagents and "Silencieux" are for Claude Code on this computer only.

## Done when

- `herdr-app check mods/clockworks-side` passes, and `layout.switch {"name":"clockworks"}` shows one list in the sidebar.
- With no stored groups, the list ends with "Nouveau groupe"; making one with a space moves that space under its header.
- For every pair of spaces, the line shown during a drag is where the space ends up; where there is no line, letting go changes nothing.
- A Claude Code agent that starts two subagents shows both under it, with what they do; the counter counts the two of them, not the parent.
- Clicking a finished subagent shows its instructions, tools and result; after 5 seconds it leaves "Terminés".
- Dissolving a group leaves its spaces open, without a group.
- Without `quota.json` the footer says "non relevé"; after a status line has run `quota.sh`, it shows both percentages.
