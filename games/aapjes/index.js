'use strict';

/**
 * De koppeling met de hub: naam en omschrijving van de game, wat een nieuwe speler te zien krijgt (welcome, intro),
 * welke berichten en admin-acties er voor deze game bestaan en hoe de upgrade-keuzes bij de spelers terechtkomen.
 * Het spel zelf staat in game.js.
 */

const { Game } = require('./game');
const { W, H, PLAYER_R } = require('./world');
const { BOSSES } = require('./bosses');
const { UPGRADES, MONKEY_TYPES, DASH_TIME, DASH_SPEED, MUD_SLOW } = require('./config');
const { BOT_SKILLS, RULES, PRESETS } = require('./rules');
const { TIERS, publicClasses } = require('./classes');

const skillArg = (v) => (Number.isInteger(v) && v >= 0 && v < BOT_SKILLS.length ? v : undefined);

module.exports = {
  id: 'aapjes',
  name: 'Aapjes-aanval',
  icon: '🐵',
  kind: 'Samen tegen de aapjes',
  blurb: 'Samen tegen golven aapjes en gemene bazen! Schiet met bananen, kies upgrades, red elkaar en kom zo ver mogelijk. AI-maatjes doen mee als je met te weinig bent.',
  card: { art: ['🌴', '🐵', '🍌'], colors: ['#b9e8ff', '#8fd6a3'] }, // plaatje op het startscherm
  phases: { idle: 'Leeg', break: 'Pauze tussen golven', wave: 'Golf bezig', over: 'Einduitslag' }, // leesbare namen voor game.phase
  schema: RULES,
  presets: PRESETS,
  create: () => new Game(),

  // De admin-UI toont deze als knoppen en stuurt { t: 'admin', a: id }.
  actions: [
    { id: 'restart', label: '🔄 Nieuwe run' },
    { id: 'skip', label: '⏭️ Golf overslaan' },
    { id: 'heal', label: '💚 Iedereen genezen' },
  ],

  welcome() {
    return {
      world: { w: W, h: H, pr: PLAYER_R, dashTime: DASH_TIME, dashSpeed: DASH_SPEED, mud: MUD_SLOW },
      upgrades: UPGRADES,
      classes: publicClasses(),
      tiers: TIERS,
      mtypes: MONKEY_TYPES.map((m) => ({ emoji: m.emoji, r: m.r })),
      bosses: BOSSES.map((b) => ({ name: b.name, emoji: b.emoji, hat: b.hat, hue: b.hue, color: b.color })),
    };
  },

  intro(game, player) {
    player.dirty = false;
    return [game.mapMsg(), game.meInfo(player)];
  },

  message(room, ws, msg) {
    if (msg.t === 'pick') room.game.chooseUpgrade(ws.player, msg.id);
    else if (msg.t === 'cls') room.game.chooseClass(ws.player, msg.id);
  },

  // Upgrade-keuzes gaan alleen naar de speler zelf (bots hebben geen verbinding).
  afterSend(room) {
    for (const p of room.game.players.values()) {
      const ws = room.sockets.get(p.id);
      if (!p.dirty || !ws) continue;
      p.dirty = false;
      room.send(ws, room.game.meInfo(p));
    }
  },

  // Extra admin-acties voor deze game: AI-maatjes toevoegen of bijstellen en de run sturen.
  admin(room, ws, msg) {
    const game = room.game;
    switch (msg.a) {
      case 'addBot':
        game.addBot(skillArg(msg.skill));
        break;
      case 'botSkill':
        game.setBotSkill(Number(msg.id) | 0, skillArg(msg.skill));
        break;
      case 'restart':
      case 'skip':
      case 'heal':
        game.command(msg.a);
        break;
      default:
        return false;
    }
    room.syncRoster();
    return true;
  },
};
