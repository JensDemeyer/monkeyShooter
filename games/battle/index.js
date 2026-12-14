'use strict';

const {
  Game, W, H, PLAYER_R, WEAPONS, AVATARS, BOT_SKILLS, RULES, PRESETS, BASE_SPEED,
  DASH_TIME, DASH_SPEED, DASH_CD, PEEL_CD, MUD_SLOW, BOOST_MUL,
} = require('./game');

const skillArg = (v) => (Number.isInteger(v) && v >= 0 && v < BOT_SKILLS.length ? v : undefined);

module.exports = {
  id: 'battle',
  name: 'Bananen-battle',
  icon: '🍌',
  kind: 'Tegen elkaar',
  blurb: 'Eén tegen één tegen één! Schiet je tegenstanders, pak de Gouden Kroon en word de baas van de arena. Bots vullen aan.',
  schema: RULES,
  presets: PRESETS,
  actions: [
    { id: 'restart', label: '🔄 Ronde herstarten' },
    { id: 'finish', label: '🏁 Ronde afsluiten' },
  ],
  create: () => new Game(),

  welcome() {
    return {
      world: {
        w: W, h: H, pr: PLAYER_R, speed: BASE_SPEED, dashTime: DASH_TIME, dashSpeed: DASH_SPEED, dashCd: DASH_CD, peelCd: PEEL_CD,
        mud: MUD_SLOW, boost: BOOST_MUL,
      },
      weapons: WEAPONS.map((w) => ({ id: w.id, name: w.name, icon: w.icon, ammo: w.ammo, speed: w.speed })),
      avatars: AVATARS,
      skills: BOT_SKILLS.map((s) => s.name),
    };
  },

  intro: (game) => [game.mapMsg()],

  // Extra admin-acties voor deze game: bots toevoegen of bijstellen en de ronde sturen.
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
      case 'finish':
        game.command(msg.a);
        break;
      default:
        return false;
    }
    room.syncRoster();
    return true;
  },
};
