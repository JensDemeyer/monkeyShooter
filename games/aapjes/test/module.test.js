'use strict';

/** De koppeling met de hub (index.js): welkomstbericht, intro, admin-acties en berichten van spelers, zonder echte netwerkverbinding. */

const test = require('node:test');
const assert = require('node:assert/strict');
const mod = require('../index');
const CL = require('../classes');
const { RULES, PRESETS } = require('../rules');
const { bots, giveClass, quietWave } = require('./helpers');

test('module: vorm, welkom, intro en admin-acties', () => {
  assert.equal(mod.id, 'aapjes');
  assert.equal(mod.schema, RULES);
  assert.equal(mod.presets, PRESETS);
  assert.deepEqual(mod.actions.map((a) => a.id), ['restart', 'skip', 'heal']);
  assert.ok(mod.actions.every((a) => a.label));

  const game = mod.create();
  const p = game.addPlayer('A');
  const welcome = mod.welcome(game, p);
  assert.equal(welcome.world.w, 1600);
  assert.ok(welcome.upgrades.length > 10 && welcome.mtypes.length === 9 && welcome.bosses.length === 6);
  p.dirty = true;
  const intro = mod.intro(game, p);
  assert.deepEqual(intro.map((m) => m.t), ['map', 'me']);
  assert.equal(p.dirty, false);

  const room = {
    game, sockets: new Map(), sent: [], synced: 0,
    send(ws, m) { this.sent.push([ws, m]); },
    syncRoster() { this.synced++; },
  };
  assert.equal(mod.admin(room, null, { a: 'addBot', skill: 2 }), true);
  const bot = bots(game)[0];
  assert.equal(bot.skill, 2);
  assert.equal(mod.admin(room, null, { a: 'botSkill', id: bot.id, skill: 0 }), true);
  assert.equal(bot.skill, 0);
  assert.equal(mod.admin(room, null, { a: 'skip' }), true);
  assert.equal(mod.admin(room, null, { a: 'heal' }), true);
  assert.equal(mod.admin(room, null, { a: 'restart' }), true);
  assert.equal(room.synced, 5, 'elke actie ververst de spelerslijst');
  assert.equal(mod.admin(room, null, { a: 'onbekend' }), false);
  assert.equal(room.synced, 5);

  // upgrade kiezen en doorsturen naar de speler zelf; bots hebben geen verbinding
  game.rollChoices(p);
  p.pending = 1;
  const choice = p.choices[0];
  mod.message(room, { player: p }, { t: 'pick', id: choice });
  assert.equal(p.pending, 0);
  assert.equal(p.ups[choice], 1);
  p.dirty = true;
  bot.dirty = true;
  room.sockets.set(p.id, 'ws-a');
  mod.afterSend(room);
  assert.equal(room.sent.length, 1);
  assert.equal(room.sent[0][0], 'ws-a');
  assert.equal(room.sent[0][1].t, 'me');
  assert.equal(p.dirty, false);
  assert.equal(bot.dirty, true);
  mod.afterSend(room);
  assert.equal(room.sent.length, 1, 'niets meer te sturen');
});

test('snapshot en meInfo bevatten klas en kogelsoort; welkom stuurt de hele boom mee', () => {
  const { game, players } = quietWave(1);
  const [p] = players;
  giveClass(game, p, 'flame');
  game.fire(p);
  const snap = game.snapshot();
  const row = snap.p[0];
  assert.equal(row.length, 20);
  assert.equal(row[19], CL.BY_ID.get('flame').n);
  assert.equal(snap.b.length, 1);
  assert.equal(snap.b[0][6], CL.BULLET.FLAME);
  assert.equal(CL.BY_N[row[19]].id, 'flame');

  const info = game.meInfo(p);
  assert.equal(info.cls, 'flame');
  assert.deepEqual(info.clsOpts, []);
  assert.equal(info.nextClass, 0);

  const welcome = mod.welcome(game, p);
  assert.equal(welcome.classes.length, 35);
  assert.deepEqual(welcome.tiers, [5, 12, 20]);
  const angel = welcome.classes.find((c) => c.id === 'angel');
  assert.equal(angel.aura.r, 290);
  assert.equal(angel.parent, 'medic');
  assert.ok(welcome.classes.every((c) => c.n >= 1 && c.n <= 35 && c.mods));
  JSON.stringify(welcome);

  // klas kiezen via het netwerkbericht
  const q = game.addPlayer('Q');
  q.level = 5;
  game.refreshClass(q);
  const room = { game, sockets: new Map(), send() {}, syncRoster() {} };
  mod.message(room, { player: q }, { t: 'cls', id: 'healer' });
  assert.equal(q.cls, 'healer');
  mod.message(room, { player: q }, { t: 'cls', id: 'tank' });
  assert.equal(q.cls, 'healer', 'tweede keer negeren');
  assert.ok(RULES.some((r) => r.key === 'classes' && r.type === 'toggle' && r.default === true));
});
