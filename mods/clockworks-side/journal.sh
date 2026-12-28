#!/bin/sh
# Reads one Claude Code subagent's journal, for the panel. Read-only and bounded.
#   journal.sh <subagent id> <stamp of the copy already read, or ->
# Prints "@@ missing", "@@ same <stamp>", or:
#   @@ journal <stamp> <cut: 0|1>
#   @@ meta      then its description file
#   @@ head      then its first messages (the instructions)
#   @@ tail      then its last messages
# Every other line is JSON and starts with "{".
LC_ALL=C
export LC_ALL
id=$1 known=$2
case $id in
  a????????*) ;;
  *) exit 2 ;;
esac
case $id in *[!0-9A-Za-z_-]*) exit 2 ;; esac

scan=33554432  # at most this much of the end of the file is looked at...
keep=524288    # ...and this much of its messages printed
line=262144    # a longer message (a picture, mostly) is left out
start=4194304   # how far from the start the instructions are looked for

log=
for file in "$HOME"/.claude*/projects/*/*/subagents/agent-"$id".jsonl "$HOME"/.claude*/projects/*/*/subagents/workflows/*/agent-"$id".jsonl; do
  [ -f "$file" ] && log=$file && break
done
[ -n "$log" ] || { echo "@@ missing"; exit 0; }
meta=${log%.jsonl}.meta.json

# Claude Code appends lines of its own between the messages: only these are wanted.
messages() { grep -E '"type":"(user|assistant)"' | awk -v max="$line" 'length($0) <= max'; }

# GNU stat, else macOS's.
if stat -c %s / >/dev/null 2>&1; then stamp() { stat -c '%Y:%s' "$@"; }; else stamp() { stat -f '%m:%z' "$@"; }; fi
size=$(wc -c < "$log" 2>/dev/null) || { echo "@@ missing"; exit 0; }
stamp=$(stamp "$log" "$meta" 2>/dev/null | tr '\n' ':')
[ "$stamp" = "$known" ] && { echo "@@ same $stamp"; exit 0; }

work=$(tail -c "$scan" "$log" | messages | tail -c "$((keep + 1))" | wc -c)
cut=0
[ "$size" -gt "$scan" ] || [ "$work" -gt "$keep" ] && cut=1
printf '@@ journal %s %s\n@@ meta\n' "$stamp" "$cut"
[ -f "$meta" ] && head -c 65536 "$meta"
printf '\n@@ head\n'
head -c "$start" "$log" | messages | head -n 6
printf '\n@@ tail\n'
tail -c "$scan" "$log" | messages | tail -c "$keep"
printf '\n'
exit 0
