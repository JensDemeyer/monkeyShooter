'use strict';

/**
 * Gevaarzones (rode cirkels die na een tel inslaan) en de natuurrampen per wereld:
 * mijnen, meteoren, sneeuwstormen, regen van cadeautjes en een ufo. Admin kan ze uitzetten (regel `events`).
 * Deze methodes worden in game.js aan `Game` gehangen.
 */

const { W, H, PLAYER_R } = require('./maps');
const { clamp, rand, round } = require('./util');

module.exports = {
  /* ---------- gevaarzones (rode cirkels) ---------- */

  addHazard(x, y, r, t, dmg, fx = 0) {
    this.hazards.push({ id: this.nextId++, x, y, r, t, max: t, dmg, fx });
  },

  updateHazards(dt) {
    for (const h of this.hazards) {
      h.t -= dt;
      if (h.t > 0) continue;
      for (const p of this.players.values()) {
        if (!p.alive) continue;
        const rr = h.r + PLAYER_R * 0.5;
        if ((p.x - h.x) ** 2 + (p.y - h.y) ** 2 < rr * rr) {
          this.hurt(p, h.dmg, 0, 0);
          if (h.fx === 1) p.slow = Math.max(p.slow, 2.5);
        }
      }
      this.events.push(['x', round(h.x), round(h.y), round(h.r), h.fx]);
    }
    this.hazards = this.hazards.filter((h) => h.t > 0);
  },

  // Elke wereld heeft zijn eigen gebeurtenis, ongeveer elke 20 seconden.
  updateEnv(dt) {
    this.envT -= dt;
    if (this.envT > 0) return;
    this.envT = 16 + rand(0, 7);
    if (!this.rules.events) return;
    const alive = [...this.players.values()].filter((p) => p.alive);
    const randomSpot = () => ({ x: rand(100, W - 100), y: rand(100, H - 100) });
    switch (this.biome) {
      case 0:
      case 2:
        for (let i = 0; i < 3; i++) this.spawnPickup();
        this.events.push(['ev', 'rain']);
        break;
      case 1:
        for (let i = 0; i < 5; i++) {
          const s = randomSpot();
          this.addHazard(s.x, s.y, 70, 1.6 + i * 0.1, 22);
        }
        this.events.push(['ev', 'mines']);
        break;
      case 3:
        for (const p of alive) this.addHazard(clamp(p.x + rand(-110, 110), 60, W - 60), clamp(p.y + rand(-110, 110), 60, H - 60), 85, 1.3, 30);
        for (let i = 0; i < 3; i++) {
          const s = randomSpot();
          this.addHazard(s.x, s.y, 85, 1.5 + i * 0.15, 30);
        }
        this.events.push(['ev', 'meteors']);
        break;
      case 4:
        for (let i = 0; i < 4; i++) {
          const s = randomSpot();
          this.addHazard(s.x, s.y, 120, 1.5 + i * 0.1, 10, 1);
        }
        this.events.push(['ev', 'blizzard']);
        break;
      default:
        for (let i = 0; i < 3; i++) {
          const s = randomSpot();
          this.addHazard(s.x, s.y, 80, 1.5 + i * 0.12, 24);
        }
        for (let i = 0; i < 2; i++) this.spawnPickup();
        this.events.push(['ev', 'ufo']);
    }
  },
};
