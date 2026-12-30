# cw-herdr

One sidebar for the whole window: four counters by state, a short "for you" list of agents that wait or have finished, then the spaces, sorted by hand into named and colored groups, with their agents and each agent's subagents under them. Claude Code's limits sit at the bottom. A click on a subagent opens its journal beside its parent.

![cw-herdr](preview.png)

## What you see

Herdr's `main` layout with a different sidebar, 330px wide (60px as a rail). Dark or light, every color is the theme's, except the six extra group colors below.

- **Top** (46px): a 28px search button ("Search or run" and the palette's shortcut), then `+` for a new space.
- **Counters**: four 50px tiles, "Needs you", "Working", "Quiet", "Done": an 18px semibold number over an 11px label; two lines of two under 320px. "Needs you" is filled with `blocked` when it isn't 0, "Done" is tinted with `ansi10`.
- **Cards**: up to 3 red-tinted cards for agents waiting for an answer (title, time, space and message, an "Open" button), up to 2 green-tinted 36px rows for finished ones, then "and N more".
- **Spaces without a group** come first, then the groups.
- **Group header**: 34px with 14px above it, no fill: a 22px icon tile, a 13px semibold name in the group's color, a 1px line in that color (alpha `59`) up to the buttons, "+" and a chevron. Under the pointer: tinted (alpha `24`). Folded over the active row: filled like it, the name in `foreground`. Folded, it also shows the icon of the most urgent state inside. Its spaces are indented under a 1.5px line in the group's color.
- **Space title**: 28px with 8px above it, 13px semibold, in full `foreground` for the active space, alpha `b8` for the others; before it a 9px square, the picked icon, or the name's own emoji; after it the branch and ahead/behind.
- **Agent row**: 26px, 12.5px regular, one 13px step further than its space: state icon, title, state and time. While it works, a second 11.5px line says what it is doing (43px in all).
- **Active row** (agent, terminal, folded space or group, and in the rail): its state's color behind it (alpha `47`; `accent` when idle, `ansi6` for a terminal at work), a semibold title. The titles of the other working agents are at alpha `b8`.
- **Rows with news**: "Needs you" is tinted with `blocked` (alpha `21`), an unread "Done" with `ansi10` (alpha `1a`), both with a full `foreground` title.
- **Subagent row**: 12px, one more 13px step, joined to its parent by a thin line.
- **"+ New group"**: a dim 28px row at the end.
- **Footer** (68px): two 5px bars, "5h" and "7d", with the percentage and the time left; buttons for machines, settings and folding.
- **Rail** (60px): a mark and a state icon per space, a line and a tile per group, the two percentages.
- **Journal pane**, to the right of the parent's terminal: title and state, the instructions behind a side line, messages with light Markdown, one line per tool colored by family (files `ansi4`, edits `ansi5`, commands `ansi3`, web and MCP `ansi6`), at most 4 lines of output each, then the result in a green-tinted card.
- **Group window** (dialog, 520px): name, 12 swatches in a line, 51 icons under nine headings in an area that scrolls, the spaces as chips, then Ungroup, Cancel, Save. The icon area shrinks with the window, so the buttons always show.

## How it behaves

- **States**, most urgent first: blocked = "Needs you", `blocked` color; working = "Working", a turning ring, `working`; waiting for its subagents = "Waiting on subagents", an hourglass, not counted; quiet = "Quiet", `ansi12`, working but nothing written for 5 minutes; done = "Done", `ansi10`; idle = "Idle", muted.
- **Click** a counter: only that state, with the groups that match open. Click it again to go back. The person's folds don't change.
- **Click** a space: select it. An agent: `pane.focus`. Claude Code's own subagent: its journal, reusing the tab's journal pane. A group header: fold; its "+": `space.new`, then the space that shows up goes into the group with a random unused icon.
- **Hover** an agent: a pin button, and a chevron if it has subagents.
- **Right-click** a space: rename, worktrees, group, color, icon, close. A group: edit, fold, ungroup (its spaces stay open).
- **Drag** a space or a group (after 4px): a label follows the pointer, the original dims to 35%, a 3px line with a ring at its left end shows where it lands. Over a group's header the whole group lights up, and a folded one opens after 600ms for this drag only. A dashed "Remove from group" target shows under the list while a grouped space is dragged. No line means that letting go changes nothing. Near the top or bottom edge the list scrolls. Letting go outside the list, or leaving the window, cancels.
- A finished subagent counts as read after 5 seconds of its journal on screen, in the window in front (option `read_after`: `3`, `5`, `10`, `click` for a click on its row, `finish` for as soon as it ends); it stays listed, dimmed, until 10 minutes after its end.
- **Terminals without an agent** (option `terminals`: `off` by default, `running`, `all`; anything else is `off`): under their space, after its agents, at the same indent, 24px, a prompt icon `>_` in `ansi6`. At work: its cursor blinks (`loop` on opacity, 900ms). A server, told by its command: still, with a 6px dot on the right. A program that mostly waits for the person (editors, pagers, `ssh`, `htop`…): still. Waiting for an answer: `>?` in `blocked`, blinking, the row tinted, "Needs you" and the time; it is in the "Needs you" counter, its filter and "For you", and the rail shows it. A folded space or group shows the most pressing one. The command is in the terminal's font; a free shell: muted. Two or more unnamed free shells share a "3 shells" line that opens on click, unless the switch `group_shells` (on) is off. Folder on the right if it isn't the space's. Click: `pane.focus`, or `terminal.peek` without a pane. Otherwise not in the counters, "For you", group states, agent order or rail; hidden by a counter's filter.
- **Movement**: rows of the tree and the "For you" block open and close in 170ms (`transition` on height) instead of jumping; nothing moves during a drag or when a counter is clicked.
- **Update notice** (switch `update_notice`, on): a 30px row above the footer, "Update available" and the version; in the rail, its icon. Click: a 480px dialog with both versions, then *Update now* (a new tab running `update.sh`) if the clone it was installed from can be updated, else commands and a sentence for an agent, each with *Copy*. *Skip this version* hides it until a later one. The switch `check_updates` (off) stands for a button, which Settings has none of for a layout: turned on, the mod puts it back off in `settings.json` (`writeTextFile` with the text it read), opens that dialog and asks at once; *Check now* in the dialog asks again.
- Everything starts unfolded. A space without activity for 10 minutes never moves.

## Built from

- `layouts/cw-herdr.json`: `main` with the `sidebar` column replaced by three blocks of one mod: `sidebar-top` (46px, `{"part":"top"}`), `sidebar-list` (`{"part":"list"}`), `sidebar-footer` (68px, `{"part":"foot","quota":"~/.claude/quota.json"}`). The rest is unchanged, node ids included. Added options: `activity_line`, `read_after`, `terminals`, `update_notice`.
- `mods/clockworks-side/`: `main.js` routes on `props().part` (`top`, `list`, `foot`, and `journal` for the pane) and `props().menu` (`space`, `group`, `machines`, `group-edit`). `logic.js`, `groups.js`, `shells.js`, `version.js`, `journal.js` and `rich.js` are pure. `spaces.js`, `menus.js` and `sidebar.js` come from the shipped `sheet-side`.
- Shipped mods it needs: `sheet-tabs`, `sheet-pane`, `files`, `changes`, the icons of `workspace-chrome`, and the `worktree` and `machine-add` dialogs.
- From `herdr`: `spaces`, `agents`, `terminals`, `panes`, `focused`, `machines`, `shared`/`setShared`, `layout`, `layoutOptions`, `theme`, `settings`, `keys`, `updates`, `window`, `readTextFile`, `writeTextFile`, `watchFolder`, `openOverlay`, `setAgentOrder`, `exec`, `hc`.
- Commands: `space.select`, `space.new`, `space.move`, `space.rename`, `space.close`, `pane.focus`, `pane.split`, `pane.rename`, `pane.close`, `pane.zoom`, `terminal.peek`, `terminal.pin`, `layout.resize`, `layout.show`, `layout.hide`, `app.palette`, `app.settings`, `mod.open`.
- Programs: `sh` with `probe.sh` (every 4s while visible; the last 128 KB of the transcripts of working Claude Code sessions, found by process id in `~/.claude*/sessions`) and `journal.sh` (one subagent's journal, bounded); `git` (`rev-parse`, `symbolic-ref`, `rev-list`); `hc machine ls`, `hc get`, and `hc machine rm` then `add` when the person reconnects a rebuilt machine. One request: `GET https://raw.githubusercontent.com/clockworksfr/herdr-layout/main/mods/clockworks-side/VERSION`, at start then at most every 24h (after a failure 1h, 2h, 4h… up to 24h), shared by every copy, none when the option is off. GitHub sees the IP address.
- `update.sh`: `--check <clone>` (0, or 10 not a clone of this repository, 11 another branch, 12 local changes), else `git pull --ff-only origin main` then `install.sh`. `install.sh` writes the clone's path in `<herdr folder>/clockworks-source`.
- `quota.sh`: the person adds it to their Claude Code status line. It writes `{version, five_hour, seven_day, updated_at}`, each window `{used_percentage, resets_at}`.
- Shared state: `clockworks.groups` `{version, groups: [{id, name, color, icon, folded, spaces}]}`, `clockworks.looks` (color and icon picked per space), `clockworks.journals`, `clockworks.read`, `clockworks.update` `{version, at, fails, skipped}`, and Herdr's own `space.colors`.
- Art: 4 state icons (Working and Waiting are characters: `frames` of a braille spinner, 90ms, and of one to three dots, 450ms; Needs you breathes), 3 parts of a prompt and 51 group icons, 24px strokes of 2px; 35 of them are Lucide's (ISC, see `NOTICE`). Extra colors, dark/light: orange `#e39a5f`/`#b5651d`, pink `#e6a0d0`/`#b4488a`, indigo `#8488e0`/`#4f52c0`, turquoise `#58cbb0`/`#1f8a70`, lime `#c9d85f`/`#717a10`, gray `#a3a5aa`/`#686b72`.

## Watch out

- `terminals()[].records` isn't documented: ids starting with `a` are subagents, `b` background commands, and a line goes away when its work ends. Without it, show the list without subagents.
- What the network answers is untrusted: keep a strict `x.y.z` and drop the rest; never build a command, an address or a text from it. `fetch` has no timeout and no size limit: race it with `cx.timer.after`, send a `Range`.
- `install.sh` replaces the mod while it runs, and a program's tab may close when it ends: `update.sh` is read whole first, and waits for Enter.
- A space made without a folder has an empty `folder`: take its first terminal's.
- A command line may hold a password anywhere: show the program and a subcommand from a known list, and never the pane's title, where shells write the whole command. `terminals()[].foreground` (`{argv, cwd, name, pid}`) isn't documented: without it, ask `hc get` for the rows on screen only, at most every 20s, and keep only the shortened name.
- A parent that only waits for its subagents stays `working` in Herdr. Its transcript's last message has `stop_reason: "end_turn"`: don't count it.
- A transcript's modification time isn't its last activity: read the time of the last `user` or `assistant` message.
- `space.colors` is shared with Herdr's sidebars, which only draw theme names and `#rrggbb`: write other colors as hex.
- gpui-kit has no drag inside the app. Follow `on_window_mouse_move` and `on_window_mouse_up`; a move without the left button means the release was missed. The label can't leave the mod's own block. Escape goes to the terminal, which has the keyboard.
- `ScrollHandle` can only bring a row into view: scroll near an edge one row at a time.
- `space.move` takes a 1-based index within the space's machine. Compute what a drop does once, and use it for both the line and the drop.
- `pane.split` gives the new pane the keyboard a moment later: the journal pane gives it back itself, once.
- A journal is untrusted text: no links, no pictures, bounded sizes, linear parsing.
- `stat` differs between Linux and macOS. The macOS path hasn't been tried on a Mac.
- Dragging an agent does nothing. Subagents and "Quiet" are for Claude Code on this computer only.

## Done when

- `herdr-app check mods/clockworks-side` passes, and `layout.switch {"name":"cw-herdr"}` shows one list in the sidebar.
- With no stored groups, the list ends with "New group"; making one with a space moves that space under its header.
- For every pair of spaces, the line shown during a drag is where the space ends up; where there is no line, letting go changes nothing.
- A Claude Code agent that starts two subagents shows both under it, with what they do; the counter counts the two of them, not the parent.
- Clicking a finished subagent shows its instructions, tools and result; after 5 seconds it leaves "Done".
- Ungrouping leaves its spaces open, without a group.
- Without `quota.json` the footer says "not set up"; after a status line has run `quota.sh`, it shows both percentages.
