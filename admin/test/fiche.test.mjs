// L'écran d'une offre et la fiche, dessinés pour de vrai : aucun travail réclamé sur ce qui est passé ou fini.
import test from 'node:test';
import assert from 'node:assert/strict';
import { lu, poserPage } from '../../coulisses/test/page-factice.mjs';

const body = poserPage(); globalThis.sessionStorage = globalThis.localStorage;
const { monter } = await import('../js/vues/candidats.js');
const le = (n) => new Date(Date.now() + n * 86_400_000).toISOString();
async function dessiner(detail, { etape = 'entretien', entretien, rendezvous = [], autres = [] } = {}) {
  const c = { id: 'A', entreprise: 'Atelier Nord', poste: 'Assistante', lien: 'https://exemple.fr/offre', etape, envoyeeLe: le(-9), bougeLe: le(-2), etoffe: 0, documents: {}, impression: null, version: 1 };
  const r = { '/m/candidatures': { candidatures: [c], taches: [] }, '/a-faire': autres, '/m/cv': { bases: [], offres: [], aides: [], consignes: false }, '/m/entretiens': { entretiens: entretien ? [{ id: 'e', candidatureId: 'A', type: 'rh', lieu: '', questions: '', retour: null, finie: false, entreprise: 'Atelier Nord', ...entretien }] : [] }, '/m/rendez-vous': { rendezvous }, '/m/parcours': { bloquait: '', acompte: 'a_venir', solde: 'sans_objet', version: 0 } };
  const get = async (u) => (u === '/v1/admin/candidats' ? [{ id: 'L', prenom: 'Lina', recherche: 'alternance', etat: 'actif', email: 'lina@exemple.fr', derniereVisite: le(-1), aFaire: [] }] : r[u.replace('/v1/admin/candidats/L', '')] ?? {});
  body.replaceChildren(); const el = document.createElement('main'); body.append(el);
  const fin = await monter(el, { api: { get, put: get, post: get }, annoncer() {}, signaler(e) { throw e; }, dialogue() {}, actualiserConflits() {} }, detail); fin?.();
  return lu(el);
}
test('offre finie : rien à imprimer, à écrire ni à préparer', async () => {
  for (const etape of ['refusee', 'signee']) { const t = await dessiner('L/A', { etape, entretien: { debut: le(2), finie: true } }); assert.match(t, /Cette candidature est finie/); assert.doesNotMatch(t, /À écrire|à écrire|À imprimer/, etape); }
  assert.match(await dessiner('L/A', { etape: 'envoyee' }), /À imprimer.*À écrire/);
});
test('entretien passé : plus de questions à écrire, mais un récit attendu', async () => {
  for (const d of ['L/A', 'L']) { const t = await dessiner(d, { entretien: { debut: le(-1) } }); assert.match(t, /Pas encore raconté/); assert.doesNotMatch(t, /Questions à écrire/); }
  assert.match(await dessiner('L/A', { entretien: { debut: le(1) } }), /Questions à écrire/);
});
test('fiche : deux messages se disent deux, et des heures passées ne se choisissent plus', async () => {
  const r = { id: 'r', type: 'point', etat: 'propose', candidatureId: null, entreprise: null, debut: null, fini: false, avec: null, bilan: null };
  const t = await dessiner('L', { autres: [{ quoi: 'message', depuis: le(-.1), candidatureId: null, titre: null, nombre: 2 }], rendezvous: [{ ...r, propose: [le(-1)] }] });
  assert.match(t, /2 messages À lire\./); assert.doesNotMatch(t, /Un message/); assert.match(t, /Les heures proposées sont passées/); assert.doesNotMatch(t, /doit choisir/);
});
