/* MOD TEMPLATE - copy this file, rename it (without the leading underscore: files starting with _ or .
   are not loaded), and fill in the parts you need. Everything below is optional except id + init.
   Full API reference: mods/README.md.  Working examples: ai-keeps-up.js, example-menu.js,
   example-mechanics.js, league-editor.js, player-editor.js. */
Jax.register({
  id: "my-mod",                       // unique, lower-case; also names the settings key jax_mod_my-mod
  name: "MY MOD",                     // shown in the mod menu
  version: "0.1.0",
  author: "you",
  description: "One line about what this mod does.",
  init: function (api) {
    /* 1. settings / controls that draw themselves in the mod's menu box */
    var myToggle = api.toggle("enabled", "ENABLE MY MOD", true);
    var myLevel  = api.number("level", "STRENGTH", [1, 2, 3, 4, 5], 3);
    api.action("DO THE THING NOW", function () { api.log("did the thing at level " + myLevel()); });

    /* 2. change a game script. Find names with _W._qx2 in the browser console (see README). */
    api.on("ready", function () {
      api.patchFunction("s_get_team_defense", function (original) {
        return function (self, other, team) {
          var rating = original.apply(this, arguments);
          if (myToggle() && !api.game.isMyTeam(team)) return Math.min(10, rating + myLevel());
          return rating;
        };
      });
    });

    /* 3. a button in the hub and a full screen of your own */
    var screen = api.menu({
      id: "my-screen", title: "MY SCREEN", hint: "DONE GOES BACK",
      render: function (body, a) {
        var box = a.el("div"); box.className = "jax-box";
        a.game.players().forEach(function (p) {
          var row = a.el("div"); row.className = "jax-row";
          var name = a.el("span", "", a.positionName(a.get(p, "position")) + "  " + a.playerName(p)); name.className = "grow";
          row.appendChild(name); row.appendChild(a.el("span", "", "SKILL " + a.get(p, "skill")));
          box.appendChild(row);
        });
        body.appendChild(box);
      }
    });
    api.button({ id: "my-screen", label: "MY SCREEN", pos: { x: 806, y: 348, w: 142, h: 46 }, onClick: function () { screen.open(); } });

    /* 4. react to the game */
    api.on("matchStart", function () { api.log("kick-off"); });
    api.on("matchEnd", function () { api.log("final whistle"); });
    api.on("seasonStart", function () { api.log("new season"); });
    api.on("gameLoaded", function () { api.log("save loaded"); });
    api.on("roomChange", function (r) { /* r.room, r.prev */ });

    /* 5. override a game text file (Teams.txt, Names_L.txt, LanguageUS.txt, ...) - must happen before the
          game starts, i.e. right here in init(); or drop a file into data/ (see data/README.md) */
    // api.data.set("Names_L.txt", "Abbot\nBaker\nCrowley\n");

    /* 6. the menu box: addSection() with no render shows the toggles / numbers / actions from step 1;
          with a render you draw it yourself (it re-runs on every menu render, so read live state) */
    api.addSection({ title: "MY MOD" });
  }
});
