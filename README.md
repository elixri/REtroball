# RETROBALL

**Your own modded, retro 8-bit American football game — pure HTML5 + Canvas, no build step, no dependencies.**

Retro Bowl–style arcade football: call run/pass plays, throw to receivers with a
target reticle, scramble, play defense, kick with a timing meter, and take your
renamed/recolorored team through a quick game or a full 7-week season.
Everything is tunable from the in-game **MODS** panel and saved in your browser.

> Original code and art. Not affiliated with or derived from any other game.

## Run it

Any static file server works — or just open `index.html` directly.

```bash
# from the repo root
python3 -m http.server 8000      # then open http://localhost:8000
# or
npx serve .
```

## Features

- **11-on-11 arcade football**: offensive line pass protection, man/zone coverage,
  pass rush, blocks that can be shed, broken tackles, sacks, interceptions with returns,
  safeties, punts, field goals, extra points / two-point tries, overtime.
- **Full game clock**: 4 quarters, play-clock runoff, hurry-up inside the final 2 minutes,
  halftime possession change, sudden-death overtime.
- **Play on both sides of the ball**: QB + ball carrier on offense, switchable defender on defense.
- **Kicking mini-game**: stop the marker in the green zone; the zone shrinks with distance.
- **Season mode**: 8-team round robin, standings, simulated games, champion.
- **Mods panel**: rename & recolor both teams, difficulty, quarter length, game speed,
  stadium theme (day / night / snow), CRT scanlines, sound, control hints, auto-kicks, and
  gameplay mods: *Rocket Arm, Steamroll, Magnet Hands, Slow-Mo, Big Hits*.
- **Three control schemes**: keyboard, mouse (click a receiver to throw, drag to run), touch.
- **Chiptune SFX** synthesized with WebAudio — no audio files.

## Controls

| Action | Keyboard | Mouse / touch |
| --- | --- | --- |
| Choose play | `1`–`8` runs/passes, `9` punt, `0` field goal | click the play buttons |
| Snap | `Space` | tap the field / **SNAP!** |
| Move player | `WASD` / arrows | drag anywhere on the field |
| Change pass target | `Q` / `E` (or `Tab`) | ◀ / ▶ buttons |
| Throw | `Space` | click a receiver / **THROW** |
| Switch defender | `Tab` / `Space` | tap near a defender / **SWITCH PLAYER** |
| Kick (stop meter) | `Space` | tap |
| Skip result banner | `Space` | tap |
| Pause / mute | `P` or `Esc` / `M` | — |

Pass routes are drawn as dotted lines before the snap; the selected target has a pulsing
blue ring, the first-down marker is yellow and the line of scrimmage is blue.

## Project layout

```
index.html          page shell, HUD, menu/mods/season panels
css/style.css       retro theme (pixel font, chunky buttons, CRT overlay)
js/util.js          math, seeded RNG, field constants
js/config.js        default settings, mods, difficulty, themes, league teams
js/plays.js         formations, routes, run paths, play book
js/engine.js        the whole simulation (DOM-free; runs in Node too)
js/season.js        round-robin season + simulated games
js/render.js        canvas renderer (cached field layer, sprites, effects)
js/audio.js         WebAudio chiptune SFX
js/ui.js            scoreboard, play-call dock, banners, kick meter, panels
js/main.js          game loop, input, wiring
test/sim.js         headless engine test (Node)
```

## Tests

```bash
node test/sim.js 4     # simulates full AI-vs-AI games and "bot user" games through the public API
```

Prints scores, completion/INT/sack rates and fails on NaN positions, stuck plays or
games that never finish.

## Tuning

Most gameplay numbers live at the top of `js/engine.js` (`RB.ROLES`: speed, break-tackle
chance, reaction time per position) and in `RB.DIFFICULTY` / `RB.MODS` in `js/config.js`.
Add a play by appending to `RB.PLAYS` and a route set in `js/plays.js`.
