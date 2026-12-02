/* RETROBALL — formations, routes and play book (browser + Node) */
(function (g) {
  'use strict';
  const RB = g.RB;
  const F = RB.FIELD;

  RB.PLAYS = [
    { id: 'dive', name: 'DIVE', type: 'run', carrier: 'RB', hotkey: '1', desc: 'RB hits the middle' },
    { id: 'sweep', name: 'SWEEP', type: 'run', carrier: 'RB', hotkey: '2', desc: 'RB gets outside' },
    { id: 'keep', name: 'QB KEEP', type: 'run', carrier: 'QB', hotkey: '3', desc: 'QB keeps it himself' },
    { id: 'slants', name: 'SLANTS', type: 'pass', hotkey: '4', desc: 'Quick inside breaks' },
    { id: 'curls', name: 'CURLS', type: 'pass', hotkey: '5', desc: 'Comebacks at 8 yards' },
    { id: 'streaks', name: 'STREAKS', type: 'pass', hotkey: '6', desc: 'Four verticals' },
    { id: 'outs', name: 'OUTS', type: 'pass', hotkey: '7', desc: 'Sideline routes' },
    { id: 'posts', name: 'POSTS', type: 'pass', hotkey: '8', desc: 'Deep crossing routes' },
    { id: 'punt', name: 'PUNT', type: 'punt', hotkey: '9', desc: 'Flip the field' },
    { id: 'fg', name: 'FIELD GOAL', type: 'fg', hotkey: '0', desc: 'Kick it through' },
  ];
  RB.getPlay = (id) => RB.PLAYS.find((p) => p.id === id);

  /* Offense alignment: fx = yards behind the line of scrimmage, fy = lateral offset from centre (+ = bottom sideline) */
  const OFF = {
    LT: [0.4, -2.7, 'OL'], LG: [0.4, -1.4, 'OL'], C: [0.4, 0, 'OL'], RG: [0.4, 1.4, 'OL'], RT: [0.4, 2.7, 'OL'],
    QB: [4.6, 0, 'QB'], RB: [6.6, 1.8, 'RB'],
    WR1: [0.6, -19, 'WR'], WR2: [0.6, 19, 'WR'], WR3: [0.9, -11, 'WR'], TE: [0.6, 5.6, 'TE'],
  };

  /* Routes: waypoints as [yards downfield from LOS, lateral change from start]. 'side' mirrors them. */
  const ROUTES = {
    slants: { WR1: [[1, 0], [8, 6]], WR2: [[1, 0], [8, -6]], WR3: [[1, 0], [6, 5]], TE: [[1, 0], [5, -4]], RB: [[0.5, 1], [2, 5]] },
    curls: { WR1: [[9, 0], [6.5, 0.5]], WR2: [[9, 0], [6.5, -0.5]], WR3: [[7, 0], [5, 0.5]], TE: [[6, 0], [4, -0.5]], RB: [[1, 1], [3, 4]] },
    streaks: { WR1: [[1, 0], [35, 0]], WR2: [[1, 0], [35, 0]], WR3: [[1, 0], [28, 3]], TE: [[1, 0], [18, -2]], RB: [[0.5, 2], [2, 6]] },
    outs: { WR1: [[8, 0], [8, -6]], WR2: [[8, 0], [8, 6]], WR3: [[6, 0], [6, -6]], TE: [[5, 0], [5, 5]], RB: [[1, 1], [2, 5]] },
    posts: { WR1: [[10, 0], [30, 8]], WR2: [[10, 0], [30, -8]], WR3: [[8, 0], [22, -6]], TE: [[6, 0], [12, 3]], RB: [[1, 1], [3, 5]] },
  };
  const RUN_PATHS = {
    dive: { RB: [[1, -0.5], [4, -1], [9, -2]] },
    sweep: { RB: [[-1, 3], [2, 8], [6, 11], [10, 10]] },
    keep: { QB: [[-1, -3], [2, -8], [6, -10]] },
  };

  RB.buildOffense = function (los, dir, play, side) {
    const out = [];
    for (const key of Object.keys(OFF)) {
      const [fx, fy, role] = OFF[key];
      const x = los - dir * fx, y = F.MID + fy;
      const spec = { key, role, x, y, route: null, path: null, carrier: false };
      if (play.type === 'pass') {
        const r = ROUTES[play.id] && ROUTES[play.id][key];
        if (r) spec.route = r.map(([dx, dy]) => ({ x: los + dir * dx, y: y + dy * side }));
      } else if (play.type === 'run') {
        spec.carrier = play.carrier === key;
        const p = RUN_PATHS[play.id] && RUN_PATHS[play.id][key];
        if (p) spec.path = p.map(([dx, dy]) => ({ x: los + dir * dx, y: y + dy * side }));
      }
      out.push(spec);
    }
    return out;
  };

  /* Defense: fx = yards on the defense side of the LOS */
  const DEF = [
    { key: 'DL1', role: 'DL', fx: 1.0, fy: -2.6 }, { key: 'DL2', role: 'DL', fx: 1.0, fy: -0.9 },
    { key: 'DL3', role: 'DL', fx: 1.0, fy: 0.9 }, { key: 'DL4', role: 'DL', fx: 1.0, fy: 2.6 },
    { key: 'LB1', role: 'LB', fx: 5.0, fy: -5.5 }, { key: 'LB2', role: 'LB', fx: 5.5, fy: 0.3 }, { key: 'LB3', role: 'LB', fx: 5.0, fy: 6.0 },
    { key: 'CB1', role: 'CB', fx: 1.5, fy: -19 }, { key: 'CB2', role: 'CB', fx: 5.5, fy: 19 }, { key: 'NB', role: 'CB', fx: 4.5, fy: -11 },
    { key: 'S1', role: 'S', fx: 15, fy: -7 }, { key: 'S2', role: 'S', fx: 15, fy: 7 },
  ];
  const MAN_COVER = { CB1: 'WR1', CB2: 'WR2', NB: 'WR3', LB1: 'RB', LB3: 'TE' };
  const MAN_ZONES = { LB2: [7, 0], S1: [19, -10], S2: [19, 10] };
  const ZONE_COVER = { CB1: [4, -17], CB2: [4, 17], NB: [6, -9], LB1: [7, -4], LB2: [7, 1], LB3: [7, 6], S1: [19, -10], S2: [19, 10] };

  RB.buildDefense = function (los, dir, cov) {
    return DEF.map((d) => {
      const spec = { key: d.key, role: d.role, x: los + dir * d.fx, y: F.MID + d.fy, coverKey: null, zone: null };
      if (cov === 'man') {
        spec.coverKey = MAN_COVER[d.key] || null;
        if (MAN_ZONES[d.key]) spec.zone = MAN_ZONES[d.key].map((v, i) => (i === 0 ? los + dir * v : F.MID + v));
      } else {
        const z = ZONE_COVER[d.key] || [8, 0];
        spec.zone = [los + dir * z[0], F.MID + z[1]];
      }
      return spec;
    });
  };

  /* Simple field goal / extra point alignment for visuals */
  RB.buildKickFormation = function (los, dir) {
    const off = [], def = [];
    off.push({ key: 'K', role: 'K', x: los - dir * 7, y: F.MID, route: null, path: null });
    off.push({ key: 'HOL', role: 'QB', x: los - dir * 6.2, y: F.MID - 0.6, route: null, path: null });
    [-2.7, -1.4, 0, 1.4, 2.7].forEach((fy, i) => off.push({ key: 'OL' + i, role: 'OL', x: los - dir * 0.4, y: F.MID + fy, route: null, path: null }));
    [-2.6, -0.9, 0.9, 2.6].forEach((fy, i) => def.push({ key: 'DL' + i, role: 'DL', x: los + dir * 1.0, y: F.MID + fy, coverKey: null, zone: null }));
    return { off, def };
  };
})(typeof window !== 'undefined' ? window : globalThis);
