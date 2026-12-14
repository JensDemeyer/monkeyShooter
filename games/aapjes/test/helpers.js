'use strict';

/** Gedeelde hulpfuncties voor de Aapjes-aanval-tests (kaart leegmaken, bots en mensen zoeken, een klas geven, een rustige golf). */

const { Game } = require('../game');
const CL = require('../classes');

const DT = 1 / 60;

function botInput(game, p) {
  const alive = game.monkeys.filter((m) => !m.dead);
  let target = null;
  let best = Infinity;
  for (const m of alive) {
    const d = Math.hypot(m.x - p.x, m.y - p.y);
    if (d < best) {
      best = d;
      target = m;
    }
  }
  const input = { dx: 0, dy: 0, f: false, ang: p.ang };
  if (target) {
    input.ang = Math.atan2(target.y - p.y, target.x - p.x);
    input.f = true;
    if (best < 200) {
      input.dx = (p.x - target.x) / best;
      input.dy = (p.y - target.y) / best;
    } else {
      // Naar een ver doelwit toe en eromheen draaien: een werper-aap die achter een boom blijft staan,
      // moet je opzoeken (anders blijft de golf eindeloos duren).
      const side = Math.floor(game.time / 3) % 2 ? 1 : -1;
      const toward = best > 350 ? 1 : 0;
      const ux = (target.x - p.x) / best;
      const uy = (target.y - p.y) / best;
      input.dx = ux * toward - uy * side * 0.8;
      input.dy = uy * toward + ux * side * 0.8;
    }
  }
  return input;
}

function pickRandomUpgrades(game) {
  for (const p of game.players.values()) {
    while (p.pending > 0 && p.choices) game.chooseUpgrade(p, p.choices[0]);
  }
}

// Lege kaart: geen obstakels, kratten of zones.
function clearMap(game) {
  game.obstacles = [];
  game.crates = [];
  game.zones = [];
}

function seeded(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function segDist2(px, py, ax, ay, bx, by) {
  const abx = bx - ax;
  const aby = by - ay;
  const len2 = abx * abx + aby * aby;
  const t = len2 > 0 ? Math.min(1, Math.max(0, ((px - ax) * abx + (py - ay) * aby) / len2)) : 0;
  return (ax + abx * t - px) ** 2 + (ay + aby * t - py) ** 2;
}

const bots = (game) => [...game.players.values()].filter((p) => p.bot);
const humans = (game) => [...game.players.values()].filter((p) => !p.bot);
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

// Een speler direct een klas geven (level en stats kloppen dan mee).
function giveClass(game, p, id) {
  const lin = CL.lineage(id);
  p.level = Math.max(p.level, CL.TIERS[lin.length - 1]);
  p.cls = id;
  p.clsTier = lin.length;
  game.restat(p);
  game.refreshClass(p);
  p.hp = p.st.maxHp;
}

// Rustige wave zonder aapjes in beweging: genoeg voor tests over auras, kogels en stats.
function quietWave(n = 2) {
  const game = new Game();
  const players = [];
  for (let i = 0; i < n; i++) players.push(game.addPlayer(`P${i}`));
  clearMap(game);
  game.phase = 'wave';
  game.freeze = 1e9;
  game.spawnMonkey(0, 1500, 100);
  game.pickups = [];
  for (const p of players) {
    p.x = 400;
    p.y = 450;
  }
  return { game, players };
}

module.exports = { DT, botInput, pickRandomUpgrades, clearMap, seeded, segDist2, bots, humans, dist, giveClass, quietWave };
