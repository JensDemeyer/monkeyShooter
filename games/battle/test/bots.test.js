'use strict';

/** Tests voor spelers en bots: aanvullen met bots, een volledige botwedstrijd, bots beheren en bot-niveaus. */

const test = require('node:test');
const assert = require('node:assert/strict');
const { Game } = require('../game');
const { W, H } = require('../maps');
const { arena } = require('./helpers');

test('bots vullen aan tot 3 spelers (1 tegen 1 tegen 1) en maken plaats voor mensen', () => {
  const game = new Game();
  const h1 = game.addPlayer('Ik');
  assert.equal(game.players.size, 3);
  assert.equal([...game.players.values()].filter((p) => p.bot).length, 2);

  game.setRules({ fill: 2 });
  assert.equal(game.players.size, 2);
  game.setRules({ fill: 4 });
  assert.equal(game.players.size, 4);

  game.addPlayer('Vriend');
  assert.equal(game.players.size, 4, 'bot maakt plaats voor de vriend');
  game.addPlayer('Vriend2');
  game.addPlayer('Vriend3');
  assert.equal([...game.players.values()].filter((p) => !p.bot).length, 4);
  assert.equal(game.addPlayer('Te laat'), null);

  game.removePlayer(h1.id);
  assert.equal([...game.players.values()].filter((p) => !p.bot).length, 3);
});

test('drie bots vechten een hele wedstrijd uit zonder fouten', () => {
  const game = new Game({ autoFill: false });
  const first = game.addPlayer('A');
  game.addPlayer('B', { bot: true });
  game.addPlayer('C', { bot: true });
  first.bot = true;
  let kills = 0;
  for (let i = 0; i < 30 * 320 && game.phase !== 'over'; i++) {
    game.step(1 / 30);
    for (const e of game.snapshot().ev) if (e[0] === 'kl') kills++;
    for (const p of game.players.values()) {
      assert.ok(p.x >= 0 && p.x <= W && p.y >= 0 && p.y <= H, 'speler blijft in de arena');
    }
  }
  assert.equal(game.phase, 'over', 'wedstrijd eindigt');
  assert.ok(kills >= 5, `bots maken elkaar af: ${kills}`);
  assert.ok(game.ranking()[0].score >= 1);
});

test('bots per niveau toevoegen, bijstellen en weghalen; maximum volgt de regel', () => {
  const game = new Game();
  const me = game.addPlayer('Ik');
  assert.equal(game.players.size, 3);

  game.setRules({ skill: 0 });
  assert.ok([...game.players.values()].filter((p) => p.bot).every((p) => p.skill === 0), 'niveau voor alle bots');

  game.setRules({ fill: 1 });
  assert.equal(game.players.size, 1, 'oefenen zonder bots mag');
  const bot = game.addBot(2);
  assert.equal(bot.bot, true);
  assert.equal(bot.skill, 2);
  assert.equal(game.rules.fill, 2);
  game.setBotSkill(bot.id, 1);
  assert.equal(bot.skill, 1);
  assert.equal(game.roster().find((p) => p.id === bot.id).skill, 1);

  game.addBot();
  game.addBot();
  assert.equal(game.addBot(), null, 'vol');
  assert.equal(game.players.size, 4);
  assert.equal(game.dismissBot(bot.id), true);
  assert.equal(game.players.size, 3);
  assert.equal(game.rules.fill, 3, 'weggehaalde bot komt niet terug');
  assert.equal(game.dismissBot(me.id), false, 'mensen zijn geen bots');

  game.setRules({ maxPlayers: 2 });
  assert.equal(game.players.size, 2, 'te veel bots verdwijnen');
  game.addPlayer('Vriend');
  assert.equal(game.humanCount(), 2);
  assert.equal(game.setRules({ maxPlayers: 2 }).length, 0);
  game.rules.maxPlayers = 4;
  game.setRules({ maxPlayers: 2 });
  assert.ok(game.rules.maxPlayers >= 2);
});

test('een zwakke en een pittige bot verschillen in nauwkeurigheid', () => {
  const hits = (skill) => {
    let total = 0;
    for (let round = 0; round < 6; round++) {
      const { game, players } = arena(2);
      const [shooter, target] = players;
      shooter.bot = true;
      shooter.skill = skill;
      game.phase = 'play';
      shooter.x = 300;
      shooter.y = 450;
      target.x = 900;
      target.y = 450;
      target.hp = 1e6;
      game.step(1 / 30);
      for (let i = 0; i < 30 * 6; i++) {
        target.hp = 1e6;
        game.step(1 / 30);
        for (const e of game.snapshot().ev) if (e[0] === 'p' && e[1] === target.id) total++;
      }
    }
    return total;
  };
  const easy = hits(0);
  const hard = hits(2);
  assert.ok(hard > easy, `pittig (${hard}) raakt vaker dan makkelijk (${easy})`);
});
