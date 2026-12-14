'use strict';

/** Tests voor het gevecht: wapens en ammo, treffers en doodgaan, Gouden Kroon, bananenschil en rollen. */

const test = require('node:test');
const assert = require('node:assert/strict');
const { WEAPONS } = require('../config');
const { arena, runFor } = require('./helpers');

test('wapens: hagel, raket met terugslag, ammo raakt op', () => {
  const { game, players } = arena(2);
  const [a, b] = players;
  a.x = 300;
  b.x = 800;

  a.weapon = 1;
  a.ammo = 2;
  game.setInput(a, { dx: 0, dy: 0, ang: 0, f: 1 });
  game.step(1 / 30);
  assert.equal(game.bullets.length, WEAPONS[1].count, 'hagel schiet meerdere kogels');
  assert.equal(a.ammo, 1);
  runFor(game, 1);
  assert.equal(a.weapon, 0, 'zonder ammo terug naar de banaanblaster');

  game.bullets = [];
  b.hp = 100;
  b.kx = 0;
  b.x = 500;
  b.y = 450;
  a.x = 300;
  a.y = 450;
  a.weapon = 2;
  a.ammo = 3;
  a.cd = 0;
  game.setInput(a, { dx: 0, dy: 0, ang: 0, f: 1 });
  runFor(game, 0.7);
  assert.ok(b.hp < 100, 'raket raakt');
  assert.ok(Math.abs(b.kx) > 10 || b.x > 505, 'raket duwt de tegenstander weg');
});

test('treffers geven punten, de dode staat na een paar seconden weer op met schone lei', () => {
  const { game, players } = arena(2);
  const [a, b] = players;
  a.x = 300;
  b.x = 600;
  b.hp = 5;
  b.weapon = 3;
  b.ammo = 4;
  a.hp = 50;
  game.setInput(a, { dx: 0, dy: 0, ang: 0, f: 1 });
  const events = runFor(game, 0.6);
  assert.equal(b.alive, false);
  const kl = events.find((e) => e[0] === 'kl');
  assert.ok(kl && kl[1] === a.id && kl[2] === b.id, 'killfeed-gebeurtenis');
  assert.equal(a.score, 1);
  assert.equal(a.kills, 1);
  assert.ok(a.hp > 50, 'winnaar krijgt wat leven terug');
  assert.ok(game.pickups.some((k) => k.kind === 5 && k.w === 3), 'dode laat zijn wapen vallen');

  game.setInput(a, { dx: 0, dy: 0, ang: 0, f: 0 });
  runFor(game, game.rules.respawn + 0.5);
  assert.equal(b.alive, true);
  assert.equal(b.weapon, 0);
  assert.equal(b.hp, 100);
  assert.ok(b.inv > 0, 'even onkwetsbaar na het opstaan');
});

test('Gouden Kroon: punten voor wie hem vasthoudt, valt bij sneuvelen', () => {
  const { game, players } = arena(2);
  const [a, b] = players;
  a.x = 200;
  a.y = 200;
  b.x = 1400;
  b.y = 700;
  game.crown = { x: 200, y: 200, holder: 0, lock: 0 };
  game.step(1 / 30);
  assert.equal(game.crown.holder, a.id, 'wie op de kroon staat pakt hem');
  runFor(game, 8.5);
  assert.ok(a.score >= 2, `kroonpunten: ${a.score}`);
  assert.ok(a.crownTime > 8);

  game.hurt(a, 1000, b.id, 0);
  assert.equal(game.crown.holder, 0, 'kroon valt');
  assert.equal(b.score, 1, 'de killer krijgt een punt');
});

test('bananenschil laat een tegenstander uitglijden, de eigenaar niet', () => {
  const { game, players } = arena(2);
  const [a, b] = players;
  a.x = 300;
  a.y = 450;
  b.x = 900;
  b.y = 450;
  a.lastDx = 1;
  a.lastDy = 0;
  game.setInput(a, { dx: 0, dy: 0, ang: 0, e: 1 });
  game.step(1 / 30);
  assert.equal(game.peels.length, 1);
  const peel = game.peels[0];
  b.x = peel.x + 200;
  b.y = peel.y;
  runFor(game, 1);
  assert.equal(a.slipT <= 0, true, 'eigenaar glijdt niet');
  b.x = peel.x + 5;
  b.y = peel.y;
  game.step(1 / 30);
  assert.ok(b.slipT > 0.5, 'tegenstander glijdt uit');
  assert.equal(game.peels.length, 0, 'schil is op');
});

test('rollen: snel, onkwetsbaar, daarna even wachten', () => {
  const { game, players } = arena(1);
  const [a] = players;
  a.x = 300;
  game.setInput(a, { dx: 1, dy: 0, ang: 0, d: 1 });
  game.step(1 / 30);
  assert.ok(a.dashT > 0 && a.inv > 0);
  for (let i = 0; i < 6; i++) game.step(1 / 30);
  assert.ok(a.x - 300 > 120, `rol te kort: ${a.x - 300}`);
  const cd = a.dashCd;
  game.setInput(a, { dx: 1, dy: 0, ang: 0, d: 1 });
  game.step(1 / 30);
  assert.ok(a.dashT <= 0 && a.dashCd < cd, 'tweede rol meteen erna mag niet');
});
