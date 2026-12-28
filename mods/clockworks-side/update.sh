#!/bin/sh
# Updates cw-herdr from the git clone it was installed from: `git pull --ff-only`, then install.sh.
# Run by the sidebar's "Update now", in a tab of its own. It changes nothing else in the clone:
# anything unusual there and it stops.
#   sh update.sh --check <clone>          says whether it could: 0 yes, 10 no such clone,
#                                         11 another branch, 12 local changes
#   sh update.sh <clone> [herdr folder]
REPO=clockworksfr/herdr-layout

is_ours() { # url: GitHub over https or ssh, an ssh alias included
  case $1 in
    "https://github.com/$REPO" | "https://github.com/$REPO.git" | "https://github.com/$REPO/") return 0 ;;
    "ssh://"*"/$REPO" | "ssh://"*"/$REPO.git") host=${1#ssh://}; host=${host%%/*}; host=${host##*@}; host=${host%%:*} ;;
    *://*) return 1 ;;
    *":$REPO" | *":$REPO.git") host=${1%%:*}; host=${host##*@} ;;
    *) return 1 ;;
  esac
  case $host in
    github.com | ssh.github.com) return 0 ;;
    '' | -* | *[!A-Za-z0-9._-]*) return 1 ;;
  esac
  # What the alias stands for in the person's ssh settings; this connects to nothing.
  case $(ssh -G "$host" 2>/dev/null | sed -n 's/^hostname //p') in github.com | ssh.github.com) return 0 ;; esac
  return 1
}

look() { # clone
  why=
  top=$(git -C "$1" rev-parse --show-toplevel 2>/dev/null) || top=
  if [ -z "$top" ] || [ "$(cd "$1" && pwd -P)" != "$(cd "$top" && pwd -P)" ] || [ ! -f "$1/install.sh" ] \
    || ! is_ours "$(git -C "$1" remote get-url origin 2>/dev/null)"; then
    why="Not a clone of github.com/$REPO: $1"
    return 10
  fi
  branch=$(git -C "$1" symbolic-ref --short -q HEAD) || branch="no branch"
  if [ "$branch" != main ]; then
    why="The clone is on \"$branch\", not on main: $1"
    return 11
  fi
  changes=$(git -C "$1" status --porcelain 2>&1) || changes=${changes:-"git status failed"}
  if [ -n "$changes" ]; then
    why="The clone has local changes: $1
$changes"
    return 12
  fi
}

finish() { # code
  echo
  # The tab may close with its program: leave time to read.
  if [ -t 0 ]; then printf 'Press Enter to finish. '; read -r _ || true; fi
  exit "$1"
}

main() {
  unset GIT_DIR GIT_WORK_TREE GIT_INDEX_FILE
  if [ "$1" = --check ]; then look "${2:-}"; exit $?; fi
  clone=${1:-}
  app=${2:-${HERDR_APP_HOME:-$HOME/.config/herdr-app}}
  echo "Updating cw-herdr from $clone"
  echo
  look "$clone"
  code=$?
  if [ "$code" != 0 ]; then
    printf '%s\n\nNothing was changed.\n' "$why"
    finish "$code"
  fi
  if ! git -C "$clone" pull --ff-only origin main; then
    echo
    echo "git couldn't bring the clone up to date (see above). Nothing was installed."
    finish 1
  fi
  echo
  if ! (cd "$clone" && ./install.sh "$app"); then
    echo
    echo "The clone is up to date, but installing it failed (see above)."
    finish 1
  fi
  echo
  echo "cw-herdr $(cat "$app/mods/clockworks-side/VERSION" 2>/dev/null) is installed."
  finish 0
}

# Read whole before it runs: install.sh replaces this very file.
main "$@"; exit
