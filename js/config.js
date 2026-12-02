/* RETROBALL — settings, mods, difficulty, themes (browser + Node) */
(function (g) {
  'use strict';
  const RB = g.RB;

  RB.DEFAULT_SETTINGS = {
    teamName: 'Retro City',
    teamAbbr: 'RC',
    teamColor: '#d32f2f',
    teamAccent: '#ffe082',
    oppName: 'Pixel Bay',
    oppAbbr: 'PB',
    oppColor: '#1e88e5',
    oppAccent: '#ffffff',
    difficulty: 'normal',
    quarterLength: 180,
    gameSpeed: 1.0,
    theme: 'day',
    mods: {
      rocketArm: false,
      steamroll: false,
      magnetHands: false,
      slowMo: false,
      bigHits: false,
    },
    scanlines: true,
    sound: true,
    hints: true,
    autoKicks: false,
  };

  RB.MODS = [
    { id: 'rocketArm', name: 'ROCKET ARM', desc: 'Your passes fly 35% faster.' },
    { id: 'steamroll', name: 'STEAMROLL', desc: 'Break more tackles, hold blocks longer.' },
    { id: 'magnetHands', name: 'MAGNET HANDS', desc: 'Bigger catch radius for your receivers.' },
    { id: 'slowMo', name: 'SLOW-MO', desc: 'Whole game runs at 75% speed.' },
    { id: 'bigHits', name: 'BIG HITS', desc: 'Defenders you control stun ball carriers longer.' },
  ];

  RB.DIFFICULTY = {
    easy: { label: 'EASY', aiSpeed: 0.9, qbSkill: 0.55, userBrk: 0.32, react: 1.5, shed: 1.35 },
    normal: { label: 'NORMAL', aiSpeed: 1.0, qbSkill: 0.75, userBrk: 0.2, react: 1.0, shed: 1.0 },
    hard: { label: 'HARD', aiSpeed: 1.07, qbSkill: 0.92, userBrk: 0.12, react: 0.7, shed: 0.8 },
  };

  RB.THEMES = {
    day: {
      label: 'DAY',
      field1: '#2f7d32', field2: '#2a7030', line: 'rgba(255,255,255,0.85)', number: 'rgba(255,255,255,0.7)',
      stands: '#1a1d27', crowd: ['#3b4058', '#4a506c', '#2c3044', '#5a5f7a'], los: '#4fc3f7', first: '#ffeb3b',
    },
    night: {
      label: 'NIGHT',
      field1: '#1e5a2a', field2: '#1a4f25', line: 'rgba(220,240,220,0.8)', number: 'rgba(220,240,220,0.6)',
      stands: '#0b0e16', crowd: ['#1d2233', '#262c42', '#141826', '#30374f'], los: '#4fc3f7', first: '#ffeb3b',
    },
    snow: {
      label: 'SNOW',
      field1: '#e6ecf1', field2: '#dae2e9', line: 'rgba(90,100,115,0.8)', number: 'rgba(70,80,95,0.6)',
      stands: '#2a2f3a', crowd: ['#5b6273', '#6c7386', '#4a5060', '#7d8497'], los: '#0288d1', first: '#c62828',
    },
  };

  /* AI opponents used by Season mode (your team + these 7 = 8 team league) */
  RB.LEAGUE_TEAMS = [
    { name: 'Pixel Bay Sharks', abbr: 'PB', color: '#1e88e5', accent: '#ffffff' },
    { name: 'Neon City Comets', abbr: 'NC', color: '#8e24aa', accent: '#ffeb3b' },
    { name: 'Iron Valley Forge', abbr: 'IV', color: '#546e7a', accent: '#ff7043' },
    { name: 'Sunset Strip Vipers', abbr: 'SV', color: '#f4511e', accent: '#fff59d' },
    { name: 'Frostbite Ridge Yetis', abbr: 'FR', color: '#00acc1', accent: '#e0f7fa' },
    { name: 'Copper Canyon Miners', abbr: 'CC', color: '#6d4c41', accent: '#ffca28' },
    { name: 'Moonlight Bay Bucs', abbr: 'MB', color: '#3949ab', accent: '#c5cae9' },
  ];

  const KEY = 'retroball.settings.v1';

  RB.Settings = {
    load() {
      let saved = null;
      try {
        if (typeof localStorage !== 'undefined') saved = JSON.parse(localStorage.getItem(KEY) || 'null');
      } catch (e) { saved = null; }
      return RB.Settings.merge(saved);
    },
    merge(partial) {
      const s = JSON.parse(JSON.stringify(RB.DEFAULT_SETTINGS));
      if (partial && typeof partial === 'object') {
        for (const k of Object.keys(RB.DEFAULT_SETTINGS)) {
          if (k === 'mods') continue;
          if (partial[k] !== undefined) s[k] = partial[k];
        }
        if (partial.mods) Object.assign(s.mods, partial.mods);
      }
      s.teamAbbr = String(s.teamAbbr || 'RC').toUpperCase().slice(0, 3);
      s.oppAbbr = String(s.oppAbbr || 'PB').toUpperCase().slice(0, 3);
      return s;
    },
    save(settings) {
      try {
        if (typeof localStorage !== 'undefined') localStorage.setItem(KEY, JSON.stringify(settings));
      } catch (e) { /* storage unavailable */ }
    },
    reset() {
      try {
        if (typeof localStorage !== 'undefined') localStorage.removeItem(KEY);
      } catch (e) { /* ignore */ }
      return JSON.parse(JSON.stringify(RB.DEFAULT_SETTINGS));
    },
  };
})(typeof window !== 'undefined' ? window : globalThis);
