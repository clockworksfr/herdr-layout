#!/bin/sh
# Is a program waiting for the keyboard? Linux only (says nothing elsewhere). Read-only.
#   asks.sh [<address> <pid>]...      pid: any program of the terminal, its shell for one
# Prints "<address> <how>":
#   read    a program in front reads a line from the terminal
#   secret  the same can't be seen (sudo runs as root), but typing is hidden, as for a password
#   unsure  can't be told from here: a full-screen menu, or a program behind sudo
#   busy    none of them reads
# then, when another program than <pid> is in front, its arguments, each after a tab: Herdr doesn't
# name those of another user (sudo).
[ -r /proc/self/wchan ] || exit 0
asked=$*

# "pid (name) state ppid pgrp session tty tpgid ...": the name may hold anything.
# One line for each pid asked: address, pid, terminal, who leads in front, everyone in front.
cat /proc/[0-9]*/stat 2>/dev/null | awk -v asked="$asked" '
  { id = $1; line = $0; if (id !~ /^[0-9]+$/ || !sub(/^.*\) /, "", line) || split(line, f, " ") < 6) next
    tty[id] = f[5]; if (f[5] > 0 && f[3] == f[6]) { front[f[5]] = front[f[5]] " " id; lead[f[5]] = f[3] } }
  END { n = split(asked, a, " ")
    for (i = 1; i < n; i += 2) { t = tty[a[i + 1]]; major = int(t / 256) % 4096
      if (major >= 136 && major <= 143 && t in front) print a[i], a[i + 1], t % 256 + int(t / 1048576) * 256, lead[t] front[t] } }' |
while read -r address pid n leader pids; do
  pts=/dev/pts/$n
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
  printf '%s %s' "$address" "$how"
  [ "$leader" = "$pid" ] || tr '\t\n\000' '  \t' 2>/dev/null < "/proc/$leader/cmdline" | sed 's/^/\t/;s/\t$//'
  echo
done
exit 0
