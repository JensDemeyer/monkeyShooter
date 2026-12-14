'use strict';

/**
 * Verbinding met de server: het admin-paneel (createAdmin), connect/handle voor de berichten,
 * de spelerslijst (setRoster) en de kaart/achtergrond (bgFor, prepareMap, onMap, onSnap).
 */

/* ---------- verbinding ---------- */
const admin = createAdmin({
  send: (obj) => {
    if (ws && ws.readyState === 1) ws.send(JSON.stringify(obj));
  },
  button: $('setBtn'),
  onStatus: (text, kind) => {
    $('status').textContent = text;
    $('joinBtn').disabled = kind === 'wait';
    $('joinBtn').textContent = kind === 'wait' ? 'Wachten…' : 'Meedoen!';
  },
  onKicked: () => backToLobby(),
});

function backToLobby() {
  joined = false;
  myId = null;
  snaps = [];
  paused = false;
  $('over').classList.add('hidden');
  $('join').classList.remove('hidden');
  $('joinBtn').disabled = false;
  $('joinBtn').textContent = 'Meedoen!';
}

function connect() {
  ws = new WebSocket(WS_URL);
  ws.onmessage = (e) => handle(JSON.parse(e.data));
  ws.onclose = () => {
    backToLobby();
    admin.reset();
    $('joinBtn').disabled = true;
    $('joinBtn').textContent = 'Verbinden…';
    $('status').textContent = 'Verbinding verbroken, opnieuw proberen…';
    setTimeout(connect, 1500);
  };
}

function handle(msg) {
  if (admin.handle(msg)) return;
  switch (msg.t) {
    case 'hello':
      $('urls').innerHTML = msg.urls.map((u) => `<div>${esc(u)}</div>`).join('') || 'http://localhost:3000';
      setRoster(msg);
      $('joinBtn').disabled = false;
      $('joinBtn').textContent = 'Meedoen!';
      $('status').textContent = '';
      break;
    case 'roster':
      setRoster(msg);
      break;
    case 'full':
      $('status').textContent = `Server is vol (${msg.max}/${msg.max}). Wacht tot iemand weggaat.`;
      $('joinBtn').disabled = false;
      $('joinBtn').textContent = 'Meedoen!';
      break;
    case 'welcome':
      cfg = msg;
      myId = msg.id;
      joined = true;
      snaps = [];
      offset = null;
      lastArrive = 0;
      me.init = false;
      me.dashT = 0;
      lastCount = -1;
      $('status').textContent = '';
      warmCommon();
      prepareMap();
      $('join').classList.add('hidden');
      break;
    case 'map':
      onMap(msg);
      break;
    case 's':
      onSnap(msg);
      break;
    case 'pong':
      $('ping').textContent = `${Math.round(performance.now() - msg.ts)} ms`;
      break;
  }
}

function setRoster(m) {
  roster.clear();
  for (const p of m.players) roster.set(p.id, p);
  if (m.rules) rules = m.rules;
  paused = !!m.paused;
  $('roster').innerHTML =
    m.players.map((p) => `<span class="chip" style="background:${p.color}">${p.bot ? '🤖 ' : ''}${esc(p.name)}${p.id === m.admin ? ' 👑' : ''}</span>`).join('') ||
    '<span class="small">Nog niemand binnen</span>';
  const boss = roster.get(m.admin);
  const notes = [];
  if (boss) notes.push(`👑 Admin: ${esc(boss.name)}`);
  if (m.joinMode === 'approve') notes.push('✋ De admin moet je eerst toelaten');
  if (m.joinMode === 'locked') notes.push('🔒 Gesloten voor nieuwe spelers');
  $('lobbyNote').innerHTML = notes.join(' · ');
  $('joinBtn').title = `${m.players.length}/${m.max} spelers`;
}

/* ---------- kaart en achtergrond ---------- */
const idle = (fn) => (window.requestIdleCallback ? window.requestIdleCallback(fn, { timeout: 3000 }) : setTimeout(fn, 150));
let preparedNext = -1;

// Het geschilderde veld wordt per wereld bewaard, zodat een nieuwe ronde niets meer hoeft te tekenen.
function bgFor(b) {
  let c = bgCache.get(b);
  if (c) {
    bgCache.delete(b);
  } else {
    c = paintBackground(b, cfg.world.w, cfg.world.h);
  }
  bgCache.set(b, c);
  while (bgCache.size > 3) bgCache.delete(bgCache.keys().next().value);
  return c;
}

function warmSprites(b) {
  for (const t of BIOMES[b].trees) sprite(t);
}

function warmCommon() {
  for (const w of cfg.weapons) sprite(w.icon);
  for (const a of cfg.avatars) sprite(a);
  for (const e of ['🍌', '👑', '❤️', '⭐', '⚡', '🛡️', '👟', '🌼', '🌸', '🌷', '💚']) sprite(e);
}

// Alles wat per kaart vast ligt (achtergrond, modderplassen, rotsen) wordt hier één keer gemaakt, niet elk beeld opnieuw.
function prepareMap() {
  if (!cfg) return;
  const { w, h } = cfg.world;
  bg = bgFor(biome);
  if (!ground) {
    ground = document.createElement('canvas');
    ground.width = w;
    ground.height = h;
    groundCtx = ground.getContext('2d');
  }
  groundCtx.drawImage(bg, 0, 0);
  for (const z of mapData.zones) if (z[0] === 0) paintMud(groundCtx, z, biome);
  rockCache.clear();
  for (const o of mapData.obs) if (o[0] === 1) rockCache.set(o, rockSprite(o, biome));
  warmSprites(biome);
  ambient = makeAmbient(w, h);
  document.body.style.background = BIOMES[biome].page;
}

function onMap(m) {
  if (m.v === mapV) return;
  mapV = m.v;
  mapData.obs = m.obs;
  mapData.zones = m.zones;
  mapAt = performance.now();
  biome = m.biome;
  preparedNext = -1;
  prepareMap();
}

function onSnap(s) {
  const now = performance.now();
  const off = now - s.ts;
  offset = offset === null ? off : offset + (off - offset) * (off < offset ? 0.15 : 0.01);
  if (lastArrive) {
    const gap = now - lastArrive;
    const iv = s.ts - lastSnapTs;
    if (iv > 0 && iv < 120) {
      jitter += (Math.abs(gap - iv) - jitter) * 0.05;
      avgIv += (iv - avgIv) * 0.05;
    }
  }
  lastArrive = now;
  lastSnapTs = s.ts;
  // De vertraging past zich aan: een rommelige verbinding krijgt meer buffer, een rustige blijft vlot.
  interp += (clamp(2 * avgIv + 3 * jitter, INTERP_MIN, INTERP_MAX) - interp) * 0.05;
  s.pm = new Map(s.p.map((r) => [r[0], r]));
  s.bm = new Map(s.b.map((r) => [r[0], r]));
  s.evDone = false;
  snaps.push(s);
  // De volgende wereld is al bekend tijdens het eindscherm: schilder hem alvast als de browser even niets te doen heeft.
  if (s.nb >= 0 && s.nb !== biome && s.nb !== preparedNext && cfg) {
    const next = s.nb;
    preparedNext = next;
    idle(() => {
      if (!cfg) return;
      bgFor(next);
      warmSprites(next);
    });
  }
}
