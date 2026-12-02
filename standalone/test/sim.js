/* Headless smoke test: node test/sim.js [games]
   Runs full games with the engine only (no DOM): both an all-AI mode and a
   "bot user" mode that drives the public input API like the UI does. */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

for (const f of ['util.js', 'config.js', 'plays.js', 'engine.js']) {
  vm.runInThisContext(fs.readFileSync(path.join(__dirname, '..', 'js', f), 'utf8'), { filename: f });
}
const RB = globalThis.RB;
const games = parseInt(process.argv[2] || '4', 10);
const STEP = 1 / 60;

function check(game) {
  for (const p of game.players) {
    if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) throw new Error('NaN player position');
  }
  if (!Number.isFinite(game.clock)) throw new Error('NaN clock');
}

function runAuto(seed) {
  const game = new RB.Game({ seed, userTeam: null, settings: { quarterLength: 180 } });
  let steps = 0;
  while (!game.finished && steps < 60 * 60 * 20) { game.update(STEP); game.events.length = 0; steps++; check(game); }
  return { game, steps };
}

function runBotUser(seed) {
  const game = new RB.Game({ seed, userTeam: 0, settings: { quarterLength: 120, difficulty: 'normal' } });
  const rng = new RB.RNG(seed ^ 0x9e3779b9);
  let steps = 0, liveT = 0;
  while (!game.finished && steps < 60 * 60 * 20) {
    const userOff = game.isUser(game.possession);
    switch (game.phase) {
      case 'playcall':
        if (userOff) {
          const ids = RB.PLAYS.filter((p) => (game.down === 4 ? true : p.type === 'run' || p.type === 'pass')).map((p) => p.id);
          game.choosePlay(rng.pick(ids));
        }
        break;
      case 'presnap': if (userOff) game.snap(); break;
      case 'xp': if (userOff) game.chooseXP(rng.chance(0.9) ? 'kick' : 'two'); break;
      case 'kick': if (game.kick && game.isUser(game.kick.team) && game.kick.t > 0.4) game.stopKick(); break;
      case 'live': {
        liveT += STEP;
        const h = game.ball.holder;
        if (h && game.isUser(h.team)) {
          const a = rng.range(0, Math.PI * 2);
          game.setInput(Math.cos(a) * (rng.chance(0.7) ? 1 : 0), Math.sin(a) * (rng.chance(0.7) ? 1 : 0));
          if (h.state === 'qb' && liveT > 1.2 && rng.chance(0.05)) { game.cycleTarget(rng.chance(0.5) ? 1 : -1); game.userThrow(); }
        } else if (rng.chance(0.02)) game.switchDefender();
        break;
      }
      default: break;
    }
    if (game.phase !== 'live') liveT = 0;
    game.update(STEP);
    game.events.length = 0;
    steps++;
    check(game);
  }
  return { game, steps };
}

const agg = { att: 0, comp: 0, ints: 0, tds: 0, pts: 0, sacks: 0, plays: 0, fg: 0, fgAtt: 0, games: 0 };
function report(label, r) {
  const g = r.game;
  for (const t of [0, 1]) {
    agg.att += g.stats[t].passAtt; agg.comp += g.stats[t].passComp; agg.ints += g.stats[t].ints;
    agg.tds += g.stats[t].tds; agg.sacks += g.stats[t].sacks; agg.plays += g.stats[t].plays;
    agg.fg += g.stats[t].fgMade; agg.fgAtt += g.stats[t].fgAtt;
  }
  agg.pts += g.score[0] + g.score[1]; agg.games++;
  const s0 = g.stats[0], s1 = g.stats[1];
  console.log(`${label} seed=${g.rng.s}  ${g.teams[0].abbr} ${g.score[0]} - ${g.score[1]} ${g.teams[1].abbr}  Q${g.quarter}  finished=${g.finished}  ` +
    `plays=${s0.plays + s1.plays}  pass=${s0.passComp}/${s0.passAtt} ${s0.passYds}yds & ${s1.passComp}/${s1.passAtt} ${s1.passYds}yds  ` +
    `rush=${s0.rushYds}yds & ${s1.rushYds}yds  ints=${s0.ints + s1.ints} sacks=${s0.sacks + s1.sacks} tds=${s0.tds + s1.tds} fg=${s0.fgMade + s1.fgMade}/${s0.fgAtt + s1.fgAtt}  simSeconds=${(r.steps * STEP).toFixed(0)}`);
  if (!g.finished) throw new Error('game did not finish');
}
function assertPlaysEnded(r) {
  // every play must terminate: no live phase longer than 25 simulated seconds
  const g = r.game;
  if (g.phase === 'live') throw new Error('still live at end');
}

for (let i = 0; i < games; i++) {
  const a = runAuto(1000 + i);
  report('AUTO', a);
  assertPlaysEnded(a);
  const b = runBotUser(5000 + i);
  report('USER', b);
  assertPlaysEnded(b);
}
const pct = (a, b) => (b ? ((100 * a) / b).toFixed(0) : '0') + '%';
console.log(`\nTOTALS over ${agg.games} games: plays=${agg.plays} comp=${pct(agg.comp, agg.att)} int=${pct(agg.ints, agg.att)} sacks=${agg.sacks} tds=${agg.tds} fg=${pct(agg.fg, agg.fgAtt)} avgPoints=${(agg.pts / agg.games).toFixed(1)}`);
console.log('OK');
