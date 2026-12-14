'use strict';

/**
 * Gedeeld admin-paneel. Elke game maakt er één met createAdmin({ send, button, onStatus, onKicked })
 * en geeft elk serverbericht eerst aan admin.handle(msg). Het paneel tekent zichzelf op basis van het
 * regel-schema dat de server meestuurt, dus nieuwe regels hoeven niet in de client te worden gebouwd.
 */
(function (global) {
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const JOIN_MODES = [
    ['open', '🚪 Open', 'Iedereen mag meteen meedoen.'],
    ['approve', '✋ Goedkeuren', 'Nieuwe spelers wachten tot jij ze toelaat.'],
    ['locked', '🔒 Gesloten', 'Er komt niemand meer bij.'],
  ];

  function fmt(rule, v) {
    if (v === 0 && rule.zero) return rule.zero;
    return `${String(v).replace('.', ',')}${rule.unit || ''}`;
  }

  function createAdmin(opts) {
    const send = opts.send;
    const st = {
      myId: null, players: [], admin: 0, joinMode: 'open', paused: false, rules: {}, max: 4,
      schema: [], presets: [], actions: [], pending: [], bans: [],
    };
    let tab = 'players';
    let isOpen = false;
    let dragKey = null;
    let rulesBuilt = false;
    const pendingToasts = new Map();

    const isAdmin = () => st.myId !== null && st.admin === st.myId;
    const botRule = () => st.schema.find((r) => r.key === 'skill' || r.key === 'botSkill');
    const supportsBots = () => st.schema.some((r) => r.key === 'fill' || r.key === 'bots');
    const skillOptions = () => (botRule() ? botRule().options : [{ v: 0, label: '😊 makkelijk' }, { v: 1, label: '😎 normaal' }, { v: 2, label: '🔥 pittig' }]);
    const adminSend = (obj) => send({ t: 'admin', ...obj });

    /* ---------- DOM ---------- */
    const root = document.createElement('div');
    root.className = 'adm-overlay adm-hidden';
    root.innerHTML =
      '<div class="adm-panel"><div class="adm-head"><h2>⚙️ Spelbeheer<small data-role="who"></small></h2>' +
      '<button type="button" class="adm-x" data-act="close" aria-label="Sluiten">✕</button></div>' +
      '<div class="adm-tabs"><button type="button" data-act="tab" data-tab="players">👥 Spelers</button>' +
      '<button type="button" data-act="tab" data-tab="rules">📏 Regels</button>' +
      '<button type="button" data-act="tab" data-tab="manage">🎛️ Beheer<b hidden data-role="pendingCount"></b></button></div>' +
      '<div class="adm-body" data-role="body"></div></div>';
    const toasts = document.createElement('div');
    toasts.className = 'adm-toasts';
    const pauseEl = document.createElement('div');
    pauseEl.className = 'adm-pause adm-hidden';
    pauseEl.innerHTML = '⏸️ Gepauzeerd<small>De admin heeft het spel even stilgezet</small><button type="button" class="adm-btn go" data-act="resume" hidden>▶️ Verder spelen</button>';
    document.body.append(root, toasts, pauseEl);
    const $body = root.querySelector('[data-role=body]');
    const $who = root.querySelector('[data-role=who]');
    const $pendingCount = root.querySelector('[data-role=pendingCount]');
    let badge = null;
    if (opts.button) {
      if (getComputedStyle(opts.button).position === 'static') opts.button.style.position = 'relative';
      badge = document.createElement('span');
      badge.className = 'adm-badge';
      badge.hidden = true;
      opts.button.appendChild(badge);
      opts.button.addEventListener('click', () => api.open());
    }
    // Toetsen in het paneel (typen!) mogen niet door de game worden opgevangen.
    root.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter' && e.target.dataset.role === 'say') sendSay();
    });
    root.addEventListener('keyup', (e) => e.stopPropagation());
    // Escape sluit het paneel ook als de focus verloren is gegaan doordat de lijst opnieuw getekend werd.
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && isOpen) api.close();
    }, true);

    /* ---------- tekenen ---------- */
    function who() {
      const a = st.players.find((p) => p.id === st.admin);
      $who.textContent = isAdmin() ? 'Jij bent de admin 👑' : a ? `Admin: ${a.name} 👑 · jij kijkt mee` : 'Nog geen admin';
    }

    function renderPlayers() {
      const admin = isAdmin();
      const skills = skillOptions();
      let html = `<h3>Spelers (${st.players.length}/${st.max})</h3>`;
      for (const p of st.players) {
        const me = p.id === st.myId;
        html += `<div class="adm-row"><i class="adm-dot" style="background:${esc(p.color)}"></i><div class="adm-name">${p.bot ? '🤖 ' : ''}${esc(p.name)}${p.id === st.admin ? ' 👑' : ''}${me ? ' <small>(jij)</small>' : ''}</div>`;
        if (p.bot) {
          const cur = skills.find((s) => s.v === p.skill);
          html += admin
            ? `<select class="adm-act adm-btn" data-act="botskill" data-id="${p.id}">${skills.map((s) => `<option value="${esc(JSON.stringify(s.v))}"${s.v === p.skill ? ' selected' : ''}>${esc(s.label)}</option>`).join('')}</select>` +
              `<button type="button" class="adm-act adm-btn bad" data-act="kick" data-id="${p.id}">✖ Weg</button>`
            : cur ? `<small>${esc(cur.label)}</small>` : '';
        } else if (admin && !me) {
          html += `<button type="button" class="adm-act adm-btn" data-act="makeadmin" data-id="${p.id}" title="Admin overdragen">👑 Admin</button>` +
            `<button type="button" class="adm-act adm-btn" data-act="kick" data-id="${p.id}" title="Eruit zetten (mag terugkomen)">👢 Eruit</button>` +
            `<button type="button" class="adm-act adm-btn bad" data-act="ban" data-id="${p.id}" title="Voorgoed weren">🚫 Ban</button>`;
        }
        html += '</div>';
      }
      if (admin && supportsBots() && st.players.length < st.max) {
        html += '<h3>Bot erbij</h3><div class="adm-row adm-act"><div class="adm-name">🤖 Nieuwe bot met niveau</div>' +
          `<select class="adm-btn" data-role="newskill">${skills.map((s) => `<option value="${esc(JSON.stringify(s.v))}"${s.v === 1 ? ' selected' : ''}>${esc(s.label)}</option>`).join('')}</select>` +
          '<button type="button" class="adm-btn go" data-act="addbot">➕ Toevoegen</button></div>';
      }
      if (admin) {
        html += '<h3>Bericht aan iedereen</h3><div class="adm-say adm-act"><input data-role="say" maxlength="80" placeholder="Bijv. “Nog één ronde!”" autocomplete="off">' +
          '<button type="button" class="adm-btn go" data-act="say">📢 Sturen</button></div>';
      } else {
        html += '<div class="adm-note">Alleen de admin kan spelers beheren en de regels aanpassen. Verlaat de admin de game, dan wordt iemand anders admin.</div>';
      }
      $body.innerHTML = html;
    }

    function ruleControl(r) {
      const v = st.rules[r.key];
      const hint = r.hint ? `<div class="adm-hint">${esc(r.hint)}</div>` : '';
      if (r.type === 'toggle') {
        return `<div class="adm-rule adm-line" data-rule-box="${r.key}"><div><div class="adm-label">${r.icon || ''} ${esc(r.label)}</div>${hint}</div>` +
          `<button type="button" class="adm-switch${v ? ' on' : ''}" data-act="toggle" data-key="${r.key}" aria-label="${esc(r.label)}"></button></div>`;
      }
      let control = '';
      if (r.type === 'range') {
        control = `<input type="range" data-rule="${r.key}" min="${r.min}" max="${r.max}" step="${r.step || 1}" value="${v}">`;
      } else if (r.type === 'select') {
        control = r.options.length <= 4
          ? `<div class="adm-seg" data-rule="${r.key}">${r.options.map((o) => `<button type="button" data-act="sel" data-key="${r.key}" data-v="${esc(JSON.stringify(o.v))}" class="${o.v === v ? 'on' : ''}">${esc(o.label)}</button>`).join('')}</div>`
          : `<select data-rule="${r.key}">${r.options.map((o) => `<option value="${esc(JSON.stringify(o.v))}"${o.v === v ? ' selected' : ''}>${esc(o.label)}</option>`).join('')}</select>`;
      } else if (r.type === 'multi') {
        control = `<div class="adm-chips" data-rule="${r.key}">${r.options.map((o) => `<button type="button" data-act="multi" data-key="${r.key}" data-v="${esc(JSON.stringify(o.v))}" class="${(v || []).includes(o.v) ? 'on' : ''}">${o.icon || ''} ${esc(o.label)}</button>`).join('')}</div>`;
      }
      const shown = r.type === 'range' ? `<output data-out="${r.key}">${fmt(r, v)}</output>` : '';
      return `<div class="adm-rule" data-rule-box="${r.key}"><div class="adm-label"><span>${r.icon || ''} ${esc(r.label)}</span>${shown}</div>${control}${hint}</div>`;
    }

    function renderRules() {
      let html = '';
      if (st.presets.length) {
        html += '<h3 class="adm-act">Snelle keuze</h3><div class="adm-seg adm-presets adm-act">' +
          st.presets.map((p) => `<button type="button" data-act="preset" data-id="${esc(p.id)}">${p.icon || ''} ${esc(p.name)}<small>${esc(p.desc || '')}</small></button>`).join('') + '</div>';
      }
      let group = null;
      for (const r of st.schema) {
        if (r.group !== group) {
          group = r.group;
          html += `<h3>${esc(group || 'Regels')}</h3>`;
        }
        html += ruleControl(r);
      }
      if (!isAdmin()) html += '<div class="adm-note">Je ziet de regels van deze game. Alleen de admin kan ze aanpassen.</div>';
      $body.innerHTML = html;
      rulesBuilt = true;
    }

    // Waarden bijwerken zonder de bediening opnieuw op te bouwen (een schuifbalk die je vasthoudt blijft staan).
    function syncRules() {
      for (const r of st.schema) {
        if (r.key === dragKey) continue;
        const v = st.rules[r.key];
        const box = $body.querySelector(`[data-rule-box="${r.key}"]`);
        if (!box) continue;
        if (r.type === 'range') {
          box.querySelector('input').value = v;
          box.querySelector('output').textContent = fmt(r, v);
        } else if (r.type === 'toggle') {
          box.querySelector('.adm-switch').classList.toggle('on', !!v);
        } else if (r.type === 'select') {
          const sel = box.querySelector('select');
          if (sel) sel.value = JSON.stringify(v);
          else box.querySelectorAll('button').forEach((b) => b.classList.toggle('on', JSON.parse(b.dataset.v) === v));
        } else if (r.type === 'multi') {
          box.querySelectorAll('button').forEach((b) => b.classList.toggle('on', (v || []).includes(JSON.parse(b.dataset.v))));
        }
      }
    }

    function renderManage() {
      const admin = isAdmin();
      let html = '<h3>Wie mag er meedoen?</h3><div class="adm-seg adm-seg-join">' +
        JOIN_MODES.map(([id, label]) => `<button type="button" data-act="join" data-mode="${id}" class="${st.joinMode === id ? 'on' : ''}">${label}</button>`).join('') + '</div>' +
        `<div class="adm-note">${esc(JOIN_MODES.find((m) => m[0] === st.joinMode)[2])}</div>`;
      if (admin && st.pending.length) {
        html += '<h3>Wachten op toegang</h3>' +
          st.pending.map((p) => `<div class="adm-row"><div class="adm-name">🙋 ${esc(p.name)}</div><button type="button" class="adm-btn ok" data-act="let" data-rid="${p.rid}" data-ok="1">✅ Toelaten</button>` +
            `<button type="button" class="adm-btn bad" data-act="let" data-rid="${p.rid}" data-ok="0">❌ Nee</button></div>`).join('');
      }
      if (admin) {
        html += '<h3>Spel</h3><div class="adm-act">' +
          `<button type="button" class="adm-btn wide${st.paused ? ' go' : ''}" data-act="pause">${st.paused ? '▶️ Spel hervatten' : '⏸️ Spel pauzeren'}</button>` +
          st.actions.map((a) => `<button type="button" class="adm-btn wide" data-act="action" data-id="${esc(a.id)}">${esc(a.label)}</button>`).join('') + '</div>';
      }
      if (admin && st.bans.length) {
        html += '<h3>Geweerde spelers</h3>' +
          st.bans.map((b) => `<div class="adm-row"><div class="adm-name">🚫 ${esc(b.name)}</div><button type="button" class="adm-btn" data-act="unban" data-id="${b.id}">Opheffen</button></div>`).join('');
      }
      if (!admin) html += '<div class="adm-note">Alleen de admin kan de toegang regelen en het spel sturen.</div>';
      $body.innerHTML = html;
    }

    function render(full) {
      root.querySelectorAll('.adm-tabs [data-tab]').forEach((b) => b.classList.toggle('on', b.dataset.tab === tab));
      $body.classList.toggle('adm-ro', !isAdmin());
      who();
      if (!isOpen) return;
      if (tab === 'rules') {
        if (full || !rulesBuilt) renderRules();
        else syncRules();
      } else {
        rulesBuilt = false;
        if (tab === 'players') renderPlayers();
        else renderManage();
      }
    }

    /* ---------- toasts, badge en pauze ---------- */
    function toast(html, cls, ttl) {
      const el = document.createElement('div');
      el.className = `adm-toast ${cls || ''}`;
      el.innerHTML = html;
      toasts.appendChild(el);
      if (ttl) setTimeout(() => el.remove(), ttl);
      return el;
    }

    function syncPending() {
      const admin = isAdmin();
      const ids = new Set(admin ? st.pending.map((p) => p.rid) : []);
      for (const [rid, el] of pendingToasts) {
        if (!ids.has(rid)) {
          el.remove();
          pendingToasts.delete(rid);
        }
      }
      for (const p of st.pending) {
        if (!admin || pendingToasts.has(p.rid)) continue;
        pendingToasts.set(p.rid, toast(`<span>🙋 <b>${esc(p.name)}</b> wil meedoen</span><button type="button" class="adm-btn ok" data-act="let" data-rid="${p.rid}" data-ok="1">✅</button>` +
          `<button type="button" class="adm-btn bad" data-act="let" data-rid="${p.rid}" data-ok="0">❌</button>`, 'ask', 0));
      }
      const n = admin ? st.pending.length : 0;
      $pendingCount.hidden = !n;
      $pendingCount.textContent = n;
      if (badge) {
        badge.hidden = !n;
        badge.textContent = n;
      }
    }

    function syncPause() {
      const show = st.paused && st.myId !== null;
      pauseEl.classList.toggle('adm-hidden', !show);
      pauseEl.querySelector('[data-act=resume]').hidden = !isAdmin();
    }

    function sendSay() {
      const input = root.querySelector('[data-role=say]');
      if (!input || !input.value.trim()) return;
      adminSend({ a: 'say', text: input.value });
      input.value = '';
    }

    /* ---------- invoer ---------- */
    const onClick = (e) => {
      const el = e.target.closest('[data-act]');
      if (!el) {
        if (e.target === root) api.close();
        return;
      }
      const act = el.dataset.act;
      const id = Number(el.dataset.id);
      switch (act) {
        case 'close': api.close(); break;
        case 'tab': tab = el.dataset.tab; rulesBuilt = false; render(true); break;
        case 'toggle': adminSend({ a: 'rules', rules: { [el.dataset.key]: !st.rules[el.dataset.key] } }); break;
        case 'sel': adminSend({ a: 'rules', rules: { [el.dataset.key]: JSON.parse(el.dataset.v) } }); break;
        case 'multi': {
          const cur = new Set(st.rules[el.dataset.key] || []);
          const v = JSON.parse(el.dataset.v);
          if (cur.has(v)) cur.delete(v); else cur.add(v);
          adminSend({ a: 'rules', rules: { [el.dataset.key]: [...cur] } });
          break;
        }
        case 'preset': adminSend({ a: 'preset', id: el.dataset.id }); break;
        case 'kick': adminSend({ a: 'kick', id }); break;
        case 'ban':
          if (confirm('Deze speler voorgoed weren? Je kunt dit later weer opheffen onder Beheer.')) adminSend({ a: 'kick', id, ban: true });
          break;
        case 'makeadmin': adminSend({ a: 'admin', id }); break;
        case 'addbot': adminSend({ a: 'addBot', skill: JSON.parse(root.querySelector('[data-role=newskill]').value) }); break;
        case 'join': adminSend({ a: 'join', mode: el.dataset.mode }); break;
        case 'let': adminSend({ a: 'let', rid: Number(el.dataset.rid), ok: el.dataset.ok === '1' }); break;
        case 'unban': adminSend({ a: 'unban', id }); break;
        case 'pause': adminSend({ a: 'pause', on: !st.paused }); break;
        case 'resume': adminSend({ a: 'pause', on: false }); break;
        case 'action': adminSend({ a: el.dataset.id }); break;
        case 'say': sendSay(); break;
        default:
      }
    };
    root.addEventListener('click', onClick);
    toasts.addEventListener('click', onClick);
    pauseEl.addEventListener('click', onClick);

    root.addEventListener('input', (e) => {
      const key = e.target.dataset && e.target.dataset.rule;
      if (!key || e.target.type !== 'range') return;
      dragKey = key;
      const rule = st.schema.find((r) => r.key === key);
      $body.querySelector(`[data-out="${key}"]`).textContent = fmt(rule, Number(e.target.value));
    });
    root.addEventListener('change', (e) => {
      const t = e.target;
      if (t.dataset.act === 'botskill') {
        adminSend({ a: 'botSkill', id: Number(t.dataset.id), skill: JSON.parse(t.value) });
      } else if (t.dataset.rule) {
        dragKey = null;
        adminSend({ a: 'rules', rules: { [t.dataset.rule]: t.type === 'range' ? Number(t.value) : JSON.parse(t.value) } });
      }
    });

    /* ---------- berichten van de server ---------- */
    function applyRoster(m) {
      st.players = m.players || [];
      st.admin = m.admin;
      st.joinMode = m.joinMode;
      st.paused = !!m.paused;
      st.rules = m.rules || {};
      st.max = m.max;
      syncPause();
      syncPending();
      render(false);
    }

    const api = {
      state: st,
      isAdmin,
      handle(msg) {
        switch (msg.t) {
          case 'hello':
            st.schema = msg.schema || [];
            st.presets = msg.presets || [];
            st.actions = msg.actions || [];
            rulesBuilt = false;
            applyRoster(msg);
            return false;
          case 'roster':
            applyRoster(msg);
            return false;
          case 'welcome':
            st.myId = msg.id;
            render(true);
            return false;
          case 'adm':
            st.pending = msg.pending || [];
            st.bans = msg.bans || [];
            syncPending();
            if (isOpen && tab !== 'rules') render(false);
            return true;
          case 'say':
            toast(msg.from ? `<span>📢 <b>${esc(msg.from)}:</b> ${esc(msg.text)}</span>` : `<span>${esc(msg.text)}</span>`, 'say', 6000);
            return true;
          case 'wait':
            if (opts.onStatus) opts.onStatus('✋ Wachten tot de admin je toelaat…', 'wait');
            return true;
          case 'denied':
            if (opts.onStatus) opts.onStatus(msg.text || 'Je mag niet meedoen.', 'denied');
            return true;
          case 'kicked':
            st.myId = null;
            st.pending = [];
            api.close();
            syncPause();
            syncPending();
            if (opts.onKicked) opts.onKicked(msg);
            if (opts.onStatus) opts.onStatus(msg.ban ? 'De admin heeft je uit deze game gezet.' : 'De admin heeft je eruit gezet. Je mag opnieuw meedoen.', 'kicked');
            return true;
          default:
            return false;
        }
      },
      open(nextTab) {
        if (nextTab) tab = nextTab;
        isOpen = true;
        root.classList.remove('adm-hidden');
        rulesBuilt = false;
        render(true);
      },
      close() {
        isOpen = false;
        dragKey = null;
        root.classList.add('adm-hidden');
      },
      // Verbinding weg: alles terug naar af.
      reset() {
        st.myId = null;
        st.pending = [];
        st.paused = false;
        api.close();
        syncPause();
        syncPending();
      },
    };
    return api;
  }

  global.createAdmin = createAdmin;
})(window);
