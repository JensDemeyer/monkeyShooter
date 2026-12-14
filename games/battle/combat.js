'use strict';

/**
 * Schieten en schade: wapens afvuren, kogels laten vliegen en botsen, raketexplosies, schade en
 * doodgaan (met punten/killstreaks), kratten kapotschieten en de bananenschillen op de grond.
 * De wapenwaarden staan in config.js (WEAPONS).
 * Deze methodes worden in game.js aan `Game` gehangen.
 */

const { W, H, PLAYER_R } = require('./maps');
const { MAX_HP, MAX_PEELS, PEEL_CD, WEAPONS, P_HEART, P_WEAPON } = require('./config');
const { clamp, rand, round, segDist2 } = require('./util');

module.exports = {
  placePeel(p) {
    if (p.peelCd > 0 || !p.alive) return;
    const mine = this.peels.filter((e) => e.owner === p.id);
    if (mine.length >= MAX_PEELS) this.peels = this.peels.filter((e) => e !== mine[0]);
    const e = { id: this.nextId++, x: p.x - p.lastDx * 30, y: p.y - p.lastDy * 30, owner: p.id, life: 30, arm: 0.6 };
    this.pushOut(e, 12);
    this.peels.push(e);
    p.peelCd = PEEL_CD;
    this.events.push(['pp', round(e.x), round(e.y)]);
  },

  updatePeels(dt) {
    for (const e of this.peels) {
      e.life -= dt;
      e.arm -= dt;
      if (e.arm > 0) continue;
      for (const q of this.players.values()) {
        if (!q.alive || q.id === e.owner || q.inv > 0 || q.star > 0 || q.dashT > 0) continue;
        if ((q.x - e.x) ** 2 + (q.y - e.y) ** 2 < (PLAYER_R + 10) ** 2) {
          e.life = 0;
          q.slipT = 1.1;
          const l = Math.hypot(q.mvx, q.mvy);
          q.slipDx = l > 20 ? q.mvx / l : q.lastDx;
          q.slipDy = l > 20 ? q.mvy / l : q.lastDy;
          this.events.push(['sl', q.id, round(q.x), round(q.y)]);
          this.hurt(q, 6, e.owner, 0);
          break;
        }
      }
    }
    this.peels = this.peels.filter((e) => e.life > 0);
  },

  /* ---------- schieten ---------- */

  fire(p) {
    const w = WEAPONS[p.weapon];
    for (let i = 0; i < w.count; i++) {
      const off = w.count > 1 ? (i / (w.count - 1) - 0.5) * w.spread + rand(-0.03, 0.03) : rand(-0.5, 0.5) * w.spread;
      const a = p.ang + off;
      const cos = Math.cos(a);
      const sin = Math.sin(a);
      const sx = p.x + cos * (PLAYER_R + 6);
      const sy = p.y + sin * (PLAYER_R + 6);
      this.bullets.push({
        id: this.nextId++, x: sx, y: sy, px: sx, py: sy, vx: cos * w.speed, vy: sin * w.speed, ang: a,
        dmg: w.dmg, r: w.r, life: w.life, pierce: w.pierce || 0, splash: w.splash || 0, bounce: w.bounce || 0,
        slow: w.slow || 0, kb: w.kb || 0, w: p.weapon, owner: p.id, hit: null, dead: false,
      });
    }
    p.shots++;
    this.events.push(['f', p.id, p.weapon, round(p.x), round(p.y)]);
    if (w.ammo > 0 && --p.ammo <= 0) {
      p.weapon = 0;
      this.events.push(['wo', p.id]);
    }
  },

  hurt(p, dmg, by, weapon) {
    if (!p.alive || p.inv > 0 || p.star > 0) return false;
    dmg *= this.rules.dmgMul;
    if (p.shield > 0) {
      const a = Math.min(p.shield, dmg);
      p.shield -= a;
      dmg -= a;
      if (dmg <= 0) {
        this.events.push(['sh', p.id, round(p.x), round(p.y)]);
        return true;
      }
    }
    p.hp -= dmg;
    if (by && by !== p.id) {
      p.lastBy = by;
      p.lastT = this.time;
    }
    this.events.push(['p', p.id, round(p.x), round(p.y), round(dmg), by || 0]);
    if (p.hp <= 0) this.kill(p, by, weapon);
    return true;
  },

  kill(p, by, weapon) {
    let killer = by && by !== p.id ? this.players.get(by) : null;
    if (!killer && p.lastBy && this.time - p.lastT < 5) killer = this.players.get(p.lastBy) || null;
    p.alive = false;
    p.hp = 0;
    p.deaths++;
    p.streak = 0;
    p.respawnT = this.rules.respawn;
    p.star = 0;
    p.rapid = 0;
    p.speedT = 0;
    p.shield = 0;
    p.dashT = 0;
    p.slipT = 0;
    this.events.push(['kl', killer ? killer.id : 0, p.id, weapon || 0, round(p.x), round(p.y)]);
    if (this.crown && this.crown.holder === p.id) this.dropCrown(p.x, p.y);
    if (p.weapon !== 0) this.spawnPickup(P_WEAPON, p.weapon, p.x, p.y, 20);
    if (Math.random() < 0.3) this.spawnPickup(P_HEART, 0, p.x + 24, p.y, 15);
    p.weapon = 0;
    p.ammo = 0;
    if (!killer) return;
    killer.kills++;
    killer.score++;
    killer.streak++;
    killer.bestStreak = Math.max(killer.bestStreak, killer.streak);
    if (killer.alive) killer.hp = Math.min(MAX_HP, killer.hp + 25);
    if ([3, 5, 8].includes(killer.streak)) {
      killer.score++;
      this.events.push(['ks', killer.id, killer.streak]);
    }
  },

  hurtCrate(c, dmg) {
    if (c.dead) return;
    c.hp -= dmg;
    if (c.hp <= 0) {
      c.dead = true;
      this.cratesBroken = true;
      this.events.push(['cr', round(c.x), round(c.y)]);
      this.spawnPickup(undefined, undefined, c.x, c.y, 25);
    }
  },

  explode(x, y, radius, dmg, owner, weapon, kb) {
    this.events.push(['e', round(x), round(y), radius]);
    for (const q of this.players.values()) {
      if (!q.alive) continue;
      const dx = q.x - x;
      const dy = q.y - y;
      const d = Math.hypot(dx, dy);
      if (d > radius + PLAYER_R) continue;
      const fall = 1 - 0.5 * clamp(d / radius, 0, 1);
      const self = q.id === owner;
      if (this.hurt(q, dmg * fall * (self ? 0.4 : 1), owner, weapon)) {
        const l = d || 1;
        q.kx += (dx / l) * kb * fall;
        q.ky += (dy / l) * kb * fall;
      }
    }
    for (const c of this.crates) {
      if (!c.dead && Math.hypot(c.x - x, c.y - y) < radius + c.r) this.hurtCrate(c, dmg);
    }
  },

  endBullet(b) {
    b.dead = true;
    if (b.splash > 0) this.explode(b.x, b.y, b.splash, b.dmg, b.owner, b.w, b.kb);
  },

  updateBullets(dt) {
    for (const b of this.bullets) {
      b.px = b.x;
      b.py = b.y;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.life -= dt;
      if (b.bounce > 0) {
        let bounced = false;
        if (b.x < 0 || b.x > W) {
          b.vx = -b.vx;
          b.x = clamp(b.x, 0, W);
          bounced = true;
        }
        if (b.y < 0 || b.y > H) {
          b.vy = -b.vy;
          b.y = clamp(b.y, 0, H);
          bounced = true;
        }
        if (bounced) {
          b.bounce--;
          b.ang = Math.atan2(b.vy, b.vx);
        }
      }
      if (b.life <= 0 || b.x < -40 || b.x > W + 40 || b.y < -40 || b.y > H + 40) {
        this.endBullet(b);
        continue;
      }
      const ob = this.segObstacle(b.px, b.py, b.x, b.y, 3);
      if (ob) {
        if (ob.hp !== undefined) {
          this.hurtCrate(ob, b.dmg);
          this.endBullet(b);
          continue;
        }
        if (b.bounce > 0) {
          const nx = b.px - ob.x;
          const ny = b.py - ob.y;
          const nl = Math.hypot(nx, ny) || 1;
          const dot = (b.vx * nx + b.vy * ny) / nl;
          if (dot < 0) {
            b.vx -= (2 * dot * nx) / nl;
            b.vy -= (2 * dot * ny) / nl;
          }
          b.x = b.px;
          b.y = b.py;
          b.ang = Math.atan2(b.vy, b.vx);
          b.bounce--;
          continue;
        }
        this.events.push(['o', round(b.x), round(b.y)]);
        this.endBullet(b);
        continue;
      }
      for (const q of this.players.values()) {
        if (!q.alive || q.id === b.owner || (b.hit && b.hit.includes(q.id))) continue;
        const rr = PLAYER_R + b.r;
        if (segDist2(q.x, q.y, b.px, b.py, b.x, b.y) >= rr * rr) continue;
        const owner = this.players.get(b.owner);
        if (q.inv > 0 || q.star > 0) {
          this.events.push(['bl', round(b.x), round(b.y)]);
          this.endBullet(b);
          break;
        }
        const l = Math.hypot(b.vx, b.vy) || 1;
        if (b.splash > 0) {
          if (owner) owner.hits++;
          this.endBullet(b);
          break;
        }
        this.hurt(q, b.dmg, b.owner, b.w);
        q.kx += (b.vx / l) * b.kb;
        q.ky += (b.vy / l) * b.kb;
        if (b.slow > 0) q.slow = Math.max(q.slow, b.slow);
        if (owner) owner.hits++;
        if (b.pierce > 0) {
          b.pierce--;
          if (!b.hit) b.hit = [];
          b.hit.push(q.id);
        } else {
          b.dead = true;
          break;
        }
      }
    }
    this.bullets = this.bullets.filter((b) => !b.dead);
  },
};
