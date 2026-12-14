'use strict';

/**
 * Hoe sterk een speler is: computeStats rekent de gekozen upgrades en de klas om naar schade, vuursnelheid, HP enzovoort,
 * en xpNeed zegt hoeveel ervaring er nodig is voor het volgende level.
 */

const { NEUTRAL } = require('./classes');

function xpNeed(level) {
  const n = level - 1;
  return Math.round(12 + 10 * n + 1.6 * n * n);
}

// De klas (cm) komt bovenop de gekozen upgrades; zonder klas (NEUTRAL) verandert er niets.
function computeStats(ups, cm = NEUTRAL) {
  const g = (k) => ups[k] || 0;
  const bulletSpeed = 650 * (1 + 0.12 * g('range')) * cm.bspd;
  const life = 0.9 * cm.life;
  return {
    damage: 10 * (1 + 0.2 * g('damage')) * cm.dmg,
    fireRate: 3 * (1 + 0.15 * g('firerate')) * cm.rate,
    bullets: Math.max(1, 1 + g('multishot') + cm.bullets),
    ring: cm.ring,
    fan: cm.fan,
    spread: cm.spread,
    pierce: g('pierce') + cm.pierce,
    splash: Math.max(0, 45 * g('splash') + cm.splash),
    crit: Math.min(0.9, 0.08 * g('crit') + cm.crit),
    bulletSpeed,
    life,
    range: bulletSpeed * life,
    bullet: cm.bullet,
    speed: 220 * (1 + 0.08 * g('speed')) * cm.spd,
    maxHp: Math.round((100 + 25 * g('hp')) * cm.hp),
    regen: g('regen') + cm.regen,
    bounce: g('bounce') + cm.bounce,
    burn: 5 * g('burn') + cm.burn,
    frost: g('frost') + cm.frost,
    vamp: 2 * g('vamp') + cm.vamp,
    dashCd: 2.6 * Math.pow(0.85, g('dash')) * cm.dash,
    luck: 0.02 * g('luck'),
    armor: cm.armor,
    thorns: cm.thorns,
    heal: cm.heal,
    aura: cm.aura,
    revive: cm.revive,
  };
}

module.exports = { computeStats, xpNeed };
