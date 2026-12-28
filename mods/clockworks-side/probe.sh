#!/bin/sh
# Reads what Claude Code writes about its sessions. Read-only.
#   probe.sh <bytes> [<address> <pid> <id,id,...|->]...
# For each terminal: the end of its session's transcript, and for each subagent id its
# description file and the end of its transcript. Each file is announced by a line
#   @@ <log|meta> <address> <id|main> <mtime> <birth> <size>
# (a transcript line starts with "{", so the two can't be confused).
bytes=$1
shift

# GNU stat, else macOS's.
if stat -c %s / >/dev/null 2>&1; then facts() { stat -c '%Y %W %s' "$1"; }; else facts() { stat -f '%m %B %z' "$1"; }; fi

emit() { # kind address id file
  [ -f "$4" ] || return 0
  facts=$(facts "$4" 2>/dev/null) || return 0
  printf '\n@@ %s %s %s %s\n' "$1" "$2" "$3" "$facts"
  if [ "${facts##* }" -gt "$bytes" ]; then
    tail -c "$bytes" "$4" | tail -n +2 # the first line is cut
  else
    cat "$4"
  fi
}

while [ $# -ge 3 ]; do
  address=$1 pid=$2 ids=$3
  shift 3
  # One folder per Claude profile: ~/.claude, ~/.claude-other, ...
  for session in "$HOME"/.claude*/sessions/"$pid".json; do
    [ -f "$session" ] || continue
    profile=${session%/sessions/*}
    sid=$(sed -n 's/.*"sessionId" *: *"\([0-9A-Za-z-]*\)".*/\1/p' "$session" | head -n 1)
    [ -n "$sid" ] || continue
    for log in "$profile"/projects/*/"$sid".jsonl; do
      [ -f "$log" ] || continue
      emit log "$address" main "$log"
      [ "$ids" = - ] && continue
      dir=${log%.jsonl}/subagents
      old_ifs=$IFS
      IFS=,
      for id in $ids; do
        IFS=$old_ifs
        emit meta "$address" "$id" "$dir/agent-$id.meta.json"
        emit log "$address" "$id" "$dir/agent-$id.jsonl"
      done
      IFS=$old_ifs
    done
  done
done
exit 0
