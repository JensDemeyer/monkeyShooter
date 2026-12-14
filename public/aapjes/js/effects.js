'use strict';

/**
 * Effecten: deeltjes, confetti en zwevende teksten (burst, confetti, floater) en handleEvent,
 * dat de events van de server omzet in effecten, banners, geluid en schermschud.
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
function floater(x, y, text, color, size, life = 0.7) {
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
const PICKUP_INFO = [
  { text: 'Hartje!', color: '#ff6b81', sound: 'heal' },
  { text: 'Superster!', color: '#ffd43b', sound: 'star' },
  { text: 'Bananenbom!', color: '#ff9f43', sound: 'boom' },
  { text: 'Ijsvlaag!', color: '#8fd3f4', sound: 'freeze' },
  { text: 'Turbo!', color: '#ffb300', sound: 'pickup' },
];

function handleEvent(ev) {
  switch (ev[0]) {
    case 'h':
      floater(ev[1], ev[2], String(ev[3]), ev[4] ? '#ffb300' : '#fff', ev[4] ? 24 : 16);
      break;
    case 'k':
      if (ev[3] === 8) {
        confetti(ev[1], ev[2], 40);
        floater(ev[1], ev[2] - 30, 'Gouden aap! ✨', '#ffd43b', 22, 1.2);
      } else {
        burst(ev[1], ev[2], KILL_COLORS[biome], 10);
      }
      combo++;
      comboT = 2.2;
      sfx('kill');
      break;
    case 'e':
      rings.push({ x: ev[1], y: ev[2], r: ev[3], life: 0.3, max: 0.3, c: '255,160,40' });
      break;
    case 'p':
      burst(ev[2], ev[3], ['#ffcf52', '#fff4ad'], 8, 120);
      if (ev[1] === myId) { shake = 9; flash = 1; sfx('hurt'); }
      break;
    case 'd':
      burst(ev[2], ev[3], ['#ffcf52', '#fff', '#b6e9a9'], 26, 220);
      if (ev[1] === myId) { shake = 16; sfx('die'); }
      break;
    case 'l':
      rings.push({ x: ev[2], y: ev[3], r: 90, life: 0.7, max: 0.7, c: '255,212,59' });
      floater(ev[2], ev[3] - 34, 'LEVEL UP!', '#ffd43b', 22);
      if (ev[1] === myId) sfx('level');
      break;
    case 'cl': {
      const c = classByN[ev[4]];
      if (!c) break;
      const col = `rgb(${c.color})`;
      burst(ev[2], ev[3], [col, '#fff', '#ffd43b'], 30, 260);
      rings.push({ x: ev[2], y: ev[3], r: 130, life: 0.8, max: 0.8, c: c.color });
      rings.push({ x: ev[2], y: ev[3], r: 70, life: 0.5, max: 0.5, c: '255,255,255' });
      floater(ev[2], ev[3] - 44, `${c.icon} ${c.name}!`, col, 24, 1.6);
      banner(ev[1] === myId ? `${c.icon} Je bent nu ${c.name}!` : `${c.icon} ${nameOf(ev[1])} is nu ${c.name}`);
      if (ev[1] === myId) shake = Math.max(shake, 6);
      sfx('star');
      break;
    }
    case 'hl':
      floater(ev[2], ev[3] - 26, `+${ev[4]}`, '#6ee69a', 18, 0.9);
      burst(ev[2], ev[3], ['#6ee69a', '#fff'], 6, 90);
      if (ev[1] === myId) sfx('heal');
      break;
    case 'u': {
      const info = PICKUP_INFO[ev[3] || 0];
      burst(ev[1], ev[2], [info.color, '#fff'], 14, 140);
      rings.push({ x: ev[1], y: ev[2], r: 70, life: 0.45, max: 0.45, c: '255,255,255' });
      floater(ev[1], ev[2] - 28, info.text, info.color, 22, 1.1);
      if (ev[3] === 3) flash = -1;
      sfx(info.sound);
      break;
    }
    case 'w': {
      const def = ev[3] && cfg.bosses ? cfg.bosses[ev[2]] : null;
      if (def) {
        banner(`⚠️ BAAS: ${def.name}!`);
        shake = 10;
        sfx('boss');
      } else {
        banner(`GOLF ${ev[1]}`);
        sfx('wave');
      }
      break;
    }
    case 'c':
      banner('Hoera! Golf gehaald! 🍌');
      for (let i = 0; i < 5; i++) confetti(200 + Math.random() * 1200, 700 + Math.random() * 150, 22, 420);
      sfx('pickup');
      break;
    case 'ds':
      burst(ev[2], ev[3], ['#fff', '#c8f0ff'], 8, 90);
      if (ev[1] === myId) sfx('dash');
      break;
    case 'x': {
      const ice = ev[4] === 1;
      rings.push({ x: ev[1], y: ev[2], r: ev[3], life: 0.45, max: 0.45, c: ice ? '120,210,255' : '255,120,40' });
      burst(ev[1], ev[2], ice ? ['#bfe9ff', '#fff', '#8fd3f4'] : ['#ff6a2a', '#ffd25a', '#fff'], 22, 260);
      if (Math.hypot(ev[1] - me.x, ev[2] - me.y) < ev[3] + 260) shake = Math.max(shake, 7);
      sfx(ice ? 'freeze' : 'boom');
      break;
    }
    case 'bp': {
      const def = cfg.bosses && cfg.bosses[ev[2]];
      if (def) banner(ev[1] === 2 ? `${def.name} wordt boos! 😠` : `${def.name} is HELEMAAL boos! 🔥`);
      shake = 14;
      sfx('boss');
      break;
    }
    case 'bk':
      banner('BAAS VERSLAGEN! 🎉');
      confetti(ev[1], ev[2], 90, 520);
      rings.push({ x: ev[1], y: ev[2], r: 220, life: 0.8, max: 0.8, c: '255,212,59' });
      shake = 16;
      sfx('win');
      break;
    case 'r':
      burst(ev[2], ev[3], ['#ff6b81', '#ffd1d9', '#fff'], 18, 150);
      floater(ev[2], ev[3] - 30, 'Gered! 💖', '#ff6b81', 22, 1.2);
      rings.push({ x: ev[2], y: ev[3], r: 80, life: 0.6, max: 0.6, c: '255,107,129' });
      sfx('revive');
      break;
    case 'cr':
      confetti(ev[1], ev[2], 18, 220);
      sfx('crate');
      break;
    case 'o':
      burst(ev[1], ev[2], KILL_COLORS[biome], 4, 70);
      break;
    case 'tp':
      burst(ev[1], ev[2], ['#c58bff', '#fff'], 16, 200);
      burst(ev[3], ev[4], ['#c58bff', '#fff'], 16, 200);
      sfx('tp');
      break;
    case 'sm':
      rings.push({ x: ev[1], y: ev[2], r: 120, life: 0.5, max: 0.5, c: '200,120,255' });
      burst(ev[1], ev[2], ['#c58bff', '#fff'], 14, 160);
      break;
    case 'bo':
      bombFlash = 1;
      rings.push({ x: ev[1], y: ev[2], r: 420, life: 0.6, max: 0.6, c: '255,200,80' });
      shake = Math.max(shake, 10);
      break;
    case 'gx':
      floater(ev[1], ev[2], 'Weg! 💨', '#fff', 20, 1);
      burst(ev[1], ev[2], ['#ffe135', '#fff'], 10, 120);
      break;
  }
}
