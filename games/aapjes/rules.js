'use strict';

/**
 * Wat de admin kan aanpassen: het regelschema RULES (de admin-UI en de validatie komen allebei hieruit),
 * de presets, en de niveaus en voorkeuren van de AI-maatjes (BOT_SKILLS, BOT_LIKES).
 * Een nieuwe regel toevoegen? Zet hem in RULES (en in BASE_PRESET) en gebruik hem via game.rules.<sleutel>.
 */

const { MAX_PLAYERS } = require('./config');
const { TIERS } = require('./classes');

// err = richtfout (rad), react = reactietijd op een nieuw doelwit (s), lead = hoeveel de bot vooruit richt,
// dodge = hoe fel hij kogels en rode cirkels ontwijkt, dash = kans per seconde op een rol in nood,
// speed = looptempo, hurt = onder dit deel van zijn HP zoekt hij hartjes, brave = hoeveel aapjes rond een maatje hij durft te trotseren.
const BOT_SKILLS = [
  { name: 'makkelijk', err: 0.2, react: 0.55, lead: 0.5, dodge: 0.35, dash: 0, speed: 0.85, hurt: 0.35, brave: 2 },
  { name: 'normaal', err: 0.09, react: 0.3, lead: 0.9, dodge: 0.75, dash: 2, speed: 0.95, hurt: 0.45, brave: 4 },
  { name: 'pittig', err: 0.035, react: 0.12, lead: 1, dodge: 1, dash: 7, speed: 1, hurt: 0.55, brave: 7 },
];
// Welke upgrades een bot het liefst kiest.
const BOT_LIKES = {
  damage: 5, firerate: 5, hp: 4.5, multishot: 3.5, pierce: 2.5, regen: 2.5, crit: 2.2, speed: 2, dash: 2, splash: 2,
  range: 1.8, burn: 1.8, frost: 1.5, vamp: 1.5, bounce: 1, luck: 1,
};

const DIFFICULTY = [
  { v: 0.7, label: '😊 Makkelijk' },
  { v: 1, label: '😎 Normaal' },
  { v: 1.4, label: '🔥 Moeilijk' },
  { v: 2, label: '💀 Waanzinnig' },
];

// Wat de admin kan aanpassen (de UI en de validatie komen allebei uit dit schema).
const RULES = [
  { key: 'difficulty', group: 'Aapjes', label: 'Moeilijkheid', icon: '🔥', type: 'select', options: DIFFICULTY, default: 1, hint: 'Taaiere aapjes die harder slaan (nieuwe aapjes)' },
  { key: 'swarm', group: 'Aapjes', label: 'Aantal aapjes', icon: '🐒', type: 'range', min: 0.5, max: 2, step: 0.25, default: 1, unit: '×', hint: 'Per golf' },
  { key: 'drops', group: 'Aapjes', label: 'Cadeautjes van aapjes', icon: '🎁', type: 'select', options: [{ v: 0.5, label: 'Weinig' }, { v: 1, label: 'Normaal' }, { v: 2, label: 'Veel' }], default: 1 },
  { key: 'startWave', group: 'Run', label: 'Beginnen bij golf', icon: '🌊', type: 'range', min: 1, max: 20, step: 1, default: 1, hint: 'Geldt vanaf de volgende run' },
  { key: 'startLevel', group: 'Run', label: 'Begin-level', icon: '⭐', type: 'range', min: 1, max: 10, step: 1, default: 1, hint: 'Geldt vanaf de volgende run' },
  { key: 'xpMul', group: 'Run', label: 'Ervaring (XP)', icon: '📈', type: 'select', options: [{ v: 0.5, label: '½×' }, { v: 1, label: '1×' }, { v: 2, label: '2×' }, { v: 3, label: '3×' }], default: 1 },
  { key: 'classes', group: 'Run', label: 'Klassen', icon: '🎖️', type: 'toggle', default: true, hint: `Kies op level ${TIERS.join(', ')} een rol: sniper, healer, machinegeweer…` },
  { key: 'reviveTime', group: 'Run', label: 'Redden duurt', icon: '💖', type: 'range', min: 1, max: 6, step: 0.5, default: 2, unit: 's' },
  { key: 'breakTime', group: 'Run', label: 'Pauze tussen golven', icon: '⏳', type: 'range', min: 3, max: 20, step: 1, default: 7, unit: 's', hint: 'Geldt vanaf de volgende pauze' },
  { key: 'maxPlayers', group: 'Spelers & bots', label: 'Maximaal aantal spelers', icon: '👥', type: 'range', min: 1, max: MAX_PLAYERS, step: 1, default: MAX_PLAYERS },
  { key: 'bots', group: 'Spelers & bots', label: 'AI-maatjes', icon: '🤖', type: 'range', min: 0, max: MAX_PLAYERS - 1, step: 1, default: 0, hint: 'Mensen gaan voor: past er een mens niet meer bij, dan stapt een bot uit' },
  { key: 'botSkill', group: 'Spelers & bots', label: 'Niveau van alle bots', icon: '🎯', type: 'select', options: BOT_SKILLS.map((s, i) => ({ v: i, label: ['😊 ', '😎 ', '🔥 '][i] + s.name })), default: 1 },
];

// Vaste instellingen om met één klik te kiezen (aantal spelers en bots blijven zoals ze zijn).
const BASE_PRESET = { difficulty: 1, swarm: 1, drops: 1, startWave: 1, startLevel: 1, xpMul: 1, classes: true, reviveTime: 2, breakTime: 7 };
const PRESETS = [
  { id: 'relaxed', name: 'Relaxed', icon: '🌴', desc: 'Mildere aapjes, veel cadeautjes en lange pauzes', rules: { ...BASE_PRESET, difficulty: 0.7, swarm: 0.75, drops: 2, reviveTime: 1.5, breakTime: 12 } },
  { id: 'normaal', name: 'Normaal', icon: '🐵', desc: 'Het gewone spel', rules: { ...BASE_PRESET } },
  { id: 'hardcore', name: 'Hardcore', icon: '💀', desc: 'Veel taaie aapjes, weinig cadeautjes, lang redden', rules: { ...BASE_PRESET, difficulty: 1.4, swarm: 1.5, drops: 0.5, reviveTime: 3.5, breakTime: 5 } },
  { id: 'levelen', name: 'Snel levelen', icon: '🚀', desc: 'Drie keer zoveel XP en meteen level 3', rules: { ...BASE_PRESET, xpMul: 3, startLevel: 3, drops: 2, breakTime: 5 } },
];

const validSkill = (v) => Number.isInteger(v) && v >= 0 && v < BOT_SKILLS.length;

module.exports = { BOT_SKILLS, BOT_LIKES, DIFFICULTY, RULES, BASE_PRESET, PRESETS, validSkill };
