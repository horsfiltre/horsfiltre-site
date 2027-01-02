import assert from 'node:assert/strict';
import test from 'node:test';
import { budget, lignesCout, muette, resume } from '../js/mots-plateforme.js';

const T = Date.parse('2027-01-20T10:00:00Z'), r = (niveaux = [], x = {}) => ({ branchee: true, veille: { vuLe: new Date(T - 6e5).toISOString(), voyants: niveaux.map((niveau) => ({ niveau, phrase: 'P' })) }, ...x });
test('plateforme : le titre dit la vérité, la plus grave d’abord, et un silence n’est jamais une bonne nouvelle', () => {
  assert.equal(resume(r(['ok', 'ok']), T).titre, 'Tout va bien.'); assert.equal(resume(r(['ok', 'a_voir']), T).titre, 'Une chose à voir.'); assert.equal(resume(r(['a_voir', 'a_voir']), T).titre, 'Deux choses à voir.'); assert.equal(resume(r(['a_voir', 'grave']), T).niveau, 'grave');
  assert.equal(resume(r(['ok']), T + 3.6e6).niveau, 'muet'); assert.equal(muette({ branchee: true, veille: null }, T), true); assert.equal(resume({ branchee: false, veille: null }, T).niveau, 'muet');
  assert.match(resume(r(['ok'], { sante: { enPanne: { cibles: ['le site'] } } }), T).sous, /le site/);
});
test('plateforme : le coût tient en quelques lignes', () => {
  assert.deepEqual(lignesCout([{ nom: 'a', n: .5 }, { nom: 'b', n: .004 }, { nom: 'c', n: .002 }]).map((x) => x.nom), ['a', 'Tout le reste']); assert.deepEqual(lignesCout([{ nom: 'b', n: .004 }]), []); assert.deepEqual(lignesCout([]), []);
  assert.deepEqual(budget({ depense: 9, prevu: 12, budget: 5 }), { depense: 100, prevu: 100 });
});
