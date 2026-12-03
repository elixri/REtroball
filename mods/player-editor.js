/* PLAYER EDITOR - a first-party RETROBALL mod (docs: mods/README.md).
 *
 * Edit any player on your roster (names, age, position, the four attributes the game stores - skill,
 * strength, speed, stamina - and condition), add new players with the game's own player generator
 * (s_create_player, the same call the game makes for a brand-new team), or fill the roster to the cap.
 * Everything is written straight into the live roster, so it is saved with the game like any player. */
Jax.register({
  id: "player-editor",
  name: "PLAYER EDITOR",
  version: "1.0.0",
  author: "RETROBALL",
  description: "Edit your players (name, age, position, attributes, condition) and add new players to the roster.",
  init: function (api) {
    var POS = ["", "QB", "RB", "TE", "WR", "OL", "DL", "LB", "CB", "SF", "K", "KP"];
    var ATTRS = ["skill", "strength", "speed", "stamina"];
    var lastMsg = ""; /* survives the re-render that follows every action */
    function posName(p) { var n = Number(api.get(p, "position")); return POS[n] || "?"; }
    function rating(p) { var r = api.get(p, "rating"); return typeof r === "number" ? r : "-"; }
    function conditionText(p) { var c = api.get(p, "condition"); if (typeof c !== "number") return "-"; return c < 0 ? "OUT" : Math.round(c * 100) + "%"; }
    function addPlayer(pos, level) {
      var team = api.game.team(); if (!team) return "START OR LOAD A GAME FIRST";
      var cap = api.game.cap(); if (api.game.rosterSize() >= cap) return "ROSTER IS FULL (" + api.game.rosterSize() + " / " + cap + ")";
      var create = api.fn("s_create_player"); if (!create) return "NOT IN THIS BUILD";
      try {
        var p = create(team, null, Number(pos), 0, Number(level), Number(level));
        if (p === undefined || p === null) return "THE GAME DID NOT CREATE A PLAYER";
        api.set(p, "teamid", team._Er); api.set(p, "signed_year", -1);
        if (!api.game.addToRoster(p)) return "COULD NOT ADD TO ROSTER";
        return p;
      } catch (e) { return "ERROR: " + (e && e.message); }
    }
    function fillToCap(log) {
      var team = api.game.team(), cap = api.game.cap(), added = 0;
      if (!team) return "START OR LOAD A GAME FIRST";
      var pool = [1, 2, 2, 3, 3, 4, 4, 4, 5, 5, 5, 6, 6, 7, 7, 8, 8, 9, 10];
      while (api.game.rosterSize() < cap && added < 40) {
        var r = addPlayer(pool[Math.floor(Math.random() * pool.length)], 3 + Math.floor(Math.random() * 3));
        if (typeof r === "string") { log(r); break; }
        added++;
      }
      return added + " PLAYER" + (added === 1 ? "" : "S") + " ADDED";
    }
    api.addSection({
      title: "PLAYER EDITOR",
      render: function (box, a) {
        var players = a.game.players();
        if (!players.length) { box.appendChild(a.el("div", "font-size:8px;color:#cfe0ff", "START OR LOAD A GAME FIRST")); return; }
        var sel = a.el("select"); sel.tabIndex = -1;
        sel.style.cssText = "width:100%;font-size:9px;background:#0b1a4a;color:#fff;border:2px solid #fff;border-radius:4px;padding:3px;margin-bottom:6px";
        players.forEach(function (p, i) {
          var o = a.el("option", "", i + "  " + a.playerName(p) + "  " + posName(p) + "  R " + rating(p) + "  " + conditionText(p));
          o.value = String(i); sel.appendChild(o);
        });
        var cur = Number(a.settings.get("sel", 0)); if (!(cur >= 0 && cur < players.length)) cur = 0;
        sel.value = String(cur);
        sel.onchange = function () { a.settings.set("sel", Number(sel.value)); a.rerenderMenu(); };
        box.appendChild(sel);
        var p = players[cur];
        function textField(label, key, maxLen) {
          var r = a.el("div", "display:flex;align-items:center;gap:8px;margin:6px 0;font-size:8px");
          var inp = a.el("input"); inp.type = "text"; inp.maxLength = maxLen; inp.tabIndex = -1;
          inp.style.cssText = "flex:1;font-size:9px;background:#0b1a4a;color:#fff;border:2px solid #fff;border-radius:4px;padding:3px";
          var v = a.get(p, key); inp.value = v === undefined || v === null ? "" : String(v);
          inp.oninput = function () { draft[key] = inp.value; };
          r.appendChild(document.createTextNode(label)); r.appendChild(inp); box.appendChild(r);
        }
        function stepper(label, key, min, max) {
          var r = a.el("div", "display:flex;align-items:center;gap:6px;margin:0 0 8px;font-size:8px");
          var v0 = Number(a.get(p, key)); var val = a.el("span", "min-width:26px;text-align:center;font-size:9px", String(isNaN(v0) ? min : v0));
          function mk(txt) {
            var b = a.el("button", "width:24px;height:22px;padding:0;line-height:1;font-size:11px", txt); b.type = "button"; b.className = "sq"; b.tabIndex = -1;
            b.onclick = function (ev) { ev.preventDefault(); ev.stopPropagation(); var v = Number(val.textContent) || min; v = Math.max(min, Math.min(max, v + (txt === "+" ? 1 : -1))); val.textContent = String(v); draft[key] = v; };
            return b;
          }
          r.appendChild(mk("-")); r.appendChild(val); r.appendChild(mk("+")); r.appendChild(document.createTextNode(label)); box.appendChild(r);
        }
        function selectField(label, key, options) {
          var r = a.el("div", "display:flex;align-items:center;gap:8px;margin:0 0 8px;font-size:8px");
          var s = a.el("select"); s.tabIndex = -1; s.style.cssText = "font-size:9px;background:#0b1a4a;color:#fff;border:2px solid #fff;border-radius:4px;padding:2px";
          options.forEach(function (o) { var op = a.el("option", "", String(o[1])); op.value = String(o[0]); s.appendChild(op); });
          s.value = String(Number(a.get(p, key)) || 1);
          s.onchange = function () { draft[key] = Number(s.value); };
          r.appendChild(s); r.appendChild(document.createTextNode(label)); box.appendChild(r);
        }
        var draft = {};
        textField("FIRST NAME", "fname", 12);
        textField("LAST NAME", "lname", 14);
        stepper("AGE (18-45)", "age", 18, 45);
        selectField("POSITION", "position", POS.map(function (n, i) { return [i, n || "?"]; }).slice(1));
        ATTRS.forEach(function (k) { stepper(k.toUpperCase() + " (1-10)", k, 1, 10); });
        stepper("CONDITION % (0-100)", "__cond", 0, 100);
        function btn(txt, fn, css) { var b = a.el("button", css || "flex:1", txt); b.type = "button"; b.className = "sq"; b.tabIndex = -1; b.onclick = function (ev) { ev.preventDefault(); ev.stopPropagation(); fn(); }; return b; }
        var msg = a.el("div", "font-size:8px;line-height:1.6;color:#ffe14d;min-height:12px", lastMsg); msg.className = "jax-msg";
        var row = a.el("div", "display:flex;gap:6px;margin:6px 0");
        row.appendChild(btn("APPLY TO PLAYER", function () {
          ATTRS.forEach(function (k) { if (draft[k] !== undefined) a.set(p, k, draft[k]); });
          ["fname", "lname", "age", "position"].forEach(function (k) {
            if (draft[k] === undefined || draft[k] === "") return;
            a.set(p, k, (k === "fname" || k === "lname") ? String(draft[k]) : Number(draft[k]));
          });
          if (draft.__cond !== undefined) a.set(p, "condition", Number(draft.__cond) / 100);
          lastMsg = "SAVED: " + a.playerName(p) + " " + posName(p) + (draft.__cond !== undefined ? "  C " + draft.__cond + "%" : "");
          a.rerenderMenu();
        }));
        row.appendChild(btn("REMOVE FROM ROSTER", function () {
          if (!a.game.removeFromRoster(p)) { lastMsg = "COULD NOT REMOVE"; a.rerenderMenu(); return; }
          a.settings.set("sel", 0); lastMsg = "REMOVED"; a.rerenderMenu();
        }));
        box.appendChild(row); box.appendChild(msg);
        box.appendChild(a.el("div", "font-size:8px;color:#9fe3ff;margin:8px 0 4px", "ADD A NEW PLAYER  (" + players.length + " / " + a.game.cap() + ")"));
        var addRow = a.el("div", "display:flex;gap:6px;align-items:center;margin:0 0 6px");
        var posSel = a.el("select"); posSel.tabIndex = -1; posSel.style.cssText = "flex:1;font-size:9px;background:#0b1a4a;color:#fff;border:2px solid #fff;border-radius:4px;padding:2px";
        POS.forEach(function (n, i) { if (!i) return; var op = a.el("option", "", n); op.value = String(i); posSel.appendChild(op); });
        var lvlSel = a.el("select"); lvlSel.tabIndex = -1; lvlSel.style.cssText = posSel.style.cssText;
        [1, 2, 3, 4, 5].forEach(function (l) { var op = a.el("option", "", "LEVEL " + l); op.value = String(l); lvlSel.appendChild(op); });
        lvlSel.value = "3";
        addRow.appendChild(posSel); addRow.appendChild(lvlSel);
        addRow.appendChild(btn("ADD", function () {
          var r = addPlayer(posSel.value, lvlSel.value);
          lastMsg = typeof r === "string" ? r : "ADDED " + a.playerName(r) + " (" + posName(r) + ")";
          a.rerenderMenu();
        }, "flex:0 0 auto;width:64px"));
        box.appendChild(addRow);
        box.appendChild(btn("FILL ROSTER TO CAP", function () { lastMsg = fillToCap(function (m) { lastMsg = m; }); a.rerenderMenu(); }, "width:100%"));
      }
    });
  }
});
