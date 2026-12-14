'use strict';

/**
 * Kogels en schade: de bananen van de spelers (fire, updateBullets, bommen, helende kogels), de kogels en rode
 * waarschuwingscirkels van aapjes en bazen, schade aan spelers (hurtPlayer) en kratten (hurtCrate).
 * Mixin: wordt in game.js op Game.prototype gezet, dus `this` is de Game.
 */

const { W, H, PLAYER_R } = require('./world');
const { BOSSES } = require('./bosses');
const { clamp, segDist2, dropDead, sortPrefix } = require('./util');

module.exports = {
  fire(p) {
    const st = p.st;
    const n = st.bullets;
    const dirs = st.ring;
    const step = (Math.PI * 2) / dirs;
    for (let d = 0; d < dirs; d++) {
      const base = p.ang + d * step;
      for (let i = 0; i < n; i++) {
        let a = base + (i - (n - 1) / 2) * st.fan;
        if (st.spread > 0) a += (Math.random() - 0.5) * 2 * st.spread;
        const cos = Math.cos(a);
        const sin = Math.sin(a);
        const crit = Math.random() < st.crit;
        this.bullets.push({
          id: this.nextId++,
          x: p.x + cos * 24,
          y: p.y + sin * 24,
          px: p.x + cos * 24,
          py: p.y + sin * 24,
          vx: cos * st.bulletSpeed,
          vy: sin * st.bulletSpeed,
          ang: a,
          dmg: st.damage * (crit ? 2 : 1),
          crit,
          life: st.life,
          pierce: st.pierce,
          splash: st.splash,
          bounce: st.bounce,
          burn: st.burn,
          frost: st.frost,
          heal: st.heal,
          healed: null,
          sty: st.bullet,
          owner: p.id,
          hit: null,
          dead: false,
        });
      }
    }
  },

  hurtPlayer(p, dmg) {
    if (!p.alive || p.inv > 0 || p.star > 0) return;
    p.hp -= dmg * p.st.armor * p.auraArmor;
    p.inv = 0.35;
    if (p.hp <= 0) {
      p.hp = 0;
      p.alive = false;
      this.events.push(['d', p.id, Math.round(p.x), Math.round(p.y)]);
    } else {
      this.events.push(['p', p.id, Math.round(p.x), Math.round(p.y)]);
    }
  },

  hurtCrate(c, dmg) {
    if (c.dead) return;
    c.hp -= dmg;
    if (c.hp <= 0) {
      c.dead = true;
      this.events.push(['cr', Math.round(c.x), Math.round(c.y)]);
      this.dropPickup(c.x, c.y);
    }
  },

  // Kogel van een aap of baas. kind: 0 kokosnoot, 1 snoep, 2 vuurbal, 3 ijs, 4 ster.
  shoot(x, y, ang, speed, dmg, kind = 0, r = 8) {
    this.ebullets.push({
      id: this.nextId++,
      x,
      y,
      vx: Math.cos(ang) * speed,
      vy: Math.sin(ang) * speed,
      dmg,
      kind,
      r,
      sp: speed,
      life: 3.5,
      dead: false,
    });
  },

  ring(x, y, n, speed, dmg, kind, r = 9) {
    const off = Math.random() * Math.PI * 2;
    for (let i = 0; i < n; i++) this.shoot(x, y, off + (i / n) * Math.PI * 2, speed, dmg, kind, r);
  },

  bossBullet(m) {
    return BOSSES[m.boss % BOSSES.length].bullet;
  },

  // Een rode waarschuwingscirkel: na 't' seconden ontploft hij en raakt wie er nog in staat.
  addHazard(x, y, r, t, dmg, fx = 0, src = 0) {
    this.hazards.push({ id: this.nextId++, x, y, r, t, max: t, dmg, fx, src });
  },

  updateHazards(dt) {
    const hz = this.hazards;
    for (const h of hz) {
      if (h.src && this.freeze > 0) continue;
      h.t -= dt;
      if (h.t > 0) continue;
      for (const p of this.list) {
        if (!p.alive) continue;
        const rr = h.r + PLAYER_R * 0.5;
        if ((p.x - h.x) ** 2 + (p.y - h.y) ** 2 < rr * rr) {
          this.hurtPlayer(p, h.dmg);
          if (h.fx === 1) p.slow = 2.5;
        }
      }
      this.events.push(['x', Math.round(h.x), Math.round(h.y), Math.round(h.r), h.fx]);
    }
    let j = 0;
    for (let i = 0; i < hz.length; i++) if (hz[i].t > 0) hz[j++] = hz[i];
    hz.length = j;
  },

  // Raakt de kogel dit aapje? Geeft true terug als de kogel op is.
  bulletHit(b, m, owner) {
    if (m.dead || (b.hit && b.hit.includes(m.id))) return false;
    const rr = m.r + 6;
    if (segDist2(m.x, m.y, b.px, b.py, b.x, b.y) >= rr * rr) return false;
    this.damageMonkey(m, b.dmg, b.crit, owner, false);
    if (m.dead === false) {
      if (b.burn > 0) {
        m.burn = Math.max(m.burn, b.burn);
        m.burnT = 3;
        m.burner = b.owner;
      }
      if (b.frost > 0) {
        m.slowT = 1.5;
        m.slowF = Math.max(0.35, 1 - 0.15 * b.frost);
      }
    }
    if (b.splash > 0) this.splash(b, m, owner);
    if (b.pierce > 0) {
      b.pierce--;
      if (!b.hit) b.hit = [];
      b.hit.push(m.id);
      return false;
    }
    b.dead = true;
    return true;
  },

  // Bananenbom: de aapjes rond de inslag krijgen de helft van de schade.
  splash(b, m, owner) {
    const grid = this.grid;
    const ms = this.monkeys;
    const buf = grid.bufB;
    const cnt = grid.query(m.x - b.splash, m.y - b.splash, m.x + b.splash, m.y + b.splash, buf);
    sortPrefix(buf, cnt);
    for (let k = 0; k < cnt; k++) this.splashOne(b, m, ms[buf[k]], owner);
    for (let j = grid.n; j < ms.length; j++) this.splashOne(b, m, ms[j], owner);
    this.events.push(['e', Math.round(m.x), Math.round(m.y), Math.round(b.splash)]);
  },

  splashOne(b, m, o, owner) {
    if (o === m || o.dead) return;
    if ((o.x - m.x) ** 2 + (o.y - m.y) ** 2 < b.splash * b.splash) this.damageMonkey(o, b.dmg * 0.5, false, owner, true);
  },

  // Helende kogels (healer-klassen) vliegen dwars door maatjes heen en genezen ze onderweg één keer.
  healByBullet(b) {
    for (const q of this.list) {
      if (!q.alive || q.id === b.owner || q.hp >= q.st.maxHp || (b.healed && b.healed.includes(q.id))) continue;
      const rr = PLAYER_R + 8;
      if (segDist2(q.x, q.y, b.px, b.py, b.x, b.y) >= rr * rr) continue;
      q.hp = Math.min(q.st.maxHp, q.hp + b.heal);
      if (!b.healed) b.healed = [];
      b.healed.push(q.id);
      this.events.push(['hl', q.id, Math.round(q.x), Math.round(q.y), Math.round(b.heal)]);
    }
  },

  updateBullets(dt) {
    const bl = this.bullets;
    const grid = this.grid;
    const ms = this.monkeys;
    if (bl.length) grid.build(ms);
    const reach = grid.maxR + 6;
    const buf = grid.bufA;
    for (const b of bl) {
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
      if (b.life <= 0 || b.x < -60 || b.x > W + 60 || b.y < -60 || b.y > H + 60) {
        b.dead = true;
        continue;
      }
      const owner = this.players.get(b.owner) || null;
      const ob = this.segObstacle(b.px, b.py, b.x, b.y, 4);
      if (ob) {
        if (ob.hp !== undefined) {
          this.hurtCrate(ob, b.dmg);
          b.dead = true;
          continue;
        }
        if (b.bounce > 0) {
          const nx = b.px - ob.x;
          const ny = b.py - ob.y;
          const nl = Math.sqrt(nx * nx + ny * ny) || 1;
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
        b.dead = true;
        this.events.push(['o', Math.round(b.x), Math.round(b.y)]);
        continue;
      }
      if (b.heal > 0) this.healByBullet(b);
      // Alleen aapjes in de buurt van het kogelspoor (in lijstvolgorde), plus aapjes die na het bouwen van het raster zijn bijgekomen.
      const cnt = grid.query(
        Math.min(b.px, b.x) - reach, Math.min(b.py, b.y) - reach, Math.max(b.px, b.x) + reach, Math.max(b.py, b.y) + reach, buf,
      );
      sortPrefix(buf, cnt);
      let spent = false;
      for (let k = 0; k < cnt && !spent; k++) spent = this.bulletHit(b, ms[buf[k]], owner);
      for (let j = grid.n; j < ms.length && !spent; j++) spent = this.bulletHit(b, ms[j], owner);
    }
    dropDead(bl);
  },

  updateEnemyBullets(dt) {
    const alive = this.fillAlive(this.aliveBuf);
    for (const b of this.ebullets) {
      const px = b.x;
      const py = b.y;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.life -= dt;
      if (b.life <= 0 || b.x < -40 || b.x > W + 40 || b.y < -40 || b.y > H + 40) {
        b.dead = true;
        continue;
      }
      if (this.segObstacle(px, py, b.x, b.y, 2)) {
        b.dead = true;
        continue;
      }
      for (const p of alive) {
        if (!p.alive || p.inv > 0 || p.star > 0) continue;
        const rr = PLAYER_R + b.r;
        if ((p.x - b.x) ** 2 + (p.y - b.y) ** 2 < rr * rr) {
          this.hurtPlayer(p, b.dmg);
          b.dead = true;
          break;
        }
      }
    }
    dropDead(this.ebullets);
  },
};
