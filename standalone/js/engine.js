/* RETROBALL — core simulation. Pure logic, no DOM: runs in the browser and in Node (test/sim.js). */
(function (g) {
  'use strict';
  const RB = g.RB;
  const F = RB.FIELD;
  const clamp = RB.clamp, dist = RB.dist, norm = RB.norm;

  const ROLE = (RB.ROLES = {
    QB: { speed: 8.4, brk: 0.05, react: 0.4, nums: [7, 12, 5] },
    RB: { speed: 9.1, brk: 0.22, react: 0.4, nums: [22, 28, 30] },
    WR: { speed: 9.4, brk: 0.1, react: 0.4, nums: [11, 80, 88, 83] },
    TE: { speed: 8.3, brk: 0.14, react: 0.4, nums: [85, 87] },
    OL: { speed: 7.3, brk: 0.02, react: 0.4, nums: [62, 64, 66, 68, 70] },
    DL: { speed: 8.0, brk: 0.02, react: 0.05, nums: [90, 94, 97, 99] },
    LB: { speed: 8.5, brk: 0.02, react: 0.35, nums: [52, 55, 58] },
    CB: { speed: 9.4, brk: 0.05, react: 0.65, nums: [21, 24, 27] },
    S: { speed: 9.2, brk: 0.05, react: 0.85, nums: [31, 36] },
    K: { speed: 8.0, brk: 0.02, react: 0.4, nums: [3] },
  });

  const emptyStats = () => ({
    passAtt: 0, passComp: 0, passYds: 0, rushAtt: 0, rushYds: 0, ints: 0, tds: 0,
    firstDowns: 0, sacks: 0, plays: 0, fgMade: 0, fgAtt: 0, xpMade: 0, xpAtt: 0,
  });

  class Game {
    constructor(opts = {}) {
      this.rng = new RB.RNG(opts.seed || (Math.random() * 2147483647) | 0);
      this.settings = RB.Settings.merge(opts.settings || {});
      this.home = { id: 0, name: this.settings.teamName, abbr: this.settings.teamAbbr, color: this.settings.teamColor, accent: this.settings.teamAccent };
      this.away = { id: 1, name: this.settings.oppName, abbr: this.settings.oppAbbr, color: this.settings.oppColor, accent: this.settings.oppAccent };
      if (opts.home) Object.assign(this.home, opts.home);
      if (opts.away) Object.assign(this.away, opts.away);
      this.teams = [this.home, this.away];
      this.userTeam = opts.userTeam === undefined ? 0 : opts.userTeam; // null = full AI (demo / tests)
      this.quarterLength = this.settings.quarterLength;
      this.score = [0, 0];
      this.stats = [emptyStats(), emptyStats()];
      this.quarter = 1;
      this.clock = this.quarterLength;
      this.firstPossession = this.rng.chance(0.5) ? 0 : 1;
      this.possession = this.firstPossession;
      this.los = this.possession === 0 ? 25 : 75;
      this.down = 1;
      this.firstDown = this.possession === 0 ? 35 : 65;
      this.players = [];
      this.byKey = {};
      this.ball = { state: 'dead', x: this.los, y: F.MID, z: 0, holder: null };
      this.controlled = null;
      this.input = { x: 0, y: 0 };
      this.events = [];
      this.phase = 'dead';
      this.phaseTimer = 2.2;
      this.banner = { title: 'KICKOFF', sub: this.teams[this.possession].abbr + ' RECEIVE', kind: 'info' };
      this.afterDead = () => this.startDrive(this.possession, this.yard(this.possession, 25));
      this.play = null; this.playT = 0; this.offDir = 1; this.playOffense = this.possession; this.playSide = 1;
      this.target = null; this.aiTimer = 0; this.twoPt = false; this.kick = null;
      this.thrown = false; this.turnover = null; this.carrierLiveAt = null; this.catchMade = false;
      this.finished = false; this.winner = null; this.driveStart = null; this.lastResult = null;
    }

    /* ---------- helpers ---------- */
    dirOf(team) { return team === 0 ? 1 : -1; }
    yard(team, own) { return team === 0 ? own : 100 - own; }
    toOwn(team, x) { return team === 0 ? x : 100 - x; }
    goalOf(team) { return team === 0 ? 100 : 0; }
    isUser(team) { return this.userTeam !== null && team === this.userTeam; }
    diff() { return RB.DIFFICULTY[this.settings.difficulty] || RB.DIFFICULTY.normal; }
    mod(id) { return !!(this.settings.mods && this.settings.mods[id]); }
    speedOf(p) {
      let s = ROLE[p.role].speed;
      const d = this.diff();
      if (this.userTeam !== null) {
        if (p.team === this.userTeam) s *= this.settings.difficulty === 'hard' ? 0.97 : 1;
        else s *= d.aiSpeed;
      }
      if (p === this.controlled) s *= 1.04;
      return s;
    }
    scoreLine() { return `${this.teams[0].abbr} ${this.score[0]} — ${this.score[1]} ${this.teams[1].abbr}`; }
    get downText() {
      const dir = this.dirOf(this.possession);
      const toGo = Math.max(1, Math.ceil((this.firstDown - this.los) * dir));
      const goal = this.firstDown === this.goalOf(this.possession);
      return `${RB.ordinal(this.down)} & ${goal ? 'GOAL' : toGo}`;
    }
    get spotText() {
      const own = this.toOwn(this.possession, this.los);
      return own <= 50 ? `OWN ${Math.round(own)}` : `OPP ${Math.round(100 - own)}`;
    }
    yardsToEnd() { const d = this.dirOf(this.possession); return d > 0 ? 100 - this.los : this.los; }
    fgDistance() { return this.yardsToEnd() + 17; }
    nearestOpponentDist(p) {
      let m = Infinity;
      for (const q of this.players) {
        if (q.team === p.team || q.state === 'down' || q.engagedWith) continue;
        const d = dist(p.x, p.y, q.x, q.y);
        if (d < m) m = d;
      }
      return m;
    }
    eligibleReceivers() {
      return this.players
        .filter((p) => p.team === this.possession && (p.role === 'WR' || p.role === 'TE' || p.role === 'RB'))
        .sort((a, b) => a.y - b.y);
    }
    defaultTarget() {
      let best = null, bo = -1;
      for (const p of this.eligibleReceivers()) {
        const o = this.nearestOpponentDist(p);
        if (o > bo) { bo = o; best = p; }
      }
      return best;
    }

    /* ---------- main update ---------- */
    update(dt) {
      switch (this.phase) {
        case 'dead':
          this.phaseTimer -= dt;
          if (this.phaseTimer <= 0) {
            const f = this.afterDead;
            this.afterDead = null;
            if (f) f();
            else this.toPlaycall(0);
          }
          break;
        case 'playcall':
          if (!this.isUser(this.possession)) {
            this.aiTimer -= dt;
            if (this.aiTimer <= 0) this.choosePlay(this.aiChoosePlay());
          }
          break;
        case 'presnap':
          if (!this.isUser(this.possession)) {
            this.aiTimer -= dt;
            if (this.aiTimer <= 0) this.snap();
          }
          break;
        case 'live':
          this.updateLive(dt);
          break;
        case 'kick':
          this.updateKick(dt);
          break;
        case 'xp':
          if (!this.isUser(this.possession)) {
            this.aiTimer -= dt;
            if (this.aiTimer <= 0) this.chooseXP(this.aiChooseXP());
          }
          break;
        default:
          break;
      }
    }

    /* ---------- drive / play flow ---------- */
    startDrive(team, x) {
      if (this.checkQuarter()) return;
      this.possession = team;
      this.los = clamp(x, 1, 99);
      this.down = 1;
      const dir = this.dirOf(team);
      this.firstDown = dir > 0 ? Math.min(this.los + 10, 100) : Math.max(this.los - 10, 0);
      this.twoPt = false;
      this.play = null;
      this.players = [];
      this.byKey = {};
      this.controlled = null;
      this.ball = { state: 'dead', x: this.los, y: F.MID, z: 0, holder: null };
      this.driveStart = { team, x: this.los };
      this.toPlaycall(0);
    }

    toPlaycall(runoff) {
      if (this.checkQuarter()) return;
      if (runoff) this.clock = Math.max(0, this.clock - runoff);
      this.phase = 'playcall';
      this.aiTimer = this.isUser(this.possession) ? 0 : 0.8 + this.rng.range(0, 0.6);
      this.controlled = null;
    }

    checkQuarter() {
      if (this.phase === 'gameover') return true;
      if (this.quarter === 5 && this.score[0] !== this.score[1]) { this.gameOver(); return true; }
      if (this.clock > 0) return false;
      const next = () => this.toPlaycall(0);
      if (this.quarter === 1 || this.quarter === 3) {
        this.quarter++;
        this.clock = this.quarterLength;
        this.banner = { title: `END OF Q${this.quarter - 1}`, sub: this.scoreLine(), kind: 'info' };
        this.phase = 'dead';
        this.phaseTimer = 2.2;
        this.afterDead = next;
        return true;
      }
      if (this.quarter === 2) {
        this.quarter = 3;
        this.clock = this.quarterLength;
        this.banner = { title: 'HALFTIME', sub: this.scoreLine(), kind: 'info' };
        this.phase = 'dead';
        this.phaseTimer = 3.0;
        const t = 1 - this.firstPossession;
        this.afterDead = () => this.startDrive(t, this.yard(t, 25));
        return true;
      }
      if (this.quarter === 4) {
        if (this.score[0] !== this.score[1]) { this.gameOver(); return true; }
        this.quarter = 5;
        this.clock = 120;
        const t = this.rng.chance(0.5) ? 0 : 1;
        this.banner = { title: 'OVERTIME', sub: `${this.teams[t].abbr} GET THE BALL · FIRST SCORE WINS`, kind: 'info' };
        this.phase = 'dead';
        this.phaseTimer = 2.8;
        this.afterDead = () => this.startDrive(t, this.yard(t, 25));
        return true;
      }
      this.gameOver();
      return true;
    }

    gameOver() {
      this.phase = 'gameover';
      this.finished = true;
      this.winner = this.score[0] > this.score[1] ? 0 : this.score[1] > this.score[0] ? 1 : null;
      this.banner = { title: 'FINAL', sub: this.scoreLine(), kind: 'final' };
      this.events.push({ type: 'final' });
    }

    choosePlay(id) {
      if (this.phase !== 'playcall') return false;
      const play = RB.getPlay(id);
      if (!play) return false;
      if (this.twoPt && (play.type === 'punt' || play.type === 'fg')) return false;
      this.play = play;
      this.lastResult = null;
      if (play.type === 'punt') return this.doPunt();
      if (play.type === 'fg') return this.startKick('fg');
      this.setupFormation(play);
      this.phase = 'presnap';
      this.aiTimer = this.isUser(this.possession) ? 0 : 1.0 + this.rng.range(0, 0.8);
      return true;
    }

    makePlayer(id, team, spec, facing) {
      const nums = ROLE[spec.role].nums;
      return {
        id, team, role: spec.role, key: spec.key, number: nums[id % nums.length],
        x: spec.x, y: spec.y, vx: 0, vy: 0, mx: 0, my: 0, mmult: 0, facing,
        route: spec.route || null, routeIdx: 0, path: spec.path || null, pathIdx: 0,
        state: 'idle', cover: null, zoneAbs: spec.zone ? { x: spec.zone[0], y: spec.zone[1] } : null, assign: null,
        engagedWith: null, blockTimer: 0, shedTimer: 0, noBlock: null, noBlockT: 0,
        stunned: 0, slowT: 0, reactT: 0, releaseT: 0, scramble: false, hasBall: false, anim: 0,
        catchX: 0, catchY: 0,
      };
    }

    setupFormation(play) {
      const team = this.possession, def = 1 - team, dir = this.dirOf(team);
      this.offDir = dir;
      this.playOffense = team;
      this.playSide = this.rng.chance(0.5) ? 1 : -1;
      const cov = this.rng.chance(0.5) ? 'man' : 'zone';
      const players = [];
      let id = 0;
      for (const s of RB.buildOffense(this.los, dir, play, this.playSide)) players.push(this.makePlayer(id++, team, s, dir));
      for (const s of RB.buildDefense(this.los, dir, cov)) players.push(this.makePlayer(id++, def, s, -dir));
      this.players = players;
      this.byKey = {};
      for (const p of players) this.byKey[p.team + ':' + p.key] = p;
      for (const p of players) if (p.team === def && p.coverKey) p.cover = this.byKey[team + ':' + p.coverKey] || null;
      // pass protection: match defensive linemen to offensive linemen by lateral position
      const ols = players.filter((p) => p.team === team && p.role === 'OL').sort((a, b) => a.y - b.y);
      const dls = players.filter((p) => p.team === def && p.role === 'DL').sort((a, b) => a.y - b.y);
      const off0 = Math.floor((ols.length - dls.length) / 2);
      dls.forEach((dl, i) => { if (ols[off0 + i]) ols[off0 + i].assign = dl; });
      this.ball = { state: 'dead', x: this.los, y: F.MID, z: 0, holder: null };
      this.target = this.defaultTarget();
      if (this.isUser(team)) this.controlled = this.byKey[team + ':QB'];
      else if (this.isUser(def)) this.controlled = this.pickDefender();
      else this.controlled = null;
      this.playT = 0;
      this.thrown = false;
      this.turnover = null;
      this.carrierLiveAt = null;
      this.catchMade = false;
    }

    pickDefender() {
      const def = 1 - this.possession;
      const cands = this.players.filter((p) => p.team === def && p.state !== 'down' && p !== this.controlled);
      if (!cands.length) return null;
      // default: nearest linebacker/safety to the ball
      let best = null, bd = Infinity;
      for (const p of cands) {
        const d = dist(p.x, p.y, this.ball.x, this.ball.y) + (p.role === 'DL' ? 30 : 0);
        if (d < bd) { bd = d; best = p; }
      }
      return best;
    }

    snap() {
      if (this.phase !== 'presnap' || !this.play) return;
      this.phase = 'live';
      this.playT = 0;
      const team = this.possession, def = 1 - team, play = this.play;
      const qb = this.byKey[team + ':QB'];
      const d = this.diff();
      this.ball.state = 'held';
      this.ball.holder = qb;
      qb.hasBall = true;
      const isRun = play.type === 'run';
      for (const p of this.players) {
        p.reactT = 0;
        if (p.team === team) {
          switch (p.role) {
            case 'OL': p.state = 'block'; break;
            case 'QB': p.state = isRun ? (play.carrier === 'QB' ? 'carry' : 'fake') : 'qb'; break;
            case 'RB': p.state = isRun ? (play.carrier === 'RB' ? 'carry' : 'block') : 'block'; p.releaseT = 1.4; break;
            default: p.state = isRun ? 'block' : 'route'; break;
          }
          if (p.state === 'carry') {
            qb.hasBall = false;
            this.ball.holder = p;
            p.hasBall = true;
            if (this.isUser(team)) this.controlled = p;
          }
        } else {
          p.reactT = (ROLE[p.role].react || 0.4) * (this.isUser(def) ? 1.0 : d.react);
          p.state = p.role === 'DL' ? 'rush' : p.cover ? 'cover' : 'zone';
        }
      }
      this.carrierLiveAt = isRun ? 0 : null;
      this.stats[team].plays++;
      if (isRun) this.stats[team].rushAtt++;
      this.events.push({ type: 'snap' });
    }

    /* ---------- live play ---------- */
    updateLive(dt) {
      this.playT += dt;
      this.clock = Math.max(0, this.clock - dt);
      const holder = this.ball.holder;
      // QB scrambling past the line turns the play into a run
      if (holder && holder.role === 'QB' && !this.thrown && this.carrierLiveAt === null &&
          (holder.x - this.los) * this.dirOf(holder.team) > 0.5) {
        this.carrierLiveAt = this.playT;
        holder.state = 'carry';
        for (const p of this.players) if (p.team === holder.team && p.state === 'route') p.state = 'block';
        this.events.push({ type: 'scramble' });
      }
      if (this.ball.state === 'pass') this.updateBall(dt);
      if (this.phase !== 'live') return;

      for (const p of this.players) {
        p.mx = 0; p.my = 0; p.mmult = 0;
        if (p.state === 'down') continue;
        if (p.stunned > 0) p.stunned -= dt;
        if (p.slowT > 0) p.slowT -= dt;
        if (p.shedTimer > 0) p.shedTimer -= dt;
        if (p.noBlockT > 0) p.noBlockT -= dt;
        if (p === this.controlled) this.controlledMove(p);
        else this.aiMove(p, dt);
      }
      this.integrate(dt);
      this.separate();
      this.checkEngagements(dt);
      this.checkTackle();
      if (this.phase !== 'live') return;
      this.checkBounds();
    }

    setMove(p, nx, ny, mult) { p.mx = nx; p.my = ny; p.mmult = mult; }
    moveToward(p, tx, ty, mult) {
      const dx = tx - p.x, dy = ty - p.y;
      const d = Math.hypot(dx, dy);
      if (d < 0.15) return;
      this.setMove(p, dx / d, dy / d, mult);
    }

    controlledMove(p) {
      const inp = this.input;
      const m = Math.hypot(inp.x, inp.y);
      if (m > 0.1) {
        const n = norm(inp.x, inp.y);
        this.setMove(p, n.x, n.y, 1);
      } else if (p.state === 'qb' && this.playT < 1.2) {
        const dropX = this.los - this.offDir * 7;
        if (Math.abs(p.x - dropX) > 0.5) this.moveToward(p, dropX, p.y, 0.7);
      }
    }

    aiMove(p, dt) {
      const holder = this.ball.holder;
      if (holder && holder.team !== p.team && this.carrierLiveAt !== null &&
          (p.state === 'cover' || p.state === 'zone' || p.state === 'rush') &&
          this.playT - this.carrierLiveAt >= p.reactT) p.state = 'chase';
      if (p.role === 'RB' && p.state === 'block' && p.route) {
        p.releaseT -= dt;
        if (p.releaseT <= 0 && !this.thrown) p.state = 'route';
      }
      switch (p.state) {
        case 'route': this.runRoute(p); break;
        case 'goCatch': this.moveToward(p, p.catchX, p.catchY, 1); break;
        case 'block': this.doBlock(p); break;
        case 'cover': this.doCover(p); break;
        case 'zone': this.doZone(p); break;
        case 'rush': if (holder) this.moveToward(p, holder.x + holder.vx * 0.15, holder.y + holder.vy * 0.15, 1); break;
        case 'chase': if (holder) this.moveToward(p, holder.x + holder.vx * 0.35, holder.y + holder.vy * 0.35, 1); break;
        case 'carry': this.steerCarrier(p); break;
        case 'qb': this.aiQB(p, dt); break;
        case 'fake': this.doFake(p); break;
        default: break;
      }
    }

    runRoute(p) {
      if (!p.route || p.routeIdx >= p.route.length) {
        // route done: work back to the ball if the QB is scrambling, otherwise hold
        const holder = this.ball.holder;
        if (holder && holder.team === p.team && holder.state === 'carry') {
          this.moveToward(p, holder.x + this.offDir * 4, p.y + (holder.y - p.y) * 0.3, 0.7);
        }
        return;
      }
      const w = p.route[p.routeIdx];
      if (dist(p.x, p.y, w.x, w.y) < 0.6) { p.routeIdx++; return; }
      this.moveToward(p, w.x, w.y, 1);
    }

    doFake(p) {
      this.moveToward(p, this.los - this.offDir * 5, F.MID - this.playSide * 4, 0.7);
      if (this.playT > 1.3) p.state = 'block';
    }

    doBlock(p) {
      if (p.engagedWith) { this.moveToward(p, p.engagedWith.x, p.engagedWith.y, 0.5); return; }
      const holder = this.ball.holder;
      const protect = holder && holder.team === p.team ? holder : (this.byKey[p.team + ':QB'] || p);
      let o = null;
      const isPassPro = p.role === 'OL' && this.play && this.play.type === 'pass' && !this.thrown;
      if (isPassPro && p.assign && p.assign.state !== 'down' && !p.assign.engagedWith) o = p.assign;
      if (!o) {
        const isRunBlock = p.role === 'OL' && this.play && this.play.type === 'run';
        let best = Infinity, bestFar = Infinity, oFar = null;
        for (const q of this.players) {
          if (q.team === p.team || q.state === 'down' || q.engagedWith || q === holder) continue;
          if (p.noBlock === q && p.noBlockT > 0) continue;
          const sc = dist(p.x, p.y, q.x, q.y) + 0.6 * dist(q.x, q.y, protect.x, protect.y);
          if (sc < bestFar) { bestFar = sc; oFar = q; }
          if (isRunBlock && (q.x - this.los) * this.offDir > 8) continue;
          if (sc < best) { best = sc; o = q; }
        }
        if (!o) o = oFar;
      }
      if (!o) return;
      const v = norm(protect.x - o.x, protect.y - o.y);
      this.moveToward(p, o.x + v.x * 0.55, o.y + v.y * 0.55, 1);
    }

    doCover(p) {
      let rec = p.cover;
      if (!rec || rec.state === 'down') {
        rec = null;
        let bd = Infinity;
        for (const q of this.players) {
          if (q.team === p.team || q.role === 'OL' || (q.state !== 'route' && q.state !== 'goCatch')) continue;
          const d = dist(p.x, p.y, q.x, q.y);
          if (d < bd) { bd = d; rec = q; }
        }
        p.cover = rec;
      }
      if (!rec) return;
      this.moveToward(p, rec.x + rec.vx * 0.35 + this.offDir * 0.5, rec.y + rec.vy * 0.35, 1);
    }

    doZone(p) {
      const z = p.zoneAbs || { x: this.los + this.offDir * 10, y: F.MID };
      const depth = (z.x - this.los) * this.offDir;
      let rec = null;
      if (depth >= 14) {
        // deep safety: carry the deepest route runner on your half of the field
        const side = z.y <= F.MID ? -1 : 1;
        let best = 2;
        for (const q of this.players) {
          if (q.team === p.team || q.role === 'OL' || (q.state !== 'route' && q.state !== 'goCatch')) continue;
          if ((q.y - F.MID) * side < -3) continue;
          const qd = (q.x - this.los) * this.offDir;
          if (qd > best) { best = qd; rec = q; }
        }
        if (rec) { this.moveToward(p, rec.x + rec.vx * 0.4 + this.offDir * 1.6, rec.y + rec.vy * 0.4, 1); return; }
      } else {
        let bd = 9;
        for (const q of this.players) {
          if (q.team === p.team || q.role === 'OL' || (q.state !== 'route' && q.state !== 'goCatch')) continue;
          const d = dist(q.x, q.y, z.x, z.y);
          if (d < bd) { bd = d; rec = q; }
        }
        if (rec) { this.moveToward(p, rec.x + rec.vx * 0.35 + this.offDir * 0.6, rec.y + rec.vy * 0.35, 1); return; }
      }
      if (dist(p.x, p.y, z.x, z.y) > 1.0) this.moveToward(p, z.x, z.y, 0.9);
    }

    steerCarrier(p) {
      const dir = this.dirOf(p.team);
      if (p.path && p.pathIdx < p.path.length && this.playT < 2.2) {
        const w = p.path[p.pathIdx];
        if (dist(p.x, p.y, w.x, w.y) < 0.8) p.pathIdx++;
        else { this.moveToward(p, w.x, w.y, 1); return; }
      }
      let fx = dir, fy = 0;
      for (const o of this.players) {
        if (o.team === p.team || o.state === 'down' || o.engagedWith) continue;
        const dx = p.x - o.x, dy = p.y - o.y;
        const d = Math.hypot(dx, dy);
        if (d < 7 && d > 0.01) {
          const w = ((7 - d) / 7) * 2.2;
          fx += (dx / d) * w;
          fy += (dy / d) * w;
        }
      }
      if (p.y < 6) fy += (6 - p.y) * 0.4;
      if (p.y > F.W - 6) fy -= (p.y - (F.W - 6)) * 0.4;
      const n = norm(fx, fy);
      this.setMove(p, n.x, n.y, 1);
    }

    aiQB(p, dt) {
      const dir = this.offDir, rng = this.rng, d = this.diff();
      const skill = this.isUser(p.team) ? 0.85 : d.qbSkill;
      if (p.scramble) return this.steerCarrier(p);
      const dropX = this.los - dir * 8;
      if (this.playT < 1.4 && Math.abs(p.x - dropX) > 0.5) this.moveToward(p, dropX, F.MID + (p.y - F.MID) * 0.5, 0.8);
      const pressure = this.nearestOpponentDist(p) < 2.6;
      let best = null, bestOpen = -1;
      for (const q of this.players) {
        if (q.team !== p.team || q === p || q.role === 'OL' || q.state === 'down' || q.engagedWith) continue;
        if (q.state !== 'route' && q.state !== 'goCatch') continue;
        if (q.releaseT > 0) continue;
        const od = this.nearestOpponentDist(q);
        const sc = od + Math.max(0, (q.x - this.los) * dir) * 0.05;
        if (sc > bestOpen) { bestOpen = sc; best = q; }
      }
      const thr = 2.4 + skill * 1.6;
      if (best && this.playT > 0.8 && bestOpen > thr && rng.chance(skill * dt * 2.5)) return this.throwTo(best);
      if (pressure && best && bestOpen > 2.4 && rng.chance(dt * 5)) return this.throwTo(best);
      if (pressure && rng.chance(dt * 2)) { p.scramble = true; return this.steerCarrier(p); }
      if (this.playT > 3.4) {
        if (best && bestOpen > 1.6) return this.throwTo(best);
        p.scramble = true;
        return this.steerCarrier(p);
      }
    }

    throwTo(rec) {
      const qb = this.ball.holder;
      if (!qb || this.ball.state !== 'held' || !rec || rec.state === 'down') return false;
      if ((qb.x - this.los) * this.dirOf(qb.team) > 0) return false; // past the line: no passing
      const speed = 24 * (this.mod('rocketArm') && this.isUser(qb.team) ? 1.35 : 1);
      let T = 0.7, tx = rec.x, ty = rec.y;
      for (let i = 0; i < 2; i++) {
        tx = rec.x + rec.vx * T;
        ty = rec.y + rec.vy * T;
        T = clamp(dist(qb.x, qb.y, tx, ty) / speed, 0.4, 2.4);
      }
      const d = dist(qb.x, qb.y, tx, ty);
      let err = 0.35 + d * 0.035;
      if (this.nearestOpponentDist(qb) < 2.5) err += 0.9;
      if (!this.isUser(qb.team)) err += (1 - this.diff().qbSkill) * 1.2;
      tx = clamp(tx + this.rng.range(-err, err), -8, 108);
      ty = clamp(ty + this.rng.range(-err, err), 0.8, F.W - 0.8);
      qb.hasBall = false;
      qb.state = 'idle';
      this.ball = { state: 'pass', x: qb.x, y: qb.y, z: 1.2, sx: qb.x, sy: qb.y, tx, ty, T, t: 0, h: 1.5 + d * 0.12, target: rec, holder: null };
      this.thrown = true;
      this.stats[qb.team].passAtt++;
      rec.state = 'goCatch';
      rec.catchX = tx;
      rec.catchY = ty;
      for (const p of this.players) {
        if (p === rec || p.state === 'down') continue;
        if (p.team === qb.team && p.state === 'route' && dist(p.x, p.y, tx, ty) < 7) { p.state = 'goCatch'; p.catchX = tx; p.catchY = ty; }
        if (p.team !== qb.team && (p.state === 'cover' || p.state === 'zone') && dist(p.x, p.y, tx, ty) < 11) { p.state = 'goCatch'; p.catchX = tx; p.catchY = ty; }
      }
      this.events.push({ type: 'throw' });
      return true;
    }

    updateBall(dt) {
      const b = this.ball;
      b.t += dt;
      const k = Math.min(1, b.t / b.T);
      b.x = b.sx + (b.tx - b.sx) * k;
      b.y = b.sy + (b.ty - b.sy) * k;
      b.z = 1 + b.h * 4 * k * (1 - k);
      if (b.t >= b.T) this.resolveCatch();
    }

    resolveCatch() {
      const b = this.ball;
      const off = b.target.team;
      const cands = [];
      for (const p of this.players) {
        if (p.state === 'down' || p.engagedWith) continue;
        const r = p.team === off ? (this.mod('magnetHands') && this.isUser(off) ? 2.0 : 1.6) : 1.0;
        const d = dist(p.x, p.y, b.tx, b.ty);
        if (d < r) cands.push({ p, d });
      }
      cands.sort((a, c) => a.d - c.d);
      if (!cands.length) { this.events.push({ type: 'incomplete', x: b.tx, y: b.ty }); return this.endPlay({ kind: 'incomplete' }); }
      const offC = cands.filter((c) => c.p.team === off), defC = cands.filter((c) => c.p.team !== off);
      if (offC.length && (!defC.length || offC[0].d <= defC[0].d + 0.3)) {
        const rec = offC[0].p;
        const contested = defC.length > 0 && defC[0].d < 2.2;
        if (this.rng.chance(contested ? 0.55 : 0.92)) return this.complete(rec);
        if (defC.length && this.rng.chance(0.3)) return this.intercept(defC[0].p);
        this.events.push({ type: 'drop', x: b.tx, y: b.ty });
        return this.endPlay({ kind: 'incomplete' });
      }
      const dc = defC[0];
      if (this.rng.chance(dc.d < 0.7 ? 0.65 : 0.4)) return this.intercept(dc.p);
      this.events.push({ type: 'incomplete', x: b.tx, y: b.ty });
      return this.endPlay({ kind: 'incomplete' });
    }

    setCarrier(p, mode) {
      this.ball.holder = p;
      this.ball.state = 'held';
      p.hasBall = true;
      p.state = 'carry';
      p.route = null;
      p.path = null;
      p.scramble = false;
      this.carrierLiveAt = this.playT;
      for (const q of this.players) {
        if (q === p || q.state === 'down' || q.engagedWith) continue;
        if (q.team === p.team) q.state = (q.role === 'QB' && mode === 'catch') ? 'idle' : 'block';
        else q.state = 'chase';
      }
      if (mode === 'int') { this.turnover = 'int'; this.stats[this.playOffense].ints++; }
      if (this.isUser(p.team)) this.controlled = p;
    }

    complete(rec) {
      this.catchMade = true;
      this.stats[rec.team].passComp++;
      // defender right on top of him: chance to be hit immediately as he secures it
      let hit = null, hd = 1.3;
      for (const q of this.players) {
        if (q.team === rec.team || q.state === 'down' || q.engagedWith || q.stunned > 0) continue;
        const d = dist(q.x, q.y, rec.x, rec.y);
        if (d < hd) { hd = d; hit = q; }
      }
      this.setCarrier(rec, 'catch');
      this.events.push({ type: 'catch', x: rec.x, y: rec.y });
      if (hit && this.rng.chance(0.45)) {
        this.ball.x = rec.x; this.ball.y = rec.y;
        return this.endPlay({ kind: 'tackle', holder: rec, tackler: hit, spotX: rec.x, spotY: rec.y });
      }
    }

    intercept(p) {
      this.setCarrier(p, 'int');
      this.events.push({ type: 'int', x: p.x, y: p.y });
    }

    integrate(dt) {
      const k = Math.min(1, dt * 9);
      for (const p of this.players) {
        if (p.state === 'down') { p.vx = 0; p.vy = 0; continue; }
        let sp = this.speedOf(p) * p.mmult;
        if (p.state === 'chase') sp *= 1.06;
        if (p.engagedWith) sp *= p.state === 'block' ? 0.45 : 0.18;
        if (p.stunned > 0) sp = 0;
        if (p.slowT > 0) sp *= 0.6;
        p.vx += (p.mx * sp - p.vx) * k;
        p.vy += (p.my * sp - p.vy) * k;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        const spd = Math.hypot(p.vx, p.vy);
        if (Math.abs(p.vx) > 0.8) p.facing = p.vx > 0 ? 1 : -1;
        p.anim += spd * dt;
        p.x = clamp(p.x, -12, 112);
        p.y = clamp(p.y, -3, F.W + 3);
      }
    }

    separate() {
      const ps = this.players, n = ps.length, min = 0.75;
      for (let i = 0; i < n; i++) {
        const a = ps[i];
        if (a.state === 'down') continue;
        for (let j = i + 1; j < n; j++) {
          const b = ps[j];
          if (b.state === 'down') continue;
          const dx = b.x - a.x, dy = b.y - a.y;
          const d = Math.hypot(dx, dy);
          if (d < min) {
            const push = (min - d) / 2;
            const nx = d > 1e-4 ? dx / d : 1, ny = d > 1e-4 ? dy / d : 0;
            a.x -= nx * push; a.y -= ny * push;
            b.x += nx * push; b.y += ny * push;
          }
        }
      }
    }

    checkEngagements(dt) {
      const holder = this.ball.holder;
      for (const p of this.players) {
        if (p.state !== 'block' || p.engagedWith) continue;
        for (const o of this.players) {
          if (o.team === p.team || o.state === 'down' || o.engagedWith || o.shedTimer > 0 || o === holder) continue;
          if (p.noBlock === o && p.noBlockT > 0) continue;
          if (dist(p.x, p.y, o.x, o.y) < 0.9) {
            p.engagedWith = o;
            o.engagedWith = p;
            let shed = this.isUser(p.team) ? this.diff().shed : 1.0;
            if (this.mod('steamroll') && this.isUser(p.team)) shed *= 1.3;
            p.blockTimer = this.rng.range(0.7, 1.9) * shed;
            break;
          }
        }
      }
      for (const p of this.players) {
        if (!p.engagedWith || p.state !== 'block') continue;
        p.blockTimer -= dt;
        if (p.blockTimer <= 0) {
          const o = p.engagedWith;
          p.engagedWith = null;
          o.engagedWith = null;
          o.shedTimer = 0.8;
          p.noBlock = o;
          p.noBlockT = 0.8;
          if (holder) {
            if (o !== holder) o.state = holder.team === o.team ? 'block' : 'chase';
            if (p !== holder) p.state = holder.team === p.team ? 'block' : 'chase';
          }
          this.events.push({ type: 'shed', x: p.x, y: p.y });
        }
      }
    }

    checkTackle() {
      const h = this.ball.holder;
      if (!h || this.phase !== 'live') return;
      for (const o of this.players) {
        if (o.team === h.team || o.state === 'down' || o.engagedWith || o.stunned > 0) continue;
        if (dist(o.x, o.y, h.x, h.y) >= 0.85) continue;
        let brk = ROLE[h.role].brk;
        if (this.isUser(h.team)) brk = brk * (this.diff().userBrk / 0.2);
        if (this.mod('steamroll') && this.isUser(h.team)) brk += 0.15;
        if (this.rng.chance(brk)) {
          o.stunned = 0.9;
          h.slowT = 0.25;
          this.events.push({ type: 'broken', x: h.x, y: h.y });
          continue;
        }
        const behind = (this.los - h.x) * this.dirOf(h.team) > 0.3;
        const kind = (this.play.type === 'pass' && h.role === 'QB' && !this.thrown && behind) ? 'sack' : 'tackle';
        this.events.push({ type: 'tackle', x: h.x, y: h.y });
        return this.endPlay({ kind, holder: h, tackler: o, spotX: h.x, spotY: h.y });
      }
    }

    checkBounds() {
      const h = this.ball.holder;
      if (!h) return;
      const dir = this.dirOf(h.team);
      if ((dir > 0 && h.x >= 100) || (dir < 0 && h.x <= 0)) return this.scoreTD(h);
      if (h.y <= 0.15 || h.y >= F.W - 0.15) {
        return this.endPlay({ kind: 'oob', holder: h, spotX: h.x, spotY: clamp(h.y, 1, F.W - 1) });
      }
    }

    /* ---------- results ---------- */
    creditYards(team, yards, kind) {
      const st = this.stats[team];
      if (kind === 'sack') { st.passYds += yards; st.sacks++; }
      else if (kind === 'pass') st.passYds += yards;
      else st.rushYds += yards;
    }

    scoreTD(h) {
      const team = h.team, dir = this.dirOf(team), other = 1 - team;
      const yards = Math.round((this.goalOf(team) - this.los) * dir);
      if (this.twoPt) {
        this.score[team] += 2;
        this.banner = { title: 'TWO-POINT GOOD!', sub: this.teams[team].name, kind: 'td' };
        this.phase = 'dead';
        this.phaseTimer = 2.2;
        this.events.push({ type: 'td' });
        this.afterDead = () => this.startDrive(other, this.yard(other, 25));
        return;
      }
      this.score[team] += 6;
      this.stats[team].tds++;
      if (this.turnover !== 'int') this.creditYards(team, yards, this.thrown ? 'pass' : 'run');
      h.state = 'celebrate';
      for (const p of this.players) if (p.team === team && p.state !== 'down' && dist(p.x, p.y, h.x, h.y) < 8) p.state = 'celebrate';
      this.banner = { title: 'TOUCHDOWN!', sub: this.teams[team].name.toUpperCase(), kind: 'td' };
      this.phase = 'dead';
      this.phaseTimer = 2.8;
      this.events.push({ type: 'td', x: h.x, y: h.y, team });
      this.afterDead = () => this.beginXP(team);
    }

    beginXP(team) {
      this.phase = 'xp';
      this.twoPt = false;
      this.banner = { title: 'EXTRA POINT', sub: 'KICK FOR 1 OR GO FOR 2?', kind: 'info' };
      this.aiTimer = 1.2;
    }

    aiChooseXP() {
      const team = this.possession, diff = this.score[team] - this.score[1 - team];
      if (this.quarter >= 4 && (diff === -2 || diff === -1)) return 'two';
      return 'kick';
    }

    chooseXP(choice) {
      if (this.phase !== 'xp') return;
      const team = this.possession;
      if (choice === 'kick') return this.startKick('xp');
      this.twoPt = true;
      this.los = this.goalOf(team) - this.dirOf(team) * 2;
      this.firstDown = this.goalOf(team);
      this.down = 1;
      this.banner = { title: 'TWO-POINT TRY', sub: 'FROM THE 2 YARD LINE', kind: 'info' };
      this.toPlaycall(0);
    }

    doSafety(scoringTeam) {
      this.score[scoringTeam] += 2;
      this.banner = { title: 'SAFETY!', sub: `${this.teams[scoringTeam].abbr} +2`, kind: 'turnover' };
      this.phase = 'dead';
      this.phaseTimer = 2.4;
      this.events.push({ type: 'turnover' });
      this.afterDead = () => this.startDrive(scoringTeam, this.yard(scoringTeam, 40));
    }

    turnoverDowns(spot) {
      const other = 1 - this.possession;
      this.banner = { title: 'TURNOVER ON DOWNS', sub: `${this.teams[other].abbr} BALL`, kind: 'turnover' };
      this.phase = 'dead';
      this.phaseTimer = 1.8;
      this.events.push({ type: 'turnover' });
      this.afterDead = () => this.startDrive(other, spot);
    }

    failTwo() {
      const other = 1 - this.possession;
      this.twoPt = false;
      this.phaseTimer = 1.5;
      this.afterDead = () => this.startDrive(other, this.yard(other, 25));
    }

    endPlay(res) {
      if (this.phase !== 'live') return;
      this.phase = 'dead';
      this.lastResult = res.kind;
      const h = res.holder;
      if (h && res.kind !== 'incomplete') { h.state = 'down'; h.vx = 0; h.vy = 0; this.ball.x = h.x; this.ball.y = h.y; }
      if (res.tackler) { res.tackler.state = 'down'; res.tackler.vx = 0; res.tackler.vy = 0; }
      this.ball.state = 'dead';
      const team = this.possession, other = 1 - team, dir = this.dirOf(team), st = this.stats[team];
      const last2 = (this.quarter === 2 || this.quarter === 4) && this.clock <= 120;
      const runoff = last2 ? 8 : 15;
      const label = (n) => (n > 0 ? `GAIN OF ${n}` : n < 0 ? `LOSS OF ${-n}` : 'NO GAIN');

      if (res.kind === 'incomplete') {
        this.banner = { title: 'INCOMPLETE', kind: 'info' };
        this.phaseTimer = 1.2;
        if (this.twoPt) return this.failTwo();
        this.down++;
        if (this.down > 4) return this.turnoverDowns(this.los);
        this.afterDead = () => this.toPlaycall(0);
        return;
      }

      let sx = res.spotX, sy = clamp(res.spotY, 1, F.W - 1);
      if (dir > 0 ? sx <= 0.1 : sx >= 99.9) { this.ball.x = sx; return this.doSafety(other); }

      if (this.turnover === 'int') {
        const it = h.team, idir = this.dirOf(it);
        let spot = sx;
        if (idir > 0 ? spot <= 0.1 : spot >= 99.9) spot = this.yard(it, 20);
        this.banner = { title: 'INTERCEPTED!', sub: `${this.teams[it].abbr} TAKE OVER`, kind: 'turnover' };
        this.phaseTimer = 1.8;
        this.afterDead = () => this.startDrive(it, spot);
        return;
      }

      sx = clamp(sx, 0.4, 99.6);
      const yards = Math.round((sx - this.los) * dir);
      const kind = res.kind === 'sack' ? 'sack' : this.thrown ? 'pass' : 'run';
      if (this.twoPt) {
        this.creditYards(team, yards, kind);
        this.banner = { title: 'NO GOOD', sub: 'TWO-POINT TRY FAILS', kind: 'info' };
        this.phaseTimer = 1.5;
        return this.failTwo();
      }
      this.creditYards(team, yards, kind);
      const gotFirst = dir > 0 ? sx >= this.firstDown - 0.01 : sx <= this.firstDown + 0.01;
      let title = label(yards);
      if (res.kind === 'sack') title = `SACKED! ${label(yards)}`;
      else if (res.kind === 'oob') title = `OUT OF BOUNDS · ${label(yards)}`;
      if (gotFirst) {
        this.down = 1;
        this.firstDown = dir > 0 ? Math.min(sx + 10, 100) : Math.max(sx - 10, 0);
        st.firstDowns++;
        title += ' · 1ST DOWN';
      } else {
        this.down++;
        if (this.down > 4) { this.los = sx; return this.turnoverDowns(sx); }
      }
      this.los = sx;
      this.banner = { title, kind: gotFirst ? 'first' : 'info' };
      this.phaseTimer = 1.4;
      this.afterDead = () => this.toPlaycall(res.kind === 'oob' ? 0 : runoff);
    }

    doPunt() {
      const team = this.possession, dir = this.dirOf(team), other = 1 - team;
      const d = this.rng.range(36, 52);
      let land = this.los + dir * d;
      const touchback = dir > 0 ? land >= 100 : land <= 0;
      land = touchback ? this.yard(other, 20) : clamp(land, 1, 99);
      this.clock = Math.max(0, this.clock - 10);
      this.banner = { title: touchback ? 'PUNT · TOUCHBACK' : `PUNT · ${Math.round(d)} YARDS`, sub: `${this.teams[other].abbr} BALL`, kind: 'info' };
      this.phase = 'dead';
      this.phaseTimer = 1.8;
      this.events.push({ type: 'punt' });
      this.afterDead = () => this.startDrive(other, land);
      return true;
    }

    startKick(kind) {
      const team = this.possession, dir = this.dirOf(team);
      const distance = kind === 'xp' ? 33 : this.fgDistance();
      const threshold = kind === 'xp' ? 0.34 : clamp(0.5 - (distance - 20) * 0.012, 0.07, 0.5);
      this.kick = { kind, team, distance, threshold, t: 0, marker: 0.5, speed: 1.1 + distance / 70, aiT: 0.9 + this.rng.range(0, 0.8), result: null };
      this.phase = 'kick';
      this.players = [];
      this.byKey = {};
      const f = RB.buildKickFormation(this.los, dir);
      let id = 0;
      for (const s of f.off) { const p = this.makePlayer(id++, team, s, dir); p.state = 'idle'; this.players.push(p); }
      for (const s of f.def) { const p = this.makePlayer(id++, 1 - team, s, -dir); p.state = 'idle'; this.players.push(p); }
      this.controlled = null;
      this.ball = { state: 'held', x: this.los - dir * 6.8, y: F.MID - 0.4, z: 0, holder: null };
      this.banner = { title: kind === 'xp' ? 'EXTRA POINT' : `${distance}-YARD FIELD GOAL`, sub: this.isUser(team) && !this.settings.autoKicks ? 'PRESS SPACE / TAP WHEN THE MARKER IS CENTERED' : '', kind: 'info' };
      if (kind === 'xp') this.stats[team].xpAtt++;
      else this.stats[team].fgAtt++;
    }

    updateKick(dt) {
      const k = this.kick;
      if (!k) return;
      k.t += dt;
      k.marker = 0.5 + 0.5 * Math.sin(k.t * k.speed * Math.PI);
      if (!this.isUser(k.team) || this.settings.autoKicks) {
        k.aiT -= dt;
        if (k.aiT <= 0) {
          const pGood = k.kind === 'xp' ? 0.94 : pGoodFG(k.distance);
          if (this.rng.chance(pGood)) k.marker = 0.5 + this.rng.range(-k.threshold, k.threshold) * 0.8;
          else k.marker = 0.5 + (k.threshold + this.rng.range(0.03, 0.2)) * (this.rng.chance(0.5) ? 1 : -1);
          this.stopKick();
        }
      }
    }

    stopKick() {
      const k = this.kick;
      if (!k || this.phase !== 'kick') return;
      const good = Math.abs(k.marker - 0.5) <= k.threshold;
      this.kick = null;
      const team = k.team, other = 1 - team;
      this.phase = 'dead';
      this.events.push({ type: good ? 'good' : 'miss', kind: k.kind });
      if (k.kind === 'xp') {
        if (good) { this.score[team] += 1; this.stats[team].xpMade++; this.banner = { title: 'EXTRA POINT GOOD', sub: this.scoreLine(), kind: 'score' }; }
        else this.banner = { title: 'EXTRA POINT NO GOOD', sub: this.scoreLine(), kind: 'info' };
        this.phaseTimer = 1.6;
        this.afterDead = () => this.startDrive(other, this.yard(other, 25));
        return;
      }
      if (good) {
        this.score[team] += 3;
        this.stats[team].fgMade++;
        this.banner = { title: 'FIELD GOAL GOOD!', sub: `${k.distance} YARDS · ${this.scoreLine()}`, kind: 'score' };
        this.afterDead = () => this.startDrive(other, this.yard(other, 25));
      } else {
        let spot = this.los;
        if (this.toOwn(other, spot) < 20) spot = this.yard(other, 20);
        this.banner = { title: 'NO GOOD!', sub: `${k.distance}-YARD ATTEMPT MISSED`, kind: 'info' };
        this.afterDead = () => this.startDrive(other, spot);
      }
      this.phaseTimer = 2.0;
    }

    /* ---------- AI play calling ---------- */
    aiChoosePlay() {
      const team = this.possession, dir = this.dirOf(team), other = 1 - team;
      const toGo = (this.firstDown - this.los) * dir;
      const yardsToEnd = this.yardsToEnd();
      const need = this.score[team] - this.score[other];
      const q = this.quarter, clock = this.clock;
      const late = q >= 4 && clock < 180;
      if (this.twoPt) return this.rng.pick(['dive', 'sweep', 'keep']);
      if (this.down === 4) {
        const fgDist = yardsToEnd + 17;
        const goTo = toGo <= 1.5 && this.rng.chance(0.7);
        const fgRange = fgDist <= 52 || (fgDist <= 58 && clock < 60 && need <= 3);
        if (goTo && yardsToEnd > 35) return this.rng.pick(['dive', 'keep']);
        if (fgRange && (need <= 3 || clock < 240 || fgDist <= 45)) return 'fg';
        if (toGo <= 3 && yardsToEnd <= 45 && ((late && need < 0) || this.rng.chance(0.3))) return this.rng.pick(['dive', 'sweep']);
        return 'punt';
      }
      let passP = clamp(0.25 + toGo * 0.07 + (yardsToEnd < 15 ? -0.1 : 0) + (late && need < 0 ? 0.3 : 0) + (clock < 60 && q % 2 === 0 ? 0.3 : 0), 0.12, 0.9);
      if (this.down === 3 && toGo <= 2) passP = Math.min(passP, 0.4);
      if (this.down === 1) passP = 0.5;
      const isPass = this.rng.chance(passP);
      return this.rng.pick(isPass ? ['slants', 'curls', 'streaks', 'outs', 'posts'] : ['dive', 'sweep', 'keep', 'dive', 'sweep']);
    }

    /* ---------- user input API ---------- */
    setInput(x, y) { this.input.x = x; this.input.y = y; }
    userThrow() {
      const h = this.ball.holder;
      if (this.phase !== 'live' || !h || !this.isUser(h.team) || h.state !== 'qb' || this.thrown) return false;
      let rec = this.target;
      if (!rec || rec.state === 'down') rec = this.defaultTarget();
      return rec ? this.throwTo(rec) : false;
    }
    cycleTarget(d) {
      if (this.phase !== 'live' || this.thrown) return;
      const list = this.eligibleReceivers();
      if (!list.length) return;
      let idx = list.indexOf(this.target);
      idx = idx < 0 ? 0 : (idx + d + list.length) % list.length;
      this.target = list[idx];
      this.events.push({ type: 'select' });
    }
    switchDefender() {
      if (this.phase !== 'live' || !this.isUser(1 - this.possession)) return;
      const prev = this.controlled;
      this.controlled = null;
      const next = this.pickDefender();
      this.controlled = next || prev;
      this.events.push({ type: 'select' });
    }
    primary() {
      switch (this.phase) {
        case 'presnap': if (this.isUser(this.possession)) this.snap(); break;
        case 'live': {
          const h = this.ball.holder;
          if (h && this.isUser(h.team) && h.state === 'qb') this.userThrow();
          else if (!h && this.isUser(this.possession)) { /* ball in the air */ }
          else if (this.isUser(1 - this.possession)) this.switchDefender();
          break;
        }
        case 'kick': if (this.kick && this.isUser(this.kick.team) && !this.settings.autoKicks) this.stopKick(); break;
        case 'dead': this.phaseTimer = 0; break;
        default: break;
      }
    }
    clickAt(x, y) {
      if (this.phase === 'presnap') return this.primary();
      if (this.phase === 'dead' || this.phase === 'kick') return this.primary();
      if (this.phase !== 'live') return;
      // on defense: tap near a defender to take control of him
      if (this.isUser(1 - this.possession)) {
        let best = null, bd = Infinity;
        for (const p of this.players) {
          if (p.team !== this.userTeam || p.state === 'down') continue;
          const d = dist(p.x, p.y, x, y);
          if (d < bd) { bd = d; best = p; }
        }
        if (best) { this.controlled = best; this.events.push({ type: 'select' }); }
        return;
      }
      const h = this.ball.holder;
      if (h && this.isUser(h.team) && h.state === 'qb' && !this.thrown) {
        let best = null, bd = Infinity;
        for (const r of this.eligibleReceivers()) {
          const d = dist(r.x, r.y, x, y);
          if (d < bd) { bd = d; best = r; }
        }
        if (best) { this.target = best; this.throwTo(best); }
      }
    }
  }

  function pGoodFG(d) {
    if (d <= 29) return 0.97;
    if (d <= 39) return 0.9;
    if (d <= 49) return 0.75;
    if (d <= 55) return 0.6;
    if (d <= 60) return 0.4;
    return 0.2;
  }

  RB.Game = Game;
})(typeof window !== 'undefined' ? window : globalThis);
