'use strict';

/**
 * Kleine algemene hulpfuncties zonder spelkennis: begrenzen, schudden, afstand tot een lijnstuk
 * en dode dingen uit een lijst halen zonder een nieuwe lijst te maken.
 */

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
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

// Haalt dode dingen uit een lijst zonder een nieuwe array te maken.
function dropDead(a) {
  let j = 0;
  for (let i = 0; i < a.length; i++) if (!a[i].dead) a[j++] = a[i];
  a.length = j;
}

// Sorteert de eerste n getallen van een (getypeerde) lijst; n is klein, dus invoegsortering volstaat.
function sortPrefix(a, n) {
  for (let i = 1; i < n; i++) {
    const v = a[i];
    let j = i - 1;
    while (j >= 0 && a[j] > v) {
      a[j + 1] = a[j];
      j--;
    }
    a[j + 1] = v;
  }
}

module.exports = { clamp, shuffle, segDist2, dropDead, sortPrefix };
