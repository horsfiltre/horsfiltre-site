import test from 'node:test';
import assert from 'node:assert/strict';
import { StockageMemoire, empreinteEmail, identifiantCreneau, nouvelIdentifiant } from '../../shared/src/index.mts';
import { creerGestionnaire } from '../src/http.mts';
import { MagasinMemoire, ErreurVersion, rayon } from '../src/coulisses/magasin.mts';
import { classer, note, servir, type Habitude } from '../src/coulisses/preferes.mts';
import { creerLecteurCle } from '../src/lambda.mts';
import { CoffreMemoire } from '../src/coulisses/coffre.mts';
import { MODULES } from '../src/coulisses/modules/index.mts';
import type { ModuleServeur } from '../src/coulisses/noyau.mts';
import { fabriqueLambda, type Fabrique } from '../src/coulisses/fabrique.mts';
import type { Portier } from '../src/coulisses/portier.mts';

const COULISSES = 'https://coulisses.horsfiltre.fr', ADMIN = 'https://admin.horsfiltre.fr';
async function monde(o: { modules?: ModuleServeur[]; essayeurs?: string[]; ferme?: boolean; courriel?: boolean; coffre?: CoffreMemoire; fabrique?: Fabrique; banque?: string } = {}) {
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
    ...(o.ferme ? {} : { coulisses: { magasin, portier, urlCoulisses: COULISSES, inviter: async (c) => { if (o.courriel === false) return false; envoyes.push(c.email); return true; }, ...(o.modules ? { modules: o.modules } : {}), ...(o.banque ? { banque: async () => o.banque } : {}), ...(o.fabrique ? { fabrique: o.fabrique } : {}), ...(o.coffre ? { coffre: o.coffre } : {}), ...(o.essayeurs ? { essayeurs: o.essayeurs } : {}) } }),
  });
  const appel = async (methode: string, chemin: string, corps?: unknown, x: { cookie?: string; origine?: string; admin?: boolean; ip?: string; requete?: Record<string, string> } = {}) => {
    const r = await g({ methode, chemin, requete: x.requete ?? {}, entetes: { origin: x.origine ?? (x.admin ? ADMIN : COULISSES), 'content-type': 'application/json' }, corps: corps === undefined ? null : JSON.stringify(corps), cookies: x.cookie ? [x.cookie] : [], ip: x.ip ?? '203.0.113.5', idRequete: 'r', ...(x.admin ? { identite: { sub: 'a', groupes: ['administrateurs'] } } : {}) });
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
const PDF = Buffer.from('%PDF-1.5 essai').toString('base64'), TEX = '\\documentclass{article}\n\\begin{document}\nLina\n\\end{document}';
const moteur = (o: { appels?: string[]; gros?: boolean } = {}): Fabrique => async (code) => { o.appels?.push(code); return code.includes('\\casse') ? { ok: false, type: 'erreur', ligne: 3, brut: 'Undefined control sequence.' } : { ok: true, pages: 1, manque: [], pdf: o.gros ? 'JVBERi' + 'A'.repeat(700_000) : PDF }; };
const image = `data:image/webp;base64,${'A'.repeat(40)}`;

test('CV d’une candidature : le code devient une page, le candidat confirme, et ne voit que la page', async () => {
  const appels: string[] = [], m = await monde({ fabrique: moteur({ appels }) }), id = await m.ouvrir(), cookie = await m.entrer(), u = '/v1/coulisses/m/cv', A = `/v1/admin/candidats/${id}/m`;
  const c = (await m.appel('POST', '/v1/coulisses/m/candidatures', { entreprise: 'Atelier Nord', poste: 'P', offre: 'Le candidat ne colle plus le descriptif', etape: 'a_relire' }, { cookie })).json;
  assert.equal(c.etape, 'a_relire'); assert.deepEqual(c.documents, {});
  const faire = async () => (await m.appel('GET', '/v1/admin/candidats', undefined, admin)).json[0].aFaire.map((t: any) => t.quoi);
  assert.deepEqual(await faire(), [], 'sans CV, rien à relire encore');
  const casse = (await m.appel('POST', `${u}/fabriquer`, { code: TEX.replace('Lina', '\\casse') }, { cookie })).json; assert.equal(casse.ok, false); assert.equal(casse.ligne, 3);
  const f = (await m.appel('POST', `${u}/fabriquer`, { code: TEX }, { cookie })).json; assert.ok(f.ok); assert.equal(f.pdf, PDF);
  await m.appel('POST', `${u}/fabriquer`, { code: TEX }, { cookie }); assert.equal(appels.length, 2, 'le même code ne se refait pas');
  const v = (await m.appel('PUT', `${u}/confirmer`, { empreinte: f.empreinte, candidatureId: c.id, version: 0, vignette: 'data:image/svg+xml;base64,AAAA', analyse: [{ demande: 'Projet', mots: 'Suivre un projet', poids: 'urgent', preuve: null, pirate: '<script>' }, 'x', { demande: 'sans mots' }] }, { cookie })).json;
  assert.equal(v.actuelle.empreinte, f.empreinte); assert.deepEqual(v.analyse, [{ demande: 'Projet', mots: 'Suivre un projet', poids: 'souhaite', preuve: null, question: null }]); assert.equal(v.vignette, null, 'une image qui n’en est pas une est écartée');
  assert.deepEqual(await faire(), ['relire']);
  const lu = (await m.appel('POST', `${u}/lire`, { empreinte: f.empreinte }, { cookie })).json; assert.equal(lu.pdf, PDF); assert.equal(lu.code, undefined, 'le candidat ne voit que la page');
  assert.equal((await m.appel('POST', `${A}/cv/lire`, { empreinte: f.empreinte }, admin)).json.code, TEX, 'l’équipe voit aussi le code');
  await m.appel('PUT', `${A}/cv/vu`, { id: c.id }, admin); assert.deepEqual(await faire(), ['feu_vert']);
  const feu = (await m.appel('PUT', `${A}/candidatures/feu-vert`, { id: c.id, version: c.version }, admin)).json; assert.equal(feu.etape, 'prete'); assert.deepEqual(await faire(), []);
  assert.equal((await m.appel('PUT', '/v1/coulisses/m/candidatures/etape', { id: c.id, etape: 'prete', version: feu.version }, { cookie })).statut, 422, 'le feu vert ne se donne pas tout seul');
  assert.equal((await m.appel('PUT', '/v1/coulisses/m/candidatures/etape', { id: c.id, etape: 'envoyee', version: feu.version }, { cookie })).json.etape, 'envoyee');
  assert.equal((await m.appel('GET', '/v1/coulisses/m/appel', undefined, { cookie })).json.candidatures[0].cv, f.empreinte);
});
test('offre : le candidat donne le lien, l’équipe imprime, le candidat relit, et personne d’autre', async () => {
  const m = await monde(), id = await m.ouvrir('Lina'); await m.ouvrir('Sam'); const lina = await m.entrer('lina@exemple.fr'), sam = await m.entrer('sam@exemple.fr'), u = '/v1/coulisses/m/candidatures', A = `/v1/admin/candidats/${id}/m/candidatures`;
  const c = (await m.appel('POST', u, { entreprise: 'Atelier Nord', poste: 'P', lien: 'https://exemple.fr/offre', etape: 'a_relire' }, { cookie: lina })).json, faire = async () => (await m.appel('GET', '/v1/admin/candidats', undefined, admin)).json.find((x: any) => x.id === id).aFaire.map((t: any) => t.quoi);
  assert.deepEqual(await faire(), ['offre']); assert.equal((await m.appel('POST', `${u}/impression`, { id: c.id }, { cookie: lina })).statut, 404);
  const deposer = async (e: string, pdf: string) => { const p = pdf.match(/.{1,90000}/g)!; for (const [i, morceau] of p.entries()) assert.equal((await m.appel('PUT', `${A}/impression/morceau`, { id: c.id, empreinte: e, i, morceau }, admin)).statut, 200); return p.length; };
  const E = 'a'.repeat(40), gros = `JVBERi${'A'.repeat(2_500_000)}`, n = await deposer(E, gros);
  assert.deepEqual(await faire(), ['offre'], 'un dépôt pas fini ne compte pas');
  assert.equal((await m.appel('PUT', `${A}/impression`, { id: c.id, empreinte: E, morceaux: n + 1, pages: 3, texte: 'x' }, admin)).statut, 409);
  assert.equal((await m.appel('PUT', `${A}/impression`, { id: c.id, empreinte: E, morceaux: n, pages: 3, texte: 'Vous coordonnez.' }, admin)).statut, 200); assert.deepEqual(await faire(), []);
  let pdf = '', de: number | null = 0; while (de !== null) { const r: any = (await m.appel('POST', `${u}/impression`, { id: c.id, de }, { cookie: lina })).json; assert.ok(r.pdf.length < 4_000_000); pdf += r.pdf; de = r.suite; } assert.equal(pdf, gros);
  const vu = (await m.appel('GET', u, undefined, { cookie: lina })).json.candidatures[0]; assert.equal(vu.impression.pages, 3); assert.equal(vu.documents.offre, 'Vous coordonnez.');
  assert.equal((await m.appel('POST', `${u}/impression`, { id: c.id }, { cookie: sam })).statut, 404); assert.equal((await m.appel('PUT', `${u}/impression`, { id: c.id }, { cookie: lina })).statut, 404);
  for (const mauvais of [{ i: 0, morceau: 'PGh0bWw+' }, { i: 1, morceau: '<script>' }, { i: 80, morceau: 'AAAA' }, { i: 1, morceau: 'A'.repeat(100_001) }, { i: 0, morceau: 'JVBERi', empreinte: '../x' }]) assert.equal((await m.appel('PUT', `${A}/impression/morceau`, { id: c.id, empreinte: E, ...mauvais }, admin)).statut, 422);
  const F = 'b'.repeat(40); await m.appel('PUT', `${A}/impression`, { id: c.id, empreinte: F, morceaux: await deposer(F, 'JVBERiAAAA'), pages: 1, texte: '' }, admin);
  const cles = [...m.magasin.tiroirs.get(`CAND#${id}`)!.values()].filter((x) => x.cle.includes('#p-')); assert.equal(cles.length, 1, 'l’ancienne impression ne traîne pas'); assert.ok(!cles[0]!.expireLe);
});
test('à traiter : tous les candidats mélangés, dans l’ordre voulu, et « plus tard » ne cache que la chose remise', async () => {
  const m = await monde({ fabrique: moteur() }), L = await m.ouvrir('Lina'), S = await m.ouvrir('Sam'), lina = await m.entrer('lina@exemple.fr'), sam = await m.entrer('sam@exemple.fr'), u = '/v1/coulisses/m';
  const voir = async () => (await m.appel('GET', '/v1/admin/a-traiter', undefined, admin)).json.choses.filter((x: any) => x.type === 'tache').map((x: any) => `${x.tache.prenom} ${x.tache.titre} ${x.tache.quoi}`);
  const creer = async (cookie: string, entreprise: string, x = {}) => (await m.appel('POST', `${u}/candidatures`, { entreprise, poste: 'P', ...x }, { cookie })).json;
  await creer(lina, 'Nord'); m.avancer(1000); const verne = await creer(sam, 'Verne', { etape: 'a_relire', lien: 'https://exemple.fr/o' }); m.avancer(1000); const delta = await creer(lina, 'Delta', { etape: 'a_relire' });
  assert.deepEqual(await voir(), ['Sam Verne offre', 'Lina Nord patch']);
  const f = (await m.appel('POST', `${u}/cv/fabriquer`, { code: TEX }, { cookie: lina })).json; await m.appel('PUT', `${u}/cv/confirmer`, { empreinte: f.empreinte, candidatureId: delta.id, version: 0 }, { cookie: lina });
  await m.appel('PUT', `${u}/cv/aide`, { candidatureId: verne.id, code: TEX, ligne: 1, dit: 'x' }, { cookie: sam });
  assert.deepEqual(await voir(), ['Sam Verne bloque', 'Lina Delta relire', 'Lina Nord patch'], 'une seule chose par offre, la plus pressée');
  const P = `/v1/admin/candidats/${L}/m/candidatures`; assert.equal((await m.appel('PUT', `${P}/plus-tard`, { id: delta.id }, admin)).statut, 200);
  assert.deepEqual(await voir(), ['Sam Verne bloque', 'Lina Nord patch']); assert.ok((await m.appel('GET', P, undefined, admin)).json.taches.find((t: any) => t.candidatureId === delta.id).jusqua, 'la fiche dit quand elle revient');
  await m.appel('PUT', `${u}/cv/aide`, { candidatureId: delta.id, code: TEX, ligne: 1, dit: 'x' }, { cookie: lina }); assert.ok((await voir()).includes('Lina Delta bloque'), 'un blocage passe devant « plus tard »');
  await m.appel('PUT', `${P}/plus-tard`, { id: delta.id }, admin); m.avancer(2 * 3_600_000 + 1000); assert.ok((await voir()).includes('Lina Delta bloque'), 'deux heures après, elle revient');
  assert.deepEqual((await m.appel('GET', '/v1/admin/candidats', undefined, admin)).json.find((x: any) => x.id === S).aFaire.map((t: any) => t.titre), ['Verne'], 'la fiche de Sam ne montre que Sam');
  assert.equal((await m.appel('PUT', `${u}/candidatures/plus-tard`, { id: delta.id }, { cookie: lina })).statut, 404);
});
test('CV corrigé par l’équipe : rien ne change chez le candidat tant qu’il n’a pas confirmé', async () => {
  const m = await monde({ fabrique: moteur() }), id = await m.ouvrir(), cookie = await m.entrer(), u = '/v1/coulisses/m/cv', A = `/v1/admin/candidats/${id}/m/cv`, autre = TEX.replace('Lina', 'Lina Exemple');
  const f = (await m.appel('POST', `${A}/fabriquer`, { code: TEX }, admin)).json, b = (await m.appel('PUT', `${A}/proposer`, { empreinte: f.empreinte, domaine: 'Gestion de projet', vignette: image }, admin)).json;
  assert.equal(b.actuelle, null); assert.equal(b.proposee.empreinte, f.empreinte);
  const ok = (await m.appel('PUT', `${u}/accord`, { id: b.id, empreinte: f.empreinte, version: b.version }, { cookie })).json; assert.equal(ok.actuelle.empreinte, f.empreinte); assert.equal(ok.vignette, image);
  assert.equal((await m.appel('POST', `${u}/lire`, { empreinte: f.empreinte }, { cookie })).json.code, TEX, 'le code d’un CV de base sert à préparer les autres');
  const g = (await m.appel('POST', `${A}/fabriquer`, { code: autre }, admin)).json, p = (await m.appel('PUT', `${A}/proposer`, { empreinte: g.empreinte, id: b.id, version: ok.version }, admin)).json;
  assert.equal(p.actuelle.empreinte, f.empreinte); assert.equal(p.proposee.empreinte, g.empreinte);
  assert.equal((await m.appel('PUT', `${u}/accord`, { id: b.id, empreinte: f.empreinte, version: p.version }, { cookie })).statut, 409, 'on ne confirme que ce qu’on a sous les yeux');
  const fin = (await m.appel('PUT', `${u}/accord`, { id: b.id, empreinte: g.empreinte, version: p.version }, { cookie })).json; assert.deepEqual(fin.versions.map((x: any) => x.empreinte), [g.empreinte, f.empreinte]);
  assert.equal((await m.appel('PUT', `${A}/proposer`, { empreinte: g.empreinte, id: b.id, version: fin.version }, admin)).statut, 409);
});
test('CV : un candidat n’ouvre ni les pages ni les CV d’un autre, et n’écrit pas les consignes', async () => {
  const m = await monde({ fabrique: moteur() }), id = await m.ouvrir('Lina'); await m.ouvrir('Sam'); const lina = await m.entrer('lina@exemple.fr'), sam = await m.entrer('sam@exemple.fr'), u = '/v1/coulisses/m/cv', A = `/v1/admin/candidats/${id}/m/cv`;
  const c = (await m.appel('POST', '/v1/coulisses/m/candidatures', { entreprise: 'A', poste: 'P' }, { cookie: lina })).json, f = (await m.appel('POST', `${u}/fabriquer`, { code: TEX }, { cookie: lina })).json;
  assert.equal((await m.appel('POST', `${u}/lire`, { empreinte: f.empreinte }, { cookie: sam })).statut, 404);
  assert.equal((await m.appel('PUT', `${u}/confirmer`, { empreinte: f.empreinte, candidatureId: c.id, version: 0 }, { cookie: sam })).statut, 404);
  for (const empreinte of ['../profil', '', null, 'g'.repeat(40), { a: 1 }]) assert.equal((await m.appel('POST', `${u}/lire`, { empreinte }, { cookie: lina })).statut, 404);
  await m.appel('PUT', `${A}/consignes`, { texte: 'Mes consignes', version: 0 }, admin);
  assert.equal((await m.appel('GET', `${u}/consignes`, undefined, { cookie: sam })).json.texte, 'Mes consignes');
  assert.equal((await m.appel('PUT', `${u}/consignes`, { texte: 'x', version: 1 }, { cookie: sam })).statut, 404);
  assert.equal((await m.appel('PUT', `${u}/proposer`, { empreinte: f.empreinte, domaine: 'X' }, { cookie: lina })).statut, 404);
});
test('CV : un brouillon s’efface seul, une page confirmée reste, et un gros PDF tient en plusieurs morceaux', async () => {
  const m = await monde({ fabrique: moteur({ gros: true }) }), id = await m.ouvrir(), cookie = await m.entrer(), u = '/v1/coulisses/m/cv', tiroir = () => [...m.magasin.tiroirs.get(`CAND#${id}`)!.values()].filter((x) => /cv#[fg]-/.test(x.cle));
  const c = (await m.appel('POST', '/v1/coulisses/m/candidatures', { entreprise: 'A', poste: 'P' }, { cookie })).json, f = (await m.appel('POST', `${u}/fabriquer`, { code: TEX }, { cookie })).json;
  assert.equal(tiroir().length, 4); assert.ok(tiroir().every((x) => x.expireLe)); for (const x of tiroir()) assert.ok(JSON.stringify(x.valeur).length < 390_000, 'une ligne de la base tient dans sa limite');
  await m.appel('PUT', `${u}/confirmer`, { empreinte: f.empreinte, candidatureId: c.id, version: 0 }, { cookie }); assert.ok(tiroir().every((x) => !x.expireLe));
  assert.equal((await m.appel('POST', `${u}/lire`, { empreinte: f.empreinte }, { cookie })).json.pdf.length, 700_006);
  assert.equal((await m.appel('PUT', `${u}/confirmer`, { empreinte: 'a'.repeat(40), candidatureId: c.id, version: 1 }, { cookie })).statut, 409);
});
test('CV bloqué : l’équipe reçoit le code et la faute, et la demande disparaît une fois réglée', async () => {
  const m = await monde({ fabrique: moteur() }), id = await m.ouvrir(), cookie = await m.entrer(), u = '/v1/coulisses/m/cv', A = `/v1/admin/candidats/${id}/m/cv`;
  const c = (await m.appel('POST', '/v1/coulisses/m/candidatures', { entreprise: 'A', poste: 'P', etape: 'a_relire' }, { cookie })).json;
  assert.equal((await m.appel('PUT', `${u}/aide`, { candidatureId: c.id, code: TEX, ligne: 3, dit: 'Commande inconnue' }, { cookie })).statut, 200);
  assert.deepEqual((await m.appel('GET', '/v1/admin/candidats', undefined, admin)).json[0].aFaire.map((t: any) => t.quoi), ['bloque']);
  const { aides } = (await m.appel('GET', A, undefined, admin)).json; assert.equal(aides[0].code, TEX); assert.equal((await m.appel('GET', u, undefined, { cookie })).json.aides, undefined);
  const f = (await m.appel('POST', `${A}/fabriquer`, { code: TEX }, admin)).json; await m.appel('PUT', `${A}/proposer`, { empreinte: f.empreinte, candidatureId: c.id }, admin);
  assert.deepEqual((await m.appel('GET', A, undefined, admin)).json.aides, []);
});
test('fabrication : comptée par jour, et sans moteur le reste fonctionne', async () => {
  const sans = await monde(); await sans.ouvrir(); const k = await sans.entrer();
  assert.equal((await sans.appel('POST', '/v1/coulisses/m/cv/fabriquer', { code: TEX }, { cookie: k })).statut, 503); assert.equal((await sans.appel('GET', '/v1/coulisses/m/cv', undefined, { cookie: k })).statut, 200);
  const m = await monde({ fabrique: moteur() }); await m.ouvrir(); const cookie = await m.entrer(); let r;
  for (let i = 0; i <= 80; i++) r = await m.appel('POST', '/v1/coulisses/m/cv/fabriquer', { code: `${TEX}%${i}` }, { cookie });
  assert.equal(r!.statut, 429); m.avancer(864e5); assert.equal((await m.appel('POST', '/v1/coulisses/m/cv/fabriquer', { code: `${TEX}%x` }, { cookie })).statut, 200);
  assert.equal((await m.appel('POST', '/v1/coulisses/m/cv/fabriquer', { code: 'x'.repeat(60_001) }, { cookie })).statut, 422);
});
test('moteur : sa réponse est relue, et une panne ne montre rien', async () => {
  const f = (r: unknown) => fabriqueLambda({ send: async () => { if (r instanceof Error) throw r; return r; } } as never, 'm')(TEX), enc = (v: unknown) => new TextEncoder().encode(JSON.stringify(v));
  assert.deepEqual(await f({ Payload: enc({ ok: true, pages: 2, manque: [], pdf: PDF }) }), { ok: true, pages: 2, manque: [], pdf: PDF });
  for (const mauvais of [{ ok: true, pages: 1, pdf: '<html>' }, { ok: true, pages: 0, pdf: PDF }, null, 'x', { ok: 'oui' }]) assert.equal((await f({ Payload: enc(mauvais) })).ok, false);
  assert.equal(((await f({ FunctionError: 'Unhandled', Payload: enc({ errorMessage: 'secret' }) })) as any).type, 'arrete');
  assert.equal(((await f(Object.assign(new Error(), { name: 'TooManyRequestsException' }))) as any).type, 'occupe');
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
  assert.equal(p.signature.entreprise, 'Atelier Nord'); assert.equal(p.entretiens.length, 1); assert.equal(p.interesses.length, 1); assert.equal(p.acompte, 'a_venir');
});
test('messages : un double envoi n’en fait qu’un, et « nouveau » s’éteint une fois lu', async () => {
  const m = await monde(), id = await m.ouvrir(), cookie = await m.entrer(), A = `/v1/admin/candidats/${id}/m/messages`, u = '/v1/coulisses/m/messages';
  await m.appel('POST', A, { texte: 'Bonjour', envoi: 'abcdefgh1' }, admin); await m.appel('POST', A, { texte: 'Bonjour', envoi: 'abcdefgh1' }, admin);
  let r = (await m.appel('GET', u, undefined, { cookie })).json; assert.equal(r.messages.length, 1); assert.equal(r.nouveaux, 1);
  m.avancer(1000); await m.appel('PUT', `${u}/lu`, {}, { cookie }); r = (await m.appel('GET', u, undefined, { cookie })).json; assert.equal(r.nouveaux, 0);
  await m.appel('POST', u, { texte: 'Merci', envoi: 'abcdefgh2' }, { cookie });
  assert.equal((await m.appel('GET', A, undefined, admin)).json.nouveaux, 1);
});

test('messages : répondre, réagir, garder, modifier, supprimer ; chacun ses droits', async () => {
  const m = await monde(), id = await m.ouvrir(), cookie = await m.entrer(), A = `/v1/admin/candidats/${id}/m/messages`, u = '/v1/coulisses/m/messages';
  const moi = (methode: string, c: string, corps?: unknown) => m.appel(methode, u + c, corps, { cookie }), eux = (methode: string, c: string, corps?: unknown) => m.appel(methode, A + c, corps, admin);
  const { json: a } = await eux('POST', '', { texte: 'Regardez votre CV', envoi: 'abcdefgh1' }); m.avancer(1000);
  const { json: b } = await moi('POST', '', { texte: 'Merci', envoi: 'abcdefgh2', cite: a.id }); assert.equal(b.cite, a.id);
  assert.equal((await moi('POST', '', { texte: 'x', envoi: 'abcdefgh3', cite: '2026-01-01T00:00:00.000Z-inconnu00' })).statut, 404);
  for (const emoji of ['❤️', '😮‍💨', '👍🏽', '🇫🇷', '🫶']) assert.equal((await moi('PUT', '/reaction', { id: a.id, emoji })).statut, 200, emoji);
  for (const emoji of ['ok', '1', '❤️❤️', '<b>', '', 3, undefined]) assert.equal((await moi('PUT', '/reaction', { id: a.id, emoji })).statut, 422, String(emoji));
  assert.deepEqual((await eux('PUT', '/reaction', { id: a.id, emoji: '🔥' })).json.reactions, { candidat: '🫶', equipe: '🔥' });
  assert.deepEqual((await moi('PUT', '/reaction', { id: a.id, emoji: null })).json.reactions, { equipe: '🔥' });
  // Ce que l'un garde reste pour lui.
  assert.equal((await moi('PUT', '/garder', { id: a.id, garde: true })).json.garde, true);
  assert.ok(!JSON.stringify((await eux('GET', '')).json).includes('"garde"'));
  // On ne touche qu'à ses propres messages.
  assert.equal((await moi('PUT', '/modifier', { id: a.id, texte: 'Autre chose' })).statut, 403); assert.equal((await eux('PUT', '/supprimer', { id: b.id })).statut, 403);
  const mod = (await moi('PUT', '/modifier', { id: b.id, texte: 'Merci beaucoup' })).json; assert.equal(mod.texte, 'Merci beaucoup'); assert.ok(mod.modifie);
  // Supprimé : plus un mot, nulle part, et plus rien à lire pour l'autre.
  assert.equal((await eux('GET', '')).json.nouveaux, 1);
  await moi('PUT', '/supprimer', { id: b.id });
  const vu = (await eux('GET', '')).json; assert.equal(vu.nouveaux, 0); assert.deepEqual(vu.messages.at(-1), { id: b.id, de: 'candidat', le: b.le, texte: '', supprime: true });
  assert.ok(!JSON.stringify([...m.magasin.tiroirs.values()].map((t) => [...t.values()])).includes('Merci'));
  assert.equal((await moi('PUT', '/modifier', { id: b.id, texte: 'Revenu' })).statut, 404);
  const encore = (await moi('POST', '', { texte: 'Merci', envoi: 'abcdefgh2' })).json; assert.equal(encore.supprime, true, 'un renvoi tardif ne ramène pas un message supprimé');
});
test('messages : le direct ne relit que si quelque chose a changé, et dit « écrit » et « vu »', async () => {
  const m = await monde(), id = await m.ouvrir(), cookie = await m.entrer(), A = `/v1/admin/candidats/${id}/m/messages`, u = '/v1/coulisses/m/messages';
  const direct = async (r: number) => (await m.appel('GET', `${u}/direct`, undefined, { cookie, requete: { repere: String(r) } })).json;
  const { repere } = (await m.appel('GET', u, undefined, { cookie })).json;
  assert.deepEqual(await direct(repere), { repere, vu: null, ecrit: false });
  await m.appel('PUT', `${A}/ecrit`, {}, admin); assert.equal((await direct(repere)).ecrit, true); m.avancer(8000); assert.equal((await direct(repere)).ecrit, false);
  await m.appel('POST', A, { texte: 'Bonjour', envoi: 'abcdefgh1' }, admin);
  const r = await direct(repere); assert.equal(r.messages.length, 1); assert.notEqual(r.repere, repere); assert.equal((await direct(r.repere)).messages, undefined);
  await m.appel('PUT', `${A}/lu`, {}, admin); assert.ok((await direct(r.repere)).vu);
});
test('messages : coupé entre la trace et le message, le renvoi finit le travail', async () => {
  const m = await monde(), id = await m.ouvrir(), cookie = await m.entrer(), u = '/v1/coulisses/m/messages', vrai = m.magasin.ecrire.bind(m.magasin); let coupe = true;
  m.magasin.ecrire = (async (t: string, cle: string, ...x: [unknown, number, number?]) => { if (coupe && cle.startsWith('messages#m-')) { coupe = false; throw new Error('coupe'); } return vrai(t, cle, ...x); }) as typeof m.magasin.ecrire;
  assert.equal((await m.appel('POST', u, { texte: 'Bonjour', envoi: 'abcdefgh1' }, { cookie })).statut, 503); m.avancer(5000);
  assert.equal((await m.appel('POST', u, { texte: 'Bonjour', envoi: 'abcdefgh1' }, { cookie })).statut, 200);
  assert.equal((await m.appel('GET', u, undefined, { cookie })).json.messages.length, 1); assert.ok(id);
});

test('fichiers : le vrai type est lu dans les octets, et un faux ne reste nulle part', async () => {
  const coffre = new CoffreMemoire(), m = await monde({ coffre }), id = await m.ouvrir(), cookie = await m.entrer(), autre = await m.ouvrir('Nora'), A = (x: string) => `/v1/admin/candidats/${x}/m/messages`, u = '/v1/coulisses/m/messages';
  const o = (t: string, n = 40) => ({ octets: new Uint8Array(Buffer.from(t.padEnd(n, 'x'), 'latin1')), type: '', analyse: 'attente' as const });
  const moi = (methode: string, c: string, corps?: unknown, requete?: Record<string, string>) => m.appel(methode, u + c, corps, { cookie, ...(requete ? { requete } : {}) });
  const envoyer = async (nature: string, octets: string, envoi: string, plus: object = {}) => { const d = (await moi('POST', '/depot', { nature })).json; if (octets) coffre.objets.set(d.champs.key, o(octets)); return { d, r: await moi('POST', '', { envoi, piece: { nature, depot: d.depot, ...plus } }) }; };
  const v = await envoyer('voix', '\0\0\0\x1cftypM4A ', 'abcdefgh1', { duree: 14.4, onde: [500, -3, 'x', 50] });
  assert.equal(v.r.statut, 200); assert.deepEqual(v.r.json.piece, { nature: 'voix', type: 'audio/mp4', octets: 40, duree: 14, onde: [100, 4, 4, 50] }); assert.ok(!v.r.corps.includes(v.d.depot), 'la clé du coffre ne sort pas');
  assert.deepEqual([...coffre.objets.keys()], [`voix/${id}/${v.d.depot}`], 'rangé, et l’entrée est vide');
  assert.equal((await moi('POST', '', { envoi: 'abcdefgh1', piece: { nature: 'voix', depot: v.d.depot } })).json.id, v.r.json.id, 'un renvoi n’en fait pas deux');
  for (const [nature, octets, plus] of [['document', '<html>', { nom: 'cv.pdf' }], ['document', 'PK\x03\x04', { nom: 'cv.exe' }], ['photo', '<svg>', {}], ['photo', '%PDF-', {}], ['voix', '%PDF-', {}], ['document', 'MZ', { nom: 'a.docx' }]] as const) { const r = await envoyer(nature, octets, `refus-${nature}-${octets.length}${Object.keys(plus).length}`, plus); assert.equal(r.r.statut, 422, octets); }
  assert.equal((await envoyer('photo', '', 'abcdefgh3')).r.statut, 409); assert.equal(coffre.objets.size, 1);
  assert.equal((await moi('POST', '/depot', { nature: 'autre' })).statut, 422);
  // Un autre candidat ne prend pas ce dépôt, même en connaissant son numéro.
  const d = (await moi('POST', '/depot', { nature: 'photo' })).json; coffre.objets.set(d.champs.key, o('\xff\xd8\xff'));
  assert.equal((await m.appel('POST', A(autre), { envoi: 'abcdefgh4', piece: { nature: 'photo', depot: d.depot } }, admin)).statut, 409);
});
test('fichiers : un document attend l’antivirus, un danger est effacé, et supprimer un message supprime son fichier', async () => {
  const coffre = new CoffreMemoire(), m = await monde({ coffre }), id = await m.ouvrir(), cookie = await m.entrer(), A = `/v1/admin/candidats/${id}/m/messages`, u = '/v1/coulisses/m/messages';
  const doc = async (envoi: string) => { const d = (await m.appel('POST', `${u}/depot`, { nature: 'document' }, { cookie })).json; coffre.objets.set(d.champs.key, { octets: new Uint8Array(Buffer.from('%PDF-1.7 ......')), type: '', analyse: 'attente' }); return { cle: `document/${id}/${d.depot}`, msg: (await m.appel('POST', u, { envoi, piece: { nature: 'document', depot: d.depot, nom: 'CV\nLina.pdf' } }, { cookie })).json }; };
  const lire = async (x: string) => (await m.appel('GET', `${A}/piece`, undefined, { admin: true, requete: { id: x } })).json;
  const a = await doc('abcdefgh1'); assert.equal(a.msg.piece.nom, 'CV Lina.pdf');
  assert.deepEqual(await lire(a.msg.id), { etat: 'attente' }); coffre.objets.get(a.cle)!.analyse = 'sain'; assert.equal((await lire(a.msg.id)).etat, 'pret');
  const b = await doc('abcdefgh2'); coffre.objets.get(b.cle)!.analyse = 'refuse'; assert.deepEqual(await lire(b.msg.id), { etat: 'refuse' }); assert.ok(!coffre.objets.has(b.cle)); assert.deepEqual(await lire(b.msg.id), { etat: 'refuse' });
  assert.equal((await m.appel('PUT', `${u}/modifier`, { id: a.msg.id, texte: 'x' }, { cookie })).statut, 422);
  await m.appel('PUT', `${u}/supprimer`, { id: a.msg.id }, { cookie }); assert.equal(coffre.objets.size, 0); assert.equal((await m.appel('GET', `${A}/piece`, undefined, { admin: true, requete: { id: a.msg.id } })).statut, 404);
});
test('stickers : on crée, on retrouve, on reprend celui de l’autre, et chacun garde les siens', async () => {
  const coffre = new CoffreMemoire(), m = await monde({ coffre }), id = await m.ouvrir(), cookie = await m.entrer(), nora = await m.ouvrir('Nora'), u = '/v1/coulisses/m/messages', A = (x = id) => `/v1/admin/candidats/${x}/m/messages`;
  const lina = (methode: string, c: string, corps?: unknown) => m.appel(methode, u + c, corps, { cookie }), ilyas = (methode: string, c: string, corps?: unknown, x = id) => m.appel(methode, A(x) + c, corps, admin);
  const deposer = async (qui: typeof lina, octets: string) => { const d = (await qui('POST', '/depot', { nature: 'sticker' })).json; coffre.objets.set(d.champs.key, { octets: new Uint8Array(Buffer.from(octets, 'latin1')), type: '', analyse: 'attente' }); return d.depot; };
  const PNG = '\x89PNG\r\n\x1a\nimage de Lina', mes = async (qui: typeof lina) => (await qui('GET', '/stickers')).json.stickers;
  // Créer et envoyer : il part, et il est déjà dans « Mes stickers ».
  const a = (await lina('POST', '', { envoi: 'sticker-1', piece: { nature: 'sticker', depot: await deposer(lina, PNG), l: 300, h: 200 } })).json;
  assert.equal(a.piece.nature, 'sticker'); assert.equal(a.piece.l, 300); assert.ok(!('fichier' in a.piece));
  const [x, ...reste] = await mes(lina); assert.equal(x.id, a.piece.sticker); assert.match(x.url, /collection\//); assert.equal(reste.length, 0); assert.deepEqual(await mes(ilyas), [], 'l’autre ne voit pas ma collection');
  // Le même, recréé : pas de double. Un JPEG n'est pas un sticker.
  await lina('POST', '', { envoi: 'sticker-2', piece: { nature: 'sticker', depot: await deposer(lina, PNG) } }); assert.equal((await mes(lina)).length, 1);
  assert.equal((await lina('POST', '', { envoi: 'sticker-3', piece: { nature: 'sticker', depot: await deposer(lina, '\xff\xd8\xff') } })).statut, 422);
  // Ilyas reprend celui qu'il reçoit, et le retrouve chez une autre candidate. Le message supprimé ne le lui enlève pas.
  assert.equal((await ilyas('PUT', '/stickers/garder', { id: a.id })).json.stickers.length, 1); await lina('PUT', '/supprimer', { id: a.id });
  assert.equal((await ilyas('PUT', '/stickers/garder', { id: a.id })).statut, 404);
  const chezNora = await ilyas('POST', '', { envoi: 'sticker-4', piece: { nature: 'sticker', sticker: x.id } }, nora); assert.equal(chezNora.statut, 200); assert.equal(chezNora.json.piece.sticker, x.id);
  const n = coffre.objets.size; assert.equal((await ilyas('POST', '', { envoi: 'sticker-4', piece: { nature: 'sticker', sticker: x.id } }, nora)).json.id, chezNora.json.id); assert.equal(coffre.objets.size, n, 'un renvoi n’en fait pas deux');
  // On ne se sert pas dans la collection de l'autre, et retirer ne touche que la sienne.
  await lina('PUT', '/stickers/retirer', { sticker: x.id }); assert.deepEqual(await mes(lina), []); assert.equal((await mes(ilyas)).length, 1);
  assert.equal((await lina('POST', '', { envoi: 'sticker-5', piece: { nature: 'sticker', sticker: x.id } })).statut, 409);
  for (const faux of ['../voix/a', 42, null, '']) assert.equal((await lina('POST', '', { envoi: 'sticker-6', piece: { nature: 'sticker', sticker: faux } })).statut, 409, String(faux));
  assert.ok([...coffre.objets.keys()].every((k) => !k.startsWith('depot/') && !k.startsWith(`collection/${id}/`)));
  // Le dernier utilisé passe devant.
  for (const [i, x] of [[7, PNG], [8, `${PNG} 2`]] as const) { m.avancer(1000); await lina('POST', '', { envoi: `sticker-${i}`, piece: { nature: 'sticker', depot: await deposer(lina, x) } }); }
  const ordre = (await mes(lina)).map((s: any) => s.id); m.avancer(1000); await lina('POST', '', { envoi: 'sticker-9', piece: { nature: 'sticker', sticker: ordre[1] } });
  assert.deepEqual((await mes(lina)).map((s: any) => s.id), [ordre[1], ordre[0]]);
});

test('banque : la clé suffit à l’ouvrir, et aucune adresse étrangère ne passe', async () => {
  let n = 0, valeur: string | undefined, heure = 0; const lire = creerLecteurCle({ send: async () => { n++; return { Parameters: valeur ? [{ Value: valeur }] : [] }; } }, '/x', () => heure, () => {});
  assert.equal(await lire(), undefined); valeur = 'cle-de-la-banque'; assert.equal(await lire(), undefined); assert.equal(n, 1); heure = 300_001; assert.equal(await lire(), 'cle-de-la-banque');
  const m = await monde(), id = await m.ouvrir(), cookie = await m.entrer(), u = '/v1/coulisses/m/messages'; assert.ok(id);
  assert.deepEqual((await m.appel('GET', `${u}/banque`, undefined, { cookie })).json, { cle: null, connus: {} });
  const bon = { nature: 'banque', genre: 'gifs', slug: 'good-job-42', url: 'https://static.klipy.com/ii/a/b.webp', l: 300, h: 200, titre: 'Bravo' }, envoyer = (piece: object, k: string) => m.appel('POST', u, { envoi: `banque-${k}`, piece }, { cookie });
  const r = await envoyer(bon, '1'); assert.equal(r.statut, 200); assert.deepEqual(r.json.piece, bon);
  for (const url of ['https://klipy.com.pirate.fr/a.webp', 'http://static.klipy.com/a.webp', 'https://pirate.fr/?static.klipy.com', 'https://a@static.klipy.com/a', 'https://staticklipy.com/a', 'javascript:alert(1)', '', 4]) assert.equal((await envoyer({ ...bon, url }, '2')).statut, 422, String(url));
  assert.equal((await envoyer({ ...bon, slug: '../a' }, '3')).statut, 422); assert.equal((await envoyer({ ...bon, genre: 'ads' }, '3')).statut, 422);
  assert.equal((await m.appel('GET', `${u}/piece`, undefined, { cookie, requete: { id: r.json.id } })).statut, 404); assert.equal((await m.appel('PUT', `${u}/supprimer`, { id: r.json.id }, { cookie })).statut, 200, 'sans coffre aussi');
});
test('préférés : les fidèles restent, une rafale ne gagne pas, ce qui ne sert plus s’efface', () => {
  const J = 86_400_000, t0 = Date.parse('2027-01-01T12:00:00Z'), a = (j: number) => new Date(t0 + j * J), suite = (jours: number[], avec: (i: number) => string = () => 'lina') => jours.reduce<Habitude | undefined>((h, j, i) => servir(h, a(j), avec(i)), undefined)!;
  const fidele = suite(Array.from({ length: 50 }, (_, i) => i)), rafale = suite(Array.from({ length: 30 }, (_, i) => 63 + i / 1440)), une = suite([64]), troisFois = suite([62, 63, 64]);
  assert.ok(note(fidele, a(64)) > note(une, a(64)), 'deux semaines sans servir : un seul envoi ne le détrône pas');
  assert.ok(note(troisFois, a(64)) > note(rafale, a(64)), 'trois jours de suite valent mieux que trente d’un coup'); assert.equal(rafale.fois, 1);
  assert.ok(note(troisFois, a(64)) < note(fidele, a(50)) && note(fidele, a(64 + 30)) < note(troisFois, a(64)), 'et le nouveau finit par passer devant');
  assert.ok(note(suite([0, 1, 2, 3], (i) => `c${i}`), a(4)) > note(suite([0, 1, 2, 3]), a(4)), 'plusieurs discussions comptent davantage'); assert.ok(suite(Array(40).fill(0).map((_, i) => i), (i) => `c${i}`).avec!.length <= 6);
  const l = [{ n: 'fidele', le: a(49).toISOString(), usage: fidele }, { n: 'une', le: a(64).toISOString(), usage: une }, { n: 'neuf', le: a(65).toISOString() }, { n: 'trois', le: a(64).toISOString(), usage: troisFois }];
  const r = classer(l, a(65), 8); assert.deepEqual([r.preferes.map((x) => x.n), r.autres.map((x) => x.n)], [['trois', 'fidele'].sort((x, y) => note(l.find((z) => z.n === y)!.usage, a(65)) - note(l.find((z) => z.n === x)!.usage, a(65))), ['neuf', 'une']]);
  assert.equal(classer(l, a(900), 8).preferes.length, 0, 'deux ans après, plus personne'); assert.equal(classer(l, a(65), 1).preferes.length, 1);
});
test('préférés : une seule mémoire pour toutes les discussions de l’équipe, et chacun la sienne', async (t) => {
  const coffre = new CoffreMemoire(), m = await monde({ coffre, banque: 'cle-de-la-banque' }), lina = await m.ouvrir(), nora = await m.ouvrir('Nora'), A = (x: string) => `/v1/admin/candidats/${x}/m/messages`; let k = 0;
  const creer = async (x: string) => { const d = (await m.appel('POST', `${A(lina)}/depot`, { nature: 'sticker' }, admin)).json; coffre.objets.set(d.champs.key, { octets: new Uint8Array(Buffer.from(`\x89PNG\r\n\x1a\n${x}`, 'latin1')), type: '', analyse: 'attente' }); return (await m.appel('POST', A(lina), { envoi: `pref-${++k}00`, piece: { nature: 'sticker', depot: d.depot } }, admin)).json.piece.sticker; };
  const envoyer = (x: string, piece: object) => m.appel('POST', A(x), { envoi: `pref-${++k}00`, piece }, admin), voir = async (x: string) => (await m.appel('GET', `${A(x)}/stickers`, undefined, admin)).json.stickers;
  const a = await creer('a'), b = await creer('b'), c = await creer('c'); for (let i = 0; i < 3; i++) { m.avancer(3_600_000); await envoyer(i % 2 ? nora : lina, { nature: 'sticker', sticker: a }); }
  for (const x of [lina, nora]) { const l = await voir(x); assert.deepEqual([l[0].id, l[0].prefere, l.slice(1).some((s: any) => s.prefere)], [a, true, false]); assert.deepEqual(new Set(l.slice(1).map((s: any) => s.id)), new Set([b, c])); }
  const gif = (n: number) => ({ nature: 'banque', genre: 'gifs', slug: `gif-${n}`, url: `https://static.klipy.com/${n}.webp`, vue: `https://static.klipy.com/${n}-p.webp` });
  await envoyer(lina, gif(1)); assert.deepEqual((await m.appel('GET', `${A(nora)}/banque`, undefined, admin)).json.connus.gifs, [], 'sans accord de KLIPY, rien n’est retenu');
  process.env.BANQUE_RETENIR = 'oui'; t.after(() => { delete process.env.BANQUE_RETENIR; });
  for (const n of [1, 2, 2]) { m.avancer(3_600_000); await envoyer(lina, gif(n)); }
  assert.deepEqual((await m.appel('GET', `${A(nora)}/banque`, undefined, admin)).json.connus, { stickers: [], gifs: [gif(2), gif(1)], clips: [] });
  for (let n = 10; n < 80; n++) { m.avancer(3_600_000); await envoyer(lina, gif(n)); }
  assert.equal((await m.appel('GET', `${A(nora)}/banque`, undefined, admin)).json.connus.gifs.length, 12);
  const cookie = await m.entrer(); assert.deepEqual((await m.appel('GET', '/v1/coulisses/m/messages/banque', undefined, { cookie })).json.connus.gifs, []);
  assert.equal((await envoyer(lina, { ...gif(1), vue: 'https://pirate.fr/a' })).statut, 422);
});
test('vidéos : le vrai type est lu, et le temps de parole n’est compté que pour les vocaux', async () => {
  const coffre = new CoffreMemoire(), m = await monde({ coffre }); await m.ouvrir(); const cookie = await m.entrer(), u = '/v1/coulisses/m/messages';
  const envoyer = async (octets: string, k: string) => { const d = (await m.appel('POST', `${u}/depot`, { nature: 'video' }, { cookie })).json; coffre.objets.set(d.champs.key, { octets: new Uint8Array(Buffer.from(octets, 'latin1')), type: '', analyse: 'attente' }); return m.appel('POST', u, { envoi: `video-${k}`, piece: { nature: 'video', depot: d.depot, duree: 12.4, l: 720, h: 1280 } }, { cookie }); };
  for (const [o, t] of [['\0\0\0\x14ftypqt  \0\0\0\0', 'video/quicktime'], ['\0\0\0\x18ftypmp42\0\0\0\0', 'video/mp4'], ['\x1a\x45\xdf\xa3aaaaaaaaaaaa', 'video/webm']] as const) { const r = await envoyer(o, t.replace('/', '-')); assert.equal(r.statut, 200); assert.deepEqual([r.json.piece.type, r.json.piece.duree, r.json.piece.h], [t, 12, 1280]); }
  assert.equal((await envoyer('<html>..........', 'faux')).statut, 422);
  assert.equal((await m.appel('GET', '/v1/admin/usage', undefined, { admin: true })).json.at?.(0)?.mois?.candidat?.voix ?? 0, 0);
});
test('fichiers : sans coffre, les mots passent toujours ; avec, aucun quota, mais on voit qui utilise quoi', async () => {
  const u = '/v1/coulisses/m/messages', s = await monde(); await s.ouvrir(); const c1 = await s.entrer();
  assert.equal((await s.appel('POST', `${u}/depot`, { nature: 'photo' }, { cookie: c1 })).statut, 503); assert.equal((await s.appel('POST', u, { texte: 'Bonjour', envoi: 'abcdefgh1' }, { cookie: c1 })).statut, 200);
  const coffre = new CoffreMemoire(), m = await monde({ coffre }), id = await m.ouvrir(), cookie = await m.entrer(); await m.ouvrir('Nora');
  for (let i = 0; i < 120; i++) { // bien plus que l'ancien quota, avec un vocal d'un quart d'heure
    const d = (await m.appel('POST', `${u}/depot`, { nature: 'voix' }, { cookie })).json; coffre.objets.set(d.champs.key, { octets: new Uint8Array(Buffer.from('....ftypM4A 0123')), type: '', analyse: 'attente' });
    assert.equal((await m.appel('POST', u, { envoi: `abcdefgh${i}`, piece: { nature: 'voix', depot: d.depot, duree: 900 } }, { cookie })).statut, 200);
  }
  const l = (await m.appel('GET', '/v1/admin/usage', undefined, { admin: true })).json; assert.equal(l.length, 1); assert.deepEqual(l[0].mois.candidat, { fichiers: 120, octets: 120 * 16, voix: 120 * 900 }); assert.equal(l[0].id, id); assert.equal(l[0].prenom, 'Lina');
  assert.equal((await m.appel('GET', '/v1/admin/usage', undefined, { cookie })).statut, 401);
});

test('administration : chaque module dit ce qui attend l’équipe, et un module en panne se tait sans bloquer la liste', async () => {
  const panne = MODULES.map((x) => (x.id === 'entretiens' ? { ...x, aFaire: async () => { throw new Error('x'); } } : x)), m = await monde({ modules: panne }), id = await m.ouvrir(), cookie = await m.entrer();
  const faire = async () => (await m.appel('GET', '/v1/admin/candidats', undefined, { admin: true })).json[0].aFaire.map((t: any) => t.quoi);
  assert.deepEqual(await faire(), []);
  const { json: c } = await m.appel('POST', '/v1/coulisses/m/candidatures', { entreprise: 'Atelier Nord', poste: 'Assistante' }, { cookie });
  await m.appel('POST', '/v1/coulisses/m/messages', { texte: 'Bonjour', envoi: 'envoi-0001' }, { cookie });
  assert.deepEqual(await faire(), ['message', 'patch']);
  await m.appel('PUT', `/v1/admin/candidats/${id}/m/candidatures/document`, { id: c.id, quoi: 'patch', texte: 'Bonjour.', version: 0 }, { admin: true });
  await m.appel('PUT', `/v1/admin/candidats/${id}/m/messages/lu`, {}, { admin: true });
  assert.deepEqual(await faire(), []); assert.ok(m.journal.some((e) => e.evenement === 'module_en_echec'));
});

// ------------------------------------------------------------------------------------------------ les rendez-vous de suivi
async function agenda() {
  const m = await monde(), id = await m.ouvrir(), cookie = await m.entrer(), u = '/v1/coulisses/m', a = (c: string) => `/v1/admin/candidats/${id}/m/${c}`;
  // Mercredi 13 : trois créneaux de suite (18 h, 18 h 45, 19 h 30), puis un seul le jeudi.
  const creneau = (debut: string) => ({ id: identifiantCreneau('ilyas', debut), accompagnantId: 'ilyas', debut, fin: new Date(Date.parse(debut) + 1_800_000).toISOString(), statut: 'libre' as const, origine: 'ponctuel' as const, regleId: null, reservationId: null });
  const [h1, h2, h3, h4] = ['2027-01-13T17:00:00.000Z', '2027-01-13T17:45:00.000Z', '2027-01-13T18:30:00.000Z', '2027-01-14T17:00:00.000Z'].map(creneau);
  await m.stockage.ecrireCreneaux([h1!, h2!, h3!, h4!]);
  const moi = (methode: string, chemin: string, corps?: unknown) => m.appel(methode, `${u}/rendez-vous${chemin}`, corps, { cookie }), eux = (methode: string, chemin: string, corps?: unknown) => m.appel(methode, a(`rendez-vous${chemin}`), corps, { admin: true });
  const etat = async () => (await Promise.all([h1, h2, h3, h4].map((h) => m.stockage.lireCreneau(h!.id)))).map((c) => (c!.statut === 'libre' ? '.' : 'x')).join('');
  const aFaire = async () => (await m.appel('GET', `/v1/admin/candidats/${id}/a-faire`, undefined, { admin: true })).json.map((t: any) => t.quoi);
  const safran = (await m.appel('POST', `${u}/candidatures`, { entreprise: 'Safran', poste: 'P', lien: 'https://exemple.fr/o', etape: 'envoyee' }, { cookie })).json;
  const dernier = async () => (await moi('GET', '')).json.rendezvous.at(-1);
  return { ...m, id, cookie, u, a, h: [h1!, h2!, h3!, h4!], moi, eux, etat, aFaire, safran, dernier };
}

test('rendez-vous : une demi-heure prend un créneau, une répétition en prend deux de suite', async () => {
  const x = await agenda(), un = (await x.moi('POST', '/heures', { type: 'point' })).json.heures, deux = (await x.moi('POST', '/heures', { type: 'simulation_rh' })).json.heures;
  assert.deepEqual(un.map((h: any) => h.id), x.h.map((h) => h.id)); assert.deepEqual(deux.map((h: any) => h.id), [x.h[0]!.id, x.h[1]!.id], 'jamais un début sans la suite libre');
  assert.equal(Date.parse(deux[0].fin) - Date.parse(deux[0].debut), 3_600_000);
  const r = await x.moi('POST', '', { type: 'simulation_rh', heure: x.h[0]!.id, sujet: 'Me présenter' });
  assert.equal(r.statut, 200); assert.equal(r.json.etat, 'fixe'); assert.equal(await x.etat(), 'xx..');
  const v = await x.dernier(); assert.equal(v.prenom, 'Ilyas'); assert.equal(v.lien, 'https://meet.google.com/abc-defg-hij'); assert.ok(!('absent' in v) && !('creneaux' in v) && !('accompagnantId' in v));
  // Le site public ne propose plus ces heures, et l'agenda de l'équipe dit pour qui elles sont.
  const ag = (await x.appel('GET', '/v1/admin/creneaux', undefined, { admin: true })); assert.equal(ag.statut, 400);
  assert.equal((await x.moi('POST', '', { type: 'simulation_rh', heure: x.h[2]!.id })).statut, 409, 'le même rendez-vous deux fois');
});
test('rendez-vous : une heure prise entre-temps est refusée, et rien n’est perdu', async () => {
  const x = await agenda(); await x.stockage.changerStatutCreneau(x.h[1]!.id, 'ferme');
  assert.equal((await x.moi('POST', '', { type: 'simulation_rh', heure: x.h[0]!.id })).statut, 409); assert.equal(await x.etat(), '.x..');
  // La fiche ne s'écrit pas : l'heure est rendue.
  const ecrire = x.magasin.ecrire.bind(x.magasin); x.magasin.ecrire = (async (t: string, c: string, ...r: [unknown, number]) => { if (c.startsWith('rendez-vous#')) throw new Error('panne'); return ecrire(t, c, ...r); }) as never;
  assert.equal((await x.moi('POST', '', { type: 'point', heure: x.h[3]!.id })).statut, 503); assert.equal(await x.etat(), '.x..');
});
test('rendez-vous : déplacer garde l’ancienne heure si la nouvelle n’est plus libre ; annuler la rend', async () => {
  const x = await agenda(); await x.moi('POST', '', { type: 'simulation_rh', heure: x.h[0]!.id }); let r = await x.dernier();
  const choix = (await x.moi('POST', '/heures', { id: r.id })).json.heures; assert.deepEqual(choix.map((h: any) => h.id), [x.h[1]!.id], 'se décaler d’un cran est possible');
  assert.equal((await x.moi('PUT', '/deplacer', { id: r.id, heure: x.h[3]!.id, version: r.version })).statut, 409); assert.equal(await x.etat(), 'xx..');
  assert.equal((await x.moi('PUT', '/deplacer', { id: r.id, heure: x.h[1]!.id, version: r.version })).statut, 200); assert.equal(await x.etat(), '.xx.');
  // L'équipe l'a vu pendant ce temps : le candidat peut quand même annuler.
  r = await x.dernier(); await x.eux('PUT', '/vu', { id: r.id });
  assert.equal((await x.moi('PUT', '/annuler', { id: r.id, version: r.version })).statut, 200); assert.equal(await x.etat(), '....'); assert.deepEqual(await x.aFaire(), ['offre']);
});
test('rendez-vous : trop tard, trop, ou pour une candidature absente, c’est non', async () => {
  const x = await agenda(); x.avancer(30 * 3_600_000); // 13 janvier, 16 h UTC : le créneau de 17 h est à une heure
  assert.ok(!(await x.moi('POST', '/heures', { type: 'point' })).json.heures.some((h: any) => h.id === x.h[0]!.id)); assert.equal((await x.moi('POST', '', { type: 'point', heure: x.h[0]!.id })).statut, 409);
  for (const c of [{ type: 'simulation_technique' }, { type: 'autre' }, {}]) assert.equal((await x.moi('POST', '', c)).statut, 422);
  assert.equal((await x.moi('POST', '', { type: 'metier', candidatureId: 'X' })).statut, 404);
  for (const type of ['point', 'premier_cv', 'simulation_rh']) assert.equal((await x.moi('POST', '', { type })).statut, 200);
  assert.equal((await x.moi('POST', '', { type: 'metier', candidatureId: x.safran.id })).json.code, 'trop_de_rendez_vous');
});
test('rendez-vous : quelqu’un du métier se demande, l’équipe propose, il choisit', async () => {
  const x = await agenda(); assert.equal((await x.moi('POST', '', { type: 'metier', candidatureId: x.safran.id, sujet: 'Le quotidien du poste' })).json.etat, 'demande'); assert.deepEqual(await x.aFaire(), ['demande', 'offre']);
  let r = await x.dernier(); const avec = { prenom: 'Nora', metier: 'Cheffe de projet', entreprise: 'Thales' }, heures = ['2027-01-15T12:00:00Z', '2027-01-16T12:00:00Z'];
  assert.equal((await x.eux('PUT', '/proposer', { id: r.id, heures, avec, version: r.version })).statut, 422, 'sans lien, personne ne se retrouve');
  assert.equal((await x.eux('PUT', '/proposer', { id: r.id, heures: ['2020-01-01T10:00:00Z'], avec, lien: 'https://meet.google.com/x', version: r.version })).statut, 422);
  assert.equal((await x.eux('PUT', '/proposer', { id: r.id, heures, avec, lien: 'https://meet.google.com/x', version: r.version })).statut, 200);
  r = await x.dernier(); assert.equal(r.etat, 'propose'); assert.equal(r.prenom, 'Nora'); assert.deepEqual(await x.aFaire(), ['offre']);
  assert.equal((await x.moi('PUT', '/choisir', { id: r.id, debut: '2027-01-17T12:00:00.000Z', version: r.version })).statut, 409);
  assert.equal((await x.moi('PUT', '/choisir', { id: r.id, debut: r.propose[1], version: r.version })).statut, 200);
  r = await x.dernier(); assert.equal(r.debut, '2027-01-16T12:00:00.000Z'); assert.equal(r.minutes, 60); assert.equal((await x.moi('PUT', '/deplacer', { id: r.id, heure: x.h[0]!.id, version: r.version })).json.code, 'sur_mesure');
  assert.deepEqual(await x.aFaire(), ['offre', 'rendezvous']); await x.eux('PUT', '/vu', { id: r.id }); assert.deepEqual(await x.aFaire(), ['offre']);
});
test('rendez-vous : sans heure et avec un entretien proche, c’est urgent ; après, l’équipe dit ce qu’on retient', async () => {
  const x = await agenda(); await x.appel('PUT', x.a('entretiens'), { candidatureId: x.safran.id, type: 'rh', debut: '2027-01-14T09:00:00Z', questions: 'Q', lieu: '' }, { admin: true });
  await x.moi('POST', '', { type: 'simulation_rh', candidatureId: x.safran.id }); assert.equal((await x.aFaire())[0], 'urgence');
  const t = (await x.appel('GET', '/v1/admin/a-traiter', undefined, { admin: true })).json.choses.find((c: any) => c.type === 'tache'); assert.equal(t.urgent, true); assert.equal(t.tache.titre, 'Répétition RH, Safran');
  let r = await x.dernier(); await x.eux('PUT', '/proposer', { id: r.id, heures: ['2027-01-12T18:00:00Z'], version: r.version }); r = await x.dernier(); assert.equal(r.prenom, 'Ilyas');
  await x.moi('PUT', '/choisir', { id: r.id, debut: r.propose[0], version: r.version }); r = await x.dernier();
  assert.equal((await x.eux('PUT', '/bilan', { id: r.id, bien: 'Clair', version: r.version })).statut, 409);
  x.avancer(7 * 3_600_000); assert.equal((await x.aFaire())[0], 'imminent'); x.avancer(3 * 3_600_000); assert.ok((await x.aFaire()).includes('bilan'));
  assert.equal((await x.eux('PUT', '/bilan', { id: r.id, version: r.version })).statut, 422);
  await x.eux('PUT', '/bilan', { id: r.id, bien: 'Clair, posé', travailler: 'La fin', faire: 'Relire l’offre\nDeux questions', version: r.version }); r = await x.dernier(); assert.equal(r.bilan.bien, 'Clair, posé'); assert.ok(!(await x.aFaire()).includes('bilan'));
  assert.equal((await x.moi('PUT', '/retour', { id: r.id, mot: 'Très utile', version: r.version })).statut, 200);
});
test('rendez-vous : l’équipe annule en disant pourquoi, et une absence de l’accompagnant se voit', async () => {
  const x = await agenda(); await x.stockage.changerStatutCreneau(x.h[0]!.id, 'ferme'); x.stockage.creneaux.get(x.h[3]!.id)!.origine = 'regle';
  await x.moi('POST', '', { type: 'point', heure: x.h[3]!.id }); let r = await x.dernier(); assert.ok((await x.aFaire()).includes('deplacer'), 'une heure qui n’existe plus dans les habitudes');
  assert.equal((await x.eux('PUT', '/annuler', { id: r.id, version: r.version })).statut, 422); await x.eux('PUT', '/annuler', { id: r.id, mot: 'Je suis souffrant.', version: r.version });
  r = await x.dernier(); assert.equal(r.etat, 'annule'); assert.equal(r.mot, 'Je suis souffrant.'); assert.equal((await x.stockage.lireCreneau(x.h[3]!.id))!.statut, 'libre');
});
test('rendez-vous : un autre candidat ne voit ni ne touche rien', async () => {
  const x = await agenda(); await x.moi('POST', '', { type: 'point', heure: x.h[0]!.id }); const r = await x.dernier();
  await x.ouvrir('Sam'); const sam = await x.entrer('sam@exemple.fr');
  assert.deepEqual((await x.appel('GET', `${x.u}/rendez-vous`, undefined, { cookie: sam })).json.rendezvous, []); assert.equal((await x.appel('PUT', `${x.u}/rendez-vous/annuler`, { id: r.id, version: r.version }, { cookie: sam })).statut, 404);
  const deux = await Promise.all([x.moi('POST', '', { type: 'premier_cv', heure: x.h[3]!.id }), x.appel('POST', `${x.u}/rendez-vous`, { type: 'point', heure: x.h[3]!.id }, { cookie: sam })]); assert.deepEqual(deux.map((d) => d.statut).sort(), [200, 409]);
});
test('rendez-vous : on ne peut pas être à deux endroits à la fois', async () => {
  const x = await agenda(); await x.moi('POST', '', { type: 'simulation_rh', heure: x.h[0]!.id }); // 18 h à 19 h
  await x.eux('PUT', '/proposer', { type: 'point', heures: ['2027-01-13T17:50:00Z', '2027-01-13T18:10:00Z'] }); const r = (await x.moi('GET', '')).json.rendezvous.find((y: any) => y.etat === 'propose');
  assert.equal((await x.moi('PUT', '/choisir', { id: r.id, debut: r.propose[0], version: r.version })).statut, 409); assert.equal((await x.moi('PUT', '/choisir', { id: r.id, debut: r.propose[1], version: r.version })).statut, 200);
  await x.appel('PUT', x.a('entretiens'), { candidatureId: x.safran.id, type: 'rh', debut: '2027-01-14T16:30:00Z', questions: '', lieu: '' }, { admin: true }); assert.equal((await x.moi('POST', '', { type: 'premier_cv', heure: x.h[3]!.id })).statut, 409); assert.equal(await x.etat(), 'xx..');
});
test('journaux : ni code de CV, ni message, ni adresse, même quand un module les rend', async () => {
  const code = '\\documentclass{article} Lina, 06 00 00 00 00'; const faux: ModuleServeur = { id: 'faux', etat: 'ouvert', routes: { 'GET ': async () => ({ code }), 'POST ': async () => ({ code: 'petit' }) } };
  const m = await monde({ modules: [faux] }); await m.ouvrir(); const cookie = await m.entrer(); await m.appel('GET', '/v1/coulisses/m/faux', undefined, { cookie }); await m.appel('POST', '/v1/coulisses/m/faux', {}, { cookie }); await m.appel('GET', '/v1/coulisses/m/absent', undefined, { cookie });
  const j = JSON.stringify(m.journal); assert.ok(!j.includes('documentclass') && !j.includes('petit') && !j.includes('lina@')); assert.ok(j.includes('route_inconnue'), 'le code d’un refus reste');
});
test('messages : « lu » s’arrête au dernier message vu, n’avance que vers l’avant, et refuse une heure inventée', async () => {
  const m = await monde(), id = await m.ouvrir(), cookie = await m.entrer(), A = `/v1/admin/candidats/${id}/m/messages`, u = '/v1/coulisses/m/messages', l = [];
  for (const k of [1, 2, 3]) { l.push((await m.appel('POST', u, { texte: `Mot ${k}`, envoi: `abcdefgh${k}` }, { cookie })).json); m.avancer(1000); }
  const reste = async () => (await m.appel('GET', A, undefined, admin)).json, lire = (jusqua: unknown) => m.appel('PUT', `${A}/lu`, { jusqua }, admin);
  assert.equal((await reste()).nouveaux, 3);
  assert.equal((await lire(l[1].le)).statut, 200); let r = await reste(); assert.equal(r.nouveaux, 1); assert.equal(r.lu, l[1].le);
  await lire(l[0].le); assert.equal((await reste()).nouveaux, 1, 'un autre appareil en retard ne fait pas revenir en arrière');
  for (const faux of ['2099-01-01T00:00:00.000Z', 'hier', 42, null]) assert.equal((await lire(faux)).statut, 422, String(faux));
  assert.equal((await m.appel('GET', u, undefined, { cookie })).json.vu, l[1].le, 'il voit « Vu » pour ce qui a été lu, pas plus');
});
test('candidatures : chaque étape garde son jour, et revenir en arrière efface ce qui n’a pas eu lieu', async () => {
  const m = await monde(); await m.ouvrir(); const cookie = await m.entrer(), u = '/v1/coulisses/m/candidatures';
  let c = (await m.appel('POST', u, { entreprise: 'Atelier Nord', poste: 'P', etape: 'envoyee' }, { cookie })).json; assert.deepEqual(c.passages, {}, 'déjà envoyée : le jour n’est pas connu');
  const vers = async (etape: string) => { m.avancer(86_400_000); c = (await m.appel('PUT', `${u}/etape`, { id: c.id, etape, version: c.version }, { cookie })).json; return c.passages; };
  const a = await vers('entretien'); assert.deepEqual(Object.keys(a), ['entretien']);
  const b = await vers('refusee'); assert.equal(b.entretien, a.entretien); assert.deepEqual(Object.keys(await vers('envoyee')), ['envoyee']);
});
test('candidatures : pas d’alerte de relance quand un entretien est prévu, ni d’alerte d’entretien quand c’est fini', async () => {
  const m = await monde(), id = await m.ouvrir(), cookie = await m.entrer(), A = `/v1/admin/candidats/${id}/m`, u = '/v1/coulisses/m/candidatures', r = (n: string) => rayon(m.magasin, id, n);
  const c = (await m.appel('POST', u, { entreprise: 'Atelier Nord', poste: 'P', etape: 'envoyee' }, { cookie })).json;
  await m.appel('PUT', `${A}/candidatures/document`, { id: c.id, quoi: 'message', texte: 'Bonjour', version: 0 }, admin);
  const dit = async (nom: string, jours: number) => { const x = MODULES.find((y) => y.id === nom)!; return (await x.nouvelles!({ rayon: r(nom), autre: r, maintenant: new Date(Date.parse('2027-01-12T10:00:00Z') + jours * 86_400_000), accompagnant: 'Ilyas' } as any)).map((n) => n.cle.split(':')[0]); };
  assert.deepEqual(await dit('candidatures', 8), ['relance']);
  await m.appel('PUT', `${A}/entretiens`, { candidatureId: c.id, debut: '2027-01-21T09:00:00Z' }, admin); assert.deepEqual(await dit('candidatures', 8), []); assert.deepEqual(await dit('entretiens', 8), ['veille']);
  await m.appel('PUT', `${u}/etape`, { id: c.id, etape: 'refusee', version: c.version }, { cookie }); assert.deepEqual(await dit('entretiens', 8), []);
});
