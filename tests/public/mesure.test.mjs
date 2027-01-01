import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { FICHIERS, construire } from '../../scripts/construire-mesure.mjs';
import { nettoyer, nettoyerFilm } from '../../mesure/nettoyer.js';

const lire = (f) => readFileSync(f, 'utf8');
const PAGES = ['', 'methode/', 'coulisses/', 'prix/', 'alternance/', 'stage/', 'premier-emploi/', 'freelance/', 'orientation/', 'reserver/', 'mesure/'];

test('mesure : les fichiers publiés sont exactement ceux que le code construit (npm run construire:mesure)', async () => {
  for (const [sortie, entree] of Object.entries(FICHIERS)) assert.ok(lire(sortie) === await construire(entree), sortie);
});

test('mesure : chaque page la porte une fois, les pages à lien personnel jamais, et aucune ne charge PostHog elle-même', () => {
  for (const p of PAGES) { const h = lire(`public/${p}index.html`); assert.equal(h.split('/assets/js/mesure.js').length, 2, p); assert.doesNotMatch(h, /<script[^>]*posthog/i, p); }
  for (const p of ['gerer', 'confirmation']) assert.doesNotMatch(lire(`public/reserver/${p}/index.html`), /mesure\.js/, p);
});

test('mesure : seules les informations permises partent, et les adresses perdent leurs paramètres', () => {
  const e = nettoyer({ event: '$pageview', $set: { email: 'a@b.fr' }, properties: { $pathname: '/prix/', $current_url: 'https://horsfiltre.fr/reserver/?jeton=secret#x', $ip: '203.0.113.7', utm_source: 'x', nouveaute: 1, $session_id: 's' } });
  assert.deepEqual(e, { event: '$pageview', properties: { $pathname: '/prix/', $current_url: 'https://horsfiltre.fr/reserver/', $geoip_disable: true } });
  assert.equal(nettoyer({ event: 'x', properties: { $session_id: 's' } }, true).properties.$session_id, 's');
});

test('mesure : sans accord, ni cookie ni enregistrement ; avec accord, ce qui est tapé reste masqué', () => {
  const sans = lire('mesure/source.js'), avec = lire('mesure/source-accord.js');
  assert.match(sans, /cookieless_mode: 'always'/); assert.match(sans, /disable_session_recording: true/); assert.doesNotMatch(sans, /recorder|SessionReplay/);
  assert.match(avec, /maskAllInputs: true/);
});

test('mesure : la carte annonce le rejeu de visite, et refuser reste clair, en un geste, aussi grand à lire', () => {
  const js = lire('public/assets/js/mesure.js'), css = lire('public/assets/css/accord.css');
  assert.match(js, /el\('button', 'Continuer sans accepter'\)/); assert.match(js, /el\('button', 'Accepter'\)/); assert.match(js, /rejeu de visite/);
  const taille = (c) => Number(css.match(new RegExp(`\\.accord \\.${c} \\{[^}]*font: 500 (\\d+)px`))[1]);
  assert.ok(taille('avec') - taille('sans') <= 1, 'tailles comparables'); assert.match(css, /\.accord \.sans \{[^}]*color: #1d1d1f/);
});

test('mesure : le film perd les paramètres de l’adresse, et les détails ne partent qu’avec accord', () => {
  const film = { event: '$snapshot', properties: { $snapshot_data: [{ type: 4, data: { href: 'https://horsfiltre.fr/reserver/?jeton=secret#x' } }] } };
  assert.equal(nettoyerFilm(film, { search: '?jeton=secret', hash: '#x' }).properties.$snapshot_data[0].data.href, 'https://horsfiltre.fr/reserver/');
  const e = { event: 'recherche choisie', properties: { recherche: 'stage', utm_source: 'whatsapp', $heatmap_data: { 'https://horsfiltre.fr/?a=1': [1], 'https://horsfiltre.fr/?a=2': [2] } } };
  assert.deepEqual(nettoyer(e).properties, { $geoip_disable: true });
  assert.deepEqual(nettoyer(e, true).properties, { recherche: 'stage', utm_source: 'whatsapp', $heatmap_data: { 'https://horsfiltre.fr/': [1, 2] }, $geoip_disable: true });
});
