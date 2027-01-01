import test from 'node:test';
import assert from 'node:assert/strict';
import { StockageMemoire, empreinteEmail, nouvelIdentifiant } from '../../shared/src/index.mts';
import { creerGestionnaire } from '../src/http.mts';
import { MagasinMemoire, ErreurVersion, rayon } from '../src/coulisses/magasin.mts';
import { MODULES } from '../src/coulisses/modules/index.mts';
import type { ModuleServeur } from '../src/coulisses/noyau.mts';
import type { Portier } from '../src/coulisses/portier.mts';

const COULISSES = 'https://coulisses.horsfiltre.fr', ADMIN = 'https://admin.horsfiltre.fr';
async function monde(o: { modules?: ModuleServeur[]; essayeurs?: string[]; ferme?: boolean; courriel?: boolean } = {}) {
  const stockage = new StockageMemoire(), magasin = new MagasinMemoire(), envoyes: string[] = [], codes: string[] = [], journal: Record<string, unknown>[] = [];
  let maintenant = new Date('2027-01-12T10:00:00Z');
  const portier: Portier = {
    inviter: async () => {}, suspendre: async () => {}, rouvrir: async () => {},
    commencer: async (email, avec) => { codes.push(email); return { session: `s-${email}`, ...(avec === 'cle' ? { cle: { challenge: 'a' } } : {}) }; },
    verifier: async (_e, s, p) => ('code' in p ? (p.code === '12345678' ? { acces: 'jeton-cognito' } : { session: `${s}+` }) : { acces: 'jeton-cognito' }),
    preparerCle: async () => ({ challenge: 'b' }), enregistrerCle: async () => {},
  };
  await stockage.ecrireAccompagnant({ id: 'ilyas', prenom: 'Ilyas', lienVisio: 'https://meet.google.com/abc-defg-hij', actif: true });
  const resa = (prenom: string, issue: 'accompagne' | null = 'accompagne') => {
    const id = nouvelIdentifiant(), email = `${prenom.toLowerCase()}@exemple.fr`;
    stockage.reservations.set(id, { id, creneauId: 'C', accompagnantId: 'ilyas', debut: '2027-01-11T10:00:00.000Z', fin: '2027-01-11T10:30:00.000Z', statut: 'confirmee', prenom, email, empreinteEmail: empreinteEmail(email), recherche: 'alternance', canal: 'visio', whatsapp: null, motivation: null, fuseau: 'Europe/Paris', creeLe: '2027-01-10T10:00:00.000Z', issue });
    return id;
  };
  const g = creerGestionnaire({
    stockage, maintenant: () => maintenant, secretJeton: 'secret-de-test-assez-long-pour-aller', verifierTurnstile: async () => 'valide' as never, prenomDe: async () => 'Ilyas',
    originesAutorisees: ['https://horsfiltre.fr'], originesAdministration: [ADMIN], originesCoulisses: [COULISSES], journal: (e) => journal.push(e),
    ...(o.ferme ? {} : { coulisses: { magasin, portier, urlCoulisses: COULISSES, inviter: async (c) => { if (o.courriel === false) return false; envoyes.push(c.email); return true; }, ...(o.modules ? { modules: o.modules } : {}), ...(o.essayeurs ? { essayeurs: o.essayeurs } : {}) } }),
  });
  const appel = async (methode: string, chemin: string, corps?: unknown, x: { cookie?: string; origine?: string; admin?: boolean; ip?: string } = {}) => {
    const r = await g({ methode, chemin, requete: {}, entetes: { origin: x.origine ?? (x.admin ? ADMIN : COULISSES), 'content-type': 'application/json' }, corps: corps === undefined ? null : JSON.stringify(corps), cookies: x.cookie ? [x.cookie] : [], ip: x.ip ?? '203.0.113.5', idRequete: 'r', ...(x.admin ? { identite: { sub: 'a', groupes: ['administrateurs'] } } : {}) });
    return { ...r, json: JSON.parse(r.corps || 'null') as any };
  };
  const ouvrir = async (prenom = 'Lina') => { const id = resa(prenom); await appel('POST', '/v1/admin/candidats', { reservationId: id }, { admin: true }); return id; };
  const entrer = async (email = 'lina@exemple.fr') => { const { json } = await appel('POST', '/v1/coulisses/connexion', { email }); const r = await appel('POST', '/v1/coulisses/entree', { defi: json.defi, code: '12345678' }); return r.cookies![0]!.split(';')[0]!; };
  return { appel, resa, ouvrir, entrer, envoyes, codes, journal, magasin, stockage, avancer: (ms: number) => { maintenant = new Date(maintenant.getTime() + ms); } };
}

test('accès : accepter envoie une invitation, et une seule, même avec deux appuis', async () => {
  const m = await monde(), id = m.resa('Lina');
  const avant = await m.appel('GET', '/v1/admin/a-traiter', undefined, { admin: true });
  assert.ok(avant.json.choses.some((c: any) => c.type === 'acces'));
  const r = await m.appel('POST', '/v1/admin/candidats', { reservationId: id }, { admin: true });
  await m.appel('POST', '/v1/admin/candidats', { reservationId: id }, { admin: true });
  assert.equal(r.statut, 200); assert.equal(r.json.etat, 'invite'); assert.deepEqual(m.envoyes, ['lina@exemple.fr']);
  const apres = await m.appel('GET', '/v1/admin/a-traiter', undefined, { admin: true });
  assert.ok(!apres.json.choses.some((c: any) => c.type === 'acces'));
});

test('accès : personne n’entre sans un oui, et un e-mail non parti reste à traiter', async () => {
  const m = await monde({ courriel: false });
  assert.equal((await m.appel('POST', '/v1/admin/candidats', { reservationId: m.resa('Sam', null) }, { admin: true })).statut, 409);
  assert.equal((await m.appel('POST', '/v1/admin/candidats', { reservationId: m.resa('Lina') }, { admin: true })).statut, 502);
  assert.ok((await m.appel('GET', '/v1/admin/a-traiter', undefined, { admin: true })).json.choses.some((c: any) => c.type === 'acces'));
  assert.equal((await m.appel('POST', '/v1/admin/candidats', { reservationId: 'x' })).statut, 401);
});

test('connexion : rien ne distingue une adresse connue d’une inconnue, et l’inconnue ne reçoit rien', async () => {
  const m = await monde(); await m.ouvrir();
  const a = await m.appel('POST', '/v1/coulisses/connexion', { email: 'lina@exemple.fr' }), b = await m.appel('POST', '/v1/coulisses/connexion', { email: 'inconnu@exemple.fr' });
  assert.equal(a.statut, b.statut); assert.deepEqual(Object.keys(a.json), Object.keys(b.json)); assert.equal(a.json.defi.length, b.json.defi.length);
  assert.deepEqual(m.codes, ['lina@exemple.fr']);
  const ra = await m.appel('POST', '/v1/coulisses/entree', { defi: a.json.defi, code: '00000000' }), rb = await m.appel('POST', '/v1/coulisses/entree', { defi: b.json.defi, code: '00000000' });
  assert.equal(ra.corps, rb.corps);
});

test('connexion : cinq essais par code, puis même le bon code est refusé', async () => {
  const m = await monde(); await m.ouvrir();
  const { json } = await m.appel('POST', '/v1/coulisses/connexion', { email: 'lina@exemple.fr' });
  for (let i = 0; i < 5; i++) assert.equal((await m.appel('POST', '/v1/coulisses/entree', { defi: json.defi, code: '00000000' })).statut, 422);
  assert.equal((await m.appel('POST', '/v1/coulisses/entree', { defi: json.defi, code: '12345678' })).statut, 422);
});

test('connexion : une erreur de frappe se corrige, et un code ne sert qu’une fois', async () => {
  const m = await monde(); await m.ouvrir();
  const { json } = await m.appel('POST', '/v1/coulisses/connexion', { email: 'LINA@exemple.fr ' });
  await m.appel('POST', '/v1/coulisses/entree', { defi: json.defi, code: '00000000' });
  const r = await m.appel('POST', '/v1/coulisses/entree', { defi: json.defi, code: '12345678' });
  assert.equal(r.statut, 200); assert.equal(r.json.premiere, true);
  assert.match(r.cookies![0]!, /^__Host-hf_coulisses=[\w-]{43}; Path=\/; Secure; HttpOnly; SameSite=Strict/);
  assert.equal((await m.appel('POST', '/v1/coulisses/entree', { defi: json.defi, code: '12345678' })).statut, 422);
  assert.ok(!JSON.stringify(r).includes('jeton-cognito'));
});

test('session : elle expire, se ferme, et suspendre quelqu’un ferme tous ses appareils', async () => {
  const m = await monde(), id = await m.ouvrir(), c1 = await m.entrer(), c2 = await m.entrer();
  assert.equal((await m.appel('GET', '/v1/coulisses/moi', undefined, { cookie: c1 })).json.prenom, 'Lina');
  await m.appel('POST', '/v1/coulisses/sortie', {}, { cookie: c1 });
  assert.equal((await m.appel('GET', '/v1/coulisses/moi', undefined, { cookie: c1 })).statut, 401);
  await m.appel('POST', `/v1/admin/candidats/${id}/suspension`, {}, { admin: true });
  assert.equal((await m.appel('GET', '/v1/coulisses/moi', undefined, { cookie: c2 })).statut, 401);
  await m.appel('POST', `/v1/admin/candidats/${id}/reouverture`, {}, { admin: true });
  assert.equal((await m.appel('GET', '/v1/coulisses/moi', undefined, { cookie: c2 })).statut, 401, 'rouvrir ne ressuscite pas un ancien appareil');
  const c3 = await m.entrer(); m.avancer(31 * 86_400_000);
  assert.equal((await m.appel('GET', '/v1/coulisses/moi', undefined, { cookie: c3 })).statut, 401);
});

test('origine : un autre site ne peut rien faire avec le cookie', async () => {
  const m = await monde(); await m.ouvrir(); const cookie = await m.entrer();
  for (const origine of ['https://horsfiltre.fr', 'https://mechant.fr', 'https://coulisses.horsfiltre.fr.mechant.fr']) {
    const r = await m.appel('POST', '/v1/coulisses/sortie', {}, { cookie, origine });
    assert.equal(r.statut, 403); assert.equal(r.entetes['access-control-allow-origin'], undefined);
  }
});

test('fermées : sans configuration, les Coulisses n’existent pas et l’administration ne change pas', async () => {
  const m = await monde({ ferme: true }); m.resa('Lina');
  assert.equal((await m.appel('GET', '/v1/coulisses/moi')).statut, 404);
  assert.ok(!(await m.appel('GET', '/v1/admin/a-traiter', undefined, { admin: true })).json.choses.some((c: any) => c.type === 'acces'));
});

// ------------------------------------------------------------------------------------------------ la promesse de l'architecture

const bon: ModuleServeur = { id: 'bon', etat: 'ouvert', routes: { 'GET ': async ({ rayon: r }) => ({ n: (await r.lister()).length }), 'PUT /note': async ({ rayon: r, corps }) => { const f = await r.lire('note'); return r.ecrire('note', corps(), f?.version ?? 0); } } };
const casse: ModuleServeur = { id: 'casse', etat: 'ouvert', routes: { 'GET ': async () => { throw new Error('boum'); } } };

test('modules : quand l’un tombe, lui seul tombe', async () => {
  const m = await monde({ modules: [casse, bon] }); await m.ouvrir(); const cookie = await m.entrer();
  const r = await m.appel('GET', '/v1/coulisses/m/casse', undefined, { cookie });
  assert.equal(r.statut, 503); assert.ok(!r.corps.includes('boum'));
  assert.equal((await m.appel('GET', '/v1/coulisses/m/bon', undefined, { cookie })).statut, 200);
  assert.equal((await m.appel('GET', '/v1/coulisses/moi', undefined, { cookie })).statut, 200);
  assert.ok(m.journal.some((e) => e.evenement === 'module_en_echec' && e.module === 'casse'));
});

test('modules : un candidat ne voit jamais le rayon d’un autre, ni un module celui de son voisin', async () => {
  const curieux: ModuleServeur = { id: 'curieux', etat: 'ouvert', lit: ['bon'], routes: { 'GET ': async ({ rayon: r, autre }) => ({ chezMoi: (await r.lister()).length, chezBon: (await autre('bon').lister()).length }), 'GET /interdit': async ({ autre }) => autre('profil').lire('') } };
  const m = await monde({ modules: [bon, curieux] }); await m.ouvrir('Lina'); await m.ouvrir('Sam');
  const lina = await m.entrer('lina@exemple.fr'), sam = await m.entrer('sam@exemple.fr');
  await m.appel('PUT', '/v1/coulisses/m/bon/note', { t: 'à moi' }, { cookie: lina });
  assert.equal((await m.appel('GET', '/v1/coulisses/m/bon', undefined, { cookie: sam })).json.n, 0);
  assert.deepEqual((await m.appel('GET', '/v1/coulisses/m/curieux', undefined, { cookie: lina })).json, { chezMoi: 0, chezBon: 1 });
  assert.equal((await m.appel('GET', '/v1/coulisses/m/curieux/interdit', undefined, { cookie: lina })).statut, 503);
});

test('modules : à l’essai, seuls les essayeurs le voient ; fermé, personne', async () => {
  const essai: ModuleServeur = { ...bon, id: 'neuf', etat: 'essai' }, ferme: ModuleServeur = { ...bon, id: 'vieux', etat: 'ferme' };
  const essayeurs: string[] = [], m = await monde({ modules: [essai, ferme], essayeurs }); const id = await m.ouvrir(), cookie = await m.entrer();
  assert.deepEqual((await m.appel('GET', '/v1/coulisses/moi', undefined, { cookie })).json.modules, []);
  assert.equal((await m.appel('GET', '/v1/coulisses/m/neuf', undefined, { cookie })).statut, 404);
  essayeurs.push(id);
  assert.deepEqual((await m.appel('GET', '/v1/coulisses/moi', undefined, { cookie })).json.modules, ['neuf']);
  assert.equal((await m.appel('GET', '/v1/coulisses/m/neuf', undefined, { cookie })).statut, 200);
});

test('rangement : deux personnes qui modifient en même temps ne s’écrasent pas', async () => {
  const r = rayon(new MagasinMemoire(), 'A', 'cv');
  const f = await r.ecrire('base', { t: 1 }, 0);
  await r.ecrire('base', { t: 2 }, f.version);
  await assert.rejects(r.ecrire('base', { t: 3 }, f.version), ErreurVersion);
  assert.deepEqual((await r.lire('base'))!.valeur, { t: 2 });
});

test('contrat : chaque module inscrit le respecte', () => {
  const noms = new Set<string>();
  for (const x of MODULES) {
    assert.match(x.id, /^[a-z][a-z-]{1,23}$/); assert.ok(!noms.has(x.id), `deux modules s’appellent ${x.id}`); noms.add(x.id);
    assert.ok(!['profil', 'session'].includes(x.id), 'nom réservé au noyau');
    for (const r of [...Object.keys(x.routes), ...Object.keys(x.equipe ?? {})]) assert.match(r, /^(GET|POST|PUT|DELETE) (\/[\w/-]+)?$/);
    for (const l of x.lit ?? []) assert.ok(MODULES.some((y) => y.id === l), `${x.id} lit ${l}, qui n’existe pas`);
  }
});

test('candidatures : on ajoute, on fait avancer, et un lien piégé est refusé', async () => {
  const m = await monde(); await m.ouvrir(); const cookie = await m.entrer(), u = '/v1/coulisses/m/candidatures';
  const r = await m.appel('POST', u, { entreprise: ' Atelier  Nord ', poste: 'Chargée d’accueil', lien: 'https://exemple.fr/offre' }, { cookie });
  assert.equal(r.json.entreprise, 'Atelier Nord'); assert.equal(r.json.etape, 'envoyee');
  for (const lien of ['javascript:alert(1)', 'http://exemple.fr', 'https://a:b@exemple.fr', 'pas un lien']) assert.equal((await m.appel('POST', u, { entreprise: 'A', poste: 'B', lien }, { cookie })).statut, 422, lien);
  assert.equal((await m.appel('POST', u, { entreprise: ' ', poste: 'B' }, { cookie })).statut, 422);
  const e = await m.appel('PUT', `${u}/etape`, { id: r.json.id, etape: 'entretien', version: r.json.version }, { cookie });
  assert.equal(e.json.etape, 'entretien');
  assert.equal((await m.appel('PUT', `${u}/etape`, { id: r.json.id, etape: 'signee', version: r.json.version }, { cookie })).statut, 409, 'une vieille page n’écrase rien');
});

test('appel : tout en une lecture, les entretiens d’abord, et rien de la candidature d’un autre', async () => {
  const m = await monde(), id = await m.ouvrir('Lina'); await m.ouvrir('Sam');
  const lina = await m.entrer('lina@exemple.fr'), sam = await m.entrer('sam@exemple.fr'), u = '/v1/coulisses/m/candidatures';
  const a = (await m.appel('POST', u, { entreprise: 'Premiere', poste: 'P' }, { cookie: lina })).json; m.avancer(60_000);
  await m.appel('POST', u, { entreprise: 'Seconde', poste: 'P' }, { cookie: lina });
  await m.appel('PUT', `${u}/etape`, { id: a.id, etape: 'entretien', version: a.version }, { cookie: lina });
  await m.magasin.ecrire(`CAND#${id}`, `candidatures#d-${a.id}`, { patch: 'Bonjour.', message: 'pour le recruteur' }, 0);
  const r = (await m.appel('GET', '/v1/coulisses/m/appel', undefined, { cookie: lina })).json.candidatures;
  assert.deepEqual(r.map((c: any) => c.entreprise), ['Premiere', 'Seconde']);
  assert.deepEqual(r[0].documents, { patch: 'Bonjour.' }); assert.deepEqual(r[1].documents, {});
  assert.deepEqual((await m.appel('GET', '/v1/coulisses/m/appel', undefined, { cookie: sam })).json.candidatures, []);
});

const admin = { admin: true };
test('équipe : elle écrit le patch, le candidat le lit, et jamais l’inverse', async () => {
  const m = await monde(), id = await m.ouvrir('Lina'); await m.ouvrir('Sam');
  const lina = await m.entrer('lina@exemple.fr'), sam = await m.entrer('sam@exemple.fr'), u = `/v1/admin/candidats/${id}/m/candidatures`;
  const c = (await m.appel('POST', u, { entreprise: 'Atelier Nord', poste: 'P' }, admin)).json;
  const r = await m.appel('PUT', `${u}/document`, { id: c.id, quoi: 'patch', texte: 'Bonjour.\nC’est Lina.', version: 0 }, admin);
  assert.equal(r.statut, 200);
  assert.equal((await m.appel('GET', '/v1/coulisses/m/appel', undefined, { cookie: lina })).json.candidatures[0].documents.patch, 'Bonjour.\nC’est Lina.');
  assert.equal((await m.appel('PUT', `${u}/document`, { id: c.id, quoi: 'lettre', texte: 'L', version: 0 }, admin)).statut, 409, 'une vieille page n’écrase pas le patch');
  assert.equal((await m.appel('PUT', '/v1/coulisses/m/candidatures/document', { id: c.id, quoi: 'patch', texte: 'x', version: 1 }, { cookie: lina })).statut, 404);
  assert.equal((await m.appel('PUT', `${u}/document`, { id: c.id, quoi: 'patch', texte: 'x', version: 1 }, { cookie: lina })).statut, 401);
  assert.deepEqual((await m.appel('GET', '/v1/coulisses/m/candidatures', undefined, { cookie: sam })).json.candidatures, []);
  assert.equal((await m.appel('PUT', `${u}/document`, { id: c.id, quoi: 'patch', texte: 'x'.repeat(20_001), version: 1 }, admin)).statut, 422);
  assert.equal((await m.appel('PUT', `${u}/document`, { id: c.id, quoi: 'patch', texte: 'é'.repeat(19_000), version: 1 }, admin)).statut, 200, 'un long patch passe');
});
test('CV : un par domaine, modifiable des deux côtés, et l’accord retombe quand l’équipe modifie', async () => {
  const m = await monde(), id = await m.ouvrir(), cookie = await m.entrer(), u = `/v1/admin/candidats/${id}/m/cv`, v = '/v1/coulisses/m/cv';
  const a = (await m.appel('PUT', u, { domaine: 'Gestion de projet', texte: 'CV 1' }, admin)).json; await m.appel('PUT', u, { domaine: 'Communication', texte: 'CV 2' }, admin);
  assert.deepEqual((await m.appel('GET', v, undefined, { cookie })).json.cv.map((x: any) => x.domaine), ['Communication', 'Gestion de projet']);
  const b = (await m.appel('PUT', v, { id: a.id, texte: 'CV 1 bis', version: a.version }, { cookie })).json;
  assert.equal(b.par, 'candidat'); assert.ok(b.accordLe);
  assert.equal((await m.appel('PUT', u, { id: a.id, domaine: 'Gestion de projet', texte: 'vieux', version: a.version }, admin)).statut, 409);
  assert.equal((await m.appel('PUT', u, { id: a.id, domaine: 'Gestion de projet', texte: 'neuf', version: b.version }, admin)).json.accordLe, null);
});
test('entretien et parcours : préparer, raconter, et les progrès se comptent seuls', async () => {
  const m = await monde(), id = await m.ouvrir(), cookie = await m.entrer(), A = `/v1/admin/candidats/${id}/m`;
  const c = (await m.appel('POST', `${A}/candidatures`, { entreprise: 'Atelier Nord', poste: 'P' }, admin)).json;
  const e = (await m.appel('PUT', `${A}/entretiens`, { candidatureId: c.id, debut: '2027-01-13T13:00:00Z', lieu: 'Visio', questions: 'Parlez-moi de vous.\nJe suis…' }, admin)).json;
  assert.equal((await m.appel('PUT', `${A}/entretiens`, { candidatureId: 'X', debut: '2027-01-13T13:00:00Z' }, admin)).statut, 404);
  assert.equal((await m.appel('PUT', '/v1/coulisses/m/entretiens/retour', { id: e.id, ressenti: 'bof', suite: 'semaine', version: e.version }, { cookie })).statut, 422);
  assert.equal((await m.appel('PUT', '/v1/coulisses/m/entretiens/retour', { id: e.id, ressenti: 'bien', suite: 'semaine', version: e.version }, { cookie })).json.retour.ressenti, 'bien');
  await m.appel('PUT', '/v1/coulisses/m/candidatures/etape', { id: c.id, etape: 'signee', version: c.version }, { cookie });
  const p = (await m.appel('GET', '/v1/coulisses/m/parcours', undefined, { cookie })).json;
  assert.equal(p.signature.entreprise, 'Atelier Nord'); assert.equal(p.entretiens.length, 1); assert.equal(p.reponses.length, 1); assert.equal(p.acompte, 'a_venir');
});
test('messages : un double envoi n’en fait qu’un, et « nouveau » s’éteint une fois lu', async () => {
  const m = await monde(), id = await m.ouvrir(), cookie = await m.entrer(), A = `/v1/admin/candidats/${id}/m/messages`, u = '/v1/coulisses/m/messages';
  await m.appel('POST', A, { texte: 'Bonjour', envoi: 'abcdefgh1' }, admin); await m.appel('POST', A, { texte: 'Bonjour', envoi: 'abcdefgh1' }, admin);
  let r = (await m.appel('GET', u, undefined, { cookie })).json; assert.equal(r.messages.length, 1); assert.equal(r.nouveaux, 1);
  m.avancer(1000); await m.appel('PUT', `${u}/lu`, {}, { cookie }); r = (await m.appel('GET', u, undefined, { cookie })).json; assert.equal(r.nouveaux, 0);
  await m.appel('POST', u, { texte: 'Merci', envoi: 'abcdefgh2' }, { cookie });
  assert.equal((await m.appel('GET', A, undefined, admin)).json.nouveaux, 1);
});

test('administration : chaque module dit ce qui attend l’équipe, et un module en panne se tait sans bloquer la liste', async () => {
  const panne = MODULES.map((x) => (x.id === 'entretiens' ? { ...x, aFaire: async () => { throw new Error('x'); } } : x)), m = await monde({ modules: panne }), id = await m.ouvrir(), cookie = await m.entrer();
  const faire = async () => (await m.appel('GET', '/v1/admin/candidats', undefined, { admin: true })).json[0].aFaire;
  assert.deepEqual(await faire(), []);
  const { json: c } = await m.appel('POST', '/v1/coulisses/m/candidatures', { entreprise: 'Atelier Nord', poste: 'Assistante' }, { cookie });
  await m.appel('POST', '/v1/coulisses/m/messages', { texte: 'Bonjour', envoi: 'envoi-0001' }, { cookie });
  assert.deepEqual(await faire(), ['Un patch à écrire', 'Un message']);
  await m.appel('PUT', `/v1/admin/candidats/${id}/m/candidatures/document`, { id: c.id, quoi: 'patch', texte: 'Bonjour.', version: 0 }, { admin: true });
  await m.appel('PUT', `/v1/admin/candidats/${id}/m/messages/lu`, {}, { admin: true });
  assert.deepEqual(await faire(), []); assert.ok(m.journal.some((e) => e.evenement === 'module_en_echec'));
});
