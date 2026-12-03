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
| `Jax.mods`, `Jax.logs`, `Jax.log(id, msg)` | Registered mods / the last 40 log lines / log a line. |
| `Jax.el(tag, cssText, text)` | Small DOM helper. |

## `api` (the object your `init` receives)

Same as `Jax` but scoped to your mod: `api.id`, `api.on`, `api.whenReady`, `api.patchFunction`,
`api.scriptSource`, `api.evalFunction(src)`, `api.bindGlobal(name, fn)`, `api.settings`, `api.game`,
`api.el`, `api.log`, `api.rerenderMenu()` and

```js
api.addSection({ title: "MY MOD", render: function (box, api) { /* append controls to box */ } });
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

## Included mod

- **`ai-keeps-up.js`** — computer teams get `+1` offense and defense for every N players you carry
  above 10 (N and the maximum are set in its menu box). Demonstrates `patchFunction` by GML name,
  `addSection`, `settings` and `game.rosterSize()`.

## Running the game with mods

Mods are listed into `index.html` by the game's own server: start it with `npm start` (or
`node scripts/serve.js`) and open http://localhost:8000. Opening `index.html` directly from disk
(`file://`) loads no mods.
