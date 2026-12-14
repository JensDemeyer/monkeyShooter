'use strict';

/**
 * De arena: afmetingen, spawnplekken en `generateArena`, dat elke ronde een nieuwe eerlijke
 * (gespiegelde) kaart maakt met obstakels, kratten, zones en plekken voor cadeautjes.
 */

const W = 1600;
const H = 900;
const PLAYER_R = 18;
const BIOME_COUNT = 6;

// Vaste startplekken: eerst de vier hoeken, dan de middens van de randen.
const SPAWNS = [
  [150, 150], [W - 150, H - 150], [W - 150, 150], [150, H - 150],
  [W / 2, 100], [W / 2, H - 100], [110, H / 2], [W - 110, H / 2],
];

const rand = (a, b) => a + Math.random() * (b - a);
const int = (n) => Math.floor(Math.random() * n);

/**
 * Maakt een eerlijke arena: alles wat links staat komt gespiegeld (180 graden) terug rechts.
 * Bomen/rotsen blokkeren lopen en schieten, kratten kun je kapotschieten, zones hebben een effect:
 * 0 modder (vertraagt), 1 genezend bloemenveld, 2 boostpad (sneller), 3 portaal (naar zijn tweelingportaal).
 * 'spots' zijn de plekken waar wapens en power-ups verschijnen.
 */
function generateArena() {
  const placed = SPAWNS.map(([x, y]) => ({ x, y, r: 75 }));
  placed.push({ x: W / 2, y: H / 2, r: 85 }); // het midden blijft vrij voor de Gouden Kroon

  const pair = (r, gap, margin) => {
    for (let i = 0; i < 90; i++) {
      const x = rand(margin + r, W / 2 - r - 12);
      const y = rand(margin + r, H - margin - r);
      const a = { x: Math.round(x), y: Math.round(y), r: Math.round(r) };
      const b = { x: W - a.x, y: H - a.y, r: a.r };
      if (Math.hypot(a.x - b.x, a.y - b.y) < 2 * r + gap) continue;
      if (placed.some((o) => Math.hypot(o.x - a.x, o.y - a.y) < o.r + r + gap || Math.hypot(o.x - b.x, o.y - b.y) < o.r + r + gap)) continue;
      placed.push(a, b);
      return [a, b];
    }
    return null;
  };

  const obstacles = [];
  const solidPairs = 6 + int(3);
  for (let i = 0; i < solidPairs; i++) {
    const kind = Math.random() < 0.5 ? 0 : 1; // 0 boom, 1 rots
    const p = pair(kind === 0 ? rand(30, 38) : rand(22, 30), 80, 70);
    const v = int(3);
    if (p) for (const o of p) obstacles.push({ kind, x: o.x, y: o.y, r: o.r, v });
  }

  const crates = [];
  for (let i = 0; i < 2; i++) {
    const p = pair(20, 60, 70);
    if (p) crates.push(...p);
  }

  const zones = [];
  const addZone = (kind, r, gap) => {
    const p = pair(r, gap, 40);
    if (!p) return;
    const i = zones.length;
    zones.push({ kind, x: p[0].x, y: p[0].y, r: p[0].r, link: i + 1 });
    zones.push({ kind, x: p[1].x, y: p[1].y, r: p[1].r, link: i });
  };
  addZone(3, 34, 50);
  addZone(0, rand(65, 85), 20);
  addZone(1, 55, 40);
  addZone(2, 45, 30);

  const spots = [];
  for (let i = 0; i < 5; i++) {
    const p = pair(14, 40, 60);
    if (p) spots.push(...p.map((o) => ({ x: o.x, y: o.y })));
  }

  return { obstacles, crates, zones, spots };
}

module.exports = { W, H, PLAYER_R, BIOME_COUNT, SPAWNS, generateArena };
