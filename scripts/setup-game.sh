#!/bin/sh
# Fetches the Retro Bowl game runtime (New Star Games' compiled GameMaker HTML5 build,
# as repackaged by https://github.com/8bitCAP/Retro-Bowl "Retro Bowl Plus") into
# ./html5game/, which is git-ignored. The runtime is NOT part of this repository:
# only the mod layer (index.html + mod-menu.js) is.
#
# POSIX sh — runs with `sh`, `bash`, `dash`, `zsh`, Git Bash, WSL ...
# Usage: sh scripts/setup-game.sh     (no shell? use: npm run setup  → scripts/setup-game.js)
set -eu
cd "$(dirname "$0")/.."

UPSTREAM="https://github.com/8bitCAP/Retro-Bowl"
if [ -f html5game/RetroBowl.js ]; then
  echo "html5game/ already present — nothing to do."
  exit 0
fi

echo "Downloading game runtime from $UPSTREAM ..."
TMP="$(mktemp -d 2>/dev/null || mktemp -d -t retroball)"
trap 'rm -rf "$TMP"' EXIT
curl -fsSL "$UPSTREAM/archive/refs/heads/main.tar.gz" -o "$TMP/src.tar.gz"
mkdir -p "$TMP/x"
tar -xzf "$TMP/src.tar.gz" -C "$TMP/x"
SRC="$(find "$TMP/x" -maxdepth 3 -type d -path "*/rb/html5game" | head -n 1)"
if [ -z "$SRC" ]; then
  echo "Could not find html5game/ in the upstream archive." >&2
  exit 1
fi
cp -R "$SRC" ./html5game
# upstream's bundle ends with a stray `cpd;` statement (ReferenceError) followed by their speed
# patch. Strip the stray line (portable sed: no -i); the speed patch lives in mod-menu.js instead.
sed '/^cpd;$/d' ./html5game/RetroBowl.js > "$TMP/RetroBowl.js" && cp "$TMP/RetroBowl.js" ./html5game/RetroBowl.js
echo "Done: $(ls html5game | wc -l | tr -d ' ') files in html5game/. Now run: npm start"
