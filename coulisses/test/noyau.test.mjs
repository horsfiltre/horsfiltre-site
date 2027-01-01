import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { PLACES, choisir, ranger } from '../js/registre.js';
import { creerApi } from '../js/api.js';
import { MODULES } from '../modules/index.js';
import { MODULES as SERVEUR } from '../../api/src/coulisses/modules/index.mts';

const racine = new URL('..', import.meta.url).pathname;
const m = (id, ordre, x = {}) => ({ id, contrat: 1, titre: id.slice(0, 14), ordre, charger: async () => ({}), ...x });

test('registre : un module mal écrit ou en double est écarté, les autres restent', () => {
  const signales = [];
  const r = choisir([m('b', 2).id && m('bb', 2), { id: 'MAUVAIS' }, null, m('aa', 1), m('aa', 9), m('cc', 3, { contrat: 2 }), m('dd', 4, { charger: 'x' })], ['aa', 'bb', 'cc', 'dd'], (id) => signales.push(id));
  assert.deepEqual(r.map((x) => x.id), ['aa', 'bb']); assert.equal(signales.length, 5);
});
test('registre : le serveur décide de ce qui est ouvert', () => { assert.deepEqual(choisir([m('aa', 1), m('bb', 2)], ['bb']).map((x) => x.id), ['bb']); });
test('registre : vingt modules tiennent dans la barre, sans en perdre un', () => {
  const tous = Array.from({ length: 20 }, (_, i) => m(`m${'abcdefghijklmnopqrst'[i]}`, i)), r = ranger(tous);
  assert.equal(r.barre.length, PLACES - 1); assert.deepEqual([...r.barre, ...r.plus], tous);
  assert.equal(ranger(tous.slice(0, PLACES)).plus.length, 0);
});

test('registre : le bouton permanent ne prend la place d’aucun onglet', () => {
  const r = ranger([m('aa', 1), m('bb', 2, { place: 'toujours' }), m('cc', 3)]);
  assert.equal(r.toujours.id, 'bb'); assert.deepEqual(r.barre.map((x) => x.id), ['aa', 'cc']);
});

test('contrat : chaque écran a son serveur, et l’inverse', () => {
  assert.deepEqual(MODULES.map((x) => x.id).sort(), SERVEUR.map((x) => x.id).sort());
  assert.equal(choisir(MODULES, MODULES.map((x) => x.id)).length, MODULES.length);
  for (const x of MODULES) assert.ok(existsSync(join(racine, 'modules', x.id, 'module.js')), `le dossier de ${x.id} porte son nom`);
});

const dossiers = readdirSync(join(racine, 'modules')).filter((d) => statSync(join(racine, 'modules', d)).isDirectory());
test('isolement : un module ne touche ni à la page, ni à un autre module, ni au réseau directement', () => {
  for (const d of dossiers) for (const f of readdirSync(join(racine, 'modules', d)).filter((n) => n.endsWith('.js'))) {
    const code = readFileSync(join(racine, 'modules', d, f), 'utf8').replace(/\/\/.*$/gm, '');
    for (const interdit of [/\bdocument\.(body|head|querySelector|getElementById)/, /\blocalStorage\b/, /\bfetch\(/, /innerHTML/, /\bindexedDB\b/]) assert.doesNotMatch(code, interdit, `${d}/${f}`);
    for (const [, chemin] of code.matchAll(/from '([^']+)'/g)) assert.ok(/^\.\.\/\.\.\/js\//.test(chemin) || /^\.\/[\w-]+\.js$/.test(chemin), `${d}/${f} importe ${chemin}`);
  }
});
test('isolement : le style d’un module ne sort pas de chez lui', () => {
  for (const d of dossiers) {
    const f = join(racine, 'modules', d, 'style.css'); if (!existsSync(f)) continue;
    const css = readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    for (const [, avant] of css.matchAll(/([^{}]+)\{/g)) { const s = avant.trim(); if (s.startsWith('@media')) continue; for (const un of s.split(',')) assert.ok(un.trim().startsWith(`.m-${d}`), `${d} : « ${un.trim()} »`); }
  }
});
test('page : aucun script ni style intégré, jamais référencée', () => {
  const html = readFileSync(join(racine, 'index.html'), 'utf8');
  assert.doesNotMatch(html, /<style|style=|\son\w+=|<script(?![^>]*src=)/); assert.match(html, /noindex/);
});
test('réseau : une panne donne une phrase, pas un code', async () => {
  await assert.rejects(creerApi('https://x', async () => { throw new TypeError('x'); })('GET', '/moi'), (e) => e.statut === 0 && /réseau/.test(e.message));
  await assert.rejects(creerApi('https://x', async () => new Response('<html>', { status: 502 }))('GET', '/moi'), (e) => e.statut === 502 && e.message.length > 10);
});
test('recherche : accents, majuscules et milieu du nom', async () => {
  const { correspond } = await import('../js/mots.js');
  assert.ok(correspond('Élan & Fils', 'elan')); assert.ok(correspond('Le Petit Atelier', 'atel')); assert.ok(correspond('Maison Verne', '')); assert.ok(!correspond('Maison Verne', 'no'));
});
