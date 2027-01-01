import { test } from 'node:test';
import assert from 'node:assert/strict';
import { StockageMemoire, empreinteEmail, type Issue, type Reservation } from '../../shared/src/index.mts';
import { bilanDu, envoyerBilan, messageLundi, messageVendredi } from '../src/bilans.mts';
import { canalDe } from '../src/canaux.mts';
import { creerObservation } from '../src/observation.mts';
import { construirePilotage, lirePilotage, originesDe, pireBaisse, type Passage, type Pilotage } from '../src/pilotage.mts';
import { creerMesure, requeteChemin, requeteDetails, type LigneChemin, type Mesure } from '../src/posthog.mts';

const MAINTENANT = new Date('2027-01-15T16:00:00Z'); // vendredi, 17 h à Paris
const JOUR = 86_400_000;
const le = (jours: number) => new Date(MAINTENANT.getTime() + jours * JOUR).toISOString();
const ligne = (visites: number, agenda: number, heure: number, reserve: number): LigneChemin => ({ visites, agenda, heure, reserve, telephone: Math.round(visites / 2) });
const DETAILS = { depart: [{ nom: '/prix/', n: 9, r: 0 }], origine: [], entree: [{ nom: '/', n: 12, r: 2 }], touche: [], blocage: [{ nom: '$rageclick', n: 1, r: 0 }] };
const mesure = (maintenant: LigneChemin, avant: LigneChemin): Mesure => ({ chemin: async () => ({ maintenant, avant }), details: async () => structuredClone(DETAILS) });
const EN_PANNE: Mesure = { chemin: async () => { throw new Error('x'); }, details: async () => { throw new Error('x'); } };

let n = 0;
function reserver(s: StockageMemoire, o: { debut: number; cree: number; issue?: Issue; statut?: 'confirmee' | 'annulee' }) {
  const id = `r${++n}`, debut = le(o.debut), email = `${id}@exemple.fr`;
  const r: Reservation = { id, creneauId: `c${n}`, accompagnantId: 'ilyas', debut, fin: new Date(Date.parse(debut) + 1_800_000).toISOString(), statut: o.statut ?? 'confirmee', prenom: 'Lina', email, empreinteEmail: empreinteEmail(email),
    recherche: 'stage', canal: 'visio', whatsapp: null, motivation: 'texte privé', fuseau: 'Europe/Paris', creeLe: le(o.cree), ...(o.issue ? { issue: o.issue } : {}) };
  s.reservations.set(id, r);
}
const place = (s: StockageMemoire, jours: number, statut: 'libre' | 'reserve' = 'libre') => { const id = `p${++n}`; s.creneaux.set(id, { id, accompagnantId: 'ilyas', debut: le(jours), fin: le(jours + 0.02), statut, origine: 'ponctuel', regleId: null, reservationId: null } as never); };

test('canaux : les noms de domaine et les étiquettes de lien deviennent des noms que l’on comprend', () => {
  const attendus: [string, string, string][] = [['l.instagram.com', 'Instagram', 'reseau'], ['www.tiktok.com', 'TikTok', 'reseau'], ['com.linkedin.android', 'LinkedIn', 'reseau'], ['lm.facebook.com', 'Facebook', 'reseau'], ['t.co', 'X', 'reseau'], ['x.com', 'X', 'reseau'],
    ['chatgpt.com', 'ChatGPT', 'ia'], ['www.perplexity.ai', 'Perplexity', 'ia'], ['gemini.google.com', 'Gemini', 'ia'], ['copilot.microsoft.com', 'Copilot', 'ia'], ['claude.ai', 'Claude', 'ia'], ['www.google.fr', 'Google', 'moteur'], ['www.bing.com', 'Bing', 'moteur'],
    ['$direct', 'Lien direct', 'direct'], ['', 'Lien direct', 'direct'], ['www.exemple.fr', 'exemple.fr', 'site'], ['netflix.com', 'netflix.com', 'site'], ['tax.com', 'tax.com', 'site'], ['contact.com', 'contact.com', 'site']];
  for (const [brut, nom, famille] of attendus) assert.deepEqual(canalDe(brut), { nom, famille }, brut);
});

test('origines : un même réseau est réuni, notre propre site n’en est pas une, les réservations passent devant', () => {
  const o = originesDe([{ nom: '$direct', n: 50, r: 0 }, { nom: 'instagram.com', n: 5, r: 1 }, { nom: 'l.instagram.com', n: 7, r: 1 }, { nom: 'horsfiltre.fr', n: 9, r: 9 }]);
  assert.deepEqual(o, [{ nom: 'Instagram', famille: 'reseau', visites: 12, reservations: 2 }, { nom: 'Lien direct', famille: 'direct', visites: 50, reservations: 0 }]);
});

test('requêtes : des totaux par jour, jamais un identifiant dans le résultat, et seules des dates y entrent', () => {
  const q = requeteChemin(new Date(le(-14)), new Date(le(-7)), MAINTENANT), d = requeteDetails(new Date(le(-7)), MAINTENANT);
  for (const t of [q, d]) { assert.doesNotMatch(t, /\$ip|email|person\b|SELECT distinct_id, count/); assert.match(t, /toDateTime\('2027-01-15 16:00:00', 'UTC'\)/); }
  assert.equal(d.split(' UNION ALL ').length, 5);
});

test('mesure : la clé part seulement dans l’en-tête, une erreur ne révèle rien, une réponse étrange est refusée', async () => {
  const appels: { url: string; init: RequestInit }[] = [];
  const faux = (statut: number, corps: unknown) => (async (url: string, init: RequestInit) => { appels.push({ url, init }); return new Response(JSON.stringify(corps), { status: statut }); }) as unknown as typeof fetch;
  const o = { cle: 'phx_secret', projet: '428754' };
  const m = creerMesure({ ...o, fetchImpl: faux(200, { results: [['maintenant', 10, 4, 3, 2, 8], ['autre', 1, 1, 1, 1, 1], ['avant', '7', null, -3, 'x', 1]] }) });
  assert.deepEqual(await m.chemin(new Date(le(-14)), new Date(le(-7)), MAINTENANT), { maintenant: { visites: 10, agenda: 4, heure: 3, reserve: 2, telephone: 8 }, avant: { visites: 7, agenda: 0, heure: 0, reserve: 0, telephone: 1 } });
  assert.equal(appels[0]!.url, 'https://eu.posthog.com/api/projects/428754/query/');
  assert.ok(!String(appels[0]!.init.body).includes('phx_secret'));
  await assert.rejects(creerMesure({ ...o, fetchImpl: faux(401, { detail: 'phx_secret' }) }).chemin(MAINTENANT, MAINTENANT, MAINTENANT), (e: Error) => !e.message.includes('secret') && e.name === 'PostHog401');
  await assert.rejects(creerMesure({ ...o, fetchImpl: faux(200, { autre: 1 }) }).details(MAINTENANT, MAINTENANT), /inattendue/);
  const d = await creerMesure({ ...o, fetchImpl: faux(200, { results: [['origine', 'tiktok', 3, 1], ['constructor', 'x', 1, 0], ['depart', '/', 9, 0]] }) }).details(MAINTENANT, MAINTENANT);
  assert.deepEqual(d, { depart: [{ nom: '/', n: 9, r: 0 }], origine: [{ nom: 'tiktok', n: 3, r: 1 }], entree: [], touche: [], blocage: [] });
});

test('baisse : on désigne le pire passage, et on se tait quand il y a trop peu de monde', () => {
  const p = (cle: Passage['cle'], sur: number, restent: number, surAvant: number, restentAvant: number): Passage => ({ cle, nom: cle, sur, restent, avant: { sur: surAvant, restent: restentAvant } });
  assert.equal(pireBaisse([p('agenda', 400, 90, 400, 100), p('heure', 90, 40, 100, 80)])?.cle, 'heure');
  assert.equal(pireBaisse([p('heure', 20, 1, 20, 18)]), undefined);
  assert.equal(pireBaisse([p('agenda', 400, 99, 400, 100)]), undefined);
  assert.equal(pireBaisse([p('agenda', 400, 200, 400, 100)]), undefined);
});

test('pilotage : les réservations viennent de notre base, les visites de la mesure, et rien de personnel n’en sort', async () => {
  const s = new StockageMemoire();
  reserver(s, { debut: -2, cree: -5, issue: 'accompagne' }); reserver(s, { debut: -3, cree: -6, issue: 'absent' }); reserver(s, { debut: -1, cree: -4 }); // pas encore décidé
  reserver(s, { debut: 3, cree: -1 }); reserver(s, { debut: 4, cree: -1, statut: 'annulee' }); reserver(s, { debut: -9, cree: -10, issue: 'sans_suite' });
  place(s, 2); place(s, 3, 'reserve'); place(s, 12);
  const p = await construirePilotage({ stockage: s, mesure: mesure(ligne(400, 100, 40, 30), ligne(400, 100, 80, 60)) }, MAINTENANT);
  assert.equal(p.titre, 'On perd du monde à l’agenda.');
  assert.deepEqual(p.passages.map((x) => [x.cle, x.restent, x.sur]), [['agenda', 100, 400], ['heure', 40, 100], ['reserve', 30, 40], ['venu', 1, 2], ['accompagne', 1, 1]]);
  assert.deepEqual([p.reservations.total, p.reservations.avant, p.reservations.annulees], [5, 1, 1]);
  assert.deepEqual(p.reservations.recherches, [{ recherche: 'stage', n: 5 }]);
  assert.deepEqual([p.placesLibres, p.placesPrises, p.prochainLibre], [1, 1, le(2)]);
  assert.equal(p.semaines.length, 8); assert.equal(p.semaines.reduce((t, x) => t + x.reservees, 0), 6);
  assert.equal(p.details.depart[0]!.nom, 'Prix'); assert.match(p.details.blocage[0]!.nom, /Clics répétés/);
  assert.doesNotMatch(JSON.stringify(p), /Lina|exemple\.fr|texte privé/);
});

test('pilotage : peu de monde, pas de clé, PostHog muet, aucune place : chaque cas a ses mots', async () => {
  const s = new StockageMemoire();
  const titre = async (m?: Mesure) => (await construirePilotage({ stockage: s, mesure: m }, MAINTENANT));
  assert.equal((await titre()).titre, 'La mesure n’est pas encore branchée.');
  assert.equal((await titre(EN_PANNE)).titre, 'Les visites ne répondent pas.');
  const vide = await titre(mesure(ligne(0, 0, 0, 0), ligne(0, 0, 0, 0)));
  assert.equal(vide.titre, 'Personne n’est encore venu.'); assert.equal(vide.conseil?.lien, 'creneaux');
  place(s, 1);
  const peu = await titre(mesure(ligne(12, 1, 0, 0), ligne(0, 0, 0, 0)));
  assert.equal(peu.titre, 'Trop tôt pour conclure.'); assert.equal(peu.conseil, null);
  assert.equal((await titre(mesure(ligne(100, 50, 40, 30), ligne(100, 50, 40, 30)))).titre, 'Rien ne se dégrade.');
});

test('mémoire : dix minutes sans redemander, et les derniers chiffres connus si PostHog se tait', async () => {
  const s = new StockageMemoire(); let appels = 0;
  const bon: Mesure = { chemin: async () => { appels++; return { maintenant: ligne(50, 5, 4, 3), avant: ligne(40, 4, 3, 2) }; }, details: async () => structuredClone(DETAILS) };
  const a = (min: number) => new Date(MAINTENANT.getTime() + min * 60_000);
  await lirePilotage({ stockage: s, mesure: async () => bon }, a(0)); await lirePilotage({ stockage: s, mesure: async () => bon }, a(9));
  assert.equal(appels, 1);
  const secours = await lirePilotage({ stockage: s, mesure: async () => EN_PANNE }, a(30));
  assert.equal(secours.visites, 50); assert.equal(secours.genereLe, a(0).toISOString());
  await lirePilotage({ stockage: s, mesure: async () => bon }, a(31)); assert.equal(appels, 2);
  const sansCle = await lirePilotage({ stockage: s, mesure: async () => { throw new Error('refus'); } }, a(60));
  assert.equal(sansCle.mesure, 'absente');
});

test('mémoire : un souvenir écrit par une version précédente n’est jamais servi', async () => {
  const s = new StockageMemoire();
  await s.ecrireMemo('pilotage', { mesure: 'ok', visites: 7 } as Partial<Pilotage>, MAINTENANT.toISOString());
  const p = await lirePilotage({ stockage: s }, MAINTENANT);
  assert.ok(Array.isArray(p.semaines));
});

test('bilans : à l’heure de Paris, été comme hiver, et jamais un autre jour', () => {
  assert.equal(bilanDu(new Date('2027-01-15T16:59:00Z')), 'vendredi'); assert.equal(bilanDu(new Date('2027-01-15T17:00:00Z')), undefined);
  assert.equal(bilanDu(new Date('2027-07-16T15:00:00Z')), 'vendredi'); assert.equal(bilanDu(new Date('2027-01-18T07:05:00Z')), 'lundi');
  assert.equal(bilanDu(new Date('2027-01-19T07:05:00Z')), undefined);
});

function bilan(s: StockageMemoire, quand: Date, o: { casse?: boolean } = {}) {
  const courriels: { a: string; sujet: string; texte: string; html: string }[] = [];
  return { courriels, d: { stockage: s, envoyer: async (e: never) => { if (o.casse) throw new Error('ses'); courriels.push(e); }, destinataire: 'contact@horsfiltre.fr', urlAdministration: 'https://admin.horsfiltre.fr', maintenant: () => quand, journal: () => {},
    mesure: async () => mesure(ligne(400, 100, 40, 30), ligne(400, 100, 80, 60)) } };
}

test('bilans : un seul message, même quand la tâche repasse toutes les cinq minutes', async () => {
  const s = new StockageMemoire(), { courriels, d } = bilan(s, MAINTENANT);
  assert.equal(await envoyerBilan(d), 'vendredi'); assert.equal(await envoyerBilan(d), undefined);
  assert.equal(courriels.length, 1); assert.equal(courriels[0]!.a, 'contact@horsfiltre.fr');
  assert.match(courriels[0]!.sujet, /on perd du monde à l’agenda/); assert.match(courriels[0]!.texte, /Ce week-end, une seule chose/);
  assert.match(courriels[0]!.texte, /#pilotage/); assert.match(courriels[0]!.html, /^<p><strong>/);
});

test('bilans : le lundi dit ce qui attend, sans nommer personne', async () => {
  const s = new StockageMemoire(), lundi = new Date('2027-01-18T07:00:00Z'), { d } = bilan(s, lundi);
  reserver(s, { debut: -2, cree: -5 }); reserver(s, { debut: 5, cree: -1 });
  const m = await messageLundi(d, lundi);
  assert.match(m.sujet, /1 échange/); assert.match(m.texte, /attend votre décision/); assert.match(m.texte, /Aucune heure n’est libre/); assert.doesNotMatch(m.texte, /Lina|exemple\.fr/);
  assert.match((await messageVendredi(d, MAINTENANT)).texte, /Une visite ouvre l’agenda : 100 sur 400/);
});

test('observation : sans réglage rien ne casse ; la clé est lue une fois, et son absence n’est pas une panne', async () => {
  const clients = { ssm: () => ({ send: async () => { throw Object.assign(new Error('x'), { name: 'ParameterNotFound' }); } }) as never, document: () => ({ send: async () => ({}) }) as never };
  assert.deepEqual(creerObservation({}, clients), {});
  const env = { PARAM_CLE_MESURE: '/x', PROJET_MESURE: '1', TABLE_SURVEILLANCE: 't' };
  assert.equal(await creerObservation(env, clients).mesure!(), undefined);
  assert.deepEqual(await creerObservation(env, clients).sante!(), { vuLe: null, mode: null, enPanne: null, pannes: [] });
  let lectures = 0;
  const o = creerObservation(env, { ...clients, ssm: () => ({ send: async () => { lectures++; return { Parameter: { Value: ' cle \n' } }; } }) as never });
  await o.mesure!(); await o.mesure!(); assert.equal(lectures, 1);
  await assert.rejects(creerObservation(env, { ...clients, ssm: () => ({ send: async () => { throw new Error('refus'); } }) as never }).mesure!());
});
