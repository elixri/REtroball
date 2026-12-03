/*!
 * RETROBALL mod menu
 * Derived from "retro-bowl-modded" by Jaxson Bunch (https://github.com/jaxsonbunch/retro-bowl-modded), MIT License.
 * Game hook logic (the obfuscated GameMaker globals such as _Qm/_KA1/_2w1...) is kept from the original;
 * changes: mod registry (add a mod in one place), mod profiles, save snapshots, hook status line,
 * rebranded UI, removed custom ticker text.
 *
 * Retro Bowl is a trademark of New Star Games. This is an unofficial fan project and is not
 * affiliated with or endorsed by New Star Games. The game runtime itself is NOT part of this
 * repository (see scripts/setup-game.sh).
 */
(function () {
  /* ------------------------------------------------------------------ *
   *  MOD REGISTRY — add a new on/off mod here and in installGameplayHooks() /
   *  applyMatchControls() below. Toggles are rendered from this list.
   * ------------------------------------------------------------------ */
  var MOD_CATEGORIES = [
    { title: "GAMEPLAY CHEATS", mods: [
      { id: "fieldGoalAimbot", label: "FIELD GOAL AIMBOT" },
      { id: "noTackles", label: "NO TACKLES" },
      { id: "noInterceptions", label: "NO INTERCEPTIONS" }
    ] },
    { title: "PLAYER CHEATS", mods: [
      { id: "noFumbles", label: "NO FUMBLES" },
      { id: "noInjuries", label: "NO INJURIES" },
      { id: "infiniteQBThrowRange", label: "INFINITE QB THROW RANGE" },
      { id: "infiniteStamina", label: "INFINITE STAMINA" },
      { id: "autoStiffArm", label: "AUTO STIFF ARM" },
      { id: "playerSpeedMult", label: "PLAYER SPEED", type: "range", min: 1, max: 3, step: 0.1, def: 1 }
    ] },
    { title: "ROSTER", mods: [
      { id: "keyPlayerCap", label: "MAX KEY PLAYERS", type: "range", min: 10, max: 24, step: 2, def: 10,
        fmt: function (v) { return v + " PLAYERS"; },
        hint: "THE GAME'S OWN CAP IS 10, OR 12 WHEN THE SALARY CAP IS OVER $150M; THIS VALUE ALWAYS WINS, UP TO 24. ABOVE 14 THE GAME'S ROSTER PAGE SHRINKS ITS CARDS SO EVERYONE FITS IN 2 ROWS. PER-POSITION LIMITS STILL APPLY.",
        apply: function (v) { applyKeyPlayerCap(v); } }
    ] },
    { title: "GAME UTILITIES", mods: [
      { id: "freezeClock", label: "FREEZE CLOCK" },
      { id: "unlimitedDowns", label: "UNLIMITED DOWNS" }
    ] }
  ];

  var BOOT_TIMEOUT_MS = 20000;
  var bootWarned = false;

  var bootHidden = false;
  function showBootError(title, detail) {
    var el = document.getElementById("jax-boot");
    if (!el) { alert(title + "\n" + detail); return; }
    el.querySelector(".t").textContent = title;
    el.querySelector(".d").textContent = detail;
    el.classList.remove("loading");
    el.classList.add("show");
  }
  /* The "LOADING" box goes away once the runtime has taken its own loading screen down
     (it creates #loading_screen in GameMaker_Init and removes it when the game is ready). */
  function hideBootWhenReady() {
    if (bootHidden) return;
    var ls = document.getElementById("loading_screen");
    if (ls) { bootSeenLoadingScreen = true; return; }
    if (!bootSeenLoadingScreen && Date.now() - bootStartedAt < 1500) return;
    bootHidden = true;
    var el = document.getElementById("jax-boot");
    if (el) el.classList.remove("show", "loading");
  }
  var bootSeenLoadingScreen = false, bootStartedAt = Date.now();

  function hasWebGL() {
    try {
      var c = document.createElement("canvas");
      return !!(c.getContext("webgl") || c.getContext("experimental-webgl"));
    } catch (e) { return false; }
  }

  function boot() {
    if (window.__jaxBooted) return; /* the engine is initialised exactly once, however often boot() is entered */
    if (window.JAX_DATA_LOADED === false) { setTimeout(boot, 40); return; } /* data packs still downloading */
    if (window.JAX_DESKTOP_READY === false) { setTimeout(boot, 40); return; } /* desktop: checking the Saves folder */
    if (RB && !window.__jaxDeskChecked) {
      window.__jaxDeskChecked = true; window.JAX_DESKTOP_READY = false;
      deskRestoreLatest().then(function () { window.JAX_DESKTOP_READY = true; }, function () { window.JAX_DESKTOP_READY = true; });
      setTimeout(boot, 40); return;
    }
    if (typeof GameMaker_Init !== "function") {
      if (!bootWarned) {
        bootWarned = true;
        setTimeout(function () {
          if (typeof GameMaker_Init !== "function") {
            setStatus("HOOKS: RUNTIME NOT LOADED");
            showBootError(
              "GAME RUNTIME DID NOT LOAD",
              "The game runtime did not arrive in 20 s (CDN mirror, then this server). Check your connection and reload, " +
              "or run the game locally with: npm start"
            );
          }
        }, BOOT_TIMEOUT_MS);
      }
      setTimeout(boot, 40);
      return;
    }
    window.__jaxBooted = true;
    bootStartedAt = Date.now();
    /* Point the runtime's asset directory at the CDN mirror (set before init; the runtime reads
       g_GameMakerHTML5Dir during init, and _Q03 is its internal asset-path variable). */
    if (window.JAX_USE_CDN && window.JAX_CDN) {
      try { window.g_GameMakerHTML5Dir = window.JAX_CDN; window._Q03 = window.JAX_CDN; } catch (e) {}
    }
    jaxInstallDataHook(); /* data packs must be in place before the engine reads Teams.txt etc. */
    jaxInstallGameEvents();
    GameMaker_Init();
    installGameplayHooks();
    installSpeedPatch();
    applyKeyPlayerCap(gameplayMods.keyPlayerCap);
    installLineupPatch();
    installRosterButtonHook();
    setStatus();
    setTimeout(hideBootWhenReady, 12000); /* fallback */
  }
  window.addEventListener("load", function () {
    window.PokiSDK = null;
    window.PokiSDK_OK = false;
    var closeBtn = document.getElementById("jax-boot-close");
    if (closeBtn) closeBtn.onclick = function () { document.getElementById("jax-boot").classList.remove("show"); };
    if (!hasWebGL()) {
      setStatus("HOOKS: NO WEBGL");
      showBootError("WEBGL IS REQUIRED", "This browser could not create a WebGL context, which the game needs. Enable hardware acceleration or try another browser / device.");
    }
    boot();
  });

  /* ------------------------------------------------------------------ *
   *  Max key players ("star" players). The game works the cap out from the salary-cap option:
   *  10 with the $150M option, 12 with anything above $150M - hard-coded as a local in _7R
   *  (signing check), _FL1 (free agency) and _4b (roster screen: card grid + "Players n / cap"
   *  header), and as bare 12/10 literals in the hub's signing check (_n41). We rebuild those
   *  functions from their own source with the cap replaced and re-bind them globally and in the
   *  runtime's script registry (_W._rx2). The slider value is authoritative at every setting.
   *  _4b is an OBJECT EVENT (obj_roster Create): the runtime dispatches those through the
   *  object asset (asset._h2(instance)), not through the global name, so the rebuilt function
   *  is also installed on the asset in the runtime's object pool (_GW2) once that exists.
   *  Roster page layout: the grid is 2 rows of cap/2 cards, 64px cards in a 480px room, so
   *  above 14 the cards (and the step, the face and the name offset) are scaled to fit; that
   *  is why _N4 (obj_player_image Draw End: the name under the card) is rebuilt as well.
   * ------------------------------------------------------------------ */
  var KEY_PLAYER_MAX = 24;
  var KEY_PLAYER_FUNCS = ["_7R", "_FL1", "_4b", "_n41"];
  var ROSTER_CARD_DRAW = "_N4";
  var ASSET_EVENTS = { "_4b": "_h2", "_N4": "_q2" };
  var keyPlayerOriginals = null, keyPlayerCurrent = {}, assetEventPrev = {}, assetEventTimer = null, assetEventTries = 0;
  function patchCapSource(src, n, name) {
    src = src
      .replace(/\bvar _8R = \(yyfgreater\([^;\n]*\? 12 : 10\);/g, "var _8R = " + n + ";")
      .replace(/\bvar _8R = 10;/g, "var _8R = " + n + ";")
      .replace(/\b_8R = 12\b/g, "_8R = " + n)
      .replace(/yyfgreaterequal\(_1n\(_Jm\(_dm, _em, 92\)\._sp\), 12\)/g, "yyfgreaterequal(_1n(_Jm(_dm, _em, 92)._sp), " + n + ")")
      .replace(/yyfgreaterequal\(_1n\(_Jm\(_dm, _em, 92\)\._sp\), 10\)/g, "yyfgreaterequal(_1n(_Jm(_dm, _em, 92)._sp), " + n + ")");
    if (name === "_4b") {
      src = src
        .replace(/\bvar _Er2 = 10;/g, "var _Er2 = " + n + ";") /* "Players <n> / <cap>" header */
        .replace(/\b_Er2 = 12\b/g, "_Er2 = " + n)
        /* cards per row = cap/2 would run off the 480px room above 14: shrink cards + step to fit */
        .replace(/var _r61 = yyfplus\(_Mm\(_bt\(156\)\), _Mm\(__z\)\);/,
          "var _r61 = yyfplus(_Mm(_bt(156)), _Mm(__z)); var __sc = Math.min(1, 476 / (yyfplus(yyftime(yyfminus(_Mm(_o61), 1), _Mm(_r61)), 64))); _r61 = yyftime(_Mm(_r61), __sc);")
        .replace(/_dm\._Yj1\[_gr\(_ez\)\] = _8n\(0, 0, "Instances", 44\);/,
          '_dm._Yj1[_gr(_ez)] = _8n(0, 0, "Instances", 44); { var __c = _dm._Yj1[_gr(_ez)]; __c.scaleX = __sc; __c.scaleY = __sc; __c._1f2 = __c._1f2 * __sc; __c.__sc = __sc; }')
        .replace(/\._Ts\), 0\.5\)\)\);/, "._Ts), yyftime(0.5, __sc))));");
    }
    if (name === ROSTER_CARD_DRAW) {
      src = src.replace(/var _Ss = yyfplus\(_Mm\(__m\), 60\);/, "var _Ss = yyfplus(_Mm(__m), yyftime(60, (_dm.__sc || 1)));");
    }
    return src;
  }
  function fnSource(fn) { return Function.prototype.toString.call(fn); }
  /* Object events are dispatched through the runtime's object assets; find the asset whose event
     is still the original function and swap in the rebuilt one. Returns false while the pool
     does not exist yet (the game builds it when the engine starts). */
  function installAssetEvents() {
    var W = window._W, pool = window._GW2;
    if (!W || !W._e2 || !pool || typeof pool._1Z2 !== "function") return false;
    var pending = false;
    Object.keys(ASSET_EVENTS).forEach(function (name) {
      var key = ASSET_EVENTS[name], orig = keyPlayerOriginals && keyPlayerOriginals[name], target = keyPlayerCurrent[name];
      var prev = assetEventPrev[name] || orig; /* what the descriptor holds right now (original or the last build) */
      if (!orig || !target) { pending = true; return; }
      for (var i = 0; i < W._e2.length; i++) {
        var d = W._e2[i];
        if (!d || (d[key] !== prev && d[key] !== target)) continue;
        d[key] = target;
        var asset = pool._1Z2(i);
        if (asset && asset[key] !== target) { asset[key] = target; }
        assetEventPrev[name] = target;
      }
    });
    return !pending;
  }
  function applyKeyPlayerCap(value) {
    var n = Math.round(Number(value) || 10);
    n = Math.max(10, Math.min(KEY_PLAYER_MAX, n));
    if (n % 2) n += 1;
    if (!keyPlayerOriginals) {
      keyPlayerOriginals = {};
      KEY_PLAYER_FUNCS.concat([ROSTER_CARD_DRAW]).forEach(function (name) {
        if (typeof window[name] === "function") keyPlayerOriginals[name] = window[name];
      });
    }
    var registry = (window._W && window._W._rx2) || null, applied = true, missing = false;
    KEY_PLAYER_FUNCS.concat([ROSTER_CARD_DRAW]).forEach(function (name) {
      var orig = keyPlayerOriginals[name];
      if (!orig) { missing = true; return; } /* not the mapped build: nothing to rebuild */
      var target = orig;
      var src = patchCapSource(fnSource(orig), n, name);
      if (src !== fnSource(orig)) {
        try { target = (0, eval)("(" + src + ")"); } catch (e) { target = orig; } /* eval blocked by a CSP? */
      }
      if (target === orig) applied = false;
      var prev = keyPlayerCurrent[name] || orig;
      if (registry && !ASSET_EVENTS[name]) { for (var j = 0; j < registry.length; j++) { if (registry[j] === prev) registry[j] = target; } }
      try { window[name] = target; } catch (e) {}
      keyPlayerCurrent[name] = target;
    });
    window.__jaxKeyPlayerCap = n;
    window.__jaxKeyPlayerCapApplied = missing ? "unsupported" : applied;
    if (assetEventTimer) clearTimeout(assetEventTimer);
    assetEventTimer = null; assetEventTries = 0;
    retryAssetInstall(); /* only re-runs the asset install, never re-applies a stale cap */
    paintStatus();
    jaxEmit("capChange", n);
    return n;
  }
  function retryAssetInstall() {
    window.__jaxAssetEventsInstalled = installAssetEvents();
    if (window.__jaxAssetEventsInstalled) { paintStatus(); return; }
    assetEventTries++; /* engine not started yet (no object pool): keep trying for ~30 s */
    if (assetEventTries < 120) assetEventTimer = setTimeout(function () { assetEventTimer = null; retryAssetInstall(); }, 250);
  }
  window.__jaxApplyKeyPlayerCap = applyKeyPlayerCap; /* exposed for tests/debugging */

  /* ------------------------------------------------------------------ *
   *  LINEUP / DEPTH CHART (FIFA-style starter picker)
   *  How the game picks who is on the field (Plus runtime):
   *   - s_tag_backups (_VW1) sorts the roster with _Y41(team, self, roster, 3) and walks it in
   *     order, tagging everyone past the per-position limit as "backup". Mode 3 sorts by
   *     position, then overall rating, so the best-rated players become the starters.
   *   - every play setup (s_set_up_kickoff -> _3h1) asks _tx1(position, n) for the n-th healthy
   *     non-backup player at that position, again in roster order. So roster order = depth chart.
   *  This mod lets you override the order: a player you pick gets a "jax_depth" number (1 = first
   *  at his position, 2 = second, ...). We wrap _Y41 so that, for mode 3 only, flagged players are
   *  moved to the front of their position group (in jax_depth order) after the game's own sort.
   *  The engine then tags them as starters and puts them on the field by itself. The flag lives
   *  on the player struct, which the game saves wholesale (ds_map_write), so it survives saves.
   * ------------------------------------------------------------------ */
  /* Position numbers exactly as the Plus runtime stores them on the player struct ("position"). Verified in
     three places of the game's code: scr_position_name (_Du), the roster-limit switch and s_tag_backups /
     the match formation code (_tx1(position, n) picks):
       1 QB · 2 RB · 3 TE · 4 WR · 5 OL · 6 DL · 7 LB · 8 CB · 9 SF · 10 K · 11 KP      (0 = none, 100+ = staff)
     The game shows CB and SF both as "DB"; they are different on-field spots (corners wide, safeties deep). */
  var LINEUP_POS = ["?", "QB", "RB", "TE", "WR", "OL", "DL", "LB", "CB", "SF", "K", "KP"];
  var lineupOriginalY41 = null;
  function gmGet(arr, i) { return window._4n(arr, i); }
  function gmLen(arr) { return window._1n(arr); }
  function pget(p, key) { try { return window._5n(p, key); } catch (e) { return undefined; } }
  function pset(p, key, v) { try { window._yn(p, key, v); } catch (e) {} }
  var LINEUP_UNSET = -1; /* depth numbers start at 1; -1 (or missing) = no manual pick. We never store
                            undefined so the saved struct always holds plain numbers. */
  function depthOf(p) {
    if (!p || typeof p !== "number") return Infinity;
    var d = pget(p, "jax_depth");
    if (typeof d !== "number" || !isFinite(d) || d < 1) return Infinity;
    if ((pget(p, "condition") || 0) < 0) return Infinity; /* injured: keep the game's own order */
    return d;
  }
  function posOf(p) { var v = pget(p, "position"); return typeof v === "number" ? v : -1; }
  /* s_tag_backups counts starters per position with clamp(position,1,10) (only KP(11) folds into the K(10)
     counter) and the match code asks _tx1(position, n) for an exact position, so the depth chart is per
     position: one group per position, a QB never takes an OL's spot. Positions sort ascending in the roster,
     so every group is contiguous there. */
  function cgOf(pos) { return pos >= 1 && pos <= 11 ? LINEUP_POS[pos] : "X"; }
  var CG_NAME = { QB: "QB", RB: "RB", TE: "TE", WR: "WR", OL: "OL", DL: "DL", LB: "LB", CB: "CB", SF: "SF", K: "K", KP: "KP", X: "?" };
  /* Stable reorder: flagged players (by jax_depth) first inside their starter group. */
  function lineupReorder(handle) {
    var n = gmLen(handle), items = [], i, groups = [], res = [], g, flagged, rest, k;
    for (i = 0; i < n; i++) items.push(gmGet(handle, i));
    for (i = 0; i < items.length; i++) {
      var pos = cgOf(posOf(items[i]));
      g = groups.length ? groups[groups.length - 1] : null;
      if (!g || g.pos !== pos) { g = { pos: pos, items: [] }; groups.push(g); }
      g.items.push(items[i]);
    }
    for (k = 0; k < groups.length; k++) {
      g = groups[k];
      flagged = g.items.filter(function (p) { return depthOf(p) !== Infinity; });
      flagged.sort(function (a, b) { return depthOf(a) - depthOf(b); });
      rest = g.items.filter(function (p) { return depthOf(p) === Infinity; });
      for (i = 0; i < flagged.length; i++) res.push(flagged[i]);
      for (i = 0; i < rest.length; i++) res.push(rest[i]);
    }
    var out = window._By();
    for (i = 0; i < res.length; i++) window._Or(out, res[i]);
    return out;
  }
  function installLineupPatch() {
    if (window.__jaxLineupPatch || typeof window._Y41 !== "function") return false;
    if (!lineupOriginalY41) lineupOriginalY41 = window._Y41;
    var orig = lineupOriginalY41;
    var wrapped = function (_dm, _em, arr, mode) {
      var out = orig.apply(this, arguments);
      if (mode !== 3 || typeof out !== "number") return out; /* GM array handle 0 is valid but falsy */
      try { return lineupReorder(out); } catch (e) { return out; }
    };
    wrapped.__jaxLineupWrapped = true;
    swapGlobalScript("_Y41", orig, wrapped);
    installSlotPickerPatch();
    window.__jaxLineupPatch = true;
    return true;
  }
  function swapGlobalScript(name, prev, next) {
    var registry = (window._W && window._W._rx2) || null;
    if (registry) { for (var j = 0; j < registry.length; j++) { if (registry[j] === prev || registry[j] === next) registry[j] = next; } }
    try { window[name] = next; } catch (e) { return false; }
    return true;
  }
  /* _tx1(position, n) = "n-th healthy non-backup player at position, in roster order". The match setup
     (_48) re-sorts the roster by salary after tagging, so roster order is not the depth chart there.
     Wrap _tx1 so manual picks (jax_depth) come first; without picks it defers to the original. */
  var lineupOriginalTx1 = null;
  function installSlotPickerPatch() {
    if (lineupOriginalTx1 || typeof window._tx1 !== "function") return false;
    lineupOriginalTx1 = window._tx1;
    var orig = lineupOriginalTx1;
    var wrapped = function (_dm, _em, pos, n) {
      var picked = lineupSlot(pos, n);
      if (picked !== null) return picked;
      return orig.apply(this, arguments);
    };
    wrapped.__jaxLineupWrapped = true;
    return swapGlobalScript("_tx1", orig, wrapped);
  }
  /* Depth-ordered eligible list for one position, or null when nobody in it carries a manual pick. */
  function lineupEligible(pos) {
    var list = window._Qm(92), eligible = [], any = false;
    if (!list) return null;
    eachList(list, function (team) {
      if (!team || team._sp === undefined || team._sp === null) return;
      var roster = team._sp;
      for (var i = 0; i < gmLen(roster); i++) {
        var p = gmGet(roster, i);
        if (typeof p !== "number") continue;
        if (posOf(p) !== pos) continue;
        if (pget(p, "backup")) continue;
        if ((pget(p, "condition") || 0) < 0) continue;
        if (typeof window._Fo === "function" && window._Fo(team, null, p)) continue;
        if (depthOf(p) !== Infinity) any = true;
        eligible.push(p);
      }
    });
    if (!any) return null;
    eligible.sort(function (a, b) { /* stable: flagged by depth, unflagged keep roster order */
      var da = depthOf(a), db = depthOf(b);
      if (da === Infinity && db === Infinity) return 0;
      if (da === Infinity) return 1;
      if (db === Infinity) return -1;
      return da - db;
    });
    return eligible;
  }
  function lineupSlot(pos, n) {
    if (typeof pos !== "number" || typeof n !== "number") return null;
    try {
      var eligible = lineupEligible(pos);
      if (!eligible) return null;
      return eligible[n - 1] !== undefined ? eligible[n - 1] : -4;
    } catch (e) { return null; }
  }
  /* The game's own starter tagging (s_tag_backups), run on demand so the roster screen and the next
     play agree. The script only uses self for debug announces; pass the controller when we have one. */
  function retagBackups() {
    if (typeof window._VW1 !== "function") return false;
    var self = null; try { self = activeController(); } catch (e) { self = null; }
    try { window._VW1(self, null); return true; } catch (e) { return false; }
  }
  function userTeamContext() {
    if (typeof window._Qm !== "function") return null;
    var list, found = null;
    try { list = window._Qm(92); } catch (e) { return null; } /* instance pool not initialised yet */
    eachList(list, function (t) { if (!found && t && t._sp !== undefined && t._sp !== null) found = t; });
    return found;
  }
  function userTeamName(ctx) {
    var t = ctx && ctx._7q;
    var n = t ? pget(t, "name") : "";
    var c = t ? pget(t, "conference") : "";
    return (n || "YOUR TEAM") + (c ? " (" + c + ")" : "");
  }
  function playerLabel(p) {
    var f = pget(p, "fname"), l = pget(p, "lname");
    return ((f || "?") + " " + (l || "")).trim().toUpperCase();
  }
  function playerRating(p) {
    var ctx = userTeamContext();
    try { if (ctx && typeof window._tq === "function") { var r = window._tq(ctx, null, p); if (typeof r === "number") return Math.round(r * 10) / 10; } } catch (e) {}
    return null;
  }
  /* Depth-chart view of the roster: groups[pos] = { starters:[], bench:[] } in roster order. */
  function lineupGroups() {
    var ctx = userTeamContext();
    var groups = {};
    if (!ctx || typeof window._1n !== "function" || typeof window._4n !== "function") return { ctx: null, groups: groups };
    var roster = ctx._sp, n = gmLen(roster), i;
    for (i = 0; i < n; i++) {
      var p = gmGet(roster, i);
      if (typeof p !== "number") continue;
      var pos = posOf(p);
      if (pos < 1 || pos > 11) continue;
      var key = LINEUP_POS[pos];
      if (!groups[key]) groups[key] = [];
      groups[key].push(p);
    }
    return { ctx: ctx, groups: groups };
  }
  function starterCount(list) {
    var c = 0;
    for (var i = 0; i < list.length; i++) if (!pget(list[i], "backup")) c++;
    return c;
  }
  /* Freeze the group's current order into explicit jax_depth values (1 = first). After this the
     order no longer depends on ratings, so swaps are exact and survive roster screen re-sorts. */
  function lineupMaterialise(list) {
    for (var i = 0; i < list.length; i++) if (typeof list[i] === "number") pset(list[i], "jax_depth", i + 1);
  }
  /* Swap two players of the same position group (list is in current depth-chart order). */
  function lineupSwap(list, aIdx, bIdx) {
    if (aIdx === bIdx || aIdx < 0 || bIdx < 0 || aIdx >= list.length || bIdx >= list.length) return false;
    lineupMaterialise(list);
    var a = list[aIdx], b = list[bIdx];
    var da = pget(a, "jax_depth"), db = pget(b, "jax_depth");
    pset(a, "jax_depth", db); pset(b, "jax_depth", da);
    return true;
  }
  /* Move a player to the bottom of his group (list is in current depth-chart order). */
  function lineupDemote(list, idx) {
    if (idx < 0 || idx >= list.length) return false;
    lineupMaterialise(list);
    for (var i = idx + 1; i < list.length; i++) pset(list[i], "jax_depth", i); /* players below move up one slot */
    pset(list[idx], "jax_depth", list.length);
    return true;
  }
  function lineupReset(list) {
    for (var i = 0; i < list.length; i++) if (typeof list[i] === "number") pset(list[i], "jax_depth", LINEUP_UNSET);
    return true;
  }
  function lineupPromote(list, idx) { /* move a player up one slot */
    if (idx <= 0 || idx >= list.length) return false;
    return lineupSwap(list, idx, idx - 1);
  }
  window.__jaxLineup = { groups: lineupGroups, cgOf: cgOf, swap: lineupSwap, demote: lineupDemote, reset: lineupReset, promote: lineupPromote, retag: retagBackups, install: installLineupPatch, reorder: lineupReorder, depthOf: depthOf, materialise: lineupMaterialise, render: renderLineup };

  /* ---- lineup field UI: starters standing in formation on a pitch, bench below, tap to swap ---- */
  /* Board order = the game's own roster order (position number ascending: QB RB TE WR OL DL LB CB SF K KP),
     laid out as a top-down formation with the offense on the left facing right, exactly like a match:
     QB/RB behind, WR/TE and the OL at the line of scrimmage; DL on the line, LB behind, DB (CB · SF) deeper;
     the kickers (K / KP) come last, as on the game's roster screen. A column title with several positions
     is reduced to the ones that exist on the roster. */
  var LINEUP_ORDER = ["QB", "RB", "TE", "WR", "OL", "DL", "LB", "CB", "SF", "K", "KP"];
  var POS_NUM = { QB: 1, RB: 2, TE: 3, WR: 4, OL: 5, DL: 6, LB: 7, CB: 8, SF: 9, K: 10, KP: 11 };
  var SIDE = { QB: "off", RB: "off", TE: "off", WR: "off", OL: "off", DL: "def", LB: "def", CB: "def", SF: "def", K: "st", KP: "st" };
  var BENCH_KEY = {}; /* bench groups are per position (map a position onto another to merge them) */
  var PITCH_COLUMNS = [["QB · RB", ["QB", "RB"]], ["WR · TE", ["WR", "TE"]], ["OL", ["OL"]], ["DL", ["DL"]], ["LB", ["LB"]], ["DB (CB · SF)", ["CB", "SF"]], ["K · KP", ["K", "KP"]]];
  var lineupSel = null; /* waiting for a partner: { kind:"slot"|"bench", pos:"WR", cg:"W", p:handle|null } */
  function isInjured(p) { return (pget(p, "condition") || 0) < 0; }
  /* Display order inside a position = the order the engine fills the slots: manual picks by depth, then roster order. */
  function depthOrder(list) {
    var idx = list.map(function (p, i) { return { p: p, i: i }; });
    idx.sort(function (a, b) {
      var da = depthOf(a.p), db = depthOf(b.p);
      if (da === Infinity && db === Infinity) return a.i - b.i;
      if (da === Infinity) return 1;
      if (db === Infinity) return -1;
      return da - db;
    });
    return idx.map(function (x) { return x.p; });
  }
  /* field = healthy players the game has tagged as starters; out = everybody else (bench + injured). */
  function lineupSplit(list) {
    var field = [], out = [];
    for (var i = 0; i < list.length; i++) {
      var p = list[i];
      if (!pget(p, "backup") && !isInjured(p)) field.push(p); else out.push(p);
    }
    return { field: depthOrder(field), out: depthOrder(out) };
  }
  /* All players of one starter group (e.g. QB+OL) in roster order: the list swaps are materialised on. */
  function cgList(groups, cg) {
    var out = [];
    Object.keys(groups).forEach(function (k) { if (cgOf(POS_NUM[k]) === cg) out.push.apply(out, groups[k]); });
    var roster = userTeamContext()._sp, ordered = [], seen = [];
    for (var i = 0; i < gmLen(roster); i++) { var p = gmGet(roster, i); if (out.indexOf(p) >= 0) ordered.push(p); }
    return ordered;
  }
  function ovrClass(r) { return r === null ? "" : r >= 9 ? "g9" : r >= 8 ? "g8" : r >= 7 ? "g7" : "g6"; }

  /* ---- game art: the runtime's asset table (window._W) lists every sprite's frames and the texture page they
     live on (_c1[sprite]._l1 -> _el[frame] = atlas rect, _ml = page files, _Q03 = asset base URL). Portraits and
     the panel/button/field skins are cut from the same pages the game draws from, so the menu shows the real
     player faces and the real UI tiles instead of web styling. ---- */
  var FACE_SHEETS = { 2: [179, 180, 181], 1: [182], 0: [183, 184, 185, 186, 187, 188, 188, 190, 191] }; /* skin -> sheet per face_y (the game's face-draw script) */
  /* sprite id, frame, optional crop [top] and tint: the game ships its buttons / gradient in greyscale and
     colours them when drawing, so we do the same (white outlines stay white, greys become the tint) */
  var SKIN_SPRITES = {
    imgField: { id: 1, cropTop: 24 },
    imgBox: { id: 154 },
    imgBtn: { id: 177, frame: 0, tint: [34, 64, 190] },
    imgBtnOn: { id: 177, frame: 1, tint: [22, 44, 150] }
  };
  var atlasCache = {}, atlasWaiting = false, skinCss = null;
  function assetBase() { return (typeof window._Q03 === "string" && window._Q03) ? window._Q03 : "html5game/"; }
  function atlasImage(page) {
    var W = window._W; if (!W || !W._ml || !W._ml[page]) return null;
    var img = atlasCache[page];
    if (!img) {
      img = new Image(); img.crossOrigin = "anonymous"; atlasCache[page] = img;
      img.onload = function () { if (atlasWaiting) { atlasWaiting = false; skinCss = null; try { if (document.getElementById("jax-lu").classList.contains("open")) renderLineup(); } catch (e) {} } };
      img.src = assetBase() + W._ml[page];
    }
    if (img.complete && img.naturalWidth) return img;
    atlasWaiting = true; return null;
  }
  function spriteFrame(id, frame) {
    var W = window._W; if (!W || !W._c1 || !W._el) return null;
    var sp = W._c1[id]; if (!sp || !sp._l1 || !sp._l1.length) return null;
    var f = W._el[sp._l1[(frame || 0) % sp._l1.length]]; if (!f) return null;
    return { page: f._ll, x: f.x, y: f.y, w: f._a2, h: f._b2, ox: f._fl || 0, oy: f._gl || 0, sw: f._jl, sh: f._kl };
  }
  function blit(ctx, img, f, scale) { ctx.imageSmoothingEnabled = false; ctx.drawImage(img, f.x, f.y, f.w, f.h, f.ox * scale, f.oy * scale, f.w * scale, f.h * scale); }
  function faceFrame(p) { /* skin picks the sheet family, face_y the sheet, face_x the frame (same as the game) */
    var skin = pget(p, "skin"), sheets = FACE_SHEETS[skin];
    if (!sheets || typeof skin !== "number") return null;
    var fy = pget(p, "face_y"), fx = pget(p, "face_x");
    if (typeof fy !== "number" || fy < 0 || fy >= sheets.length) fy = 0;
    var f = spriteFrame(sheets[fy], typeof fx === "number" ? fx : 0);
    if (f) f.sprite = window._W._c1[sheets[fy]]._31;
    return f;
  }
  var luFaceScale = 2, luBenchScale = 1; /* canvas px per sprite px for the 1.25x (field) and 1x (bench) face boxes; re-derived from the canvas scale so faces stay crisp */
  function portraitCanvas(p, scale) {
    var c = document.createElement("canvas"), f = faceFrame(p);
    c.className = "face" + (f ? "" : " none");
    c.width = (f ? f.sw : 32) * scale; c.height = (f ? f.sh : 36) * scale;
    if (!f) return c;
    c.setAttribute("data-face", f.sprite);
    var ctx = c.getContext("2d"); if (!ctx) return c;
    var img = atlasImage(f.page); if (img) { try { blit(ctx, img, f, scale); } catch (e) {} }
    return c;
  }
  /* panel / button / field / background skins as CSS variables on the menu root (flat CSS colours remain as the fallback) */
  function applyGameSkin(el) {
    if (!el) return;
    if (skinCss) { applySkinVars(el, skinCss); return; }
    var out = {}, ok = true;
    Object.keys(SKIN_SPRITES).forEach(function (k) {
      var v = SKIN_SPRITES[k], f = spriteFrame(v.id, v.frame || 0), img = f && atlasImage(f.page);
      if (!f || !img) { ok = false; return; }
      try {
        var c = document.createElement("canvas"), top = v.cropTop || 0;
        c.width = f.sw; c.height = f.sh - top;
        var ctx = c.getContext("2d");
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(img, f.x, f.y + top, f.w, f.h - top, f.ox, Math.max(0, f.oy - top), f.w, f.h - top);
        if (v.tint) {
          var d = ctx.getImageData(0, 0, c.width, c.height), px = d.data;
          for (var i = 0; i < px.length; i += 4) {
            if (!px[i + 3]) continue;
            var lum = Math.max(px[i], px[i + 1], px[i + 2]) / 255;
            if (lum >= 0.93) continue; /* white outline */
            var m = Math.min(1.35, Math.max(0.16, lum / 0.55));
            px[i] = Math.min(255, v.tint[0] * m); px[i + 1] = Math.min(255, v.tint[1] * m); px[i + 2] = Math.min(255, v.tint[2] * m);
          }
          ctx.putImageData(d, 0, 0);
        }
        out[k] = "url(" + c.toDataURL("image/png") + ")";
      } catch (e) { ok = false; }
    });
    if (!ok) return; /* a page is still loading: its onload re-renders and we get called again */
    skinCss = out; applySkinVars(el, out);
  }
  function applySkinVars(el, vars) { Object.keys(vars).forEach(function (k) { el.style.setProperty("--" + k, vars[k]); }); }
  /* the menu is a game screen: it sits exactly on the runtime's canvas rect and every CSS size is a multiple of
     --u (= one 960x540 game pixel), so it follows the game's own fit / fullscreen like any in-game screen */
  var LU_W = 960, LU_H = 540, luLastRect = null, luRaf = 0;
  function syncLineupToCanvas() {
    var el = document.getElementById("jax-lu"); if (!el) return;
    var c = document.getElementById("canvas"), r = c && c.getBoundingClientRect ? c.getBoundingClientRect() : null;
    if (!r || !r.width || !r.height) r = { left: 0, top: 0, width: window.innerWidth || LU_W, height: window.innerHeight || LU_H };
    var sig = [r.left, r.top, r.width, r.height].map(function (v) { return Math.round(v); }).join(",");
    if (sig !== luLastRect) {
      luLastRect = sig;
      el.style.left = r.left + "px"; el.style.top = r.top + "px"; el.style.width = r.width + "px"; el.style.height = r.height + "px";
      el.style.setProperty("--u", (r.height / LU_H) + "px");
    }
    var u = r.height / LU_H, fs = Math.max(1, Math.round(1.25 * u)), bs = Math.max(1, Math.round(u));
    if ((fs !== luFaceScale || bs !== luBenchScale) && el.classList.contains("open")) { luFaceScale = fs; luBenchScale = bs; renderLineup(); }
  }
  function lineupSyncLoop() {
    var el = document.getElementById("jax-lu");
    if (!el || !el.classList.contains("open")) { luRaf = 0; return; }
    syncLineupToCanvas();
    luRaf = window.requestAnimationFrame ? window.requestAnimationFrame(lineupSyncLoop) : setTimeout(lineupSyncLoop, 100);
  }
  function condInfo(p) {
    var c = pget(p, "condition");
    if (typeof c === "number" && c < 0) return { pct: 100, inj: true, text: "INJ" };
    return { pct: Math.max(0, Math.min(100, Math.round((typeof c === "number" ? c : 0) * 100))), inj: false, text: "C " + (typeof c === "number" ? Math.round(c * 100) + "%" : "-") };
  }
  function playerCard(p, posKey, cls, onClick) {
    var card = document.createElement("button"); card.type = "button"; card.tabIndex = -1;
    card.className = "pcard " + SIDE[posKey] + " " + cls + (isInjured(p) ? " inj" : "");
    card.setAttribute("data-cg", cgOf(POS_NUM[posKey])); card.setAttribute("data-p", String(p));
    var r = playerRating(p), c = pget(p, "condition");
    var face = portraitCanvas(p, luFaceScale); card.appendChild(face);
    var info = document.createElement("div"); info.className = "info"; card.appendChild(info);
    var top = document.createElement("div"); top.className = "top";
    var lab = document.createElement("span"); lab.className = "pos"; lab.textContent = posKey;
    var ovr = document.createElement("span"); ovr.className = "ovr " + ovrClass(r); ovr.textContent = r === null ? "-" : String(r);
    top.appendChild(lab); top.appendChild(ovr);
    var nm = document.createElement("div"); nm.className = "nm"; nm.textContent = playerLabel(p);
    var st = document.createElement("div"); st.className = "st";
    var bar = document.createElement("div"); bar.className = "bar";
    var fill = document.createElement("div"); fill.className = "fill";
    if (typeof c === "number" && c < 0) { fill.className += " inj"; fill.style.width = "100%"; }
    else fill.style.width = Math.max(0, Math.min(100, Math.round((typeof c === "number" ? c : 0) * 100))) + "%";
    bar.appendChild(fill);
    var ctxt = document.createElement("span"); ctxt.className = "ct";
    ctxt.textContent = (typeof c === "number" && c < 0) ? "INJ" : "C " + (typeof c === "number" ? Math.round(c * 100) + "%" : "-");
    st.appendChild(bar); st.appendChild(ctxt);
    var dp = depthOf(p); var tag = document.createElement("div"); tag.className = "tag"; tag.textContent = dp !== Infinity ? "SLOT " + dp : "AUTO";
    info.appendChild(top); info.appendChild(nm); info.appendChild(st); info.appendChild(tag);
    card.title = playerLabel(p) + " · " + posKey + " · OVR " + (r === null ? "-" : r) + " · " + (isInjured(p) ? "INJURED" : "CONDITION " + Math.round((typeof c === "number" ? c : 0) * 100) + "%");
    card.onclick = onClick;
    return card;
  }
  /* bench row: small face + name + OVR + condition */
  function benchRow(p, posKey, onClick) {
    var row = document.createElement("button"); row.type = "button"; row.tabIndex = -1;
    row.className = "brow " + SIDE[posKey] + (isInjured(p) ? " inj" : "");
    row.setAttribute("data-cg", cgOf(POS_NUM[posKey])); row.setAttribute("data-p", String(p));
    var r = playerRating(p), ci = condInfo(p);
    row.appendChild(portraitCanvas(p, luBenchScale));
    var info = document.createElement("div"); info.className = "info";
    var top = document.createElement("div"); top.className = "top";
    var lab = document.createElement("span"); lab.className = "pos"; lab.textContent = posKey;
    var ovr = document.createElement("span"); ovr.className = "ovr " + ovrClass(r); ovr.textContent = r === null ? "-" : String(r);
    top.appendChild(lab); top.appendChild(ovr);
    var nm = document.createElement("div"); nm.className = "nm"; nm.textContent = playerLabel(p);
    var st = document.createElement("div"); st.className = "st";
    var bar = document.createElement("div"); bar.className = "bar";
    var fill = document.createElement("div"); fill.className = "fill" + (ci.inj ? " inj" : ""); fill.style.width = ci.pct + "%";
    bar.appendChild(fill);
    var ctxt = document.createElement("span"); ctxt.className = "ct"; ctxt.textContent = ci.text;
    st.appendChild(bar); st.appendChild(ctxt);
    info.appendChild(top); info.appendChild(nm); info.appendChild(st);
    row.appendChild(info);
    row.title = playerLabel(p) + " · " + posKey + " · OVR " + (r === null ? "-" : r);
    row.onclick = onClick;
    return row;
  }
  function emptySlot(posKey, onClick) {
    var card = document.createElement("button"); card.type = "button"; card.tabIndex = -1;
    card.className = "pslot " + SIDE[posKey];
    card.setAttribute("data-cg", cgOf(POS_NUM[posKey]));
    var lab = document.createElement("div"); lab.className = "pos"; lab.textContent = posKey;
    var q = document.createElement("div"); q.className = "q"; q.textContent = "EMPTY";
    card.appendChild(lab); card.appendChild(q);
    card.title = "Nobody at " + posKey + " is on the field. Tap, then pick a benched " + CG_NAME[cgOf(POS_NUM[posKey])] + " player.";
    card.onclick = onClick;
    return card;
  }
  function fieldColumn(cap, posKeys, groups) {
    var col = document.createElement("div"); col.className = "fcol";
    var c = document.createElement("div"); c.className = "cap"; c.textContent = cap; col.appendChild(c);
    var stack = document.createElement("div"); stack.className = "stack"; col.appendChild(stack); /* cards wrap into a 2nd column past three */
    var any = false, have = false;
    posKeys.forEach(function (k) {
      var list = groups[k]; if (!list) return;
      have = true;
      var s = lineupSplit(list);
      s.field.forEach(function (p) { any = true; stack.appendChild(playerCard(p, k, "slot", function () { lineupTap("slot", k, p); })); });
      if (!s.field.length) stack.appendChild(emptySlot(k, function () { lineupTap("slot", k, null); })); /* position has players, none on the field */
    });
    if (!have) stack.appendChild(emptySlot(posKeys[0], function () { lineupTap("slot", posKeys[0], null); })); /* nobody on the roster at all */
    return col;
  }
  function renderLineup() {
    var board = document.getElementById("lineup-board"), meta = document.getElementById("lineup-meta"), hint = document.getElementById("lineup-hint");
    if (!board) return;
    board.innerHTML = "";
    var data = lineupGroups();
    if (!data.ctx) { meta.textContent = ""; board.innerHTML = '<div class="none">START OR LOAD A GAME FIRST</div>'; return; }
    var keys = LINEUP_ORDER.filter(function (k) { return data.groups[k] && data.groups[k].length; });
    if (!keys.length) { meta.textContent = userTeamName(data.ctx); board.innerHTML = '<div class="none">NO ROSTER YET</div>'; return; }
    applyGameSkin(document.getElementById("jax-lu")); /* only now: this is what starts fetching the game's texture pages */
    var onField = 0, notPlaying = 0, manual = 0;
    keys.forEach(function (k) { var sp = lineupSplit(data.groups[k]); onField += sp.field.length; notPlaying += sp.out.length; data.groups[k].forEach(function (p) { if (depthOf(p) !== Infinity) manual++; }); });

    /* the pitch */
    var field = document.createElement("div"); field.className = "field";
    var beforeLos = true;
    PITCH_COLUMNS.forEach(function (col) {
      if (beforeLos && col[1][0] === "DL") { var los = document.createElement("div"); los.className = "los"; los.innerHTML = "<span>LOS</span>"; field.appendChild(los); beforeLos = false; }
      var present = col[1].filter(function (k) { return data.groups[k] && data.groups[k].length; });
      var cap = present.length === 1 ? present[0] : col[0]; /* "K · KP" -> "K" when there is no KP, etc. */
      field.appendChild(fieldColumn(cap, col[1], data.groups));
    });
    var labO = document.createElement("div"); labO.className = "side off"; labO.textContent = "OFFENSE  →"; field.appendChild(labO);
    var labD = document.createElement("div"); labD.className = "side def"; labD.textContent = "←  DEFENSE"; field.appendChild(labD);
    board.appendChild(field);

    /* the bench: one framed group per position, laid out as a strip that scrolls sideways with < > */
    var bench = document.createElement("div"); bench.className = "bench";
    var bh = document.createElement("div"); bh.className = "lsec"; bh.textContent = "NOT PLAYING  ·  BENCH + INJURED"; board.appendChild(bh);
    var navL = document.createElement("button"); navL.type = "button"; navL.tabIndex = -1; navL.className = "gbtn bnav left"; navL.textContent = "\u25C2"; navL.title = "Scroll the bench";
    var navR = document.createElement("button"); navR.type = "button"; navR.tabIndex = -1; navR.className = "gbtn bnav right"; navR.textContent = "\u25B8"; navR.title = "Scroll the bench";
    var strip = document.createElement("div"); strip.className = "bstrip";
    var updateNav = function () { var max = strip.scrollWidth - strip.clientWidth; navL.disabled = strip.scrollLeft <= 2; navR.disabled = strip.scrollLeft >= max - 2; navL.style.visibility = navR.style.visibility = max > 4 ? "" : "hidden"; };
    navL.onclick = function () { strip.scrollBy({ left: -Math.max(80, strip.clientWidth - 120), behavior: "smooth" }); };
    navR.onclick = function () { strip.scrollBy({ left: Math.max(80, strip.clientWidth - 120), behavior: "smooth" }); };
    strip.addEventListener("scroll", updateNav);
    bench.appendChild(navL); bench.appendChild(strip); bench.appendChild(navR);
    setTimeout(updateNav, 0);
    var anyOut = false, benchKeys = [];
    keys.forEach(function (k) { var bk = BENCH_KEY[k] || k; if (benchKeys.indexOf(bk) < 0) benchKeys.push(bk); });
    benchKeys.forEach(function (bk) {
      var posKeys = keys.filter(function (k) { return (BENCH_KEY[k] || k) === bk; }), out = [];
      posKeys.forEach(function (k) { out = out.concat(lineupSplit(data.groups[k]).out); });
      if (!out.length) return;
      anyOut = true;
      var cg = cgOf(POS_NUM[bk]);
      var grp = document.createElement("div"); grp.className = "bgrp";
      var lab = document.createElement("div"); lab.className = "blab"; lab.textContent = posKeys.length > 1 ? posKeys.join(" · ") : bk;
      var rst = document.createElement("button"); rst.type = "button"; rst.tabIndex = -1; rst.className = "lreset"; rst.textContent = "\u21ba";
      rst.title = "Reset " + CG_NAME[cg] + " to the game's auto order";
      rst.onclick = function () { lineupResetGroup(cg); };
      lab.appendChild(rst); grp.appendChild(lab);
      var chips = document.createElement("div"); chips.className = "chips";
      out.forEach(function (p) { chips.appendChild(benchRow(p, LINEUP_POS[posOf(p)], function () { lineupTap("bench", LINEUP_POS[posOf(p)], p); })); });
      grp.appendChild(chips);
      strip.appendChild(grp);
    });
    if (!anyOut) { var none = document.createElement("div"); none.className = "none"; none.textContent = "EVERYONE IS ON THE FIELD"; strip.appendChild(none); }
    setTimeout(updateNav, 50);
    board.appendChild(bench);

    /* selection highlight: selected card, candidates of the same starter group, everything else dimmed */
    if (lineupSel) {
      Array.from(board.querySelectorAll(".slot,.brow,.pslot")).forEach(function (el) {
        if (el.hasAttribute("data-p") && Number(el.getAttribute("data-p")) === lineupSel.p) el.classList.add("sel");
        else if (el.getAttribute("data-cg") === lineupSel.cg) el.classList.add("cand");
        else el.classList.add("dim");
      });
    }
    meta.textContent = userTeamName(data.ctx) + "  ·  " + onField + " ON THE FIELD  ·  " + notPlaying + " NOT PLAYING";
    if (lineupSel && lineupSel.kind === "slot" && lineupSel.p !== null) hint.textContent = playerLabel(lineupSel.p) + " SELECTED · TAP A BENCHED " + CG_NAME[lineupSel.cg] + " PLAYER TO PUT HIM HERE, OR ANOTHER " + CG_NAME[lineupSel.cg] + " SPOT TO SWAP.";
    else if (lineupSel && lineupSel.kind === "slot") hint.textContent = "PICK A BENCHED " + CG_NAME[lineupSel.cg] + " PLAYER BELOW TO FILL THE " + lineupSel.pos + " SPOT.";
    else if (lineupSel && lineupSel.kind === "bench") hint.textContent = playerLabel(lineupSel.p) + " SELECTED · TAP THE " + CG_NAME[lineupSel.cg] + " SPOT ON THE FIELD HE TAKES.";
    else hint.textContent = "TAP A SPOT ON THE FIELD, THEN A BENCHED PLAYER (OR THE OTHER WAY ROUND) · " + (manual ? manual + " SPOT(S) SET BY YOU" : "AUTO ORDER: BEST RATED START");
  }
  function lineupCommit(msg) {
    retagBackups();
    lineupSel = null;
    renderLineup();
    var hint = document.getElementById("lineup-hint");
    if (hint && msg) hint.textContent = msg + " ON THE FIELD AT THE NEXT PLAY.";
  }
  function lineupSwapPlayers(groups, a, b) { /* both must be in the same starter group */
    var list = cgList(groups, cgOf(posOf(a)));
    return lineupSwap(list, list.indexOf(a), list.indexOf(b));
  }
  function lineupTap(kind, posKey, p) {
    var data = lineupGroups();
    if (!data.ctx) return;
    var cg = cgOf(POS_NUM[posKey]);
    if (lineupSel && lineupSel.cg !== cg) lineupSel = null;
    var hint = document.getElementById("lineup-hint");
    if (kind === "slot") {
      if (lineupSel && lineupSel.kind === "bench") {           /* bench player chosen, now the spot */
        var taken = p;
        if (taken === null) {                                    /* empty spot: he takes the group's last spot */
          var g = cgList(data.groups, cg), last = null;
          for (var i = g.length - 1; i >= 0 && !last; i--) if (!pget(g[i], "backup") && !isInjured(g[i])) last = g[i];
          if (last && lineupSwapPlayers(data.groups, last, lineupSel.p)) { lineupCommit(playerLabel(lineupSel.p) + " IS ON THE FIELD (IN FOR " + playerLabel(last) + ")"); return; }
          if (hint) hint.textContent = "NOBODY TO SWAP WITH IN " + CG_NAME[cg] + "."; return;
        }
        if (lineupSwapPlayers(data.groups, taken, lineupSel.p)) { lineupCommit(playerLabel(lineupSel.p) + " IN FOR " + playerLabel(taken)); return; }
        if (hint) hint.textContent = "THOSE TWO CANNOT BE SWAPPED."; return;
      }
      if (lineupSel && lineupSel.kind === "slot" && lineupSel.p && p && lineupSel.p !== p) {
        var a = lineupSel.p;
        if (lineupSwapPlayers(data.groups, a, p)) { lineupCommit(playerLabel(p) + " AND " + playerLabel(a) + " SWAPPED SPOTS"); return; }
      }
      lineupSel = (lineupSel && lineupSel.kind === "slot" && lineupSel.p === p) ? null : { kind: "slot", pos: posKey, cg: cg, p: p };
      renderLineup();
      return;
    }
    /* bench card */
    if (lineupSel && lineupSel.kind === "slot") {
      if (lineupSel.p) { var s2 = lineupSel.p; if (lineupSwapPlayers(data.groups, s2, p)) { lineupCommit(playerLabel(p) + " IN FOR " + playerLabel(s2)); return; } }
      else { var g2 = cgList(data.groups, cg), last2 = null; for (var j = g2.length - 1; j >= 0 && !last2; j--) if (!pget(g2[j], "backup") && !isInjured(g2[j])) last2 = g2[j];
        if (last2 && lineupSwapPlayers(data.groups, last2, p)) { lineupCommit(playerLabel(p) + " IS ON THE FIELD (IN FOR " + playerLabel(last2) + ")"); return; } }
      if (hint) hint.textContent = "NO SPOT TO TAKE IN " + CG_NAME[cg] + "."; return;
    }
    lineupSel = (lineupSel && lineupSel.kind === "bench" && lineupSel.p === p) ? null : { kind: "bench", pos: posKey, cg: cg, p: p };
    renderLineup();
  }
  function lineupResetAll() {
    var data = lineupGroups();
    Object.keys(data.groups).forEach(function (k) { lineupReset(data.groups[k]); });
    lineupCommit("ALL SPOTS BACK TO THE GAME'S AUTO ORDER (BEST RATED START).");
  }
  function lineupResetGroup(cg) {
    var data = lineupGroups();
    Object.keys(data.groups).forEach(function (k) { if (cgOf(POS_NUM[k]) === cg) lineupReset(data.groups[k]); });
    lineupCommit(CG_NAME[cg] + " BACK TO AUTO ORDER (BEST RATED START).");
  }
  /* Standalone menu: opened by the game's own ROSTER button (see installRosterButtonHook) or from the mod menu. */
  var lineupOpenedFromRoster = false; /* true when the game's own ROSTER button opened us (its Roster screen is underneath) */
  var GAME_ROSTER_ROOM = 25, HUB_ROOM = 14; /* rm_roster / rm_home */
  function currentRoomId() {
    try { if (window._Vo && typeof window._Vo._jx === "function") { var r = window._Vo._jx(); if (typeof r === "number") return r; } } catch (e) {}
    return null;
  }
  /* GAME ROSTER: hand over to the game's own Roster screen (tap a player there for his details). When the game's
     ROSTER button opened us that screen is already underneath, so we just get out of the way; opened from the mod
     menu in the hub we go there exactly like the ROSTER button does (room_goto 25). Anywhere else (a match) the
     game itself never leaves for the roster page, so we only say so. */
  function lineupGoToGameRoster() {
    var room = currentRoomId(), hint = document.getElementById("lineup-hint");
    if (room !== null && room !== GAME_ROSTER_ROOM && room !== HUB_ROOM) {
      if (hint) hint.textContent = "THE GAME'S ROSTER PAGE IS OPENED FROM THE HUB (MAIN MENU). DONE CLOSES THIS MENU.";
      return false;
    }
    var needNav = room !== null ? room !== GAME_ROSTER_ROOM : !lineupOpenedFromRoster;
    closeLineup();
    if (needNav) { try { if (typeof window._in === "function") window._in(GAME_ROSTER_ROOM); } catch (e) {} }
    return true;
  }
  function openLineup(fromRoster) {
    jaxEmit("rosterOpen", { fromRoster: !!fromRoster });
    lineupOpenedFromRoster = !!fromRoster;
    retagBackups(); /* same thing the roster screen does on open, so the board shows the real starters */
    renderLineup();
    var el = document.getElementById("jax-lu"), dim = document.getElementById("jax-lu-dimmer");
    if (el) el.classList.add("open");
    if (dim) dim.classList.add("visible");
    syncLineupToCanvas();
    if (!luRaf) lineupSyncLoop();
    setGamePaused(true);
  }
  function closeLineup() {
    var el = document.getElementById("jax-lu"), dim = document.getElementById("jax-lu-dimmer");
    if (el) el.classList.remove("open");
    if (dim) dim.classList.remove("visible");
    lineupSel = null;
    if (!panel.classList.contains("open")) setGamePaused(false);
  }
  /* The hub's ROSTER button diverts to the Free Agents screen (room 7) while the team's free-agent list
     (freeagentlist = _tQ) has entries; only then does room_goto(25) go to the Roster screen. */
  function teamFreeAgentCount() {
    try { var ctx = userTeamContext(), q = ctx && ctx._tQ; if (q === undefined || q === null || typeof window._1n !== "function") return 0; var n = window._1n(q); return typeof n === "number" && isFinite(n) ? n : 0; } catch (e) { return 0; }
  }
  /* btn_click_Roster (_NT) is the click script of the hub's ROSTER button; the button instance binds it at
     creation (obj create: self.btn_click_Roster = method(self, _NT)), and the hub is always (re)created after
     the title screen, i.e. after boot. Replace the global (and the script registry entry) so the button runs
     our wrapper. In the hub (with no free agents pending) our menu REPLACES the game's roster screen: the
     original is not run, the game stays in the hub, so DONE returns to the hub and GAME ROSTER is the way to
     the game's own Roster screen. Anywhere else (or when the runtime cannot tell us the room) the original
     runs first and the menu opens on top, as before. */
  function installRosterButtonHook() {
    if (window.__jaxRosterHook || typeof window._NT !== "function") return false;
    var orig = window._NT;
    var wrapped = function () {
      var room = currentRoomId(), inHub = room === HUB_ROOM;
      var replace = inHub && teamFreeAgentCount() === 0;
      var r;
      if (!replace) r = orig.apply(this, arguments);
      if (inHub && !replace) return r; /* free agents pending: the game wants its Free Agents screen */
      try { setTimeout(function () { openLineup(true); }, 80); } catch (e) {}
      return r;
    };
    wrapped.__jaxRosterHooked = true;
    if (!swapGlobalScript("_NT", orig, wrapped)) return false;
    window.__jaxRosterHook = true;
    return true;
  }
  function bindLineupUI() {
    var ra = document.getElementById("lineup-reset-all");
    if (ra) ra.onclick = lineupResetAll;
    var open = document.getElementById("a-lineup");
    if (open) open.onclick = function (e) { e.preventDefault(); e.stopPropagation(); openLineup(false); };
    var hubBtn = document.getElementById("a-hub");
    if (hubBtn) hubBtn.onclick = function (e) { e.preventDefault(); e.stopPropagation(); if (!jaxGameReady()) return; closeMenu(); hubToggle(); };
    var startBtn = document.getElementById("a-start");
    if (startBtn) startBtn.onclick = function (e) { e.preventDefault(); e.stopPropagation(); if (!jaxGameReady()) return; closeMenu(); startShow(); };
    var gr = document.getElementById("lineup-game-roster");
    if (gr) gr.onclick = function (e) { e.preventDefault(); e.stopPropagation(); lineupGoToGameRoster(); };
    ["jax-lu-x", "jax-lu-done", "jax-lu-dimmer"].forEach(function (id) {
      var b = document.getElementById(id); if (b) b.onclick = function (e) { e.preventDefault(); e.stopPropagation(); closeLineup(); };
    });
    if (!window.__jaxLineupKeys) {
      window.__jaxLineupKeys = true;
      document.addEventListener("keydown", function (e) {
        var el = document.getElementById("jax-lu");
        if (el && el.classList.contains("open") && (e.key === "Escape" || e.keyCode === 27)) { e.preventDefault(); closeLineup(); }
      });
    }
    renderLineup();
  }


  /* Player-speed patch (from the original project; it was appended to the game bundle there and
     never ran because of a stray identifier before it). Wraps the runtime's per-frame step. */
  function installSpeedPatch() {
    if (window.__jaxSpeedPatch || typeof window._ya6 !== "function") return;
    window.__jaxSpeedPatch = true;
    window.__jaxFrame = 0;
    function mult() {
      try {
        var m = Number(window.JaxMods && window.JaxMods.playerSpeedMult);
        if (!isFinite(m) || m <= 1) return 1;
        return Math.min(m, 3);
      } catch (e) { return 1; }
    }
    var origStep = window._ya6;
    window._ya6 = function () {
      window.__jaxFrame = (window.__jaxFrame + 1) | 0;
      fpsFrames++;
      if (!bootHidden) hideBootWhenReady();
      var r = origStep.apply(this, arguments);
      try {
        var m = mult();
        if (m > 1) {
          var holderId = getBallHolder();
          if (holderId !== null) {
            eachFieldPlayer(function (inst) {
              if (!inst || inst._Ex1 === undefined || inst._4r === 1) return;
              if (!(inst._K71 === true || inst._K71 === 1)) return;
              if (!(inst.id === holderId || inst === holderId)) return;
              if (inst._jaxBoostedFrame === window.__jaxFrame) return;
              inst._jaxBoostedFrame = window.__jaxFrame;
              inst._Ex1 = inst._Ex1 * (1 + (m - 1) * 0.85);
              if (inst._V1 !== undefined && inst._V1 > 0) {
                var cap = 7 + m * 3.5;
                if (inst._V1 < cap) inst._V1 = Math.min(inst._V1 * (1 + (m - 1) * 0.08), cap);
              }
            });
          }
        }
      } catch (e) {}
      return r;
    };
  }

  var SAVE_KEYS = ["RetroBowl.0.savedata.ini", "RetroBowlModded.0.savedata.ini"];
  var panel = document.getElementById("jax-panel");
  var openBtn = document.getElementById("jax-open");
  var dimmer = document.getElementById("jax-dimmer");
  var exportBox = document.getElementById("jax-export");
  var exportName = document.getElementById("export-name");
  var statusEl = document.getElementById("jax-status");
  var MOD_SETTINGS_KEY = "jax_gameplay_mods";
  var PROFILES_KEY = "rb_mod_profiles";
  var SNAPSHOTS_KEY = "rb_save_snapshots";

  var gameplayMods = (window.JaxMods = {});
  MOD_CATEGORIES.forEach(function (cat) {
    cat.mods.forEach(function (m) { gameplayMods[m.id] = m.type === "range" ? m.def : false; });
  });

  var frozenClock = null;
  var playerObjectIds = null;
  var stiffArmCooldown = 0;
  var uiState = 0;

  /* Status line = hook state + live FPS (frames counted in the per-frame step wrapper). */
  var statusBase = "", fpsFrames = 0, fpsText = "";
  var modsSaved = true; /* the last localStorage write of the mod settings went through */
  /* The roster cap the game is really running with, so a slider that did not stick is visible. */
  function capText() {
    var n = window.__jaxKeyPlayerCap; if (!n) return "";
    var t = "CAP " + n;
    if (window.__jaxKeyPlayerCapApplied === false) t += " (PATCH FAILED)";
    else if (window.__jaxKeyPlayerCapApplied === "unsupported") t += " (NOT IN THIS BUILD)";
    if (!modsSaved) t += " NOT SAVED";
    return "  ·  " + t;
  }
  function paintStatus() { if (statusEl) statusEl.textContent = statusBase + capText() + (fpsText ? "  ·  " + fpsText : ""); }
  function setStatus(text) {
    statusBase = text || (typeof window._Qm === "function" ? "HOOKS: ACTIVE" : "HOOKS: NOT DETECTED");
    paintStatus();
  }
  window.setInterval(function () {
    var fps = fpsFrames; fpsFrames = 0; window.__jaxFPS = fps;
    if (fps > 0) { fpsText = fps + " FPS"; paintStatus(); }
  }, 1000);

  try {
    var savedGameplayMods = JSON.parse(localStorage.getItem(MOD_SETTINGS_KEY) || "{}");
    Object.keys(gameplayMods).forEach(function (name) {
      if (typeof savedGameplayMods[name] === "boolean" || typeof savedGameplayMods[name] === "number") {
        gameplayMods[name] = savedGameplayMods[name];
      }
    });
    if (typeof gameplayMods.playerSpeedMult === "number") {
      gameplayMods.playerSpeedMult = Math.max(1, Math.min(gameplayMods.playerSpeedMult, 3));
    } else {
      gameplayMods.playerSpeedMult = 1;
    }
  } catch (err) {
    gameplayMods.playerSpeedMult = 1;
    modsSaved = false; /* storage unreadable here: settings will not survive a reload, so say so */
  }

  function saveGameplayMods() {
    try { localStorage.setItem(MOD_SETTINGS_KEY, JSON.stringify(gameplayMods)); modsSaved = true; }
    catch (e) { modsSaved = false; } /* storage blocked (private mode / embedded preview): keep the value in memory, say so */
    paintStatus();
  }

  function isTypingBox(el) {
    if (!el || !el.tagName) return false;
    var tag = el.tagName.toUpperCase();
    if (tag === "TEXTAREA") return true;
    if (tag !== "INPUT") return false;
    var type = (el.type || "text").toLowerCase();
    return type === "text" || type === "number" || type === "search" || type === "tel" || type === "url" || type === "password" || type === "";
  }

  function eachList(list, fn) {
    if (!list) return;
    if (typeof list.forEach === "function") {
      list.forEach(fn);
      return;
    }
    for (var key in list) {
      if (!Object.prototype.hasOwnProperty.call(list, key)) continue;
      fn(list[key], key);
    }
  }

  /* ------------------------------------------------------------------ *
   *  Game hooks (from the original project)
   * ------------------------------------------------------------------ */
  function findPlayerObjectIds() {
    if (playerObjectIds && playerObjectIds.length) return playerObjectIds;
    var ids = [];
    if (typeof window._Qm !== "function") return ids;
    for (var id = 0; id < 140; id++) {
      var list;
      try { list = window._Qm(id); } catch (err) { continue; }
      if (!list) continue;
      var hit = false;
      eachList(list, function (inst) {
        if (hit || !inst) return;
        if (inst._4r !== undefined && (inst._Ex1 !== undefined || inst._V1 !== undefined)) hit = true;
      });
      if (hit) ids.push(id);
    }
    if (ids.length) playerObjectIds = ids;
    return ids;
  }

  function eachFieldPlayer(fn) {
    if (typeof window._Qm !== "function") return;
    findPlayerObjectIds().forEach(function (id) {
      var list;
      try { list = window._Qm(id); } catch (err) { return; }
      eachList(list, function (inst) {
        if (inst && inst._4r !== undefined) fn(inst);
      });
    });
  }

  function getBallHolder() {
    try {
      if (window.global && window.global._Rw !== undefined) {
        var balls = window._Qm(window.global._Rw);
        var holder = null;
        eachList(balls, function (b) {
          if (!holder && b && b._X_ !== undefined && b._X_ !== null && b._X_ !== -4) holder = b._X_;
        });
        return holder;
      }
    } catch (err) {}
    return null;
  }

  function getInstanceById(id) {
    if (id === null || id === undefined || id === -4) return null;
    var found = null;
    eachFieldPlayer(function (inst) {
      if (found) return;
      if (inst.id === id || inst === id) found = inst;
    });
    if (found) return found;
    if (typeof id === "object" && id && id._4r !== undefined) return id;
    return null;
  }

  function dist2(a, b) {
    var dx = (a.x || 0) - (b.x || 0);
    var dy = (a.y || 0) - (b.y || 0);
    return dx * dx + dy * dy;
  }

  function applyAutoStiffArm() {
    if (!gameplayMods.autoStiffArm) return;
    if (stiffArmCooldown > 0) { stiffArmCooldown -= 1; return; }
    var holderId = getBallHolder();
    if (holderId === null) return;
    var carrier = getInstanceById(holderId);
    if (!carrier || carrier._K71 === false || carrier._K71 === 0) return;
    carrier._Gx1 = 2;
    if (carrier._Rx1 !== undefined) carrier._Rx1 = 2;
    var near = [];
    eachFieldPlayer(function (player) {
      if (!player || player === carrier) return;
      if (player._K71 === true || player._K71 === 1) return;
      if (player._Lu1 || player._uv1) return;
      if (dist2(carrier, player) < 900) near.push(player);
    });
    if (!near.length) return;
    near.sort(function (a, b) { return dist2(carrier, a) - dist2(carrier, b); });
    var target = near[0];
    carrier._Gx1 = 2;
    carrier._vv1 = target.id !== undefined ? target.id : target;
    try {
      if (typeof target.y === "number" && typeof carrier.y === "number") target._Sb = carrier.y < target.y ? 2.2 : -2.2;
      if (typeof target.x === "number" && typeof carrier.x === "number") {
        var push = carrier.x < target.x ? 3.5 : -3.5;
        target.x = target.x + push;
        if (target._Rb !== undefined) target._Rb = push * 0.6;
      }
    } catch (err) {}
    stiffArmCooldown = 8;
  }

  function forceClockFrozen(match) {
    if (!match) return;
    if (!frozenClock) {
      frozenClock = { minutes: match._yt1, seconds: match._zt1, quarter: match._rV };
    }
    match._yt1 = frozenClock.minutes;
    match._zt1 = frozenClock.seconds;
    if (match._EF1 !== undefined) match._EF1 = 0;
    if (match._gE1 !== undefined) match._gE1 = frozenClock.minutes * 60 + frozenClock.seconds;
    if (match._iE1 !== undefined) match._iE1 = frozenClock.minutes * 60 + frozenClock.seconds;
  }

  function installGameplayHooks() {
    var originalDropBall = window._2w1;
    if (typeof originalDropBall === "function" && !originalDropBall.__jaxHooked) {
      window._2w1 = function () {
        if (gameplayMods.noFumbles) return;
        return originalDropBall.apply(this, arguments);
      };
      window._2w1.__jaxHooked = true;
    }
    var originalInjuryCheck = window._iI1;
    if (typeof originalInjuryCheck === "function" && !originalInjuryCheck.__jaxHooked) {
      window._iI1 = function () {
        if (gameplayMods.noInjuries) return 0;
        return originalInjuryCheck.apply(this, arguments);
      };
      window._iI1.__jaxHooked = true;
    }
    var originalSubtractTime = window._pG1;
    if (typeof originalSubtractTime === "function" && !originalSubtractTime.__jaxHooked) {
      window._pG1 = function () {
        if (gameplayMods.freezeClock) { forceClockFrozen(arguments[0] || activeMatch()); return; }
        return originalSubtractTime.apply(this, arguments);
      };
      window._pG1.__jaxHooked = true;
    }
    var originalTimeAccum = window._nE1;
    if (typeof originalTimeAccum === "function" && !originalTimeAccum.__jaxHooked) {
      window._nE1 = function () {
        if (gameplayMods.freezeClock) { forceClockFrozen(arguments[0] || activeMatch()); return; }
        return originalTimeAccum.apply(this, arguments);
      };
      window._nE1.__jaxHooked = true;
    }
    var originalApplyTime = window._xG1;
    if (typeof originalApplyTime === "function" && !originalApplyTime.__jaxHooked) {
      window._xG1 = function () {
        if (gameplayMods.freezeClock) { forceClockFrozen(activeMatch()); return; }
        return originalApplyTime.apply(this, arguments);
      };
      window._xG1.__jaxHooked = true;
    }
    var originalTackle = window._KA1;
    if (typeof originalTackle === "function" && !originalTackle.__jaxHooked) {
      window._KA1 = function () {
        if (gameplayMods.noTackles) return;
        if (gameplayMods.autoStiffArm && arguments[0]) {
          var self = arguments[0];
          if (self && (self._K71 === true || self._K71 === 1)) {
            self._Gx1 = 2;
            if (self._Rx1 !== undefined) self._Rx1 = 2;
          }
        }
        return originalTackle.apply(this, arguments);
      };
      window._KA1.__jaxHooked = true;
    }
    var originalCatch = window._tv1;
    if (typeof originalCatch === "function" && !originalCatch.__jaxHooked) {
      window._tv1 = function (_dm, _em) {
        if (gameplayMods.noInterceptions && _dm && !_dm._K71) return 0;
        return originalCatch.apply(this, arguments);
      };
      window._tv1.__jaxHooked = true;
    }
    var originalAim = window._rs1;
    if (typeof originalAim === "function" && !originalAim.__jaxHooked) {
      window._rs1 = function () {
        if (!gameplayMods.infiniteQBThrowRange || typeof window.min !== "function") {
          return originalAim.apply(this, arguments);
        }
        var nativeMin = window.min;
        window.min = function (first, second) {
          if (second === 100 && first > 100) return first;
          return nativeMin.apply(this, arguments);
        };
        try { return originalAim.apply(this, arguments); }
        finally { window.min = nativeMin; }
      };
      window._rs1.__jaxHooked = true;
    }
    var originalKick = window._Mt1;
    if (typeof originalKick === "function" && !originalKick.__jaxHooked) {
      window._Mt1 = function () {
        if (gameplayMods.fieldGoalAimbot && arguments[0]) {
          arguments[0]._Rt1 = 55;
          arguments[0]._es1 = 300;
        }
        return originalKick.apply(this, arguments);
      };
      window._Mt1.__jaxHooked = true;
    }
  }

  function applyMatchControls() {
    if (typeof window._Qm !== "function") return;
    try {
      installGameplayHooks();
      var matches = window._Qm(99);
      eachList(matches, function (match) {
        if (!match || match._yt1 === undefined || match._zt1 === undefined || match._Oo === undefined) return;
        if (gameplayMods.freezeClock) forceClockFrozen(match);
        else frozenClock = null;
        if (gameplayMods.unlimitedDowns && match._Oo >= 4 && match._Oo < 6) match._Oo = 1;
      });
      if (gameplayMods.infiniteStamina) {
        eachFieldPlayer(function (player) {
          if (player._Fx1 !== undefined) player._Fx1 = 10;
          if (player._4q && typeof window._yn === "function") {
            try { window._yn(player._4q, "stamina", 10); } catch (err) {}
          }
        });
      }
      if (gameplayMods.autoStiffArm) {
        eachFieldPlayer(function (player) {
          if (player && (player._K71 === true || player._K71 === 1)) {
            if (player._Gx1 !== undefined && player._Gx1 < 2) player._Gx1 = 2;
            if (player._Rx1 !== undefined) player._Rx1 = 2;
          }
        });
        applyAutoStiffArm();
      }
      try {
        eachFieldPlayer(function (player) {
          if (!player || !player._4q) return;
          if (!(player._K71 === true || player._K71 === 1)) return;
          if (player._jaxBaseSpeed !== undefined && typeof window._yn === "function") {
            try {
              window._yn(player._4q, "speed", player._jaxBaseSpeed);
              if (player._jaxBaseMax !== undefined) window._yn(player._4q, "max_speed", player._jaxBaseMax);
            } catch (e) {}
            delete player._jaxBaseSpeed;
            delete player._jaxBaseMax;
          }
        });
      } catch (e) {}
    } catch (err) {}
  }

  installGameplayHooks();
  window.setInterval(applyMatchControls, 33);

  function activeController() {
    if (typeof window._Qm !== "function") return null;
    var controllers = window._Qm(98);
    if (!controllers) return null;
    if (controllers.length) return controllers[0];
    for (var key in controllers) {
      if (Object.prototype.hasOwnProperty.call(controllers, key)) return controllers[key];
    }
    return null;
  }

  function activeMatch() {
    if (typeof window._Qm !== "function") return null;
    var matches = window._Qm(99);
    var match = null;
    if (matches && matches.length) match = matches[0];
    else eachList(matches, function (item) { if (!match) match = item; });
    if (!match || match._yt1 === undefined || match._zt1 === undefined || match._Oo === undefined) return null;
    return match;
  }

  function setGamePaused(paused) {
    if (typeof window._625 === "boolean") window._625 = paused;
  }

  function openMenu() {
    uiState = 2;
    sdRefresh();
    panel.classList.add("open");
    dimmer.classList.add("visible");
    openBtn.classList.add("hidden");
    setGamePaused(true);
    syncValues();
    renderProfiles();
    renderSnapshots();
    setStatus();
    jaxEmit("menuOpen");
  }

  function closeMenu() {
    panel.classList.remove("open");
    dimmer.classList.remove("visible");
    openBtn.classList.add("hidden");
    uiState = 1;
    setGamePaused(false);
    jaxEmit("menuClose");
  }

  function cycleSlashUI() {
    var lu = document.getElementById("jax-lu");
    if (lu && lu.classList.contains("open")) { closeLineup(); return; }
    if (uiState === 0) {
      openBtn.classList.add("hidden");
      panel.classList.remove("open");
      dimmer.classList.remove("visible");
      setGamePaused(false);
      uiState = 1;
    } else if (uiState === 1) {
      openBtn.classList.add("hidden");
      panel.classList.add("open");
      dimmer.classList.add("visible");
      setGamePaused(true);
      uiState = 2;
    } else {
      panel.classList.remove("open");
      dimmer.classList.remove("visible");
      openBtn.classList.remove("hidden");
      setGamePaused(false);
      uiState = 0;
    }
  }

  /* ------------------------------------------------------------------ *
   *  Save string helpers (GameMaker INI-style save in localStorage)
   * ------------------------------------------------------------------ */
  function findSaveKey() {
    var i, k, v, n;
    for (i = 0; i < SAVE_KEYS.length; i++) {
      v = localStorage.getItem(SAVE_KEYS[i]);
      if (v && v.length > 50) return SAVE_KEYS[i];
    }
    for (n = 0; n < localStorage.length; n++) {
      k = localStorage.key(n);
      if (k && /savedata/i.test(k)) {
        v = localStorage.getItem(k);
        if (v && v.indexOf("coach_credit") !== -1) return k;
      }
    }
    return SAVE_KEYS[0];
  }

  function getSave() { return localStorage.getItem(findSaveKey()) || ""; }
  function setSave(s) { localStorage.setItem(findSaveKey(), s); }

  function getField(name, fallback) {
    var match = getSave().match(new RegExp(name + '=["\\\']([^"\\\']*)["\\\']'));
    return match ? match[1] : fallback;
  }

  function rosterRecordCount(save) {
    var matches = save.match(/roster_[0-9]+="[^"\r\n]*"/g);
    return matches ? matches.length : 0;
  }

  function replaceField(s, name, value) {
    var re = new RegExp(name + '="[^"]*"', "g");
    if (re.test(s)) return s.replace(re, name + '="' + value + '"');
    re = new RegExp(name + "='[^']*'", "g");
    if (re.test(s)) return s.replace(re, name + '="' + value + '"');
    if (s.indexOf("[savegame]") !== -1) return s.replace("[savegame]", "[savegame]\r\n" + name + '="' + value + '"');
    return s + "\r\n" + name + '="' + value + '"\r\n';
  }

  function setField(name, value) {
    var s = getSave();
    if (!s) { alert("No save yet. Start a career first."); return false; }
    setSave(replaceField(s, name, value));
    return true;
  }

  function notifyRefresh() { alert("Changes will show on refresh."); }
  function val(id) { return document.getElementById(id).value.replace(/[^0-9.\-eE+]/g, ""); }
  function add(id, delta) {
    var el = document.getElementById(id);
    var n = parseFloat(el.value);
    if (isNaN(n)) n = 0;
    el.value = String(n + delta);
  }

  function syncValues() {
    var save = getSave();
    document.getElementById("v-credits").value = getField("coach_credit", "0");
    document.getElementById("v-salary").value = getField("salary_cap", "150");
    document.getElementById("v-fans").value = getField("fans", "30");
    document.getElementById("v-roster").value = String(Math.min(parseInt(getField("roster", "0"), 10) || 0, rosterRecordCount(save)));
    document.getElementById("v-draft").value = getField("draft_picks_0", "0");
    document.getElementById("v-fac").value = getField("facility_stadium", "1");
    var speedEl = document.getElementById("v-speed");
    if (speedEl) {
      speedEl.value = gameplayMods.playerSpeedMult;
      document.getElementById("v-speed-label").textContent = Number(gameplayMods.playerSpeedMult).toFixed(1) + "x";
    }
    var capEl = document.getElementById("v-keyPlayerCap"); /* always show the value the game is running with */
    if (capEl) {
      capEl.value = gameplayMods.keyPlayerCap;
      var capOut = document.getElementById("v-keyPlayerCap-label"); if (capOut) capOut.textContent = gameplayMods.keyPlayerCap + " PLAYERS";
    }
    paintStatus();
  }

  function clearGameDialogs(controller) {
    [46, 38, 47, 4].forEach(function (objectId) {
      if (typeof window._wz === "function") window._wz(controller, objectId);
    });
  }

  function maxTeamMorale() {
    if (typeof window._Qm !== "function" || typeof window._1n !== "function" || typeof window._4n !== "function" || typeof window._yn !== "function") return;
    try {
      eachList(window._Qm(98), function (team) {
        if (!team) return;
        [team._Ln, team._Pz].forEach(function (roster) {
          if (roster === undefined || roster === null) return;
          for (var index = 0; index < window._1n(roster); index++) {
            var player = window._4n(roster, index);
            if (player !== undefined && player !== null) window._yn(player, "attitude", 100);
          }
        });
      });
    } catch (err) {}
  }

  /* ------------------------------------------------------------------ *
   *  OPEN MOD PLATFORM - window.Jax
   *  Every /mods/*.js (listed into index.html by scripts/serve.js) is loaded after this file
   *  and registers itself:   Jax.register({ id, name, version, description, init(api) { ... } })
   *  The same API powers the CUSTOM CODE box at the bottom of this menu. Docs: mods/README.md
   * ------------------------------------------------------------------ */
  var JAX_VERSION = "1.0";
  var jaxMods = [], jaxSections = [], jaxListeners = {}, jaxLogs = [], jaxReady = false, jaxReadyCbs = [], jaxReadyTimer = null;
  var jaxGlobalByScript = {};
  function jaxLog(id, msg) {
    jaxLogs.push({ id: id, msg: String(msg), at: Date.now() });
    if (jaxLogs.length > 40) jaxLogs.shift();
    try { console.log("[Jax][" + id + "] " + msg); } catch (e) {}
  }
  function jaxEmit(ev, data) {
    (jaxListeners[ev] || []).slice().forEach(function (cb) {
      try { cb(data); } catch (e) { jaxLog("events", "'" + ev + "' listener error: " + (e && e.message)); }
    });
  }
  /* The engine builds its object pool (_GW2) and its script globals when it starts: that is "ready". */
  function jaxGameReady() {
    return !!(window._GW2 && typeof window._GW2._1Z2 === "function" && typeof window._Jm === "function");
  }
  function jaxWhenReady(cb) {
    if (jaxReady) { try { cb(); } catch (e) { jaxLog("events", "ready listener error: " + (e && e.message)); } return; }
    jaxReadyCbs.push(cb);
    if (jaxReadyTimer) return;
    jaxReadyTimer = window.setInterval(function () {
      if (!jaxGameReady()) return;
      window.clearInterval(jaxReadyTimer); jaxReadyTimer = null; jaxReady = true;
      var cbs = jaxReadyCbs; jaxReadyCbs = [];
      cbs.forEach(function (fn) { try { fn(); } catch (e) { jaxLog("events", "ready listener error: " + (e && e.message)); } });
      jaxEmit("ready");
    }, 150);
  }
  function jaxTeam() {
    var list; try { list = window._Qm(92); } catch (e) { return null; }
    if (!list) return null;
    var found = null;
    eachList(list, function (t) { if (!found && t && t._sp !== undefined && t._sp !== null) found = t; });
    return found;
  }
  function jaxRoster() { var t = jaxTeam(); return t ? t._sp : null; }
  function jaxRosterSize() { /* a ds_list id of 0 is a valid list: test for null, not falsiness */
    var r = jaxRoster(); if (r === null || r === undefined) return 0;
    try { return window._1n(r) || 0; } catch (e) { return 0; }
  }
  function jaxRoom() { try { return (window._Vo && typeof window._Vo._jx === "function") ? window._Vo._jx() : -1; } catch (e) { return -1; } }
  /* Find a game function by its GML script name ("s_get_team_offense") or its internal name ("_L_"). */
  function jaxResolve(name) {
    var W = window._W;
    if (W && W._qx2 && W._rx2 && typeof name === "string" && name.charAt(0) !== "_") {
      var full = "gml_Script_" + name;
      for (var i = 0; i < W._qx2.length; i++) if (W._qx2[i] === full) return W._rx2[i];
      return null;
    }
    return (typeof window[name] === "function") ? window[name] : null;
  }
  function jaxGlobalName(fn) {
    if (fn && fn.__jaxGlobalName) return fn.__jaxGlobalName;
    var m = /^\s*function\s+([A-Za-z_$][\w$]*)\s*\(/.exec(Function.prototype.toString.call(fn));
    return m ? m[1] : null;
  }
  /* Wrap a game function. wrapper(original) returns the replacement (anything else = leave it alone).
     The replacement is bound to the original's global name - every caller in the game resolves that
     name through the window at call time - and to the runtime's script-registry entry. */
  function jaxPatch(name, wrapper) {
    var orig = jaxResolve(name);
    if (!orig) { jaxLog("patch", "unknown function: " + name); return null; }
    var g = jaxGlobalName(orig) || (typeof name === "string" && name.charAt(0) === "_" ? name : null) || jaxGlobalByScript[name] || null;
    if (g) jaxGlobalByScript[name] = g;
    var fn; try { fn = wrapper(orig); } catch (e) { jaxLog("patch", "wrapper for " + name + " threw: " + (e && e.message)); return null; }
    if (typeof fn !== "function") return null;
    fn.__jaxWrapped = orig; if (g) fn.__jaxGlobalName = g;
    var W = window._W, reg = W && W._rx2;
    if (reg) {
      if (typeof name === "string" && name.charAt(0) !== "_" && W._qx2) {
        for (var i = 0; i < W._qx2.length; i++) if (W._qx2[i] === "gml_Script_" + name) reg[i] = fn;
      } else {
        for (var j = 0; j < reg.length; j++) if (reg[j] === orig) reg[j] = fn;
      }
    }
    if (g) { try { window[g] = fn; } catch (e) { jaxLog("patch", "could not rebind global " + g); } }
    return fn;
  }
  function jaxSettings(id) {
    var key = "jax_mod_" + id;
    function all() { try { return JSON.parse(localStorage.getItem(key) || "{}") || {}; } catch (e) { return {}; } }
    return {
      get: function (k, d) { var o = all(); return Object.prototype.hasOwnProperty.call(o, k) ? o[k] : d; },
      set: function (k, v) { var o = all(); o[k] = v; try { localStorage.setItem(key, JSON.stringify(o)); } catch (e) {} return v; },
      all: all
    };
  }
  function jaxEl(tag, css, text) {
    var e = document.createElement(tag);
    if (css) e.style.cssText = css;
    if (text !== undefined && text !== null) e.textContent = text;
    return e;
  }
  var jaxGame = {
    ready: jaxGameReady, team: jaxTeam, roster: jaxRoster, rosterSize: jaxRosterSize, room: jaxRoom,
    isMyTeam: function (teamMap) {
      var me = jaxTeam();
      try { return !!(me && teamMap !== undefined && teamMap !== null && window._5n(teamMap, "uid") === me._Er); } catch (e) { return false; }
    },
    cap: function () { return gameplayMods.keyPlayerCap; },
    /* roster edits: append / remove a player record (the same list calls the game's own roster code makes) */
    addToRoster: function (p) { var r = jaxRoster(); if (r === null || r === undefined) return false; try { window._Or(r, p); return true; } catch (e) { return false; } },
    removeFromRoster: function (p) {
      var r = jaxRoster(); if (r === null || r === undefined) return false;
      try { var idx = window._Vu(r, p); if (idx < 0) return false; window._QA(r, idx); return true; } catch (e) { return false; }
    },
    players: function () {
      var r = jaxRoster(), out = [];
      if (r === null || r === undefined) return out; /* a ds_list id of 0 is a valid list */
      for (var i = 0, n = gmLen(r); i < n; i++) out.push(gmGet(r, i));
      return out;
    }
  };
  function jaxApi(id) {
    return {
      id: id, version: JAX_VERSION,
      /* events: "ready" (engine started), "menuOpen", "menuClose", "capChange", "rosterOpen" */
      on: function (ev, cb) { (jaxListeners[ev] = jaxListeners[ev] || []).push(cb); if (ev === "ready") jaxWhenReady(cb); return this; },
      whenReady: jaxWhenReady,
      settings: jaxSettings(id),
      patchFunction: jaxPatch,
      /* fn(name) returns the game function (patched or original) so a mod can call it:
         api.fn("s_create_player")(team, null, 1, 0, 5, 5)  (pos 1 = QB, age 0 = random, level 5) */
      fn: function (name) { return jaxResolve(name); },
      scriptSource: function (name) { var f = jaxResolve(name); return f ? Function.prototype.toString.call(f) : null; },
      evalFunction: function (src) { return (0, eval)("(" + src + ")"); },
      bindGlobal: function (name, fn) { try { window[name] = fn; } catch (e) {} return fn; },
      addSection: function (sec) { sec = sec || {}; sec.__mod = id; jaxSections.push(sec); renderCustomSections(); return sec; },
      /* in-game UI: a full screen (title + DONE) and single buttons, glued to the game canvas */
      menu: function (opts) { return jaxAddMenu(id, opts); },
      openMenu: jaxOpenScreen, closeMenu: jaxCloseScreen, closeAllMenus: function () { jaxScreenOrder.slice().forEach(jaxCloseScreen); },
      button: function (opts) { return jaxAddButton(id, opts); },
      /* controls that render themselves in the mod's menu box (api.addSection() with no render) */
      toggle: function (key, label, def, onChange) {
        var c = jaxCtl(id, key); c.type = "toggle"; c.label = label; c.def = !!def; c.onChange = onChange;
        return function () { return !!jaxCtlValue(id, key, !!def); };
      },
      number: function (key, label, options, def, onChange) {
        var c = jaxCtl(id, key); c.type = "select"; c.label = label; c.options = options; c.def = def; c.onChange = onChange;
        return function () { return jaxCtlValue(id, key, def); };
      },
      action: function (label, onClick) { var c = jaxCtl(id, "action:" + label); c.type = "action"; c.label = label; c.onClick = onClick; },
      value: function (key, def) { return jaxCtlValue(id, key, def); },
      /* mechanics helpers */
      get: pget, set: pset, playerName: jaxPlayerName, positionName: function (pos) { return cgOf(Number(pos)); },
      match: activeMatch, fieldPlayers: function () { var out = []; eachFieldPlayer(function (p) { out.push(p); }); return out; }, ballHolder: getBallHolder,
      every: jaxEvery, before: jaxBefore, after: jaxAfter,
      /* data packs, styles, settings */
      data: jaxDataApi, addStyle: function (css) { jaxAddStyle(id, css); },
      exportSettings: jaxExportSettings, importSettings: jaxImportSettings,
      rerenderMenu: function () { renderMods(); },
      log: function (msg) { jaxLog(id, msg); },
      el: jaxEl,
      game: jaxGame
    };
  }
  function jaxRegister(mod) {
    if (!mod || !mod.id) { jaxLog("register", "a mod needs an id"); return null; }
    for (var i = 0; i < jaxMods.length; i++) if (jaxMods[i].id === mod.id) return null;
    var entry = { id: String(mod.id), name: mod.name || String(mod.id), version: String(mod.version || "0"), description: mod.description || "", error: null,
      author: mod.author || "", file: window.JAX_CURRENT_MOD || "" };
    jaxMods.push(entry);
    var api = jaxApi(entry.id);
    try {
      if (typeof mod.init === "function") { var r = mod.init(api); if (typeof r === "function") api.on("ready", r); }
    } catch (e) { entry.error = (e && e.message) || String(e); jaxLog(entry.id, "init error: " + entry.error); }
    jaxLog(entry.id, "registered " + entry.name + " v" + entry.version);
    renderCustomSections();
    return api;
  }
  /* Runs a snippet with Jax and api in scope (the CUSTOM CODE box). Returns the snippet's return value. */
  function jaxRunCode(src) {
    var fn = new Function("Jax", "api", src);
    return fn(window.Jax, jaxApi("custom"));
  }
  function JaxSkipped() { return (window.JAX_MODS_SKIPPED || []).slice(); }
  function copyText(text, msg) {
    try { if (navigator.clipboard && navigator.clipboard.writeText) { navigator.clipboard.writeText(text); alert(msg); return; } } catch (e) {}
    try { window.prompt("Copy this:", text); } catch (e) { alert(msg); }
  }
  function renderCustomSections() {
    var host = document.getElementById("jax-mods"); if (!host) return;
    var old = host.querySelector("[data-jax-custom]");
    if (old && old.parentNode) old.parentNode.removeChild(old);
    var wrap = jaxEl("div"); wrap.setAttribute("data-jax-custom", "1");
    var box = jaxEl("div"); box.className = "mod-category";
    box.appendChild(jaxEl("h2", "", "CUSTOM MODS (" + jaxMods.length + " LOADED)"));
    if (!jaxMods.length) {
      box.appendChild(jaxEl("div", "font-size:8px;line-height:1.7;color:#cfe0ff",
        "Drop a .js file into the mods/ folder of the game and reload - or paste code below. Docs: mods/README.md"));
    }
    function modRow(file, title, text, color, toggleOn) {
      var row = jaxEl("div", "font-size:8px;line-height:1.6;margin:0 0 6px;color:#fff");
      var b = jaxEl("button", "font-size:7px;padding:3px 6px;margin-right:6px;background:#0b1a4a;color:#fff;border:2px solid #fff;border-radius:4px;cursor:pointer", toggleOn ? "ON" : "OFF");
      b.type = "button"; b.tabIndex = -1; b.title = toggleOn ? "Switch this mod off (reloads the page)" : "Switch this mod on (reloads the page)";
      b.style.opacity = toggleOn ? "1" : ".55";
      b.onclick = function (e) { e.preventDefault(); e.stopPropagation(); jaxSetModEnabled(file, !toggleOn); window.location.reload(); };
      row.appendChild(b);
      row.appendChild(jaxEl("span", "color:#fff", title + "  "));
      row.appendChild(jaxEl("span", color, text));
      box.appendChild(row);
    }
    jaxMods.forEach(function (m) {
      modRow(m.file || (m.id + ".js"), m.name + " v" + m.version + (m.author ? " by " + m.author : ""), m.error ? "ERROR: " + m.error : ("- " + m.description),
        m.error ? "color:#ff9f9f" : "color:#cfe0ff", true);
    });
    JaxSkipped().forEach(function (file) { modRow(file, file, "- switched off", "color:#9fb3e6", false); });
    if (jaxMods.length || JaxSkipped().length) {
      var tools = jaxEl("div", "display:flex;gap:6px;margin:2px 0 6px");
      function tool(txt, title, fn) { var b = jaxEl("button", "flex:1", txt); b.type = "button"; b.className = "sq"; b.tabIndex = -1; b.title = title; b.onclick = function (e) { e.preventDefault(); e.stopPropagation(); fn(); }; return b; }
      tools.appendChild(tool("SETTINGS OUT", "Copy every mod's settings as JSON", function () { copyText(jaxExportSettings(), "MOD SETTINGS COPIED"); }));
      tools.appendChild(tool("SETTINGS IN", "Paste mod settings JSON", function () {
        var txt = window.prompt("Paste the mod settings JSON:"); if (!txt) return;
        var n = jaxImportSettings(txt); if (n) window.location.reload(); else alert("Nothing to import in that text.");
      }));
      box.appendChild(tools);
    }
    wrap.appendChild(box);
    jaxSections.forEach(function (sec) {
      var b = jaxEl("div"); b.className = "mod-category"; b.setAttribute("data-jax-mod", sec.__mod);
      var owner = null; jaxMods.forEach(function (m) { if (m.id === sec.__mod) owner = m; });
      b.appendChild(jaxEl("h2", "", String(sec.title || (owner && owner.name) || sec.__mod).toUpperCase()));
      try { if (sec.render) { sec.render(b, jaxApi(sec.__mod)); if ((jaxSectionsControls(sec.__mod) || []).length) { var sep = jaxEl("div", "height:2px;background:rgba(255,255,255,.3);margin:10px 0 8px"); b.appendChild(sep); renderJaxControls(b, jaxApi(sec.__mod)); } } else renderJaxControls(b, jaxApi(sec.__mod)); }
      catch (e) { b.appendChild(jaxEl("div", "font-size:8px;color:#ff9f9f", "render error: " + (e && e.message))); }
      wrap.appendChild(b);
    });
    var cb = jaxEl("div"); cb.className = "mod-category";
    cb.appendChild(jaxEl("h2", "", "CUSTOM CODE"));
    cb.appendChild(jaxEl("div", "font-size:7px;line-height:1.7;color:#cfe0ff;margin:-4px 0 6px", "JavaScript with Jax and api in scope. Saved and run again on every load."));
    var ta = jaxEl("textarea"); ta.id = "jax-custom-code"; ta.spellcheck = false; ta.tabIndex = -1;
    try { ta.value = localStorage.getItem("jax_custom_code") || ""; } catch (e) {}
    ta.oninput = function () { try { localStorage.setItem("jax_custom_code", ta.value); } catch (e) {} };
    cb.appendChild(ta);
    var btns = jaxEl("div", "display:flex;gap:6px;margin-top:6px");
    var out = jaxEl("pre", "font-size:8px;line-height:1.6;white-space:pre-wrap;color:#9fe3ff;margin:8px 0 0", "");
    function mkBtn(txt, fn) {
      var b = jaxEl("button", "flex:1;margin-top:0", txt); b.type = "button"; b.className = "sq"; b.tabIndex = -1;
      b.onclick = function (e) { e.preventDefault(); e.stopPropagation(); fn(); };
      return b;
    }
    btns.appendChild(mkBtn("RUN", function () {
      try { var v = jaxRunCode(ta.value); out.textContent = "OK" + (v === undefined ? "" : ": " + String(v)); }
      catch (e) { out.textContent = "ERROR: " + (e && e.message); }
    }));
    btns.appendChild(mkBtn("SAVE", function () {
      try { localStorage.setItem("jax_custom_code", ta.value); out.textContent = "SAVED"; } catch (e) { out.textContent = "NOT SAVED: " + (e && e.message); }
    }));
    btns.appendChild(mkBtn("CLEAR", function () {
      ta.value = ""; try { localStorage.removeItem("jax_custom_code"); } catch (e) {} out.textContent = "CLEARED";
    }));
    cb.appendChild(btns); cb.appendChild(out);
    wrap.appendChild(cb);
    host.appendChild(wrap);
  }
  /* ---- in-game screens & buttons for mods: glued to the game canvas rect, skinned from the game's own
     atlas (like the lineup screen), sized in --u units (one 960x540 game pixel), so they follow the game's
     fit / fullscreen. api.menu({...}) is a full screen with a title and a DONE button; api.button({...}) is a
     single game-style button at a position of your choice (default: the hub, right edge). ---- */
  var jaxScreens = {}, jaxScreenOrder = [], jaxButtons = {}, jaxLayer = null, jaxLayerSkin = false, jaxLayerTimer = null, jaxControls = {}, jaxControlValues = {};
  function jaxGameRect() {
    var c = document.getElementById("canvas"), r = c && c.getBoundingClientRect ? c.getBoundingClientRect() : null;
    if (!r || !r.width || !r.height) r = { left: 0, top: 0, width: window.innerWidth || 960, height: window.innerHeight || 540 };
    return r;
  }
  function jaxLayerEl() {
    if (jaxLayer) return jaxLayer;
    jaxLayer = jaxEl("div"); jaxLayer.id = "jax-game-layer";
    document.body.appendChild(jaxLayer);
    return jaxLayer;
  }
  function jaxScreenOpen() { return jaxScreenOrder.length > 0; }
  function jaxAnyMenuOpen() {
    var lu = document.getElementById("jax-lu");
    return jaxScreenOpen() || !!(lu && lu.classList.contains("open")) || !!(panel && panel.classList.contains("open")) || !!startShown;
  }
  /* places the layer on the canvas rect, applies the skin once the atlas pages are in, shows/hides buttons */
  function syncJaxLayer() {
    var layer = jaxLayer; if (!layer) return;
    var r = jaxGameRect();
    layer.style.left = r.left + "px"; layer.style.top = r.top + "px"; layer.style.width = r.width + "px"; layer.style.height = r.height + "px";
    layer.style.setProperty("--u", (r.height / 540) + "px");
    if (!jaxLayerSkin) { applyGameSkin(layer); if (skinCss) jaxLayerSkin = true; }
    var room = jaxRoom(), busy = jaxAnyMenuOpen();
    Object.keys(jaxButtons).forEach(function (id) {
      var b = jaxButtons[id]; if (!b.el) return;
      var vis = false;
      try { vis = !busy && !!b.show(room); } catch (e) { vis = false; }
      b.el.style.display = vis ? "flex" : "none";
    });
  }
  function jaxStartLayerLoop() {
    if (jaxLayerTimer) return;
    jaxLayerTimer = window.setInterval(function () { try { syncJaxLayer(); } catch (e) {} }, 200);
  }
  function jaxGbtn(label, css) {
    var b = jaxEl("button", css || "", label); b.type = "button"; b.className = "jax-gbtn"; b.tabIndex = -1;
    b.onclick = function (e) { e.preventDefault(); e.stopPropagation(); };
    return b;
  }
  function jaxOpenScreen(id) {
    var s = jaxScreens[id]; if (!s) return false;
    if (s.el.classList.contains("open")) return true;
    s.el.classList.add("open");
    if (jaxScreenOrder.indexOf(id) < 0) jaxScreenOrder.push(id);
    setGamePaused(true);
    try { s.render(s.body, jaxApi(s.__mod)); } catch (e) { s.body.appendChild(jaxEl("div", "color:#ff9f9f", "render error: " + (e && e.message))); }
    jaxEmit("screenOpen", id);
    return true;
  }
  function jaxCloseScreen(id) {
    var s = jaxScreens[id]; if (!s || !s.el.classList.contains("open")) return false;
    s.el.classList.remove("open");
    jaxScreenOrder = jaxScreenOrder.filter(function (x) { return x !== id; });
    if (!jaxAnyMenuOpen()) setGamePaused(false);
    try { if (typeof s.onClose === "function") s.onClose(); } catch (e) { jaxLog(s.__mod, "onClose error: " + (e && e.message)); }
    jaxEmit("screenClose", id);
    return true;
  }
  function jaxBuildScreen(s) {
    var el = jaxEl("div"); el.className = "jax-screen"; el.id = "jax-screen-" + s.id;
    var head = jaxEl("div", "", null); head.className = "jax-head";
    var title = jaxEl("span", "", String(s.title || s.id).toUpperCase()); title.className = "jax-title"; head.appendChild(title);
    var body = jaxEl("div"); body.className = "jax-body";
    var foot = jaxEl("div"); foot.className = "jax-foot";
    var hint = jaxEl("div", "", s.hint || ""); hint.className = "jax-hint";
    var done = jaxGbtn(s.doneLabel || "DONE"); done.onclick = function (e) { e.preventDefault(); e.stopPropagation(); jaxCloseScreen(s.id); };
    foot.appendChild(hint); foot.appendChild(done);
    el.appendChild(head); el.appendChild(body); el.appendChild(foot);
    jaxLayerEl().appendChild(el);
    s.el = el; s.body = body; s.hintEl = hint;
  }
  function jaxBuildButton(b) {
    var u = function (n) { return "calc(var(--u) * " + n + ")"; };
    var pos = b.pos || { x: 806, y: 236, w: 142, h: 46 };
    b.el = jaxGbtn(b.label, "left:" + u(pos.x) + ";top:" + u(pos.y) + ";width:" + u(pos.w) + ";height:" + u(pos.h) + ";font-size:" + u(pos.fs || 13));
    b.el.onclick = function (e) { e.preventDefault(); e.stopPropagation(); try { b.onClick(); } catch (err) { jaxLog(b.__mod, "button '" + b.id + "' error: " + (err && err.message)); } };
    jaxLayerEl().appendChild(b.el);
  }
  /* controls (toggle / number / select / action) render themselves in the mod's menu box */
  function jaxCtl(mod, key) { jaxControls[mod] = jaxControls[mod] || []; var c = { mod: mod, key: key }; jaxControls[mod].push(c); return c; }
  function jaxSectionsControls(mod) { return jaxControls[mod] || []; }
  function jaxCtlValue(mod, key, def) {
    jaxControlValues[mod] = jaxControlValues[mod] || {};
    if (!(key in jaxControlValues[mod])) jaxControlValues[mod][key] = jaxSettings(mod).get(key, def);
    return jaxControlValues[mod][key];
  }
  function renderJaxControls(box, api) {
    (jaxControls[api.id] || []).forEach(function (c) {
      if (c.type === "action") {
        var b = jaxEl("button", "width:100%;margin:0 0 8px", c.label); b.type = "button"; b.className = "fullbtn"; b.tabIndex = -1;
        b.onclick = function (e) { e.preventDefault(); e.stopPropagation(); try { c.onClick(); } catch (err) { api.log("action error: " + (err && err.message)); } };
        box.appendChild(b); return;
      }
      var row = jaxEl("div", "display:flex;align-items:center;gap:9px;margin:0 0 10px;font-size:9px;line-height:1.45");
      if (c.type === "toggle") {
        var chk = jaxEl("input"); chk.type = "checkbox"; chk.tabIndex = -1; chk.checked = !!jaxCtlValue(api.id, c.key, c.def);
        chk.onchange = function () { jaxControlValues[api.id][c.key] = chk.checked; api.settings.set(c.key, chk.checked); if (c.onChange) c.onChange(chk.checked); api.rerenderMenu(); };
        row.appendChild(chk); row.appendChild(document.createTextNode(c.label));
      } else {
        var sel = jaxEl("select"); sel.tabIndex = -1; sel.style.cssText = "font-size:9px;background:#0b1a4a;color:#fff;border:2px solid #fff;border-radius:4px;padding:2px";
        c.options.forEach(function (o) { var op = jaxEl("option", "", String(o)); op.value = String(o); sel.appendChild(op); });
        sel.value = String(jaxCtlValue(api.id, c.key, c.def));
        sel.onchange = function () { var v = Number(sel.value); jaxControlValues[api.id][c.key] = v; api.settings.set(c.key, v); if (c.onChange) c.onChange(v); api.rerenderMenu(); };
        row.appendChild(sel); row.appendChild(document.createTextNode(c.label));
      }
      box.appendChild(row);
    });
  }
  /* mechanics helpers: before/after wrappers around patchFunction */
  function jaxBefore(name, fn) {
    return jaxPatch(name, function (orig) {
      return function () {
        var r = fn.apply(this, arguments);
        if (r !== undefined) return r; /* a before-hook that returns a value replaces the call */
        return orig.apply(this, arguments);
      };
    });
  }
  function jaxAfter(name, fn) {
    return jaxPatch(name, function (orig) {
      return function () { return fn.call(this, orig.apply(this, arguments), arguments); };
    });
  }
  function jaxEvery(ms, fn) {
    var id = window.setInterval(function () { try { fn(); } catch (e) { window.clearInterval(id); jaxLog("events", "every(" + ms + ") stopped after error: " + (e && e.message)); } }, ms);
    return function () { window.clearInterval(id); };
  }
  function jaxPlayerName(p) { var a = pget(p, "fname"), b = pget(p, "lname"); return ((a || "?") + " " + (b || "")).trim(); }

  function jaxAddMenu(modId, opts) {
    opts = opts || {};
    var id = String(opts.id || ("menu" + (Object.keys(jaxScreens).length + 1)));
    if (jaxScreens[id]) return jaxScreens[id].api;
    var s = { id: id, __mod: modId, title: opts.title || id, hint: opts.hint || "", doneLabel: opts.doneLabel || "DONE", render: opts.render, onClose: opts.onClose };
    jaxScreens[id] = s; jaxBuildScreen(s);
    s.api = {
      id: id, el: s.el, body: s.body,
      open: function () { jaxStartLayerLoop(); return jaxOpenScreen(id); },
      close: function () { return jaxCloseScreen(id); },
      isOpen: function () { return s.el.classList.contains("open"); },
      hint: function (t) { s.hintEl.textContent = t || ""; },
      rerender: function () { if (s.el.classList.contains("open")) { s.body.innerHTML = ""; try { s.render(s.body, jaxApi(s.__mod)); } catch (e) { s.body.appendChild(jaxEl("div", "color:#ff9f9f", "render error: " + (e && e.message))); } } }
    };
    return s.api;
  }
  function jaxAddButton(modId, opts) {
    opts = opts || {};
    var id = String(opts.id || ("btn" + (Object.keys(jaxButtons).length + 1)));
    if (jaxButtons[id]) return jaxButtons[id].api;
    var b = { id: id, __mod: modId, label: opts.label || id, pos: opts.pos, onClick: opts.onClick, show: opts.show || function (room) { return room === 14; } };
    jaxButtons[id] = b; jaxBuildButton(b); jaxStartLayerLoop(); syncJaxLayer();
    b.api = { el: b.el, setLabel: function (t) { b.el.textContent = t; }, show: function (f) { b.show = f; } };
    return b.api;
  }
  document.addEventListener("keydown", function (e) { if (e.key === "Escape" && jaxScreenOrder.length) { jaxCloseScreen(jaxScreenOrder[jaxScreenOrder.length - 1]); } });
  /* ================================================================== *
   *  HUB / START SCREEN (rm_home = room 14)
   *  A redesigned main screen drawn over the game's own hub: big game-style buttons that run the SAME click
   *  scripts the hub's buttons use (through the live button instances, so highlights / disabled states and the
   *  game's Continue -> Draft logic still apply), plus the hub's own info (record, week, fans, morale, offense,
   *  defense, relationships, QB condition, division standings, ticker) re-presented in the game's art style.
   *  Glued to the canvas rect like the lineup screen, follows fit / fullscreen, closes when the game leaves
   *  the hub. Jax.hub.open()/close()/toggle(); key H toggles it (CLOSE shows the game's own hub).          */
  /* ================================================================== */
  /* opt-in: the start screen is the default; the hub overlay is only shown when switched on (key H / mod menu) */
  function hubSetting() { try { return localStorage.getItem("jax_hub_screen") === "1"; } catch (e) { return false; } }
  var hubEl = null, hubOpen = false, hubRaf = 0, hubInfo = null, hubDismissed = !hubSetting();
  function hubStr(key) { try { var s = window._Wm(null, null, key); return typeof s === "string" ? s.replace(/#/g, " ") : ""; } catch (e) { return ""; } }
  function hubInst(id) { try { return window._Jm(null, null, id); } catch (e) { return null; } }
  /* run the hub's own button: the same path as a real click (mouse release -> _pm(self, other, self._9n)) */
  function hubClick(btnId) {
    var b = hubInst(btnId);
    if (!b || b._dn) return false; /* greyed out in the game */
    var fn = b._9n;
    if (fn === undefined || fn === null || fn === -4) return false;
    try { window._pm(b, null, fn); } catch (e) { jaxLog("hub", "button " + btnId + " error: " + (e && e.message)); return false; }
    return true;
  }
  function hubRoom() { return jaxRoom() === HUB_ROOM; }
  /* a game message box (news, dilemma, draft prompt: obj_messagebox = object 73, created in the room's PopUps
     layer on top of the hub) must stay clickable, so the start screen steps aside while one is up */
  function hubMessageBoxUp() {
    try {
      var pool = window._Qm(73); if (!pool) return false;
      for (var k in pool) { if (Object.prototype.hasOwnProperty.call(pool, k) && pool[k] && pool[k]._g2 !== false) return true; }
    } catch (e) {}
    return false;
  }
  function hubShouldShow() { return hubRoom() && !jaxAnyMenuOpen() && !hubDismissed && !hubMessageBoxUp(); }
  /* the hub's live info, read the way the hub's own objects read it */
  function hubRead() {
    var t = jaxTeam(); if (!t) return null;
    var team = t._7q || null;
    var get = function (m, k) { try { var v = window._5n(m, k); return v === undefined ? null : v; } catch (e) { return null; } };
    var name = get(team, "name") || "YOUR TEAM", tla = get(team, "tla") || "";
    var wins = Number(get(team, "wins") || 0), losses = Number(get(team, "losses") || 0), ties = Number(get(team, "ties") || 0);
    var rec = wins + "-" + losses + (ties > 0 ? "-" + ties : "");
    var week = Number(t._Hq || 1), weeks = Number(t._v91 || 18);
    var year = ""; try { year = String(window._6q(null, null, true)); } catch (e) { year = "YEAR " + (t._bq || 1); }
    var contBtn = hubInst(100227), cont = contBtn && typeof contBtn._Vm === "string" && contBtn._Vm ? contBtn._Vm : hubStr("ui_Continue");
    /* the hub's own meters: fans = inst[92]._nO, team = s_get_morale(), coach = inst[92]._Nr (each shown as n%) */
    var fans = 0, coach = 0;
    try { fans = Math.round(Number(t._nO) || 0); } catch (e) {}
    try { coach = Math.round(Number(t._Nr) || 0); } catch (e) {}
    var morale = 0; try { morale = Math.round(Number(window._HT(null, null)) || 0); } catch (e) {}
    var off = 0, def = 0; try { off = Math.round(Number(window._L_(null, null, team))); def = Math.round(Number(window._I_(null, null, team))); } catch (e) {}
    var cond = null; try { if (Number(t._so) !== 0 && typeof window._Pv === "function") { var c = Number(window._Pv(null, null)); cond = isFinite(c) ? Math.round(c * 100) : null; } } catch (e) {}
    var credit = typeof t._on === "string" ? t._on : "";
    var standings = [];
    try {
      var list = t._CC, n = Number(window._1n(list)) || 0;
      for (var i = 0; i < n; i++) {
        var m = window._4n(list, i); if (!m) continue;
        if (get(m, "division") !== get(team, "division") || get(m, "conference") !== get(team, "conference")) continue;
        standings.push({ name: get(m, "name") || "", tla: get(m, "tla") || "", wins: Number(get(m, "wins") || 0), losses: Number(get(m, "losses") || 0), ties: Number(get(m, "ties") || 0), uid: get(m, "uid") });
      }
      standings.sort(function (a, b) { return (b.wins + b.ties * 0.5) / Math.max(1, b.wins + b.losses + b.ties) - (a.wins + a.ties * 0.5) / Math.max(1, a.wins + a.losses + a.ties); });
    } catch (e) {}
    var ticker = ""; try { var tk = hubInst(100233); ticker = tk && typeof tk._Vm === "string" ? tk._Vm : ""; } catch (e) {}
    return { team: team, name: name, tla: tla, wins: wins, losses: losses, ties: ties, rec: rec, week: week, weeks: weeks, year: year, cont: cont, fans: fans, morale: morale, coach: coach, off: off, def: def, cond: cond, credit: credit, standings: standings, ticker: ticker, uid: get(team, "uid") };
  }
  function hubMeter(box, label, val, max, colour) {
    var row = jaxEl("div"); row.className = "jax-hrow";
    var lab = jaxEl("span", "", label); lab.className = "jax-hlab"; row.appendChild(lab);
    var track = jaxEl("div"); track.className = "jax-hmeter";
    var fill = jaxEl("div"); fill.className = "jax-hfill"; fill.style.width = Math.max(0, Math.min(100, (val / max) * 100)) + "%"; if (colour) fill.style.background = colour;
    track.appendChild(fill); row.appendChild(track);
    var v = jaxEl("span", "", String(Math.round(val))); v.className = "jax-hval"; row.appendChild(v);
    box.appendChild(row);
  }
  function hubRender() {
    if (!hubEl) return;
    var info = hubInfo = hubRead();
    var root = hubEl;
    var title = root.querySelector(".jax-hub-title"), sub = root.querySelector(".jax-hub-sub"), panels = root.querySelector(".jax-hub-panels");
    var side = root.querySelector(".jax-hub-side"), tick = root.querySelector(".jax-hub-tick");
    if (!info) { if (title) title.textContent = "RETRO BOWL"; if (sub) sub.textContent = ""; if (panels) panels.innerHTML = ""; if (side) side.innerHTML = ""; return; }
    if (title) title.textContent = info.name.toUpperCase();
    if (sub) {
      var parts = [info.year, info.week > info.weeks ? "PLAYOFFS" : (hubStr("ui_Week").toUpperCase() + " " + info.week + " / " + info.weeks), hubStr("ui_Record").toUpperCase() + " " + info.rec];
      sub.textContent = parts.join("   ·   ");
    }
    if (panels) {
      panels.innerHTML = "";
      var box = jaxEl("div"); box.className = "jax-box";
      var cap = jaxEl("div", "", hubStr("ui_Team").toUpperCase()); cap.className = "jax-hcap"; box.appendChild(cap);
      hubMeter(box, hubStr("ui_Fans").toUpperCase(), info.fans, 100, "#ffe14d");
      hubMeter(box, hubStr("ui_Morale").toUpperCase(), info.morale, 100, "#9fe3ff");
      hubMeter(box, hubStr("ui_Offense").toUpperCase(), info.off, 10, "#8aff8a");
      hubMeter(box, hubStr("ui_Defense").toUpperCase(), info.def, 10, "#ff8a8a");
      panels.appendChild(box);
      var box2 = jaxEl("div"); box2.className = "jax-box";
      var cap2 = jaxEl("div", "", hubStr("ui_Relationships").toUpperCase()); cap2.className = "jax-hcap"; box2.appendChild(cap2);
      hubMeter(box2, hubStr("ui_Coach").toUpperCase(), info.coach, 100, "#ffb3d9");
      if (info.cond !== null) hubMeter(box2, "QB " + hubStr("ui_Condition").toUpperCase(), info.cond, 100, "#8aff8a");
      else box2.appendChild(jaxEl("div", "color:#cfe0ff;font-size:calc(var(--u) * 8);margin:0 0 calc(var(--u) * 8)", "NO QB YET"));
      if (info.credit) box2.appendChild(jaxEl("div", "color:#ffe14d;font-size:calc(var(--u) * 7);line-height:1.5", info.credit));
      panels.appendChild(box2);
    }
    if (side) {
      side.innerHTML = "";
      var cap3 = jaxEl("div", "", hubStr("ui_Division").toUpperCase()); cap3.className = "jax-hcap"; side.appendChild(cap3);
      if (!info.standings.length) side.appendChild(jaxEl("div", "color:#cfe0ff", "NO STANDINGS YET"));
      info.standings.forEach(function (s) {
        var row = jaxEl("div"); row.className = "jax-hstand";
        row.appendChild(jaxEl("span", "flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap", s.name));
        row.appendChild(jaxEl("span", "width:calc(var(--u) * 44);text-align:right", s.wins + "-" + s.losses + (s.ties ? "-" + s.ties : "")));
        if (String(s.uid) === String(info.uid)) row.classList.add("me");
        side.appendChild(row);
      });
    }
    if (tick) tick.textContent = info.ticker || "";
    var cb = root.querySelector("[data-hub='continue']"); if (cb) cb.textContent = info.cont || "CONTINUE";
    /* grey the same buttons the game greys (ROSTER before a game exists, etc.) */
    [[100227, "continue"], [100231, "roster"], [100225, "front"], [100232, "hof"]].forEach(function (p) {
      var el = root.querySelector("[data-hub='" + p[1] + "']"); var b = hubInst(p[0]);
      if (el && b && b._dn === true) el.classList.add("off"); else if (el) el.classList.remove("off");
    });
  }
  var HUB_BUTTONS = [
    { id: "continue", btn: 100227, label: "CONTINUE", big: true },
    { id: "roster", btn: 100231, label: "ROSTER" },
    { id: "front", btn: 100225, label: "FRONT OFFICE" },
    { id: "hof", btn: 100232, label: "HALL OF FAME" },
    { id: "league", btn: 100230, label: "LEAGUE" },
    { id: "options", btn: 100228, label: "OPTIONS" },
    { id: "achievements", btn: 100213, label: "ACHIEVEMENTS" }
  ];
  function hubBuild() {
    if (hubEl) return hubEl;
    var el = jaxEl("div"); el.id = "jax-hub"; el.setAttribute("role", "dialog"); el.setAttribute("aria-label", "Main menu");
    el.innerHTML = '<div class="jax-hub-top"><div class="jax-hub-title">RETRO BOWL</div><div class="jax-hub-sub"></div></div>' +
      '<div class="jax-hub-mid"><div class="jax-hub-btns"></div><div class="jax-hub-panels"></div><div class="jax-hub-side"></div></div>' +
      '<div class="jax-hub-foot"><div class="jax-hub-tick"></div><button class="jax-gbtn jax-hub-close" type="button" tabindex="-1">CLOSE</button></div>';
    var btns = el.querySelector(".jax-hub-btns");
    HUB_BUTTONS.forEach(function (d) {
      var b = jaxEl("button", "", d.label); b.type = "button"; b.className = "jax-gbtn jax-hub-btn" + (d.big ? " big" : ""); b.setAttribute("data-hub", d.id); b.tabIndex = -1;
      b.onclick = function (e) { e.preventDefault(); e.stopPropagation(); hubClick(d.btn); };
      btns.appendChild(b);
    });
    var mods = jaxEl("button", "", "MOD MENU"); mods.type = "button"; mods.className = "jax-gbtn jax-hub-btn mods"; mods.tabIndex = -1;
    mods.onclick = function (e) { e.preventDefault(); e.stopPropagation(); openMenu(); };
    btns.appendChild(mods);
    var close = el.querySelector(".jax-hub-close");
    close.onclick = function (e) { e.preventDefault(); e.stopPropagation(); hubClose(); };
    jaxLayerEl().appendChild(el); hubEl = el; return el;
  }
  function hubSync() {
    var el = hubEl || hubBuild();
    var show = hubShouldShow();
    if (el.classList.contains("open") !== show) { el.classList.toggle("open", show); if (show) hubRender(); }
    if (!show) { hubOpen = false; return; }
    hubOpen = true;
    var now = Date.now(); if (!hubSync.last || now - hubSync.last > 250) { hubSync.last = now; hubRender(); }
  }
  function hubLoop() { hubSync(); hubRaf = window.requestAnimationFrame ? window.requestAnimationFrame(hubLoop) : window.setTimeout(hubLoop, 120); }
  function hubStart() { jaxStartLayerLoop(); if (hubRaf) return; hubRaf = 1; hubLoop(); } /* the layer loop keeps #jax-game-layer on the canvas rect */
  function hubSetSetting(on) { hubDismissed = !on; try { if (on) localStorage.setItem("jax_hub_screen", "1"); else localStorage.removeItem("jax_hub_screen"); } catch (e) {} }
  function hubOpenMenu(force) { if (force) hubSetSetting(true); hubStart(); hubSync(); }
  function hubClose() { hubSetSetting(false); hubSync(); }
  function hubToggle() { if (hubShouldShow() && !hubDismissed) hubClose(); else hubOpenMenu(true); }
  jaxWhenReady(function () { hubBuild(); hubStart(); });
  (jaxListeners.roomChange = jaxListeners.roomChange || []).push(function (d) { hubSync(); });
  document.addEventListener("keydown", function (e) {
    if (e.key !== "h" && e.key !== "H") return;
    if (document.activeElement && /INPUT|TEXTAREA/.test(document.activeElement.tagName)) return;
    if (!hubRoom()) return;
    e.preventDefault(); hubToggle();
  });
  /* when another in-game layer opens on top (LINEUP, a mod screen, the mod panel) the hub hides like every layer */
  var hubAnyPrev = false;
  window.setInterval(function () { var a = jaxAnyMenuOpen(); if (a !== hubAnyPrev) { hubAnyPrev = a; hubSync(); } }, 200);

  /* ================================================================== *
   *  START SCREEN (boot / title screen)
   *  Shown once the engine is ready, over the game's own title room: CONTINUE, LOAD SAVE FILE (any Retro Bowl
   *  save: raw [savegame] INI, .ini, or the mod menu's JSON export), LOAD MOD FILE (.js; kept in localStorage
   *  under jax_file_mods and re-run on every start, remove it here), and a STARTUP toggle. The game's own
   *  title screen (tap to play) is behind it; CONTINUE just gets out of the way.                      */
  /* ================================================================== */
  var FILE_MODS_KEY = "jax_file_mods";
  function fileModsAll() {
    try { var a = JSON.parse(localStorage.getItem(FILE_MODS_KEY) || "[]"); return Array.isArray(a) ? a : []; } catch (e) { return []; }
  }
  function fileModsSave(list) { try { localStorage.setItem(FILE_MODS_KEY, JSON.stringify(list)); return true; } catch (e) { return false; } }
  /* run one stored mod file; returns "" or the error text. Mods call Jax.register(...) themselves. */
  function fileModRun(fm) {
    try {
      var fn = new Function("Jax", "api", fm.src);
      fn(window.Jax, jaxApi("file:" + fm.name));
      return "";
    } catch (e) { jaxLog("file-mods", fm.name + " error: " + (e && e.message)); return String((e && e.message) || e); }
  }
  function fileModsRunAll() {
    var list = fileModsAll(), errors = {};
    list.forEach(function (fm) { if (fm && fm.on !== false) { var err = fileModRun(fm); if (err) errors[fm.name] = err; } });
    return errors;
  }
  function fileModAdd(name, src) {
    var list = fileModsAll().filter(function (f) { return f.name !== name; });
    list.push({ name: name, src: String(src || ""), on: true, added: Date.now() });
    if (!fileModsSave(list)) return { ok: false, error: "NOT SAVED (browser storage full?)" };
    var err = fileModRun(list[list.length - 1]);
    return { ok: !err, error: err || "" };
  }
  function fileModRemove(name) { fileModsSave(fileModsAll().filter(function (f) { return f.name !== name; })); }
  var startEl = null, startShown = false, startErrors = {}, startPending = {};
  var RB = window.RBDesktop || null; /* the desktop app bridge (desktop/preload.js); null in a browser */
  function startSetting() { try { return localStorage.getItem("jax_start_screen") !== "0"; } catch (e) { return true; } }
  function startSetSetting(on) { try { if (on) localStorage.removeItem("jax_start_screen"); else localStorage.setItem("jax_start_screen", "0"); } catch (e) {} }
  function startSkippedOnce() { try { if (sessionStorage.getItem("jax_start_skip") === "1") { sessionStorage.removeItem("jax_start_skip"); return true; } } catch (e) {} return false; }
  function startBuild() {
    if (startEl) return startEl;
    var el = jaxEl("div"); el.id = "jax-start"; el.setAttribute("role", "dialog"); el.setAttribute("aria-label", "Start");
    el.innerHTML =
      '<canvas class="jax-start-bg" width="480" height="270"></canvas>' +
      '<div class="jax-start-in">' +
        '<div class="jax-start-title">RETROBALL</div>' +
        '<div class="jax-start-sub">MODDED · START SCREEN</div>' +
        '<div class="jax-start-btns">' +
          '<button class="jax-start-btn big" type="button" data-start="play" tabindex="-1">CONTINUE</button>' +
          '<button class="jax-start-btn" type="button" data-start="loadsave" tabindex="-1">LOAD SAVE FILE</button>' +
          '<button class="jax-start-btn" type="button" data-start="loadmod" tabindex="-1">LOAD MOD FILE</button>' +
        '</div>' +
        '<div class="jax-start-col">' +
          '<div class="jax-start-cap">SAVE</div><div class="jax-start-save" data-start="saveinfo"></div>' +
          '<label class="jax-start-chk"><input type="checkbox" data-start="startup" tabindex="-1"> SHOW THIS SCREEN AT STARTUP</label>' +
          '<div class="jax-start-cap" data-start="pccap" style="display:none">SAVE FILES ON THIS PC</div>' +
          '<div class="jax-start-pc" data-start="pcsaves" style="display:none"></div>' +
          '<div class="jax-start-copyrow" data-start="copyrow" style="display:none"><input data-start="copyname" maxlength="60" placeholder="NAME FOR A COPY" tabindex="-1" spellcheck="false"><button type="button" data-start="copybtn" tabindex="-1" class="jax-start-load">SAVE A COPY</button></div>' +
          '<div class="jax-start-cap">MODS</div><div class="jax-start-mods" data-start="mods"></div>' +
        '</div>' +
      '</div>' +
      '<div class="jax-start-hint">ENTER = CONTINUE · THE GAME\'S OWN TITLE SCREEN IS BEHIND THIS ONE</div>' +
      '<input type="file" data-start="savefile" accept=".ini,.txt,.json,.save,text/plain,application/json" style="display:none">' +
      '<input type="file" data-start="modfile" accept=".js,.txt,text/javascript,application/javascript" style="display:none">';
    jaxLayerEl().appendChild(el); startEl = el;
    el.querySelector('[data-start="play"]').onclick = function (e) { e.preventDefault(); e.stopPropagation(); startHide(); };
    el.querySelector('[data-start="loadsave"]').onclick = function (e) { e.preventDefault(); e.stopPropagation(); el.querySelector('[data-start="savefile"]').click(); };
    el.querySelector('[data-start="loadmod"]').onclick = function (e) { e.preventDefault(); e.stopPropagation(); el.querySelector('[data-start="modfile"]').click(); };
    el.querySelector('[data-start="savefile"]').onchange = function (e) {
      var f = e.target.files && e.target.files[0]; e.target.value = ""; if (!f) return;
      var r = new FileReader();
      r.onload = function () {
        var text = textFromSave(String(r.result || ""));
        if (!text) { startErrors["save"] = "EMPTY FILE"; startRender(); return; }
        if (!looksLikeSave(text)) { startErrors["save"] = "NOT A RETRO BOWL SAVE (EXPECTED [SAVEGAME] INI OR A JSON EXPORT)"; startRender(); return; }
        try { sessionStorage.setItem("jax_start_skip", "1"); } catch (err) {}
        injectSave(text);
      };
      r.readAsText(f);
    };
    el.querySelector('[data-start="modfile"]').onchange = function (e) {
      var f = e.target.files && e.target.files[0]; e.target.value = ""; if (!f) return;
      var r = new FileReader();
      r.onload = function () {
        if (RB) { /* desktop: the file goes into Documents\RETROBALL\Mods, like the built-in mods */
          RB.installMod(f.name, String(r.result || "")).then(function (res) {
            if (res && res.ok) { delete startErrors[f.name]; startPending[res.name] = true; jaxLog("desktop", "mod copied to the Mods folder: " + res.name); }
            else startErrors[f.name] = (res && res.error) || "COULD NOT COPY THE FILE";
            startRender();
          }, function (e) { startErrors[f.name] = "COULD NOT COPY THE FILE"; startRender(); });
          return;
        }
        var res = fileModAdd(f.name, String(r.result || ""));
        if (!res.ok) { startErrors[f.name] = res.error; if (!res.error) startErrors[f.name] = "COULD NOT STORE THE FILE"; }
        else { delete startErrors[f.name]; jaxLog("file-mods", "added " + f.name); }
        startRender();
      };
      r.readAsText(f);
    };
    el.querySelector('[data-start="startup"]').onchange = function (e) { startSetSetting(e.target.checked); };
    var cb = el.querySelector('[data-start="copybtn"]');
    if (cb) cb.onclick = function (e) { e.preventDefault(); e.stopPropagation(); deskCopyFromStart((el.querySelector('[data-start="copyname"]').value || "").trim()); };
    return el;
  }
  function startSaveInfo() {
    var key = findSaveKey(), text = key ? (localStorage.getItem(key) || "") : "";
    if (!text) return { found: false, text: "NO SAVE IN THIS BROWSER - THE GAME STARTS A NEW ONE" };
    var team = (text.match(/(?:^|\r?\n)\s*(?:team_?name|name)\s*=\s*([^\r\n]+)/i) || [])[1];
    var m = text.match(/\[([a-z_0-9]+)\]/i);
    return { found: true, text: "FOUND" + (m && m[1] ? " (" + m[1] + ")" : "") + (team ? " - " + team.trim().toUpperCase() : ""), bytes: text.length };
  }
  function startRender() {
    if (!startEl) return;
    var el = startEl, si = startSaveInfo();
    var play = el.querySelector('[data-start="play"]'); play.textContent = si.found ? "CONTINUE" : "NEW GAME";
    var sv = el.querySelector('[data-start="saveinfo"]');
    sv.textContent = si.text + (startErrors["save"] ? "  ·  " + startErrors["save"] : ""); sv.className = "jax-start-save" + (!si.found || startErrors["save"] ? " warn" : "");
    var mods = el.querySelector('[data-start="mods"]'); mods.innerHTML = "";
    var list = fileModsAll(), files = (window.JAX_MODS || []).slice();
    var box = jaxEl("div"); box.className = "jax-start-mgroup";
    var fileOf = function (u) { return decodeURIComponent(String(u).split("?")[0].replace("/mods/", "")); };
    if (RB) { /* desktop: your Mods folder + the built-in mods; new files load after a restart */
      box.appendChild(jaxEl("div", "", "MODS - YOUR MODS FOLDER + BUILT-IN (" + files.length + ")"));
      if (!files.length) box.appendChild(jaxEl("div", "color:#cfe0ff;font-size:calc(var(--u) * 7);margin:4px 0 0", "NONE"));
      files.forEach(function (u) { box.appendChild(jaxEl("div", "jax-start-mrow", fileOf(u).replace(/\.js$/i, "").toUpperCase())); });
      Object.keys(startPending).forEach(function (n) {
        var row = jaxEl("div"); row.className = "jax-start-mrow";
        row.appendChild(jaxEl("span", "flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:#9fe3ff", n.toUpperCase() + " (RESTART TO LOAD)"));
        var rs = jaxEl("button", "", "RESTART"); rs.type = "button"; rs.tabIndex = -1; rs.className = "jax-start-load";
        rs.onclick = function (e) { e.preventDefault(); e.stopPropagation(); location.reload(); };
        row.appendChild(rs); box.appendChild(row);
      });
      var open = jaxEl("button", "", "OPEN THE MODS FOLDER"); open.type = "button"; open.tabIndex = -1; open.className = "jax-start-load small";
      open.onclick = function (e) { e.preventDefault(); e.stopPropagation(); RB.openFolder("mods"); };
      box.appendChild(open);
      mods.appendChild(box);
      mods.appendChild(jaxEl("div", "color:#cfe0ff;font-size:calc(var(--u) * 7);line-height:1.5", "LOAD MOD FILE COPIES THE .js INTO YOUR MODS FOLDER; RESTART THE GAME TO RUN IT. SWITCH MODS ON / OFF IN THE MOD MENU AS USUAL."));
    } else {
    box.appendChild(jaxEl("div", "", "FROM MODS/ FOLDER (" + files.length + ")"));
    if (!files.length) box.appendChild(jaxEl("div", "color:#cfe0ff;font-size:calc(var(--u) * 7);margin:4px 0 0", "NONE - ADD A .js FILE TO THE MODS/ FOLDER OR LOAD ONE BELOW"));
    files.forEach(function (f) { box.appendChild(jaxEl("div", "jax-start-mrow", String(f).replace(/\.js$/i, "").toUpperCase())); });
    mods.appendChild(box);
    var box2 = jaxEl("div"); box2.className = "jax-start-mgroup";
    box2.appendChild(jaxEl("div", "", "LOADED FROM A FILE (" + list.length + ")"));
    if (!list.length) box2.appendChild(jaxEl("div", "color:#cfe0ff;font-size:calc(var(--u) * 7);margin:4px 0 0", "NONE"));
    list.forEach(function (fm) {
      var row = jaxEl("div"); row.className = "jax-start-mrow";
      var lab = jaxEl("span", "flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap", String(fm.name).toUpperCase() + (fm.on === false ? " (OFF)" : ""));
      if (startErrors[fm.name]) lab.style.color = "#ff9f9f";
      row.appendChild(lab);
      var rm = jaxEl("button", "", "✕"); rm.type = "button"; rm.tabIndex = -1; rm.title = "Remove " + fm.name; rm.className = "jax-start-x";
      rm.onclick = function (e) { e.preventDefault(); e.stopPropagation(); fileModRemove(fm.name); delete startErrors[fm.name]; startRender(); };
      row.appendChild(rm); box2.appendChild(row);
      if (startErrors[fm.name]) box2.appendChild(jaxEl("div", "color:#ff9f9f;font-size:calc(var(--u) * 6);line-height:1.4;margin:0 0 6px", "ERROR: " + startErrors[fm.name] + " - THE MOD IS KEPT BUT DID NOT RUN; FIX OR REMOVE IT"));
    });
    mods.appendChild(box2);
    }
    /* desktop: the save files on the PC */
    ["pccap", "pcsaves", "copyrow"].forEach(function (k) { var e2 = el.querySelector('[data-start="' + k + '"]'); if (e2) e2.style.display = RB ? "" : "none"; });
    if (RB) {
      deskSavesHtml(el.querySelector('[data-start="pcsaves"]'));
      var cn = el.querySelector('[data-start="copyname"]');
      if (startErrors["copy"] !== undefined) { cn.placeholder = startErrors["copy"] || "COPIED INTO THE SAVES FOLDER"; cn.value = ""; }
      if (cn && !cn.__bound) { cn.__bound = true; cn.onkeydown = function (e) { if (e.key === "Enter") { e.preventDefault(); e.stopPropagation(); deskCopyFromStart(cn.value.trim()); } } }
    }
    el.querySelector('[data-start="startup"]').checked = startSetting();
    startPaintBg();
  }
  /* background: the game's own title art (spr_title = sprite 245, 480x270 room-size) when its texture page is in; flat game blue before */
  var startBgDone = false;
  function startPaintBg() {
    if (startBgDone || !startEl) return;
    var c = startEl.querySelector(".jax-start-bg"); if (!c || !c.getContext) return;
    var f = spriteFrame(245, 0), img = f && atlasImage(f.page);
    if (!f || !img) return; /* page still loading: try again on the next render */
    var ctx = c.getContext("2d"); if (!ctx) return;
    try { ctx.clearRect(0, 0, c.width, c.height); blit(ctx, img, f, 1); startBgDone = true; } catch (e) {}
  }
  function startShow() {
    if (startShown) return;
    var el = startBuild(); jaxStartLayerLoop(); syncJaxLayer();
    delete startErrors["save"];
    el.classList.add("open"); startShown = true; startRender();
    var t = window.setInterval(function () { if (!startShown) { window.clearInterval(t); return; } if (!startBgDone) startPaintBg(); }, 500);
  }
  function startHide() { if (!startEl) return; startEl.classList.remove("open"); startShown = false; }
  function startToggle() { if (startShown) startHide(); else startShow(); }
  jaxWhenReady(function () {
    var errs = fileModsRunAll(); /* stored mod files run every start */
    Object.keys(errs).forEach(function (k) { startErrors[k] = errs[k]; });
    startBuild();
    deskInstall();
    if (startSetting() && !startSkippedOnce()) startShow();
  });
  document.addEventListener("keydown", function (e) {
    if (!startShown) return;
    if (e.key === "Enter" || e.key === "Escape") { if (document.activeElement && /INPUT|TEXTAREA/.test(document.activeElement.tagName) && document.activeElement.type !== "checkbox") return; e.preventDefault(); startHide(); }
  });
  /* ================================================================== *
   *  DESKTOP APP (Electron, desktop/): window.RBDesktop is the preload bridge (preload.js). When it exists:
   *  - before the game initialises, an empty browser storage + save files on the PC -> the newest one is
   *    restored (the game then boots straight into that career);
   *  - after every game save (s_savegame) and at least every 15 s when the save text changed: the save is
   *    written to Documents\RETROBALL\Saves (the file you loaded, or "RETROBALL autosave.ini" with a
   *    one-step "previous" backup);
   *  - the start screen lists the save files on the PC (LOAD / ✕) and "SAVE A COPY" writes a named one;
   *  - LOAD MOD FILE copies the .js into Documents\RETROBALL\Mods (restart to load), like the built-in mods;
   *  - the mod menu gets a DESKTOP box (open the folders, save a copy, auto-save on/off).
   *  Without the bridge (plain web) nothing of this is active.                                    */
  /* ================================================================== */
  var deskLastText = null, deskSaveName = "", deskListToken = 0;
  function deskAutosaveOn() { try { return localStorage.getItem("jax_desktop_autosave") !== "0"; } catch (e) { return true; } }
  function deskSetAutosave(on) { try { if (on) localStorage.removeItem("jax_desktop_autosave"); else localStorage.setItem("jax_desktop_autosave", "0"); } catch (e) {} }
  function deskRememberSave(name) { deskSaveName = name || ""; try { if (name) localStorage.setItem("jax_desktop_save", name); else localStorage.removeItem("jax_desktop_save"); } catch (e) {} }
  /* write the current game save to the PC; returns a promise of { ok, name, error } or null */
  function deskAutosaveNow() {
    if (!RB || !deskAutosaveOn()) return null;
    var text = getSave();
    if (!text || text.length < 50) return null;
    if (text === deskLastText) return null;
    deskLastText = text;
    return RB.autosave(deskSaveName, text).then(function (r) { if (r && !r.ok) jaxLog("desktop", "autosave failed: " + (r.error || "?")); return r; }, function (e) { jaxLog("desktop", "autosave error: " + (e && e.message)); return null; });
  }
  /* before GameMaker_Init: no save in this browser but files on the PC -> load the newest (autosave first) */
  function deskRestoreLatest() {
    if (!RB) return Promise.resolve(false);
    var current = getSave();
    if (current && current.length > 50) return Promise.resolve(false);
    return RB.listSaves().then(function (list) {
      var pick = (list || []).filter(function (s) { return !s.backup; })[0]; /* autosave first, then newest */
      if (!pick) return false;
      return RB.readSave(pick.name).then(function (text) {
        if (!text || !looksLikeSave(text)) return false;
        setSave(textFromSave(text)); deskRememberSave(pick.autosave ? "" : pick.name);
        jaxLog("desktop", "restored " + pick.name + " from the Saves folder");
        return true;
      });
    }, function () { return false; });
  }
  function deskInstall() {
    if (window.__jaxDesktopInstalled || !RB) return;
    window.__jaxDesktopInstalled = true;
    try { jaxAfter("s_savegame", function (r) { setTimeout(deskAutosaveNow, 60); return r; }); } catch (e) { jaxLog("desktop", "s_savegame hook: " + (e && e.message)); }
    window.setInterval(deskAutosaveNow, 15000);
    /* mod menu: DESKTOP box */
    var sec = document.getElementById("jax-desktop-sec"); if (sec) sec.style.display = "";
    ["saves", "mods", "data"].forEach(function (which) {
      var b = document.getElementById("d-open-" + which); if (b) b.onclick = function (e) { e.preventDefault(); e.stopPropagation(); RB.openFolder(which); };
    });
    var copy = document.getElementById("d-copy");
    if (copy) copy.onclick = function (e) {
      e.preventDefault(); e.stopPropagation();
      var text = getSave(); if (!text || text.length < 50) { deskMsg("NO GAME SAVE YET"); return; }
      var d = new Date(), pad = function (n) { return (n < 10 ? "0" : "") + n; };
      var name = "RETROBALL " + d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()) + " " + pad(d.getHours()) + "-" + pad(d.getMinutes()) + ".ini";
      RB.saveCopy(name, text).then(function (r) { deskMsg(r && r.ok ? "SAVED: " + r.name : "NOT SAVED: " + ((r && r.error) || "?")); deskLastText = null; });
    };
    var chk = document.getElementById("d-autosave");
    if (chk) { chk.checked = deskAutosaveOn(); chk.onchange = function () { deskSetAutosave(chk.checked); deskMsg(chk.checked ? "AUTO-SAVE ON" : "AUTO-SAVE OFF"); }; }
    var dir = document.getElementById("d-dir");
    if (dir) RB.paths().then(function (p) { dir.textContent = p && p.saves ? p.saves : ""; }, function () {});
  }
  function deskMsg(t) { var m = document.getElementById("d-msg"); if (m) m.textContent = t || ""; }
  /* ---- start screen: the save files on the PC ---- */
  function deskSavesHtml(container) {
    if (!RB || !container) return;
    var token = ++deskListToken;
    container.innerHTML = "";
    container.appendChild(jaxEl("div", "color:#cfe0ff", "LOADING..."));
    RB.listSaves().then(function (list) {
      if (token !== deskListToken) return;
      container.innerHTML = "";
      list = (list || []).filter(function (s) { return !s.backup; });
      if (!list.length) { container.appendChild(jaxEl("div", "color:#cfe0ff", "NO SAVE FILES ON THIS PC YET - THE GAME WRITES ONE AT ITS FIRST SAVE")); return; }
      list.forEach(function (s) {
        var row = jaxEl("div"); row.className = "jax-start-pcrow";
        var lab = jaxEl("span", "flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap", (s.label ? s.label + "  ·  " : "") + s.name);
        lab.title = s.name; row.appendChild(lab);
        var ld = jaxEl("button", "", "LOAD"); ld.type = "button"; ld.tabIndex = -1; ld.className = "jax-start-load";
        ld.onclick = function (e) {
          e.preventDefault(); e.stopPropagation();
          RB.readSave(s.name).then(function (text) {
            if (!text) { startErrors["save"] = "COULD NOT READ " + s.name; startRender(); return; }
            try { sessionStorage.setItem("jax_start_skip", "1"); } catch (err) {}
            setSave(textFromSave(text)); deskRememberSave(s.autosave ? "" : s.name);
            location.reload();
          });
        };
        row.appendChild(ld);
        var rm = jaxEl("button", "", "✕"); rm.type = "button"; rm.tabIndex = -1; rm.className = "jax-start-x"; rm.title = "Delete " + s.name;
        rm.onclick = function (e) {
          e.preventDefault(); e.stopPropagation();
          if (!(window.confirm && window.confirm("Delete " + s.name + " from the Saves folder?"))) return;
          RB.deleteSave(s.name).then(function () { deskSavesHtml(container); });
        };
        row.appendChild(rm);
        container.appendChild(row);
      });
    }, function () { if (token === deskListToken) { container.innerHTML = ""; container.appendChild(jaxEl("div", "color:#ff9f9f", "COULD NOT READ THE SAVES FOLDER")); } });
  }
  function deskCopyFromStart(name) {
    var text = getSave(); if (!text || text.length < 50) return "NO GAME SAVE YET";
    RB.saveCopy(name || "", text).then(function (r) { startErrors["copy"] = r && r.ok ? "" : ("NOT SAVED: " + ((r && r.error) || "?")); startRender(); });
    return null;
  }

  /* ---- data packs: override the game's own text files (Teams.txt, uniforms_*.txt, Schedule17.txt, Names_*.txt,
     Colleges.txt, Language*.txt, ...). The runtime reads every included file through _ja3(name, false)
     (file_text_open_read -> _aA -> _ja3), so answering from Jax.data first swaps the file for the whole game.
     Sources: data/*.txt listed by scripts/serve.js into window.JAX_DATA (fetched before the game starts) and
     mods (Jax.data.set). The game's own saved files (the "save area", e.g. your edited uniforms) still win. ---- */
  var jaxData = {}, jaxDataHooked = false;
  function jaxDataInit() {
    var list = window.JAX_DATA || {}, names = Object.keys(list), pending = names.length;
    window.JAX_DATA_LOADED = pending ? false : true;
    names.forEach(function (name) {
      try {
        var xhr = new XMLHttpRequest(); xhr.open("GET", list[name], true);
        xhr.onreadystatechange = function () {
          if (xhr.readyState !== 4) return;
          if (xhr.status === 200 && typeof xhr.responseText === "string") jaxData[name] = xhr.responseText;
          else jaxLog("data", "could not load " + list[name] + " (" + xhr.status + ")");
          pending--; if (!pending) window.JAX_DATA_LOADED = true;
        };
        xhr.onerror = function () { pending--; if (!pending) window.JAX_DATA_LOADED = true; };
        xhr.send();
      } catch (e) { pending--; if (!pending) window.JAX_DATA_LOADED = true; }
    });
    window.setTimeout(function () { window.JAX_DATA_LOADED = true; }, 6000); /* never block the game for a data file */
  }
  function jaxInstallDataHook() {
    if (jaxDataHooked || typeof window._ja3 !== "function") return false;
    var orig = window._ja3;
    window._ja3 = function (name, fromSaveArea) {
      if (fromSaveArea === false && Object.prototype.hasOwnProperty.call(jaxData, name)) return jaxData[name];
      return orig.apply(this, arguments);
    };
    window._ja3.__jaxHooked = true; jaxDataHooked = true;
    return true;
  }
  var jaxDataApi = {
    get: function (name) { return jaxData[name]; },
    set: function (name, text) { jaxData[name] = String(text); return jaxDataApi; },
    remove: function (name) { delete jaxData[name]; return jaxDataApi; },
    list: function () { return Object.keys(jaxData); },
    installed: function () { return jaxDataHooked; }
  };
  /* ---- mods manager: which mod files are switched off (persisted by file name; the page loader skips them) ---- */
  function jaxDisabledMods() { try { return JSON.parse(localStorage.getItem("jax_disabled_mods") || "[]") || []; } catch (e) { return []; } }
  function jaxSetModEnabled(file, on) {
    var list = jaxDisabledMods().filter(function (f) { return f !== file; });
    if (!on) list.push(file);
    try { localStorage.setItem("jax_disabled_mods", JSON.stringify(list)); } catch (e) {}
    return on;
  }
  /* ---- room watcher: roomChange / matchStart / matchEnd for mods ---- */
  var jaxLastRoom = null, jaxRoomTimer = window.setInterval(function () {
    var room = jaxRoom(); if (room === jaxLastRoom) return;
    var prev = jaxLastRoom; jaxLastRoom = room;
    jaxEmit("roomChange", { room: room, prev: prev });
    if (prev === null) return;
    if (room === 17) jaxEmit("matchStart", { room: room });
    else if (prev === 17) jaxEmit("matchEnd", { room: room });
  }, 250);
  function jaxInstallGameEvents() {
    jaxAfter("s_loadgame", function (r) { jaxEmit("gameLoaded"); return r; });
    jaxAfter("s_start_new_season", function (r) { jaxEmit("seasonStart"); return r; });
  }
  /* ---- styles: api.addStyle(css) adds a <style> per mod (idempotent per mod) ---- */
  function jaxAddStyle(modId, css) {
    var id = "jax-style-" + modId, el = document.getElementById(id);
    if (!el) { el = document.createElement("style"); el.id = id; document.head.appendChild(el); }
    el.textContent = String(css || "");
  }
  /* ---- settings of every mod as one JSON (export / import) ---- */
  function jaxExportSettings() {
    var out = { _jax: JAX_VERSION, customCode: "", mods: {} };
    try { out.customCode = localStorage.getItem("jax_custom_code") || ""; } catch (e) {}
    try {
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i);
        if (k.indexOf("jax_mod_") === 0) { try { out.mods[k.slice(8)] = JSON.parse(localStorage.getItem(k) || "{}"); } catch (e) {} }
      }
    } catch (e) {}
    return JSON.stringify(out);
  }
  function jaxImportSettings(json) {
    var o = typeof json === "string" ? JSON.parse(json) : json, n = 0;
    if (!o || typeof o !== "object") return 0;
    Object.keys(o.mods || {}).forEach(function (id) { try { localStorage.setItem("jax_mod_" + id, JSON.stringify(o.mods[id])); n++; } catch (e) {} });
    if (typeof o.customCode === "string" && o.customCode) { try { localStorage.setItem("jax_custom_code", o.customCode); n++; } catch (e) {} }
    return n;
  }
  jaxGame.league = function () { /* the 32 team records (maps: uid, name, tla, conference, offense, defense, wins ...) */
    var t = jaxTeam(); if (!t || t._CC === undefined || t._CC === null) return [];
    var out = [];
    try { for (var i = 0, n = window._1n(t._CC); i < n; i++) out.push(window._4n(t._CC, i)); } catch (e) {}
    return out;
  };

  window.Jax = {
    version: JAX_VERSION, register: jaxRegister, mods: jaxMods, logs: jaxLogs, log: jaxLog,
    on: function (ev, cb) { (jaxListeners[ev] = jaxListeners[ev] || []).push(cb); if (ev === "ready") jaxWhenReady(cb); },
    whenReady: jaxWhenReady, patchFunction: jaxPatch, fn: function (name) { return jaxResolve(name); }, settings: jaxSettings, runCode: jaxRunCode, el: jaxEl,
    menus: jaxScreens, buttons: jaxButtons, syncLayer: function () { syncJaxLayer(); },
    data: jaxDataApi, addStyle: function (css) { jaxAddStyle("jax", css); },
    disabledMods: jaxDisabledMods, setModEnabled: jaxSetModEnabled, skippedMods: function () { return (window.JAX_MODS_SKIPPED || []).slice(); },
    exportSettings: jaxExportSettings, importSettings: jaxImportSettings,
    api: function (id) { return jaxApi(id || "custom"); },
    game: jaxGame,
    hub: { open: function () { hubOpenMenu(true); }, close: hubClose, toggle: hubToggle, isOpen: function () { return hubOpen; }, info: function () { return hubInfo; } },
    start: { show: startShow, hide: startHide, toggle: startToggle, isOpen: function () { return startShown; } },
    fileMods: { list: fileModsAll, add: fileModAdd, remove: fileModRemove, runAll: fileModsRunAll },
    desktop: { active: function () { return !!RB; }, autosaveNow: function () { return deskAutosaveNow(); }, saveCopy: function (name) { return RB ? RB.saveCopy(String(name || ""), getSave() || "") : Promise.resolve({ ok: false, error: "NOT THE DESKTOP APP" }); }, paths: function () { return RB ? RB.paths() : Promise.resolve(null); }, openFolder: function (which) { return RB ? RB.openFolder(which) : Promise.resolve(""); } },
    scriptSource: function (name) { return jaxApi("jax").scriptSource(name); }
  };

  /* ------------------------------------------------------------------ *
   *  Render the toggles from the registry
   * ------------------------------------------------------------------ */
  function renderMods() {
    var host = document.getElementById("jax-mods");
    host.innerHTML = "";
    MOD_CATEGORIES.forEach(function (cat) {
      var box = document.createElement("div");
      box.className = "mod-category";
      var h = document.createElement("h2");
      h.textContent = cat.title;
      box.appendChild(h);
      cat.mods.forEach(function (m) {
        if (m.type === "range") {
          var lab = document.createElement("label");
          lab.style.cssText = "display:block;margin:12px 0 4px;font-size:9px";
          lab.textContent = m.label;
          if (m.hint) {
            var hint = document.createElement("div");
            hint.style.cssText = "font-size:7px;line-height:1.7;color:#cfe0ff;margin:-2px 0 6px";
            hint.textContent = m.hint;
            box.appendChild(hint);
          }
          var row = document.createElement("div");
          row.style.cssText = "display:flex;align-items:center;gap:10px;margin-bottom:10px";
          var range = document.createElement("input");
          range.type = "range"; range.id = "v-" + m.id; range.min = m.min; range.max = m.max; range.step = m.step;
          range.value = gameplayMods[m.id]; range.tabIndex = -1;
          range.style.cssText = "flex:1;accent-color:#fff";
          var out = document.createElement("span");
          out.id = "v-" + m.id + "-label"; out.style.cssText = "font-size:9px;min-width:32px";
          var fmt = m.fmt || function (v) { return v.toFixed(1) + "x"; };
          out.textContent = fmt(Number(gameplayMods[m.id]));
          var step = m.step || 1;
          function setRange(v, fromSlider) {
            v = Math.round((Number(v) - m.min) / step) * step + m.min; /* snap to the slider grid */
            if (isNaN(v)) v = m.def;
            v = Math.max(m.min, Math.min(Math.round(v * 1000) / 1000, m.max));
            gameplayMods[m.id] = v;
            if (!fromSlider) range.value = v;
            out.textContent = fmt(v);
            saveGameplayMods();
            if (typeof m.apply === "function") { try { m.apply(v); } catch (e) {} }
          }
          range.oninput = function () { setRange(parseFloat(this.value), true); };
          /* Some embedded browsers drop a range drag on release: the knob must always show what the game runs with. */
          range.onchange = function () {
            var self = this;
            [0, 60].forEach(function (ms) { setTimeout(function () { if (self.value != gameplayMods[m.id]) self.value = gameplayMods[m.id]; }, ms); });
          };
          function stepBtn(txt, title) {
            var b = document.createElement("button"); b.type = "button"; b.className = "sq"; b.tabIndex = -1;
            b.textContent = txt; b.title = title;
            b.style.cssText = "width:24px;height:24px;padding:0;line-height:1;font-size:12px;flex-shrink:0";
            b.onclick = function (e) { e.preventDefault(); e.stopPropagation(); setRange(Number(gameplayMods[m.id]) + (txt === "+" ? step : -step), false); };
            return b;
          }
          row.appendChild(stepBtn("\u2212", "-" + step));
          row.appendChild(range);
          row.appendChild(stepBtn("+", "+" + step));
          row.appendChild(out);
          box.appendChild(lab); box.appendChild(row);
          return;
        }
        var lab2 = document.createElement("label");
        lab2.className = "mod-toggle";
        var input = document.createElement("input");
        input.type = "checkbox"; input.setAttribute("data-mod", m.id); input.tabIndex = -1;
        input.checked = !!gameplayMods[m.id];
        input.onchange = function () {
          gameplayMods[m.id] = input.checked;
          if (m.id === "freezeClock" && !input.checked) frozenClock = null;
          if (m.id === "freezeClock" && input.checked) {
            var mt = activeMatch();
            if (mt) frozenClock = { minutes: mt._yt1, seconds: mt._zt1, quarter: mt._rV };
          }
          saveGameplayMods();
        };
        lab2.appendChild(input);
        lab2.appendChild(document.createTextNode(m.label));
        box.appendChild(lab2);
      });
      // action buttons that belong to a category
      if (cat.title === "GAME UTILITIES") {
        var give = document.createElement("button");
        give.className = "fullbtn"; give.type = "button"; give.id = "a-give-td"; give.tabIndex = -1; give.textContent = "GIVE TD";
        var win = document.createElement("button");
        win.className = "fullbtn"; win.type = "button"; win.id = "a-win-game"; win.tabIndex = -1; win.textContent = "WIN GAME";
        box.appendChild(give); box.appendChild(win);
      }
      host.appendChild(box);
    });
    bindModActions();
    renderCustomSections();
  }

  /* ------------------------------------------------------------------ *
   *  Profiles: named sets of toggles
   * ------------------------------------------------------------------ */
  function loadProfiles() {
    try { return JSON.parse(localStorage.getItem(PROFILES_KEY) || "{}") || {}; } catch (e) { return {}; }
  }
  function currentProfileData() {
    var data = {};
    Object.keys(gameplayMods).forEach(function (k) { data[k] = gameplayMods[k]; });
    return data;
  }
  function renderProfiles() {
    var profiles = loadProfiles();
    var sel = document.getElementById("p-profiles");
    sel.innerHTML = "";
    var names = Object.keys(profiles);
    if (!names.length) {
      var none = document.createElement("option"); none.value = ""; none.textContent = "— NO PROFILES SAVED —"; sel.appendChild(none);
    }
    names.forEach(function (n) {
      var o = document.createElement("option"); o.value = n; o.textContent = n.toUpperCase(); sel.appendChild(o);
    });
  }
  function applyProfileData(data) {
    Object.keys(gameplayMods).forEach(function (k) {
      if (typeof data[k] === "boolean" || typeof data[k] === "number") gameplayMods[k] = data[k];
    });
    gameplayMods.playerSpeedMult = Math.max(1, Math.min(gameplayMods.playerSpeedMult || 1, 3));
    saveGameplayMods();
    renderMods();
  }
  function bindProfiles() {
    document.getElementById("p-save").onclick = function () {
      var name = (document.getElementById("p-name").value || "profile").trim().slice(0, 24);
      var profiles = loadProfiles();
      profiles[name] = currentProfileData();
      localStorage.setItem(PROFILES_KEY, JSON.stringify(profiles));
      renderProfiles();
      document.getElementById("p-profiles").value = name;
      alert("Profile \"" + name + "\" saved.");
    };
    document.getElementById("p-load").onclick = function () {
      var name = document.getElementById("p-profiles").value;
      var profiles = loadProfiles();
      if (!name || !profiles[name]) { alert("Pick a profile to load."); return; }
      applyProfileData(profiles[name]);
      alert("Profile \"" + name + "\" loaded.");
    };
    document.getElementById("p-del").onclick = function () {
      var name = document.getElementById("p-profiles").value;
      var profiles = loadProfiles();
      if (!name || !profiles[name]) { alert("Pick a profile to delete."); return; }
      delete profiles[name];
      localStorage.setItem(PROFILES_KEY, JSON.stringify(profiles));
      renderProfiles();
    };
  }

  /* ------------------------------------------------------------------ *
   *  Snapshots: named backups of the whole save string
   * ------------------------------------------------------------------ */
  var MAX_SNAPSHOTS = 6;
  function loadSnapshots() {
    try { return JSON.parse(localStorage.getItem(SNAPSHOTS_KEY) || "[]") || []; } catch (e) { return []; }
  }
  function renderSnapshots() {
    var list = loadSnapshots();
    var host = document.getElementById("snap-list");
    host.innerHTML = "";
    if (!list.length) { host.innerHTML = '<div style="color:#cfe0ff">No snapshots yet. Take one before editing your save.</div>'; return; }
    list.forEach(function (s, i) {
      var row = document.createElement("div");
      row.className = "row";
      var sp = document.createElement("span");
      sp.textContent = s.name + " · " + s.date;
      sp.title = s.name;
      var restore = document.createElement("button"); restore.type = "button"; restore.textContent = "RESTORE"; restore.tabIndex = -1;
      restore.onclick = function () {
        if (!confirm("Restore snapshot \"" + s.name + "\"? Current save will be replaced, then the game reloads.")) return;
        localStorage.setItem(findSaveKey(), s.data);
        location.reload();
      };
      var del = document.createElement("button"); del.type = "button"; del.textContent = "DEL"; del.tabIndex = -1;
      del.onclick = function () {
        var l = loadSnapshots(); l.splice(i, 1); localStorage.setItem(SNAPSHOTS_KEY, JSON.stringify(l)); renderSnapshots();
      };
      row.appendChild(sp); row.appendChild(restore); row.appendChild(del);
      host.appendChild(row);
    });
  }
  function bindSnapshots() {
    document.getElementById("snap-take").onclick = function () {
      var save = getSave();
      if (!save) { alert("No save yet. Start a career first."); return; }
      var name = (document.getElementById("snap-name").value || "snapshot").trim().slice(0, 24);
      var list = loadSnapshots();
      list.unshift({ name: name, date: new Date().toISOString().slice(0, 16).replace("T", " "), data: save });
      while (list.length > MAX_SNAPSHOTS) list.pop();
      try {
        localStorage.setItem(SNAPSHOTS_KEY, JSON.stringify(list));
      } catch (e) {
        alert("Browser storage is full. Delete a snapshot or export data first.");
        return;
      }
      renderSnapshots();
    };
  }

  /* ------------------------------------------------------------------ *
   *  Actions
   * ------------------------------------------------------------------ */
  function bindModActions() {
    document.getElementById("a-give-td").onclick = function () {
      var match = activeMatch();
      if (!match) { alert("You must be in a game."); return; }
      alert("Give TD is running now. Close the menu when you are ready.");
      var controller = activeController();
      if (!controller || typeof window._qY !== "function") return;
      clearGameDialogs(controller);
      match._r11 = 40;
      match._ky = 10;
      match._Mo = match._No;
      if (match._Oo >= 6) match._Oo = 1;
      setGamePaused(false);
      window._qY(controller, controller, 1);
    };
    document.getElementById("a-win-game").onclick = function () {
      var match = activeMatch();
      if (!match) { alert("You must be in a game."); return; }
      alert("Win Game is running now. Close the menu when you are ready.");
      var controller = activeController();
      if (!controller || typeof window._1J1 !== "function") return;
      if (match._fE1 && match._No !== undefined) {
        var playerSide = match._No;
        var opponentSide = playerSide ? 0 : 1;
        match._fE1[playerSide] = 67;
        match._fE1[opponentSide] = 0;
      }
      window._1J1(controller, controller);
    };
  }

  openBtn.onclick = function (e) {
    e.preventDefault();
    e.stopPropagation();
    openMenu();
  };
  document.getElementById("jax-x").onclick = function () { closeMenu(); };
  bindLineupUI();

  panel.addEventListener("keydown", function (e) {
    e.stopPropagation();
    if (e.key !== "Tab") return;
    if (!isTypingBox(e.target)) {
      e.preventDefault();
      if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    }
  });
  panel.addEventListener("keyup", function (e) { e.stopPropagation(); });
  panel.addEventListener("keypress", function (e) { e.stopPropagation(); });
  panel.addEventListener("mousedown", function (e) { e.stopPropagation(); });
  panel.addEventListener("click", function (e) { e.stopPropagation(); });

  document.getElementById("a-morale-max").onclick = function () {
    maxTeamMorale();
    alert("Team morale is now maxed.");
  };

  document.getElementById("c-plus").onclick = function () { add("v-credits", 1000); };
  document.getElementById("c-minus").onclick = function () { add("v-credits", -1000); };
  document.getElementById("c-100").onclick = function () { add("v-credits", 100); };
  document.getElementById("c-500").onclick = function () { add("v-credits", 500); };
  document.getElementById("c-1000").onclick = function () { add("v-credits", 1000); };
  document.getElementById("s-plus").onclick = function () { add("v-salary", 100000); };
  document.getElementById("s-minus").onclick = function () { add("v-salary", -100000); };
  document.getElementById("f-plus").onclick = function () { add("v-fans", 5); };
  document.getElementById("f-minus").onclick = function () { add("v-fans", -5); };
  document.getElementById("r-plus").onclick = function () { add("v-roster", 1); };
  document.getElementById("r-minus").onclick = function () { add("v-roster", -1); };
  document.getElementById("d-plus").onclick = function () { add("v-draft", 1); };
  document.getElementById("d-minus").onclick = function () { add("v-draft", -1); };
  document.getElementById("fac-plus").onclick = function () { add("v-fac", 1); };
  document.getElementById("fac-minus").onclick = function () { add("v-fac", -1); };

  document.getElementById("a-credits").onclick = function () { if (setField("coach_credit", val("v-credits"))) notifyRefresh(); };
  document.getElementById("a-salary").onclick = function () { if (setField("salary_cap", val("v-salary"))) notifyRefresh(); };
  document.getElementById("a-fans").onclick = function () { if (setField("fans", val("v-fans"))) notifyRefresh(); };
  document.getElementById("a-roster").onclick = function () {
    var save = getSave();
    var requested = parseInt(val("v-roster"), 10);
    var available = rosterRecordCount(save);
    if (isNaN(requested)) requested = 0;
    requested = Math.max(0, Math.min(requested, available));
    document.getElementById("v-roster").value = String(requested);
    if (setField("roster", String(requested))) notifyRefresh();
  };
  document.getElementById("a-draft").onclick = function () {
    var v = val("v-draft");
    var s = getSave();
    if (!s) { alert("No save yet."); return; }
    s = replaceField(s, "draft_picks_0", v);
    s = replaceField(s, "draft_picks_1", v);
    s = replaceField(s, "draft_picks_2", v);
    setSave(s);
    notifyRefresh();
  };

  function setFacilities(v) {
    var s = getSave();
    if (!s) { alert("No save yet."); return false; }
    ["facility_stadium", "facility_upgraded_stadium", "facility_training", "facility_upgraded_training", "facility_rehab", "facility_upgraded_rehab"].forEach(function (k) {
      s = replaceField(s, k, v);
    });
    setSave(s);
    return true;
  }
  document.getElementById("a-fac").onclick = function () { if (setFacilities(val("v-fac"))) notifyRefresh(); };
  document.getElementById("a-fac-max").onclick = function () {
    document.getElementById("v-fac").value = "10";
    if (setFacilities("10")) notifyRefresh();
  };
  document.getElementById("a-fac-reset").onclick = function () {
    document.getElementById("v-fac").value = "1";
    if (setFacilities("1")) notifyRefresh();
  };

  /* ------------------------------------------------------------------ *
   *  Export / import / reload
   * ------------------------------------------------------------------ */
  function collectExportData() {
    saveGameplayMods();
    var data = { localStorage: {} };
    for (var i = 0; i < localStorage.length; i++) {
      var k = localStorage.key(i);
      if (!k) continue;
      data.localStorage[k] = localStorage.getItem(k);
    }
    return data;
  }

  function applyImportData(obj) {
    if (!obj || !obj.localStorage) return false;
    Object.keys(obj.localStorage).forEach(function (k) {
      localStorage.setItem(k, obj.localStorage[k]);
    });
    return true;
  }

  function exportFileName(raw) {
    var name = String(raw || "").trim();
    name = name.replace(/\\/g, "/").split("/").pop();
    name = name.replace(/[<>:"|?*\u0000-\u001f]/g, "");
    name = name.replace(/(\.[A-Za-z0-9]+)+$/, "");
    name = name.replace(/[^\w\s.-]/g, "").replace(/\s+/g, " ").trim();
    if (!name) name = "retroball-save";
    return name + ".json";
  }

  function downloadExport(filename) {
    var data = collectExportData();
    if (!data.localStorage || !Object.keys(data.localStorage).length) {
      alert("Nothing to export.");
      return;
    }
    var a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: "application/json" }));
    a.download = filename;
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
  }

  document.getElementById("a-export").onclick = function () {
    exportName.value = "retroball-save";
    exportBox.classList.add("show");
  };
  document.getElementById("export-cancel").onclick = function () { exportBox.classList.remove("show"); };
  document.getElementById("export-ok").onclick = function () {
    var filename = exportFileName(exportName.value);
    exportBox.classList.remove("show");
    downloadExport(filename);
  };
  document.getElementById("a-import").onclick = function () { document.getElementById("f-import").click(); };
  document.getElementById("f-import").onchange = function (e) {
    var f = e.target.files[0];
    if (!f) return;
    var r = new FileReader();
    r.onload = function () {
      try {
        var t = r.result;
        var loaded = false;
        try {
          var o = JSON.parse(t);
          if (o && o.localStorage) loaded = applyImportData(o);
        } catch (err) {}
        if (!loaded && t.indexOf("coach_credit=") !== -1) {
          localStorage.setItem(findSaveKey(), t);
          loaded = true;
        }
        if (!loaded) { alert("Could not read that file."); return; }
        location.reload();
      } catch (err) { alert("Import failed."); }
    };
    r.readAsText(f);
    e.target.value = "";
  };
  document.getElementById("a-reload").onclick = function () { location.reload(); };

  /* ------------------------------------------------------------------ *
   *  Save data injection: view / paste / file in+out of the raw INI save
   *  (the game stores it in localStorage as "[savegame]\r\nkey=\"value\"..." text)
   * ------------------------------------------------------------------ */
  var sdBox = document.getElementById("save-data");
  function sdRefresh() {
    if (!sdBox) return;
    sdBox.value = getSave();
    var meta = document.getElementById("save-meta");
    if (meta) meta.textContent = findSaveKey() + "  ·  " + (sdBox.value.length / 1024).toFixed(1) + " KB";
  }
  function looksLikeSave(s) { return /^\s*\[[a-z_]+\]/i.test(s) && /[\r\n]\s*[a-z_0-9]+\s*=/i.test(s); }
  /* Accepts raw INI text, or a JSON export ({localStorage:{key:value}}) and picks the save inside. */
  function textFromSave(text) {
    var t = String(text || "").replace(/^\uFEFF/, "").trim();
    if (t[0] === "{") {
      try {
        var ls = JSON.parse(t), ls = ls.localStorage || ls, best = "";
        Object.keys(ls).forEach(function (k) {
          if (/savedata/i.test(k) && typeof ls[k] === "string" && ls[k].length > best.length) best = ls[k];
        });
        if (best) return best;
      } catch (e) {}
    }
    /* the game writes CRLF; textareas hand us LF — normalise so injected saves match native ones */
    return /\r\n/.test(t) ? t : t.replace(/\r?\n/g, "\r\n");
  }
  function injectSave(text) {
    text = textFromSave(text);
    if (!text) { alert("Nothing to inject."); return; }
    if (!looksLikeSave(text) && !confirm("This does not look like a Retro Bowl save (expected [savegame] INI text). Inject anyway?")) return;
    setSave(text);
    location.reload();
  }
  document.getElementById("sd-refresh").onclick = sdRefresh;
  document.getElementById("sd-copy").onclick = function () {
    sdBox.focus(); sdBox.select();
    try { if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(sdBox.value); else document.execCommand("copy"); } catch (e) { document.execCommand("copy"); }
  };
  document.getElementById("sd-savefile").onclick = function () {
    var blob = new Blob([sdBox.value || getSave()], { type: "text/plain" });
    var a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "retroball-save-" + new Date().toISOString().slice(0, 10) + ".ini";
    document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  };
  document.getElementById("sd-loadfile").onclick = function () { document.getElementById("sd-file").click(); };
  document.getElementById("sd-file").onchange = function (e) {
    var f = e.target.files && e.target.files[0]; if (!f) return;
    var r = new FileReader();
    r.onload = function () { sdBox.value = textFromSave(String(r.result || "")); };
    r.readAsText(f); e.target.value = "";
  };
  document.getElementById("sd-inject").onclick = function () { injectSave(sdBox.value); };
  document.getElementById("sd-starter").onclick = function () {
    fetch("saves/starter.json").then(function (r) { return r.text(); })
      .then(function (t) { injectSave(t); })
      .catch(function () { alert("Could not load saves/starter.json"); });
  };
  sdRefresh();

  window.addEventListener("keydown", function (e) {
    if (e.key === "Tab" && panel.classList.contains("open") && !isTypingBox(e.target)) e.preventDefault();
    if (e.key === "/" && document.activeElement.tagName !== "INPUT" && document.activeElement.tagName !== "TEXTAREA") {
      e.preventDefault();
      cycleSlashUI();
    }
  });

  /* ------------------------------------------------------------------ *
   *  Starter save prompt (first launch only)
   * ------------------------------------------------------------------ */
  var alertBox = document.getElementById("jax-alert");
  if (!localStorage.getItem("jax_starter_prompted")) {
    alertBox.classList.add("show");
  }
  document.getElementById("alert-no").onclick = function () {
    localStorage.setItem("jax_starter_prompted", "1");
    alertBox.classList.remove("show");
  };
  document.getElementById("alert-yes").onclick = function () {
    localStorage.setItem("jax_starter_prompted", "1");
    fetch("saves/starter.json")
      .then(function (r) { return r.json(); })
      .then(function (o) {
        if (o.localStorage) {
          Object.keys(o.localStorage).forEach(function (k) {
            localStorage.setItem(k, o.localStorage[k]);
          });
        }
        location.reload();
      })
      .catch(function () {
        alert("Could not load starter save.");
        alertBox.classList.remove("show");
      });
  };

  jaxDataInit();
  renderMods();
  bindProfiles();
  bindSnapshots();
  syncValues();
  setStatus("HOOKS: WAITING FOR GAME…");
  /* Saved CUSTOM CODE runs on every load (use Jax.on("ready", ...) inside it for game access). */
  try {
    var savedCode = localStorage.getItem("jax_custom_code");
    if (savedCode && savedCode.replace(/\s+/g, "")) jaxRunCode(savedCode);
  } catch (e) { jaxLog("custom", "saved code error: " + (e && e.message)); }
})();
