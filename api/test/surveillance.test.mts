import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { cibles, surveiller, verifierCible, type DependancesSurveillance, type Deploiement, type Etat, type PanneFinie, type Resultat } from '../src/surveillance.mts';
import { CLES_ALERTE, creerBattement, creerIlert } from '../src/ilert.mts';
import { creerHebergeur, lireConfigurationSurveillance } from '../src/surveillance-lambda.mts';

const MIN = 60_000;
const T0 = new Date('2027-01-16T02:12:00.000Z'); // 3 h 12 à Paris
const a = (min: number) => new Date(T0.getTime() + min * MIN).toISOString();
const BON: Resultat[] = [{ nom: 'site', ok: true }, { nom: 'reservation', ok: true }, { nom: 'api', ok: true }];
const SITE: Resultat[] = [{ nom: 'site', ok: false, motif: 'code 500' }, { nom: 'reservation', ok: true }, { nom: 'api', ok: true }];
const API: Resultat[] = [{ nom: 'site', ok: true }, { nom: 'reservation', ok: true }, { nom: 'api', ok: false, motif: 'code 500' }];

function monde(o: { mode?: 'observation' | 'actif'; enLigneDepuis?: number; sansHebergeur?: boolean; casse?: string[] } = {}) {
  const m = { resultats: BON, minute: 0, etat: { panne: false } as Etat, actions: [] as string[], passages: [] as { vuLe: string; panne?: PanneFinie }[], courriels: [] as { sujet: string; texte: string }[] };
  const casse = new Set(o.casse ?? []);
  const agir = (nom: string) => async () => { if (casse.has(nom)) throw new Error(nom); m.actions.push(nom); };
  const versions: Deploiement[] = [
    { id: 'echouee', creeLe: a(-20), reussi: false }, { id: 'neuve', creeLe: a(-(o.enLigneDepuis ?? 5)), reussi: true },
    { id: 'ancienne', creeLe: a(-9000), reussi: true }, { id: 'avant', creeLe: a(-3000), reussi: true },
  ];
  const d: DependancesSurveillance = {
    mode: o.mode ?? 'actif', verifier: async () => m.resultats,
    lireEtat: async () => { if (casse.has('lire')) throw new Error('lire'); return m.etat; },
    ecrireEtat: async (e) => { if (casse.has('ecrire')) throw new Error('ecrire'); m.etat = e; },
    noterPassage: async (vuLe, panne) => { if (casse.has('passage')) throw new Error('passage'); m.passages.push({ vuLe, ...(panne ? { panne } : {}) }); },
    sonner: agir('sonner'), cesser: agir('cesser'), battre: agir('battre'),
    ...(o.sansHebergeur ? {} : { hebergeur: { actuel: async () => versions[1]!, precedents: async () => versions, revenir: async (id: string) => { if (casse.has('revenir')) throw new Error('revenir'); m.actions.push(`revenir:${id}`); } } }),
    envoyer: async (e) => { if (casse.has('courriel')) throw new Error('courriel'); m.courriels.push(e); },
    destinataire: 'equipe@exemple.fr', maintenant: () => new Date(T0.getTime() + m.minute * MIN), journal: () => {},
  };
  const passer = async (minute: number, resultats: Resultat[]) => { m.minute = minute; m.resultats = resultats; m.actions.length = 0; return surveiller(d); };
  return { m, passer };
}

test('tout va bien : un battement, et rien d’autre', async () => {
  const { m, passer } = monde();
  assert.deepEqual(await passer(0, BON), { action: 'rien' });
  assert.deepEqual(m.actions, ['battre']); assert.equal(m.courriels.length, 0);
});

test('panne juste après une mise en ligne : la dernière version réussie revient, personne n’est réveillé', async () => {
  const { m, passer } = monde();
  assert.deepEqual(await passer(0, SITE), { action: 'retour' });
  assert.deepEqual(m.actions, ['revenir:avant', 'battre']);
  assert.deepEqual(await passer(1, BON), { action: 'reparee' });
  assert.ok(!m.actions.includes('sonner') && !m.actions.includes('cesser'));
  assert.equal(m.courriels.length, 1);
  assert.match(m.courriels[0]!.texte, /03 h 12 à 03 h 13/); assert.match(m.courriels[0]!.texte, /revenu tout seul/);
});

test('le retour ne suffit pas : deux minutes de patience, puis l’alarme, une seule fois', async () => {
  const { m, passer } = monde();
  await passer(0, SITE);
  assert.deepEqual(await passer(1, SITE), { action: 'attente' }); assert.deepEqual(m.actions, ['battre']);
  assert.deepEqual(await passer(2, SITE), { action: 'alarme' }); assert.deepEqual(m.actions, ['sonner', 'battre']);
  assert.deepEqual(await passer(3, SITE), { action: 'attente' }); assert.deepEqual(m.actions, ['battre']);
  await passer(9, BON); assert.deepEqual(m.actions, ['cesser', 'battre']);
  assert.equal(m.etat.panne, false);
});

test('panne sans mise en ligne récente, ou de l’API seule : l’alarme tout de suite, jamais de retour', async () => {
  const vieux = monde({ enLigneDepuis: 31 }); await vieux.passer(0, SITE); assert.deepEqual(vieux.m.actions, ['sonner', 'battre']);
  const api = monde(); await api.passer(0, API); assert.deepEqual(api.m.actions, ['sonner', 'battre']);
  const sans = monde({ sansHebergeur: true }); await sans.passer(0, SITE); assert.deepEqual(sans.m.actions, ['sonner', 'battre']);
});

test('jamais deux retours en 24 heures, même après une réparation', async () => {
  const { m, passer } = monde();
  await passer(0, SITE); await passer(1, BON);
  await passer(5, SITE); assert.deepEqual(m.actions, ['sonner', 'battre']);
});

test('un retour refusé par Cloudflare fait sonner l’alarme', async () => {
  const { m, passer } = monde({ casse: ['revenir'] });
  await passer(0, SITE); assert.deepEqual(m.actions, ['sonner', 'battre']);
});

test('ni l’e-mail, ni l’état ne peuvent faire taire l’alarme', async () => {
  for (const casse of [['courriel'], ['lire'], ['ecrire'], ['courriel', 'lire', 'ecrire']]) {
    const { m, passer } = monde({ casse, sansHebergeur: true });
    await passer(0, SITE); assert.ok(m.actions.includes('sonner'), casse.join());
  }
});

test('une alarme qui n’a pas pu partir supprime le battement, puis elle est retentée', async () => {
  const { m, passer } = monde({ casse: ['sonner'], sansHebergeur: true });
  await passer(0, API); assert.deepEqual(m.actions, []);
  assert.equal(m.etat.alarme, false);
  assert.deepEqual(await passer(1, API), { action: 'alarme' });
});

test('observation : rien ne sonne, rien n’est modifié, et l’e-mail le dit', async () => {
  const { m, passer } = monde({ mode: 'observation' });
  await passer(0, SITE); assert.deepEqual(m.actions, ['battre']);
  assert.match(m.courriels[0]!.sujet, /^\[Observation\]/); assert.match(m.courriels[0]!.texte, /aurait sonné/);
  await passer(3, BON); assert.deepEqual(m.actions, ['battre']); assert.equal(m.courriels.length, 2);
});

test('les vraies pages du site sont reconnues, une page d’erreur ne l’est pas', () => {
  const [site, reservation, api] = cibles('https://horsfiltre.fr', 'https://api.horsfiltre.fr');
  assert.ok(site!.attendu(200, readFileSync('public/index.html', 'utf8')));
  assert.ok(reservation!.attendu(200, readFileSync('public/reserver/index.html', 'utf8')));
  assert.ok(!site!.attendu(200, '<title>Erreur</title>')); assert.ok(!site!.attendu(500, readFileSync('public/index.html', 'utf8')));
  assert.ok(api!.attendu(200, '{"creneaux":[]}')); assert.ok(!api!.attendu(200, 'non')); assert.ok(!api!.attendu(200, '{}'));
});

test('un raté isolé est oublié, trois ratés de suite font une panne', async () => {
  const [site] = cibles('https://s.fr', 'https://a.fr'); const page = '<title>Hors Filtre</title>';
  const suite = (codes: number[]) => { let i = 0; return (async () => new Response(page, { status: codes[i++]! })) as unknown as typeof fetch; };
  const attendre = async () => {};
  assert.deepEqual(await verifierCible(site!, { fetchImpl: suite([500, 500, 200]), attendre }), { nom: 'site', ok: true });
  assert.deepEqual(await verifierCible(site!, { fetchImpl: suite([500, 502, 503]), attendre }), { nom: 'site', ok: false, motif: 'code 503' });
  const coupe = (async () => { throw new TypeError('fetch failed'); }) as unknown as typeof fetch;
  assert.equal((await verifierCible(site!, { fetchImpl: coupe, attendre })).motif, 'connexion impossible');
});

test('ilert : la même clé d’alerte pour sonner et pour cesser, et un refus est une erreur', async () => {
  const vus: { url: string; corps: Record<string, unknown> }[] = [];
  const f = (async (url: string, o: RequestInit) => { vus.push({ url, corps: o.body ? JSON.parse(String(o.body)) : {} }); return new Response('', { status: 202 }); }) as unknown as typeof fetch, i = creerIlert('cle-a', CLES_ALERTE.site, f);
  await i.sonner('Résumé', 'Détails'); await i.cesser(); await creerBattement('cle/b', f)();
  assert.equal(vus[0]!.corps.alertKey, 'horsfiltre-production', 'la clé d’alerte de la surveillance ne change jamais : une alarme ouverte avant une mise à jour doit pouvoir se fermer après');
  assert.equal(vus[0]!.corps.eventType, 'ALERT'); assert.equal(vus[0]!.corps.priority, 'HIGH'); assert.equal(vus[1]!.corps.eventType, 'RESOLVE');
  assert.equal(vus[0]!.corps.alertKey, vus[1]!.corps.alertKey); assert.equal(vus[2]!.url, 'https://beat.ilert.com/api/pings/cle%2Fb');
  await assert.rejects(creerIlert('a', CLES_ALERTE.site, (async () => new Response('', { status: 401 })) as unknown as typeof fetch).sonner('x', 'y'), /401/);
});

test('Cloudflare : le retour vise la bonne adresse, et un échec annoncé est une erreur', async () => {
  const vus: string[] = [];
  const f = (corps: unknown) => (async (url: string, o: RequestInit) => { vus.push(`${o.method} ${new URL(url).pathname}`); return Response.json(corps); }) as unknown as typeof fetch;
  const c = { compte: 'c1', projet: 'horsfiltre', jeton: 'j' };
  await creerHebergeur(c, f({ success: true, result: { id: 'x' } })).revenir('d1');
  assert.equal(vus[0], 'POST /client/v4/accounts/c1/pages/projects/horsfiltre/deployments/d1/rollback');
  const lu = await creerHebergeur(c, f({ success: true, result: [{ id: 'd', created_on: a(0), latest_stage: { name: 'build', status: 'success' } }] })).precedents();
  assert.equal(lu[0]!.reussi, false);
  await assert.rejects(creerHebergeur(c, f({ success: false })).revenir('d1'), /refusée/);
});

test('configuration : un mode inconnu ou un Cloudflare à moitié rempli est refusé', () => {
  const env = { MODE: 'observation', URL_SITE: 'https://s', URL_API: 'https://a', TABLE_ETAT: 't', EXPEDITEUR: 'e', ENSEMBLE_CONFIGURATION: 'c', DESTINATAIRE: 'd', PARAM_CLE_ALARME: 'x', PARAM_CLE_BATTEMENT: 'y' };
  assert.equal(lireConfigurationSurveillance(env).cloudflare, undefined);
  assert.throws(() => lireConfigurationSurveillance({ ...env, MODE: 'oui' }), /MODE/);
  assert.throws(() => lireConfigurationSurveillance({ ...env, CLOUDFLARE_COMPTE: 'z' }), /incomplète/);
});

test('mémoire des passages : chaque passage est noté, une panne finie une seule fois, et un échec ne fait taire ni l’alarme ni le battement', async () => {
  const { m, passer } = monde();
  await passer(0, SITE); await passer(1, BON); await passer(2, BON);
  assert.equal(m.passages.length, 3); assert.deepEqual(m.passages.map((x) => !!x.panne), [false, true, false]);
  assert.deepEqual(m.passages[1]!.panne, { depuis: a(0), jusqua: a(1), cibles: ['le site'], retour: true, alarme: false });
  const casse = monde({ casse: ['passage'] });
  await casse.passer(0, BON); assert.deepEqual(casse.m.actions, ['battre']);
});
