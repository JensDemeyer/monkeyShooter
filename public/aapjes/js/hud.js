'use strict';

/**
 * HUD en kaarten: cadeau- en klassekaarten tonen en kiezen (renderCards, pick, pickClass, pickByKey),
 * de upgrade-lijst (renderUps), de bovenbalk, het team, de baasbalk en het eindscherm (updateHud) en de banner.
 */

/* ---------- HUD ---------- */
// Als er een klas te kiezen valt, staan die kaarten voorop; de gewone upgrade-kaarten wachten even.
function renderCards() {
  const box = $('cards');
  box.innerHTML = '';
  box.classList.toggle('cls', me.clsOpts.length > 0);
  if (me.clsOpts.length) {
    const prev = me.cls ? classById[me.cls] : null;
    me.clsOpts.forEach((id, i) => {
      const c = classById[id];
      if (!c) return;
      const el = document.createElement('button');
      el.className = `card cls t${c.tier}`;
      el.style.setProperty('--c', c.color);
      el.innerHTML = `<div class="ic">${c.icon}</div><b>${esc(c.name)}</b><span>${esc(c.desc)}</span>` +
        `<div class="chips">${classChips(c)}</div><em><kbd>${i + 1}</kbd>${prev ? `na ${esc(prev.name)}` : 'basisklas'}</em>`;
      el.addEventListener('mousedown', (e) => e.stopPropagation());
      el.addEventListener('click', () => pickClass(id));
      box.appendChild(el);
    });
    return;
  }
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

function pickClass(id) {
  if (ws && ws.readyState === 1) ws.send(JSON.stringify({ t: 'cls', id }));
}

// Toets 1–5: kiest een klas als die te kiezen valt, anders een upgrade.
function pickByKey(n) {
  if (me.clsOpts.length) {
    if (me.clsOpts[n]) pickClass(me.clsOpts[n]);
  } else if (me.choices[n]) {
    pick(me.choices[n]);
  }
}

function renderUps() {
  if (!cfg) return;
  $('ups').innerHTML = cfg.upgrades
    .filter((u) => me.ups[u.id])
    .map((u) => `<span class="u" title="${esc(u.name)}">${u.icon} ${me.ups[u.id]}</span>`)
    .join('');
  const st = me.stats;
  if (st) {
    const next = me.nextClass && !me.clsOpts.length ? ` · nieuwe klas op level ${me.nextClass}` : '';
    $('stats').textContent = `Schade ${st.damage} · ${st.fireRate}/s · ${st.bullets}× · tempo ${st.speed}${next}`;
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
      const cls = classByN[r[19] || 0];
      return `<div class="tp ${r[6] ? '' : 'dead'}"><div class="nm"><span style="color:${info.color}">${info.bot ? '🤖 ' : ''}${cls ? `${cls.icon} ` : ''}${esc(info.name)}${r[0] === myId ? ' (jij)' : ''}</span><span>${r[6] ? '' : '💀 '}Lv ${r[8]} · ${r[12]} 🐒</span></div><div class="bar hp"><i style="width:${pct}%"></i></div></div>`;
    })
    .join('');
  if (team !== lastTeam) {
    $('team').innerHTML = team;
    lastTeam = team;
  }

  const mine = s.pm.get(myId);
  if (mine) {
    const myCls = classByN[mine[19] || 0];
    const lvlText = `Level ${mine[8]}${myCls ? ` · ${myCls.icon} ${myCls.name}` : ''}`;
    if ($('lvl').textContent !== lvlText) $('lvl').textContent = lvlText;
    $('hptxt').textContent = `${mine[4]} / ${mine[5]} HP`;
    $('hpbar').style.width = `${clamp((mine[4] / mine[5]) * 100, 0, 100)}%`;
    $('xpbar').style.width = `${clamp((mine[9] / mine[10]) * 100, 0, 100)}%`;
    $('dead').style.display = !mine[6] && s.ph === 'wave' ? 'block' : 'none';
    const pend = $('pend');
    const choosingClass = me.clsOpts.length > 0;
    pend.style.display = mine[11] > 0 || choosingClass ? 'block' : 'none';
    pend.classList.toggle('cls', choosingClass);
    pend.textContent = choosingClass
      ? `🎖️ Kies je klas! (toets 1 – ${me.clsOpts.length})`
      : mine[11] > 1 ? `${mine[11]} cadeautjes kiezen! (1 / 2 / 3)` : 'Kies een cadeautje! (1 / 2 / 3)';
    if (mine[11] === 0 && me.choices.length) {
      me.choices = [];
      renderCards();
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
