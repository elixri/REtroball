/* RETROBALL — bootstrap: game loop, input, menus wiring */
(function () {
  'use strict';
  const RB = window.RB;
  const STEP = 1 / 60;

  let settings = RB.Settings.load();
  const canvas = document.getElementById('game');
  const render = new RB.Render(canvas);
  let game = null;
  let paused = false;
  let mode = 'menu'; // 'menu' | 'quick' | 'season'
  let season = null;
  let gameOverShown = false;
  let acc = 0, last = performance.now();
  const keys = {};

  const ui = new RB.UI({
    getSettings: () => settings,
    onQuickGame: () => { mode = 'quick'; startGame(awayFromSettings()); },
    onRematch: () => { mode = 'quick'; startGame(awayFromSettings()); },
    onSeason: () => {
      mode = 'season';
      season = RB.SeasonStore.load(settings) || new RB.Season(settings, (Math.random() * 1e9) | 0);
      RB.SeasonStore.save(season);
      ui.showSeason(season, settings);
    },
    onSeasonPlay: () => {
      const m = season && season.userMatchup();
      if (!m) return;
      startGame(season.teams[m.opp]);
    },
    onSeasonContinue: () => {
      if (!season) return ui.show('menu');
      const u = game.userTeam;
      season.finishRound(game.score[u], game.score[1 - u]);
      RB.SeasonStore.save(season);
      game.veil = true;
      ui.showSeason(season, settings);
    },
    onSeasonNew: () => {
      season = new RB.Season(settings, (Math.random() * 1e9) | 0);
      RB.SeasonStore.save(season);
      ui.showSeason(season, settings);
    },
    onCloseSeason: () => { if (mode === 'season' && game && !game.isDemo && !game.finished) { ui.hide(); } else ui.show('menu'); },
    onResume: () => { paused = false; ui.hide(); },
    onQuit: () => {
      paused = false; mode = 'menu'; season = null;
      startDemo();
      ui.show('menu');
    },
    onModsSaved: (s) => { settings = s; RB.Settings.save(s); applySettings(); },
  });

  function awayFromSettings() {
    return { name: settings.oppName, abbr: settings.oppAbbr, color: settings.oppColor, accent: settings.oppAccent };
  }

  function applySettings() {
    RB.Audio.enabled = !!settings.sound;
    document.getElementById('scanlines').classList.toggle('off', !settings.scanlines);
    if (game) {
      game.settings = settings;
      game.home.name = settings.teamName; game.home.abbr = settings.teamAbbr; game.home.color = settings.teamColor; game.home.accent = settings.teamAccent;
      if (mode !== 'season') { game.away.name = settings.oppName; game.away.abbr = settings.oppAbbr; game.away.color = settings.oppColor; game.away.accent = settings.oppAccent; }
      ui.dockKey = null;
    }
  }

  function startGame(away) {
    game = new RB.Game({ settings, away, userTeam: 0 });
    game.veil = false;
    ui.setGame(game);
    ui.hide();
    paused = false;
    gameOverShown = false;
    acc = 0;
  }

  function startDemo() {
    game = new RB.Game({ settings, userTeam: null, away: awayFromSettings() });
    game.veil = true;
    game.isDemo = true;
    ui.setGame(game);
    gameOverShown = false;
  }

  function togglePause() {
    if (!game || mode === 'menu' || game.finished) return;
    paused = !paused;
    if (paused) ui.show('pause'); else ui.hide();
  }

  /* ---------- input ---------- */
  function updateInput() {
    let x = 0, y = 0;
    if (keys['arrowleft'] || keys['a']) x -= 1;
    if (keys['arrowright'] || keys['d']) x += 1;
    if (keys['arrowup'] || keys['w']) y -= 1;
    if (keys['arrowdown'] || keys['s']) y += 1;
    if (game) game.setInput(x, y);
  }

  const GAME_KEYS = [' ', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'tab'];
  document.addEventListener('keydown', (e) => {
    const k = e.key.toLowerCase();
    const inForm = e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT' || e.target.tagName === 'TEXTAREA');
    if (ui.isOpen) {
      if (inForm) return; // let the mods form behave normally
      if ([' ', 'arrowup', 'arrowdown', 'tab'].includes(k)) e.preventDefault();
      if (e.repeat) return;
      RB.Audio.init();
      if (k === 'escape' || k === 'p') {
        if (ui.active === 'pause') { paused = false; ui.hide(); }
        else if (ui.active === 'mods') ui.closeMods();
        else if (ui.active === 'howto' || ui.active === 'season') ui.show('menu');
      }
      return;
    }
    if (GAME_KEYS.includes(k)) e.preventDefault();
    if (e.repeat) return;
    RB.Audio.init();
    if (k === 'm') { settings.sound = !settings.sound; RB.Settings.save(settings); applySettings(); return; }
    keys[k] = true;
    updateInput();
    if (!game || mode === 'menu') return;
    if (k === ' ' || k === 'enter') { game.primary(); ui.dockKey = null; return; }
    if (k === 'p' || k === 'escape') { togglePause(); return; }
    if (k === 'q') game.cycleTarget(-1);
    else if (k === 'e') game.cycleTarget(1);
    else if (k === 'tab') {
      const h = game.ball.holder;
      if (game.phase === 'live' && h && game.isUser(h.team)) game.cycleTarget(1);
      else game.switchDefender();
    } else if (/^[0-9]$/.test(k) && game.phase === 'playcall' && game.isUser(game.possession)) {
      const play = RB.PLAYS.find((p) => p.hotkey === k);
      if (play) game.choosePlay(play.id);
    } else if (k === '1' && game.phase === 'xp' && game.isUser(game.possession)) game.chooseXP('kick');
    else if (k === '2' && game.phase === 'xp' && game.isUser(game.possession)) game.chooseXP('two');
  });
  document.addEventListener('keyup', (e) => { keys[e.key.toLowerCase()] = false; updateInput(); });
  window.addEventListener('blur', () => { for (const k in keys) keys[k] = false; updateInput(); });

  /* pointer: drag = joystick, tap = click (snap / throw to receiver / skip) */
  let ptr = null;
  canvas.addEventListener('pointerdown', (e) => {
    RB.Audio.init();
    if (ui.isOpen) return;
    ptr = { x: e.clientX, y: e.clientY, moved: false };
    try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!ptr || !game) return;
    const dx = e.clientX - ptr.x, dy = e.clientY - ptr.y;
    const d = Math.hypot(dx, dy);
    if (d > 14) ptr.moved = true;
    if (ptr.moved) game.setInput((dx / d) * Math.min(1, d / 50), (dy / d) * Math.min(1, d / 50));
  });
  const endPtr = (e) => {
    if (!ptr) return;
    if (!ptr.moved && game && !ui.isOpen) {
      const f = render.screenToField(e.clientX, e.clientY);
      game.clickAt(f.x, f.y);
      ui.dockKey = null;
    }
    ptr = null;
    if (game) game.setInput(0, 0);
  };
  canvas.addEventListener('pointerup', endPtr);
  canvas.addEventListener('pointercancel', endPtr);

  /* ---------- loop ---------- */
  function frame(now) {
    const dtReal = Math.min(0.1, (now - last) / 1000);
    last = now;
    if (game) {
      const speed = game.veil ? 1 : settings.gameSpeed * (settings.mods.slowMo ? 0.75 : 1);
      acc += dtReal * speed;
      let guard = 0;
      while (acc >= STEP && guard++ < 6) {
        if (!paused) game.update(STEP);
        acc -= STEP;
      }
      render.handleEvents(game.events, game);
      RB.Audio.handleEvents(game.events);
      game.events.length = 0;
      render.draw(game, dtReal);
      ui.update(settings, !paused);
      if (game.phase === 'gameover' && !gameOverShown) {
        gameOverShown = true;
        setTimeout(() => ui.showGameOver(game, { season: mode === 'season' }), 900);
      }
    }
    requestAnimationFrame(frame);
  }

  applySettings();
  startDemo();
  ui.show('menu');
  requestAnimationFrame(frame);
})();
