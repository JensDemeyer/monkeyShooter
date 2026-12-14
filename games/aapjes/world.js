'use strict';

const W = 1600;
const H = 900;
const PLAYER_R = 18;
const BIOME_COUNT = 6;
const WAVES_PER_BIOME = 5;
const CLEAR_R = 190;

// Elke 5 golven (tot en met de baas) verhuist het spel naar een nieuwe wereld.
function biomeOf(wave) {
  return Math.floor(Math.max(0, wave - 1) / WAVES_PER_BIOME) % BIOME_COUNT;
}

const rand = (a, b) => a + Math.random() * (b - a);
const int = (n) => Math.floor(Math.random() * n);

/**
 * Maakt een nieuwe speelvelden-indeling: bomen en rotsen (blokkeren lopen en schieten),
 * kratten (kapot te schieten, bevatten een cadeautje), modderplassen (vertragen)
 * en een genezend bloemenveld. Het midden blijft vrij voor de spelers.
 */
function generateMap({ wave, avoid = [] }) {
  const placed = [];
  const place = (r, gap, margin) => {
    for (let i = 0; i < 60; i++) {
      const x = rand(margin + r, W - margin - r);
      const y = rand(margin + r, H - margin - r);
      if (Math.hypot(x - W / 2, y - H / 2) < CLEAR_R + r) continue;
      if (avoid.some((a) => Math.hypot(a.x - x, a.y - y) < 80 + r)) continue;
      if (placed.some((o) => Math.hypot(o.x - x, o.y - y) < o.r + r + gap)) continue;
      const o = { x: Math.round(x), y: Math.round(y), r: Math.round(r) };
      placed.push(o);
      return o;
    }
    return null;
  };

  const boss = wave % 5 === 0;
  const obstacles = [];
  const solid = (boss ? 4 : 6) + Math.min(4, Math.floor(wave / 4)) + int(3);
  for (let i = 0; i < solid; i++) {
    const kind = Math.random() < 0.5 ? 0 : 1; // 0 = boom, 1 = rots
    const o = place(kind === 0 ? rand(30, 38) : rand(22, 30), 90, 80);
    if (o) obstacles.push({ kind, x: o.x, y: o.y, r: o.r, v: int(3) });
  }

  const crates = [];
  const crateCount = 3 + int(2);
  for (let i = 0; i < crateCount; i++) {
    const o = place(20, 70, 70);
    if (o) crates.push(o);
  }

  const zones = [];
  for (let i = 0; i < 3; i++) {
    const o = place(rand(60, 95), 20, 40);
    if (o) zones.push({ kind: 0, x: o.x, y: o.y, r: o.r }); // 0 = modder (vertraagt)
  }
  if (wave >= 2) {
    const o = place(70, 40, 60);
    if (o) zones.push({ kind: 1, x: o.x, y: o.y, r: o.r }); // 1 = genezend bloemenveld
  }

  return { obstacles, crates, zones };
}

module.exports = { W, H, PLAYER_R, BIOME_COUNT, WAVES_PER_BIOME, biomeOf, generateMap };
