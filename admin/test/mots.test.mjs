import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lienWhatsapp, motJour, phrase, titreTableau } from '../js/mots.js';
import { heureTexte } from '../js/paris.js';

const M = new Date('2027-01-01T05:30:00Z'); // vendredi 1er janvier, 6 h 30 à Paris

test('le jour d’un échange tient en un mot, à l’heure de Paris', () => {
  const cas = { '2027-01-01T20:00:00Z': 'AUJ.', '2027-01-01T23:30:00Z': 'DEMAIN', '2026-12-31T10:00:00Z': 'HIER', '2027-01-05T10:00:00Z': 'MARDI', '2027-01-07T10:00:00Z': 'JEUDI', '2027-01-08T10:00:00Z': '8 JANV.', '2026-12-26T10:00:00Z': 'SAMEDI', '2026-12-20T10:00:00Z': '20 DÉC.' };
  for (const [iso, mot] of Object.entries(cas)) assert.equal(motJour(iso, M), mot, iso);
});

test('les phrases disent ce qu’il se passe, et rien de plus', () => {
  const r = { debut: '2027-01-01T17:30:00Z', canal: 'visio' }, nbsp = '\u00a0';
  assert.equal(phrase({ type: 'echange', reservation: r }, null, M), `Échange à 18${nbsp}h${nbsp}30, en visio.`);
  assert.equal(phrase({ type: 'echange', reservation: r }, null, new Date('2027-01-01T17:40:00Z')), 'L’échange est en cours.');
  assert.equal(phrase({ type: 'agenda' }, '2027-02-01T17:00:00Z', M), 'Aucune place avant le 1er février.');
  assert.equal(phrase({ type: 'agenda' }, null, M), 'Aucune place ouverte.');
  assert.equal(heureTexte('2027-01-01T17:00:00Z'), `18${nbsp}h`);
  assert.deepEqual([0, 1, 5, 14].map(titreTableau), ['Rien à traiter.', 'Une chose à traiter.', 'Cinq choses à traiter.', '14 choses à traiter.']);
});

test('WhatsApp : un lien seulement pour un vrai numéro', () => {
  for (const n of ['06 12 34 56 78', '+33 6 12 34 56 78', '0033612345678']) assert.equal(lienWhatsapp(n), 'https://wa.me/33612345678');
  for (const n of [null, '', '12', 'javascript:alert(1)', '06/../evil']) assert.equal(lienWhatsapp(n), null, String(n));
});
