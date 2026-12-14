'use strict';

/**
 * Wat de admin kan instellen: bot-niveaus, wereldkeuze, het regelschema (RULES) en de vaste presets.
 * De UI én de validatie in lib/rules.js komen allebei uit dit schema. Een nieuwe regel toevoegen
 * betekent hier een regel erbij en hem daarna ergens in de game lezen via `this.rules.<key>`.
 */

const { MAX_PLAYERS, WEAPONS } = require('./config');

const BOT_SKILLS = [
  { name: 'makkelijk', err: 0.2, react: 0.55, dodge: 0, peel: 0.04, lead: 0.55, speed: 0.82 },
  { name: 'normaal', err: 0.09, react: 0.3, dodge: 0.05, peel: 0.1, lead: 0.95, speed: 0.93 },
  { name: 'pittig', err: 0.035, react: 0.12, dodge: 0.16, peel: 0.22, lead: 1, speed: 1 },
];

const BIOME_OPTIONS = [
  { v: -1, label: '🎲 Willekeurig' },
  { v: 0, label: '🌴 Jungle' },
  { v: 1, label: '🏖️ Strand' },
  { v: 2, label: '🍭 Snoepland' },
  { v: 3, label: '🌋 Vulkaan' },
  { v: 4, label: '❄️ IJswereld' },
  { v: 5, label: '🚀 Ruimte' },
];

// Wat de admin kan aanpassen (de UI en de validatie komen allebei uit dit schema).
const RULES = [
  { key: 'scoreLimit', group: 'Wedstrijd', label: 'Puntenlimiet', icon: '🏁', type: 'range', min: 5, max: 50, step: 5, default: 15, hint: 'Wie het eerst zoveel punten haalt wint' },
  { key: 'matchTime', group: 'Wedstrijd', label: 'Tijdslimiet', icon: '⏱️', type: 'range', min: 0, max: 600, step: 30, default: 240, unit: 's', zero: '∞', hint: 'Daarna wint wie voorstaat' },
  { key: 'respawn', group: 'Wedstrijd', label: 'Terugkomtijd', icon: '💤', type: 'range', min: 1, max: 10, step: 1, default: 3, unit: 's' },
  { key: 'biome', group: 'Wedstrijd', label: 'Wereld', icon: '🗺️', type: 'select', options: BIOME_OPTIONS, default: -1, hint: 'Geldt vanaf de volgende ronde' },
  { key: 'dmgMul', group: 'Gevecht', label: 'Schade', icon: '💥', type: 'select', options: [{ v: 0.5, label: '½×' }, { v: 1, label: '1×' }, { v: 1.5, label: '1,5×' }, { v: 2, label: '2×' }], default: 1 },
  { key: 'speedMul', group: 'Gevecht', label: 'Looptempo', icon: '👟', type: 'select', options: [{ v: 0.8, label: 'Rustig' }, { v: 1, label: 'Normaal' }, { v: 1.25, label: 'Snel' }, { v: 1.5, label: 'Razend' }], default: 1 },
  { key: 'weapons', group: 'Gevecht', label: 'Wapens op de grond', icon: '🔫', type: 'multi', options: WEAPONS.slice(1).map((w) => ({ v: w.id, label: w.name, icon: w.icon })), hint: 'De banaanblaster heb je altijd' },
  { key: 'pickups', group: 'Arena', label: 'Power-ups', icon: '🎁', type: 'select', options: [{ v: 0.5, label: 'Weinig' }, { v: 1, label: 'Normaal' }, { v: 2, label: 'Veel' }], default: 1 },
  { key: 'events', group: 'Arena', label: 'Natuurrampen', icon: '🌋', type: 'toggle', default: true, hint: 'Mijnen, meteoren, sneeuwstormen…' },
  { key: 'crown', group: 'Arena', label: 'Gouden Kroon', icon: '👑', type: 'toggle', default: true },
  { key: 'maxPlayers', group: 'Spelers & bots', label: 'Maximaal aantal spelers', icon: '👥', type: 'range', min: 2, max: MAX_PLAYERS, step: 1, default: MAX_PLAYERS },
  { key: 'fill', group: 'Spelers & bots', label: 'Deelnemers (bots vullen aan)', icon: '🤖', type: 'range', min: 1, max: MAX_PLAYERS, step: 1, default: 3 },
  { key: 'skill', group: 'Spelers & bots', label: 'Niveau van alle bots', icon: '🎯', type: 'select', options: BOT_SKILLS.map((s, i) => ({ v: i, label: ['😊 ', '😎 ', '🔥 '][i] + s.name })), default: 1 },
];

// Vaste instellingen om met één klik te kiezen (bots en aantal spelers blijven zoals ze zijn).
const BASE_PRESET = { scoreLimit: 15, matchTime: 240, respawn: 3, biome: -1, dmgMul: 1, speedMul: 1, pickups: 1, events: true, crown: true, weapons: WEAPONS.slice(1).map((w) => w.id) };
const PRESETS = [
  { id: 'standaard', name: 'Standaard', icon: '🍌', desc: 'Het gewone potje', rules: { ...BASE_PRESET } },
  { id: 'snel', name: 'Snel potje', icon: '⚡', desc: 'Tot 5 punten, meteen terug', rules: { ...BASE_PRESET, scoreLimit: 5, matchTime: 120, respawn: 1, speedMul: 1.25, pickups: 2 } },
  { id: 'chaos', name: 'Chaos', icon: '🌪️', desc: 'Harde klappen en veel wapens', rules: { ...BASE_PRESET, scoreLimit: 25, matchTime: 300, respawn: 2, dmgMul: 1.5, speedMul: 1.25, pickups: 2 } },
  { id: 'duel', name: 'Zuiver duel', icon: '🥊', desc: 'Alleen de blaster, geen rampen', rules: { ...BASE_PRESET, pickups: 0.5, events: false, crown: false, weapons: [] } },
];

module.exports = { BOT_SKILLS, BIOME_OPTIONS, RULES, BASE_PRESET, PRESETS };
