'use strict';

/** Tests voor de kaart: eerlijke arena, obstakels en kratten, portalen. */

const test = require('node:test');
const assert = require('node:assert/strict');
const { generateArena, SPAWNS, W, H } = require('../maps');
const { arena, runFor } = require('./helpers');

test('arena is eerlijk: alles gespiegeld, spawns en midden vrij, portalen gekoppeld', () => {
  for (let i = 0; i < 25; i++) {
    const m = generateArena();
    assert.ok(m.obstacles.length >= 10, 'genoeg obstakels voor dekking');
    for (const o of m.obstacles) {
      assert.ok(m.obstacles.some((q) => q.x === W - o.x && q.y === H - o.y && q.r === o.r), 'obstakel heeft een spiegelbeeld');
      assert.ok(Math.hypot(o.x - W / 2, o.y - H / 2) > 85 + o.r, 'midden blijft vrij');
      for (const [sx, sy] of SPAWNS) assert.ok(Math.hypot(o.x - sx, o.y - sy) > 75 + o.r, 'spawnplek blijft vrij');
    }
    const portals = m.zones.filter((z) => z.kind === 3);
    assert.equal(portals.length, 2);
    assert.equal(m.zones[portals[0].link], portals[1]);
    assert.equal(m.zones[portals[1].link], portals[0]);
    assert.ok(m.spots.length >= 8, 'plekken voor wapens en power-ups');
  }
});

test('bomen en rotsen blokkeren spelers en kogels, kratten gaan kapot', () => {
  const { game, players } = arena(2);
  const [a, b] = players;
  game.obstacles = [{ kind: 1, x: 500, y: 450, r: 30, v: 0 }];
  a.x = 300;
  a.y = 450;
  b.x = 700;
  b.y = 450;
  game.setInput(a, { dx: 0, dy: 0, ang: 0, f: 1 });
  runFor(game, 1.5);
  assert.equal(b.hp, 100, 'de rots vangt de banaan op');

  game.setInput(a, { dx: 1, dy: 0, ang: 0, f: 0 });
  runFor(game, 2);
  assert.ok(a.x <= 500 - 30 - 18 + 0.5, `speler liep door de rots: ${a.x}`);

  game.obstacles = [];
  game.crates = [{ id: 999, x: 600, y: 450, r: 20, hp: 10, maxHp: 10, dead: false }];
  a.x = 300;
  a.y = 450;
  b.x = 800;
  b.y = 100;
  game.setInput(a, { dx: 0, dy: 0, ang: 0, f: 1 });
  const events = runFor(game, 1);
  assert.ok(events.some((e) => e[0] === 'cr'), 'krat breekt');
  assert.ok(game.pickups.length >= 1, 'krat laat een cadeautje vallen');
});

test('portalen: je komt bij de tweeling uit en kaatst niet meteen terug', () => {
  const { game, players } = arena(2);
  const [a] = players;
  game.zones = [
    { kind: 3, x: 200, y: 200, r: 34, link: 1 },
    { kind: 3, x: 1400, y: 700, r: 34, link: 0 },
  ];
  a.x = 200;
  a.y = 200;
  const events = runFor(game, 0.5);
  assert.ok(events.some((e) => e[0] === 'tp'));
  assert.ok(Math.hypot(a.x - 1400, a.y - 700) < 5, `speler staat bij het andere portaal: ${a.x},${a.y}`);
});
