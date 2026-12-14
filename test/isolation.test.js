'use strict';

/**
 * Bewaakt dat de games van elkaar gescheiden blijven, zodat je één game kunt aanpassen
 * zonder een andere stuk te maken:
 *
 *   - code in games/<id>/ gebruikt alleen bestanden uit de eigen map, uit lib/ (gedeelde motor) en,
 *     in tests, uit test/helpers.js;
 *   - de webpagina in public/<id>/ laadt alleen eigen bestanden en public/shared/;
 *   - de gedeelde delen (lib/, server.js, public/shared/, het startscherm) kennen geen enkele game bij naam.
 *
 * Een nieuwe game wordt vanzelf meegenomen zodra hij in games/index.js staat.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const games = require('../games');

const ROOT = path.join(__dirname, '..');
const rel = (p) => path.relative(ROOT, p).split(path.sep).join('/');

function walk(dir, filter = () => true, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, filter, out);
    else if (filter(full)) out.push(full);
  }
  return out;
}

// Haalt commentaar weg, zodat een uitleg die "battle" of "../battle/" noemt niet meetelt.
const stripComments = (text) => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1');

for (const mod of games) {
  const id = mod.id;
  const gameDir = path.join(ROOT, 'games', id);
  const webDir = path.join(ROOT, 'public', id);

  test(`[${id}] servercode gebruikt alleen eigen bestanden, lib/ en (in tests) test/helpers`, () => {
    const files = walk(gameDir, (f) => f.endsWith('.js'));
    assert.ok(files.length > 0, `games/${id}/ bestaat niet`);
    for (const file of files) {
      const isTest = rel(file).includes('/test/');
      const code = stripComments(fs.readFileSync(file, 'utf8'));
      for (const m of code.matchAll(/require\(\s*['"]([^'"]+)['"]\s*\)/g)) {
        const spec = m[1];
        if (!spec.startsWith('.')) continue; // node:… en npm-pakketten zijn prima
        const target = path.resolve(path.dirname(file), spec);
        const inOwn = target === gameDir || target.startsWith(gameDir + path.sep);
        const inLib = target.startsWith(path.join(ROOT, 'lib') + path.sep);
        const isHelper = isTest && (target === path.join(ROOT, 'test', 'helpers') || target === path.join(ROOT, 'test', 'helpers.js'));
        assert.ok(inOwn || inLib || isHelper, `${rel(file)}: require('${spec}') wijst naar ${rel(target)}, buiten games/${id}/ en lib/`);
      }
    }
  });

  test(`[${id}] de webpagina laadt alleen eigen bestanden en public/shared/`, () => {
    const files = walk(webDir, (f) => /\.(html|css|js)$/.test(f));
    assert.ok(files.length > 0, `public/${id}/ bestaat niet`);
    for (const file of files) {
      const code = file.endsWith('.html') ? fs.readFileSync(file, 'utf8') : stripComments(fs.readFileSync(file, 'utf8'));
      // verwijzingen naar een andere map dan shared/ (../xxx/) of een ander game-pad (/xxx/)
      for (const m of code.matchAll(/\.\.\/(?!shared\/)[a-z0-9_-]+\//gi)) assert.fail(`${rel(file)}: verwijst naar ${m[0]}; alleen ../shared/ is toegestaan`);
      for (const other of games) {
        if (other.id === id) continue;
        const re = new RegExp(`(^|[^\\w-])/?(public/)?${other.id}/`, 'i');
        assert.doesNotMatch(code, re, `${rel(file)}: verwijst naar de game "${other.id}"`);
      }
    }
  });
}

test('de gedeelde delen kennen geen enkele game bij naam', () => {
  const shared = [
    ...walk(path.join(ROOT, 'lib'), (f) => f.endsWith('.js')),
    path.join(ROOT, 'server.js'),
    ...walk(path.join(ROOT, 'public', 'shared')),
    path.join(ROOT, 'public', 'index.html'),
    path.join(ROOT, 'public', 'hub.js'),
    path.join(ROOT, 'public', 'hub.css'),
  ];
  for (const file of shared) {
    const code = file.endsWith('.js') ? stripComments(fs.readFileSync(file, 'utf8')) : fs.readFileSync(file, 'utf8');
    for (const mod of games) {
      const re = new RegExp(`\\b${mod.id}\\b`, 'i');
      assert.doesNotMatch(code, re, `${rel(file)} noemt de game "${mod.id}": dat hoort in games/${mod.id}/ of public/${mod.id}/`);
    }
  }
});

test('elke map in games/ en public/ (behalve shared) hoort bij een game uit games/index.js', () => {
  const ids = new Set(games.map((g) => g.id));
  for (const base of ['games', 'public']) {
    for (const entry of fs.readdirSync(path.join(ROOT, base), { withFileTypes: true })) {
      if (!entry.isDirectory() || (base === 'public' && entry.name === 'shared')) continue;
      assert.ok(ids.has(entry.name), `${base}/${entry.name}/ staat niet in games/index.js (verlopen of vergeten map?)`);
    }
  }
});
