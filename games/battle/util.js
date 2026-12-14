'use strict';

/**
 * Kleine rekenhulpjes die overal in Bananen-battle gebruikt worden:
 * begrenzen, willekeurige getallen, schudden en de afstand van een punt tot een lijnstuk.
 */

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const rand = (a, b) => a + Math.random() * (b - a);
const int = (n) => Math.floor(Math.random() * n);
const round = Math.round;

function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = int(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function segDist2(px, py, ax, ay, bx, by) {
  const abx = bx - ax;
  const aby = by - ay;
  const len2 = abx * abx + aby * aby;
  const t = len2 > 0 ? clamp(((px - ax) * abx + (py - ay) * aby) / len2, 0, 1) : 0;
  const dx = ax + abx * t - px;
  const dy = ay + aby * t - py;
  return dx * dx + dy * dy;
}

module.exports = { clamp, rand, int, round, shuffle, segDist2 };
