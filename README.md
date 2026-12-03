# RETROBALL · Modded

**My own mod menu for Retro Bowl** — a fan-made web build with an in-game mod panel.
Based on [jaxsonbunch/retro-bowl-modded](https://github.com/jaxsonbunch/retro-bowl-modded) (MIT).

Game runtime: the **Retro Bowl Plus** web build (~v1.5.57, Dec 2022 era — 960×540, kickoffs, player avatars,
sim-era logic) repackaged by [8bitCAP/Retro-Bowl](https://github.com/8bitCAP/Retro-Bowl). The mod hooks were
re-mapped to this build's obfuscated names (see below).

> **Unofficial fan project.** Retro Bowl is a trademark of **New Star Games**. This project is not
> affiliated with, endorsed by or sponsored by New Star Games. The compiled game runtime
> (`html5game/`) is **not** part of this repository — only the mod layer is. Don't redistribute
> the game files; keep this for personal use.

## Setup (one time)

```bash
npm run setup     # downloads the game runtime into ./html5game (git-ignored) — Windows/macOS/Linux, no bash needed
npm start         # → node scripts/serve.js → http://localhost:8000
```

(`sh scripts/setup-game.sh` does the same via curl+tar if you prefer a shell script.)

The game must be served over HTTP (GameMaker HTML5 builds don't run from `file://`). The runtime itself
(script, textures, sounds) is fetched from a public CDN mirror of the fan repo (jsDelivr, pinned to the commit
the mod hooks were mapped against) because hosted previews proxy large files too slowly; it falls back to
this server's copy automatically, and `?local` in the URL forces the local copy (e.g. offline). A **LOADING** box is shown
until the game is ready. The bundled server gzips the 5.4 MB runtime (~0.8 MB over the wire; reloads revalidate and get 304s), which also matters in
hosted previews: if the page shows **GAME RUNTIME DID NOT LOAD**, the big script was blocked by the
hosting/proxy — run it locally. **WEBGL IS REQUIRED** means the browser has no WebGL (enable
hardware acceleration). The panel footer shows the hook status (`HOOKS: ACTIVE` = good).

The player-speed patch lives in `mod-menu.js` (`installSpeedPatch`), wrapping the runtime's per-frame step.

## Using the mod menu

- **⛶** (bottom-left) or **F** = fullscreen. The game scales itself to the window (aspect kept) and re-scales on resize — don't add CSS canvas sizing, it breaks mouse mapping.
- **MOD MENU** button (top-right) opens the panel, **X** closes it, **/** hides/shows everything.
- **Start screen** (the screen that greets you when the game has loaded, over the game's own title art):
  **CONTINUE** (or **NEW GAME** when this browser has no save yet), **LOAD SAVE FILE** — any Retro Bowl save
  (the raw `[savegame]` `.ini`, or the mod menu's JSON export) is stored as your save and the game restarts with
  it — and **LOAD MOD FILE** — a `.js` mod (same format as the files in `mods/`) is kept in this browser, run
  right away **and on every later start**; the list shows mods from the `mods/` folder and the ones loaded from
  files (✕ removes one; a broken file stays listed with its error). **SHOW THIS SCREEN AT STARTUP** switches the
  screen off for good if you prefer the plain game. Enter / Esc continue. It can be reopened any time from the
  mod menu (OPEN THE START SCREEN).
- **Hub overlay (optional, off by default)** — a big-button panel over the game's hub (CONTINUE / ROSTER / FRONT
  OFFICE / HALL OF FAME / LEAGUE / OPTIONS / ACHIEVEMENTS running the game's own click scripts, team meters,
  standings, ticker). Key **H** or the mod menu's SHOW / HIDE THE HUB OVERLAY turns it on; its CLOSE button turns
  it off.
- Toggles take effect immediately. Save edits (credits, salary cap, fans, roster, draft picks,
  facilities) are written to the save and show after **RELOAD GAME**.
- Pressing the game's own **ROSTER** button opens the **LINEUP · WHO IS PLAYING** screen on top of the roster
  screen (also from the mod menu via OPEN LINEUP MENU). It is built like an in-game screen, not a web popup:
  it sits exactly on the game canvas and scales with it (fit / fullscreen), and it is skinned from the game's
  own pixel art — pitch, panel frames, buttons and background are cut from the game's texture pages at
  runtime, and every card shows the player's real face from the game's face sheets. Your starters stand in
  formation, laid out like a match with the offense on the left facing right — QB · RB | WR · TE | OL at the
  line of scrimmage, then DL | LB | DB (CB · SF) | K · KP — in the game's own roster order and with the game's
  own labels (position numbers as the game stores them: 1 QB, 2 RB, 3 TE, 4 WR, 5 OL, 6 DL, 7 LB, 8 CB, 9 SF,
  10 K, 11 KP) — each as a card with position, OVR, name and condition; the bench (and injured
  players) sit below in one framed group per position. Tap a spot, then a benched player (or the other way
  round) to put him on the field; tap two starters to swap their spots; an EMPTY spot means nobody of that
  position is on the field. ↺ on a bench group (or RESET ALL) returns to the game's own best-rated order.
  Takes effect at the next play (incl. the opening kickoff) and is saved with your game — positions never
  change, only who starts. When you press the game's own ROSTER button in the hub, the menu takes that
  screen's place, so DONE / X / Esc return to the hub. **GAME ROSTER ›** opens the game's own Roster
  screen (tap a player there for his details) — and closes the menu, whichever way it was opened.
- First launch asks whether to load `saves/starter.json` (max credits / facilities / a full 10-man roster).

### Features

| From the original project | Added here |
| --- | --- |
| Gameplay cheats: FG aimbot, no tackles, no interceptions | **Mod registry** — add a mod in one place (`MOD_CATEGORIES` in `mod-menu.js`) |
| Player cheats: no fumbles / injuries, infinite throw range & stamina, auto stiff-arm, speed ×1–3 | **Mod profiles** — save / load / delete named sets of toggles |
| Utilities: freeze clock, unlimited downs, give TD, win game | **Max key players** — set the roster cap, 10–24 (slider or the −/+ buttons next to it; the panel's status line shows `CAP n`, the cap the game is really running with; the game's own cap is 10, or 12 whenever the salary cap is over $150M — the slider value always wins). Rebuilds the signing check, free agency, the hub's signing check and the roster screen's Create event (installed on the runtime's object asset, since object events don't go through the global name); the "Players n / cap" header follows, and above 14 the roster page scales its cards so everyone fits in two rows |
| | **Lineup · who is playing** — an in-game screen that opens when you press the game's ROSTER button: it covers the game canvas exactly and scales with it, skinned from the game's own art (pitch, frames, buttons, background) with the players' real faces. Starters on a pitch (offense left facing right: QB·RB | WR·TE | OL ║ LOS ║ DL | LB | DB | K·KP — the game's position numbers and labels, cards with position/OVR/name/condition), bench + injured below in framed groups. Tap a spot then a benched player (or vice versa) to put him on the field, tap two starters to swap spots, EMPTY spots show positions with nobody on the field. ↺ per group / RESET ALL = back to the game's auto (best-rated) order. Picks live on the players (saved with the game) and the engine puts them on the field at the next play. GAME ROSTER › hands over to the game's own Roster screen for player details. |
| Credits, salary cap, fans, morale, roster limit, draft picks, facilities editors | **Hook status line** — shows whether the game hooks attached |
| Export / import all data as JSON, starter save | **Save data injection** — view / paste / copy / file-load the raw `[savegame]` INI, then INJECT + RELOAD (also accepts JSON exports and `.ini` files) |
| | **Desktop app (Windows)** — `npm run desktop` / `npm run dist:win` (Electron shell in `desktop/`, also built by GitHub Actions): own window, offline, saves / mods / data packs as files in `Documents\RETROBALL`, auto-save to file after every game save, start screen loads a PC save file |
| | **Start screen** — on the game's own title art: CONTINUE / NEW GAME, **LOAD SAVE FILE** (`.ini` / JSON export), **LOAD MOD FILE** (`.js`, kept in the browser and run on every start, removable), STARTUP toggle; `Jax.start`, `Jax.fileMods` |
| | **Hub overlay (optional)** — big in-game buttons over the hub that run the game's own click scripts, team meters, standings, ticker; key `H`, `Jax.hub` |
| | **Open mod platform** — drop any `.js` into `mods/` and it runs with the game (file-name order), with a small documented `window.Jax` API (wrap game scripts by their GML name, add a menu section, per-mod settings, events). Also a **CUSTOM CODE** box in the menu to paste and run a snippet. See `mods/README.md`. |
| | **AI keeps up** (first mod in `mods/`) — computer teams get +1 offense & defense per N players you carry above 10, so a big roster still meets strong opponents |
| | **Data packs** (`data/`) — any `.txt` you drop in replaces the game's own file of that name: teams, colours, kits, schedule, player-name pools, colleges, UI text |
| | **League editor** & **player editor** mods — edit every computer team's name/abbreviation/offense/defense (with presets and "keep my ratings"), edit your players and add new ones through the game's own generator |
| | **Mods manager** — switch any mod on/off from the menu, export/import all mod settings as JSON |
| | Rebranded panel, removed custom ticker text |

## Desktop app (Windows)

The same game as a desktop program: its own window, offline, and **your saves, mods and data packs as real files
on the PC** in one folder, `Documents\RETROBALL`:

```
Documents\RETROBALL\
  Saves\   save files (.ini). RETROBALL autosave.ini is written after every in-game save (the previous
           version is kept as "RETROBALL autosave - previous.ini"); the start screen lists every file here
           with LOAD / ✕, and "SAVE A COPY" makes a named one.
  Mods\    mod files (.js), same format as the built-in mods - drop one in and restart the game
  Data\    data packs (.txt) that replace the game's own text files (Teams.txt, Names_*.txt, ...)
  README.txt
```

What is different from the web version: the start screen shows **SAVE FILES ON THIS PC** (pick one with LOAD),
the newest save file is restored automatically when the program starts with an empty game storage, after every
game save the save is written to the PC, **LOAD MOD FILE** copies the file into the `Mods` folder, and the mod
menu has a **DESKTOP APP · FILES ON THIS PC** box (open the folders, save a copy, auto-save on/off). The game
itself is the same code — `desktop/` is only the shell around it (Electron).

### Run it from this repository

```
npm install          once: Electron + the builder
npm run setup        once: fetch the game runtime into html5game/ (same as the web version)
npm run desktop      opens RETROBALL in its own window
```

### Build RETROBALL.exe

```
npm run dist:win
```

makes `desktop-dist\RETROBALL-1.0.0-portable.exe` (a single file, no install — put it anywhere, e.g. a USB
stick) and `desktop-dist\RETROBALL-1.0.0-setup.exe` (installer with a desktop shortcut). Or let GitHub do it:
repository → **Actions** → *Desktop app (Windows)* → **Run workflow** → download the `RETROBALL-windows`
artifact. A different folder than Documents\RETROBALL: set the `RETROBALL_HOME` environment variable.

Like the web version, the built program contains New Star Games' game files: keep it for yourself, do not
publish the .exe.

## Adding your own mod

**Easiest: a file in `mods/`.** Any `mods/*.js` is loaded after the menu and can call `Jax.register({ id, name, version, init(api) })`.
The API (patch game functions by GML script name, add a menu box, settings, events) is documented in [`mods/README.md`](mods/README.md);
`mods/ai-keeps-up.js` is a complete, commented example. The menu's CUSTOM CODE box runs the same kind of code without a file.

**Built into the menu (toggles that live in the profiles):**

1. **Register it** — add `{ id: "myMod", label: "MY MOD" }` to a category in `MOD_CATEGORIES` (top of `mod-menu.js`).
2. **Implement it** — either wrap a game function in `installGameplayHooks()`
   (`if (gameplayMods.myMod) return;` before delegating to the original), or mutate live state in
   `applyMatchControls()` (runs every 33 ms; `eachFieldPlayer`, `activeMatch()`, `getBallHolder()` are your friends).
3. That's it — the toggle, persistence and profiles pick it up automatically.

The game's compiled functions are obfuscated and **the names change with every build**. Mapped for the
current (Plus) build: `_KA1` tackle · `_2w1` drop ball · `_iI1` injury check · `_tv1` catch/intercept ·
`_Mt1` kick · `_rs1` throw aim · `_pG1/_nE1/_xG1` clock · `_Qm(id)` instance list (99 = match, 98 =
controller) · `_ya6` per-frame step · `global._Rw` ball · player fields `_V1` speed, `_Fx1` stamina,
`_K71` team, `_Oo` down, `_rV` quarter. Finding more: the bundle has readable lookup tables at the
top (`stamina: "_Fx1"` …) and script debug strings (`'s_drop_ball: …'`) — grep those. If you swap in a
different build, every name here must be re-mapped (the panel shows `HOOKS: ACTIVE` only when the
instance-list function exists).

## Project layout

```
index.html            game shell + mod panel markup/CSS
mod-menu.js           mod registry, game hooks, profiles, snapshots, save editors, window.Jax mod API
mods/                 open mod platform: every *.js here is loaded with the game (README.md = API docs, _template.js = skeleton)
data/                 data packs: a *.txt here replaces the game's own file of that name (README.md lists them)
saves/starter.json    optional starter save (from the original project)
scripts/setup-game.js  downloads the game runtime into html5game/ (git-ignored) — npm run setup
scripts/setup-game.sh  same, POSIX sh + curl + tar
scripts/serve.js      zero-dependency static server with gzip (npm start)
desktop/              the Windows desktop shell (Electron): main.js, preload.js (file bridge window.RBDesktop), paths.js / files.js / server.js (plain Node, tested)
.github/workflows/desktop.yml   builds RETROBALL.exe on GitHub (Windows runner)
standalone/           a from-scratch original 8-bit football game (HTML5 canvas) — optional bonus, open standalone/standalone.html
LICENSE               MIT (copyright notice of the original author preserved)
```

## Credits

- Mod menu & game hooks: **Jaxson Bunch** — [retro-bowl-modded](https://github.com/jaxsonbunch/retro-bowl-modded), MIT.
- Runtime repackage used by `npm run setup`: **8bitCAP** — [Retro-Bowl](https://github.com/8bitCAP/Retro-Bowl) ("Retro Bowl Plus").
- Retro Bowl: **New Star Games**.
