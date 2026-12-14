'use strict';

/**
 * Effecten: deeltjes, confetti en zwevende teksten (burst, confetti, floater) en
 * handleEvent, dat de events van de server omzet in effecten, banners en geluid.
 */

/* ---------- effecten ---------- */
function burst(x, y, colors, n, speed = 160, gr = 0) {
  for (let i = 0; i < n && parts.length < 900; i++) {
    const a = Math.random() * Math.PI * 2;
    const v = speed * (0.3 + Math.random());
    parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0.5 + Math.random() * 0.3, max: 0.8, c: colors[i % colors.length], s: 3 + Math.random() * 4, gr });
  }
}
const CONFETTI = ['#ff6fa8', '#7be0c3', '#ffcf52', '#8ab4ff', '#c58bff', '#ff8a65', '#fff'];
function confetti(x, y, n, speed = 260) {
  for (let i = 0; i < n && parts.length < 900; i++) {
    const a = -Math.PI / 2 + (Math.random() - 0.5) * 2.6;
    const v = speed * (0.4 + Math.random());
    const life = 1 + Math.random() * 0.8;
    parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life, max: life, c: CONFETTI[i % CONFETTI.length], s: 4 + Math.random() * 4, gr: 420 });
  }
}
function floater(x, y, text, color, size, life = 0.8) {
  if (floaters.length > 70) floaters.shift();
  floaters.push({ x: x + (Math.random() - 0.5) * 16, y, text, color, size, life });
}
const KILL_COLORS = [
  ['#8b5a2b', '#c68642', '#ffe135'],
  ['#d9a45b', '#fff', '#4fc3f7'],
  ['#ff6fa8', '#7be0c3', '#ffcf52'],
  ['#ff6a2a', '#ffd25a', '#8a6a5a'],
  ['#bfe9ff', '#fff', '#8fd3f4'],
  ['#a07bff', '#ffe135', '#fff'],
];
const PICK_ICONS = ['❤️', '⭐', '⚡', '🛡️', '👟'];
const PICK_GLOW = ['255,107,129', '255,212,59', '255,170,40', '108,196,255', '140,255,170', '255,255,255'];
const PICK_TEXT = ['+40 HP!', 'Superster!', 'Turbo!', 'Schild!', 'Sneller!'];
const ENV_TEXT = {
  rain: '🍌 Bananenregen!',
  mines: '💣 Zeemijnen! Kijk uit!',
  meteors: '☄️ Meteorenregen!',
  blizzard: '❄️ Sneeuwstorm!',
  ufo: '🛸 UFO-aanval!',
};
const near = (x, y) => clamp(1 - Math.hypot(x - me.x, y - me.y) / 1200, 0.12, 1);

function handleEvent(ev) {
  switch (ev[0]) {
    case 'f': {
      const own = ev[1] === myId;
      shotSound(ev[2], own ? 1 : near(ev[3], ev[4]) * 0.7);
      burst(ev[3], ev[4], [colorOf(ev[1]), '#fff'], 3, 90);
      break;
    }
    case 'p': {
      const [, victim, x, y, dmg, by] = ev;
      floater(x, y - 26, String(dmg), by === myId ? '#ffe135' : '#fff', clamp(14 + dmg * 0.35, 14, 30), 0.7);
      burst(x, y, ['#ffcf52', '#fff4ad', colorOf(victim)], 6, 130);
      if (victim === myId) {
        shake = Math.max(shake, 6 + dmg * 0.2);
        flash = 1;
        sfx('hurt');
      }
      if (by === myId && victim !== myId) sfx('hit');
      break;
    }
    case 'kl': {
      const [, killer, victim, w, x, y] = ev;
      addKillfeed(killer, victim, w);
      burst(x, y, [colorOf(victim), '#fff', '#ffcf52'], 26, 230);
      rings.push({ x, y, r: 70, life: 0.5, max: 0.5, c: '255,255,255' });
      if (victim === myId) {
        lastKiller = killer;
        shake = 14;
        sfx('die');
      } else {
        sfx('kill', near(x, y));
      }
      if (killer === myId && victim !== myId) floater(x, y - 34, '+1 🎉', '#ffe135', 28, 1.1);
      break;
    }
    case 'ks':
      banner(`🔥 ${nameOf(ev[1])} is op dreef! (${ev[2]} op rij · bonuspunt!)`);
      sfx('streak');
      break;
    case 'e':
      rings.push({ x: ev[1], y: ev[2], r: ev[3], life: 0.4, max: 0.4, c: '255,160,40' });
      burst(ev[1], ev[2], ['#ff6a2a', '#ffd25a', '#fff'], 22, 260);
      if (Math.hypot(ev[1] - me.x, ev[2] - me.y) < ev[3] + 250) shake = Math.max(shake, 8);
      sfx('boom', near(ev[1], ev[2]));
      break;
    case 'bl':
      burst(ev[1], ev[2], ['#fff', '#ffe135', '#9be7ff'], 6, 120);
      break;
    case 'sh':
      rings.push({ x: ev[2], y: ev[3], r: 40, life: 0.3, max: 0.3, c: '108,196,255' });
      break;
    case 'ds':
      burst(ev[2], ev[3], ['#fff', '#c8f0ff'], 8, 90);
      if (ev[1] === myId) sfx('dash');
      break;
    case 'pp':
      burst(ev[1], ev[2], ['#ffe135', '#fff'], 6, 70);
      sfx('peel', near(ev[1], ev[2]));
      break;
    case 'sl':
      floater(ev[2], ev[3] - 30, '🥴 Oeps!', '#ffe135', 22, 1);
      burst(ev[2], ev[3], ['#ffe135', '#fff', '#ff9bc0'], 12, 120);
      sfx('slip', near(ev[2], ev[3]));
      break;
    case 'tp':
      burst(ev[2], ev[3], ['#9be7ff', '#fff'], 14, 190);
      burst(ev[4], ev[5], ['#e6a4ff', '#fff'], 14, 190);
      if (ev[1] === myId) sfx('tp');
      break;
    case 'u': {
      const [, x, y, kind, w, id] = ev;
      const col = PICK_GLOW[kind === 5 ? 5 : kind];
      burst(x, y, [`rgb(${col})`, '#fff'], 14, 140);
      rings.push({ x, y, r: 60, life: 0.4, max: 0.4, c: col });
      if (kind === 5) floater(x, y - 28, `${weaponOf(w).icon} ${weaponOf(w).name}`, '#fff', 18, 1.3);
      else floater(x, y - 28, PICK_TEXT[kind], `rgb(${col})`, 20, 1);
      if (id === myId) sfx(kind === 5 ? 'weapon' : kind === 1 ? 'star' : 'pickup');
      break;
    }
    case 'ps':
      rings.push({ x: ev[1], y: ev[2], r: 40, life: 0.5, max: 0.5, c: '255,255,255' });
      break;
    case 'cr':
      confetti(ev[1], ev[2], 18, 220);
      sfx('crate', near(ev[1], ev[2]));
      break;
    case 'o':
      burst(ev[1], ev[2], KILL_COLORS[biome], 4, 70);
      break;
    case 'x': {
      const ice = ev[4] === 1;
      rings.push({ x: ev[1], y: ev[2], r: ev[3], life: 0.45, max: 0.45, c: ice ? '120,210,255' : '255,120,40' });
      burst(ev[1], ev[2], ice ? ['#bfe9ff', '#fff', '#8fd3f4'] : ['#ff6a2a', '#ffd25a', '#fff'], 22, 260);
      if (Math.hypot(ev[1] - me.x, ev[2] - me.y) < ev[3] + 250) shake = Math.max(shake, 7);
      sfx(ice ? 'tp' : 'boom', near(ev[1], ev[2]));
      break;
    }
    case 'ev':
      banner(ENV_TEXT[ev[1]] || '⚠️ Let op!');
      sfx('event');
      break;
    case 'cs':
      banner('👑 De Gouden Kroon is er!');
      sfx('crown');
      break;
    case 'cg':
      banner(`👑 ${nameOf(ev[1])} heeft de Gouden Kroon!`);
      sfx('crown', ev[1] === myId ? 1 : 0.6);
      break;
    case 'cp':
      floater(ev[2], ev[3] - 44, '+1 👑', '#ffd43b', 24, 1);
      break;
    case 'cd':
      floater(ev[1], ev[2] - 30, '👑 Kroon valt!', '#ffd43b', 20, 1.2);
      break;
    case 'wo':
      if (ev[1] === myId) {
        floater(me.x, me.y - 40, 'Ammo op!', '#fff', 20, 1);
        sfx('empty');
      }
      break;
    case 'rs':
      burst(ev[2], ev[3], ['#fff', colorOf(ev[1]), '#ffe135'], 16, 170);
      rings.push({ x: ev[2], y: ev[3], r: 70, life: 0.5, max: 0.5, c: '255,255,255' });
      if (ev[1] === myId) sfx('respawn');
      break;
    case 'm':
      lastKiller = 0;
      document.body.style.background = BIOMES[ev[1]].page;
      banner(`${BIOMES[ev[1]].icon} Nieuwe arena: ${BIOMES[ev[1]].name}`);
      break;
    case 'go':
      banner('AF! 🍌');
      sfx('go');
      break;
    case 'win':
      banner(`🏆 ${nameOf(ev[1])} wint!`);
      for (let i = 0; i < 6; i++) confetti(200 + Math.random() * 1200, 650 + Math.random() * 200, 24, 460);
      sfx('win');
      break;
  }
}
