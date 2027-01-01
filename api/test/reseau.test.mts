import { test } from 'node:test';
import assert from 'node:assert/strict';
import { adresseVisiteur, lundi, quotasDe, reseau } from '../src/reseau.mts';

test('réseau : l’en-tête de Cloudflare n’est cru que s’il vient de Cloudflare', () => {
  assert.equal(adresseVisiteur('172.68.1.2', '198.51.100.7'), '198.51.100.7');
  assert.equal(adresseVisiteur('2a06:98c0::1', '2001:db8::1'), '2001:db8::1');
  assert.equal(adresseVisiteur('203.0.113.9', '198.51.100.7'), '203.0.113.9', 'une fausse adresse écrite par l’appelant est ignorée');
  assert.equal(adresseVisiteur('172.68.1.2', 'n’importe quoi'), '172.68.1.2');
  assert.equal(adresseVisiteur(undefined, '198.51.100.7'), undefined);
});

test('réseau : en IPv6, tout un foyer compte pour un', () => {
  assert.equal(reseau('2001:db8:1:2:aaaa::1'), reseau('2001:0db8:0001:0002:ffff:1:2:3'));
  assert.equal(reseau('2001:db8::1'), '2001:db8:0:0::/64');
  assert.notEqual(reseau('2001:db8:1:2::1'), reseau('2001:db8:1:3::1'));
  assert.equal(reseau('203.0.113.7'), '203.0.113.7');
});

test('réseau : deux compteurs, l’appareil par semaine et la connexion par jour, qui dépendent du secret', () => {
  const cles = (...a: Parameters<typeof quotasDe>) => quotasDe(...a).map((q) => q.cle);
  const [appareil, connexion] = cles('s1', '203.0.113.7', 'A', '2026-12-30');
  assert.equal(cles('s1', '203.0.113.7', 'A', '2027-01-02')[0], appareil, 'même semaine, à cheval sur deux années');
  assert.notEqual(cles('s1', '203.0.113.7', 'A', '2027-01-02')[1], connexion);
  assert.notEqual(cles('s1', '203.0.113.7', 'B', '2026-12-30')[0], appareil);
  assert.notEqual(cles('s2', '203.0.113.7', 'A', '2026-12-30')[0], appareil);
  assert.deepEqual(quotasDe('s1', undefined, 'A', '2026-12-30'), []);
  assert.equal(lundi('2027-01-03'), '2026-12-28'); assert.equal(lundi('2027-01-04'), '2027-01-04');
});
