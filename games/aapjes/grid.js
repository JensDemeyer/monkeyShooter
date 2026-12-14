'use strict';

/**
 * Ruimtelijke rasters die het rekenwerk per tik klein houden: MonkeyGrid vindt snel de aapjes in de buurt van een punt
 * of kogelspoor, SolidGrid de bomen, rotsen en kratten die iets uit de weg kunnen duwen.
 * De maten (CELL, OFF, COLS, ROWS) staan in config.js.
 */

const { CELL, OFF, PUSH_MAX, NONE, COLS, ROWS, CELLS } = require('./config');

// Eenvoudig uniform raster voor de aapjes: tellen, optellen, vullen. Geen allocaties per tik.
function cellCol(v, max) {
  const c = (v / CELL) | 0;
  return c < 0 ? 0 : c >= max ? max - 1 : c;
}

function cellAt(x, y) {
  return cellCol(y + OFF, ROWS) * COLS + cellCol(x + OFF, COLS);
}

class MonkeyGrid {
  constructor() {
    this.start = new Int32Array(CELLS + 1);
    this.cursor = new Int32Array(CELLS);
    this.cellOf = new Int32Array(512);
    this.items = new Int32Array(512);
    this.bufA = new Int32Array(512);
    this.bufB = new Int32Array(512);
    this.n = 0;
    this.maxR = 0;
  }

  build(ms) {
    const n = ms.length;
    if (n > this.items.length) {
      const size = n * 2;
      this.cellOf = new Int32Array(size);
      this.items = new Int32Array(size);
      this.bufA = new Int32Array(size);
      this.bufB = new Int32Array(size);
    }
    const { start, cursor, cellOf, items } = this;
    start.fill(0);
    let maxR = 0;
    for (let i = 0; i < n; i++) {
      const m = ms[i];
      const c = cellAt(m.x, m.y);
      cellOf[i] = c;
      start[c + 1]++;
      if (m.r > maxR) maxR = m.r;
    }
    for (let c = 0; c < CELLS; c++) {
      start[c + 1] += start[c];
      cursor[c] = start[c];
    }
    for (let i = 0; i < n; i++) items[cursor[cellOf[i]]++] = i;
    this.n = n;
    this.maxR = maxR;
  }

  // Zet de indexen van de aapjes in dit vak in 'out' en geeft het aantal terug (niet gesorteerd).
  query(x0, y0, x1, y1, out) {
    const { start, items } = this;
    const cx0 = cellCol(x0 + OFF, COLS);
    const cx1 = cellCol(x1 + OFF, COLS);
    const cy0 = cellCol(y0 + OFF, ROWS);
    const cy1 = cellCol(y1 + OFF, ROWS);
    let n = 0;
    for (let cy = cy0; cy <= cy1; cy++) {
      const row = cy * COLS;
      for (let cx = cx0; cx <= cx1; cx++) {
        const c = row + cx;
        for (let k = start[c], e = start[c + 1]; k < e; k++) out[n++] = items[k];
      }
    }
    return n;
  }
}

// Per vak de bomen, rotsen en kratten die dichtbij genoeg zitten om iets uit de weg te duwen.
// Wordt opnieuw opgebouwd zodra de lijsten van de kaart veranderen (nieuwe kaart, kratje stuk).
class SolidGrid {
  constructor() {
    this.cells = new Array(CELLS).fill(NONE);
    this.obs = null;
    this.crates = null;
    this.n = -1;
  }

  stale(game) {
    return this.obs !== game.obstacles || this.crates !== game.crates || this.n !== game.obstacles.length + game.crates.length;
  }

  build(game) {
    this.obs = game.obstacles;
    this.crates = game.crates;
    this.n = game.obstacles.length + game.crates.length;
    this.cells.fill(NONE);
    for (const s of game.obstacles) this.add(s);
    for (const s of game.crates) if (!s.dead) this.add(s);
  }

  add(s) {
    const reach = s.r + PUSH_MAX;
    const cx1 = cellCol(s.x + reach + OFF, COLS);
    const cy1 = cellCol(s.y + reach + OFF, ROWS);
    for (let cy = cellCol(s.y - reach + OFF, ROWS); cy <= cy1; cy++) {
      for (let cx = cellCol(s.x - reach + OFF, COLS); cx <= cx1; cx++) {
        const c = cy * COLS + cx;
        if (this.cells[c] === NONE) this.cells[c] = [];
        this.cells[c].push(s);
      }
    }
  }
}

module.exports = { cellCol, cellAt, MonkeyGrid, SolidGrid };
