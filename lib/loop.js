'use strict';

/**
 * Vaste rekenstap (60 Hz) met een gelijkmatig tempo voor de snapshots.
 *
 * Eerder rekende de server met de werkelijke tijd tussen twee timer-tikken. Op Windows tikt een
 * timer maar elke ~15,6 ms, waardoor snapshots om en om na 31 en 62 ms aankwamen: dat gaf de
 * haperende kogels. Nu rekent de server in vaste stapjes en stuurt hij bij elke timer-tik die
 * minstens één stapje heeft verwerkt een snapshot (maximaal ~30 per seconde).
 */

const STEP = 1 / 60;
const SEND_MS = 33;
const SEND_SLACK_MS = 9; // een timer-tik mag iets te vroeg komen zonder dat een snapshot wordt overgeslagen
const MAX_STEPS = 6; // na een hapering niet in één keer inhalen
const IDLE_PAUSE_PING_MS = 250;
const TICK_MS = 10;

class Loop {
  constructor(rooms, clock = () => Number(process.hrtime.bigint()) / 1e6) {
    this.rooms = rooms;
    this.clock = clock;
    this.timer = null;
    this.last = 0;
    this.acc = 0;
  }

  get running() {
    return this.timer !== null;
  }

  // Zet de lus pas aan als er iemand speelt: een lege server gebruikt geen processortijd.
  ensure() {
    if (this.timer) return;
    this.last = this.clock();
    this.acc = 0;
    this.timer = setInterval(() => this.tick(this.clock()), TICK_MS);
  }

  stop() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  tick(nowMs) {
    const elapsed = Math.min(0.25, Math.max(0, (nowMs - this.last) / 1000));
    this.last = nowMs;
    this.acc += elapsed;
    let steps = 0;
    while (this.acc >= STEP && steps < MAX_STEPS) {
      this.acc -= STEP;
      steps++;
    }
    if (this.acc >= STEP) this.acc = 0;

    let busy = false;
    for (const room of this.rooms) {
      if (!room.active()) continue;
      busy = true;
      room.advance(steps, elapsed, nowMs);
    }
    if (!busy) this.stop();
  }
}

module.exports = { Loop, STEP, SEND_MS, SEND_SLACK_MS, IDLE_PAUSE_PING_MS };
