'use strict';

/**
 * Cadeautjes: laten vallen (dropPickup), oppakken en het effect ervan (applyPickup: hartje, superster, turbo,
 * ijsvlaag, bananenbom) en hun levensduur (updatePickups). De soorten en kansen staan in config.js.
 * Mixin: wordt in game.js op Game.prototype gezet, dus `this` is de Game.
 */

const { W, H, PLAYER_R } = require('./world');
const { P_HEART, P_STAR, P_BOMB, P_FREEZE, P_RAPID, PICKUP_WEIGHTS, T_BOSS } = require('./config');
const { clamp } = require('./util');

module.exports = {
  dropPickup(x, y, kind) {
    if (this.pickups.length >= 10) return;
    if (kind === undefined) {
      let r = Math.random() * PICKUP_WEIGHTS.reduce((a, b) => a + b, 0);
      kind = P_HEART;
      for (let i = 0; i < PICKUP_WEIGHTS.length; i++) {
        r -= PICKUP_WEIGHTS[i];
        if (r <= 0) {
          kind = i;
          break;
        }
      }
    }
    const k = { id: this.nextId++, x: clamp(x, 30, W - 30), y: clamp(y, 30, H - 30), kind, life: 18 };
    this.pushOut(k, 14);
    this.pickups.push(k);
  },

  applyPickup(k, p) {
    const x = Math.round(k.x);
    const y = Math.round(k.y);
    if (k.kind === P_HEART) {
      p.hp = Math.min(p.st.maxHp, p.hp + p.st.maxHp * 0.2);
    } else if (k.kind === P_STAR) {
      p.star = 6;
    } else if (k.kind === P_RAPID) {
      p.rapid = 8;
    } else if (k.kind === P_FREEZE) {
      this.freeze = 4;
    } else if (k.kind === P_BOMB) {
      for (const m of this.monkeys) {
        if (!m.dead) this.damageMonkey(m, m.type === T_BOSS ? m.maxHp * 0.06 : Math.max(60, m.maxHp * 0.7), false, p, true);
      }
      this.events.push(['bo', x, y]);
    }
    this.events.push(['u', x, y, k.kind]);
  },

  updatePickups(dt) {
    const ks = this.pickups;
    for (const k of ks) {
      k.life -= dt;
      for (const p of this.list) {
        if (!p.alive || (k.kind === P_HEART && p.hp >= p.st.maxHp)) continue;
        const rr = PLAYER_R + 14;
        if ((p.x - k.x) ** 2 + (p.y - k.y) ** 2 < rr * rr) {
          k.life = 0;
          this.applyPickup(k, p);
          break;
        }
      }
    }
    let j = 0;
    for (let i = 0; i < ks.length; i++) if (ks[i].life > 0) ks[j++] = ks[i];
    ks.length = j;
  },
};
