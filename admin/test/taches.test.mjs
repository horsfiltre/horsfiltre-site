import test from 'node:test';
import assert from 'node:assert/strict';
import { adresse, chezQui, depuis, geste, quoiFaire } from '../js/taches.js';
import { ORDRE } from '../js/taches.js';
import { PRIORITES } from '../../api/src/coulisses/noyau.mts';

test('choses à faire : chacune a ses mots et son geste', () => { assert.deepEqual(ORDRE, [...PRIORITES], 'la fiche range comme le serveur'); for (const quoi of PRIORITES) { assert.notEqual(quoiFaire({ quoi }), 'À regarder', quoi); assert.notEqual(geste({ quoi }), 'Ouvrir', quoi); } assert.equal(quoiFaire({ quoi: 'message', nombre: 3 }), '3 messages à lire'); });
test('depuis : lisible d’un coup d’œil, à l’heure de Paris', () => {
  const n = new Date('2027-01-12T10:00:00Z'), d = (x, quoi = 'patch') => depuis({ quoi, depuis: x }, n);
  assert.equal(d('2027-01-12T09:59:30Z'), 'à l’instant'); assert.equal(d('2027-01-12T09:50:00Z'), 'il y a 10 min'); assert.equal(d('2027-01-12T07:00:00Z'), 'il y a 3 h'); assert.equal(d('2027-01-11T22:30:00Z'), 'hier'); assert.match(d('2027-01-13T13:00:00Z', 'entretien'), /14/);
});
test('balle : chaque offre est chez une seule personne', () => {
  assert.equal(chezQui({ etape: 'refusee' }, { quoi: 'patch' }), 'fini'); assert.equal(chezQui({ etape: 'envoyee' }, { quoi: 'patch' }), 'vous'); assert.equal(chezQui({ etape: 'envoyee' }, undefined, { proposee: {} }), 'candidat'); assert.equal(chezQui({ etape: 'prete' }), 'candidat'); assert.equal(chezQui({ etape: 'relancee' }), 'eux');
  assert.equal(adresse('A', { candidatureId: 'B' }), '#candidats/A/B'); assert.equal(adresse('A', { candidatureId: null, quoi: 'message' }), '#candidats/A/messages'); assert.equal(adresse('A', { candidatureId: null, quoi: 'relire' }), '#candidats/A/cv');
});
