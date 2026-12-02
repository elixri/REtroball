/* RETROBALL — DOM UI: scoreboard, play-call dock, banners, kick meter, panels (browser only) */
(function (g) {
  'use strict';
  const RB = g.RB;
  const $ = (id) => document.getElementById(id);

  class UI {
    constructor(cb) {
      this.cb = cb;
      this.game = null;
      this.dockKey = null;
      this.lastBanner = null;
      this.modsReturn = 'menu';
      this.active = null;
      this.panels = ['menu', 'mods', 'howto', 'pause', 'gameover', 'season'];
      this.bind();
    }

    bind() {
      const on = (id, fn) => { const el = $(id); if (el) el.onclick = (e) => { fn(e); if (e && e.currentTarget && e.currentTarget.blur) e.currentTarget.blur(); }; };
      on('btn-quick', () => this.cb.onQuickGame());
      on('btn-season', () => this.cb.onSeason());
      on('btn-mods', () => this.openMods(this.cb.getSettings(), 'menu'));
      on('btn-howto', () => this.show('howto'));
      on('btn-mods-save', () => this.saveMods());
      on('btn-mods-reset', () => this.resetMods());
      on('btn-mods-close', () => this.closeMods());
      on('btn-howto-close', () => this.show('menu'));
      on('btn-resume', () => this.cb.onResume());
      on('btn-pause-mods', () => this.openMods(this.cb.getSettings(), 'pause'));
      on('btn-quit', () => this.cb.onQuit());
      on('btn-rematch', () => this.cb.onRematch());
      on('btn-gameover-menu', () => this.cb.onQuit());
      on('btn-season-continue', () => this.cb.onSeasonContinue());
      on('btn-season-play', () => this.cb.onSeasonPlay());
      on('btn-season-new', () => this.cb.onSeasonNew());
      on('btn-season-close', () => this.cb.onCloseSeason());
      // build mod toggles
      const wrap = $('mod-toggles');
      if (wrap) {
        wrap.innerHTML = '';
        for (const m of RB.MODS) {
          const lab = document.createElement('label');
          lab.className = 'mod';
          lab.innerHTML = `<input type="checkbox" id="mod-${m.id}"><span class="name">${m.name}</span><span class="desc">${m.desc}</span>`;
          wrap.appendChild(lab);
        }
      }
    }

    setGame(game) { this.game = game; this.dockKey = null; this.lastBanner = null; }

    /* ---------- panels ---------- */
    show(name) {
      const ov = $('overlay');
      ov.classList.remove('hidden');
      for (const p of this.panels) { const el = $('panel-' + p); if (el) el.classList.toggle('active', p === name); }
      this.active = name;
    }
    hide() { $('overlay').classList.add('hidden'); this.active = null; }
    get isOpen() { return this.active !== null; }

    openMods(settings, returnTo) {
      this.modsReturn = returnTo || 'menu';
      const s = settings;
      $('set-team-name').value = s.teamName; $('set-team-abbr').value = s.teamAbbr;
      $('set-team-color').value = s.teamColor; $('set-team-accent').value = s.teamAccent;
      $('set-opp-name').value = s.oppName; $('set-opp-abbr').value = s.oppAbbr;
      $('set-opp-color').value = s.oppColor; $('set-opp-accent').value = s.oppAccent;
      $('set-difficulty').value = s.difficulty;
      $('set-quarter').value = String(s.quarterLength);
      $('set-speed').value = String(s.gameSpeed);
      $('set-theme').value = s.theme;
      for (const m of RB.MODS) $('mod-' + m.id).checked = !!s.mods[m.id];
      $('opt-scanlines').checked = !!s.scanlines;
      $('opt-sound').checked = !!s.sound;
      $('opt-hints').checked = !!s.hints;
      $('opt-autokicks').checked = !!s.autoKicks;
      this.show('mods');
    }
    readMods() {
      const base = this.cb.getSettings();
      const s = Object.assign({}, base);
      s.teamName = ($('set-team-name').value || 'Retro City').trim().slice(0, 18);
      s.teamAbbr = ($('set-team-abbr').value || 'RC').toUpperCase().slice(0, 3);
      s.teamColor = $('set-team-color').value; s.teamAccent = $('set-team-accent').value;
      s.oppName = ($('set-opp-name').value || 'Pixel Bay').trim().slice(0, 18);
      s.oppAbbr = ($('set-opp-abbr').value || 'PB').toUpperCase().slice(0, 3);
      s.oppColor = $('set-opp-color').value; s.oppAccent = $('set-opp-accent').value;
      s.difficulty = $('set-difficulty').value;
      s.quarterLength = parseInt($('set-quarter').value, 10);
      s.gameSpeed = parseFloat($('set-speed').value);
      s.theme = $('set-theme').value;
      s.mods = {};
      for (const m of RB.MODS) s.mods[m.id] = $('mod-' + m.id).checked;
      s.scanlines = $('opt-scanlines').checked; s.sound = $('opt-sound').checked;
      s.hints = $('opt-hints').checked; s.autoKicks = $('opt-autokicks').checked;
      return RB.Settings.merge(s);
    }
    saveMods() { this.cb.onModsSaved(this.readMods()); this.show(this.modsReturn === 'pause' ? 'pause' : 'menu'); }
    resetMods() { this.openMods(RB.Settings.reset(), this.modsReturn); this.cb.onModsSaved(RB.Settings.reset()); }
    closeMods() { this.show(this.modsReturn === 'pause' ? 'pause' : 'menu'); }

    showGameOver(game, ctx) {
      const u = game.userTeam;
      const my = game.score[u], their = game.score[1 - u];
      const title = my > their ? 'YOU WIN!' : my < their ? 'YOU LOSE' : 'TIE GAME';
      $('go-title').textContent = title;
      $('go-title').style.color = my > their ? '#69f0ae' : my < their ? '#ff5252' : '#ffeb3b';
      $('go-score').textContent = game.scoreLine();
      const s0 = game.stats[u], s1 = game.stats[1 - u];
      $('go-stats').innerHTML = `<table class="stats"><tr><th></th><th>TD</th><th>PASS</th><th>RUSH</th><th>INT</th><th>SACK</th><th>FG</th></tr>
        <tr><td>${game.teams[u].abbr}</td><td>${s0.tds}</td><td>${s0.passYds}</td><td>${s0.rushYds}</td><td>${s0.ints}</td><td>${s0.sacks}</td><td>${s0.fgMade}/${s0.fgAtt}</td></tr>
        <tr><td>${game.teams[1 - u].abbr}</td><td>${s1.tds}</td><td>${s1.passYds}</td><td>${s1.rushYds}</td><td>${s1.ints}</td><td>${s1.sacks}</td><td>${s1.fgMade}/${s1.fgAtt}</td></tr></table>`;
      $('btn-rematch').style.display = ctx && ctx.season ? 'none' : '';
      $('btn-gameover-menu').style.display = ctx && ctx.season ? 'none' : '';
      $('btn-season-continue').style.display = ctx && ctx.season ? '' : 'none';
      this.show('gameover');
    }

    showSeason(season, settings) {
      season.teams[0] = { name: settings.teamName, abbr: settings.teamAbbr, color: settings.teamColor, accent: settings.teamAccent };
      const st = season.standings();
      const week = Math.min(season.round + 1, season.total);
      $('season-title').textContent = season.done ? 'SEASON COMPLETE' : `SEASON · WEEK ${week} OF ${season.total}`;
      let html = '<table class="standings"><tr><th>#</th><th>TEAM</th><th>W</th><th>L</th><th>PF</th><th>PA</th></tr>';
      st.forEach((r, i) => {
        html += `<tr class="${r.i === 0 ? 'you' : ''}"><td>${i + 1}</td><td><span class="swatch" style="background:${r.team.color}"></span>${r.team.abbr} ${r.team.name}</td><td>${r.w}</td><td>${r.l}</td><td>${r.pf}</td><td>${r.pa}</td></tr>`;
      });
      html += '</table>';
      $('season-table').innerHTML = html;
      const m = season.userMatchup();
      if (m) {
        const opp = season.teams[m.opp];
        $('season-matchup').innerHTML = `WEEK ${week}: <b>${settings.teamAbbr}</b> vs <span class="swatch" style="background:${opp.color}"></span><b>${opp.abbr} ${opp.name}</b>`;
        $('btn-season-play').style.display = '';
      } else {
        const champ = season.champion();
        $('season-matchup').innerHTML = champ ? (champ.i === 0 ? '🏆 CHAMPIONS! YOUR TEAM WON THE LEAGUE!' : `${champ.team.abbr} ${champ.team.name} ARE CHAMPIONS. YOU FINISHED ${st.findIndex((r) => r.i === 0) + 1}${['ST', 'ND', 'RD'][st.findIndex((r) => r.i === 0)] || 'TH'}.`) : '';
        $('btn-season-play').style.display = 'none';
      }
      $('btn-season-new').style.display = season.done ? '' : 'none';
      $('your-record').textContent = `YOUR RECORD: ${season.record.w}-${season.record.l}${season.record.t ? '-' + season.record.t : ''}`;
      this.show('season');
    }

    /* ---------- per-frame ---------- */
    update(settings, running) {
      const gm = this.game;
      if (!gm) return;
      const poss = gm.possession;
      $('sb-home-abbr').textContent = gm.home.abbr; $('sb-home-abbr').style.color = gm.home.color === '#000' ? '#fff' : RB.shade(gm.home.color, 0.35);
      $('sb-away-abbr').textContent = gm.away.abbr; $('sb-away-abbr').style.color = RB.shade(gm.away.color, 0.35);
      $('sb-home-score').textContent = gm.score[0];
      $('sb-away-score').textContent = gm.score[1];
      $('sb-home-poss').classList.toggle('on', poss === 0 && gm.phase !== 'gameover');
      $('sb-away-poss').classList.toggle('on', poss === 1 && gm.phase !== 'gameover');
      $('sb-clock').textContent = RB.fmtClock(gm.clock);
      $('sb-clock').classList.toggle('low', gm.clock <= 30 && gm.phase === 'live');
      $('sb-quarter').textContent = gm.quarter === 5 ? 'OVERTIME' : `${RB.ordinal(gm.quarter)} QTR`;
      $('sb-down').textContent = gm.phase === 'gameover' ? 'FINAL' : gm.phase === 'xp' ? 'EXTRA POINT' : gm.twoPt ? '2-PT TRY' : gm.downText;
      $('sb-spot').textContent = gm.phase === 'gameover' ? '' : gm.spotText;

      // banner
      const b = gm.banner;
      const showB = gm.phase === 'dead' || gm.phase === 'xp' || gm.phase === 'kick' || gm.phase === 'gameover';
      const el = $('banner');
      if (b && b !== this.lastBanner) {
        this.lastBanner = b;
        el.querySelector('.title').textContent = b.title || '';
        el.querySelector('.sub').textContent = b.sub || '';
        el.className = '';
        if (b.kind) el.classList.add(b.kind);
        // restart pop animation
        const t = el.querySelector('.title'); t.style.animation = 'none'; void t.offsetWidth; t.style.animation = '';
      }
      el.classList.toggle('show', showB);

      // kick meter
      const km = $('kickmeter');
      if (gm.phase === 'kick' && gm.kick) {
        const k = gm.kick;
        km.classList.add('show');
        $('km-label').textContent = k.kind === 'xp' ? 'EXTRA POINT' : `${k.distance} YARD FIELD GOAL`;
        const z = $('km-zone');
        z.style.left = (0.5 - k.threshold) * 100 + '%';
        z.style.width = k.threshold * 2 * 100 + '%';
        $('km-marker').style.left = k.marker * 100 + '%';
        $('km-hint').textContent = settings.autoKicks || !gm.isUser(k.team) ? '...' : 'SPACE / TAP WHEN CENTERED';
      } else km.classList.remove('show');

      this.updateDock(settings, running);
    }

    updateDock(settings, running) {
      const gm = this.game;
      if (gm.isDemo || gm.userTeam === null) { if (this.dockKey !== 'demo') { $('dock').innerHTML = ''; this.dockKey = 'demo'; } return; }
      const userOff = gm.isUser(gm.possession);
      let key = gm.phase + (userOff ? 'O' : 'D');
      if (gm.phase === 'playcall') key += gm.down === 4 ? '4' : '';
      if (gm.phase === 'live') {
        const h = gm.ball.holder;
        key += !h ? 'AIR' : userOff ? (h.state === 'qb' && !gm.thrown ? 'QB' : 'RUN') : 'DEF';
      }
      if (key === this.dockKey) return;
      this.dockKey = key;
      const dock = $('dock');
      dock.innerHTML = '';
      const hint = (t) => { if (!settings.hints) return; const d = document.createElement('div'); d.className = 'hint'; d.textContent = t; dock.appendChild(d); };
      const btn = (label, cls, fn, sub) => {
        const b = document.createElement('button');
        b.className = 'btn ' + (cls || '');
        b.innerHTML = sub ? `${label}<span class="desc">${sub}</span>` : label;
        b.onclick = (e) => { RB.Audio.init(); fn(); e.currentTarget.blur(); };
        dock.appendChild(b);
        return b;
      };
      const group = (label) => { const d = document.createElement('div'); d.className = 'group'; d.innerHTML = `<span class="label">${label}</span>`; dock.appendChild(d); const grid = document.createElement('div'); grid.className = 'playgrid'; d.appendChild(grid); return grid; };

      switch (gm.phase) {
        case 'playcall':
          if (userOff) {
            if (gm.twoPt) hint('TWO-POINT TRY FROM THE 2 — PICK A PLAY');
            const runs = group('RUN · 1-3'), passes = group('PASS · 4-8');
            for (const p of RB.PLAYS) {
              if (p.type === 'run') this.playBtn(runs, p, gm);
              else if (p.type === 'pass') this.playBtn(passes, p, gm);
            }
            if (gm.down === 4 && !gm.twoPt) {
              const sp = group('4TH DOWN · 9-0');
              const punt = RB.getPlay('punt'), fg = RB.getPlay('fg');
              this.playBtn(sp, punt, gm);
              if (gm.fgDistance() <= 63) this.playBtn(sp, { ...fg, name: `${gm.fgDistance()} YD FG` }, gm);
              hint('PUNT OR KICK? OR GO FOR IT — RUN/PASS STILL WORK');
            } else hint('PICK A PLAY · NUMBER KEYS WORK TOO');
          } else {
            hint('THEY HAVE THE BALL · YOU ARE ON DEFENSE · GET READY');
          }
          break;
        case 'presnap':
          if (userOff) {
            btn('SNAP!', 'big', () => gm.snap());
            hint(`${gm.play.name} · SPACE / TAP TO SNAP · Q/E CHANGE TARGET · CLICK A RECEIVER TO THROW`);
          } else hint('READ THE FORMATION · ARROWS/WASD MOVE AFTER THE SNAP · TAB/SPACE SWITCH DEFENDER');
          break;
        case 'live': {
          const h = gm.ball.holder;
          if (h && userOff && h.state === 'qb' && !gm.thrown) {
            btn('◀ TARGET', 'ghost', () => gm.cycleTarget(-1), 'Q');
            btn('THROW', 'big', () => gm.userThrow(), 'SPACE');
            btn('TARGET ▶', 'ghost', () => gm.cycleTarget(1), 'E');
            const t = gm.target;
            if (t) hint(`TARGET: #${t.number} ${t.role} · CLICK A RECEIVER TO THROW TO HIM · RUN PAST THE LINE TO SCRAMBLE`);
          } else if (h && userOff) hint('RUN! · ARROWS / WASD / DRAG ON THE FIELD');
          else if (!h && userOff) hint('BALL IN THE AIR ...');
          else {
            btn('SWITCH PLAYER', 'ghost', () => gm.switchDefender(), 'TAB');
            hint(h ? 'CHASE THE BALL CARRIER · RUN INTO HIM TO TACKLE' : 'BALL IN THE AIR · GET TO THE LANDING SPOT FOR A PICK');
          }
          break;
        }
        case 'xp':
          if (userOff) {
            btn('KICK XP (+1)', 'big', () => gm.chooseXP('kick'), '1');
            btn('GO FOR 2', 'special', () => gm.chooseXP('two'), '2');
          }
          break;
        case 'kick': break;
        case 'dead': if (running) hint('SPACE / TAP TO SKIP'); break;
        default: break;
      }
    }

    playBtn(parent, play, gm) {
      const b = document.createElement('button');
      b.className = 'btn play' + (play.type === 'punt' || play.type === 'fg' ? ' special' : '');
      b.innerHTML = `${play.name}<span class="hk">[${play.hotkey}]</span>${play.desc ? `<span class="desc">${play.desc}</span>` : ''}`;
      b.onclick = (e) => { RB.Audio.init(); gm.choosePlay(play.id); e.currentTarget.blur(); };
      parent.appendChild(b);
    }
  }

  RB.UI = UI;
})(typeof window !== 'undefined' ? window : globalThis);
