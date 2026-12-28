# ClockWorks, a layout for Herdr

One sidebar for the [Herdr](https://herdr.dev) desktop app: what needs you, then your spaces in groups, with their agents and each agent's subagents under it.

![ClockWorks](preview.png)

## What it does

- **Counters** for each state: *Needs you*, *Working*, *Quiet*, *Done*. Click one to see only those.
- Under them, **cards** for the agents waiting for an answer and those that finished, one click away.
- **Groups of spaces**, with a name, one of 12 colors and one of 51 icons. Drag spaces and groups around; a line shows exactly where they will land.
- **Subagents of Claude Code**, live, with what they are doing. Click one to read its journal beside its parent: instructions, tools, result. A finished one counts as read after 5 seconds on screen.
- **Claude Code limits** (5 hours, 7 days) at the bottom, if you set them up.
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

Then show it: `herdr-app do layout.switch --name clockworks`, or pick it in Settings.

The script copies `layouts/clockworks.*` and `mods/clockworks-side/` into Herdr's folder (`$HERDR_APP_HOME`, else `~/.config/herdr-app`). It changes no setting and keeps your current layout showing.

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

- **Sort**: drag a space onto a group or between its spaces. Drop it on *Remove from group* to take it out. Drag a group's header to move the group. A folded group opens if you wait over it.
- **Change**: right-click a group to edit, fold or ungroup it. Ungrouping never closes a space.
- **Colors**: a space takes its group's color until you pick one for it in its menu; the last swatch gives the group's back.
- An emoji at the start of a name replaces the icon.

Options (activity line, reading delay, gaps, marks…) are in Settings > Look.

## Update and remove

```sh
git pull && ./install.sh     # the version it replaces is kept in clockworks-backups/
```

```sh
herdr-app do layout.switch --name main
./uninstall.sh
```

Close any *Journal* pane first, and take the `quota.sh` line out of your status line. If the window is unusable, `Ctrl+Alt+Shift+Esc` goes back to Herdr's own layout.

## What it reads and runs

- **Reads** Claude Code's sessions, transcripts and subagent journals (`~/.claude*/sessions`, `~/.claude*/projects`) and the `quota.json` you chose. A bounded part of each file, on this computer only, never written to. A profile kept elsewhere than `~/.claude*` isn't seen.
- **Runs** its two scripts `probe.sh` and `journal.sh` with `sh`; `git rev-parse`, `symbolic-ref` and `rev-list` in your spaces' folders; Herdr's `hc` to list machines and look up a terminal, and, only when you click *Connect* on a rebuilt machine, to remove it and add it again (`machine rm`, `machine add`). For a space on a remote machine, Herdr runs `git` there.
- **Network**: none of its own. No `fetch`, no telemetry; journals never load a link or a picture.
- **Stores** groups, colors and read marks in Herdr's `shared.json`, and folds in the mod's local storage.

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
