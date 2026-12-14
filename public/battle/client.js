'use strict';

const $ = (id) => document.getElementById(id);
const canvas = $('c');
const ctx = canvas.getContext('2d');
const INTERP_MIN = 66; // hoeveel ms we de wereld achter de server aan lopen (stijgt als de verbinding rommelig is)
const INTERP_MAX = 200;
const EXTRAP_MAX = 0.12; // zolang de volgende snapshot niet binnen is, rekenen we maximaal 120 ms door op snelheid
const WS_URL = `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws/battle`;

let ws = null;
let cfg = null;
let myId = null;
let joined = false;
let snaps = [];
let offset = null;
let interp = 90;
let jitter = 8;
let avgIv = 33;
let lastArrive = 0;
let lastSnapTs = 0;
let bg = null;
let ground = null;
let groundCtx = null;
const bgCache = new Map();
const rockCache = new Map();
const roster = new Map();
let rules = { speedMul: 1 };
let paused = false;
const keys = {};
let firing = false;
let touchFiring = false;
const touchMove = { dx: 0, dy: 0, active: false };
let biome = 0;
let mapV = -1;
let mapAt = 0;
const mapData = { obs: [], zones: [] };
let ambient = [];
let dashQueued = false;
let dashSend = false;
let peelSend = false;
let lastCount = -1;
let lastKiller = 0;
let lastTop = '';
let lastScores = '';
let tense = false;
const pointer = { cx: 0, cy: 0 };
const view = { s: 1, ox: 0, oy: 0, dpr: 1 };
const me = { x: 0, y: 0, alive: false, init: false, ang: 0, dashT: 0, ddx: 0, ddy: 0, dashLock: 0, dashPct: 100, flags: 0, bornAt: 0 };

const parts = [];
const floaters = [];
const rings = [];
let shake = 0;
let flash = 0;
let lastFrame = performance.now();
let lastHud = 0;

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const lerp = (a, b, t) => a + (b - a) * t;
function lerpAngle(a, b, t) {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
}
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const nameOf = (id) => (roster.get(id) || { name: '?' }).name;
const colorOf = (id) => (roster.get(id) || { color: '#fff' }).color;
const avatarOf = (id) => (cfg && cfg.avatars ? cfg.avatars[(roster.get(id) || { slot: 0 }).slot] : '🐵');

/* ---------- geluid ---------- */
let actx = null;
let muted = false;
let musicOn = false; // standaard uit; N zet de muziek aan
let sfxGain = 1;
const lastSfx = {};
function unlockAudio() {
  if (!actx) {
    try {
      actx = new (window.AudioContext || window.webkitAudioContext)();
    } catch (e) { /* geen audio */ }
  }
  if (actx && actx.state === 'suspended') actx.resume();
}
function tone(freq, dur, type, vol, slideTo) {
  if (!actx || muted) return;
  const t = actx.currentTime;
  const o = actx.createOscillator();
  const g = actx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
  g.gain.setValueAtTime(vol * sfxGain, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g).connect(actx.destination);
  o.start(t);
  o.stop(t + dur);
}
function later(ms, fn) {
  const gain = sfxGain;
  setTimeout(() => {
    sfxGain = gain;
    fn();
    sfxGain = 1;
  }, ms);
}
const SHOT_SOUNDS = [
  () => tone(520, 0.06, 'square', 0.02, 260),
  () => { tone(220, 0.12, 'sawtooth', 0.05, 70); tone(900, 0.05, 'square', 0.02, 300); },
  () => { tone(140, 0.35, 'sawtooth', 0.06, 420); tone(80, 0.3, 'square', 0.04, 40); },
  () => { tone(1800, 0.2, 'sawtooth', 0.05, 160); tone(500, 0.2, 'square', 0.03, 120); },
  () => tone(420, 0.1, 'triangle', 0.05, 760),
  () => tone(260, 0.14, 'sine', 0.06, 110),
];
const SFX = {
  hit: () => tone(900, 0.05, 'square', 0.05, 1300),
  hurt: () => tone(160, 0.2, 'sawtooth', 0.09, 70),
  die: () => tone(220, 0.6, 'sawtooth', 0.1, 40),
  kill: () => { tone(520, 0.1, 'square', 0.06); later(90, () => tone(880, 0.18, 'square', 0.06)); },
  boom: () => { tone(150, 0.4, 'sawtooth', 0.09, 38); tone(90, 0.45, 'square', 0.05, 30); },
  pickup: () => { tone(880, 0.1, 'sine', 0.07, 1320); later(80, () => tone(1320, 0.14, 'sine', 0.06)); },
  weapon: () => { tone(300, 0.08, 'square', 0.06, 600); later(70, () => tone(600, 0.14, 'square', 0.06, 900)); },
  star: () => [523, 659, 784, 1047].forEach((f, i) => later(i * 70, () => tone(f, 0.14, 'triangle', 0.07))),
  dash: () => tone(320, 0.16, 'sine', 0.06, 1100),
  tp: () => tone(300, 0.35, 'sine', 0.07, 1600),
  win: () => [523, 659, 784, 1047, 784, 1047, 1319].forEach((f, i) => later(i * 110, () => tone(f, 0.2, 'square', 0.06))),
  crown: () => [659, 784, 988, 1319].forEach((f, i) => later(i * 80, () => tone(f, 0.16, 'triangle', 0.08))),
  respawn: () => [440, 554, 659].forEach((f, i) => later(i * 70, () => tone(f, 0.12, 'sine', 0.06))),
  count: () => tone(660, 0.14, 'square', 0.07),
  go: () => { tone(990, 0.3, 'square', 0.08); later(120, () => tone(1320, 0.4, 'square', 0.07)); },
  streak: () => [600, 760, 920, 1200].forEach((f, i) => later(i * 60, () => tone(f, 0.12, 'sawtooth', 0.06))),
  slip: () => tone(520, 0.35, 'sawtooth', 0.05, 90),
  peel: () => tone(300, 0.08, 'triangle', 0.05, 150),
  empty: () => tone(200, 0.15, 'square', 0.05, 120),
  crate: () => { tone(700, 0.08, 'square', 0.05, 350); later(60, () => tone(980, 0.1, 'square', 0.04, 500)); },
  event: () => { tone(110, 0.8, 'sawtooth', 0.08, 80); later(300, () => tone(82, 0.9, 'sawtooth', 0.08, 60)); },
};
function sfx(name, gain = 1) {
  if (gain < 0.06) return;
  const now = performance.now();
  const gap = name === 'kill' ? 45 : name === 'dash' ? 90 : 60;
  if (now - (lastSfx[name] || 0) < gap) return;
  lastSfx[name] = now;
  sfxGain = gain;
  if (SFX[name]) SFX[name]();
  sfxGain = 1;
}
function shotSound(w, gain) {
  const now = performance.now();
  if (now - (lastSfx[`s${w}`] || 0) < 50) return;
  lastSfx[`s${w}`] = now;
  sfxGain = gain;
  SHOT_SOUNDS[w]();
  sfxGain = 1;
}

/* Rustige, vloeiende muziek: zachte pads, ronde bas, vloeiende lead met echo en een lichte groove.
   Per wereld een eigen grondtoon en tempo; iets sneller en spannender als de wedstrijd bijna beslist wordt (N = aan/uit). */
const MUSIC_ROOTS = [196, 220, 262, 147, 233, 175];
const MUSIC_TEMPO = [84, 88, 80, 84, 86, 82];
const MUSIC_MINOR = [false, false, false, true, false, true];
const TENSE_TEMPO = 104;
const PENT_MAJOR = [0, 2, 4, 7, 9];
const PENT_MINOR = [0, 3, 5, 7, 10];
// akkoordwortels (halve tonen) per maat
const PROG_MAJOR = [0, 9, 5, 7];
const PROG_MINOR = [0, 8, 3, 10];
// lead-frasen per maat van 16 zestiende noten: [stap, pentatonische trap (5 = octaaf hoger), lengte]
const RIFFS = [
  [[[0, 7, 6], [6, 8, 2], [8, 9, 8]], [[0, 9, 4], [4, 8, 4], [8, 7, 6], [14, 5, 2]],
   [[0, 5, 6], [6, 7, 2], [8, 8, 4], [12, 7, 4]], [[0, 7, 8], [8, 4, 4], [12, 5, 4]]],
  [[[0, 9, 4], [4, 10, 4], [8, 9, 6], [14, 7, 2]], [[0, 8, 6], [6, 7, 2], [8, 5, 8]],
   [[0, 7, 4], [4, 8, 4], [8, 10, 4], [12, 9, 4]], [[0, 7, 12], [12, 5, 4]]],
];
let musicNext = 0;
let musicStep = 0;
let musicBus = null;
let musicOut = null;
let musicSend = null;
let musicDelay = null;
let noiseBuf = null;

function musicInit() {
  if (musicBus) return;
  const comp = actx.createDynamicsCompressor();
  comp.threshold.value = -20;
  comp.ratio.value = 3;
  musicOut = actx.createGain();
  musicOut.gain.value = 0;
  comp.connect(musicOut).connect(actx.destination);
  // echo (puntachtste) voor een dromerig, vloeiend geluid
  musicDelay = actx.createDelay(2);
  const fb = actx.createGain();
  fb.gain.value = 0.35;
  const lp = actx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 2200;
  musicSend = actx.createGain();
  musicSend.connect(musicDelay);
  musicDelay.connect(lp);
  lp.connect(fb);
  fb.connect(musicDelay);
  lp.connect(comp);
  musicBus = comp;
  noiseBuf = actx.createBuffer(1, actx.sampleRate, actx.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
}
// zachte noot: trage aanzet, vasthouden, dan uitdoven; send = hoeveel echo
function mNote(t, freq, dur, type, vol, o) {
  const { att = 0.02, hold = 0.4, cut = 2000, det = 0, send = 0 } = o || {};
  const osc = actx.createOscillator();
  const f = actx.createBiquadFilter();
  const g = actx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  if (det) osc.detune.value = det;
  f.type = 'lowpass';
  f.frequency.value = cut;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(vol, t + att);
  g.gain.setValueAtTime(vol, t + Math.max(att, dur * hold));
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(f).connect(g).connect(musicBus);
  if (send) {
    const sg = actx.createGain();
    sg.gain.value = send;
    g.connect(sg).connect(musicSend);
  }
  osc.start(t);
  osc.stop(t + dur + 0.05);
}
function mKick(t, vol) {
  const o = actx.createOscillator();
  const g = actx.createGain();
  o.frequency.setValueAtTime(115, t);
  o.frequency.exponentialRampToValueAtTime(46, t + 0.14);
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
  o.connect(g).connect(musicBus);
  o.start(t);
  o.stop(t + 0.32);
}
function mNoise(t, dur, vol, ftype, freq) {
  const s = actx.createBufferSource();
  const f = actx.createBiquadFilter();
  const g = actx.createGain();
  s.buffer = noiseBuf;
  f.type = ftype;
  f.frequency.value = freq;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(vol, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(f).connect(g).connect(musicBus);
  s.start(t, Math.random() * 0.5);
  s.stop(t + dur + 0.02);
}
function musicTick() {
  if (!actx) return;
  const on = !muted && musicOn && joined && !document.hidden;
  // alles al ingeplande (pads, echo) direct zacht dempen zodra de muziek uit gaat
  if (musicOut) musicOut.gain.setTargetAtTime(on ? 0.85 : 0, actx.currentTime, 0.05);
  if (!on) return;
  musicInit();
  musicOut.gain.setTargetAtTime(0.85, actx.currentTime, 0.05);
  const now = actx.currentTime;
  if (musicNext < now) musicNext = now + 0.05;
  const minor = tense || MUSIC_MINOR[biome];
  const stepLen = 60 / (tense ? TENSE_TEMPO : MUSIC_TEMPO[biome]) / 4;
  const root = MUSIC_ROOTS[biome];
  const pent = minor ? PENT_MINOR : PENT_MAJOR;
  const prog = minor ? PROG_MINOR : PROG_MAJOR;
  const third = minor ? 3 : 4;
  const fr = (semi) => root * Math.pow(2, semi / 12);
  const lead = (deg) => fr(pent[((deg % 5) + 5) % 5] + 12 * Math.floor(deg / 5));
  musicDelay.delayTime.setTargetAtTime(stepLen * 3, now, 0.5);
  while (musicNext < now + 0.35) {
    const t = musicNext;
    const st = musicStep % 16;
    const barNo = Math.floor(musicStep / 16);
    const chord = prog[barNo % 4];
    const section = barNo % 8;

    // zachte groove
    if (st === 0 || st === 8) mKick(t, tense ? 0.5 : 0.38);
    if (tense && (st === 4 || st === 12)) mKick(t, 0.3);
    if (st === 12) mNoise(t, 0.22, 0.07, 'bandpass', 2400);
    if (st % 2 === 0 || tense) mNoise(t, 0.05, st % 4 === 0 ? 0.035 : 0.02, 'highpass', 7000);

    // ronde bas
    if (st === 0) mNote(t, fr(chord - 24), stepLen * 7, 'sine', 0.2, { att: 0.03, hold: 0.7, cut: 500 });
    if (st === 8) mNote(t, fr(chord - 24 + 7), stepLen * 5, 'sine', 0.15, { att: 0.03, hold: 0.7, cut: 500 });
    if (st === 14) mNote(t, fr(chord - 12), stepLen * 2, 'triangle', 0.08, { att: 0.02, hold: 0.5, cut: 500 });

    // warme pad die over de maat heen glijdt
    if (st === 0) {
      [0, third, 7, 14].forEach((iv, i) => {
        const f = fr(chord - 12 + iv);
        const len = stepLen * 17;
        mNote(t, f, len, 'triangle', 0.045 - i * 0.004, { att: stepLen * 4, hold: 0.55, cut: 1400, det: -5 });
        mNote(t, f, len, 'sine', 0.03, { att: stepLen * 4, hold: 0.55, cut: 1400, det: 5 });
      });
    }

    // zachte arpeggio
    if (st % 2 === 0 || tense) {
      const seq = [0, third, 7, 12, 14, 12, 7, third];
      const iv = seq[(tense ? st : st / 2) % 8];
      mNote(t, fr(chord + 12 + iv), stepLen * 3.5, 'sine', 0.04, { att: 0.01, hold: 0.2, cut: 3000, send: 0.5 });
    }

    // vloeiende lead vanaf de derde maat van elke acht
    if (section >= 2) {
      const set = RIFFS[(biome + Math.floor(barNo / 8)) % 2][barNo % 4];
      set.forEach(([s, deg, len]) => {
        if (s !== st) return;
        const lf = lead(deg);
        const dur = stepLen * (len + 1.5);
        mNote(t, lf, dur, 'triangle', 0.075, { att: 0.07, hold: 0.7, cut: 2600, send: 0.45 });
        mNote(t, lf, dur, 'sine', 0.04, { att: 0.07, hold: 0.7, cut: 2600, det: 6, send: 0.45 });
        if (tense) mNote(t, lf, dur, 'sawtooth', 0.018, { att: 0.07, hold: 0.6, cut: 1600 });
      });
    }

    musicNext += stepLen;
    musicStep++;
  }
}
setInterval(musicTick, 100);

function setMuted(v) {
  muted = v;
  $('sndBtn').textContent = muted ? '🔇' : '🔊';
}

/* ---------- verbinding ---------- */
const admin = createAdmin({
  send: (obj) => {
    if (ws && ws.readyState === 1) ws.send(JSON.stringify(obj));
  },
  button: $('setBtn'),
  onStatus: (text, kind) => {
    $('status').textContent = text;
    $('joinBtn').disabled = kind === 'wait';
    $('joinBtn').textContent = kind === 'wait' ? 'Wachten…' : 'Meedoen!';
  },
  onKicked: () => backToLobby(),
});

function backToLobby() {
  joined = false;
  myId = null;
  snaps = [];
  paused = false;
  $('over').classList.add('hidden');
  $('join').classList.remove('hidden');
  $('joinBtn').disabled = false;
  $('joinBtn').textContent = 'Meedoen!';
}

function connect() {
  ws = new WebSocket(WS_URL);
  ws.onmessage = (e) => handle(JSON.parse(e.data));
  ws.onclose = () => {
    backToLobby();
    admin.reset();
    $('joinBtn').disabled = true;
    $('joinBtn').textContent = 'Verbinden…';
    $('status').textContent = 'Verbinding verbroken, opnieuw proberen…';
    setTimeout(connect, 1500);
  };
}

function handle(msg) {
  if (admin.handle(msg)) return;
  switch (msg.t) {
    case 'hello':
      $('urls').innerHTML = msg.urls.map((u) => `<div>${esc(u)}</div>`).join('') || 'http://localhost:3000';
      setRoster(msg);
      $('joinBtn').disabled = false;
      $('joinBtn').textContent = 'Meedoen!';
      $('status').textContent = '';
      break;
    case 'roster':
      setRoster(msg);
      break;
    case 'full':
      $('status').textContent = `Server is vol (${msg.max}/${msg.max}). Wacht tot iemand weggaat.`;
      $('joinBtn').disabled = false;
      $('joinBtn').textContent = 'Meedoen!';
      break;
    case 'welcome':
      cfg = msg;
      myId = msg.id;
      joined = true;
      snaps = [];
      offset = null;
      lastArrive = 0;
      me.init = false;
      me.dashT = 0;
      lastCount = -1;
      $('status').textContent = '';
      warmCommon();
      prepareMap();
      $('join').classList.add('hidden');
      break;
    case 'map':
      onMap(msg);
      break;
    case 's':
      onSnap(msg);
      break;
    case 'pong':
      $('ping').textContent = `${Math.round(performance.now() - msg.ts)} ms`;
      break;
  }
}

function setRoster(m) {
  roster.clear();
  for (const p of m.players) roster.set(p.id, p);
  if (m.rules) rules = m.rules;
  paused = !!m.paused;
  $('roster').innerHTML =
    m.players.map((p) => `<span class="chip" style="background:${p.color}">${p.bot ? '🤖 ' : ''}${esc(p.name)}${p.id === m.admin ? ' 👑' : ''}</span>`).join('') ||
    '<span class="small">Nog niemand binnen</span>';
  const boss = roster.get(m.admin);
  const notes = [];
  if (boss) notes.push(`👑 Admin: ${esc(boss.name)}`);
  if (m.joinMode === 'approve') notes.push('✋ De admin moet je eerst toelaten');
  if (m.joinMode === 'locked') notes.push('🔒 Gesloten voor nieuwe spelers');
  $('lobbyNote').innerHTML = notes.join(' · ');
  $('joinBtn').title = `${m.players.length}/${m.max} spelers`;
}

/* ---------- kaart en achtergrond ---------- */
const idle = (fn) => (window.requestIdleCallback ? window.requestIdleCallback(fn, { timeout: 3000 }) : setTimeout(fn, 150));
let preparedNext = -1;

// Het geschilderde veld wordt per wereld bewaard, zodat een nieuwe ronde niets meer hoeft te tekenen.
function bgFor(b) {
  let c = bgCache.get(b);
  if (c) {
    bgCache.delete(b);
  } else {
    c = paintBackground(b, cfg.world.w, cfg.world.h);
  }
  bgCache.set(b, c);
  while (bgCache.size > 3) bgCache.delete(bgCache.keys().next().value);
  return c;
}

function warmSprites(b) {
  for (const t of BIOMES[b].trees) sprite(t);
}

function warmCommon() {
  for (const w of cfg.weapons) sprite(w.icon);
  for (const a of cfg.avatars) sprite(a);
  for (const e of ['🍌', '👑', '❤️', '⭐', '⚡', '🛡️', '👟', '🌼', '🌸', '🌷', '💚']) sprite(e);
}

// Alles wat per kaart vast ligt (achtergrond, modderplassen, rotsen) wordt hier één keer gemaakt, niet elk beeld opnieuw.
function prepareMap() {
  if (!cfg) return;
  const { w, h } = cfg.world;
  bg = bgFor(biome);
  if (!ground) {
    ground = document.createElement('canvas');
    ground.width = w;
    ground.height = h;
    groundCtx = ground.getContext('2d');
  }
  groundCtx.drawImage(bg, 0, 0);
  for (const z of mapData.zones) if (z[0] === 0) paintMud(groundCtx, z, biome);
  rockCache.clear();
  for (const o of mapData.obs) if (o[0] === 1) rockCache.set(o, rockSprite(o, biome));
  warmSprites(biome);
  ambient = makeAmbient(w, h);
  document.body.style.background = BIOMES[biome].page;
}

function onMap(m) {
  if (m.v === mapV) return;
  mapV = m.v;
  mapData.obs = m.obs;
  mapData.zones = m.zones;
  mapAt = performance.now();
  biome = m.biome;
  preparedNext = -1;
  prepareMap();
}

function onSnap(s) {
  const now = performance.now();
  const off = now - s.ts;
  offset = offset === null ? off : offset + (off - offset) * (off < offset ? 0.15 : 0.01);
  if (lastArrive) {
    const gap = now - lastArrive;
    const iv = s.ts - lastSnapTs;
    if (iv > 0 && iv < 120) {
      jitter += (Math.abs(gap - iv) - jitter) * 0.05;
      avgIv += (iv - avgIv) * 0.05;
    }
  }
  lastArrive = now;
  lastSnapTs = s.ts;
  // De vertraging past zich aan: een rommelige verbinding krijgt meer buffer, een rustige blijft vlot.
  interp += (clamp(2 * avgIv + 3 * jitter, INTERP_MIN, INTERP_MAX) - interp) * 0.05;
  s.pm = new Map(s.p.map((r) => [r[0], r]));
  s.bm = new Map(s.b.map((r) => [r[0], r]));
  s.evDone = false;
  snaps.push(s);
  // De volgende wereld is al bekend tijdens het eindscherm: schilder hem alvast als de browser even niets te doen heeft.
  if (s.nb >= 0 && s.nb !== biome && s.nb !== preparedNext && cfg) {
    const next = s.nb;
    preparedNext = next;
    idle(() => {
      if (!cfg) return;
      bgFor(next);
      warmSprites(next);
    });
  }
}

/* ---------- HUD ---------- */
const fmtTime = (sec) => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
const weaponOf = (i) => (cfg.weapons[i] || cfg.weapons[0]);

function updateHud(s) {
  const B = BIOMES[biome];
  let main;
  let sub;
  if (s.ph === 'countdown') {
    main = 'Maak je klaar!';
    sub = `${B.icon} ${B.name} · eerste tot ${s.lim} punten`;
  } else if (s.ph === 'over') {
    main = '🏆 Einde!';
    sub = 'Volgende arena komt zo';
  } else {
    main = s.mt < 0 ? '⏱ ∞' : `⏱ ${fmtTime(s.mt)}`;
    sub = s.ot ? 'VERLENGING! Het eerstvolgende punt wint' : `${B.icon} ${B.name} · eerste tot ${s.lim} punten`;
  }
  const top = `${main}<small>${sub}</small>`;
  if (top !== lastTop) {
    $('matchbar').innerHTML = top;
    lastTop = top;
  }
  $('matchbar').classList.toggle('ot', !!s.ot);

  const best = Math.max(0, ...s.p.map((r) => r[7]));
  tense = s.ph === 'play' && (s.ot || best >= s.lim - 3);

  const list = [...s.p].sort((a, b) => b[7] - a[7] || a[0] - b[0]);
  const scores = list
    .map((r) => {
      const info = roster.get(r[0]) || { name: '?', color: '#888', slot: 0 };
      const w = weaponOf(r[10]);
      const ammo = w.ammo ? ` ${r[11]}` : '';
      const pct = clamp((r[7] / s.lim) * 100, 0, 100);
      return `<div class="sc ${r[0] === myId ? 'me' : ''} ${r[5] ? '' : 'dead'}" style="border-left-color:${info.color}">` +
        `<span class="av">${cfg.avatars[info.slot]}</span>` +
        `<span class="nm">${esc(info.name)}${info.bot ? ' <small>bot</small>' : ''}${r[12] & 64 ? ' 👑' : ''}${r[21] ? ` <small>🏆${r[21]}</small>` : ''}</span>` +
        `<b class="pt">${r[7]}</b>` +
        `<span class="sub"><span>${r[5] ? w.icon + ammo : '💤'}</span><span>⚔️ ${r[8]} · 💀 ${r[9]}${r[15] >= 2 ? ` · 🔥${r[15]}` : ''}</span></span>` +
        `<div class="bar score"><i style="width:${pct}%;background:${info.color}"></i></div></div>`;
    })
    .join('');
  if (scores !== lastScores) {
    $('scores').innerHTML = scores;
    lastScores = scores;
  }

  const mine = s.pm.get(myId);
  if (mine) {
    $('hptxt').textContent = `❤️ ${Math.max(0, Math.ceil(mine[4]))} HP`;
    $('streak').textContent = mine[15] >= 2 ? `🔥 ${mine[15]}` : '';
    $('hpbar').style.width = `${clamp(mine[4], 0, 100)}%`;
    $('shbar').style.width = `${clamp(mine[16], 0, 100)}%`;
    const w = weaponOf(mine[10]);
    $('wname').textContent = `${w.icon} ${w.name}`;
    $('wammo').textContent = w.ammo ? `${mine[11]} / ${w.ammo}` : '∞';
    $('dashbar').style.width = `${mine[13]}%`;
    $('dashwrap').classList.toggle('ready', mine[13] >= 100);
    $('peelbar').style.width = `${mine[14]}%`;
    $('peelwrap').classList.toggle('ready', mine[14] >= 100);
    $('dashBtn').classList.toggle('cool', mine[13] < 100);
    $('peelBtn').classList.toggle('cool', mine[14] < 100);
    const buffs = [];
    if (mine[18] > 0) buffs.push(`<span>⭐ Superster ${Math.ceil(mine[18] / 10)}s</span>`);
    if (mine[19] > 0) buffs.push(`<span>⚡ Turbo ${Math.ceil(mine[19] / 10)}s</span>`);
    if (mine[20] > 0) buffs.push(`<span>👟 Sneller ${Math.ceil(mine[20] / 10)}s</span>`);
    if (mine[12] & 8) buffs.push('<span>🥶 Vertraagd</span>');
    if (mine[12] & 64) buffs.push('<span>👑 Kroon!</span>');
    const html = buffs.join('');
    if ($('buffs').innerHTML !== html) $('buffs').innerHTML = html;
    $('vignette').classList.toggle('low', !!mine[5] && mine[4] < 30);

    const rs = $('respawn');
    if (!mine[5] && s.ph !== 'idle') {
      rs.style.display = 'block';
      const who = lastKiller ? `${avatarOf(lastKiller)} ${esc(nameOf(lastKiller))} pakte je af!` : 'Au! Dat deed pijn!';
      rs.innerHTML = `💥 ${who}<small>Je doet zo weer mee</small><b>${Math.max(1, Math.ceil(mine[17] / 10))}</b>`;
    } else {
      rs.style.display = 'none';
    }
  }

  const count = $('count');
  if (s.ph === 'countdown' && s.tm >= 1) {
    count.style.display = 'block';
    if (s.tm !== lastCount) {
      lastCount = s.tm;
      count.textContent = s.tm;
      count.classList.remove('pop');
      void count.offsetWidth;
      count.classList.add('pop');
      sfx('count');
    }
  } else {
    count.style.display = 'none';
    lastCount = -1;
  }

  const over = s.ph === 'over' && s.res;
  $('over').classList.toggle('hidden', !over);
  if (over) {
    const win = s.res[0];
    $('overTitle').innerHTML = win[0] === myId ? '🏆 Jij wint! 🎉' : `🏆 ${avatarOf(win[0])} ${esc(nameOf(win[0]))} wint!`;
    $('overInfo').textContent = win[0] === myId ? 'Wat een held! Wie wordt de volgende winnaar?' : 'Goed gespeeld! Op naar de volgende arena.';
    const medals = ['🥇', '🥈', '🥉', '4️⃣'];
    $('overTable').innerHTML =
      '<tr><th></th><th>Speler</th><th>Punten</th><th>⚔️</th><th>💀</th><th>👑 sec</th><th>🔥</th><th>🎯</th></tr>' +
      s.res
        .map((r, i) => `<tr class="${i === 0 ? 'first' : ''}"><td>${medals[i]}</td><td>${avatarOf(r[0])} ${esc(nameOf(r[0]))}</td><td>${r[1]}</td><td>${r[2]}</td><td>${r[3]}</td><td>${r[4]}</td><td>${r[5]}</td><td>${r[6]}%</td></tr>`)
        .join('');
    $('overTimer').textContent = `Nieuwe ronde over ${s.tm}s…`;
  }
}

function banner(text) {
  const b = $('banner');
  b.textContent = text;
  b.classList.remove('show');
  void b.offsetWidth;
  b.classList.add('show');
}

function addKillfeed(killer, victim, w) {
  const el = document.createElement('div');
  el.className = 'kf';
  const who = (id) => `<span style="color:${colorOf(id)}">${avatarOf(id)} ${esc(nameOf(id))}</span>`;
  el.innerHTML = killer ? `${who(killer)} ${weaponOf(w).icon} ${who(victim)}` : `${who(victim)} 💥`;
  if (killer === myId || victim === myId) el.classList.add('mine');
  const box = $('killfeed');
  box.insertBefore(el, box.firstChild);
  while (box.children.length > 5) box.removeChild(box.lastChild);
  setTimeout(() => el.remove(), 6000);
}

/* ---------- effecten ---------- */
function burst(x, y, colors, n, speed = 160, gr = 0) {
  for (let i = 0; i < n && parts.length < 900; i++) {
    const a = Math.random() * Math.PI * 2;
    const v = speed * (0.3 + Math.random());
    parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0.5 + Math.random() * 0.3, max: 0.8, c: colors[i % colors.length], s: 3 + Math.random() * 4, gr });
  }
}
const CONFETTI = ['#ff6fa8', '#7be0c3', '#ffcf52', '#8ab4ff', '#c58bff', '#ff8a65', '#fff'];
function confetti(x, y, n, speed = 260) {
  for (let i = 0; i < n && parts.length < 900; i++) {
    const a = -Math.PI / 2 + (Math.random() - 0.5) * 2.6;
    const v = speed * (0.4 + Math.random());
    const life = 1 + Math.random() * 0.8;
    parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life, max: life, c: CONFETTI[i % CONFETTI.length], s: 4 + Math.random() * 4, gr: 420 });
  }
}
function floater(x, y, text, color, size, life = 0.8) {
  if (floaters.length > 70) floaters.shift();
  floaters.push({ x: x + (Math.random() - 0.5) * 16, y, text, color, size, life });
}
const KILL_COLORS = [
  ['#8b5a2b', '#c68642', '#ffe135'],
  ['#d9a45b', '#fff', '#4fc3f7'],
  ['#ff6fa8', '#7be0c3', '#ffcf52'],
  ['#ff6a2a', '#ffd25a', '#8a6a5a'],
  ['#bfe9ff', '#fff', '#8fd3f4'],
  ['#a07bff', '#ffe135', '#fff'],
];
const PICK_ICONS = ['❤️', '⭐', '⚡', '🛡️', '👟'];
const PICK_GLOW = ['255,107,129', '255,212,59', '255,170,40', '108,196,255', '140,255,170', '255,255,255'];
const PICK_TEXT = ['+40 HP!', 'Superster!', 'Turbo!', 'Schild!', 'Sneller!'];
const ENV_TEXT = {
  rain: '🍌 Bananenregen!',
  mines: '💣 Zeemijnen! Kijk uit!',
  meteors: '☄️ Meteorenregen!',
  blizzard: '❄️ Sneeuwstorm!',
  ufo: '🛸 UFO-aanval!',
};
const near = (x, y) => clamp(1 - Math.hypot(x - me.x, y - me.y) / 1200, 0.12, 1);

function handleEvent(ev) {
  switch (ev[0]) {
    case 'f': {
      const own = ev[1] === myId;
      shotSound(ev[2], own ? 1 : near(ev[3], ev[4]) * 0.7);
      burst(ev[3], ev[4], [colorOf(ev[1]), '#fff'], 3, 90);
      break;
    }
    case 'p': {
      const [, victim, x, y, dmg, by] = ev;
      floater(x, y - 26, String(dmg), by === myId ? '#ffe135' : '#fff', clamp(14 + dmg * 0.35, 14, 30), 0.7);
      burst(x, y, ['#ffcf52', '#fff4ad', colorOf(victim)], 6, 130);
      if (victim === myId) {
        shake = Math.max(shake, 6 + dmg * 0.2);
        flash = 1;
        sfx('hurt');
      }
      if (by === myId && victim !== myId) sfx('hit');
      break;
    }
    case 'kl': {
      const [, killer, victim, w, x, y] = ev;
      addKillfeed(killer, victim, w);
      burst(x, y, [colorOf(victim), '#fff', '#ffcf52'], 26, 230);
      rings.push({ x, y, r: 70, life: 0.5, max: 0.5, c: '255,255,255' });
      if (victim === myId) {
        lastKiller = killer;
        shake = 14;
        sfx('die');
      } else {
        sfx('kill', near(x, y));
      }
      if (killer === myId && victim !== myId) floater(x, y - 34, '+1 🎉', '#ffe135', 28, 1.1);
      break;
    }
    case 'ks':
      banner(`🔥 ${nameOf(ev[1])} is op dreef! (${ev[2]} op rij · bonuspunt!)`);
      sfx('streak');
      break;
    case 'e':
      rings.push({ x: ev[1], y: ev[2], r: ev[3], life: 0.4, max: 0.4, c: '255,160,40' });
      burst(ev[1], ev[2], ['#ff6a2a', '#ffd25a', '#fff'], 22, 260);
      if (Math.hypot(ev[1] - me.x, ev[2] - me.y) < ev[3] + 250) shake = Math.max(shake, 8);
      sfx('boom', near(ev[1], ev[2]));
      break;
    case 'bl':
      burst(ev[1], ev[2], ['#fff', '#ffe135', '#9be7ff'], 6, 120);
      break;
    case 'sh':
      rings.push({ x: ev[2], y: ev[3], r: 40, life: 0.3, max: 0.3, c: '108,196,255' });
      break;
    case 'ds':
      burst(ev[2], ev[3], ['#fff', '#c8f0ff'], 8, 90);
      if (ev[1] === myId) sfx('dash');
      break;
    case 'pp':
      burst(ev[1], ev[2], ['#ffe135', '#fff'], 6, 70);
      sfx('peel', near(ev[1], ev[2]));
      break;
    case 'sl':
      floater(ev[2], ev[3] - 30, '🥴 Oeps!', '#ffe135', 22, 1);
      burst(ev[2], ev[3], ['#ffe135', '#fff', '#ff9bc0'], 12, 120);
      sfx('slip', near(ev[2], ev[3]));
      break;
    case 'tp':
      burst(ev[2], ev[3], ['#9be7ff', '#fff'], 14, 190);
      burst(ev[4], ev[5], ['#e6a4ff', '#fff'], 14, 190);
      if (ev[1] === myId) sfx('tp');
      break;
    case 'u': {
      const [, x, y, kind, w, id] = ev;
      const col = PICK_GLOW[kind === 5 ? 5 : kind];
      burst(x, y, [`rgb(${col})`, '#fff'], 14, 140);
      rings.push({ x, y, r: 60, life: 0.4, max: 0.4, c: col });
      if (kind === 5) floater(x, y - 28, `${weaponOf(w).icon} ${weaponOf(w).name}`, '#fff', 18, 1.3);
      else floater(x, y - 28, PICK_TEXT[kind], `rgb(${col})`, 20, 1);
      if (id === myId) sfx(kind === 5 ? 'weapon' : kind === 1 ? 'star' : 'pickup');
      break;
    }
    case 'ps':
      rings.push({ x: ev[1], y: ev[2], r: 40, life: 0.5, max: 0.5, c: '255,255,255' });
      break;
    case 'cr':
      confetti(ev[1], ev[2], 18, 220);
      sfx('crate', near(ev[1], ev[2]));
      break;
    case 'o':
      burst(ev[1], ev[2], KILL_COLORS[biome], 4, 70);
      break;
    case 'x': {
      const ice = ev[4] === 1;
      rings.push({ x: ev[1], y: ev[2], r: ev[3], life: 0.45, max: 0.45, c: ice ? '120,210,255' : '255,120,40' });
      burst(ev[1], ev[2], ice ? ['#bfe9ff', '#fff', '#8fd3f4'] : ['#ff6a2a', '#ffd25a', '#fff'], 22, 260);
      if (Math.hypot(ev[1] - me.x, ev[2] - me.y) < ev[3] + 250) shake = Math.max(shake, 7);
      sfx(ice ? 'tp' : 'boom', near(ev[1], ev[2]));
      break;
    }
    case 'ev':
      banner(ENV_TEXT[ev[1]] || '⚠️ Let op!');
      sfx('event');
      break;
    case 'cs':
      banner('👑 De Gouden Kroon is er!');
      sfx('crown');
      break;
    case 'cg':
      banner(`👑 ${nameOf(ev[1])} heeft de Gouden Kroon!`);
      sfx('crown', ev[1] === myId ? 1 : 0.6);
      break;
    case 'cp':
      floater(ev[2], ev[3] - 44, '+1 👑', '#ffd43b', 24, 1);
      break;
    case 'cd':
      floater(ev[1], ev[2] - 30, '👑 Kroon valt!', '#ffd43b', 20, 1.2);
      break;
    case 'wo':
      if (ev[1] === myId) {
        floater(me.x, me.y - 40, 'Ammo op!', '#fff', 20, 1);
        sfx('empty');
      }
      break;
    case 'rs':
      burst(ev[2], ev[3], ['#fff', colorOf(ev[1]), '#ffe135'], 16, 170);
      rings.push({ x: ev[2], y: ev[3], r: 70, life: 0.5, max: 0.5, c: '255,255,255' });
      if (ev[1] === myId) sfx('respawn');
      break;
    case 'm':
      lastKiller = 0;
      document.body.style.background = BIOMES[ev[1]].page;
      banner(`${BIOMES[ev[1]].icon} Nieuwe arena: ${BIOMES[ev[1]].name}`);
      break;
    case 'go':
      banner('AF! 🍌');
      sfx('go');
      break;
    case 'win':
      banner(`🏆 ${nameOf(ev[1])} wint!`);
      for (let i = 0; i < 6; i++) confetti(200 + Math.random() * 1200, 650 + Math.random() * 200, 24, 460);
      sfx('win');
      break;
  }
}

/* ---------- tekenen ---------- */
const touchQuery = matchMedia('(pointer: coarse)');
let layoutW = 0;
let layoutH = 0;
let layoutDpr = 0;
let layoutWorld = null;

// De indeling hoeft alleen opnieuw te worden berekend als het venster verandert (niet elk beeld).
function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2); // een hogere dichtheid kost veel vulsnelheid en ziet niemand
  if (layoutW === innerWidth && layoutH === innerHeight && layoutDpr === dpr && layoutWorld === cfg) return;
  layoutW = innerWidth;
  layoutH = innerHeight;
  layoutDpr = dpr;
  layoutWorld = cfg;
  const cw = Math.floor(innerWidth * dpr);
  const ch = Math.floor(innerHeight * dpr);
  if (canvas.width !== cw || canvas.height !== ch) {
    canvas.width = cw;
    canvas.height = ch;
  }
  const W = cfg ? cfg.world.w : 1600;
  const H = cfg ? cfg.world.h : 900;
  // boven en onder blijft ruimte vrij voor het scorebord en het spelerspaneel (niets dekt de arena af)
  const touch = touchQuery.matches;
  const top = touch ? 46 : 80;
  const bottom = touch ? 0 : 78;
  const availH = innerHeight - top - bottom;
  view.dpr = dpr;
  view.s = Math.min(innerWidth / W, availH / H);
  view.ox = (innerWidth - W * view.s) / 2;
  view.oy = top + (availH - H * view.s) / 2;
}

function toWorld(cx, cy) {
  return { x: (cx - view.ox) / view.s, y: (cy - view.oy) / view.s };
}

function getMove() {
  const dx = (keys.d || keys.arrowright ? 1 : 0) - (keys.a || keys.arrowleft ? 1 : 0) + touchMove.dx;
  const dy = (keys.s || keys.arrowdown ? 1 : 0) - (keys.w || keys.arrowup ? 1 : 0) + touchMove.dy;
  return { dx, dy };
}

function aimAtNearestEnemy(latest) {
  let best = Infinity;
  let ang = null;
  for (const r of latest.p) {
    if (r[0] === myId || !r[5]) continue;
    const d = (r[1] - me.x) ** 2 + (r[2] - me.y) ** 2;
    if (d < best) {
      best = d;
      ang = Math.atan2(r[2] - me.y, r[1] - me.x);
    }
  }
  return ang;
}

function zoneSpeed(x, y) {
  let m = 1;
  for (const z of mapData.zones) {
    if ((z[0] === 0 || z[0] === 2) && (x - z[1]) ** 2 + (y - z[2]) ** 2 < z[3] * z[3]) m *= z[0] === 0 ? cfg.world.mud : cfg.world.boost;
  }
  return m;
}

// Dezelfde botsing als op de server, zodat je niet door bomen en rotsen heen kunt lopen.
function pushOutLocal(o, r, latest) {
  const push = (ox, oy, or) => {
    const dx = o.x - ox;
    const dy = o.y - oy;
    const min = r + or;
    const d2 = dx * dx + dy * dy;
    if (d2 >= min * min) return;
    const d = Math.sqrt(d2) || 0.01;
    o.x = ox + (dx / d) * min;
    o.y = oy + (dy / d) * min;
  };
  for (const ob of mapData.obs) push(ob[1], ob[2], ob[3]);
  for (const c of latest.c || []) push(c[1], c[2], c[3]);
  o.x = clamp(o.x, r, cfg.world.w - r);
  o.y = clamp(o.y, r, cfg.world.h - r);
}

function queueDash() {
  if (!joined || !me.alive) return;
  dashQueued = true;
  dashSend = true;
}
function queuePeel() {
  if (!joined || !me.alive) return;
  peelSend = true;
}

function updateLocal(dt, latest) {
  const row = latest.pm.get(myId);
  if (!row) return;
  const sx = row[1];
  const sy = row[2];
  if (!row[5]) {
    me.x = sx;
    me.y = sy;
    me.alive = false;
    return;
  }
  if (!me.alive || !me.init) {
    me.x = sx;
    me.y = sy;
    me.alive = true;
    me.init = true;
    me.dashT = 0;
    me.bornAt = performance.now();
  }
  const pr = cfg.world.pr;
  const nowMs = performance.now();
  me.flags = row[12];
  if (nowMs > me.dashLock) me.dashPct = row[13];
  // Rollen voorspellen we zelf met dezelfde regels als de server, zodat het meteen reageert.
  if (dashQueued) {
    dashQueued = false;
    if (me.dashT <= 0 && me.dashPct >= 100) {
      const m = getMove();
      const l = Math.hypot(m.dx, m.dy);
      me.ddx = l > 0.1 ? m.dx / l : Math.cos(me.ang);
      me.ddy = l > 0.1 ? m.dy / l : Math.sin(me.ang);
      me.dashT = cfg.world.dashTime;
      me.dashLock = nowMs + 450;
      me.dashPct = 0;
    }
  }
  const slipping = (me.flags & 16) !== 0;
  if (slipping) {
    // uitgleden: de server bepaalt waar je heen glijdt
    const k = Math.min(1, dt * 20);
    me.x += (sx - me.x) * k;
    me.y += (sy - me.y) * k;
    me.dashT = 0;
  } else {
    let vx;
    let vy;
    if (me.dashT > 0) {
      me.dashT -= dt;
      vx = me.ddx * cfg.world.dashSpeed;
      vy = me.ddy * cfg.world.dashSpeed;
    } else {
      let { dx, dy } = getMove();
      const len = Math.hypot(dx, dy);
      if (len > 1) { dx /= len; dy /= len; }
      const sp = cfg.world.speed * rules.speedMul * zoneSpeed(me.x, me.y) * (me.flags & 8 ? 0.6 : 1) * (me.flags & 32 ? 1.35 : 1) * (me.flags & 64 ? 0.9 : 1);
      vx = dx * sp;
      vy = dy * sp;
    }
    me.x = clamp(me.x + vx * dt, pr, cfg.world.w - pr);
    me.y = clamp(me.y + vy * dt, pr, cfg.world.h - pr);
    pushOutLocal(me, pr, latest);
    const ex = sx - me.x;
    const ey = sy - me.y;
    const e = Math.hypot(ex, ey);
    if (e > 150) { me.x = sx; me.y = sy; }
    else if (e > 24 && me.dashT <= 0) {
      const k = Math.min(1, dt * 6);
      me.x += ex * k;
      me.y += ey * k;
    }
  }
  if (touchFiring) {
    const angle = aimAtNearestEnemy(latest);
    if (angle !== null) me.ang = angle;
  } else if (!touchMove.active) {
    const w = toWorld(pointer.cx, pointer.cy);
    me.ang = Math.atan2(w.y - me.y, w.x - me.x);
  }
}

function hpBar(x, y, w, pct, color) {
  ctx.fillStyle = '#0008';
  ctx.fillRect(x - w / 2 - 1, y - 1, w + 2, 7);
  ctx.fillStyle = color;
  ctx.fillRect(x - w / 2, y, w * clamp(pct, 0, 1), 5);
}

function drawPlayer(row, x, y, ang, t) {
  const info = roster.get(row[0]) || { name: '?', color: '#fff', slot: 0, bot: false };
  const pr = cfg.world.pr;
  const flags = row[12];
  const star = flags & 2;
  const isMe = row[0] === myId;
  if (!row[5]) return;

  ctx.save();
  if (row[6] && !star && Math.floor(t / 80) % 2) ctx.globalAlpha = 0.5;
  ctx.fillStyle = 'rgba(0,0,0,.2)';
  ctx.beginPath();
  ctx.ellipse(x, y + pr - 1, pr * 1.05, pr * 0.45, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = `${info.color}55`;
  ctx.strokeStyle = isMe ? '#fff' : info.color;
  ctx.lineWidth = isMe ? 5 : 4;
  ctx.beginPath();
  ctx.arc(x, y, pr + 3, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  if (isMe) {
    ctx.strokeStyle = info.color;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(x, y, pr + 3, 0, Math.PI * 2);
    ctx.stroke();
  }
  if (star) {
    ctx.lineWidth = 5;
    for (let i = 0; i < 8; i++) {
      ctx.strokeStyle = `hsl(${(i * 45 + t * 0.3) % 360},95%,60%)`;
      ctx.beginPath();
      ctx.arc(x, y, pr + 11, (i * Math.PI) / 4 + t * 0.004, (i * Math.PI) / 4 + t * 0.004 + 0.7);
      ctx.stroke();
    }
  }
  if (flags & 4) {
    ctx.fillStyle = `rgba(255,170,40,${0.28 + 0.12 * Math.sin(t * 0.03)})`;
    ctx.beginPath();
    ctx.arc(x, y, pr + 9, 0, Math.PI * 2);
    ctx.fill();
  }
  if (row[16] > 0) {
    ctx.fillStyle = 'rgba(108,196,255,.22)';
    ctx.strokeStyle = 'rgba(108,196,255,.95)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(x, y, pr + 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  if (flags & 8) {
    ctx.strokeStyle = 'rgba(160,225,255,.95)';
    ctx.lineWidth = 3;
    ctx.setLineDash([5, 5]);
    ctx.beginPath();
    ctx.arc(x, y, pr + 6, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  if (flags & 1 && parts.length < 880) parts.push({ x, y, vx: 0, vy: 0, life: 0.25, max: 0.25, c: info.color, s: pr * 1.7, gr: 0, round: true });
  if (flags & 32 && parts.length < 880 && Math.random() < 0.5) parts.push({ x, y: y + 8, vx: 0, vy: 0, life: 0.3, max: 0.3, c: '#fff', s: 6, gr: 0, round: true });
  ctx.restore();

  // het figuurtje zelf (kijkt de kant op waar je richt)
  ctx.save();
  if (row[6] && !star && Math.floor(t / 80) % 2) ctx.globalAlpha = 0.5;
  ctx.translate(x, y - 2);
  if (flags & 16) ctx.rotate(t * 0.02);
  ctx.scale(Math.cos(ang) < 0 ? -1 : 1, 1);
  ctx.drawImage(sprite(cfg.avatars[info.slot]), -26, -27, 52, 52);
  ctx.restore();

  // wapen in de hand
  const wd = weaponOf(row[10]);
  const wx = x + Math.cos(ang) * (pr + 8);
  const wy = y + Math.sin(ang) * (pr + 8) + 2;
  ctx.drawImage(sprite(wd.icon), wx - 14, wy - 14, 28, 28);

  if (flags & 64) {
    const bob = Math.sin(t * 0.008) * 3;
    const grad = ctx.createRadialGradient(x, y - pr - 20, 2, x, y - pr - 20, 30);
    grad.addColorStop(0, 'rgba(255,225,80,.8)');
    grad.addColorStop(1, 'rgba(255,225,80,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(x, y - pr - 20, 30, 0, Math.PI * 2);
    ctx.fill();
    ctx.drawImage(sprite('👑'), x - 17, y - pr - 40 + bob, 34, 34);
  }

  ctx.fillStyle = '#fff';
  ctx.font = '700 14px "Trebuchet MS", "Segoe UI", sans-serif';
  ctx.textAlign = 'center';
  ctx.strokeStyle = '#000b';
  ctx.lineWidth = 3;
  const label = `${info.bot ? '🤖 ' : ''}${info.name}`;
  const ny = y - pr - (flags & 64 ? 52 : 17);
  ctx.strokeText(label, x, ny);
  ctx.fillText(label, x, ny);
  hpBar(x, y - pr - (flags & 64 ? 46 : 11), 44, row[4] / 100, row[4] < 30 ? '#ff4d4d' : '#6bdb7a');
  if (isMe && performance.now() - me.bornAt < 8000) {
    const bob = Math.sin(t * 0.008) * 4;
    ctx.fillStyle = '#fff4ad';
    ctx.strokeStyle = '#497c43';
    ctx.lineWidth = 3;
    ctx.font = '900 16px "Trebuchet MS", "Segoe UI", sans-serif';
    ctx.strokeText('▼ JIJ', x, ny - 22 + bob);
    ctx.fillText('▼ JIJ', x, ny - 22 + bob);
  }
}

function drawPickup(k, t) {
  const [id, x, y, kind, w] = k;
  const bob = Math.sin(t * 0.006 + id) * 3;
  const pulse = 1 + 0.08 * Math.sin(t * 0.01 + id);
  const col = PICK_GLOW[kind === 5 ? 5 : kind];
  const glow = ctx.createRadialGradient(x, y, 2, x, y, 32);
  glow.addColorStop(0, `rgba(${col},.7)`);
  glow.addColorStop(1, `rgba(${col},0)`);
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(x, y, 32, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,.55)';
  ctx.strokeStyle = `rgba(${col},.95)`;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(x, y, 19 * pulse, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  const icon = kind === 5 ? weaponOf(w).icon : PICK_ICONS[kind];
  ctx.drawImage(sprite(icon), x - 15 * pulse, y - 15 * pulse + bob, 30 * pulse, 30 * pulse);
}

function drawCrownGround(c, t) {
  const [x, y] = c;
  const bob = Math.sin(t * 0.005) * 4;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(t * 0.0006);
  for (let i = 0; i < 8; i++) {
    ctx.rotate(Math.PI / 4);
    const grad = ctx.createLinearGradient(0, 0, 0, -60);
    grad.addColorStop(0, 'rgba(255,225,80,.5)');
    grad.addColorStop(1, 'rgba(255,225,80,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(-7, 0);
    ctx.lineTo(0, -62);
    ctx.lineTo(7, 0);
    ctx.fill();
  }
  ctx.restore();
  ctx.strokeStyle = 'rgba(255,215,60,.9)';
  ctx.lineWidth = 4;
  ctx.setLineDash([10, 8]);
  ctx.lineDashOffset = -t * 0.02;
  ctx.beginPath();
  ctx.arc(x, y, 38, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.drawImage(sprite('👑'), x - 24, y - 28 + bob, 48, 48);
}

function drawPeel(e, t) {
  const [id, x, y, owner] = e;
  ctx.fillStyle = 'rgba(0,0,0,.18)';
  ctx.beginPath();
  ctx.ellipse(x, y + 8, 14, 5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = colorOf(owner);
  ctx.globalAlpha = 0.55;
  ctx.lineWidth = 3;
  ctx.setLineDash([4, 4]);
  ctx.beginPath();
  ctx.arc(x, y, 17 + Math.sin(t * 0.006 + id) * 1.5, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.globalAlpha = 1;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(-0.6 + id);
  ctx.drawImage(sprite('🍌'), -15, -15, 30, 30);
  ctx.restore();
}

const easeOutBack = (x) => 1 + 2.70158 * Math.pow(x - 1, 3) + 1.70158 * Math.pow(x - 1, 2);
const bulletTmp = [0, 0, 0, 0, 0, 0];
const JUMP2 = 220 * 220; // verder dan dit tussen twee snapshots = teleport (portaal, opstaan): niet laten glijden

/*
 * Kogels vliegen kaarsrecht. Zit een kogel in beide snapshots, dan lopen we er netjes tussen. Is hij pas in de volgende
 * snapshot verschenen, dan wachten we met tekenen tot zijn eerste snapshot aan de beurt is (anders staat hij een paar
 * beelden stil). Is hij net verdwenen, dan vliegt hij door tot waar de server hem weghaalde.
 */
function drawBullets(a, b, alpha, t, rt) {
  const src = b || a;
  for (const r of src.b) {
    const o = a !== src ? a.bm.get(r[0]) : null;
    let x;
    let y;
    if (o) {
      x = lerp(o[1], r[1], alpha);
      y = lerp(o[2], r[2], alpha);
    } else if (rt >= src.ts) {
      const dtSec = Math.min(rt - src.ts, EXTRAP_MAX * 1000) / 1000;
      const sp = cfg.weapons[r[4]].speed;
      x = r[1] + Math.cos(r[3]) * sp * dtSec;
      y = r[2] + Math.sin(r[3]) * sp * dtSec;
    } else {
      continue;
    }
    bulletTmp[0] = r[0];
    bulletTmp[1] = x;
    bulletTmp[2] = y;
    bulletTmp[3] = r[3];
    bulletTmp[4] = r[4];
    bulletTmp[5] = r[5];
    drawBullet(ctx, bulletTmp, colorOf(r[5]), t);
  }
  if (!b || rt >= b.ts) return;
  for (const o of a.b) {
    if (b.bm.has(o[0])) continue;
    const dtSec = clamp(rt - a.ts, 0, b.ts - a.ts) / 1000;
    const sp = cfg.weapons[o[4]].speed;
    bulletTmp[0] = o[0];
    bulletTmp[1] = o[1] + Math.cos(o[3]) * sp * dtSec;
    bulletTmp[2] = o[2] + Math.sin(o[3]) * sp * dtSec;
    bulletTmp[3] = o[3];
    bulletTmp[4] = o[4];
    bulletTmp[5] = o[5];
    drawBullet(ctx, bulletTmp, colorOf(o[5]), t);
  }
}

function drawWorld(a, b, alpha, t, dt, rt) {
  const { w, h } = cfg.world;
  ctx.drawImage(ground, 0, 0);

  const src = b || a;
  for (const z of mapData.zones) drawZone(ctx, z, biome, t);
  for (const hz of src.hz) drawHazard(ctx, hz, t);
  for (const e of src.pl) drawPeel(e, t);
  for (const k of src.k) drawPickup(k, t);
  if (src.cr && !src.cr[2]) drawCrownGround(src.cr, t);

  // Alles wat op de grond staat wordt op diepte gesorteerd: wie lager staat, staat voor.
  const pop = clamp((t - mapAt) / 450, 0, 1);
  const popScale = pop < 1 ? easeOutBack(pop) : 1;
  const items = [];
  for (const o of mapData.obs) items.push({ y: o[2] + o[3] * 0.6, o });
  for (const c of src.c) items.push({ y: c[2] + c[3], c });
  for (const r of src.p) {
    if (r[0] === myId) {
      items.push({ y: me.y + 10, p: r, x: me.x, y0: me.y, ang: me.ang });
      continue;
    }
    let x = r[1];
    let y = r[2];
    let ang = r[3];
    const o = b && a.pm.get(r[0]);
    if (o) {
      if ((o[1] - r[1]) ** 2 + (o[2] - r[2]) ** 2 > JUMP2) {
        if (alpha < 0.5) { x = o[1]; y = o[2]; }
      } else {
        x = lerp(o[1], r[1], alpha);
        y = lerp(o[2], r[2], alpha);
      }
      ang = lerpAngle(o[3], r[3], Math.min(alpha, 1));
    }
    items.push({ y: y + 10, p: r, x, y0: y, ang });
  }
  items.sort((p, q) => p.y - q.y);
  for (const it of items) {
    if (it.o) drawObstacle(ctx, it.o, biome, t, popScale, rockCache.get(it.o));
    else if (it.c) drawCrate(ctx, it.c, biome, t);
    else drawPlayer(it.p, it.x, it.y0, it.ang, t);
  }

  drawBullets(a, b, alpha, t, rt);
  drawAmbient(ctx, ambient, biome, dt, t, w, h);

  for (const g of rings) {
    const f = g.life / g.max;
    ctx.strokeStyle = `rgba(${g.c},${f})`;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(g.x, g.y, g.r * (1 - f * 0.6), 0, Math.PI * 2);
    ctx.stroke();
    g.life -= dt;
  }
  // Deeltjes: bijwerken, tekenen en weghalen in één ronde (geen splice per deeltje).
  let n = 0;
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i];
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vy += (p.gr || 0) * dt;
    const damp = p.gr ? 0.985 : 0.92;
    p.vx *= damp;
    p.vy *= damp;
    p.life -= dt;
    if (p.life <= 0) continue;
    parts[n++] = p;
    ctx.globalAlpha = clamp(p.life / p.max, 0, 1);
    ctx.fillStyle = p.c;
    if (p.round) {
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.s / 2, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillRect(p.x - p.s / 2, p.y - p.s / 2, p.s, p.s);
    }
  }
  parts.length = n;
  ctx.globalAlpha = 1;
  ctx.textAlign = 'center';
  n = 0;
  for (let i = 0; i < floaters.length; i++) {
    const f = floaters[i];
    f.y -= 45 * dt;
    f.life -= dt;
    if (f.life <= 0) continue;
    floaters[n++] = f;
    ctx.globalAlpha = clamp(f.life / 0.4, 0, 1);
    ctx.font = `800 ${f.size}px "Trebuchet MS", "Segoe UI", sans-serif`;
    ctx.strokeStyle = '#000';
    ctx.lineWidth = 3;
    ctx.strokeText(f.text, f.x, f.y);
    ctx.fillStyle = f.color;
    ctx.fillText(f.text, f.x, f.y);
  }
  floaters.length = n;
  ctx.globalAlpha = 1;
  n = 0;
  for (let i = 0; i < rings.length; i++) if (rings[i].life > 0) rings[n++] = rings[i];
  rings.length = n;

  if (flash > 0) {
    ctx.fillStyle = `rgba(255,120,80,${flash * 0.2})`;
    ctx.fillRect(0, 0, w, h);
    flash = Math.max(0, flash - dt * 3);
  }
}

function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - lastFrame) / 1000);
  lastFrame = now;
  resize();

  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = BIOMES[biome].page;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  if (!joined || !cfg || !snaps.length || offset === null || !ground) return;

  const rt = now - offset - interp;
  const n = snaps.length;
  let i = n - 1;
  while (i > 0 && snaps[i].ts > rt) i--;
  let a;
  let b = null;
  let alpha = 0;
  if (i < n - 1) {
    a = snaps[i];
    b = snaps[i + 1];
    alpha = clamp((rt - a.ts) / (b.ts - a.ts || 1), 0, 1);
  } else if (n >= 2) {
    // De volgende snapshot is er nog niet: we rekenen even door op snelheid in plaats van stil te staan.
    a = snaps[n - 2];
    b = snaps[n - 1];
    const span = b.ts - a.ts || 1;
    alpha = b.pz ? 1 : clamp((rt - a.ts) / span, 1, 1 + (EXTRAP_MAX * 1000) / span);
  } else {
    a = snaps[0];
  }

  for (const s of snaps) {
    if (s.evDone || s.ts > rt) continue;
    s.evDone = true;
    if (rt - s.ts < 1000) for (const ev of s.ev) handleEvent(ev);
  }
  while (snaps.length > 2 && snaps[1].ts < rt - 300) snaps.shift();

  const latest = snaps[snaps.length - 1];
  updateLocal(dt, latest);
  if (now - lastHud > 100) {
    lastHud = now;
    updateHud(latest);
  }

  shake = Math.max(0, shake - dt * 30);
  const sx = (Math.random() - 0.5) * shake;
  const sy = (Math.random() - 0.5) * shake;
  const k = view.dpr * view.s;
  ctx.setTransform(k, 0, 0, k, view.dpr * (view.ox + sx), view.dpr * (view.oy + sy));
  drawWorld(a, b, alpha, now, dt, rt);
}

/* ---------- invoer ---------- */
window.addEventListener('keydown', (e) => {
  if (!joined) return;
  const k = e.key.toLowerCase();
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
  keys[k] = true;
  if (k === 'shift' && !e.repeat) queueDash();
  if ((k === 'e' || k === 'q') && !e.repeat) queuePeel();
  if (k === 'm') setMuted(!muted);
  if (k === 'n') musicOn = !musicOn;
});
window.addEventListener('keyup', (e) => {
  keys[e.key.toLowerCase()] = false;
});
window.addEventListener('blur', () => {
  for (const k in keys) keys[k] = false;
  firing = false;
  touchFiring = false;
  touchMove.dx = 0;
  touchMove.dy = 0;
  touchMove.active = false;
  $('knob').style.transform = 'translate(-50%, -50%)';
});
canvas.addEventListener('mousedown', (e) => {
  if (e.button === 0) firing = true;
  if (e.button === 2) queueDash();
  pointer.cx = e.clientX;
  pointer.cy = e.clientY;
});
window.addEventListener('mouseup', () => {
  firing = false;
});
window.addEventListener('mousemove', (e) => {
  pointer.cx = e.clientX;
  pointer.cy = e.clientY;
});
window.addEventListener('contextmenu', (e) => e.preventDefault());

const stick = $('stick');
const knob = $('knob');
function updateStick(e) {
  const rect = stick.getBoundingClientRect();
  const radius = Math.max(1, rect.width * 0.34);
  const dx = (e.clientX - (rect.left + rect.width / 2)) / radius;
  const dy = (e.clientY - (rect.top + rect.height / 2)) / radius;
  const length = Math.hypot(dx, dy);
  const scale = length > 1 ? 1 / length : 1;
  touchMove.dx = dx * scale;
  touchMove.dy = dy * scale;
  knob.style.transform = `translate(calc(-50% + ${touchMove.dx * radius}px), calc(-50% + ${touchMove.dy * radius}px))`;
}
stick.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  touchMove.active = true;
  stick.setPointerCapture(e.pointerId);
  updateStick(e);
});
stick.addEventListener('pointermove', (e) => {
  if (touchMove.active && stick.hasPointerCapture(e.pointerId)) updateStick(e);
});
function releaseStick() {
  touchMove.dx = 0;
  touchMove.dy = 0;
  touchMove.active = false;
  knob.style.transform = 'translate(-50%, -50%)';
}
stick.addEventListener('pointerup', releaseStick);
stick.addEventListener('pointercancel', releaseStick);
$('fireBtn').addEventListener('pointerdown', (e) => {
  e.preventDefault();
  touchFiring = true;
  $('fireBtn').setPointerCapture(e.pointerId);
});
$('fireBtn').addEventListener('pointerup', () => { touchFiring = false; });
$('fireBtn').addEventListener('pointercancel', () => { touchFiring = false; });
$('dashBtn').addEventListener('pointerdown', (e) => {
  e.preventDefault();
  queueDash();
});
$('peelBtn').addEventListener('pointerdown', (e) => {
  e.preventDefault();
  queuePeel();
});
$('sndBtn').addEventListener('click', () => {
  unlockAudio();
  setMuted(!muted);
});

// Invoer gaat alleen naar de server als er iets verandert (plus af en toe een teken van leven).
let lastInput = '';
let lastInputAt = 0;
setInterval(() => {
  if (!joined || !ws || ws.readyState !== 1) return;
  const { dx, dy } = getMove();
  const fire = firing || touchFiring || keys[' '] ? 1 : 0;
  const ang = Math.round(me.ang * 100) / 100;
  const state = `${dx},${dy},${ang},${fire}`;
  const now = performance.now();
  if (state === lastInput && !dashSend && !peelSend && now - lastInputAt < 500) return;
  lastInput = state;
  lastInputAt = now;
  ws.send(JSON.stringify({ t: 'input', dx, dy, ang, f: fire, d: dashSend ? 1 : 0, e: peelSend ? 1 : 0 }));
  dashSend = false;
  peelSend = false;
}, 33);

setInterval(() => {
  if (ws && ws.readyState === 1) ws.send(JSON.stringify({ t: 'ping', ts: performance.now() }));
}, 2000);

function doJoin() {
  unlockAudio();
  $('name').blur();
  const name = $('name').value.trim();
  playerStore.setName(name);
  $('joinBtn').disabled = true;
  $('status').textContent = '';
  ws.send(JSON.stringify({ t: 'join', name, cid: playerStore.cid() }));
}
$('joinBtn').addEventListener('click', doJoin);
$('name').addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !$('joinBtn').disabled) doJoin();
});
$('name').value = playerStore.name();

connect();
requestAnimationFrame(frame);
