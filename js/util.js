/* RETROBALL — shared helpers (browser + Node) */
(function (g) {
  'use strict';
  const RB = (g.RB = g.RB || {});

  RB.clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  RB.lerp = (a, b, t) => a + (b - a) * t;
  RB.dist = (ax, ay, bx, by) => Math.hypot(bx - ax, by - ay);
  RB.norm = (x, y) => {
    const l = Math.hypot(x, y);
    return l > 1e-6 ? { x: x / l, y: y / l } : { x: 0, y: 0 };
  };

  /* Deterministic PRNG (mulberry32) so replays/tests are reproducible */
  RB.RNG = function (seed) {
    this.s = (seed >>> 0) || 1;
  };
  RB.RNG.prototype = {
    next() {
      this.s = (this.s + 0x6d2b79f5) | 0;
      let t = this.s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    },
    range(a, b) { return a + (b - a) * this.next(); },
    int(a, b) { return Math.floor(this.range(a, b + 1)); },
    pick(arr) { return arr[Math.floor(this.next() * arr.length)]; },
    chance(p) { return this.next() < p; },
  };

  /* Field geometry, in yards. x: 0..100 between goal lines, endzones beyond. y: 0..53.3 */
  RB.FIELD = { LEN: 100, W: 53.3, EZ: 10, MID: 26.65 };

  RB.fmtClock = function (s) {
    s = Math.max(0, Math.ceil(s));
    const m = Math.floor(s / 60), r = s % 60;
    return m + ':' + (r < 10 ? '0' : '') + r;
  };
  RB.ordinal = (n) => ['1ST', '2ND', '3RD', '4TH'][n - 1] || n + 'TH';
  RB.hexToRgb = function (hex) {
    hex = hex.replace('#', '');
    if (hex.length === 3) hex = hex.split('').map((c) => c + c).join('');
    const n = parseInt(hex, 16);
    return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
  };
  RB.shade = function (hex, amt) {
    const c = RB.hexToRgb(hex);
    const f = (v) => RB.clamp(Math.round(amt < 0 ? v * (1 + amt) : v + (255 - v) * amt), 0, 255);
    return `rgb(${f(c.r)},${f(c.g)},${f(c.b)})`;
  };
})(typeof window !== 'undefined' ? window : globalThis);
