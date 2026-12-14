'use strict';

/**
 * Een minuscuul nepspel om de gedeelde motor (lib/ + server.js) te testen zonder echte game.
 * Het volgt het "gamemodule-contract" uit README-AANPASSEN.md en doet verder bijna niets.
 *
 *   const { fakeModule } = require('./fake-game');
 *   const s = await start({ games: [fakeModule('spel1'), fakeModule('spel2')] });
 */

const { defaults, applyRules } = require('../lib/rules');

const RULES = [
  { key: 'points', group: 'Test', label: 'Punten', icon: '🏁', type: 'range', min: 5, max: 50, step: 5, default: 15 },
  { key: 'speed', group: 'Test', label: 'Tempo', icon: '👟', type: 'select', options: [{ v: 1, label: '1×' }, { v: 2, label: '2×' }], default: 1 },
  { key: 'crown', group: 'Test', label: 'Kroon', icon: '👑', type: 'toggle', default: true },
  { key: 'tags', group: 'Test', label: 'Labels', icon: '🏷️', type: 'multi', options: [{ v: 'a', label: 'A' }, { v: 'b', label: 'B' }] },
  { key: 'maxPlayers', group: 'Spelers', label: 'Maximaal', icon: '👥', type: 'range', min: 1, max: 4, step: 1, default: 4 },
];

const PRESETS = [
  { id: 'snel', name: 'Snel', icon: '⚡', desc: 'Weinig punten', rules: { points: 5, speed: 2 } },
  { id: 'normaal', name: 'Normaal', icon: '🍌', desc: 'Standaard', rules: { points: 15, speed: 1 } },
];

class FakeGame {
  constructor() {
    this.rules = defaults(RULES);
    this.players = new Map();
    this.nextId = 1;
    this.tick = 0;
    this.phase = 'idle';
    this.rosterDirty = false;
    this.mapDirty = false;
    this.commands = [];
  }

  humanCount() {
    let n = 0;
    for (const p of this.players.values()) if (!p.bot) n++;
    return n;
  }

  maxPlayers() {
    return this.rules.maxPlayers;
  }

  addPlayer(name, opts = {}) {
    if (this.players.size >= this.maxPlayers()) return null;
    const p = { id: this.nextId++, name, bot: !!opts.bot, skill: opts.skill === undefined ? 1 : opts.skill, slot: this.players.size, color: '#ffffff', x: 0, y: 0, input: {} };
    this.players.set(p.id, p);
    this.rosterDirty = true;
    if (this.phase === 'idle' && !p.bot) this.phase = 'play';
    return p;
  }

  removePlayer(id) {
    this.players.delete(id);
    this.rosterDirty = true;
    if (this.humanCount() === 0) {
      this.players.clear();
      this.phase = 'idle';
    }
  }

  dismissBot(id) {
    const p = this.players.get(id);
    if (!p || !p.bot) return false;
    this.players.delete(id);
    return true;
  }

  setBotSkill(id, skill) {
    const p = this.players.get(id);
    if (p && p.bot) p.skill = skill;
  }

  roster() {
    return [...this.players.values()].map((p) => ({ id: p.id, name: p.name, color: p.color, slot: p.slot, bot: p.bot, skill: p.bot ? p.skill : undefined }));
  }

  setRules(patch) {
    return applyRules(RULES, this.rules, patch);
  }

  setInput(p, msg) {
    p.input = { dx: Number.isFinite(msg.dx) ? msg.dx : 0 };
  }

  command(name) {
    this.commands.push(name);
  }

  step() {
    if (this.phase !== 'idle') this.tick++;
  }

  snapshot() {
    return { t: 's', n: this.tick, ph: this.phase, p: [...this.players.values()].map((p) => [p.id, p.x, p.y]) };
  }

  mapMsg() {
    return { t: 'map', v: 1 };
  }
}

// Een complete gamemodule rond het nepspel (zelfde vorm als games/<id>/index.js).
function fakeModule(id = 'fake') {
  return {
    id,
    name: `Testgame ${id}`,
    icon: '🧪',
    kind: 'Test',
    blurb: 'Alleen voor tests.',
    card: { art: ['🧪'], colors: ['#ffe58a', '#ffb86b'] },
    phases: { idle: 'Leeg', play: 'Bezig' },
    schema: RULES,
    presets: PRESETS,
    actions: [{ id: 'reset', label: 'Reset' }],
    create: () => new FakeGame(),
    welcome: () => ({ extra: 'welkom' }),
    intro: (game) => [game.mapMsg()],

    // Berichten van spelers die de motor zelf niet kent.
    message(room, ws, msg) {
      if (msg.t === 'echo') room.send(ws, { t: 'echoed', text: String(msg.text) });
    },

    // Extra admin-acties van deze game.
    admin(room, ws, msg) {
      const game = room.game;
      switch (msg.a) {
        case 'addBot':
          game.addPlayer('Bot', { bot: true, skill: msg.skill });
          break;
        case 'botSkill':
          game.setBotSkill(Number(msg.id) | 0, msg.skill);
          break;
        case 'reset':
          game.command('reset');
          break;
        default:
          return false;
      }
      room.syncRoster();
      return true;
    },

    afterSend(room) {
      room.afterSends = (room.afterSends || 0) + 1;
    },
  };
}

module.exports = { fakeModule, FakeGame, RULES, PRESETS };
