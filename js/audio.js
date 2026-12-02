/* RETROBALL — chiptune sound effects via WebAudio (browser only) */
(function (g) {
  'use strict';
  const RB = g.RB;
  RB.Audio = {
    ctx: null,
    enabled: true,
    init() {
      if (!this.ctx) {
        try { this.ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { this.ctx = null; }
      }
      if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
    },
    tone(freq, dur, type = 'square', vol = 0.06, slideTo = null, when = 0) {
      if (!this.ctx) return;
      const t0 = this.ctx.currentTime + when;
      const o = this.ctx.createOscillator(), gn = this.ctx.createGain();
      o.type = type;
      o.frequency.setValueAtTime(freq, t0);
      if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
      gn.gain.setValueAtTime(vol, t0);
      gn.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      o.connect(gn).connect(this.ctx.destination);
      o.start(t0); o.stop(t0 + dur + 0.02);
    },
    noise(dur, vol = 0.08, when = 0) {
      if (!this.ctx) return;
      const t0 = this.ctx.currentTime + when;
      const n = Math.floor(this.ctx.sampleRate * dur);
      const buf = this.ctx.createBuffer(1, n, this.ctx.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
      const src = this.ctx.createBufferSource(); src.buffer = buf;
      const gn = this.ctx.createGain(); gn.gain.setValueAtTime(vol, t0);
      gn.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      src.connect(gn).connect(this.ctx.destination);
      src.start(t0);
    },
    play(name) {
      if (!this.enabled || !this.ctx) return;
      switch (name) {
        case 'select': this.tone(1200, 0.05, 'square', 0.04); break;
        case 'snap': this.tone(220, 0.08, 'square', 0.06); break;
        case 'throw': this.noise(0.18, 0.05); break;
        case 'catch': this.tone(880, 0.07, 'square', 0.06); this.tone(1320, 0.08, 'square', 0.05, null, 0.07); break;
        case 'incomplete': case 'drop': this.tone(180, 0.18, 'sawtooth', 0.05, 120); break;
        case 'int': this.tone(600, 0.12, 'square', 0.06); this.tone(450, 0.12, 'square', 0.06, null, 0.12); this.tone(300, 0.25, 'square', 0.06, null, 0.24); break;
        case 'tackle': this.noise(0.15, 0.12); this.tone(110, 0.15, 'triangle', 0.1, 60); break;
        case 'broken': this.tone(500, 0.06, 'square', 0.06); this.tone(750, 0.08, 'square', 0.06, null, 0.07); break;
        case 'td': [523, 659, 784, 1046].forEach((f, i) => this.tone(f, 0.18, 'square', 0.07, null, i * 0.12)); this.noise(1.2, 0.03); break;
        case 'good': this.tone(659, 0.12, 'square', 0.06); this.tone(988, 0.25, 'square', 0.06, null, 0.12); break;
        case 'miss': this.tone(300, 0.2, 'sawtooth', 0.06, 200); this.tone(200, 0.35, 'sawtooth', 0.06, 120, 0.2); break;
        case 'kick': this.tone(90, 0.12, 'sine', 0.15, 50); this.noise(0.1, 0.06); break;
        case 'punt': this.tone(90, 0.12, 'sine', 0.15, 50); this.noise(0.25, 0.04); break;
        case 'whistle': this.tone(2600, 0.12, 'square', 0.03); this.tone(2600, 0.12, 'square', 0.03, null, 0.18); break;
        case 'first': this.tone(784, 0.08, 'square', 0.05); this.tone(1175, 0.12, 'square', 0.05, null, 0.08); break;
        case 'turnover': this.tone(200, 0.3, 'sawtooth', 0.06, 100); break;
        case 'final': [392, 523, 659, 784, 1046].forEach((f, i) => this.tone(f, 0.22, 'square', 0.07, null, i * 0.15)); break;
        case 'safety': this.tone(400, 0.3, 'square', 0.06, 200); break;
        default: break;
      }
    },
    handleEvents(events) {
      for (const e of events) {
        switch (e.type) {
          case 'snap': this.play('snap'); break;
          case 'throw': this.play('throw'); break;
          case 'catch': this.play('catch'); break;
          case 'incomplete': case 'drop': this.play('incomplete'); break;
          case 'int': this.play('int'); break;
          case 'tackle': this.play('tackle'); this.play('whistle'); break;
          case 'broken': this.play('broken'); break;
          case 'td': this.play('td'); break;
          case 'good': this.play('good'); break;
          case 'miss': this.play('miss'); break;
          case 'punt': this.play('punt'); break;
          case 'turnover': this.play('turnover'); break;
          case 'final': this.play('final'); break;
          case 'select': this.play('select'); break;
          default: break;
        }
      }
    },
  };
})(typeof window !== 'undefined' ? window : globalThis);
