# RETROBALL mods (`mods/`)

This folder is the game's **open mod platform**. Every `*.js` file in here is loaded automatically,
in file-name order, right after the mod menu (`mod-menu.js`). Nothing else to install or enable:
drop a file in, reload the page, and it shows up under **MOD MENU › CUSTOM MODS**.

Files whose name starts with `.` or `_` are ignored. Prefix names with `00-`, `10-`, … to control order.

The mod menu also has a **CUSTOM CODE** box: paste a snippet, press RUN. It is saved in the browser and
run again on every load — handy for trying things out before you make a file.

## A mod in 10 lines

```js
Jax.register({
  id: "my-mod",                 // unique, lower-case, used for the settings key
  name: "MY MOD",               // shown in the menu
  version: "1.0.0",
  description: "One line about what it does.",
  init: function (api) {        // runs immediately; the game may not have started yet
    api.on("ready", function () {
      api.patchFunction("s_get_team_offense", function (orig) {
        return function (self, other, team) { return orig.apply(this, arguments) + 1; };
      });
    });
  }
});
```

## In-game buttons and menus (feel built into the game)

`api.button()` puts a game-style button on the canvas; `api.menu()` is a full screen with a title and a
DONE button. Both are glued to the canvas rect, skinned from the game's own art and sized in game pixels
(960 × 540), exactly like the lineup screen, so they follow fit / fullscreen and hide while another menu is open.

```js
var menu = api.menu({
  id: "my-team", title: "MY TEAM", hint: "DONE OR ESC GOES BACK",   // hint sits next to DONE
  render: function (body, a) {                                      // runs on every open / a.rerender()
    var box = a.el("div"); box.className = "jax-box";
    a.game.players().forEach(function (p) {
      var row = a.el("div"); row.className = "jax-row";
      var name = a.el("span", "", a.playerName(p)); name.className = "grow";
      row.appendChild(a.el("span", "width:calc(var(--u) * 40)", a.positionName(a.get(p, "position"))));
      row.appendChild(name);
      row.appendChild(a.el("span", "", "R " + a.get(p, "rating")));
      box.appendChild(row);
    });
    body.appendChild(box);
  },
  onClose: function () { /* optional */ }
});
api.button({ id: "my-team", label: "MY TEAM", onClick: function () { menu.open(); } });
api.button({ id: "heal", label: "HEAL TEAM", pos: { x: 806, y: 292, w: 142, h: 46 },
             show: function (room) { return room === 14; }, onClick: heal });
```

- `pos` is `{ x, y, w, h }` in game pixels; default `{ x: 806, y: 236, w: 142, h: 46 }` (right edge of the hub).
- `show(room)` decides visibility; default: only in the hub (room 14). Buttons also hide while the mod panel,
  the lineup screen or any mod screen is open.
- `menu.open() / close() / isOpen() / hint(text) / rerender()`. Esc and DONE close the top screen.
  `Jax.closeAllMenus()` closes everything. Events: `screenOpen`, `screenClose`.
- CSS classes you can use inside a screen: `.jax-box` (framed panel), `.jax-row` (table row), `.grow`
  (fills the row). Sizes are multiples of `var(--u)`.

## Controls that draw themselves

`api.toggle(key, label, default, onChange)`, `api.number(key, label, options, default, onChange)` and
`api.action(label, onClick)` register controls that are persisted in the mod's settings and rendered in its
menu box — call `api.addSection({ title: "MY MOD" })` with **no** `render` and they appear. Each returns a
getter: `var on = api.toggle("fast", "SPEED THING", true); … if (on()) …`. `api.value(key, default)` reads any.

## Mechanics helpers

| Helper | Use |
| --- | --- |
| `api.get(obj, key)` / `api.set(obj, key, v)` | Read / write a game struct field the safe way (`player.rating`, `condition`, `age`, `position`, …). |
| `api.playerName(p)`, `api.positionName(pos)` | "First Last", "QB" / "RB" / "TE" / "WR" / "OL" / "DL" / "LB" / "CB" / "SF" / "K" / "KP". |
| `api.before(name, fn)` | Run `fn` before a game script; if `fn` returns a value (not `undefined`) that value replaces the call — e.g. block it. `arguments` = the game's arguments. |
| `api.after(name, fn)` | `fn(result, args)` may return a new result. |
| `api.patchFunction(name, wrapper)` | Full control: `wrapper(original)` returns the replacement. |
| `api.every(ms, fn)` | Interval that cannot throw into the game; returns a stop function. |
| `api.match()`, `api.fieldPlayers()`, `api.ballHolder()` | The live match instance, the players on the field, the ball carrier. |
| `api.game.room()` | 14 hub · 25 roster · 17 match · 7 free agents. |

Common mechanics in a few lines:

```js
var neverRetire = api.toggle("neverRetire", "PLAYERS NEVER RETIRE", true);
api.before("s_remove_player", function () {            // (self, other, player, reason, news)
  if (neverRetire() && arguments[3] === "retired") return null;
});
var last = api.game.room();
api.every(1000, function () {                           // leaving the match room = game over
  var room = api.game.room();
  if (last === 17 && room !== 17) api.game.players().forEach(function (p) { api.set(p, "condition", 1); });
  last = room;
});
```

## `Jax` (global)

| Member | What it does |
| --- | --- |
| `Jax.register(mod)` | Register a mod (see above). Returns its `api`. A second mod with the same `id` is ignored. If `init` **returns a function**, that function is called when the game is ready. |
| `Jax.on(event, cb)` | Subscribe: `"ready"`, `"menuOpen"`, `"menuClose"`, `"capChange"` (MAX KEY PLAYERS changed), `"rosterOpen"` (lineup menu opened). If the game is already ready, `"ready"` fires immediately. |
| `Jax.whenReady(cb)` | Run `cb` once the engine has started (object pool + script globals exist). |
| `Jax.patchFunction(name, wrapper)` | Wrap a game function. `name` is the GML script name (`"s_get_team_offense"`) **or** the internal name (`"_L_"`). `wrapper(original)` returns the replacement. Rebinds the global name and the runtime's script registry. Returns the new function or `null` if the function does not exist. |
| `Jax.scriptSource(name)` | The game function's source text (for source-patching mods: change it, `Jax` has `api.evalFunction` to compile it). |
| `Jax.game` | `ready()`, `team()` (your obj_team instance), `roster()` (its player list), `rosterSize()`, `players()`, `room()`, `isMyTeam(teamMap)`, `cap()` |
| `Jax.settings(id)` | `{ get(key, default), set(key, value), all() }` persisted in localStorage under `jax_mod_<id>`. |
| `Jax.runCode(src)` | Run a snippet with `Jax` and `api` in scope (what the CUSTOM CODE box uses). |
| `Jax.menus`, `Jax.buttons`, `Jax.closeAllMenus()`, `Jax.syncLayer()` | The registered in-game screens / buttons; force a layout pass after moving things. |
| `Jax.mods`, `Jax.logs`, `Jax.log(id, msg)` | Registered mods / the last 40 log lines / log a line. |
| `Jax.el(tag, cssText, text)` | Small DOM helper. |

## `api` (the object your `init` receives)

Same as `Jax` but scoped to your mod: `api.id`, `api.on`, `api.whenReady`, `api.patchFunction`,
`api.scriptSource`, `api.evalFunction(src)`, `api.bindGlobal(name, fn)`, `api.settings`, `api.game`,
`api.el`, `api.log`, `api.rerenderMenu()`, plus the in-game UI (`api.menu`, `api.button`, `api.openMenu`,
`api.closeMenu`), the self-drawing controls (`api.toggle`, `api.number`, `api.action`, `api.value`) and the
mechanics helpers (`api.get/set`, `api.playerName`, `api.positionName`, `api.before`, `api.after`, `api.every`,
`api.match`, `api.fieldPlayers`, `api.ballHolder`) described above, and

```js
api.addSection({ title: "MY MOD", render: function (box, api) { /* append controls to box */ } });
api.addSection({ title: "MY MOD" });   // no render: the mod's toggles / numbers / actions draw themselves
```

The section appears as its own box in the mod menu. `render` runs again every time the menu
re-renders (every toggle), so read live state inside it and do not keep element references.

## Finding game functions

The game bundle is `html5game/RetroBowl.js` (GameMaker export, minified names). Two tables map the
original GML script names to the minified functions: `_W._qx2[i]` (name, e.g.
`"gml_Script_s_get_team_offense"`) and `_W._rx2[i]` (function). In the browser console:

```js
_W._qx2.filter(n => /roster|team|season/i.test(n))          // search by name
_W._rx2[_W._qx2.indexOf("gml_Script_s_get_team_offense")]   // the function object
```

Useful facts (verified against this build):

- Only **your** team has players. Computer teams are records with `offense`/`defense` (1-10) in
  `Jax.game.team()._CC` (a list of team maps with `uid`, `name`, `tla`, `conference`, …). The league
  itself is plain text: `html5game/Teams.txt`, `uniforms_custom_1.txt`, `Schedule17.txt`,
  `Names_*.txt`, `Colleges.txt`.
- Player objects: `player.rating`, `position`, `age`, `condition`, `backup`, `fname`, `lname` —
  read with the game's map accessor `_5n(player, "rating")`, write with `_yn(player, "rating", v)`.
- Your roster list: `Jax.game.roster()` — size `_1n(list)`, entry `_4n(list, i)`, append `_Or(list, p)`.
- Room ids: hub 14, roster 25, match 17. `Jax.game.room()` tells where you are.
- Functions rebuilt by the MAX KEY PLAYERS mod (`_7R`, `_FL1`, `_4b`, `_n41`, `_N4`) are re-created
  whenever that cap changes — wrap them again inside `api.on("capChange", …)` if you need them.

## Included mods

- **`ai-keeps-up.js`** — computer teams get `+1` offense and defense for every N players you carry
  above 10 (N and the maximum are set in its menu box). Demonstrates `patchFunction` by GML name,
  `addSection`, `settings` and `game.rosterSize()`.
- **`example-menu.js`** (~30 lines) — a **MY TEAM** button in the hub that opens a full-screen roster list.
  Demonstrates `api.menu` and `api.button`.
- **`example-mechanics.js`** — players never retire, full recovery after every game, a **HEAL TEAM** hub
  button and a menu action. Demonstrates `api.toggle`, `api.action`, `api.before`, `api.every`.

Delete or rename an example (`_example-menu.js` is ignored) if you do not want it.

## Running the game with mods

Mods are listed into `index.html` by the game's own server: start it with `npm start` (or
`node scripts/serve.js`) and open http://localhost:8000. Opening `index.html` directly from disk
(`file://`) loads no mods.
