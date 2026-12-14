'use strict';

/**
 * Verbinding met de server: het admin-paneel koppelen (createAdmin), de websocket openen (connect),
 * berichten verwerken (handle) en de data van de server opslaan (setRoster, onMe, onMap, onSnap).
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
      setupClasses();
      myId = msg.id;
      joined = true;
      joinedAt = performance.now();
      snaps = [];
      offset = null;
      lastArrive = 0;
      me.init = false;
      me.dashT = 0;
      combo = 0;
      $('status').textContent = '';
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

function setRoster(m) {
  roster.clear();
  for (const p of m.players) roster.set(p.id, p);
  if (m.rules) rules = m.rules;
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

function onMe(m) {
  me.ups = m.ups;
  me.pending = m.pending;
  me.speed = m.speed;
  me.stats = m.stats;
  if (m.dashCd) me.dashCd = m.dashCd;
  const key = (o) => `${o.clsOpts.join()}|${o.choices.join()}`;
  const next = { clsOpts: m.clsOpts || [], choices: m.choices || [] };
  const same = key(me) === key(next);
  me.choices = next.choices;
  me.clsOpts = next.clsOpts;
  me.cls = m.cls || '';
  me.nextClass = m.nextClass || 0;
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
  } else {
    buildMapLayers();
  }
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
  s.mm = new Map(s.m.map((r) => [r[0], r]));
  s.bm = new Map(s.b.map((r) => [r[0], r]));
  s.em = new Map(s.e.map((r) => [r[0], r]));
  s.evDone = false;
  snaps.push(s);
}
