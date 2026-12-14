'use strict';

/**
 * De aapjes zelf: welke soort er in een golf komt (pickType), hun geboorte (spawnMonkey), hun gedrag per tik
 * (updateMonkeys: achter de spelers aan, werpen, bommen, de baas-AI aanroepen, uit elkaar duwen, doornen)
 * en wat er gebeurt als ze schade krijgen of doodgaan. De soorten staan in config.js, de bazen in bosses.js.
 * Mixin: wordt in game.js op Game.prototype gezet, dus `this` is de Game.
 */

const { W, H, PLAYER_R, biomeOf } = require('./world');
const { BOSSES, runBoss } = require('./bosses');
const {
  MAX_ALIVE, MONKEY_TYPES, T_BASIC, T_RUNNER, T_TANK, T_THROWER, T_BOSS, T_SPLITTER, T_MINI, T_BOMBER, T_GOLD, P_HEART, P_STAR,
} = require('./config');
const { clamp } = require('./util');

module.exports = {
  pickType(w) {
    const types = [T_BASIC, T_RUNNER, T_TANK, T_THROWER, T_SPLITTER, T_BOMBER];
    const weights = [
      Math.max(5, 10 - 0.3 * w),
      w >= 3 ? Math.min(6, 2 + (w - 3)) : 0,
      w >= 5 ? Math.min(4, 1 + 0.4 * (w - 5)) : 0,
      w >= 4 ? Math.min(5, 1.5 + 0.5 * (w - 4)) : 0,
      w >= 6 ? Math.min(3.5, 1 + 0.4 * (w - 6)) : 0,
      w >= 7 ? Math.min(4, 1 + 0.4 * (w - 7)) : 0,
    ];
    let r = Math.random() * weights.reduce((a, b) => a + b, 0);
    for (let i = 0; i < weights.length; i++) {
      r -= weights[i];
      if (r <= 0) return types[i];
    }
    return T_BASIC;
  },

  spawnMonkey(type, px, py) {
    if (this.monkeys.length >= MAX_ALIVE + 30) return;
    const t = MONKEY_TYPES[type];
    const w = this.wave;
    const pc = this.players.size;
    const speedScale = Math.min(1.5, 1 + 0.015 * (w - 1));
    const dmgScale = 1 + 0.07 * (w - 1);
    const xpScale = 1 + 0.06 * (w - 1);
    const bossKind = biomeOf(Math.max(1, w));
    let hp = t.hp * Math.pow(1.1, w - 1);
    if (type === T_BOSS) hp = t.hp * BOSSES[bossKind].hpMul * Math.pow(1.12, Math.max(0, w - 5)) * (0.55 + 0.45 * pc);
    if (type === T_MINI) hp = t.hp * Math.pow(1.06, w - 1);
    hp *= this.hpF;

    let x = px;
    let y = py;
    if (px === undefined) {
      const side = Math.floor(Math.random() * 4);
      const pad = 30;
      if (side === 0) { x = Math.random() * W; y = -pad; }
      else if (side === 1) { x = W + pad; y = Math.random() * H; }
      else if (side === 2) { x = Math.random() * W; y = H + pad; }
      else { x = -pad; y = Math.random() * H; }
    } else {
      x = clamp(x, 20, W - 20);
      y = clamp(y, 20, H - 20);
    }

    this.monkeys.push({
      id: this.nextId++,
      type,
      x,
      y,
      hp,
      maxHp: hp,
      speed: t.speed * speedScale * (0.9 + Math.random() * 0.2),
      r: t.r,
      dmg: t.dmg * dmgScale * this.dmgF,
      xp: t.xp * xpScale,
      atk: Math.random(),
      state: 0,
      timer: 2 + Math.random() * 2,
      strafe: Math.random() < 0.5 ? 1 : -1,
      cx: 0,
      cy: 0,
      boss: type === T_BOSS ? bossKind : 0,
      phase: 1,
      bag: [],
      pat: null,
      slowT: 0,
      slowF: 1,
      burn: 0,
      burnT: 0,
      burner: 0,
      fuse: 0,
      thorn: 0,
      ttl: type === T_GOLD ? 14 : undefined,
      dead: false,
    });
  },

  updateMonkeys(dt) {
    const alive = this.fillAlive(this.aliveBuf);
    const ms = this.monkeys;
    const wave = this.wave;

    for (const m of ms) {
      if (m.dead) continue;
      m.atk -= dt;
      if (m.thorn > 0) m.thorn -= dt;
      if (m.burnT > 0) {
        m.burnT -= dt;
        this.damageMonkey(m, m.burn * dt, false, this.players.get(m.burner) || null, true);
        if (m.dead) continue;
      }
      if (m.slowT > 0) m.slowT -= dt;
      if (m.ttl !== undefined) {
        m.ttl -= dt;
        if (m.ttl <= 0) {
          m.dead = true;
          this.events.push(['gx', Math.round(m.x), Math.round(m.y)]);
          continue;
        }
      }
      let tgt = null;
      let bestD = Infinity;
      for (const p of alive) {
        const d2 = (p.x - m.x) ** 2 + (p.y - m.y) ** 2;
        if (d2 < bestD) {
          bestD = d2;
          tgt = p;
        }
      }
      if (!tgt) continue;
      // Bevroren aapjes staan stil (een baas loopt dan alleen in slow-motion).
      const mdt = this.freeze > 0 ? (m.type === T_BOSS ? dt * 0.3 : 0) : dt;
      if (mdt === 0) continue;
      const dx = tgt.x - m.x;
      const dy = tgt.y - m.y;
      const d = Math.sqrt(dx * dx + dy * dy) || 1;
      const ux = dx / d;
      const uy = dy / d;
      const mv = m.speed * (m.slowT > 0 ? m.slowF : 1) * this.slowAt(m.x, m.y) * mdt;
      let dmgMul = 1;

      if (m.type === T_THROWER) {
        let toward = 0;
        if (d > 330) toward = 1;
        else if (d < 230) toward = -0.8;
        m.x += (ux * toward - uy * 0.4 * m.strafe) * mv;
        m.y += (uy * toward + ux * 0.4 * m.strafe) * mv;
        if (m.atk <= 0 && d < 560) {
          m.atk = Math.max(1, 2.4 - 0.05 * wave) + Math.random() * 0.5;
          this.shoot(m.x, m.y, Math.atan2(uy, ux), 250, 9 * (1 + 0.07 * (wave - 1)) * this.dmgF, 0);
        }
      } else if (m.type === T_BOSS) {
        dmgMul = runBoss(this, m, mdt * (m.slowT > 0 ? m.slowF : 1), tgt, ux, uy, d);
      } else if (m.type === T_BOMBER) {
        if (m.fuse > 0) {
          m.fuse -= mdt;
          if (m.fuse <= 0) m.dead = true;
        } else if (d < 75) {
          m.fuse = 0.9;
          this.addHazard(m.x, m.y, 95, 0.9, m.dmg * 1.1, 0, m.id);
        } else {
          m.x += ux * mv;
          m.y += uy * mv;
        }
      } else if (m.type === T_GOLD) {
        let fx = -ux;
        let fy = -uy;
        if (m.x < 140) fx += 1;
        else if (m.x > W - 140) fx -= 1;
        if (m.y < 140) fy += 1;
        else if (m.y > H - 140) fy -= 1;
        const l = Math.sqrt(fx * fx + fy * fy) || 1;
        m.x += (fx / l) * mv;
        m.y += (fy / l) * mv;
      } else if (d > m.r + PLAYER_R) {
        m.x += ux * mv;
        m.y += uy * mv;
      }
      if (m.dead) continue;
      this.pushOut(m, m.r * 0.85, m.speed * mdt * 0.6);

      // Doornen (tank-klassen): aapjes die je aanraken krijgen schade terug.
      if (m.thorn <= 0) {
        for (const p of alive) {
          if (p.st.thorns <= 0) continue;
          const tr = m.r + PLAYER_R + 8;
          if ((p.x - m.x) ** 2 + (p.y - m.y) ** 2 >= tr * tr) continue;
          m.thorn = 0.45;
          this.damageMonkey(m, p.st.thorns * 0.4 * p.st.damage, false, p, false);
          break;
        }
        if (m.dead) continue;
      }
      if (m.atk <= 0 && m.dmg > 0 && m.type !== T_BOMBER) {
        for (const p of alive) {
          if (p.inv > 0) continue;
          const rr = m.r + PLAYER_R - 4;
          if ((p.x - m.x) ** 2 + (p.y - m.y) ** 2 < rr * rr) {
            this.hurtPlayer(p, m.dmg * dmgMul);
            m.atk = 0.7;
            break;
          }
        }
      }
    }

    // Aapjes zachtjes uit elkaar duwen zodat ze niet op één hoop liggen (via het raster alleen de buren).
    const n = ms.length;
    if (n > 1) {
      const grid = this.grid;
      const buf = grid.bufA;
      grid.build(ms);
      for (let i = 0; i < n; i++) {
        const a = ms[i];
        const reach = a.r + grid.maxR + 12;
        const cnt = grid.query(a.x - reach, a.y - reach, a.x + reach, a.y + reach, buf);
        for (let k = 0; k < cnt; k++) {
          const j = buf[k];
          if (j <= i) continue;
          const b = ms[j];
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const min = a.r + b.r;
          if (Math.abs(dx) > min || Math.abs(dy) > min) continue;
          const d2 = dx * dx + dy * dy;
          if (d2 >= min * min) continue;
          const d = Math.sqrt(d2) || 0.01;
          const push = ((min - d) * 0.5) / d;
          const wa = b.r / (a.r + b.r);
          const wb = a.r / (a.r + b.r);
          a.x -= dx * push * wa * 2;
          a.y -= dy * push * wa * 2;
          b.x += dx * push * wb * 2;
          b.y += dy * push * wb * 2;
        }
      }
    }
    for (const m of ms) {
      m.x = clamp(m.x, -30, W + 30);
      m.y = clamp(m.y, -30, H + 30);
      if (!m.dead) this.pushOut(m, m.r * 0.85);
    }
  },

  damageMonkey(m, dmg, crit, owner, quiet) {
    if (m.dead) return;
    m.hp -= dmg;
    if (owner) owner.damage += dmg;
    if (!quiet) this.events.push(['h', Math.round(m.x), Math.round(m.y - m.r), Math.round(dmg), crit ? 1 : 0]);
    if (m.hp <= 0) this.killMonkey(m, owner);
  },

  killMonkey(m, owner) {
    m.dead = true;
    if (owner) {
      owner.kills++;
      if (owner.alive && owner.st.vamp > 0) owner.hp = Math.min(owner.st.maxHp, owner.hp + owner.st.vamp);
    }
    this.events.push(['k', Math.round(m.x), Math.round(m.y), m.type]);
    this.giveXp(owner, m.xp);
    if (m.type === T_BOMBER && m.fuse > 0) this.hazards = this.hazards.filter((h) => h.src !== m.id);
    if (m.type === T_SPLITTER) {
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2 + Math.random();
        this.spawnMonkey(T_MINI, m.x + Math.cos(a) * 22, m.y + Math.sin(a) * 22);
      }
    }
    if (m.type === T_BOSS) {
      this.events.push(['bk', Math.round(m.x), Math.round(m.y), m.boss]);
      for (let i = 0; i < 3; i++) this.dropPickup(m.x + (i - 1) * 50, m.y, i === 0 ? P_HEART : i === 1 ? P_STAR : undefined);
    } else if (m.type === T_GOLD) {
      for (let i = 0; i < 3; i++) this.dropPickup(m.x + (i - 1) * 40, m.y);
    } else if (Math.random() < (0.06 + (owner ? owner.st.luck : 0)) * this.rules.drops) {
      this.dropPickup(m.x, m.y);
    }
  },
};
