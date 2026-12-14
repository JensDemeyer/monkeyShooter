'use strict';

/**
 * Klassen: de klassenboom die de server meestuurt, opzoekbaar op nummer en id (setupClasses), en de
 * veranderingen van een klas als labels (classChips, pctChange). nameOf (spelersnaam opzoeken) hoort
 * er niet echt bij, maar staat in het oude bestand midden in dit blok en blijft hier vanwege de volgorde.
 */

/* ---------- klassen ---------- */
const classByN = [null];
const classById = {};

// De server stuurt de hele klassenboom mee bij het welkom; hier maken we hem op nummer en id opzoekbaar.
function setupClasses() {
  classByN.length = 1;
  for (const k in classById) delete classById[k];
  for (const c of cfg.classes || []) {
    classByN[c.n] = c;
    classById[c.id] = c;
    c.root = c.parent ? classById[c.parent].root : c.id; // ouders staan altijd vóór hun kinderen
  }
}

const pctChange = (v) => `${v >= 1 ? '+' : '−'}${Math.round(Math.abs(v - 1) * 100)}%`;
const nameOf = (id) => (roster.get(id) || { name: '?' }).name;

// De veranderingen van een klas als korte labels (groen = voordeel, rood = nadeel).
function classChips(c) {
  const m = c.mods;
  const out = [];
  const add = (text, good) => out.push(`<i class="${good ? 'up' : 'down'}">${text}</i>`);
  if (m.dmg) add(`💥 Schade ${pctChange(m.dmg)}`, m.dmg > 1);
  if (m.rate) add(`⚡ Vuursnelheid ${pctChange(m.rate)}`, m.rate > 1);
  if (m.spd) add(`👟 Tempo ${pctChange(m.spd)}`, m.spd > 1);
  if (m.hp) add(`❤️ HP ${pctChange(m.hp)}`, m.hp > 1);
  if (m.armor) add(`🛡️ ${m.armor < 1 ? 'Minder' : 'Meer'} schade opnemen ${pctChange(m.armor)}`, m.armor < 1);
  const range = (m.life || 1) * (m.bspd || 1);
  if (Math.abs(range - 1) > 0.04) add(`🎯 Bereik ${pctChange(range)}`, range > 1);
  if (m.pierce) add(`🏹 Doorboort ${m.pierce > 0 ? '+' : ''}${m.pierce}`, m.pierce > 0);
  if (m.bullets) add(`🍌 ${m.bullets > 0 ? '+' : ''}${m.bullets} kogel${Math.abs(m.bullets) === 1 ? '' : 's'}`, m.bullets > 0);
  if (m.ring) add(`🌀 ${m.ring} richtingen`, true);
  if (m.splash) add(`💣 Ontploffing ${m.splash > 0 ? '+' : ''}${m.splash}`, m.splash > 0);
  if (m.crit) add(`✨ Crit +${Math.round(m.crit * 100)}%`, true);
  if (m.burn) add('🔥 Brand', true);
  if (m.frost) add('❄️ Ijs', true);
  if (m.vamp) add(`🍬 +${m.vamp} HP per kill`, true);
  if (m.regen) add(`💚 +${m.regen} HP/s`, true);
  if (m.thorns) add('🌵 Doornen', true);
  if (m.heal) add('💖 Helende kogels', true);
  if (m.revive) add(`💖 Redt ${pctChange(m.revive)} sneller`, true);
  if (m.dash) add(`💨 Rol ${pctChange(m.dash)} wachttijd`, m.dash < 1);
  const a = m.aura;
  if (a) {
    if (a.heal) add(`✨ Aura: +${a.heal} HP/s voor maatjes`, true);
    if (a.armor) add(`🧿 Aura: −${Math.round((1 - a.armor) * 100)}% schade`, true);
    if (a.buff) add(`🥁 Aura: +${Math.round(a.buff * 100)}% vuursnelheid`, true);
  }
  return out.slice(0, 7).join('');
}
