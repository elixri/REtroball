# Data packs (`data/`)

Any `*.txt` you put here **replaces the game's own file of the same name** — for the whole game, with no
code. Copy the original out of `html5game/`, change it, drop it back in here, reload the page.

| File | What it holds |
| --- | --- |
| `Teams.txt` | the 32 teams: uid, name, conference, division, helmet/shirt/pants/tertiary colours, abbreviation (tla), **defense, offense**, roof, rainfall, snowfall, helmet style |
| `uniforms_custom_1.txt` / `uniforms_custom_2.txt` | full home / away / alt kits per team (the colours the players actually wear) |
| `Schedule17.txt` | the 17-week season: year, week, away_team, home_team (team = uid) |
| `Names_F0.txt`, `Names_F1.txt`, `Names_L.txt` | first-name and last-name pools for generated players |
| `Colleges.txt` | college names (college mode) |
| `LanguageUS.txt` | every piece of text in the game's UI |
| `ProTeams_CO.txt`, `Teams_CO.txt`, `Charities.txt`, `Shopping.txt`, `RetroBowlHOF.txt`, `PlayerRecords.txt` | the rest of the game's data |

Rules of thumb:
- Keep the first line (tab-separated header) and the tab layout exactly; one record per line.
- `Teams.txt` needs a row for every uid the schedule refers to (0–31 for the pro league).
- Colours are `$rrggbb`. Team uids must stay stable — saves and the schedule refer to them.
- Your own edited uniforms (made in the game's team editor) are stored by the game in the browser and
  still win over a pack for `uniforms_custom_*` files.
- Files starting with `.` or `_` are ignored. The game must be served by `scripts/serve.js` (`npm start`)
  for packs to load; opening `index.html` from disk loads none.

Mods can do the same from code: `api.data.set("Teams.txt", text)` in a mod's `init` (before the game
starts), or `api.data.get(name)` to read the original (after the game started: `api.scriptSource`-style
access is not needed — the original file is still served from `html5game/`).
