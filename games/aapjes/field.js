'use strict';

/**
 * Het speelveld: de kaart bouwen en naar de clients sturen, en alles wat met de kaart te maken heeft:
 * modder en genezende bloemenvelden (zones), en bomen, rotsen en kratten waar je niet doorheen loopt of schiet.
 * Mixin: wordt in game.js op Game.prototype gezet, dus `this` is de Game.
 */

const { generateMap, biomeOf } = require('./world');
const { MUD_SLOW, PUSH_MAX } = require('./config');
const { cellAt } = require('./grid');
const { segDist2 } = require('./util');

module.exports = {
  buildMap(wave) {
    const avoid = [...this.players.values()].filter((p) => p.alive).map((p) => ({ x: p.x, y: p.y }));
    const map = generateMap({ wave, avoid });
    this.obstacles = map.obstacles;
    this.zones = map.zones;
    const hp = 40 * (1 + 0.04 * wave);
    this.crates = map.crates.map((c) => ({ id: this.nextId++, x: c.x, y: c.y, r: c.r, hp, maxHp: hp, dead: false }));
    this.biome = biomeOf(wave);
    this.mapVersion++;
    this.mapDirty = true;
  },

  mapMsg() {
    return {
      t: 'map',
      v: this.mapVersion,
      biome: this.biome,
      obs: this.obstacles.map((o) => [o.kind, o.x, o.y, o.r, o.v]),
      zones: this.zones.map((z) => [z.kind, z.x, z.y, z.r]),
    };
  },

  slowAt(x, y) {
    for (const z of this.zones) {
      if (z.kind === 0 && (x - z.x) ** 2 + (y - z.y) ** 2 < z.r * z.r) return MUD_SLOW;
    }
    return 1;
  },

  inHealZone(x, y) {
    for (const z of this.zones) {
      if (z.kind === 1 && (x - z.x) ** 2 + (y - z.y) ** 2 < z.r * z.r) return true;
    }
    return false;
  },

  pushFrom(o, r, ob, slide) {
    const dx = o.x - ob.x;
    const dy = o.y - ob.y;
    const min = r + ob.r;
    const d2 = dx * dx + dy * dy;
    if (d2 >= min * min) return false;
    const d = Math.sqrt(d2) || 0.01;
    const nx = dx / d;
    const ny = dy / d;
    o.x = ob.x + nx * min;
    o.y = ob.y + ny * min;
    if (slide) {
      o.x += -ny * o.strafe * slide;
      o.y += nx * o.strafe * slide;
    }
    return true;
  },

  // Bomen, rotsen en kratten zijn vast: lopende dingen worden eruit geduwd (aapjes glijden er omheen).
  pushOut(o, r, slide = 0) {
    if (r > PUSH_MAX) return this.pushOutAll(o, r, slide);
    const sg = this.solids;
    if (sg.stale(this)) sg.build(this);
    const list = sg.cells[cellAt(o.x, o.y)];
    let hit = false;
    for (let i = 0; i < list.length; i++) {
      const ob = list[i];
      if (!ob.dead && this.pushFrom(o, r, ob, slide)) hit = true;
    }
    return hit;
  },

  pushOutAll(o, r, slide) {
    let hit = false;
    for (const ob of this.obstacles) if (this.pushFrom(o, r, ob, slide)) hit = true;
    for (const c of this.crates) if (!c.dead && this.pushFrom(o, r, c, slide)) hit = true;
    return hit;
  },

  segObstacle(ax, ay, bx, by, pad) {
    const minX = ax < bx ? ax : bx;
    const maxX = ax < bx ? bx : ax;
    const minY = ay < by ? ay : by;
    const maxY = ay < by ? by : ay;
    for (const ob of this.obstacles) {
      const rr = ob.r + pad;
      if (ob.x + rr < minX || ob.x - rr > maxX || ob.y + rr < minY || ob.y - rr > maxY) continue;
      if (segDist2(ob.x, ob.y, ax, ay, bx, by) < rr * rr) return ob;
    }
    for (const c of this.crates) {
      const rr = c.r + pad;
      if (c.dead || c.x + rr < minX || c.x - rr > maxX || c.y + rr < minY || c.y - rr > maxY) continue;
      if (segDist2(c.x, c.y, ax, ay, bx, by) < rr * rr) return c;
    }
    return null;
  },
};
