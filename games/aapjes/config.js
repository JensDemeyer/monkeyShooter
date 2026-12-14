'use strict';

/**
 * Vaste getallen en tabellen van Aapjes-aanval: limieten, kleuren, upgrades, soorten aapjes, cadeautjes en de
 * rastermaten. Wil je iets in het spel bijstellen (aantallen, HP, snelheid van een aap, upgrade-tekst)? Dan is dit de plek.
 * De regels die de admin kan aanpassen staan in rules.js, de klassen in classes.js.
 */

const { W, H } = require('./world');

const MAX_PLAYERS = 4;
const MAX_ALIVE = 140;
const DASH_TIME = 0.2;
const DASH_SPEED = 760;
const MUD_SLOW = 0.55;
const REVIVE_R = 70;
const HEAL_ZONE_HPS = 6;
const START_TIME = 5;
const OVER_TIME = 12;
const COLORS = ['#ff5a5a', '#4da6ff', '#5ee07f', '#ffd43b'];
const BOT_NAMES = ['Bobbie', 'Kiki', 'Mo', 'Zazu', 'Pip', 'Nala'];

const CELL = 64;
const OFF = 40;
const PUSH_MAX = 40; // grootste straal waarmee iets uit een obstakel wordt geduwd (aapjes tot ~39)
const NONE = [];
const COLS = Math.ceil((W + 2 * OFF) / CELL);
const ROWS = Math.ceil((H + 2 * OFF) / CELL);
const CELLS = COLS * ROWS;

const UPGRADES = [
  { id: 'damage', icon: '💥', name: 'Zware bananen', desc: '+20% schade', max: 15 },
  { id: 'firerate', icon: '⚡', name: 'Snelvuur', desc: '+15% vuursnelheid', max: 12 },
  { id: 'multishot', icon: '🍌', name: 'Bananenbos', desc: '+1 banaan per schot', max: 4 },
  { id: 'pierce', icon: '🏹', name: 'Doorboorder', desc: 'Banaan raakt +1 extra aapje', max: 5 },
  { id: 'splash', icon: '💣', name: 'Bananenbom', desc: 'Inslag ontploft, groter bereik per level', max: 5 },
  { id: 'crit', icon: '🎯', name: 'Scherpschutter', desc: '+8% kans op dubbele schade', max: 8 },
  { id: 'range', icon: '🚀', name: 'Turbo-banaan', desc: '+12% kogelsnelheid en bereik', max: 6 },
  { id: 'speed', icon: '👟', name: 'Sneakers', desc: '+8% looptempo', max: 8 },
  { id: 'hp', icon: '❤️', name: 'Taaie huid', desc: '+25 max HP en +25 genezing', max: 12 },
  { id: 'regen', icon: '💚', name: 'Regeneratie', desc: '+1 HP per seconde', max: 8 },
  { id: 'bounce', icon: '🏀', name: 'Stuiterbanaan', desc: 'Banaan stuitert +1 keer tegen rotsen en randen', max: 3 },
  { id: 'burn', icon: '🔥', name: 'Vuurbanaan', desc: 'Aapjes gaan branden (extra schade)', max: 5 },
  { id: 'frost', icon: '❄️', name: 'IJsbanaan', desc: 'Geraakte aapjes lopen trager', max: 4 },
  { id: 'vamp', icon: '🍬', name: 'Snoephapje', desc: '+2 HP per verslagen aapje', max: 5 },
  { id: 'dash', icon: '💨', name: 'Wervelrol', desc: 'Rol sneller opnieuw (−15% wachttijd)', max: 4 },
  { id: 'luck', icon: '🍀', name: 'Geluksklaver', desc: 'Meer kans op cadeautjes van aapjes', max: 5 },
];
const UPGRADE_IDS = new Set(UPGRADES.map((u) => u.id));

const T_BASIC = 0;
const T_RUNNER = 1;
const T_TANK = 2;
const T_THROWER = 3;
const T_BOSS = 4;
const T_SPLITTER = 5;
const T_MINI = 6;
const T_BOMBER = 7;
const T_GOLD = 8;

const P_HEART = 0;
const P_STAR = 1;
const P_BOMB = 2;
const P_FREEZE = 3;
const P_RAPID = 4;
const PICKUP_WEIGHTS = [45, 14, 14, 13, 14];
const MONKEY_TYPES = [
  { key: 'basic', emoji: '🐵', hp: 20, speed: 85, r: 16, dmg: 8, xp: 5 },
  { key: 'runner', emoji: '🐒', hp: 12, speed: 165, r: 12, dmg: 6, xp: 6 },
  { key: 'tank', emoji: '🦍', hp: 110, speed: 55, r: 27, dmg: 18, xp: 22 },
  { key: 'thrower', emoji: '🦧', hp: 28, speed: 75, r: 16, dmg: 5, xp: 10 },
  { key: 'boss', emoji: '🦍', hp: 900, speed: 65, r: 46, dmg: 26, xp: 150 },
  { key: 'splitter', emoji: '🙉', hp: 70, speed: 70, r: 22, dmg: 10, xp: 14 },
  { key: 'mini', emoji: '🐵', hp: 8, speed: 135, r: 10, dmg: 4, xp: 1 },
  { key: 'bomber', emoji: '🐵', hp: 26, speed: 125, r: 14, dmg: 14, xp: 9 },
  { key: 'gold', emoji: '🐵', hp: 55, speed: 190, r: 15, dmg: 0, xp: 70 },
];

module.exports = {
  MAX_PLAYERS, MAX_ALIVE, DASH_TIME, DASH_SPEED, MUD_SLOW, REVIVE_R, HEAL_ZONE_HPS, START_TIME, OVER_TIME, COLORS, BOT_NAMES,
  CELL, OFF, PUSH_MAX, NONE, COLS, ROWS, CELLS,
  UPGRADES, UPGRADE_IDS,
  T_BASIC, T_RUNNER, T_TANK, T_THROWER, T_BOSS, T_SPLITTER, T_MINI, T_BOMBER, T_GOLD,
  P_HEART, P_STAR, P_BOMB, P_FREEZE, P_RAPID, PICKUP_WEIGHTS, MONKEY_TYPES,
};
