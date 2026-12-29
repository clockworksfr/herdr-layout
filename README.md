# cw-herdr, a layout for Herdr

One sidebar for the [Herdr](https://herdr.dev) desktop app: what needs you, then your spaces in groups, with their agents and each agent's subagents under it.

![cw-herdr](preview.png)

## What it does

- **Counters** for each state: *Needs you*, *Working*, *Quiet*, *Done*. Click one to see only those.
- Under them, **cards** for the agents waiting for an answer and those that finished, one click away.
- **Groups of spaces**, with a name, one of 12 colors and one of 51 icons. Drag spaces and groups around; a line shows exactly where they will land.
- **Subagents of Claude Code**, live, with what they are doing. Click one to read its journal beside its parent: instructions, tools, result. A finished one counts as read after 5 seconds on screen; *Subagent read after*, in Settings > Look, can make it 3 or 10 seconds, a click on its row (*Click*), or the moment it finishes, so that it never stands out (*Finish*).
- **Claude Code limits** (5 hours, 7 days) at the bottom, if you set them up.
- **Terminals without an agent**, if you turn them on: dev servers, builds, logs and free shells, one click away.
- A narrow **rail** when the sidebar is folded.

### The states

| State | When |
|---|---|
| Needs you | Herdr says the agent is blocked |
| Working | it works; a parent that only waits for its subagents isn't counted |
| Waiting on subagents | its turn is over, or only subagents are left running |
| Quiet | supposed to work, but nothing written for 5 minutes; one long command is enough |
| Done | an agent finished and not read, or a subagent finished less than 10 minutes ago and not read |
| Idle | the session waits for your next message |

## Requirements

- The Herdr desktop app. Tested with 0.1.21 (core 0.1.23) on Linux. On macOS the scripts are written to work, but **nobody has tried them there yet**. Windows is untested.
- `git`, for branch names. `jq`, only for the Claude Code limits.

## Install

```sh
git clone https://github.com/clockworksfr/herdr-layout.git
cd herdr-layout && ./install.sh
```

Then show it: `herdr-app do layout.switch --name cw-herdr`, or pick it in Settings.

The script copies `layouts/cw-herdr.*` and `mods/clockworks-side/` into Herdr's folder (`$HERDR_APP_HOME`, else `~/.config/herdr-app`). It changes no setting and keeps your current layout showing.

**With an agent in Herdr**, ask:

> Add the layout from https://github.com/clockworksfr/herdr-layout, following "Layouts and mods other people made" in Herdr's AGENTS.md.

Copying `layouts/` and `mods/` by hand is enough: only the Claude Code limits need one more step.

## Claude Code limits

Claude Code gives its limits only to a status line. `quota.sh`, installed with the mod, saves them to `~/.claude/quota.json`. Nothing here edits Claude Code's files: it's up to you.

- **You have a status line script.** Once it has read its input (often `input=$(cat)`), add:

  ```sh
  printf '%s' "$input" | sh ~/.config/herdr-app/mods/clockworks-side/quota.sh
  ```

- **You have none.** Add this to `~/.claude/settings.json`; it shows nothing in Claude Code:

  ```json
  "statusLine": { "type": "command", "command": "sh ~/.config/herdr-app/mods/clockworks-side/quota.sh" }
  ```

**Several profiles** (`CLAUDE_CONFIG_DIR`): each one gets its own `quota.json`, and the sidebar shows one of them. Choose which when installing; updates remember it:

```sh
QUOTA='~/.claude-other/quota.json' ./install.sh
```

Without this step the footer shows "not set up" and everything else works.

## Groups

A new installation has none. Click *New group* under the list, or right-click a space > *Group*.

- **New space in a group**: the *+* on its header. The space gets a random icon; change it in its menu.
- **Sort**: drag a space onto a group or between its spaces. Drop it on *Remove from group* to take it out. Drag a group's header to move the group. A folded group opens if you wait over it.
- **Change**: right-click a group to edit, fold or ungroup it. Ungrouping never closes a space.
- **Colors**: a space takes its group's color until you pick one for it in its menu; the last swatch gives the group's back.
- An emoji at the start of a name replaces the icon.

## Terminals without an agent

*Settings > Look > Terminals in the tree*:

- **Off** (default).
- **Running only**: terminals where something other than the shell runs.
- **All**: free shells too. Several in one space share a line, such as "3 shells", that opens on click; turn *Group free shells* off to give each its own.

Each shows its pane's name if you gave it one, else its command, and its folder when it isn't the space's. Only the program and a known subcommand are shown (`npm run dev`, `docker compose logs`), never options, their values or other arguments: a command line may hold a password.

The prompt before the name says what the terminal is at:

| Prompt | When |
|---|---|
| `>_`, the cursor blinking | a command is at work |
| `>_` and a dot at the end of the line | a server or a log that stays up, told by its command (`npm run dev`, `docker compose up`, `tail`…) |
| `>_` | a program that mostly waits for you is open: editor, pager, `ssh`, `htop`, database prompt… |
| `>_`, muted | a free shell |
| `>?`, blinking | it waits for your answer |

A folded space or group shows the most pressing one beside its agents' state.

**A terminal that waits for your answer** (`[Y/n]`, a password, a script's question) is in *Needs you* and has its card, like an agent. Linux only, on this computer, within about 4 seconds. The mod asks the system whether the program in front reads the keyboard, and reads the end of the screen only if a question is possible; the text is neither shown nor kept. Some questions can only be told from their usual wording (behind `sudo`, or in a full-screen menu): an unusual one is missed, and one you just answered may stay until something else is printed.

Otherwise terminals count in no counter and are hidden while one filters the list.

Other options (update notice, activity line, reading delay, gaps, marks…) are in Settings > Look.

## Update and remove

When a new version is out, *Update available* shows at the bottom of the sidebar. Click it: nothing is installed before that.

- **Installed from a git clone that is still there**: *Update now* opens a tab that runs `git pull --ff-only` in the clone, then `install.sh`. It stops, changing nothing, if the clone isn't on `main`, has local changes, or isn't this repository.
- **Otherwise**: the window gives the commands to copy, and a sentence for an agent in Herdr.

*Skip this version* hides it until the next one.

To look right away: *Settings > Look > Check for updates now*. The switch opens the update window, which asks GitHub, then goes back off by itself. It works with *Update notice* off too.

By hand:

```sh
git pull && ./install.sh     # the version it replaces is kept in clockworks-backups/
```

Your groups, options and quota path are kept. To remove everything:

```sh
herdr-app do layout.switch --name main
./uninstall.sh
```

Close any *Journal* pane first, and take the `quota.sh` line out of your status line. If the window is unusable, `Ctrl+Alt+Shift+Esc` goes back to Herdr's own layout.

## What it reads and runs

- **Reads** Claude Code's sessions, transcripts and subagent journals (`~/.claude*/sessions`, `~/.claude*/projects`) and the `quota.json` you chose. A bounded part of each file, on this computer only, never written to. A profile kept elsewhere than `~/.claude*` isn't seen.
- **Runs** its scripts `probe.sh` and `journal.sh` with `sh`, and `update.sh` when you open the update window (local `git` questions about your clone) or click *Update now*; `git rev-parse`, `symbolic-ref` and `rev-list` in your spaces' folders; Herdr's `hc` to list machines and look up a terminal (its process, and the command of one listed without an agent, of which only the shortened name is kept), and, only when you click *Connect* on a rebuilt machine, to remove it and add it again (`machine rm`, `machine add`). For a space on a remote machine, Herdr runs `git` there.
- **Network**: one request, to see whether there is a new version: a `GET` of [`VERSION`](mods/clockworks-side/VERSION), a file of a few bytes, on `raw.githubusercontent.com`. At start, then once a day at most, only while the window is visible; after a failure, again an hour later, then less and less often. Also each time you ask for it (*Check for updates now*, or *Check now* in the update window). It carries no identifier and nothing about you or your spaces, but GitHub sees your IP address, as with any request. Only a version number is kept from the answer. To turn it off: *Settings > Look > Update notice*; then none is made unless you ask. *Update now* runs `git pull`, which contacts GitHub too, only when you click. No telemetry; journals never load a link or a picture.
- **Changes** one value in Herdr's `settings.json`: `check_updates`, put back to `false` after you turn it on.
- **Stores** groups, colors, read marks and the last version seen in Herdr's `shared.json`, the path of your clone in `clockworks-source` beside it (written by `install.sh`), and folds in the mod's local storage.

## Limits

- Subagents come from `records`, a field Herdr doesn't document. If it goes away, the list works without them.
- Subagents, *Quiet* and activity from transcripts are for Claude Code only, on this computer.
- Agents can't be dragged: Herdr has no command to order them, and moving one to another space would take a chain of commands this mod doesn't attempt.
- Escape doesn't cancel a drag, since the terminal keeps the keyboard: let go outside the list instead.
- `space.next` and `space.prev` follow Herdr's order, not the groups'.

## Development

`npm test` (Node 22.15 or later), then `tests/check.sh`, which builds every state with `herdr-app check` in a throwaway folder. `preview.png` is a browser rendering of made-up data, by `tests/preview.js`; the app's fonts differ slightly. [RECIPE.md](RECIPE.md) is the brief to rebuild it.

## License

Apache-2.0, see [LICENSE](LICENSE) and [NOTICE](NOTICE). Built on Herdr's `main` layout and `sheet-side` mod. Some icons are from [Lucide](https://lucide.dev) (ISC).
