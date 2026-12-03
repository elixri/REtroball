/* AI KEEPS UP - a first-party mod for the RETROBALL open mod platform (docs: mods/README.md).
 *
 * Computer teams in Retro Bowl have no rosters - each one is just an offense and a defense rating
 * (1-10), read through the game's s_get_team_offense / s_get_team_defense scripts. This mod wraps
 * those two scripts and adds a bonus to both for every computer team, and the bonus grows with the
 * size of YOUR roster, so a 20-man squad still meets strong opponents. Your own team is untouched.
 *
 * Settings (persisted in localStorage under jax_mod_ai-keeps-up):
 *   on   - true/false (default true)
 *   per  - one bonus point per N players above the base 10 (default 3)
 *   max  - the most the bonus can reach (default 4)
 */
Jax.register({
  id: "ai-keeps-up",
  name: "AI KEEPS UP",
  version: "1.0.0",
  description: "Computer teams get +1 offense & defense for every few players you carry above 10.",
  init: function (api) {
    var BASE = 10, RATING_MAX = 10;
    function cfg() {
      return { on: api.settings.get("on", true) !== false, per: Number(api.settings.get("per", 3)) || 3, max: Number(api.settings.get("max", 4)) };
    }
    function bonus() {
      var c = cfg(), n = api.game.rosterSize();
      if (!c.on || n <= BASE) return 0;
      return Math.max(0, Math.min(c.max, Math.floor((n - BASE) / c.per)));
    }
    /* (self, other, teamMap) -> rating. Only the stored value of computer teams is boosted. */
    function wrap(orig) {
      return function () {
        var v = orig.apply(this, arguments);
        var teamMap = arguments[2];
        if (api.game.isMyTeam(teamMap) || typeof v !== "number" || isNaN(v)) return v;
        return Math.min(RATING_MAX, v + bonus());
      };
    }
    function install() {
      var a = api.patchFunction("s_get_team_offense", wrap);
      var b = api.patchFunction("s_get_team_defense", wrap);
      api.log(a && b ? "AI rating bonus active" : "game scripts not found in this build");
      return !!(a && b);
    }
    install();
    /* These two scripts are not rebuilt by the roster-cap mod, but a second install is harmless
       (the wrapper chain just grows by one no-op layer if the functions were replaced). */
    api.addSection({
      title: "AI KEEPS UP",
      render: function (box, a) {
        var c = cfg(), size = a.game.rosterSize(), b = bonus();
        var lab = a.el("label", "display:flex;align-items:center;gap:9px;margin:0 0 10px;font-size:9px;line-height:1.45;cursor:pointer");
        var chk = a.el("input"); chk.type = "checkbox"; chk.tabIndex = -1; chk.checked = c.on;
        chk.onchange = function () { a.settings.set("on", chk.checked); a.rerenderMenu(); };
        lab.appendChild(chk); lab.appendChild(document.createTextNode("COMPUTER TEAMS GET STRONGER AS MY ROSTER GROWS"));
        box.appendChild(lab);
        function row(text, options, value, key) {
          var r = a.el("div", "display:flex;align-items:center;gap:8px;margin:0 0 8px;font-size:8px;color:#cfe0ff");
          var sel = a.el("select"); sel.tabIndex = -1; sel.style.cssText = "font-size:9px;background:#0b1a4a;color:#fff;border:2px solid #fff;border-radius:4px;padding:2px";
          options.forEach(function (o) { var op = a.el("option", "", String(o)); op.value = String(o); sel.appendChild(op); });
          sel.value = String(value);
          sel.onchange = function () { a.settings.set(key, Number(sel.value)); a.rerenderMenu(); };
          r.appendChild(sel); r.appendChild(document.createTextNode(text));
          box.appendChild(r);
        }
        row("PLAYERS ABOVE 10 = +1 OFFENSE & +1 DEFENSE", [2, 3, 4, 5], c.per, "per");
        row("MAXIMUM BONUS  +", [1, 2, 3, 4, 5, 6], c.max, "max");
        var info = a.game.team()
          ? ("YOUR ROSTER: " + size + "  ->  EVERY COMPUTER TEAM +" + b + " OFF / +" + b + " DEF")
          : "START OR LOAD A GAME FIRST";
        box.appendChild(a.el("div", "font-size:8px;line-height:1.6;color:#9fe3ff", info));
      }
    });
  }
});
