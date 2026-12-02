# RETROBALL · Modded

**My own mod menu for Retro Bowl** — a fan-made web build with an in-game mod panel.
Based on [jaxsonbunch/retro-bowl-modded](https://github.com/jaxsonbunch/retro-bowl-modded) (MIT).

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

The game must be served over HTTP (GameMaker HTML5 builds don't run from `file://`). The bundled
server gzips the 4 MB runtime (~0.7 MB over the wire) and disables caching, which also matters in
hosted previews: if the page shows **GAME RUNTIME DID NOT LOAD**, the big script was blocked by the
hosting/proxy — run it locally. **WEBGL IS REQUIRED** means the browser has no WebGL (enable
hardware acceleration). The panel footer shows the hook status (`HOOKS: ACTIVE` = good).

Note: upstream's game bundle ends with a stray `cpd;` statement that throws and silently kills
their player-speed patch. `setup-game.sh` strips that line and the speed patch lives in
`mod-menu.js` (`installSpeedPatch`) where it actually runs.

## Using the mod menu

- **⛶ FULLSCREEN** button (bottom-left) or **F** renders the game at full window size — the way it's meant to be seen.
- **MOD MENU** button (top-right) opens the panel, **X** closes it, **/** hides/shows everything.
- Toggles take effect immediately. Save edits (credits, salary cap, fans, roster, draft picks,
  facilities) are written to the save and show after **RELOAD GAME**.
- First launch asks whether to load `saves/starter.json` (max credits / facilities / full roster).

### Features

| From the original project | Added here |
| --- | --- |
| Gameplay cheats: FG aimbot, no tackles, no interceptions | **Mod registry** — add a mod in one place (`MOD_CATEGORIES` in `mod-menu.js`) |
| Player cheats: no fumbles / injuries, infinite throw range & stamina, auto stiff-arm, speed ×1–3 | **Mod profiles** — save / load / delete named sets of toggles |
| Utilities: freeze clock, unlimited downs, give TD, win game | **Save snapshots** — up to 6 named backups of the save, one-click restore |
| Credits, salary cap, fans, morale, roster limit, draft picks, facilities editors | **Hook status line** — shows whether the game hooks attached |
| Export / import all data as JSON, starter save | Rebranded panel, removed custom ticker text |

## Adding your own mod

1. **Register it** — add `{ id: "myMod", label: "MY MOD" }` to a category in `MOD_CATEGORIES` (top of `mod-menu.js`).
2. **Implement it** — either wrap a game function in `installGameplayHooks()`
   (`if (gameplayMods.myMod) return;` before delegating to the original), or mutate live state in
   `applyMatchControls()` (runs every 33 ms; `eachFieldPlayer`, `activeMatch()`, `getBallHolder()` are your friends).
3. That's it — the toggle, persistence and profiles pick it up automatically.

The game's compiled functions are obfuscated (`_f81`, `_W31`, …). The ones already mapped:
`_f81` tackle · `_W31` drop ball · `_mf1` injury check · `_j31` catch/intercept · `_y11` kick ·
`_k01` throw aim · `_Ad1/_0c1/_Id1` clock · `_si(id)` instance list (71 = match, 64 = controller/team) ·
`_cg4` pause flag. Finding more means reading `html5game/RetroBowl.js` (search for the script names in the GameMaker runtime).

## Project layout

```
index.html            game shell + mod panel markup/CSS
mod-menu.js           mod registry, game hooks, profiles, snapshots, save editors
saves/starter.json    optional starter save (from the original project)
scripts/setup-game.js  downloads the game runtime into html5game/ (git-ignored) — npm run setup
scripts/setup-game.sh  same, POSIX sh + curl + tar
scripts/serve.js      zero-dependency static server with gzip (npm start)
standalone/           a from-scratch original 8-bit football game (HTML5 canvas) — optional bonus, open standalone/standalone.html
LICENSE               MIT (copyright notice of the original author preserved)
```

## Credits

- Mod menu & game hooks: **Jaxson Bunch** — [retro-bowl-modded](https://github.com/jaxsonbunch/retro-bowl-modded), MIT.
- Retro Bowl: **New Star Games**.
