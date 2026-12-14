'use strict';

/**
 * De Gouden Kroon: verschijnt na een paar seconden in het midden, wie hem vasthoudt krijgt
 * om de zoveel seconden een punt (CROWN_TICK in config.js) en laat hem vallen bij sneuvelen.
 * Admin kan hem uitzetten (regel `crown`).
 * Deze methodes worden in game.js aan `Game` gehangen.
 */

const { W, H, PLAYER_R } = require('./maps');
const { CROWN_TICK } = require('./config');
const { round } = require('./util');

module.exports = {
  dropCrown(x, y) {
    if (!this.crown) return;
    this.crown.holder = 0;
    this.crown.x = x;
    this.crown.y = y;
    this.crown.lock = 0.5;
    this.pushOut(this.crown, 16);
    this.events.push(['cd', round(this.crown.x), round(this.crown.y)]);
  },

  updateCrown(dt) {
    if (!this.rules.crown) {
      this.crown = null;
      return;
    }
    if (!this.crown) {
      this.crownT -= dt;
      if (this.crownT <= 0) {
        this.crown = { x: W / 2, y: H / 2, holder: 0, lock: 0 };
        this.events.push(['cs', W / 2, H / 2]);
      }
      return;
    }
    const c = this.crown;
    if (c.lock > 0) c.lock -= dt;
    if (c.holder) {
      const h = this.players.get(c.holder);
      if (!h || !h.alive) {
        this.dropCrown(c.x, c.y);
        return;
      }
      c.x = h.x;
      c.y = h.y;
      h.crownAcc += dt;
      h.crownTime += dt;
      if (h.crownAcc >= CROWN_TICK) {
        h.crownAcc -= CROWN_TICK;
        h.score++;
        this.events.push(['cp', h.id, round(h.x), round(h.y)]);
      }
      return;
    }
    if (c.lock > 0) return;
    for (const p of this.players.values()) {
      if (p.alive && (p.x - c.x) ** 2 + (p.y - c.y) ** 2 < (PLAYER_R + 22) ** 2) {
        c.holder = p.id;
        p.crownAcc = 0;
        this.events.push(['cg', p.id]);
        break;
      }
    }
  },
};
