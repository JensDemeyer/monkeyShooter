'use strict';

/** De ruimtelijke rasters (grid.js): ze mogen niets veranderen ten opzichte van alles afzoeken. */

const test = require('node:test');
const assert = require('node:assert/strict');
const { Game } = require('../game');
const { DT, clearMap, seeded, segDist2, dist } = require('./helpers');

test('raster: kogels en bommen raken precies dezelfde aapjes als alles afzoeken', () => {
  const rnd = seeded(42);
  const game = new Game();
  const p = game.addPlayer('A');
  clearMap(game);
  game.phase = 'wave';
  game.wave = 8;
  game.freeze = 1e9;
  const types = [0, 1, 2, 3, 5, 6, 7, 4];
  for (let i = 0; i < 120; i++) game.spawnMonkey(types[i % types.length], 40 + rnd() * 1520, 40 + rnd() * 820);
  for (const m of game.monkeys) m.hp = m.maxHp = 1e9;

  for (let n = 0; n < 500; n++) {
    const ang = rnd() * Math.PI * 2;
    const x = 30 + rnd() * 1540;
    const y = 30 + rnd() * 840;
    const pierce = n % 3 === 2 ? 2 : 0;
    const splash = n % 2 ? 70 : 0;
    const b = {
      id: 1e6 + n, x, y, px: x, py: y, vx: Math.cos(ang) * 650, vy: Math.sin(ang) * 650, ang, dmg: 1000, crit: false, life: 0.9,
      pierce, splash, bounce: 0, burn: 0, frost: 0, owner: p.id, hit: null, dead: false,
    };
    const x1 = x + b.vx * DT;
    const y1 = y + b.vy * DT;

    const expected = game.monkeys.map(() => 0);
    let left = pierce;
    for (let i = 0; i < game.monkeys.length; i++) {
      const m = game.monkeys[i];
      if (segDist2(m.x, m.y, x, y, x1, y1) >= (m.r + 6) ** 2) continue;
      expected[i] += 1000;
      if (splash) {
        game.monkeys.forEach((o, j) => {
          if (j !== i && (o.x - m.x) ** 2 + (o.y - m.y) ** 2 < splash * splash) expected[j] += 500;
        });
      }
      if (left-- <= 0) break;
    }

    const before = game.monkeys.map((m) => m.hp);
    game.bullets.push(b);
    game.updateBullets(DT);
    game.bullets.length = 0;
    const got = game.monkeys.map((m, i) => before[i] - m.hp);
    assert.deepEqual(got, expected, `kogel ${n}`);
  }
});

test('aapjes worden uit elkaar geduwd, ook over rastergrenzen heen', () => {
  const rnd = seeded(7);
  const game = new Game();
  game.addPlayer('A');
  clearMap(game);
  game.phase = 'wave';
  game.freeze = 1e9;
  for (let i = 0; i < 60; i++) game.spawnMonkey(i % 5 === 0 ? 2 : 0, 700 + rnd() * 40, 400 + rnd() * 40);
  for (let i = 0; i < 120; i++) game.step(DT);
  let worst = Infinity;
  for (let i = 0; i < game.monkeys.length; i++) {
    for (let j = i + 1; j < game.monkeys.length; j++) {
      const a = game.monkeys[i];
      const b = game.monkeys[j];
      worst = Math.min(worst, dist(a, b) / (a.r + b.r));
    }
  }
  assert.ok(worst > 0.85, `aapjes liggen nog op elkaar (${worst.toFixed(2)})`);
});
