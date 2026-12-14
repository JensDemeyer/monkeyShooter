'use strict';

/**
 * Cadeautjes op de grond: waar ze verschijnen, welke soort (hartje, ster, turbo, schild, snelheid
 * of een wapen; kansen in config.js) en wat er gebeurt als een speler ze oppakt.
 * Welke wapens mogen liggen bepaalt de admin (regel `weapons`).
 * Deze methodes worden in game.js aan `Game` gehangen.
 */

const { W, H, PLAYER_R } = require('./maps');
const {
  MAX_HP, WEAPONS, P_HEART, P_STAR, P_RAPID, P_SHIELD, P_SPEED, P_WEAPON, PICKUP_WEIGHTS,
} = require('./config');
const { clamp, rand, int, round } = require('./util');

module.exports = {
  freeSpot() {
    const free = this.spots.filter((s) => !this.pickups.some((k) => (k.x - s.x) ** 2 + (k.y - s.y) ** 2 < 2500));
    return free.length ? free[int(free.length)] : null;
  },

  // Welke wapens de admin op de grond toestaat (index in WEAPONS).
  weaponChoices() {
    const out = [];
    for (let i = 1; i < WEAPONS.length; i++) if (this.rules.weapons.includes(WEAPONS[i].id)) out.push(i);
    return out;
  },

  spawnPickup(kind, w, x, y, life = 45) {
    if (x === undefined) {
      const spot = this.freeSpot();
      if (!spot) return null;
      x = spot.x;
      y = spot.y;
    }
    const choices = this.weaponChoices();
    if (kind === undefined) {
      let total = 0;
      for (let i = 0; i < PICKUP_WEIGHTS.length; i++) total += i === P_WEAPON && !choices.length ? 0 : PICKUP_WEIGHTS[i];
      let r = Math.random() * total;
      kind = P_HEART;
      for (let i = 0; i < PICKUP_WEIGHTS.length; i++) {
        r -= i === P_WEAPON && !choices.length ? 0 : PICKUP_WEIGHTS[i];
        if (r <= 0) {
          kind = i;
          break;
        }
      }
    }
    if (kind === P_WEAPON && w === undefined) {
      if (!choices.length) return null;
      w = choices[int(choices.length)];
    }
    const k = { id: this.nextId++, x: clamp(x, 30, W - 30), y: clamp(y, 30, H - 30), kind, w: kind === P_WEAPON ? w : 0, life };
    this.pushOut(k, 14);
    this.pickups.push(k);
    this.events.push(['ps', round(k.x), round(k.y)]);
    return k;
  },

  updateSpawner(dt) {
    this.pickT -= dt;
    if (this.pickT > 0) return;
    this.pickT = (4 + rand(0, 3)) / this.rules.pickups;
    if (this.pickups.length < round(8 * this.rules.pickups)) this.spawnPickup();
  },

  applyPickup(k, p) {
    if (k.kind === P_HEART) p.hp = Math.min(MAX_HP, p.hp + 40);
    else if (k.kind === P_STAR) p.star = 5;
    else if (k.kind === P_RAPID) p.rapid = 8;
    else if (k.kind === P_SHIELD) p.shield = 50;
    else if (k.kind === P_SPEED) p.speedT = 7;
    else {
      p.weapon = k.w;
      p.ammo = WEAPONS[k.w].ammo;
    }
    this.events.push(['u', round(k.x), round(k.y), k.kind, k.w, p.id]);
  },

  updatePickups(dt) {
    for (const k of this.pickups) {
      k.life -= dt;
      for (const p of this.players.values()) {
        if (!p.alive || (k.kind === P_HEART && p.hp >= MAX_HP)) continue;
        if (k.kind === P_WEAPON && p.weapon === k.w && p.ammo >= WEAPONS[k.w].ammo) continue;
        if ((p.x - k.x) ** 2 + (p.y - k.y) ** 2 < (PLAYER_R + 14) ** 2) {
          k.life = 0;
          this.applyPickup(k, p);
          break;
        }
      }
    }
    this.pickups = this.pickups.filter((k) => k.life > 0);
  },
};
