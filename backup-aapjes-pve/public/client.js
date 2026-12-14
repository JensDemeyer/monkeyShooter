'use strict';

const $ = (id) => document.getElementById(id);
const canvas = $('c');
const ctx = canvas.getContext('2d');
const INTERP_MS = 90;

let ws = null;
let cfg = null;
let myId = null;
let joined = false;
let snaps = [];
let offset = null;
let bg = null;
const roster = new Map();
const keys = {};
let firing = false;
let touchFiring = false;
const touchMove = { dx: 0, dy: 0, active: false };
let biome = 0;
let mapV = -1;
let mapAt = 0;
const mapData = { obs: [], zones: [] };
let ambient = [];
let combo = 0;
let comboT = 0;
let joinedAt = 0;
let dashQueued = false;
let bombFlash = 0;
const pointer = { cx: 0, cy: 0 };
const view = { s: 1, ox: 0, oy: 0, dpr: 1 };
const me = {
  x: 0, y: 0, alive: false, init: false, speed: 220, ang: 0, ups: {}, choices: [], pending: 0, stats: null,
  dashT: 0, ddx: 0, ddy: 0, dashLock: 0, dashPct: 100, flags: 0, dashCd: 2.6,
};

const parts = [];
const floaters = [];
const rings = [];
let shake = 0;
let flash = 0;
let lastFrame = performance.now();
let lastHud = 0;

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const lerp = (a, b, t) => a + (b - a) * t;
function lerpAngle(a, b, t) {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
}
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/* ---------- geluid ---------- */
let actx = null;
let muted = false;
const lastSfx = {};
function unlockAudio() {
  if (!actx) {
    try {
      actx = new (window.AudioContext || window.webkitAudioContext)();
    } catch (e) { /* geen audio */ }
  }
  if (actx && actx.state === 'suspended') actx.resume();
}
function tone(freq, dur, type, vol, slideTo) {
  if (!actx || muted) return;
  const t = actx.currentTime;
  const o = actx.createOscillator();
  const g = actx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g).connect(actx.destination);
  o.start(t);
  o.stop(t + dur);
}
function sfx(name) {
  const now = performance.now();
  const gap = name === 'kill' ? 45 : name === 'shoot' ? 90 : name === 'dash' ? 120 : 150;
  if (now - (lastSfx[name] || 0) < gap) return;
  lastSfx[name] = now;
  if (name === 'shoot') tone(520, 0.06, 'square', 0.015, 260);
  else if (name === 'kill') tone(300 + Math.random() * 120, 0.09, 'triangle', 0.05, 120);
  else if (name === 'hurt') tone(160, 0.2, 'sawtooth', 0.08, 70);
  else if (name === 'die') tone(220, 0.6, 'sawtooth', 0.1, 40);
  else if (name === 'level') { tone(520, 0.12, 'square', 0.06); setTimeout(() => tone(780, 0.2, 'square', 0.06), 110); }
  else if (name === 'heal') tone(660, 0.18, 'sine', 0.07, 990);
  else if (name === 'wave') tone(180, 0.5, 'square', 0.06, 360);
  else if (name === 'dash') tone(320, 0.16, 'sine', 0.06, 1100);
  else if (name === 'boom') { tone(150, 0.4, 'sawtooth', 0.09, 38); tone(90, 0.45, 'square', 0.05, 30); }
  else if (name === 'boss') { tone(110, 0.9, 'sawtooth', 0.09, 80); setTimeout(() => tone(82, 1.0, 'sawtooth', 0.09, 60), 350); }
  else if (name === 'pickup') { tone(880, 0.1, 'sine', 0.07, 1320); setTimeout(() => tone(1320, 0.14, 'sine', 0.06), 80); }
  else if (name === 'star') [523, 659, 784, 1047].forEach((f, i) => setTimeout(() => tone(f, 0.14, 'triangle', 0.07), i * 70));
  else if (name === 'freeze') tone(1400, 0.5, 'triangle', 0.06, 380);
  else if (name === 'crate') { tone(700, 0.08, 'square', 0.05, 350); setTimeout(() => tone(980, 0.1, 'square', 0.04, 500), 60); }
  else if (name === 'tp') tone(300, 0.35, 'sine', 0.07, 1600);
  else if (name === 'win') [523, 659, 784, 1047, 784, 1047, 1319].forEach((f, i) => setTimeout(() => tone(f, 0.2, 'square', 0.06), i * 110));
  else if (name === 'revive') [440, 554, 659, 880].forEach((f, i) => setTimeout(() => tone(f, 0.15, 'sine', 0.07), i * 80));
}

function toneAt(time, freq, dur, type, vol) {
  const o = actx.createOscillator();
  const g = actx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, time);
  g.gain.setValueAtTime(0.0001, time);
  g.gain.linearRampToValueAtTime(vol, time + 0.02);
  g.gain.exponentialRampToValueAtTime(0.0001, time + dur);
  o.connect(g).connect(actx.destination);
  o.start(time);
  o.stop(time + dur + 0.05);
}

/* Vrolijke achtergrondmuziek: per wereld een eigen grondtoon, bij een baas sneller en spannender (N = aan/uit). */
const MUSIC_SCALES = [[0, 2, 4, 7, 9], [0, 2, 4, 7, 9], [0, 2, 4, 7, 9], [0, 3, 5, 7, 10], [0, 2, 4, 7, 9], [0, 3, 5, 7, 10]];
const MUSIC_ROOTS = [196, 220, 262, 147, 233, 175];
const MELODY = [[0, 2, 4, 2, 5, 4, 2, 0], [0, 0, 2, 4, 3, 2, 1, 0], [4, 5, 4, 2, 3, 2, 0, 2], [0, 2, 4, 5, 7, 5, 4, 2]];
let musicOn = true;
let musicBoss = false;
let musicNext = 0;
let musicStep = 0;
function musicTick() {
  if (!actx || muted || !musicOn || !joined) return;
  const now = actx.currentTime;
  if (musicNext < now) musicNext = now + 0.05;
  const stepLen = 60 / (musicBoss ? 150 : 108) / 2;
  while (musicNext < now + 0.35) {
    const sc = MUSIC_SCALES[musicBoss ? 3 : biome];
    const root = MUSIC_ROOTS[biome];
    const hz = (deg, oct) => root * Math.pow(2, (sc[((deg % 5) + 5) % 5] + 12 * (oct + Math.floor(deg / 5))) / 12);
    if (musicStep % 4 === 0) toneAt(musicNext, hz(musicStep % 8 === 0 ? 0 : 3, -1), stepLen * 3.4, 'triangle', 0.05);
    const bar = Math.floor(musicStep / 8) % MELODY.length;
    const deg = MELODY[bar][musicStep % 8];
    if (deg >= 0 && (musicStep % 2 === 0 || Math.random() < 0.6)) {
      toneAt(musicNext, hz(deg, 0), stepLen * 1.6, musicBoss ? 'square' : 'triangle', musicBoss ? 0.02 : 0.03);
    }
    musicNext += stepLen;
    musicStep++;
  }
}
setInterval(musicTick, 100);

function setMuted(v) {
  muted = v;
  $('sndBtn').textContent = muted ? '🔇' : '🔊';
}

/* ---------- verbinding ---------- */
function connect() {
  ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}`);
  ws.onmessage = (e) => handle(JSON.parse(e.data));
  ws.onclose = () => {
    joined = false;
    myId = null;
    snaps = [];
    $('over').classList.add('hidden');
    $('join').classList.remove('hidden');
    $('joinBtn').disabled = true;
    $('joinBtn').textContent = 'Verbinden…';
    $('status').textContent = 'Verbinding verbroken, opnieuw proberen…';
    setTimeout(connect, 1500);
  };
}

function handle(msg) {
  switch (msg.t) {
    case 'hello':
      $('urls').innerHTML = msg.urls.map((u) => `<div>${esc(u)}</div>`).join('') || 'http://localhost:3000';
      setRoster(msg.players, msg.max);
      $('joinBtn').disabled = false;
      $('joinBtn').textContent = 'Meedoen!';
      $('status').textContent = '';
      break;
    case 'roster':
      setRoster(msg.players, msg.max);
      break;
    case 'full':
      $('status').textContent = `Server is vol (${msg.max}/${msg.max}). Wacht tot iemand weggaat.`;
      $('joinBtn').disabled = false;
      break;
    case 'welcome':
      cfg = msg;
      myId = msg.id;
      joined = true;
      joinedAt = performance.now();
      snaps = [];
      offset = null;
      me.init = false;
      me.dashT = 0;
      combo = 0;
      makeBg();
      $('join').classList.add('hidden');
      break;
    case 'map':
      onMap(msg);
      break;
    case 'me':
      onMe(msg);
      break;
    case 's':
      onSnap(msg);
      break;
    case 'pong':
      $('ping').textContent = `${Math.round(performance.now() - msg.ts)} ms`;
      break;
  }
}

function setRoster(players, max) {
  roster.clear();
  for (const p of players) roster.set(p.id, p);
  $('roster').innerHTML =
    players.map((p) => `<span class="chip" style="background:${p.color}">${esc(p.name)}</span>`).join('') ||
    '<span class="small">Nog niemand binnen</span>';
  $('joinBtn').title = `${players.length}/${max} spelers`;
}

function onMe(m) {
  me.ups = m.ups;
  me.pending = m.pending;
  me.speed = m.speed;
  me.stats = m.stats;
  if (m.dashCd) me.dashCd = m.dashCd;
  const same = me.choices.join() === m.choices.join();
  me.choices = m.choices;
  renderUps();
  if (!same) renderCards();
}

function onMap(m) {
  if (m.v === mapV) return;
  mapV = m.v;
  mapData.obs = m.obs;
  mapData.zones = m.zones;
  mapAt = performance.now();
  if (m.biome !== biome || !bg) {
    biome = m.biome;
    if (cfg) makeBg();
  }
}

function onSnap(s) {
  const now = performance.now();
  const off = now - s.ts;
  offset = offset === null || off < offset ? off : offset + (off - offset) * 0.02;
  s.pm = new Map(s.p.map((r) => [r[0], r]));
  s.mm = new Map(s.m.map((r) => [r[0], r]));
  s.bm = new Map(s.b.map((r) => [r[0], r]));
  s.evDone = false;
  snaps.push(s);
}

/* ---------- HUD ---------- */
function renderCards() {
  const box = $('cards');
  box.innerHTML = '';
  me.choices.forEach((id, i) => {
    const def = cfg.upgrades.find((u) => u.id === id);
    if (!def) return;
    const lvl = me.ups[id] || 0;
    const el = document.createElement('button');
    el.className = 'card';
    el.innerHTML = `<div class="ic">${def.icon}</div><b>${esc(def.name)}</b><span>${esc(def.desc)}</span><em><kbd>${i + 1}</kbd>Lv ${lvl} → ${lvl + 1}</em>`;
    el.addEventListener('mousedown', (e) => e.stopPropagation());
    el.addEventListener('click', () => pick(id));
    box.appendChild(el);
  });
}

function pick(id) {
  if (ws && ws.readyState === 1) ws.send(JSON.stringify({ t: 'pick', id }));
}

function renderUps() {
  if (!cfg) return;
  $('ups').innerHTML = cfg.upgrades
    .filter((u) => me.ups[u.id])
    .map((u) => `<span class="u" title="${esc(u.name)}">${u.icon} ${me.ups[u.id]}</span>`)
    .join('');
  const st = me.stats;
  if (st) {
    $('stats').textContent = `Schade ${st.damage} · ${st.fireRate}/s · ${st.bullets}× · tempo ${st.speed}`;
  }
}

let lastTeam = '';
let lastTop = '';
function updateHud(s) {
  const B = BIOMES[biome];
  const boss = s.m.find((r) => r[1] === 4);
  musicBoss = !!boss;
  let main;
  let sub = '';
  if (s.ph === 'break') {
    main = `Golf ${s.w + 1} begint over ${s.tm}s`;
    sub = s.w > 0 ? `Goed gedaan! Straks naar: ${B.icon} ${B.name}` : `${B.icon} ${B.name} · maak je klaar!`;
    if ((s.w + 1) % 5 === 0) sub = `⚠️ Straks een GROTE BAAS! · ${B.icon} ${B.name}`;
  } else if (s.ph === 'wave') {
    main = `${B.icon} Golf ${s.w}`;
    sub = boss ? '⚠️ BAASGEVECHT! Ontwijk de rode cirkels!' : `🐒 Nog ${s.left} aapjes op bezoek`;
  } else {
    main = 'Jungle-pauze!';
  }
  const top = `${main}<small>${sub} · record: golf ${s.best}</small>`;
  if (top !== lastTop) {
    $('top').innerHTML = top;
    lastTop = top;
  }

  const bossBox = $('boss');
  if (boss && cfg.bosses && cfg.bosses[boss[7]]) {
    const def = cfg.bosses[boss[7]];
    bossBox.style.display = 'block';
    $('bossName').textContent = `${def.hat} ${def.name}`;
    $('bossBar').style.width = `${boss[4]}%`;
    $('bossBar').style.background = `rgb(${def.color})`;
  } else {
    bossBox.style.display = 'none';
  }

  const team = s.p
    .map((r) => {
      const info = roster.get(r[0]) || { name: '?', color: '#fff' };
      const pct = r[5] ? Math.round((r[4] / r[5]) * 100) : 0;
      return `<div class="tp ${r[6] ? '' : 'dead'}"><div class="nm"><span style="color:${info.color}">${esc(info.name)}${r[0] === myId ? ' (jij)' : ''}</span><span>${r[6] ? '' : '💀 '}Lv ${r[8]} · ${r[12]} 🐒</span></div><div class="bar hp"><i style="width:${pct}%"></i></div></div>`;
    })
    .join('');
  if (team !== lastTeam) {
    $('team').innerHTML = team;
    lastTeam = team;
  }

  const mine = s.pm.get(myId);
  if (mine) {
    $('lvl').textContent = `Level ${mine[8]}`;
    $('hptxt').textContent = `${mine[4]} / ${mine[5]} HP`;
    $('hpbar').style.width = `${clamp((mine[4] / mine[5]) * 100, 0, 100)}%`;
    $('xpbar').style.width = `${clamp((mine[9] / mine[10]) * 100, 0, 100)}%`;
    $('dead').style.display = !mine[6] && s.ph === 'wave' ? 'block' : 'none';
    const pend = $('pend');
    pend.style.display = mine[11] > 0 ? 'block' : 'none';
    pend.textContent = mine[11] > 1 ? `${mine[11]} cadeautjes kiezen! (1 / 2 / 3)` : 'Kies een cadeautje! (1 / 2 / 3)';
    if (mine[11] === 0 && me.choices.length) {
      me.choices = [];
      $('cards').innerHTML = '';
    }

    const buffs = [];
    if (mine[17] > 0) buffs.push(`<span class="u">⭐ Superster ${Math.ceil(mine[17] / 10)}s</span>`);
    if (mine[18] > 0) buffs.push(`<span class="u">⚡ Turbo ${Math.ceil(mine[18] / 10)}s</span>`);
    if (s.fz > 0) buffs.push(`<span class="u">❄️ Aapjes bevroren ${Math.ceil(s.fz)}s</span>`);
    if (mine[14] & 8) buffs.push('<span class="u">🥶 Vertraagd</span>');
    const buffHtml = buffs.join('');
    if ($('buffs').innerHTML !== buffHtml) $('buffs').innerHTML = buffHtml;

    $('dashbar').style.width = `${mine[15]}%`;
    $('dashwrap').classList.toggle('ready', mine[15] >= 100);
    $('dashBtn').classList.toggle('cool', mine[15] < 100);

    const fallen = s.ph === 'wave' && mine[6] ? s.p.find((r) => !r[6]) : null;
    const hint = $('hint');
    if (fallen) {
      hint.style.display = 'block';
      hint.textContent = `💖 Ren naar ${(roster.get(fallen[0]) || { name: 'je maatje' }).name} om te redden!`;
    } else {
      hint.style.display = 'none';
    }
  }

  const over = s.ph === 'over';
  $('over').classList.toggle('hidden', !over);
  if (over) {
    $('overInfo').textContent = `Wat hebben jullie goed samengewerkt! Jullie haalden golf ${s.w} (record: golf ${s.best}).`;
    $('overTable').innerHTML =
      '<tr><th>Speler</th><th>Level</th><th>Vriendjes</th><th>Punten</th></tr>' +
      [...s.p]
        .sort((a, b) => b[12] - a[12])
        .map((r) => `<tr><td>${esc((roster.get(r[0]) || { name: '?' }).name)}</td><td>${r[8]}</td><td>${r[12]}</td><td>${r[13]}</td></tr>`)
        .join('');
    $('overTimer').textContent = `Nieuw spel over ${s.tm}s…`;
  }
}

function banner(text) {
  const b = $('banner');
  b.textContent = text;
  b.classList.remove('show');
  void b.offsetWidth;
  b.classList.add('show');
}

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

/* ---------- tekenen ---------- */
function makeBg() {
  const { w, h } = cfg.world;
  bg = paintBackground(biome, w, h);
  ambient = makeAmbient(w, h);
  document.body.style.background = BIOMES[biome].page;
}

function zoneSlow(x, y) {
  for (const z of mapData.zones) {
    if (z[0] === 0 && (x - z[1]) ** 2 + (y - z[2]) ** 2 < z[3] * z[3]) return cfg.world.mud;
  }
  return 1;
}

// Dezelfde botsing als op de server, zodat je niet door bomen en rotsen heen kunt lopen.
function pushOutLocal(o, r, latest) {
  const push = (ox, oy, or) => {
    const dx = o.x - ox;
    const dy = o.y - oy;
    const min = r + or;
    const d2 = dx * dx + dy * dy;
    if (d2 >= min * min) return;
    const d = Math.sqrt(d2) || 0.01;
    o.x = ox + (dx / d) * min;
    o.y = oy + (dy / d) * min;
  };
  for (const ob of mapData.obs) push(ob[1], ob[2], ob[3]);
  for (const c of latest.c || []) push(c[1], c[2], c[3]);
  o.x = clamp(o.x, r, cfg.world.w - r);
  o.y = clamp(o.y, r, cfg.world.h - r);
}

function queueDash() {
  if (!joined || !me.alive) return;
  dashQueued = true;
  dashSend = true;
}

function resize() {
  const dpr = window.devicePixelRatio || 1;
  const cw = Math.floor(innerWidth * dpr);
  const ch = Math.floor(innerHeight * dpr);
  if (canvas.width !== cw || canvas.height !== ch) {
    canvas.width = cw;
    canvas.height = ch;
  }
  const W = cfg ? cfg.world.w : 1600;
  const H = cfg ? cfg.world.h : 900;
  view.dpr = dpr;
  view.s = Math.min(innerWidth / W, innerHeight / H);
  view.ox = (innerWidth - W * view.s) / 2;
  view.oy = (innerHeight - H * view.s) / 2;
}

function toWorld(cx, cy) {
  return { x: (cx - view.ox) / view.s, y: (cy - view.oy) / view.s };
}

function getMove() {
  const dx = (keys.d || keys.arrowright ? 1 : 0) - (keys.a || keys.arrowleft ? 1 : 0) + touchMove.dx;
  const dy = (keys.s || keys.arrowdown ? 1 : 0) - (keys.w || keys.arrowup ? 1 : 0) + touchMove.dy;
  return { dx, dy };
}

function aimAtNearest(latest) {
  const monkeys = latest && latest.m;
  if (!monkeys || !monkeys.length) return null;
  let target = monkeys[0];
  let best = Infinity;
  for (const monkey of monkeys) {
    const distance = (monkey[2] - me.x) ** 2 + (monkey[3] - me.y) ** 2;
    if (distance < best) {
      best = distance;
      target = monkey;
    }
  }
  return Math.atan2(target[3] - me.y, target[2] - me.x);
}

function updateLocal(dt, latest) {
  const row = latest.pm.get(myId);
  if (!row) return;
  const sx = row[1];
  const sy = row[2];
  if (!row[6]) {
    me.x = sx;
    me.y = sy;
    me.alive = false;
    return;
  }
  if (!me.alive || !me.init) {
    me.x = sx;
    me.y = sy;
    me.alive = true;
    me.init = true;
  }
  const pr = cfg.world.pr;
  const nowMs = performance.now();
  me.flags = row[14] || 0;
  if (nowMs > me.dashLock) me.dashPct = row[15];
  // Rollen voorspellen we zelf met dezelfde regels als de server, zodat het meteen reageert.
  if (dashQueued) {
    dashQueued = false;
    if (me.dashT <= 0 && me.dashPct >= 100) {
      const m = getMove();
      const l = Math.hypot(m.dx, m.dy);
      me.ddx = l > 0.1 ? m.dx / l : Math.cos(me.ang);
      me.ddy = l > 0.1 ? m.dy / l : Math.sin(me.ang);
      me.dashT = cfg.world.dashTime;
      me.dashLock = nowMs + 450;
      me.dashPct = 0;
    }
  }
  let vx;
  let vy;
  if (me.dashT > 0) {
    me.dashT -= dt;
    vx = me.ddx * cfg.world.dashSpeed;
    vy = me.ddy * cfg.world.dashSpeed;
  } else {
    let { dx, dy } = getMove();
    const len = Math.hypot(dx, dy);
    if (len > 1) { dx /= len; dy /= len; }
    const sp = me.speed * zoneSlow(me.x, me.y) * (me.flags & 8 ? 0.6 : 1);
    vx = dx * sp;
    vy = dy * sp;
  }
  me.x = clamp(me.x + vx * dt, pr, cfg.world.w - pr);
  me.y = clamp(me.y + vy * dt, pr, cfg.world.h - pr);
  pushOutLocal(me, pr, latest);
  const ex = sx - me.x;
  const ey = sy - me.y;
  const e = Math.hypot(ex, ey);
  if (e > 150) { me.x = sx; me.y = sy; }
  else if (e > 30 && me.dashT <= 0) {
    const k = Math.min(1, dt * 5);
    me.x += ex * k;
    me.y += ey * k;
  }
  if (touchFiring) {
    const angle = aimAtNearest(latest);
    if (angle !== null) me.ang = angle;
  } else if (!touchMove.active) {
    const w = toWorld(pointer.cx, pointer.cy);
    me.ang = Math.atan2(w.y - me.y, w.x - me.x);
  }
}

function hpBar(x, y, w, pct, color) {
  ctx.fillStyle = '#0008';
  ctx.fillRect(x - w / 2, y, w, 5);
  ctx.fillStyle = color;
  ctx.fillRect(x - w / 2, y, w * clamp(pct, 0, 1), 5);
}

function drawMonkey(r, x, y, t) {
  const kind = r[1];
  const type = cfg.mtypes[kind];
  const flags = r[6] || 0;
  const isBoss = kind === 4;
  const def = isBoss && cfg.bosses ? cfg.bosses[r[7] % cfg.bosses.length] : null;
  const hue = def ? def.hue : kind === 8 ? 0 : BIOMES[biome].hue;
  const emoji = def ? def.emoji : type.emoji;
  const size = type.r * (isBoss ? 2.7 : 2.5);
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = 'rgba(0,0,0,.18)';
  ctx.beginPath();
  ctx.ellipse(0, type.r * 0.8, type.r * 0.9, type.r * 0.35, 0, 0, Math.PI * 2);
  ctx.fill();
  if (def) {
    const glow = r[5] === 1 ? 0.5 + 0.3 * Math.sin(t * 0.04) : r[5] === 2 ? 0.55 : r[5] === 3 ? 0.4 + 0.2 * Math.sin(t * 0.02) : 0.2;
    const grad = ctx.createRadialGradient(0, 0, type.r * 0.5, 0, 0, type.r + 28);
    grad.addColorStop(0, `rgba(${def.color},${glow})`);
    grad.addColorStop(1, `rgba(${def.color},0)`);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, 0, type.r + 28, 0, Math.PI * 2);
    ctx.fill();
  } else if (kind === 8) {
    const grad = ctx.createRadialGradient(0, 0, 4, 0, 0, 38);
    grad.addColorStop(0, 'rgba(255,225,53,.75)');
    grad.addColorStop(1, 'rgba(255,225,53,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, 0, 38, 0, Math.PI * 2);
    ctx.fill();
  } else if (kind === 7 && flags & 4) {
    ctx.fillStyle = Math.floor(t / 90) % 2 ? 'rgba(255,60,60,.5)' : 'rgba(255,200,60,.4)';
    ctx.beginPath();
    ctx.arc(0, 0, type.r + 10, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.translate(0, -Math.abs(Math.sin(t * 0.008 + r[0])) * (isBoss ? 2 : 3));
  ctx.rotate(Math.sin(t * 0.012 + r[0]) * 0.12);
  ctx.drawImage(sprite(emoji, hue), -size / 2, -size / 2, size, size);
  if (def) ctx.drawImage(sprite(def.hat), -size * 0.3, -size * 0.92, size * 0.6, size * 0.6);
  else if (kind === 7) ctx.drawImage(sprite('💣'), -size * 0.15, -size * 0.85, size * 0.45, size * 0.45);
  else if (kind === 8) {
    ctx.drawImage(sprite('✨'), -size * 0.55 + Math.sin(t * 0.01) * 4, -size * 0.7, size * 0.5, size * 0.5);
    ctx.drawImage(sprite('👑'), -size * 0.28, -size * 0.8, size * 0.56, size * 0.56);
  }
  ctx.restore();
  if (flags & 2) {
    ctx.fillStyle = 'rgba(150,220,255,.4)';
    ctx.strokeStyle = 'rgba(255,255,255,.85)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(x, y, type.r + 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  if (flags & 1) ctx.drawImage(sprite('🔥'), x - 9, y - type.r - 24 + Math.sin(t * 0.02) * 2, 18, 18);
  if (def && r[5] === 1) ctx.drawImage(sprite('❗'), x - 15, y - type.r - 62, 30, 30);
  if (r[4] < 100 && !isBoss) hpBar(x, y - type.r - 10, Math.max(24, type.r * 1.6), r[4] / 100, '#7be36b');
}

function drawPlayer(row, x, y, ang, t) {
  const info = roster.get(row[0]) || { name: '?', color: '#fff' };
  const pr = cfg.world.pr;
  const flags = row[14] || 0;
  const star = flags & 2;
  if (!row[6]) {
    const bob = Math.sin(t * 0.004 + row[0]) * 4;
    if (row[16] > 0 || Math.floor(t / 600) % 2) {
      ctx.strokeStyle = 'rgba(255,107,129,.6)';
      ctx.lineWidth = 3;
      ctx.setLineDash([8, 8]);
      ctx.beginPath();
      ctx.arc(x, y, 70, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.save();
    ctx.globalAlpha = 0.65;
    ctx.drawImage(sprite('👻'), x - 24, y - 28 + bob, 48, 48);
    ctx.restore();
    if (row[16] > 0) {
      ctx.strokeStyle = '#ff6b81';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.arc(x, y + bob - 4, 32, -Math.PI / 2, -Math.PI / 2 + (row[16] / 100) * Math.PI * 2);
      ctx.stroke();
    }
    ctx.fillStyle = '#fff';
    ctx.strokeStyle = '#000b';
    ctx.lineWidth = 3;
    ctx.font = '700 14px "Trebuchet MS", "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.strokeText(info.name, x, y - 38);
    ctx.fillText(info.name, x, y - 38);
    return;
  }
  ctx.save();
  if (row[7] && !star && Math.floor(t / 70) % 2) ctx.globalAlpha = 0.45;
  ctx.fillStyle = '#0004';
  ctx.beginPath();
  ctx.ellipse(x, y + pr - 2, pr, pr * 0.45, 0, 0, Math.PI * 2);
  ctx.fill();
  if (star) {
    ctx.lineWidth = 5;
    for (let i = 0; i < 8; i++) {
      ctx.strokeStyle = `hsl(${(i * 45 + t * 0.3) % 360},95%,60%)`;
      ctx.beginPath();
      ctx.arc(x, y, pr + 9, (i * Math.PI) / 4 + t * 0.004, (i * Math.PI) / 4 + t * 0.004 + 0.7);
      ctx.stroke();
    }
  }
  if (flags & 4) {
    ctx.fillStyle = `rgba(255,170,40,${0.25 + 0.12 * Math.sin(t * 0.03)})`;
    ctx.beginPath();
    ctx.arc(x, y, pr + 8, 0, Math.PI * 2);
    ctx.fill();
  }
  if (flags & 1 && parts.length < 880) parts.push({ x, y, vx: 0, vy: 0, life: 0.25, max: 0.25, c: info.color, s: pr * 1.7, gr: 0, round: true });
  ctx.translate(x, y);
  // oortjes
  ctx.fillStyle = info.color;
  ctx.strokeStyle = '#000a';
  ctx.lineWidth = 2.5;
  for (const s of [-1, 1]) {
    const a = ang + Math.PI + s * 0.95;
    ctx.beginPath();
    ctx.arc(Math.cos(a) * pr * 0.95, Math.sin(a) * pr * 0.95, pr * 0.42, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#ffd9d0';
    ctx.beginPath();
    ctx.arc(Math.cos(a) * pr * 0.95, Math.sin(a) * pr * 0.95, pr * 0.22, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = info.color;
  }
  ctx.rotate(ang);
  ctx.fillStyle = '#69984a';
  ctx.beginPath();
  ctx.ellipse(20, 0, 15, 8, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffe135';
  ctx.beginPath();
  ctx.ellipse(32, 0, 8, 4, -0.25, 0, Math.PI * 2);
  ctx.fill();
  ctx.rotate(-ang);
  const body = ctx.createRadialGradient(-pr * 0.35, -pr * 0.4, 2, 0, 0, pr * 1.1);
  body.addColorStop(0, '#fff');
  body.addColorStop(0.35, info.color);
  body.addColorStop(1, info.color);
  ctx.fillStyle = body;
  ctx.strokeStyle = row[0] === myId ? '#fff' : '#000a';
  ctx.lineWidth = row[0] === myId ? 4 : 3;
  ctx.beginPath();
  ctx.arc(0, 0, pr, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  const ex = Math.cos(ang) * 5;
  const ey = Math.sin(ang) * 5;
  ctx.fillStyle = '#fff';
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.arc(ex - Math.sin(ang) * 6 * s, ey + Math.cos(ang) * 6 * s, 4.5, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = '#111';
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.arc(ex * 1.5 - Math.sin(ang) * 6 * s, ey * 1.5 + Math.cos(ang) * 6 * s, 2, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = 'rgba(255,120,140,.55)';
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.arc(ex * 1.2 - Math.sin(ang) * 11 * s, ey * 1.2 + Math.cos(ang) * 11 * s + Math.sin(ang) * 3, 3, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
  ctx.fillStyle = '#fff';
  ctx.font = '700 14px "Trebuchet MS", "Segoe UI", sans-serif';
  ctx.textAlign = 'center';
  ctx.strokeStyle = '#000b';
  ctx.lineWidth = 3;
  ctx.strokeText(info.name, x, y - pr - 14);
  ctx.fillText(info.name, x, y - pr - 14);
  hpBar(x, y - pr - 9, 38, row[4] / row[5], '#ff7770');
  if (row[0] === myId && performance.now() - joinedAt < 9000) {
    const bob = Math.sin(t * 0.008) * 4;
    ctx.fillStyle = '#fff4ad';
    ctx.strokeStyle = '#497c43';
    ctx.lineWidth = 3;
    ctx.font = '900 16px "Trebuchet MS", "Segoe UI", sans-serif';
    ctx.strokeText('▼ JIJ', x, y - pr - 32 + bob);
    ctx.fillText('▼ JIJ', x, y - pr - 32 + bob);
  }
}

const easeOutBack = (x) => 1 + 2.70158 * Math.pow(x - 1, 3) + 1.70158 * Math.pow(x - 1, 2);
const PICKUP_SPRITES = ['❤️', '⭐', '💣', '❄️', '⚡'];
const PICKUP_GLOW = ['255,107,129', '255,212,59', '255,160,60', '140,210,255', '255,200,60'];

function drawWorld(a, b, alpha, t, dt) {
  const { w, h } = cfg.world;
  ctx.drawImage(bg, 0, 0);

  const src = b || a;
  for (const z of mapData.zones) drawZone(ctx, z, biome, t);
  for (const hz of src.hz || []) drawHazard(ctx, hz, t);

  for (const k of src.k) {
    const kind = k[3] || 0;
    const bob = Math.sin(t * 0.006 + k[0]) * 3;
    const pulse = 1 + 0.08 * Math.sin(t * 0.01 + k[0]);
    const glow = ctx.createRadialGradient(k[1], k[2], 2, k[1], k[2], 28);
    glow.addColorStop(0, `rgba(${PICKUP_GLOW[kind]},.65)`);
    glow.addColorStop(1, `rgba(${PICKUP_GLOW[kind]},0)`);
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(k[1], k[2], 28, 0, Math.PI * 2);
    ctx.fill();
    ctx.drawImage(sprite(PICKUP_SPRITES[kind]), k[1] - 17 * pulse, k[2] - 17 * pulse + bob, 34 * pulse, 34 * pulse);
  }

  // Alles wat op de grond staat wordt op diepte gesorteerd: wie lager staat, staat voor.
  const pop = clamp((t - mapAt) / 450, 0, 1);
  const popScale = pop < 1 ? easeOutBack(pop) : 1;
  const items = [];
  for (const o of mapData.obs) items.push({ y: o[2] + o[3] * 0.6, o });
  for (const c of src.c || []) items.push({ y: c[2] + c[3], c });
  for (const r of src.m) {
    let x = r[2];
    let y = r[3];
    const o = b && a.mm.get(r[0]);
    if (o) { x = lerp(o[2], r[2], alpha); y = lerp(o[3], r[3], alpha); }
    items.push({ y: y + cfg.mtypes[r[1]].r * 0.5, m: r, x, y });
  }
  for (const r of src.p) {
    if (r[0] === myId) {
      items.push({ y: me.y + 10, p: r, x: me.x, y0: me.y, ang: me.ang });
      continue;
    }
    let x = r[1];
    let y = r[2];
    let ang = r[3];
    const o = b && a.pm.get(r[0]);
    if (o) {
      x = lerp(o[1], r[1], alpha);
      y = lerp(o[2], r[2], alpha);
      ang = lerpAngle(o[3], r[3], alpha);
    }
    items.push({ y: y + 10, p: r, x, y0: y, ang });
  }
  items.sort((p, q) => p.y - q.y);
  for (const it of items) {
    if (it.o) drawObstacle(ctx, it.o, biome, t, popScale);
    else if (it.c) drawCrate(ctx, it.c, biome, t);
    else if (it.m) drawMonkey(it.m, it.x, it.y, t);
    else drawPlayer(it.p, it.x, it.y0, it.ang, t);
  }

  for (const e of src.e) drawEBullet(ctx, e, t);

  for (const r of src.b) {
    let x = r[1];
    let y = r[2];
    const o = b && a.bm.get(r[0]);
    if (o) { x = lerp(o[1], r[1], alpha); y = lerp(o[2], r[2], alpha); }
    const owner = roster.get(r[5]);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(r[3]);
    ctx.fillStyle = owner ? owner.color : '#fff';
    ctx.globalAlpha = 0.4;
    ctx.beginPath();
    ctx.ellipse(-13, 0, 15, 3.2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.fillStyle = r[4] ? '#ffb300' : '#ffe135';
    ctx.strokeStyle = '#7a5b00';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.ellipse(0, 0, 10, 4.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  drawAmbient(ctx, ambient, biome, dt, t, w, h);

  for (const g of rings) {
    const f = g.life / g.max;
    ctx.strokeStyle = `rgba(${g.c},${f})`;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(g.x, g.y, g.r * (1 - f * 0.6), 0, Math.PI * 2);
    ctx.stroke();
    g.life -= dt;
  }
  for (const p of parts) {
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vy += (p.gr || 0) * dt;
    const damp = p.gr ? 0.985 : 0.92;
    p.vx *= damp;
    p.vy *= damp;
    p.life -= dt;
    ctx.globalAlpha = clamp(p.life / p.max, 0, 1);
    ctx.fillStyle = p.c;
    if (p.round) {
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.s / 2, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillRect(p.x - p.s / 2, p.y - p.s / 2, p.s, p.s);
    }
  }
  ctx.globalAlpha = 1;
  ctx.textAlign = 'center';
  for (const f of floaters) {
    f.y -= 45 * dt;
    f.life -= dt;
    ctx.globalAlpha = clamp(f.life / 0.4, 0, 1);
    ctx.font = `800 ${f.size}px "Segoe UI", sans-serif`;
    ctx.strokeStyle = '#000';
    ctx.lineWidth = 3;
    ctx.strokeText(f.text, f.x, f.y);
    ctx.fillStyle = f.color;
    ctx.fillText(f.text, f.x, f.y);
  }
  ctx.globalAlpha = 1;
  for (let i = parts.length - 1; i >= 0; i--) if (parts[i].life <= 0) parts.splice(i, 1);
  for (let i = floaters.length - 1; i >= 0; i--) if (floaters[i].life <= 0) floaters.splice(i, 1);
  for (let i = rings.length - 1; i >= 0; i--) if (rings[i].life <= 0) rings.splice(i, 1);

  if (flash > 0) {
    ctx.fillStyle = `rgba(255,120,80,${flash * 0.2})`;
    ctx.fillRect(0, 0, w, h);
    flash = Math.max(0, flash - dt * 3);
  } else if (flash < 0) {
    ctx.fillStyle = `rgba(140,210,255,${-flash * 0.28})`;
    ctx.fillRect(0, 0, w, h);
    flash = Math.min(0, flash + dt * 2);
  }
  if (bombFlash > 0) {
    ctx.fillStyle = `rgba(255,240,170,${bombFlash * 0.55})`;
    ctx.fillRect(0, 0, w, h);
    bombFlash = Math.max(0, bombFlash - dt * 2.5);
  }
}

function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - lastFrame) / 1000);
  lastFrame = now;
  resize();

  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = BIOMES[biome].page;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  if (!joined || !cfg || !snaps.length || offset === null || !bg) return;

  const rt = now - offset - INTERP_MS;
  let i = snaps.length - 1;
  while (i > 0 && snaps[i].ts > rt) i--;
  const a = snaps[i];
  const b = snaps[i + 1] || null;
  const alpha = b ? clamp((rt - a.ts) / (b.ts - a.ts || 1), 0, 1) : 0;

  for (const s of snaps) {
    if (s.evDone || s.ts > rt) continue;
    s.evDone = true;
    if (rt - s.ts < 1000) for (const ev of s.ev) handleEvent(ev);
  }
  while (snaps.length > 2 && snaps[1].ts < rt - 300) snaps.shift();

  const latest = snaps[snaps.length - 1];
  updateLocal(dt, latest);
  comboT -= dt;
  if (comboT <= 0) combo = 0;
  const comboEl = $('combo');
  if (combo >= 4) {
    const text = `🔥 ${combo}× combo!`;
    if (comboEl.textContent !== text) {
      comboEl.textContent = text;
      comboEl.classList.remove('show');
      void comboEl.offsetWidth;
      comboEl.classList.add('show');
    }
  } else if (comboEl.textContent) {
    comboEl.textContent = '';
    comboEl.classList.remove('show');
  }
  if (now - lastHud > 100) {
    lastHud = now;
    updateHud(latest);
  }

  shake = Math.max(0, shake - dt * 30);
  const sx = (Math.random() - 0.5) * shake;
  const sy = (Math.random() - 0.5) * shake;
  const k = view.dpr * view.s;
  ctx.setTransform(k, 0, 0, k, view.dpr * (view.ox + sx), view.dpr * (view.oy + sy));
  drawWorld(a, b, alpha, now, dt);
}

/* ---------- invoer ---------- */
let dashSend = false;
window.addEventListener('keydown', (e) => {
  if (!joined) return;
  const k = e.key.toLowerCase();
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
  keys[k] = true;
  if (joined && ['1', '2', '3'].includes(k)) {
    const id = me.choices[Number(k) - 1];
    if (id) pick(id);
  }
  if (k === 'shift' && !e.repeat) queueDash();
  if (k === 'm') setMuted(!muted);
  if (k === 'n') musicOn = !musicOn;
});
window.addEventListener('keyup', (e) => {
  keys[e.key.toLowerCase()] = false;
});
window.addEventListener('blur', () => {
  for (const k in keys) keys[k] = false;
  firing = false;
  touchFiring = false;
  touchMove.dx = 0;
  touchMove.dy = 0;
  touchMove.active = false;
  $('knob').style.transform = 'translate(-50%, -50%)';
});
canvas.addEventListener('mousedown', (e) => {
  if (e.button === 0) firing = true;
  if (e.button === 2) queueDash();
  pointer.cx = e.clientX;
  pointer.cy = e.clientY;
});
window.addEventListener('mouseup', () => {
  firing = false;
});
window.addEventListener('mousemove', (e) => {
  pointer.cx = e.clientX;
  pointer.cy = e.clientY;
});
window.addEventListener('contextmenu', (e) => e.preventDefault());

const stick = $('stick');
const knob = $('knob');
function updateStick(e) {
  const rect = stick.getBoundingClientRect();
  const radius = Math.max(1, rect.width * 0.34);
  const dx = (e.clientX - (rect.left + rect.width / 2)) / radius;
  const dy = (e.clientY - (rect.top + rect.height / 2)) / radius;
  const length = Math.hypot(dx, dy);
  const scale = length > 1 ? 1 / length : 1;
  touchMove.dx = dx * scale;
  touchMove.dy = dy * scale;
  knob.style.transform = `translate(calc(-50% + ${touchMove.dx * radius}px), calc(-50% + ${touchMove.dy * radius}px))`;
}
stick.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  touchMove.active = true;
  stick.setPointerCapture(e.pointerId);
  updateStick(e);
});
stick.addEventListener('pointermove', (e) => {
  if (touchMove.active && stick.hasPointerCapture(e.pointerId)) updateStick(e);
});
function releaseStick() {
  touchMove.dx = 0;
  touchMove.dy = 0;
  touchMove.active = false;
  knob.style.transform = 'translate(-50%, -50%)';
}
stick.addEventListener('pointerup', releaseStick);
stick.addEventListener('pointercancel', releaseStick);
$('fireBtn').addEventListener('pointerdown', (e) => {
  e.preventDefault();
  touchFiring = true;
  $('fireBtn').setPointerCapture(e.pointerId);
});
$('fireBtn').addEventListener('pointerup', () => { touchFiring = false; });
$('fireBtn').addEventListener('pointercancel', () => { touchFiring = false; });
$('dashBtn').addEventListener('pointerdown', (e) => {
  e.preventDefault();
  queueDash();
});
$('sndBtn').addEventListener('click', () => {
  unlockAudio();
  setMuted(!muted);
});
$('sndBtn').addEventListener('mousedown', (e) => e.stopPropagation());

setInterval(() => {
  if (!joined || !ws || ws.readyState !== 1) return;
  const { dx, dy } = getMove();
  const fire = firing || touchFiring || keys[' '];
  ws.send(JSON.stringify({ t: 'input', dx, dy, ang: Math.round(me.ang * 100) / 100, f: fire ? 1 : 0, d: dashSend ? 1 : 0 }));
  dashSend = false;
  if (fire && me.alive) sfx('shoot');
}, 33);

setInterval(() => {
  if (ws && ws.readyState === 1) ws.send(JSON.stringify({ t: 'ping', ts: performance.now() }));
}, 2000);

function doJoin() {
  unlockAudio();
  $('name').blur();
  const name = $('name').value.trim();
  localStorage.setItem('aapjes-name', name);
  $('joinBtn').disabled = true;
  $('status').textContent = '';
  ws.send(JSON.stringify({ t: 'join', name }));
}
$('joinBtn').addEventListener('click', doJoin);
$('name').addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !$('joinBtn').disabled) doJoin();
});
$('name').value = localStorage.getItem('aapjes-name') || '';

connect();
requestAnimationFrame(frame);
