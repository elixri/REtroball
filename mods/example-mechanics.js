/* EXAMPLE: changing game mechanics with three tiny hooks (docs: mods/README.md).
 *   1. PLAYERS NEVER RETIRE  - api.before("s_remove_player", ...) answers before the game removes a retiree
 *   2. FULL RECOVERY         - api.every(...) watches the room; leaving the match room restores every player
 *   3. HEAL TEAM             - a hub button + a menu action that heal the whole roster right now          */
Jax.register({
  id: "example-mechanics",
  name: "EXAMPLE: MECHANICS",
  version: "1.0.0",
  description: "Players never retire, full recovery after every game, and a HEAL TEAM button in the hub.",
  init: function (api) {
    var neverRetire = api.toggle("neverRetire", "PLAYERS NEVER RETIRE", true);
    var fullRecovery = api.toggle("fullRecovery", "FULL RECOVERY AFTER EVERY GAME", true);
    /* 1. s_remove_player(self, other, player, reason, news): the game passes "retired" for retirees.
          A before-hook that returns a value replaces the call; returning undefined lets the game continue. */
    api.before("s_remove_player", function () {
      if (neverRetire() && arguments[3] === "retired") return null;
    });
    /* 2. condition is 0..1 (negative = injured). Leaving room 17 (the match) means the game is over. */
    function healAll() { api.game.players().forEach(function (p) { api.set(p, "condition", 1); }); return api.game.players().length; }
    var lastRoom = api.game.room();
    api.every(1000, function () {
      var room = api.game.room();
      if (lastRoom === 17 && room !== 17 && fullRecovery()) healAll();
      lastRoom = room;
    });
    /* 3. a button in the hub (just under the MY TEAM button) and an action in the menu box */
    api.button({ id: "heal", label: "HEAL TEAM", pos: { x: 806, y: 292, w: 142, h: 46 }, onClick: healAll });
    api.action("HEAL THE WHOLE TEAM NOW", function () { var n = healAll(); api.log("healed " + n + " players"); api.rerenderMenu(); });
    api.addSection({ title: "EXAMPLE: MECHANICS" }); /* no render(): the toggles and the action draw themselves */
  }
});
