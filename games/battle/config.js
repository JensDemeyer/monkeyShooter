'use strict';

/**
 * Vaste getallen en tabellen van Bananen-battle: snelheden, tijden, kleuren, namen, wapens en power-ups.
 * Wil je iets balanceren (tempo, schade, afkoeltijd, wapenwaarden)? Dan is dit de plek.
 * De regels die de admin kan aanpassen staan in rules.js.
 */

const MAX_PLAYERS = 4;
const COUNTDOWN = 4;
const OVER_TIME = 14;
const SPAWN_PROTECTION = 2;
const MAX_HP = 100;
const BASE_SPEED = 235;
const DASH_TIME = 0.2;
const DASH_SPEED = 760;
const DASH_CD = 2.2;
const PEEL_CD = 5;
const MAX_PEELS = 3;
const MUD_SLOW = 0.55;
const BOOST_MUL = 1.6;
const CROWN_TICK = 4;
const COLORS = ['#ff5a5a', '#4da6ff', '#5ee07f', '#ffd43b'];
const AVATARS = ['🐵', '🦊', '🐼', '🐸'];
const BOT_NAMES = ['Bobbie', 'Kiki', 'Mo', 'Zazu', 'Pip', 'Nala'];

// ammo 0 = onbeperkt. kb = terugslag (duw) bij een treffer.
const WEAPONS = [
  { id: 'banana', name: 'Banaanblaster', icon: '🍌', dmg: 12, rate: 4.2, speed: 780, life: 0.8, count: 1, spread: 0.02, r: 6, ammo: 0, kb: 60 },
  { id: 'coco', name: 'Kokosnoot-hagel', icon: '🥥', dmg: 8, rate: 1.4, speed: 720, life: 0.5, count: 7, spread: 0.55, r: 5, ammo: 16, kb: 70 },
  { id: 'rocket', name: 'Bananenraket', icon: '🚀', dmg: 34, rate: 0.95, speed: 520, life: 1.5, count: 1, spread: 0, r: 9, splash: 115, ammo: 8, kb: 460 },
  { id: 'rail', name: 'Bliksemstraal', icon: '⚡', dmg: 46, rate: 0.75, speed: 1900, life: 0.55, count: 1, spread: 0, r: 5, pierce: 9, ammo: 7, kb: 120 },
  { id: 'bounce', name: 'Stuiterbal', icon: '🏀', dmg: 17, rate: 2.5, speed: 640, life: 2.4, count: 1, spread: 0.04, r: 8, bounce: 4, ammo: 20, kb: 80 },
  { id: 'slime', name: 'Slijmkanon', icon: '🟢', dmg: 9, rate: 3.2, speed: 560, life: 0.9, count: 1, spread: 0.07, r: 9, slow: 1.8, ammo: 22, kb: 40 },
];

const P_HEART = 0;
const P_STAR = 1;
const P_RAPID = 2;
const P_SHIELD = 3;
const P_SPEED = 4;
const P_WEAPON = 5;
const PICKUP_WEIGHTS = [22, 6, 10, 12, 10, 40];

module.exports = {
  MAX_PLAYERS, COUNTDOWN, OVER_TIME, SPAWN_PROTECTION, MAX_HP, BASE_SPEED, DASH_TIME, DASH_SPEED, DASH_CD,
  PEEL_CD, MAX_PEELS, MUD_SLOW, BOOST_MUL, CROWN_TICK, COLORS, AVATARS, BOT_NAMES, WEAPONS,
  P_HEART, P_STAR, P_RAPID, P_SHIELD, P_SPEED, P_WEAPON, PICKUP_WEIGHTS,
};
