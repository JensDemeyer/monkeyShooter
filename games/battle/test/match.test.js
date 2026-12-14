'use strict';

/** Tests voor de wedstrijd en de admin-regels: einde van een ronde, regels, tijdslimiet, uitzetten, werelden en herstart. */

const test = require('node:test');
const assert = require('node:assert/strict');
const { Game } = require('../game');
const { WEAPONS } = require('../config');
const { arena, runFor } = require('./helpers');

test('wedstrijd eindigt bij de puntenlimiet en start daarna in een nieuwe wereld', () => {
  const { game, players } = arena(2);
  const [a, b] = players;
  const firstBiome = game.biome;
  a.score = game.rules.scoreLimit - 1;
  a.x = 300;
  b.x = 600;
  b.hp = 1;
  game.setInput(a, { dx: 0, dy: 0, ang: 0, f: 1 });
  const events = runFor(game, 1);
  assert.equal(game.phase, 'over');
  assert.ok(events.some((e) => e[0] === 'win' && e[1] === a.id));
  assert.equal(a.wins, 1);
  assert.equal(game.snapshot().res[0][0], a.id, 'uitslag bevat de winnaar bovenaan');

  runFor(game, 15);
  assert.equal(game.phase, 'countdown');
  assert.equal(game.matchNo, 2);
  assert.notEqual(game.biome, firstBiome, 'nieuwe wereld');
  assert.equal(a.score, 0);
});

test('regels van de admin worden gecontroleerd en doen hun werk', () => {
  const game = new Game({ autoFill: false });
  assert.deepEqual(game.setRules({ scoreLimit: 7, matchTime: 9999, dmgMul: 3, nonsense: 1, crown: 'ja' }), ['scoreLimit', 'matchTime']);
  assert.equal(game.rules.scoreLimit, 5, 'puntenlimiet klopt op de stap van 5');
  assert.equal(game.rules.matchTime, 600, 'tijdslimiet is begrensd');
  assert.equal(game.rules.dmgMul, 1, 'waarde buiten de keuzes wordt genegeerd');
  assert.equal(game.rules.crown, true, 'een schakelaar wil true of false');
  assert.deepEqual(game.setRules({ weapons: ['rocket', 'tank'] }), ['weapons']);
  assert.deepEqual(game.rules.weapons, ['rocket']);
});

test('schade, tempo, terugkomtijd en puntenlimiet volgen de regels', () => {
  const { game, players } = arena(2);
  const [a, b] = players;
  game.setRules({ dmgMul: 2, respawn: 7, speedMul: 1.5, scoreLimit: 5 });
  b.hp = 100;
  game.hurt(b, 10, a.id, 0);
  assert.equal(b.hp, 80, 'dubbele schade');
  game.hurt(b, 1000, a.id, 0);
  assert.equal(b.respawnT, 7);

  a.x = 300;
  a.y = 450;
  game.setInput(a, { dx: 1, dy: 0, ang: 0, f: 0 });
  game.step(1);
  assert.ok(a.x - 300 > 235 * 1.4 && a.x - 300 < 235 * 1.6, `tempo ×1,5: ${a.x - 300}`);

  a.score = 5;
  game.step(1 / 30);
  assert.equal(game.phase, 'over', 'lagere puntenlimiet beslist meteen');
});

test('zonder tijdslimiet gaat de ronde door, met tijdslimiet wint wie voorstaat', () => {
  const { game, players } = arena(2);
  const [a, b] = players;
  game.setRules({ matchTime: 0 });
  game.matchTime = 5000;
  a.score = 3;
  game.step(1 / 30);
  assert.equal(game.phase, 'play');
  assert.equal(game.snapshot().mt, -1, 'client krijgt −1 voor "geen limiet"');

  game.setRules({ matchTime: 60 });
  game.matchTime = 61;
  b.score = 3;
  game.step(1 / 30);
  assert.equal(game.phase, 'play');
  assert.equal(game.overtime, true, 'gelijkstand geeft verlenging');
  a.score = 4;
  game.step(1 / 30);
  assert.equal(game.phase, 'over');
  assert.equal(game.snapshot().res[0][0], a.id);
});

test('wapens, power-ups, rampen en kroon kunnen uit', () => {
  const { game } = arena(2);
  game.pickups = [];
  game.spots = [{ x: 100, y: 100 }, { x: 200, y: 200 }, { x: 300, y: 300 }, { x: 400, y: 400 }, { x: 500, y: 500 }, { x: 600, y: 600 }];
  game.setRules({ weapons: ['slime'] });
  for (let i = 0; i < 6; i++) game.spawnPickup(5);
  assert.ok(game.pickups.length > 0 && game.pickups.every((k) => WEAPONS[k.w].id === 'slime'), 'alleen toegestane wapens');

  game.setRules({ weapons: [] });
  game.pickups = [];
  for (let i = 0; i < 40; i++) game.spawnPickup();
  assert.ok(game.pickups.length > 0 && game.pickups.every((k) => k.kind !== 5), 'geen wapens meer op de grond');

  game.setRules({ events: false, crown: false });
  game.envT = 0;
  game.crownT = 0;
  game.biome = 1;
  game.step(1 / 30);
  assert.equal(game.hazards.length, 0, 'geen natuurrampen');
  assert.equal(game.crown, null, 'geen kroon');
});

test('wereld vastzetten en de volgende wereld alvast doorgeven in het eindscherm', () => {
  const { game, players } = arena(2);
  game.setRules({ biome: 3 });
  game.command('finish');
  assert.equal(game.phase, 'over');
  assert.equal(game.snapshot().nb, 3, 'volgende wereld is al bekend');
  game.setRules({ biome: 5 });
  assert.equal(game.snapshot().nb, 5, 'de admin kan hem nog wijzigen');
  game.timer = 0;
  game.step(1 / 30);
  assert.equal(game.phase, 'countdown');
  assert.equal(game.biome, 5);
  assert.equal(game.snapshot().nb, -1);

  game.setRules({ biome: -1 });
  game.phase = 'play';
  game.command('finish');
  const next = game.snapshot().nb;
  assert.notEqual(next, 5, 'willekeurig = altijd een andere wereld');
  assert.ok(next >= 0 && next < 6);
  game.timer = 0;
  game.step(1 / 30);
  assert.equal(game.biome, next);
  assert.equal(players.length, 2);
});

test('herstart: nieuwe ronde, schone scores, zelfde wereld', () => {
  const { game, players } = arena(2);
  const [a] = players;
  a.score = 4;
  const biome = game.biome;
  const no = game.matchNo;
  game.command('restart');
  assert.equal(game.phase, 'countdown');
  assert.equal(game.matchNo, no + 1);
  assert.equal(game.biome, biome);
  assert.equal(a.score, 0);
  game.phase = 'play';
  game.command('finish');
  assert.equal(game.phase, 'over');
  game.command('restart');
  assert.equal(game.phase, 'countdown', 'ook vanuit het eindscherm');
});
