import { test } from 'node:test';
import assert from 'node:assert/strict';
import { duree, legendePassage, nomsCibles, pluriel, tauxAffiche } from '../js/mots-pilotage.js';

test('pilotage : sous trente personnes, on montre les personnes et non un pourcentage', () => {
  assert.equal(tauxAffiche({ sur: 0, restent: 0 }), '–');
  assert.equal(tauxAffiche({ sur: 29, restent: 10 }), '10 sur 29');
  assert.equal(tauxAffiche({ sur: 30, restent: 10 }), '33 %');
});

test('pilotage : chaque passage se raconte en une phrase, au singulier comme au pluriel, avec ou sans comparaison', () => {
  assert.equal(legendePassage({ cle: 'heure', sur: 96, restent: 61, avant: { sur: 82, restent: 70 } }), '61 personnes ont choisi une heure, sur 96. Les sept jours d’avant : 70 sur 82.');
  assert.equal(legendePassage({ cle: 'reserve', sur: 2, restent: 1, avant: { sur: 0, restent: 0 } }), '1 personne a réservé, sur 2. Rien à comparer pour l’instant.');
  assert.match(legendePassage({ cle: 'venu', sur: 0, restent: 0, avant: { sur: 0, restent: 0 } }), /À traiter/);
});

test('pilotage : les durées et les noms se lisent', () => {
  assert.equal(duree('2027-01-01T03:12:00Z', '2027-01-01T03:12:20Z'), 'Moins d’une minute');
  assert.equal(duree('2027-01-01T03:12:00Z', '2027-01-01T03:14:00Z'), '2 min');
  assert.equal(duree('2027-01-01T03:12:00Z', '2027-01-01T04:17:00Z'), '1 h 05');
  assert.equal(duree('', '2027-01-01T04:17:00Z'), 'Moins d’une minute');
  assert.equal(nomsCibles(['le site', 'l’API']), 'le site, l’API'); assert.equal(nomsCibles([]), 'à préciser');
  assert.equal(pluriel(0, 'réservation'), '0 réservation'); assert.equal(pluriel(2, 'place libre', 'places libres'), '2 places libres');
});
