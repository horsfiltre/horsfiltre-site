import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { choisir } from '../js/registre.js';
import { creerApi } from '../js/api.js';
import { correspond, lHeure, quand, questions } from '../js/mots.js';
import { mettreEnPage } from '../js/patch.js';
import { MODULES } from '../modules/index.js';
import { MODULES as SERVEUR } from '../../api/src/coulisses/modules/index.mts';

const racine = new URL('..', import.meta.url).pathname;
const m = (id, ordre, x = {}) => ({ id, contrat: 2, titre: id, place: 'etage', ordre, charger: async () => ({}), ...x });

test('registre : un module mal écrit, en double ou à une place prise est écarté, les autres restent', () => {
  const signales = [];
  const r = choisir([m('bb', 2), { id: 'MAUVAIS' }, null, m('aa', 1), m('aa', 9), m('cc', 3, { contrat: 1 }), m('dd', 4, { place: 'ailleurs' }), m('ee', 5, { place: 'coin' }), m('ff', 6, { place: 'coin' })], ['aa', 'bb', 'cc', 'dd', 'ee', 'ff'], (id) => signales.push(id));
  assert.deepEqual(r.map((x) => x.id), ['aa', 'bb', 'ee']); assert.equal(signales.length, 6);
});
test('registre : le serveur décide de ce qui est ouvert, et vingt rangées tiennent', () => {
  assert.deepEqual(choisir([m('aa', 1), m('bb', 2)], ['bb']).map((x) => x.id), ['bb']);
  const vingt = Array.from({ length: 20 }, (_, i) => m(`m${'abcdefghijklmnopqrst'[i]}`, i)); assert.equal(choisir(vingt, vingt.map((x) => x.id)).length, 20);
});
test('contrat : chaque écran a son serveur, et ne lit que ce qu’il déclare', () => {
  assert.deepEqual(MODULES.map((x) => x.id).sort(), SERVEUR.map((x) => x.id).sort());
  assert.equal(choisir(MODULES, MODULES.map((x) => x.id)).length, MODULES.length);
  for (const x of MODULES) { assert.ok(existsSync(join(racine, 'modules', x.id, 'vue.js'))); for (const l of x.lit ?? []) assert.ok(MODULES.some((y) => y.id === l)); }
});
const dossiers = readdirSync(join(racine, 'modules')).filter((d) => statSync(join(racine, 'modules', d)).isDirectory());
test('isolement : un module ne touche ni à la page, ni à un autre module, ni au réseau directement', () => {
  for (const d of dossiers) for (const f of readdirSync(join(racine, 'modules', d)).filter((n) => n.endsWith('.js'))) {
    const code = readFileSync(join(racine, 'modules', d, f), 'utf8').replace(/^\s*\/\/.*$/gm, '');
    for (const interdit of [/\bdocument\.(body|head|querySelector|getElementById)/, /\blocalStorage\b/, /\bfetch\(/, /innerHTML/, /\bindexedDB\b/, /setAttribute\('style'/, /style:\s*'/]) assert.doesNotMatch(code, interdit, `${d}/${f}`);
    for (const [, chemin] of code.matchAll(/from '([^']+)'/g)) assert.ok(/^\.\.\/\.\.\/js\//.test(chemin), `${d}/${f} importe ${chemin}`);
  }
});
test('copies : la page, le code et le lecteur de PDF sont les mêmes des deux côtés, et le lecteur est celui de la version épinglée', async () => {
  for (const f of ['page.js', 'latex.js', 'offre.js', 'preuves.js', 'alertes.js']) assert.equal(readFileSync(join(racine, 'js', f), 'utf8'), readFileSync(join(racine, '../admin/js', f), 'utf8'), f);
  const { FICHIERS, lire } = await import('../../scripts/construire-pdf.mjs');
  for (const [f, nom] of Object.entries(FICHIERS)) assert.equal(readFileSync(join(racine, '..', f), 'utf8'), lire(nom), `${f} : npm run construire:pdf`);
});
test('patch : l’administration et le téléphone découpent avec exactement les mêmes règles', () => { assert.equal(readFileSync(join(racine, 'js/patch.js'), 'utf8'), readFileSync(join(racine, '../admin/js/patch.js'), 'utf8')); });
test('page : aucun script ni style intégré, jamais référencée', () => {
  const html = readFileSync(join(racine, 'index.html'), 'utf8');
  assert.doesNotMatch(html, /<style|style=|\son\w+=|<script(?![^>]*src=)/); assert.match(html, /noindex/);
});
test('réseau : une panne donne une phrase, pas un code', async () => {
  await assert.rejects(creerApi('https://x', async () => { throw new TypeError('x'); })('GET', '/moi'), (e) => e.statut === 0 && /réseau/.test(e.message));
  await assert.rejects(creerApi('https://x', async () => new Response('<html>', { status: 502 }))('GET', '/moi'), (e) => e.statut === 502 && e.message.length > 10);
});
test('recherche : accents, majuscules et milieu du nom', () => { assert.ok(correspond('Élan & Fils', 'elan')); assert.ok(correspond('Le Petit Atelier', 'atel')); assert.ok(correspond('Maison Verne', '')); assert.ok(!correspond('Maison Verne', 'no')); });
test('dates : à l’heure de Paris, minuit et changement d’heure compris', () => {
  const n = new Date('2027-01-12T22:30:00Z'); // 23 h 30 à Paris
  assert.equal(quand('2027-01-12T23:30:00Z', n), 'Demain, 0\u00a0h\u00a030'); assert.equal(quand('2027-01-15T13:00:00Z', n), 'Vendredi, 14\u00a0h'); assert.equal(quand('2027-02-01T13:00:00Z', n), 'Le 1er février, 14\u00a0h'); assert.equal(lHeure('2027-07-01T12:05:00Z'), '14\u00a0h\u00a005');
});
test('questions et mise en page : un texte tapé suffit', () => {
  assert.deepEqual(questions('1. Pourquoi nous ?\nPour le projet.\nEt l’équipe.\n\nParlez-moi de vous.'), [{ question: 'Pourquoi nous ?', reponse: 'Pour le projet. Et l’équipe.' }, { question: 'Parlez-moi de vous.', reponse: '' }]);
  assert.deepEqual(mettreEnPage('Lina Exemple\nAlternance dès mars\n\nExpériences\n- Collecte\n- Accueil\n\nFormation :\nTroisième année.').map((x) => x[0]), ['nom', 'sous', 'titre', 'point', 'point', 'titre', 'ligne']);
});
