/* RETROBALL — canvas renderer (browser only) */
(function (g) {
  'use strict';
  const RB = g.RB;
  const F = RB.FIELD;

  class Render {
    constructor(canvas) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.W = canvas.width;
      this.H = canvas.height;
      this.S = 12; // pixels per yard
      this.oy = (this.H - F.W * this.S) / 2;
      this.camX = 50;
      this.time = 0;
      this.floaters = [];
      this.confetti = [];
      this.flash = 0;
      this.kickAnim = null;
      this.staticLayer = null;
      this.staticKey = '';
    }

    /* ---- events from the engine ---- */
    handleEvents(events, game) {
      for (const e of events) {
        switch (e.type) {
          case 'good': case 'miss': {
            const dir = game.possession === 0 ? 1 : -1;
            this.kickAnim = { x0: game.ball.x, y0: game.ball.y, x1: dir > 0 ? 110 : -10, y1: F.MID + (e.type === 'miss' ? (Math.random() < 0.5 ? 9 : -9) : 0), dur: 1.1, t: 0 };
            break;
          }
          case 'tackle': this.floater('POW!', e.x, e.y, '#ffeb3b'); break;
          case 'catch': this.floater('CAUGHT', e.x, e.y, '#ffffff'); break;
          case 'int': this.floater('PICKED OFF!', e.x, e.y, '#ff5252'); this.flash = 0.5; break;
          case 'broken': this.floater('BROKEN TACKLE!', e.x, e.y, '#69f0ae'); break;
          case 'td': this.spawnConfetti(e.team); this.flash = 0.8; break;
          case 'turnover': this.flash = 0.4; break;
          case 'drop': this.floater('DROPPED', e.x, e.y, '#b0bec5'); break;
          case 'incomplete': this.floater('INCOMPLETE', e.x, e.y, '#b0bec5'); break;
          case 'shed': this.spark(e.x, e.y); break;
          default: break;
        }
      }
    }

    floater(text, x, y, color) { this.floaters.push({ text, x, y, color, t: 0, life: 1.4 }); }
    spark(x, y) { this.floaters.push({ text: '*', x, y, color: '#ffffff', t: 0, life: 0.35 }); }
    spawnConfetti(team) {
      for (let i = 0; i < 90; i++) {
        this.confetti.push({ x: Math.random() * this.W, y: -20 - Math.random() * 200, vx: (Math.random() - 0.5) * 40, vy: 120 + Math.random() * 180, c: [team ? '#ff5252' : '#ffeb3b', '#4fc3f7', '#69f0ae', '#ffffff', '#ff4081'][i % 5], s: 3 + Math.random() * 4, t: 0, life: 3.5 });
      }
    }

    toScreen(x, y) { return { x: this.W / 2 + (x - this.camX) * this.S, y: this.oy + y * this.S }; }
    screenToField(cx, cy) {
      const r = this.canvas.getBoundingClientRect();
      const sx = ((cx - r.left) * this.W) / r.width;
      const sy = ((cy - r.top) * this.H) / r.height;
      return { x: (sx - this.W / 2) / this.S + this.camX, y: (sy - this.oy) / this.S };
    }

    /* ---- static field layer (cached per theme/teams) ---- */
    buildStatic(game) {
      const theme = RB.THEMES[game.settings.theme] || RB.THEMES.day;
      const key = [game.settings.theme, game.home.color, game.away.color, game.home.abbr, game.away.abbr].join('|');
      if (this.staticLayer && this.staticKey === key) return this.staticLayer;
      const minX = -12, maxX = 112;
      const c = document.createElement('canvas');
      c.width = (maxX - minX) * this.S;
      c.height = this.H;
      const x = c.getContext('2d');
      const X = (fx) => (fx - minX) * this.S;
      const Y = (fy) => this.oy + fy * this.S;
      // stands
      x.fillStyle = theme.stands;
      x.fillRect(0, 0, c.width, c.height);
      const crowdColors = theme.crowd;
      for (let row = 0; row < 2; row++) {
        const y0 = row === 0 ? 6 : this.H - this.oy + 6;
        for (let px = 0; px < c.width; px += 8) {
          for (let py = 0; py < this.oy - 10; py += 8) {
            if (Math.random() < 0.85) {
              x.fillStyle = crowdColors[Math.floor(Math.random() * crowdColors.length)];
              x.fillRect(px + Math.random() * 2, y0 + py, 5, 5);
            }
          }
        }
      }
      // field
      const top = Y(0), h = F.W * this.S;
      for (let fx = -10; fx < 110; fx += 5) {
        x.fillStyle = (Math.floor(fx / 5) % 2 === 0) ? theme.field1 : theme.field2;
        x.fillRect(X(fx), top, 5 * this.S, h);
      }
      // endzones
      x.fillStyle = game.away.color; x.fillRect(X(-10), top, 10 * this.S, h);
      x.fillStyle = game.home.color; x.fillRect(X(100), top, 10 * this.S, h);
      x.save();
      x.fillStyle = 'rgba(255,255,255,0.85)';
      x.font = 'bold 22px "Press Start 2P", monospace';
      x.textAlign = 'center'; x.textBaseline = 'middle';
      x.translate(X(-5), Y(F.MID)); x.rotate(-Math.PI / 2); x.fillText(game.away.abbr, 0, 0); x.restore();
      x.save();
      x.translate(X(105), Y(F.MID)); x.rotate(Math.PI / 2); x.fillStyle = 'rgba(255,255,255,0.85)';
      x.font = 'bold 22px "Press Start 2P", monospace'; x.textAlign = 'center'; x.textBaseline = 'middle';
      x.fillText(game.home.abbr, 0, 0); x.restore();
      // lines
      x.strokeStyle = theme.line;
      for (let fx = 0; fx <= 100; fx += 5) {
        x.lineWidth = fx === 0 || fx === 100 ? 4 : 2;
        x.beginPath(); x.moveTo(X(fx), top); x.lineTo(X(fx), top + h); x.stroke();
      }
      // hash marks
      x.lineWidth = 2;
      for (let fx = 1; fx < 100; fx++) {
        if (fx % 5 === 0) continue;
        for (const hy of [F.MID - 10, F.MID + 10]) {
          x.beginPath(); x.moveTo(X(fx), Y(hy) - 5); x.lineTo(X(fx), Y(hy) + 5); x.stroke();
        }
        x.beginPath(); x.moveTo(X(fx), top + 2); x.lineTo(X(fx), top + 10); x.stroke();
        x.beginPath(); x.moveTo(X(fx), top + h - 2); x.lineTo(X(fx), top + h - 10); x.stroke();
      }
      // numbers
      x.fillStyle = theme.number;
      x.font = 'bold 26px "Press Start 2P", monospace';
      x.textAlign = 'center'; x.textBaseline = 'middle';
      for (let fx = 10; fx < 100; fx += 10) {
        const n = fx <= 50 ? fx : 100 - fx;
        const label = String(n).split('').join(' ');
        x.fillText(label, X(fx), Y(6));
        x.save(); x.translate(X(fx), Y(F.W - 6)); x.rotate(Math.PI); x.fillText(label, 0, 0); x.restore();
      }
      // midfield logo
      x.save();
      x.strokeStyle = theme.number; x.lineWidth = 3;
      x.beginPath(); x.arc(X(50), Y(F.MID), 42, 0, Math.PI * 2); x.stroke();
      x.fillStyle = theme.number; x.font = 'bold 14px "Press Start 2P", monospace';
      x.fillText('RETRO', X(50), Y(F.MID) - 9); x.fillText('BALL', X(50), Y(F.MID) + 9);
      x.restore();
      // goal posts on the end lines
      x.fillStyle = '#ffeb3b';
      for (const gx of [-10, 110]) {
        x.fillRect(X(gx) - 2, Y(F.MID - 3.2), 4, 6.4 * this.S);
        x.beginPath(); x.arc(X(gx), Y(F.MID - 3.2), 5, 0, Math.PI * 2); x.fill();
        x.beginPath(); x.arc(X(gx), Y(F.MID + 3.2), 5, 0, Math.PI * 2); x.fill();
      }
      this.staticLayer = { canvas: c, minX, theme };
      this.staticKey = key;
      return this.staticLayer;
    }

    /* ---- frame ---- */
    draw(game, dt) {
      const ctx = this.ctx;
      this.time += dt;
      const theme = RB.THEMES[game.settings.theme] || RB.THEMES.day;
      const st = this.buildStatic(game);
      // camera
      const focusX = game.ball.holder ? game.ball.holder.x : game.ball.x;
      const half = this.W / (2 * this.S);
      const target = RB.clamp(focusX, st.minX + half, st.minX + st.canvas.width / this.S - half);
      this.camX += (target - this.camX) * Math.min(1, dt * 4);
      ctx.imageSmoothingEnabled = false;
      ctx.clearRect(0, 0, this.W, this.H);
      ctx.drawImage(st.canvas, Math.round(this.W / 2 - (this.camX - st.minX) * this.S), 0);
      const P = (x, y) => this.toScreen(x, y);
      const fieldTop = this.oy, fieldH = F.W * this.S;

      // line of scrimmage + first down marker
      if (game.phase === 'playcall' || game.phase === 'presnap' || game.phase === 'live' || game.phase === 'dead' || game.phase === 'xp') {
        const lx = P(game.los, 0).x;
        ctx.fillStyle = theme.los; ctx.fillRect(Math.round(lx) - 1, fieldTop, 3, fieldH);
        const fx = P(game.firstDown, 0).x;
        ctx.fillStyle = theme.first; ctx.fillRect(Math.round(fx) - 1, fieldTop, 3, fieldH);
      }
      // routes for the user's offense (pre-throw)
      const userOffense = game.isUser(game.possession) && (game.phase === 'presnap' || (game.phase === 'live' && !game.thrown && game.ball.holder && game.ball.holder.state === 'qb'));
      if (userOffense) {
        ctx.setLineDash([4, 6]);
        ctx.lineWidth = 2;
        for (const p of game.players) {
          if (p.team !== game.possession || !p.route) continue;
          ctx.strokeStyle = p === game.target ? 'rgba(255,255,255,0.9)' : 'rgba(255,255,255,0.35)';
          ctx.beginPath();
          const a = P(p.x, p.y); ctx.moveTo(a.x, a.y);
          for (let i = p.routeIdx; i < p.route.length; i++) { const w = P(p.route[i].x, p.route[i].y); ctx.lineTo(w.x, w.y); }
          ctx.stroke();
        }
        ctx.setLineDash([]);
      }
      // ball landing marker
      if (game.ball.state === 'pass') {
        const b = game.ball;
        const lp = P(b.tx, b.ty);
        const r = 10 + Math.sin(this.time * 12) * 3;
        ctx.strokeStyle = 'rgba(255,255,255,0.8)'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.ellipse(lp.x, lp.y, r, r * 0.5, 0, 0, Math.PI * 2); ctx.stroke();
      }
      // target reticle
      if (userOffense && game.target && game.phase === 'live') {
        const tp = P(game.target.x, game.target.y);
        const r = 14 + Math.sin(this.time * 8) * 2;
        ctx.strokeStyle = '#4fc3f7'; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.ellipse(tp.x, tp.y + 4, r, r * 0.5, 0, 0, Math.PI * 2); ctx.stroke();
      }

      // players (sorted by y for overlap)
      const sorted = game.players.slice().sort((a, b) => a.y - b.y);
      for (const p of sorted) this.drawPlayer(ctx, p, game, theme);
      // ball
      this.drawBall(ctx, game);

      // kick animation
      if (this.kickAnim) {
        const k = this.kickAnim;
        k.t += dt;
        const u = Math.min(1, k.t / k.dur);
        const bx = k.x0 + (k.x1 - k.x0) * u, by = k.y0 + (k.y1 - k.y0) * u;
        const bz = Math.sin(u * Math.PI) * 60;
        const sp = P(bx, by);
        ctx.fillStyle = 'rgba(0,0,0,0.25)';
        ctx.beginPath(); ctx.ellipse(sp.x, sp.y + 4, 7, 3, 0, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#8d5524';
        ctx.beginPath(); ctx.ellipse(sp.x, sp.y - bz, 8 + bz * 0.03, 5 + bz * 0.02, 0, 0, Math.PI * 2); ctx.fill();
        if (u >= 1) this.kickAnim = null;
      }
      // floaters
      for (let i = this.floaters.length - 1; i >= 0; i--) {
        const f = this.floaters[i];
        f.t += dt;
        if (f.t > f.life) { this.floaters.splice(i, 1); continue; }
        const a = 1 - f.t / f.life;
        const sp = P(f.x, f.y);
        ctx.globalAlpha = a;
        ctx.font = f.text === '*' ? 'bold 18px monospace' : 'bold 12px "Press Start 2P", monospace';
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(0,0,0,0.7)';
        const ty = sp.y - 26 - f.t * 30;
        ctx.strokeText(f.text, sp.x, ty);
        ctx.fillStyle = f.color; ctx.fillText(f.text, sp.x, ty);
        ctx.globalAlpha = 1;
      }
      // confetti
      for (let i = this.confetti.length - 1; i >= 0; i--) {
        const c = this.confetti[i];
        c.t += dt; c.x += c.vx * dt; c.y += c.vy * dt;
        if (c.t > c.life || c.y > this.H) { this.confetti.splice(i, 1); continue; }
        ctx.fillStyle = c.c; ctx.fillRect(c.x, c.y, c.s, c.s);
      }
      // flash
      if (this.flash > 0) {
        this.flash = Math.max(0, this.flash - dt * 2);
        ctx.fillStyle = `rgba(255,255,255,${this.flash * 0.5})`;
        ctx.fillRect(0, 0, this.W, this.H);
      }
      // dark veil when a menu panel is open
      if (game.veil) {
        ctx.fillStyle = 'rgba(5,8,16,0.55)';
        ctx.fillRect(0, 0, this.W, this.H);
      }
    }

    drawPlayer(ctx, p, game, theme) {
      const S = this.S;
      const sp = this.toScreen(p.x, p.y);
      const px = Math.round(sp.x), py = Math.round(sp.y);
      const team = game.teams[p.team];
      const lying = p.state === 'down';
      const hop = p.state === 'celebrate' ? Math.abs(Math.sin(this.time * 10 + p.id)) * 6 : 0;
      const speed = Math.hypot(p.vx, p.vy);
      const step = speed > 1 ? Math.sin(p.anim * 2.4) * 3 : 0;
      // shadow
      ctx.fillStyle = 'rgba(0,0,0,0.28)';
      ctx.beginPath(); ctx.ellipse(px, py + 2, lying ? 12 : 7, 3, 0, 0, Math.PI * 2); ctx.fill();
      // controlled ring
      if (p === game.controlled) {
        ctx.strokeStyle = '#ffeb3b'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.ellipse(px, py + 2, 10, 4.5, 0, 0, Math.PI * 2); ctx.stroke();
      }
      const by = py - hop;
      const pants = game.settings.theme === 'snow' ? '#90a4ae' : '#f4f4f4';
      const skin = ['#f1c27d', '#c68642', '#8d5524', '#e0ac69'][p.id % 4];
      if (lying) {
        ctx.fillStyle = team.color; ctx.fillRect(px - 9, by - 6, 16, 7);
        ctx.fillStyle = team.accent; ctx.fillRect(px + (p.facing > 0 ? 6 : -13), by - 7, 8, 8);
        ctx.fillStyle = pants; ctx.fillRect(px - 14, by - 5, 7, 5);
        return;
      }
      // legs
      ctx.fillStyle = pants;
      ctx.fillRect(px - 4 + step * 0.5, by - 5, 3, 6);
      ctx.fillRect(px + 1 - step * 0.5, by - 5, 3, 6);
      // jersey
      ctx.fillStyle = team.color; ctx.fillRect(px - 5, by - 14, 10, 10);
      // number
      ctx.fillStyle = this.textColorFor(team.color);
      ctx.font = 'bold 7px "Press Start 2P", monospace';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(String(p.number), px, by - 9);
      // helmet
      ctx.fillStyle = team.accent; ctx.fillRect(px - 4, by - 20, 8, 7);
      ctx.fillStyle = skin; ctx.fillRect(px - 3, by - 14, 6, 2);
      // facemask
      ctx.fillStyle = '#333'; ctx.fillRect(px + (p.facing > 0 ? 3 : -5), by - 16, 2, 4);
      // ball
      if (p.hasBall) {
        ctx.fillStyle = '#8d5524';
        ctx.beginPath(); ctx.ellipse(px + (p.facing > 0 ? -7 : 7), by - 10, 3, 2, 0.4, 0, Math.PI * 2); ctx.fill();
      }
      // engaged spark
      if (p.engagedWith) {
        ctx.fillStyle = Math.sin(this.time * 30) > 0 ? '#ffeb3b' : '#ffffff';
        ctx.fillRect(px - 1, by - 24, 2, 2);
      }
      if (p.stunned > 0) {
        ctx.fillStyle = '#ffeb3b';
        for (let i = 0; i < 3; i++) ctx.fillRect(px - 8 + i * 7 + Math.sin(this.time * 12 + i) * 2, by - 28, 3, 3);
      }
      // controlled arrow
      if (p === game.controlled) {
        ctx.fillStyle = '#ffeb3b';
        const ay = by - 30 + Math.sin(this.time * 6) * 2;
        ctx.beginPath(); ctx.moveTo(px - 6, ay - 6); ctx.lineTo(px + 6, ay - 6); ctx.lineTo(px, ay); ctx.closePath(); ctx.fill();
      }
    }

    textColorFor(hex) {
      const c = RB.hexToRgb(hex);
      return (c.r * 299 + c.g * 587 + c.b * 114) / 1000 > 150 ? '#111' : '#fff';
    }

    drawBall(ctx, game) {
      const b = game.ball;
      if (b.state === 'held' && b.holder) return; // drawn with the player
      const sp = this.toScreen(b.x, b.y);
      if (b.state === 'pass') {
        const z = b.z * this.S * 0.55;
        ctx.fillStyle = 'rgba(0,0,0,0.25)';
        ctx.beginPath(); ctx.ellipse(sp.x, sp.y, 6, 2.5, 0, 0, Math.PI * 2); ctx.fill();
        const sc = 1 + b.z * 0.08;
        ctx.fillStyle = '#8d5524';
        ctx.beginPath(); ctx.ellipse(sp.x, sp.y - z, 6 * sc, 3.6 * sc, Math.atan2(b.ty - b.sy, b.tx - b.sx), 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = '#fff'; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(sp.x - 2, sp.y - z); ctx.lineTo(sp.x + 2, sp.y - z); ctx.stroke();
      } else if (b.state === 'dead' && !b.holder) {
        ctx.fillStyle = '#8d5524';
        ctx.beginPath(); ctx.ellipse(sp.x, sp.y - 2, 6, 3.6, 0.3, 0, Math.PI * 2); ctx.fill();
      } else if (b.state === 'held' && !b.holder) {
        ctx.fillStyle = '#8d5524';
        ctx.beginPath(); ctx.ellipse(sp.x, sp.y - 2, 6, 3.6, 0.3, 0, Math.PI * 2); ctx.fill();
      }
    }
  }

  RB.Render = Render;
})(typeof window !== 'undefined' ? window : globalThis);
