import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { PREPROD, PRODUCTION } from '../../public/assets/js/config.js';

const MESURE = ['https://eu.i.posthog.com', 'https://eu-assets.i.posthog.com']; // PostHog, hébergé à Francfort (ADR-0012)

// Le bloc d'un chemin dans public/_headers, tel que Cloudflare Pages le lit : le motif, puis ses lignes indentées.
function bloc(motif) {
  const lignes = readFileSync('public/_headers', 'utf8').split('\n');
  const debut = lignes.findIndex((l) => l === motif);
  assert.notEqual(debut, -1, `le bloc ${motif} existe`);
  const corps = [];
  for (const l of lignes.slice(debut + 1)) { if (!/^\s+\S/.test(l)) break; corps.push(l.trim()); }
  return corps;
}
// Sans le nom de l'en-tête : la première directive (default-src) ne doit pas rester collée à lui.
const politique = (motif) => (bloc(motif).find((l) => l.startsWith('Content-Security-Policy:')) ?? '').replace(/^Content-Security-Policy:\s*/, '');
const directive = (texte, nom) => (texte.split(';').map((d) => d.trim()).find((d) => d.startsWith(`${nom} `)) ?? '').split(/\s+/).slice(1);

test('politique de /reserver/* : le navigateur peut appeler l’API de production ET celle de la préproduction (les aperçus)', () => {
  const connect = directive(politique('/reserver/*'), 'connect-src');
  assert.ok(connect.includes(PRODUCTION.api), `connect-src doit nommer ${PRODUCTION.api} : sans cela, chaque appel est bloqué en silence`);
  assert.ok(connect.includes(PREPROD.api), 'les aperçus parlent à la préproduction');
});

test('politique de /reserver/* : rien de permissif, et le contrôle anti-robot de Cloudflare reste autorisé', () => {
  const p = politique('/reserver/*');
  assert.doesNotMatch(p, /\*|unsafe-|http:\/\/|data:.*script/);
  assert.deepEqual(directive(p, 'frame-src'), ['https://challenges.cloudflare.com']);
  assert.ok(directive(p, 'script-src').some((s) => s === 'https://challenges.cloudflare.com'));
  assert.deepEqual(directive(p, 'default-src'), ["'self'"]);
  assert.deepEqual(directive(p, 'frame-ancestors'), ["'none'"]);
});

test('politique de /reserver/* : aucune API en dehors de celles du projet', () => {
  const connect = directive(politique('/reserver/*'), 'connect-src');
  const etrangeres = connect.filter((o) => o !== "'self'" && o !== PRODUCTION.api && o !== PREPROD.api && o !== 'https://cloudflareinsights.com' && !MESURE.includes(o));
  assert.deepEqual(etrangeres, []);
});

test('politique générale : l’accueil lit les vraies heures libres, auprès des API du projet et d’aucune autre', () => {
  const connect = directive(politique('/*'), 'connect-src');
  for (const a of [PRODUCTION.api, PREPROD.api]) assert.ok(connect.includes(a), a);
  assert.deepEqual(connect.filter((o) => !["'self'", PRODUCTION.api, PREPROD.api, 'https://cloudflareinsights.com', ...MESURE].includes(o)), []);
});

test('politique générale : aucun script intégré n’est permis, et aucune page n’en contient', () => {
  for (const motif of ['/*', '/reserver/*']) assert.doesNotMatch(directive(politique(motif), 'script-src').join(' '), /unsafe|\*|data:|blob:/, motif);
  for (const f of readdirSync('public', { recursive: true }).map(String).filter((x) => x.endsWith('.html'))) {
    const page = readFileSync(`public/${f}`, 'utf8');
    for (const [balise] of page.matchAll(/<script\b[^>]*>/gi)) assert.match(balise, /\ssrc="\//, `${f} : ${balise}`);
    assert.doesNotMatch(page, /\son[a-z]+="|href="javascript:/i, f);
  }
});

test('HTTPS imposé : au moins une semaine, et jamais « preload » avant un an', () => {
  const hsts = bloc('/*').find((l) => l.startsWith('Strict-Transport-Security:')), age = Number(hsts.match(/max-age=(\d+)/)[1]);
  assert.ok(age >= 604_800); if (age < 31_536_000) assert.doesNotMatch(hsts, /preload/);
});

test('mesure d’audience : chaque page peut joindre PostHog en Europe, et aucun script ne vient de chez eux', () => {
  for (const motif of ['/*', '/reserver/*']) {
    for (const m of MESURE) assert.ok(directive(politique(motif), 'connect-src').includes(m), `${motif} ${m}`);
    assert.ok(!directive(politique(motif), 'script-src').some((x) => x.includes('posthog')), motif);
  }
});

test('les pages à jeton ne sont jamais mises en cache ni transmises par le référent', () => {
  assert.ok(bloc('/reserver/gerer/*').includes('Referrer-Policy: no-referrer'));
  assert.ok(bloc('/reserver/gerer/*').includes('Cache-Control: no-store'));
  assert.ok(bloc('/reserver/confirmation/*').includes('Cache-Control: no-store'));
});

// Pas d'indexation des pages de réservation jusqu'à l'ouverture publique. À RETIRER AU LANCEMENT : ce bloc de tests, la ligne
// X-Robots-Tag de /reserver/* et la balise robots de public/reserver/index.html.
const PAGES_RESERVATION = ['public/reserver/index.html', 'public/reserver/confirmation/index.html', 'public/reserver/gerer/index.html'];

test('référencement : les trois pages de réservation portent la balise noindex, et l’en-tête de /reserver/* la double', () => {
  for (const page of PAGES_RESERVATION) assert.match(readFileSync(page, 'utf8'), /<meta name="robots" content="[^"]*\bnoindex\b[^"]*">/, `${page} doit porter noindex`);
  assert.ok(bloc('/reserver/*').some((l) => /^X-Robots-Tag:\s*noindex\b/.test(l)), 'X-Robots-Tag: noindex dans le bloc /reserver/*');
});

test('référencement : la page d’accueil et le reste du site restent indexables (jamais de noindex par défaut)', () => {
  assert.doesNotMatch(readFileSync('public/index.html', 'utf8'), /<meta name="robots"[^>]*noindex/i);
  assert.ok(!bloc('/*').some((l) => /^X-Robots-Tag:/i.test(l)), 'le bloc général /* ne doit pas désindexer le site entier');
});

test('référencement : aucun robots.txt n’interdit /reserver/ (un moteur qui ne peut pas lire la page ne voit pas son noindex)', () => {
  if (!existsSync('public/robots.txt')) return;
  assert.doesNotMatch(readFileSync('public/robots.txt', 'utf8'), /Disallow:\s*\/reserver/i);
});
