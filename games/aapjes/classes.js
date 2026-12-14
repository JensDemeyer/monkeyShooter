'use strict';

/**
 * Klassenboom (zoals in diep.io): op vaste levels kies je een rol. Elke klas bouwt voort op zijn voorganger,
 * dus de effecten van de hele lijn worden op elkaar gestapeld (een Doodsoog is ook nog steeds een Scherpschutter).
 *
 *   level 5  -> basisklas        (5 keuzes)
 *   level 12 -> gespecialiseerd  (2 keuzes uit jouw tak)
 *   level 20 -> eindklas         (2 keuzes uit jouw tak)
 *
 * 'mods' zijn alleen de veranderingen ten opzichte van de vorige klas:
 *   vermenigvuldigen: dmg (schade), rate (vuursnelheid), spd (looptempo), hp, bspd (kogelsnelheid), life (bereik),
 *                     armor (schade die je opneemt), dash (wachttijd van de rol), revive (redsnelheid)
 *   optellen:         pierce, bullets, splash, crit, burn, frost, vamp (HP per verslagen aapje), regen (HP/s),
 *                     bounce, spread (richtfout), thorns (doornen), heal (HP die een kogel een maatje geeft)
 *   overschrijven:    ring (aantal schietrichtingen), fan (waaierhoek), bullet (uiterlijk van de kogel)
 *   aura:             { r, heal (HP/s voor maatjes), armor (schade-opname voor maatjes), buff (+ vuursnelheid) }
 */

const TIERS = [5, 12, 20];

// Uiterlijk van de kogel (de client tekent per soort iets anders).
const BULLET = { BANANA: 0, HEAL: 1, SNIPER: 2, BOMB: 3, BULLET: 4, FLAME: 5 };

const MUL_KEYS = ['dmg', 'rate', 'spd', 'hp', 'bspd', 'life', 'armor', 'dash', 'revive'];
const ADD_KEYS = ['pierce', 'bullets', 'splash', 'crit', 'burn', 'frost', 'vamp', 'regen', 'bounce', 'spread', 'thorns', 'heal'];

const C = (id, tier, parent, icon, name, color, desc, mods) => ({ id, tier, parent, icon, name, color, desc, mods });

const CLASSES = [
  /* ---------- niveau 1: basisklassen (level 5) ---------- */
  C('sniper', 1, null, '🎯', 'Scherpschutter', '89,180,255', 'Trage, harde schoten die ver vliegen en dwars door aapjes gaan.',
    { dmg: 1.7, rate: 0.55, bspd: 1.35, life: 1.3, pierce: 1, spd: 0.95, bullet: BULLET.SNIPER }),
  C('machine', 1, null, '🔫', 'Machinegeweer', '255,196,60', 'Spuit kogels als een gek, maar je loopt wel trager.',
    { dmg: 0.5, rate: 2.2, spd: 0.82, spread: 0.1, bspd: 1.05, bullet: BULLET.BULLET }),
  C('healer', 1, null, '💚', 'Verzorger', '110,230,150', 'Maatjes in de buurt worden genezen en jouw bananen helen vrienden.',
    { dmg: 0.7, rate: 0.9, heal: 10, regen: 1, revive: 1.5, aura: { r: 150, heal: 4 }, bullet: BULLET.HEAL }),
  C('tank', 1, null, '🛡️', 'Bewaker', '170,170,190', 'Veel HP en doornen voor aapjes die je aanraken. Schiet wel zwakker.',
    { hp: 1.7, armor: 0.75, spd: 0.88, dmg: 0.85, thorns: 1.2 }),
  C('bomber', 1, null, '💣', 'Bommenwerper', '255,140,60', 'Bananen ontploffen bij inslag en raken hele groepjes.',
    { dmg: 0.9, rate: 0.65, splash: 70, bspd: 0.85, life: 1.1, bullet: BULLET.BOMB }),

  /* ---------- niveau 2: gespecialiseerd (level 12) ---------- */
  C('assassin', 2, 'sniper', '🔭', 'Sluipschutter', '89,180,255', 'Nog harder, meer kritieke treffers en meer bereik.',
    { dmg: 1.5, rate: 0.75, crit: 0.2, pierce: 1, life: 1.15, spd: 0.97 }),
  C('hunter', 2, 'sniper', '🏹', 'Jager', '89,180,255', 'Twee pijlen tegelijk, sneller herladen en wendbaarder.',
    { bullets: 1, fan: 0.09, rate: 1.0, dmg: 0.75, spd: 1.05, bspd: 1.05 }),
  C('storm', 2, 'machine', '🌪️', 'Stormvuur', '255,196,60', 'Nog sneller schieten, iets minder precies.',
    { rate: 1.5, dmg: 0.85, spread: 0.06, spd: 0.92 }),
  C('wheel', 2, 'machine', '🌀', 'Rondschieter', '255,196,60', 'Schiet in drie richtingen tegelijk: niemand komt ongemerkt dichtbij.',
    { ring: 3, rate: 0.9, dmg: 0.85, spd: 0.95 }),
  C('medic', 2, 'healer', '🩺', 'Wonderdokter', '110,230,150', 'Grotere genees-aura, sterkere helende kogels en je redt veel sneller.',
    { aura: { r: 210, heal: 9 }, heal: 12, revive: 1.7, dmg: 0.9, regen: 1, hp: 1.1 }),
  C('guardian', 2, 'healer', '🧿', 'Beschermer', '120,190,255', 'Maatjes in je aura krijgen minder schade.',
    { aura: { r: 200, heal: 3, armor: 0.82 }, hp: 1.25, armor: 0.9, dmg: 1.1 }),
  C('fortress', 2, 'tank', '🏰', 'Vesting', '170,170,190', 'Taaier en trager; maatjes bij je in de buurt krijgen minder schade.',
    { hp: 1.4, armor: 0.8, spd: 0.9, thorns: 0.8, aura: { r: 170, armor: 0.88 } }),
  C('thorn', 2, 'tank', '🌵', 'Doornenaap', '120,200,90', 'Wendbaar, met scherpe doornen en HP terug per verslagen aapje.',
    { thorns: 2, spd: 1.12, dmg: 1.25, vamp: 3 }),
  C('mortar', 2, 'bomber', '☄️', 'Mortier', '255,140,60', 'Zware granaten met veel bereik en een grotere ontploffing.',
    { splash: 50, dmg: 1.6, rate: 0.75, life: 1.2, bspd: 1.1 }),
  C('cluster', 2, 'bomber', '🧨', 'Clusterbom', '255,140,60', 'Drie bommetjes tegelijk in een waaier.',
    { bullets: 2, fan: 0.22, dmg: 0.75, rate: 1.1, splash: -20 }),

  /* ---------- niveau 3: eindklassen (level 20) ---------- */
  C('deadeye', 3, 'assassin', '💀', 'Doodsoog', '89,180,255', 'Dodelijk precies: veel crit en schoten dwars door een hele rij aapjes.',
    { dmg: 1.45, rate: 0.85, crit: 0.3, pierce: 3, life: 1.2, spd: 0.95 }),
  C('ghost', 3, 'assassin', '👻', 'Schim', '180,160,255', 'Rolt bijna non-stop, loopt sneller en schiet hard.',
    { dmg: 1.3, crit: 0.1, dash: 0.35, spd: 1.25 }),
  C('hawk', 3, 'hunter', '🦅', 'Havik', '89,180,255', 'Drie razendsnelle pijlen tegelijk.',
    { bullets: 1, fan: 0.07, bspd: 1.25, rate: 0.95, dmg: 0.9, pierce: 1 }),
  C('crossbow', 3, 'hunter', '🗡️', 'Kruisboog', '89,180,255', 'Eén enorme bout die dwars door alles heen gaat.',
    { bullets: -1, dmg: 2.2, rate: 0.7, pierce: 5, life: 1.2 }),
  C('rain', 3, 'storm', '🌧️', 'Kogelregen', '255,196,60', 'Onophoudelijk vuur, maar je beweegt als een tor.',
    { rate: 1.35, dmg: 0.9, spread: 0.08, spd: 0.85 }),
  C('flame', 3, 'storm', '🔥', 'Vuurspuwer', '255,120,40', 'Korte, brandende vlammen die door hele groepen heen gaan.',
    { life: 0.4, bspd: 0.8, rate: 1.3, dmg: 0.9, pierce: 3, burn: 8, spread: 0.12, bullet: BULLET.FLAME }),
  C('sun', 3, 'wheel', '☀️', 'Zonnewiel', '255,196,60', 'Schiet in zes richtingen tegelijk.',
    { ring: 6, rate: 1.3, dmg: 0.9, spd: 0.95 }),
  C('trio', 3, 'wheel', '🔱', 'Drieling', '255,196,60', 'Drie richtingen, elk met twee kogels.',
    { bullets: 1, fan: 0.12, rate: 1.1, pierce: 1 }),
  C('angel', 3, 'medic', '😇', 'Engel', '255,240,150', 'Enorme genees-aura, redt razendsnel en heelt met elke kogel.',
    { aura: { r: 290, heal: 15 }, heal: 18, revive: 1.6, dmg: 0.8, rate: 0.9, regen: 2, spd: 1.05 }),
  C('alchemist', 3, 'medic', '⚗️', 'Alchemist', '170,230,110', 'Heelt én vergiftigt: brand en ijs op de aapjes.',
    { aura: { r: 230, heal: 9 }, heal: 8, burn: 9, frost: 2, dmg: 1.3 }),
  C('shield', 3, 'guardian', '🔰', 'Schildwacht', '120,190,255', 'Grote aura waarin maatjes veel minder schade krijgen.',
    { aura: { r: 260, heal: 4, armor: 0.68 }, armor: 0.85, hp: 1.2 }),
  C('drummer', 3, 'guardian', '🥁', 'Trommelaar', '255,150,200', 'Maatjes in de buurt schieten veel sneller en krijgen minder schade.',
    { aura: { r: 240, heal: 3, armor: 0.85, buff: 0.3 } }),
  C('bastion', 3, 'fortress', '🗿', 'Bastion', '170,170,190', 'Bijna niet kapot te krijgen, maar traag.',
    { hp: 1.6, armor: 0.75, spd: 0.82, thorns: 1.2, aura: { r: 210, armor: 0.8 } }),
  C('tower', 3, 'fortress', '🗼', 'Wachttoren', '170,170,190', 'Taaie schutter met veel bereik en harde kogels.',
    { dmg: 1.7, rate: 0.9, bspd: 1.2, life: 1.3, armor: 0.9, spd: 1.05, bullet: BULLET.SNIPER }),
  C('hedgehog', 3, 'thorn', '🦔', 'Egel', '120,200,90', 'Aapjes die je aanraken krijgen enorme doornen te verduren.',
    { thorns: 3.5, armor: 0.8, spd: 1.05, hp: 1.2 }),
  C('berserker', 3, 'thorn', '😡', 'Berserker', '255,90,90', 'Snel en woest: harde klappen en HP terug per kill, maar kwetsbaar.',
    { dmg: 1.4, rate: 1.15, vamp: 6, armor: 1.15, spd: 1.15, thorns: 1 }),
  C('artillery', 3, 'mortar', '🚀', 'Artillerie', '255,140,60', 'Gigantische explosies van ver weg.',
    { splash: 60, dmg: 1.6, rate: 0.75, life: 1.3, bspd: 1.1 }),
  C('napalm', 3, 'mortar', '🛢️', 'Napalm', '255,120,40', 'Explosies die aapjes laten branden.',
    { burn: 12, splash: 30, dmg: 1.1 }),
  C('fireworks', 3, 'cluster', '🎆', 'Vuurwerk', '255,120,200', 'Vijf ontploffende bommetjes tegelijk.',
    { bullets: 2, fan: 0.3, dmg: 0.8, splash: 10 }),
  C('nova', 3, 'cluster', '💥', 'Supernova', '255,200,80', 'Eén bom met een gigantisch bereik.',
    { bullets: -2, splash: 110, dmg: 1.5, rate: 0.7, life: 1.1 }),
];

const BY_ID = new Map();
CLASSES.forEach((c, i) => {
  c.n = i + 1; // 0 = geen klas (zo gaat de klas door het netwerk)
  BY_ID.set(c.id, c);
});
const BY_N = [null, ...CLASSES];
const CHILDREN = new Map();
for (const c of CLASSES) {
  if (!CHILDREN.has(c.parent)) CHILDREN.set(c.parent, []);
  CHILDREN.get(c.parent).push(c.id);
}

// Alle klassen van de basisklas tot en met deze (in volgorde).
function lineage(id) {
  const out = [];
  for (let c = BY_ID.get(id); c; c = c.parent ? BY_ID.get(c.parent) : null) out.unshift(c);
  return out;
}

function neutral() {
  const m = { ring: 1, fan: 0.16, bullet: BULLET.BANANA, aura: null };
  for (const k of MUL_KEYS) m[k] = 1;
  for (const k of ADD_KEYS) m[k] = 0;
  return m;
}

const NEUTRAL = Object.freeze(neutral());
const cache = new Map();

// De gestapelde effecten van een klas (en al zijn voorgangers). Geen klas = neutraal.
function classMods(id) {
  if (!id) return NEUTRAL;
  let m = cache.get(id);
  if (m) return m;
  m = neutral();
  for (const c of lineage(id)) {
    const d = c.mods;
    for (const k of MUL_KEYS) if (d[k] !== undefined) m[k] *= d[k];
    for (const k of ADD_KEYS) if (d[k] !== undefined) m[k] += d[k];
    if (d.ring !== undefined) m.ring = d.ring;
    if (d.fan !== undefined) m.fan = d.fan;
    if (d.bullet !== undefined) m.bullet = d.bullet;
    if (d.aura) m.aura = { ...(m.aura || {}), ...d.aura };
  }
  cache.set(id, m);
  return m;
}

// Wat een speler op dit moment mag kiezen: basisklassen, of de volgende stap in zijn eigen tak. Leeg = niets te kiezen.
function optionsFor(cls, tier, level) {
  if (tier >= TIERS.length || level < TIERS[tier]) return [];
  return tier === 0 ? (CHILDREN.get(null) || []).slice() : (CHILDREN.get(cls) || []).slice();
}

// Wat de client nodig heeft om de kaarten, de naam bij de speler en de aura's te tekenen.
function publicClasses() {
  return CLASSES.map((c) => {
    const m = classMods(c.id);
    return { id: c.id, n: c.n, tier: c.tier, parent: c.parent, icon: c.icon, name: c.name, color: c.color, desc: c.desc, mods: c.mods, aura: m.aura, thorns: m.thorns, bullet: m.bullet };
  });
}

module.exports = { TIERS, BULLET, CLASSES, BY_ID, BY_N, CHILDREN, lineage, classMods, optionsFor, publicClasses, NEUTRAL, MUL_KEYS, ADD_KEYS };
