#!/bin/sh
# Is a program waiting for the keyboard? Linux only (says nothing elsewhere). Read-only.
#   asks.sh [<address> <pid>]...      pid: the terminal's foreground program
# Prints "<address> <how>":
#   read    a program in front reads a line from the terminal
#   secret  the same can't be seen (sudo runs as root), but typing is hidden, as for a password
#   unsure  can't be told from here: a full-screen menu, or a program behind sudo
#   busy    none of them reads
[ -r /proc/self/wchan ] || exit 0
all=$(cat /proc/[0-9]*/stat 2>/dev/null)

while [ $# -ge 2 ]; do
  address=$1 pid=$2
  shift 2
  case $pid in '' | *[!0-9]*) continue ;; esac
  # "pid (name) state ppid pgrp session tty tpgid ...": the name may hold anything.
  # The terminal, then who is in front of it.
  found=$(printf '%s\n' "$all" | awk -v pid="$pid" '
    { id = $1; line = $0; sub(/^.*\) /, "", line); if (split(line, f, " ") < 6) next
      tty[id] = f[5]; if (f[3] == f[6]) front[id] = 1 }
    END { if (!(pid in tty) || tty[pid] <= 0) exit
      n = tty[pid]; major = int(n / 256) % 4096; if (major < 136 || major > 143) exit
      printf "%d", n % 256 + int(n / 1048576) * 256
      for (id in front) if (tty[id] == n) printf " %s", id }')
  [ -n "$found" ] || continue
  pts=/dev/pts/${found%% *}
  case $found in *' '*) pids=${found#* } ;; *) continue ;; esac
  modes=" $(stty -a -F "$pts" 2>/dev/null | tr '\n;' '  ') "
  how=busy
  case $modes in
    *' -icanon '*) how=unsure ;;
    *' icanon '*)
      for p in $pids; do
        if [ ! -r "/proc/$p/fd" ]; then
          [ -d "/proc/$p" ] || continue
          [ "$how" = busy ] || continue
          case $modes in *' -echo '*) how=secret ;; *) how=unsure ;; esac
          continue
        fi
        for thread in "/proc/$p/task"/*/wchan; do
          where=
          read -r where 2>/dev/null < "$thread" || :
          case $where in wait_woken | n_tty_read) how=read ;; esac
        done
        [ "$how" != read ] || break
      done ;;
    *) continue ;;
  esac
  printf '%s %s\n' "$address" "$how"
done
exit 0
