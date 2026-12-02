/* RETROBALL — season mode: 8-team round robin with simulated other games (browser + Node) */
(function (g) {
  'use strict';
  const RB = g.RB;

  class Season {
    constructor(settings, seed) {
      this.rng = new RB.RNG(seed || 12345);
      this.teams = [{ name: settings.teamName, abbr: settings.teamAbbr, color: settings.teamColor, accent: settings.teamAccent }]
        .concat(RB.LEAGUE_TEAMS.map((t) => Object.assign({}, t)));
      this.schedule = Season.roundRobin(this.teams.length);
      this.round = 0;
      this.results = []; // per round: [{a, b, sa, sb}]
      this.record = { w: 0, l: 0, t: 0 };
    }

    /* circle method: every team plays every other team once */
    static roundRobin(n) {
      const ids = Array.from({ length: n }, (_, i) => i);
      const rounds = [];
      for (let r = 0; r < n - 1; r++) {
        const pairs = [];
        for (let i = 0; i < n / 2; i++) {
          const a = ids[i], b = ids[n - 1 - i];
          pairs.push(r % 2 === 0 ? [a, b] : [b, a]);
        }
        rounds.push(pairs);
        ids.splice(1, 0, ids.pop());
      }
      return rounds;
    }

    get total() { return this.schedule.length; }
    get done() { return this.round >= this.total; }
    userMatchup() {
      const pairs = this.schedule[this.round] || [];
      for (const [a, b] of pairs) if (a === 0 || b === 0) return { opp: a === 0 ? b : a };
      return null;
    }
    simScore() {
      const tds = this.rng.int(0, 4), fgs = this.rng.int(0, 2);
      const xpMiss = tds > 0 && this.rng.chance(0.3) ? 1 : 0;
      return 6 * tds + (tds - xpMiss) + 3 * fgs;
    }
    /* record the user's finished game, simulate the rest of the week, advance */
    finishRound(userPts, oppPts) {
      const pairs = this.schedule[this.round];
      const res = [];
      for (const [a, b] of pairs) {
        let sa, sb;
        if (a === 0) { sa = userPts; sb = oppPts; }
        else if (b === 0) { sa = oppPts; sb = userPts; }
        else { sa = this.simScore(); sb = this.simScore(); if (sa === sb) sa += 3; }
        res.push({ a, b, sa, sb });
      }
      this.results.push(res);
      if (userPts > oppPts) this.record.w++;
      else if (userPts < oppPts) this.record.l++;
      else this.record.t++;
      this.round++;
    }

    standings() {
      const rows = this.teams.map((t, i) => ({ i, team: t, w: 0, l: 0, t: 0, pf: 0, pa: 0 }));
      for (const round of this.results) {
        for (const g of round) {
          const A = rows[g.a], B = rows[g.b];
          A.pf += g.sa; A.pa += g.sb; B.pf += g.sb; B.pa += g.sa;
          if (g.sa > g.sb) { A.w++; B.l++; } else if (g.sb > g.sa) { B.w++; A.l++; } else { A.t++; B.t++; }
        }
      }
      rows.sort((x, y) => y.w - x.w || (y.pf - y.pa) - (x.pf - x.pa) || y.pf - x.pf);
      return rows;
    }

    champion() { return this.done ? this.standings()[0] : null; }

    toJSON() { return { round: this.round, results: this.results, record: this.record, rngState: this.rng.s }; }
    static fromJSON(data, settings) {
      const s = new Season(settings, data.rngState || 1);
      s.round = data.round; s.results = data.results; s.record = data.record;
      return s;
    }
  }

  const KEY = 'retroball.season.v1';
  RB.Season = Season;
  RB.SeasonStore = {
    load(settings) {
      try { if (typeof localStorage !== 'undefined') { const d = JSON.parse(localStorage.getItem(KEY) || 'null'); if (d) return Season.fromJSON(d, settings); } } catch (e) { /* ignore */ }
      return null;
    },
    save(season) { try { if (typeof localStorage !== 'undefined') localStorage.setItem(KEY, JSON.stringify(season.toJSON())); } catch (e) { /* ignore */ } },
    clear() { try { if (typeof localStorage !== 'undefined') localStorage.removeItem(KEY); } catch (e) { /* ignore */ } },
  };
})(typeof window !== 'undefined' ? window : globalThis);
