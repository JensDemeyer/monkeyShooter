'use strict';

/** Gedeelde hulpjes voor de Bananen-battle-tests: een rustige testarena en een functie om de game te laten draaien. */

const { Game } = require('../game');

// Een rustige arena zonder obstakels, pickups of gebeurtenissen, midden in een wedstrijd.
function arena(n = 2) {
  const game = new Game({ autoFill: false });
  const players = [];
  for (let i = 0; i < n; i++) players.push(game.addPlayer(`P${i}`));
  game.phase = 'play';
  game.obstacles = [];
  game.crates = [];
  game.zones = [];
  game.pickups = [];
  game.hazards = [];
  game.pickT = 1e9;
  game.envT = 1e9;
  game.crownT = 1e9;
  for (const p of players) {
    p.inv = 0;
    p.x = 800;
    p.y = 450;
  }
  return { game, players };
}

function runFor(game, seconds) {
  const events = [];
  for (let i = 0; i < seconds * 30; i++) {
    game.step(1 / 30);
    events.push(...game.snapshot().ev);
  }
  return events;
}

module.exports = { arena, runFor };
