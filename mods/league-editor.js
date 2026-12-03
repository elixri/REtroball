/* LEAGUE EDITOR - a first-party RETROBALL mod (docs: mods/README.md).
 *
 * Computer teams in Retro Bowl are records with a name, an abbreviation (tla) and two ratings:
 * offense and defense (1-10). This mod lets you edit all of that from the mod menu, keeps the game from
 * re-balancing your numbers every off-season ("KEEP MY RATINGS"), offers presets, and exports/imports the
 * whole league as JSON. Colours and kits are not ratings but art: use a data pack for those
 * (data/Teams.txt, data/uniforms_custom_1.txt - see data/README.md).
 *
 * Settings (jax_mod_league-editor): keepRatings (bool), teams ({ uid: { name, tla, offense, defense } }),
 * orig ({ uid: {...} } the values before your edits, used by RESET). */
Jax.register({
  id: "league-editor",
  name: "LEAGUE EDITOR",
  version: "1.0.0",
  author: "RETROBALL",
  description: "Edit every computer team's name, abbreviation and offense/defense; presets; keep the game from re-balancing.",
  init: function (api) {
    var keep = api.toggle("keepRatings", "KEEP MY RATINGS (THE GAME NEVER RE-BALANCES THEM)", false);
    var edits = api.settings.get("teams", {}) || {}, origs = api.settings.get("orig", {}) || {};
    function save() { api.settings.set("teams", edits); api.settings.set("orig", origs); }
    function teamOf(uid) {
      var list = api.game.league();
      for (var i = 0; i < list.length; i++) if (String(api.get(list[i], "uid")) === String(uid)) return list[i];
      return null;
    }
    function remember(t) { /* the game's own values, once, so RESET can put them back */
      var uid = String(api.get(t, "uid"));
      if (!origs[uid]) origs[uid] = { name: api.get(t, "name"), tla: api.get(t, "tla"), offense: api.get(t, "offense"), defense: api.get(t, "defense") };
    }
    function put(t, key, value) { api.set(t, key, value); }
    function applyEdits() {
      var n = 0;
      Object.keys(edits).forEach(function (uid) {
        var t = teamOf(uid), e = edits[uid]; if (!t || !e) return;
        Object.keys(e).forEach(function (k) { if (e[k] !== undefined && e[k] !== null && e[k] !== "") put(t, k, e[k]); });
        n++;
      });
      return n;
    }
    function installKeep() {
      api.patchFunction("s_refactor_team_strengths", function (original) {
        return function () { if (keep()) { api.log("season re-balance skipped (KEEP MY RATINGS)"); return null; } return original.apply(this, arguments); };
      });
    }
    api.on("ready", function () { installKeep(); applyEdits(); });
    api.on("gameLoaded", applyEdits);
    api.on("seasonStart", applyEdits);

    function preset(fn) { /* fn(team, uid) -> edit object */
      api.game.league().forEach(function (t) { remember(t); var uid = String(api.get(t, "uid")); edits[uid] = fn(t, uid); });
      save(); applyEdits(); api.rerenderMenu();
    }
    api.addSection({
      title: "LEAGUE EDITOR",
      render: function (box, a) {
        var teams = a.game.league();
        if (!teams.length) { box.appendChild(a.el("div", "font-size:8px;color:#cfe0ff", "START OR LOAD A GAME FIRST")); return; }
        var sel = a.el("select"); sel.tabIndex = -1;
        sel.style.cssText = "width:100%;font-size:9px;background:#0b1a4a;color:#fff;border:2px solid #fff;border-radius:4px;padding:3px;margin-bottom:6px";
        teams.forEach(function (t) {
          var uid = String(a.get(t, "uid")), e = edits[uid] || {};
          var o = a.el("option", "", uid + "  " + (e.name || a.get(t, "name")) + " (" + (e.tla || a.get(t, "tla")) + ")  " + a.get(t, "offense") + "/" + a.get(t, "defense"));
          o.value = uid; sel.appendChild(o);
        });
        var cur = String(a.settings.get("sel", teams[0] && a.get(teams[0], "uid")));
        sel.value = cur; if (sel.selectedIndex < 0) sel.value = String(a.get(teams[0], "uid"));
        sel.onchange = function () { a.settings.set("sel", sel.value); a.rerenderMenu(); };
        box.appendChild(sel);
        var uid = sel.value, t = teamOf(uid), e = edits[uid] || (edits[uid] = {});
        function textField(label, key, maxLen) {
          var r = a.el("div", "display:flex;align-items:center;gap:8px;margin:6px 0;font-size:8px");
          var inp = a.el("input"); inp.type = "text"; inp.maxLength = maxLen; inp.tabIndex = -1;
          inp.style.cssText = "flex:1;font-size:9px;background:#0b1a4a;color:#fff;border:2px solid #fff;border-radius:4px;padding:3px";
          inp.value = String(e[key] !== undefined && e[key] !== "" ? e[key] : (t ? a.get(t, key) : ""));
          inp.oninput = function () { e[key] = inp.value; };
          r.appendChild(document.createTextNode(label)); r.appendChild(inp); box.appendChild(r);
        }
        function stepper(label, key) {
          var r = a.el("div", "display:flex;align-items:center;gap:6px;margin:0 0 8px;font-size:8px");
          var val = a.el("span", "min-width:26px;text-align:center;font-size:9px", String(e[key] !== undefined ? e[key] : (t ? a.get(t, key) : "-")));
          function mk(txt) {
            var b = a.el("button", "width:24px;height:22px;padding:0;line-height:1;font-size:11px", txt); b.type = "button"; b.className = "sq"; b.tabIndex = -1;
            b.onclick = function (ev) { ev.preventDefault(); ev.stopPropagation(); var v = Number(val.textContent) || 1; v = Math.max(1, Math.min(10, v + (txt === "+" ? 1 : -1))); val.textContent = String(v); e[key] = v; };
            return b;
          }
          r.appendChild(mk("-")); r.appendChild(val); r.appendChild(mk("+")); r.appendChild(document.createTextNode(label)); box.appendChild(r);
        }
        textField("NAME", "name", 16);
        textField("ABBR", "tla", 4);
        stepper("OFFENSE (1-10)", "offense");
        stepper("DEFENSE (1-10)", "defense");
        var row = a.el("div", "display:flex;gap:6px;margin:6px 0");
        function btn(txt, fn, css) { var b = a.el("button", css || "flex:1", txt); b.type = "button"; b.className = "sq"; b.tabIndex = -1; b.onclick = function (ev) { ev.preventDefault(); ev.stopPropagation(); fn(); }; return b; }
        row.appendChild(btn("APPLY", function () {
          if (!t) return;
          remember(t);
          ["name", "tla"].forEach(function (k) { if (!e[k]) { e[k] = origs[uid][k]; } }); /* empty = back to the original */
          applyEdits(); save(); a.rerenderMenu();
        }));
        row.appendChild(btn("RESET TEAM", function () {
          if (!t || !origs[uid]) { delete edits[uid]; save(); a.rerenderMenu(); return; }
          Object.keys(origs[uid]).forEach(function (k) { put(t, k, origs[uid][k]); });
          delete edits[uid]; save(); a.rerenderMenu();
        }));
        box.appendChild(row);
        var pre = a.el("div", "display:flex;gap:6px;margin:0 0 6px");
        pre.appendChild(btn("ALL 7/7", function () { preset(function () { return { offense: 7, defense: 7 }; }); }));
        pre.appendChild(btn("RANDOM", function () { preset(function () { return { offense: 3 + Math.floor(Math.random() * 7), defense: 3 + Math.floor(Math.random() * 7) }; }); }));
        pre.appendChild(btn("ALL 10", function () { preset(function () { return { offense: 10, defense: 10 }; }); }));
        box.appendChild(pre);
        var io = a.el("div", "display:flex;gap:6px");
        io.appendChild(btn("RESET ALL", function () {
          a.game.league().forEach(function (t) { var id = String(a.get(t, "uid")); if (origs[id]) Object.keys(origs[id]).forEach(function (k) { put(t, k, origs[id][k]); }); });
          edits = {}; save(); a.rerenderMenu();
        }));
        io.appendChild(btn("EXPORT", function () { window.prompt("Copy the league JSON:", JSON.stringify({ edits: edits, orig: origs })); }));
        io.appendChild(btn("IMPORT", function () {
          var txt = window.prompt("Paste the league JSON:"); if (!txt) return;
          try { var o = JSON.parse(txt); if (o && o.edits) { edits = o.edits; origs = o.orig || origs; save(); applyEdits(); a.rerenderMenu(); } } catch (err) { window.alert("That is not league JSON."); }
        }));
        box.appendChild(io);
        box.appendChild(a.el("div", "font-size:7px;line-height:1.7;color:#cfe0ff;margin-top:6px",
          "Names and ratings apply at once and again after every load. Colours and kits: see data/README.md (data packs)."));
      }
    });
  }
});
