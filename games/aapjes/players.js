'use strict';

/**
 * Wat de spelers elke tik doen: bewegen, rollen, schieten, regenereren, de auras van healers en tanks,
 * en gevallen spelers weer optillen. (Het binnenkomen, weggaan en kiezen van upgrades staat in game.js.)
 * Mixin: wordt in game.js op Game.prototype gezet, dus `this` is de Game.
 */

const { W, H, PLAYER_R } = require('./world');
const { DASH_TIME, DASH_SPEED, HEAL_ZONE_HPS, REVIVE_R } = require('./config');
const { clamp } = require('./util');

module.exports = {
  updatePlayers(dt) {
    this.updateAuras(dt);
    for (const p of this.list) {
      if (p.bot) this.botThink(p, dt);
      if (p.inv > 0) p.inv -= dt;
      if (p.star > 0) p.star -= dt;
      if (p.rapid > 0) p.rapid -= dt;
      if (p.slow > 0) p.slow -= dt;
      if (p.dashCd > 0) p.dashCd -= dt;
      if (!p.alive) {
        p.input.dash = false;
        this.updateGhost(p, dt);
        continue;
      }
      const st = p.st;
      let { dx, dy } = p.input;
      const len = Math.sqrt(dx * dx + dy * dy);
      if (len > 1) {
        dx /= len;
        dy /= len;
      }

      if (p.input.dash) {
        p.input.dash = false;
        if (p.dashCd <= 0 && p.dashT <= 0) {
          const l = Math.sqrt(dx * dx + dy * dy);
          p.ddx = l > 0.1 ? dx / l : Math.cos(p.input.ang);
          p.ddy = l > 0.1 ? dy / l : Math.sin(p.input.ang);
          p.dashT = DASH_TIME;
          p.dashCd = st.dashCd;
          p.inv = Math.max(p.inv, DASH_TIME + 0.12);
          this.events.push(['ds', p.id, Math.round(p.x), Math.round(p.y)]);
        }
      }

      let mx;
      let my;
      if (p.dashT > 0) {
        p.dashT -= dt;
        mx = p.ddx * DASH_SPEED;
        my = p.ddy * DASH_SPEED;
      } else {
        const sp = st.speed * this.slowAt(p.x, p.y) * (p.slow > 0 ? 0.6 : 1);
        mx = dx * sp;
        my = dy * sp;
      }
      p.x = clamp(p.x + mx * dt, PLAYER_R, W - PLAYER_R);
      p.y = clamp(p.y + my * dt, PLAYER_R, H - PLAYER_R);
      if (this.pushOut(p, PLAYER_R)) {
        p.x = clamp(p.x, PLAYER_R, W - PLAYER_R);
        p.y = clamp(p.y, PLAYER_R, H - PLAYER_R);
      }
      p.ang = p.input.ang;
      if (st.regen > 0 && p.hp < st.maxHp) p.hp = Math.min(st.maxHp, p.hp + st.regen * dt);
      if (p.hp < st.maxHp && this.inHealZone(p.x, p.y)) p.hp = Math.min(st.maxHp, p.hp + HEAL_ZONE_HPS * dt);

      p.cd = Math.max(p.cd - dt, -dt);
      if (p.input.fire && p.cd <= 0) {
        p.cd += 1 / (st.fireRate * (p.rapid > 0 ? 1.8 : 1) * (1 + p.auraBuff));
        this.fire(p);
      }
    }
  },

  // Auras van healers, beschermers en tanks: wie dichtbij staat wordt genezen, krijgt minder schade of schiet sneller.
  updateAuras(dt) {
    const list = this.list;
    for (const p of list) {
      p.auraArmor = 1;
      p.auraBuff = 0;
    }
    for (const src of list) {
      const a = src.alive ? src.st.aura : null;
      if (!a) continue;
      const r2 = a.r * a.r;
      for (const p of list) {
        if (!p.alive || (p.x - src.x) ** 2 + (p.y - src.y) ** 2 > r2) continue;
        if (a.armor && a.armor < p.auraArmor) p.auraArmor = a.armor;
        if (a.buff && a.buff > p.auraBuff) p.auraBuff = a.buff;
        if (a.heal && p !== src && p.hp < p.st.maxHp) p.hp = Math.min(p.st.maxHp, p.hp + a.heal * dt);
      }
    }
  },

  // Een gevallen speler wordt weer opgetild als een maatje er even naast staat (een healer doet dat veel sneller).
  updateGhost(p, dt) {
    if (this.phase !== 'wave') return;
    let rate = 0;
    for (const q of this.list) {
      if (q.alive && q.st.revive > rate && (q.x - p.x) ** 2 + (q.y - p.y) ** 2 < REVIVE_R * REVIVE_R) rate = q.st.revive;
    }
    p.rev = rate > 0 ? p.rev + (dt * rate) / this.rules.reviveTime : Math.max(0, p.rev - dt / 1.5);
    if (p.rev >= 1) {
      p.rev = 0;
      p.alive = true;
      p.hp = Math.round(p.st.maxHp * 0.5);
      p.inv = 2;
      this.events.push(['r', p.id, Math.round(p.x), Math.round(p.y)]);
    }
  },
};
