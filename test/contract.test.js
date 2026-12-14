'use strict';

/**
 * Contracttest voor ELKE game in games/index.js: voldoet de module aan wat de motor verwacht
 * (zie "gamemodule-contract" in README-AANPASSEN.md)? Zo valt een fout in een nieuwe of aangepaste
 * game meteen op, zonder dat de tests iets over de game zelf hoeven te weten.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const games = require('../games');
const { defaults, applyRules } = require('../lib/rules');
const { start } = require('./helpers');

const RULE_TYPES = ['range', 'select', 'toggle', 'multi'];
const GAME_METHODS = [
  'addPlayer', 'removePlayer', 'roster', 'humanCount', 'maxPlayers', 'setRules', 'setInput', 'step', 'snapshot', 'mapMsg', 'command', 'dismissBot',
];

const json = (v) => JSON.stringify(v);

test('games/index.js: unieke id\'s en minstens één game', () => {
  assert.ok(games.length >= 1);
  const ids = games.map((g) => g.id);
  assert.equal(new Set(ids).size, ids.length, `dubbele game-id's: ${ids}`);
  for (const id of ids) assert.match(id, /^[a-z0-9-]+$/, `${id}: alleen a-z, 0-9 en -`);
});

for (const mod of games) {
  test(`[${mod.id}] gegevens voor het startscherm`, () => {
    for (const key of ['name', 'icon', 'kind', 'blurb']) assert.ok(typeof mod[key] === 'string' && mod[key].trim(), `${key} ontbreekt`);
    if (mod.card) {
      assert.ok(Array.isArray(mod.card.art) && mod.card.art.length >= 1 && mod.card.art.every((e) => typeof e === 'string'), 'card.art = lijst emoji');
      assert.ok(Array.isArray(mod.card.colors) && mod.card.colors.length === 2 && mod.card.colors.every((c) => /^#[0-9a-f]{3,8}$/i.test(c)), 'card.colors = twee hex-kleuren');
    }
    if (mod.phases) for (const [k, v] of Object.entries(mod.phases)) assert.ok(typeof k === 'string' && typeof v === 'string');
  });

  test(`[${mod.id}] regelschema, presets en acties zijn geldig`, () => {
    const schema = mod.schema;
    assert.ok(Array.isArray(schema) && schema.length > 0, 'schema is een lijst met regels');
    const keys = new Set();
    for (const r of schema) {
      assert.ok(r.key && !keys.has(r.key), `regel-sleutel ${r.key} ontbreekt of staat dubbel`);
      keys.add(r.key);
      assert.ok(r.label, `${r.key}: label`);
      assert.ok(RULE_TYPES.includes(r.type), `${r.key}: onbekend type ${r.type}`);
      if (r.type === 'range') {
        assert.ok(r.min < r.max && r.step > 0, `${r.key}: min/max/step`);
        assert.ok(r.default >= r.min && r.default <= r.max, `${r.key}: default binnen bereik`);
      }
      if (r.type === 'select') {
        assert.ok(r.options.length >= 2, `${r.key}: opties`);
        assert.ok(r.options.some((o) => o.v === r.default), `${r.key}: default staat in de opties`);
      }
      if (r.type === 'toggle') assert.equal(typeof r.default, 'boolean', `${r.key}: default true/false`);
      if (r.type === 'multi') assert.ok(r.options.length >= 1 && r.options.every((o) => 'v' in o && o.label), `${r.key}: opties`);
    }

    // de standaardwaarden zijn zelf geldig: opnieuw toepassen verandert niets
    const rules = defaults(schema);
    assert.deepEqual(applyRules(schema, rules, { ...rules }), [], 'standaardregels zijn stabiel');

    assert.ok(Array.isArray(mod.presets), 'presets is een lijst');
    for (const p of mod.presets) {
      for (const k of ['id', 'name', 'icon', 'desc']) assert.ok(p[k], `preset ${p.id}: ${k}`);
      const fresh = defaults(schema);
      applyRules(schema, fresh, p.rules);
      for (const [k, v] of Object.entries(p.rules)) {
        assert.ok(keys.has(k), `preset ${p.id}: onbekende regel ${k}`);
        assert.equal(json(fresh[k]), json(v), `preset ${p.id}: ${k}=${json(v)} wordt door de validatie veranderd in ${json(fresh[k])}`);
      }
    }

    for (const a of mod.actions || []) assert.ok(a.id && a.label, 'elke actie heeft id en label');
  });

  test(`[${mod.id}] een nieuwe game heeft alles wat de motor aanroept`, () => {
    const game = mod.create();
    for (const m of GAME_METHODS) assert.equal(typeof game[m], 'function', `game.${m}() ontbreekt`);
    assert.ok(game.players instanceof Map, 'game.players is een Map');
    assert.equal(game.phase, 'idle', 'zonder spelers staat de game op idle');
    assert.equal(typeof game.rules, 'object');
    assert.equal(game.humanCount(), 0);
    assert.ok(game.maxPlayers() >= 1);
    assert.equal(typeof mod.welcome, 'function');
    assert.equal(typeof mod.intro, 'function');

    const p = game.addPlayer('Test');
    assert.ok(p && p.id, 'addPlayer geeft de speler terug');
    assert.equal(game.humanCount(), 1);
    assert.notEqual(game.phase, 'idle', 'met een speler loopt de game');
    for (const key of ['name', 'color', 'slot']) assert.ok(game.roster()[0][key] !== undefined, `roster: ${key}`);

    // alles wat naar de client gaat moet als JSON kunnen
    const welcome = mod.welcome(game, p);
    assert.ok(welcome && typeof welcome === 'object');
    json(welcome);
    const intro = mod.intro(game, p);
    assert.ok(Array.isArray(intro) && intro.every((m) => m && typeof m.t === 'string'), 'intro = lijst berichten met een type');
    json(intro);

    for (let i = 0; i < 180; i++) game.step(1 / 60);
    const snap = game.snapshot();
    assert.equal(snap.t, 's', 'een snapshot heeft type "s"');
    json(snap);
    assert.equal(json(game.mapMsg()).includes('"t"'), true);

    game.removePlayer(p.id);
    assert.equal(game.phase, 'idle', 'zonder mensen gaat de game terug naar idle');
  });

  test(`[${mod.id}] elke preset en elke admin-actie werkt zonder fouten`, () => {
    const game = mod.create();
    const p = game.addPlayer('Test');
    const room = { game, sockets: new Map(), syncRoster() {}, send() {}, announce() {} };
    for (const preset of mod.presets) {
      game.setRules(preset.rules);
      for (let i = 0; i < 120; i++) game.step(1 / 60);
      json(game.snapshot());
    }
    for (const a of mod.actions || []) {
      assert.equal(mod.admin(room, null, { a: a.id }), true, `actie ${a.id} wordt door mod.admin herkend`);
      for (let i = 0; i < 60; i++) game.step(1 / 60);
      json(game.snapshot());
    }
    assert.equal(mod.admin(room, null, { a: 'bestaat-echt-niet' }), false, 'onbekende acties geven false');
    game.setInput(p, { dx: 'x', dy: null, ang: {}, f: 1, d: 1, e: 1 });
    game.step(1 / 60);
  });

  test(`[${mod.id}] de webpagina en al zijn bestanden bestaan, en meedoen via de server werkt`, async () => {
    const s = await start({ games: [mod] });
    try {
      const page = await s.get(`/${mod.id}/`);
      assert.equal(page.status, 200, `/${mod.id}/ bestaat`);
      const html = page.body.toString();
      assert.match(html, /<canvas/);
      assert.doesNotMatch(html, /<style[\s>]/, 'geen inline CSS: zet die in style.css');
      assert.doesNotMatch(html, /<script(?![^>]*\ssrc=)[^>]*>/, 'geen inline JavaScript: zet die in js/');

      const urls = [...html.matchAll(/(?:src|href)="([^"#]+)"/g)].map((m) => m[1]).filter((u) => !/^(data:|https?:|\/\/)/.test(u));
      assert.ok(urls.length >= 3, 'de pagina laadt scripts en stijlen');
      for (const u of urls) {
        const url = new URL(u, `http://x/${mod.id}/`).pathname;
        assert.equal((await s.get(url)).status, 200, `${u} (${url}) kan niet geladen worden`);
      }
      assert.equal((await s.get(`/${mod.id}`)).status, 301, 'zonder slash wordt doorgestuurd');

      const ws = await s.join(mod.id, 'Anna', 'cid-test');
      assert.equal(ws.welcome.game, mod.id);
      assert.ok(ws.welcome.color && ws.welcome.id);
      const hello = ws.msgs.find((m) => m.t === 'hello');
      assert.equal(hello.schema.length, mod.schema.length);
      await s.waitFor(ws, (m) => m.t === 'roster' && m.admin === ws.welcome.id, 'eerste speler = admin');
      await s.waitFor(ws, (m) => m.t === 's', 'snapshots komen binnen');
    } finally {
      await s.stop();
    }
  });
}
