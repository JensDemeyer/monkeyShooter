'use strict';

/**
 * Geluid: de WebAudio-context (unlockAudio), korte effecten (tone, SFX, sfx, shotSound),
 * de procedurele muziek (musicInit, musicTick …) en het aan/uit-zetten (setMuted).
 */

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
