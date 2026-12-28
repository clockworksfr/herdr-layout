#!/bin/sh
# Keeps Claude Code's plan limits where the sidebar reads them: <profile>/quota.json.
# Give it what Claude Code sends to a status line, on standard input. Needs jq.
#   With a status line of your own, after it has read its input into $input:
#     printf '%s' "$input" | sh ~/.config/herdr-app/mods/clockworks-side/quota.sh
#   Without one, it can be the status line itself (it shows nothing).
# The profile is $CLAUDE_CONFIG_DIR, else ~/.claude.
# Every session sends the limits of its own last reply, so for each window the later one wins,
# then the fuller one. Never prints, never fails the status line.
(
  quota=${CLAUDE_CONFIG_DIR:-$HOME/.claude}/quota.json
  input=$(cat)
  command -v jq || exit 0
  tmp=$(mktemp "$quota.XXXXXX") || exit 0
  trap 'rm -f "$tmp"' EXIT
  old=$(jq -c 'if type == "object" then . else null end' "$quota") || old=null
  printf '%s' "$input" | jq -e -c --argjson old "${old:-null}" '
    def newer($a; $b): ($a.resets_at // 0) as $x | ($b.resets_at // 0) as $y
      | if $x != $y then $x > $y else ($a.used_percentage // -1) >= ($b.used_percentage // -1) end;
    def pick($k): .rate_limits[$k] as $n
      | if $n.used_percentage != null and newer($n; $old[$k]) then $n | {used_percentage, resets_at} else $old[$k] end;
    if .rate_limits.five_hour.used_percentage == null and .rate_limits.seven_day.used_percentage == null then empty
    else {version: 1, five_hour: pick("five_hour"), seven_day: pick("seven_day")}
      | .updated_at = (if {five_hour, seven_day} == ($old | {five_hour, seven_day}) and ($old.updated_at // 0) > now - 60
          then $old.updated_at else (now | floor) end)
    end' > "$tmp" && mv -f "$tmp" "$quota"
) >/dev/null 2>&1
exit 0
