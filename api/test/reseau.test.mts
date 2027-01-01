import { test } from 'node:test';
import assert from 'node:assert/strict';
import { adresseVisiteur, cookieDeMarque, limitesDe, lireMarque, nouvelleMarque, numeroReel, reseau } from '../src/reseau.mts';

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

test('marque : illisible par un script, refusée si elle est modifiée, recopiée avec une autre date ou périmée', () => {
  const m = nouvelleMarque('s1', 'R1', '2027-01-01'), cookie = cookieDeMarque('s1', m), valeur = cookie.split(';')[0]!;
  for (const attribut of ['Secure', 'HttpOnly', 'SameSite=Strict', 'Path=/']) assert.ok(cookie.includes(attribut), attribut);
  assert.doesNotMatch(cookie, /R1|Domain/);
  assert.deepEqual(lireMarque('s1', ['autre=1', valeur], '2027-01-30'), m);
  assert.equal(lireMarque('s1', [valeur], '2027-01-31'), undefined, 'périmée');
  assert.equal(lireMarque('s2', [valeur], '2027-01-02'), undefined);
  assert.equal(lireMarque('s1', [valeur.replace('2027-01-01', '2027-01-20')], '2027-01-21'), undefined);
  assert.equal(lireMarque('s1', undefined, '2027-01-02'), undefined);
});

test('limites : un même numéro écrit autrement est le même ; rien n’est lisible', () => {
  for (const n of ['06 12 34 56 78', '+33612345678', '0033612345678', '+33 (0)6 12 34 56 78', '33612345678']) assert.equal(numeroReel(n), '33612345678', n);
  assert.equal(numeroReel('+212612345678'), '212612345678');
  const marque = nouvelleMarque('s', 'R', '2027-01-01');
  const l = limitesDe('s', { email: 'a.b+1@gmail.com', whatsapp: '0612345678', marque, ip: '203.0.113.7' });
  assert.deepEqual(l.map((x) => [x.nom, x.maximum]), [['email', 1], ['appareil', 1], ['numero', 1], ['connexion', 3]]);
  assert.doesNotMatch(JSON.stringify(l), /gmail|612345678|203\.0/);
  assert.equal(limitesDe('s', { email: 'ab@gmail.com', whatsapp: null, marque, ip: undefined })[0]!.cle, l[0]!.cle);
});
