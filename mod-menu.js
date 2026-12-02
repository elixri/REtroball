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
      { id: "keyPlayerCap", label: "MAX KEY PLAYERS", type: "range", min: 10, max: 16, step: 2, def: 10,
        fmt: function (v) { return v + " PLAYERS"; },
        hint: "GAME DEFAULT 10 (12 WITH THE $200M SALARY-CAP OPTION). PER-POSITION LIMITS STILL APPLY; THE ROSTER SCREEN GETS TIGHT ABOVE 12.",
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
    bootStartedAt = Date.now();
    /* Point the runtime's asset directory at the CDN mirror (set before init; the runtime reads
       g_GameMakerHTML5Dir during init, and _Q03 is its internal asset-path variable). */
    if (window.JAX_USE_CDN && window.JAX_CDN) {
      try { window.g_GameMakerHTML5Dir = window.JAX_CDN; window._Q03 = window.JAX_CDN; } catch (e) {}
    }
    GameMaker_Init();
    installGameplayHooks();
    installSpeedPatch();
    applyKeyPlayerCap(gameplayMods.keyPlayerCap);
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
   *  Max key players ("star" players). The game hard-codes the cap at 10 (12 with the
   *  $200M salary-cap option) as a local in four scripts: _7R (signing check), _FL1 (free
   *  agency), _k61 (free-agent list layout) and _4b (roster screen layout, rows = cap/2).
   *  We rebuild those functions from their own source with the cap replaced and re-bind them
   *  globally and in the runtime's script registry (_W._rx2). Instances created afterwards bind
   *  the patched versions, so this is applied at boot, before any instance exists.
   * ------------------------------------------------------------------ */
  var KEY_PLAYER_FUNCS = ["_7R", "_FL1", "_k61", "_4b"];
  var keyPlayerOriginals = null, keyPlayerCurrent = {};
  function patchCapSource(src, n) {
    return src
      .replace(/\bvar _8R = \(yyfgreater\([^;\n]*\? 12 : 10\);/g, "var _8R = " + n + ";")
      .replace(/\bvar _8R = 10;/g, "var _8R = " + n + ";")
      .replace(/\b_8R = 12\b/g, "_8R = " + n);
  }
  function fnSource(fn) { return Function.prototype.toString.call(fn); }
  function applyKeyPlayerCap(value) {
    var n = Math.round(Number(value) || 10);
    n = Math.max(10, Math.min(16, n));
    if (n % 2) n += 1;
    if (!keyPlayerOriginals) {
      keyPlayerOriginals = {};
      KEY_PLAYER_FUNCS.forEach(function (name) {
        if (typeof window[name] === "function") keyPlayerOriginals[name] = window[name];
      });
    }
    var registry = (window._W && window._W._rx2) || null;
    KEY_PLAYER_FUNCS.forEach(function (name) {
      var orig = keyPlayerOriginals[name];
      if (!orig) return;
      var target = orig;
      if (n > 12) {
        var src = patchCapSource(fnSource(orig), n);
        if (src !== fnSource(orig)) {
          try { target = (0, eval)("(" + src + ")"); } catch (e) { target = orig; }
        }
      }
      var prev = keyPlayerCurrent[name] || orig;
      if (registry) { for (var j = 0; j < registry.length; j++) { if (registry[j] === prev) registry[j] = target; } }
      try { window[name] = target; } catch (e) {}
      keyPlayerCurrent[name] = target;
    });
    window.__jaxKeyPlayerCap = n;
    return n;
  }
  window.__jaxApplyKeyPlayerCap = applyKeyPlayerCap; /* exposed for tests/debugging */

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
  function paintStatus() { if (statusEl) statusEl.textContent = statusBase + (fpsText ? "  ·  " + fpsText : ""); }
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
  }

  function saveGameplayMods() {
    localStorage.setItem(MOD_SETTINGS_KEY, JSON.stringify(gameplayMods));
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
  }

  function closeMenu() {
    panel.classList.remove("open");
    dimmer.classList.remove("visible");
    openBtn.classList.add("hidden");
    uiState = 1;
    setGamePaused(false);
  }

  function cycleSlashUI() {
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
          range.oninput = function () {
            var v = parseFloat(this.value);
            if (isNaN(v)) v = m.def;
            v = Math.max(m.min, Math.min(v, m.max));
            gameplayMods[m.id] = v;
            out.textContent = fmt(v);
            saveGameplayMods();
            if (typeof m.apply === "function") { try { m.apply(v); } catch (e) {} }
          };
          row.appendChild(range); row.appendChild(out);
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

  renderMods();
  bindProfiles();
  bindSnapshots();
  syncValues();
  setStatus("HOOKS: WAITING FOR GAME…");
})();
