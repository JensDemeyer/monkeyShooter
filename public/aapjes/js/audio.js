'use strict';

/**
 * Geluid: de audio-context ontgrendelen, losse geluidseffecten (tone, sfx) en de vrolijke
 * achtergrondmuziek (musicTick, toneAt) met de aan/uit-knop (setMuted).
 */

/* ---------- geluid ---------- */
let actx = null;
let muted = false;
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
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g).connect(actx.destination);
  o.start(t);
  o.stop(t + dur);
}
function sfx(name) {
  const now = performance.now();
  const gap = name === 'kill' ? 45 : name === 'shoot' ? 90 : name === 'dash' ? 120 : 150;
  if (now - (lastSfx[name] || 0) < gap) return;
  lastSfx[name] = now;
  if (name === 'shoot') tone(520, 0.06, 'square', 0.015, 260);
  else if (name === 'kill') tone(300 + Math.random() * 120, 0.09, 'triangle', 0.05, 120);
  else if (name === 'hurt') tone(160, 0.2, 'sawtooth', 0.08, 70);
  else if (name === 'die') tone(220, 0.6, 'sawtooth', 0.1, 40);
  else if (name === 'level') { tone(520, 0.12, 'square', 0.06); setTimeout(() => tone(780, 0.2, 'square', 0.06), 110); }
  else if (name === 'heal') tone(660, 0.18, 'sine', 0.07, 990);
  else if (name === 'wave') tone(180, 0.5, 'square', 0.06, 360);
  else if (name === 'dash') tone(320, 0.16, 'sine', 0.06, 1100);
  else if (name === 'boom') { tone(150, 0.4, 'sawtooth', 0.09, 38); tone(90, 0.45, 'square', 0.05, 30); }
  else if (name === 'boss') { tone(110, 0.9, 'sawtooth', 0.09, 80); setTimeout(() => tone(82, 1.0, 'sawtooth', 0.09, 60), 350); }
  else if (name === 'pickup') { tone(880, 0.1, 'sine', 0.07, 1320); setTimeout(() => tone(1320, 0.14, 'sine', 0.06), 80); }
  else if (name === 'star') [523, 659, 784, 1047].forEach((f, i) => setTimeout(() => tone(f, 0.14, 'triangle', 0.07), i * 70));
  else if (name === 'freeze') tone(1400, 0.5, 'triangle', 0.06, 380);
  else if (name === 'crate') { tone(700, 0.08, 'square', 0.05, 350); setTimeout(() => tone(980, 0.1, 'square', 0.04, 500), 60); }
  else if (name === 'tp') tone(300, 0.35, 'sine', 0.07, 1600);
  else if (name === 'win') [523, 659, 784, 1047, 784, 1047, 1319].forEach((f, i) => setTimeout(() => tone(f, 0.2, 'square', 0.06), i * 110));
  else if (name === 'revive') [440, 554, 659, 880].forEach((f, i) => setTimeout(() => tone(f, 0.15, 'sine', 0.07), i * 80));
}

function toneAt(time, freq, dur, type, vol) {
  const o = actx.createOscillator();
  const g = actx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, time);
  g.gain.setValueAtTime(0.0001, time);
  g.gain.linearRampToValueAtTime(vol, time + 0.02);
  g.gain.exponentialRampToValueAtTime(0.0001, time + dur);
  o.connect(g).connect(actx.destination);
  o.start(time);
  o.stop(time + dur + 0.05);
}

/* Vrolijke achtergrondmuziek: per wereld een eigen grondtoon, bij een baas sneller en spannender (N = aan/uit). */
const MUSIC_SCALES = [[0, 2, 4, 7, 9], [0, 2, 4, 7, 9], [0, 2, 4, 7, 9], [0, 3, 5, 7, 10], [0, 2, 4, 7, 9], [0, 3, 5, 7, 10]];
const MUSIC_ROOTS = [196, 220, 262, 147, 233, 175];
const MELODY = [[0, 2, 4, 2, 5, 4, 2, 0], [0, 0, 2, 4, 3, 2, 1, 0], [4, 5, 4, 2, 3, 2, 0, 2], [0, 2, 4, 5, 7, 5, 4, 2]];
let musicOn = true;
let musicBoss = false;
let musicNext = 0;
let musicStep = 0;
function musicTick() {
  if (!actx || muted || !musicOn || !joined) return;
  const now = actx.currentTime;
  if (musicNext < now) musicNext = now + 0.05;
  const stepLen = 60 / (musicBoss ? 150 : 108) / 2;
  while (musicNext < now + 0.35) {
    const sc = MUSIC_SCALES[musicBoss ? 3 : biome];
    const root = MUSIC_ROOTS[biome];
    const hz = (deg, oct) => root * Math.pow(2, (sc[((deg % 5) + 5) % 5] + 12 * (oct + Math.floor(deg / 5))) / 12);
    if (musicStep % 4 === 0) toneAt(musicNext, hz(musicStep % 8 === 0 ? 0 : 3, -1), stepLen * 3.4, 'triangle', 0.05);
    const bar = Math.floor(musicStep / 8) % MELODY.length;
    const deg = MELODY[bar][musicStep % 8];
    if (deg >= 0 && (musicStep % 2 === 0 || Math.random() < 0.6)) {
      toneAt(musicNext, hz(deg, 0), stepLen * 1.6, musicBoss ? 'square' : 'triangle', musicBoss ? 0.02 : 0.03);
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
