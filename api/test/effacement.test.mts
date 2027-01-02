// Effacer un candidat : tout part, rien d'autre ne bouge, et un module ajouté demain n'y échappe pas.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createECDH, randomBytes } from 'node:crypto';
import { AdminDeleteUserCommand } from '@aws-sdk/client-cognito-identity-provider';
import { DeleteObjectsCommand, ListObjectsV2Command } from '@aws-sdk/client-s3';
import { QueryCommand } from '@aws-sdk/lib-dynamodb';
import { StockageMemoire, empreinteEmail, identifiantCreneau, nouvelIdentifiant } from '../../shared/src/index.mts';
import { creerGestionnaire } from '../src/http.mts';
import { Candidats } from '../src/coulisses/candidats.mts';
import { CoffreMemoire, CoffreS3 } from '../src/coulisses/coffre.mts';
import { BILLETS, RECUS } from '../src/coulisses/effacement.mts';
import { MagasinDynamoDB, MagasinMemoire } from '../src/coulisses/magasin.mts';
import { MODULES } from '../src/coulisses/modules/index.mts';
import { marqueDiscussion } from '../src/coulisses/modules/stickers.mts';
import type { ModuleServeur } from '../src/coulisses/noyau.mts';
import { portierCognito, type Portier } from '../src/coulisses/portier.mts';

const COULISSES = 'https://coulisses.horsfiltre.fr', ADMIN = 'https://admin.horsfiltre.fr', admin = { admin: true };
const appareil = () => { const e = createECDH('prime256v1'); e.generateKeys(); return { endpoint: `https://web.push.apple.com/${randomBytes(8).toString('hex')}`, keys: { p256dh: e.getPublicKey().toString('base64url'), auth: randomBytes(16).toString('base64url') } }; };

async function monde(o: { modules?: readonly ModuleServeur[]; coffre?: CoffreMemoire | null; avecReservation?: boolean } = {}) {
  const stockage = new StockageMemoire(), magasin = new MagasinMemoire(), coffre = o.coffre === null ? undefined : o.coffre ?? new CoffreMemoire(), comptes = new Set<string>(), appelees = new Set<string>(), journal: Record<string, unknown>[] = [];
  // Avec ou sans la méthode du stockage : les deux situations sont essayées, quoi que `StockageMemoire` sache faire.
  Object.assign(stockage, { supprimerReservation: o.avecReservation ? async (id: string) => { stockage.reservations.delete(id); } : undefined });
  let maintenant = new Date('2027-01-12T10:00:00Z');
  const portier: Portier = {
    inviter: async (e) => { comptes.add(e); }, suspendre: async () => {}, rouvrir: async () => {}, supprimer: async (e) => comptes.delete(e),
    commencer: async (e) => ({ session: `s-${e}` }), verifier: async () => ({ acces: 'jeton-cognito' }), preparerCle: async () => ({}), enregistrerCle: async () => {},
  };
  await stockage.ecrireAccompagnant({ id: 'ilyas', prenom: 'Ilyas', lienVisio: 'https://meet.google.com/abc-defg-hij', actif: true });
  for (const jour of ['13', '14', '15']) for (const h of ['17:00', '17:45', '18:30']) { const debut = `2027-01-${jour}T${h}:00.000Z`; await stockage.ecrireCreneaux([{ id: identifiantCreneau('ilyas', debut), accompagnantId: 'ilyas', debut, fin: new Date(Date.parse(debut) + 1_800_000).toISOString(), statut: 'libre', origine: 'ponctuel', regleId: null, reservationId: null }]); }
  const g = creerGestionnaire({
    stockage, maintenant: () => maintenant, secretJeton: 'secret-de-test-assez-long-pour-aller', verifierTurnstile: async () => 'valide' as never, prenomDe: async () => 'Ilyas',
    originesAutorisees: [], originesAdministration: [ADMIN], originesCoulisses: [COULISSES], journal: (e) => journal.push(e),
    coulisses: {
      magasin, portier, urlCoulisses: COULISSES, inviter: async () => true, banque: async () => 'cle', ...(coffre ? { coffre } : {}), ...(o.modules ? { modules: o.modules } : {}),
      fabrique: async (code) => ({ ok: true, pages: 1, manque: [], pdf: Buffer.from(`%PDF-1.5 ${code}`).toString('base64') }),
      alertes: { pousser: async () => 'ok', clePublique: 'k', envoyer: async () => {}, equipe: 'equipe@exemple.fr', urlAdministration: ADMIN },
    },
  });
  const appel = async (methode: string, chemin: string, corps?: unknown, x: { cookie?: string; admin?: boolean; sub?: string; requete?: Record<string, string> } = {}) => {
    const r = await g({ methode, chemin, requete: x.requete ?? {}, entetes: { origin: x.admin ? ADMIN : COULISSES, 'content-type': 'application/json' }, corps: corps === undefined ? null : JSON.stringify(corps), cookies: x.cookie ? [x.cookie] : [], ip: '203.0.113.5', idRequete: 'r', ...(x.admin ? { identite: { sub: x.sub ?? 'compte-equipe-1', groupes: ['administrateurs'] } } : {}) });
    const m = /\/(?:coulisses|candidats\/\w+)\/m\/([a-z-]+)(\/.*)?$/.exec(chemin); if (m && r.statut < 400) appelees.add(`${x.admin ? 'equipe' : 'candidat'} ${m[1]} ${methode} ${m[2] ?? ''}`);
    return { ...r, json: JSON.parse(r.corps || 'null') as any };
  };
  const ouvrir = async (prenom: string) => {
    const id = nouvelIdentifiant(), email = `${prenom.toLowerCase()}@exemple.fr`;
    stockage.reservations.set(id, { id, creneauId: 'C', accompagnantId: 'ilyas', debut: '2027-01-11T10:00:00.000Z', fin: '2027-01-11T10:30:00.000Z', statut: 'confirmee', prenom, email, empreinteEmail: empreinteEmail(email), recherche: 'alternance', canal: 'visio', whatsapp: null, motivation: null, fuseau: 'Europe/Paris', creeLe: '2027-01-10T10:00:00.000Z', issue: 'accompagne' });
    assert.equal((await appel('POST', '/v1/admin/candidats', { reservationId: id }, admin)).statut, 200); return id;
  };
  const entrer = async (email: string) => { const { json } = await appel('POST', '/v1/coulisses/connexion', { email }); return (await appel('POST', '/v1/coulisses/entree', { defi: json.defi, code: '12345678' })).cookies![0]!.split(';')[0]!; };
  const avancer = (ms: number) => { maintenant = new Date(maintenant.getTime() + ms); };
  const demander = (id: string, prenom: string, plus: object = {}) => appel('POST', `/v1/admin/candidats/${id}/effacement`, { prenom, origine: 'personne', ...plus }, admin);
  /** Comme l'écran : on rappelle la même adresse jusqu'à la fin. */
  const effacer = async (id: string, prenom: string, plus: object = {}) => { let r = await demander(id, prenom, plus); for (let i = 0; i < 60 && r.statut === 200 && !r.json.fini; i++) { avancer(Math.max(1, r.json.attendre) * 1000); r = await demander(id, ''); } return r; };
  return { stockage, magasin, coffre: coffre!, comptes, appelees, journal, appel, ouvrir, entrer, avancer, demander, effacer, maintenant: () => maintenant };
}
type Monde = Awaited<ReturnType<typeof monde>>;

const PNG = '\x89PNG\r\n\x1a\n';
/** Une personne complète : chaque module, chaque écriture, des deux côtés. */
async function vivre(m: Monde, prenom: string) {
  const email = `${prenom.toLowerCase()}@exemple.fr`, id = await m.ouvrir(prenom), cookie = await m.entrer(email);
  const bien = async (p: ReturnType<Monde['appel']>) => { const r = await p; assert.equal(r.statut, 200, r.corps); return r.json; };
  const lui = (module: string, methode: string, c = '', corps?: unknown) => bien(m.appel(methode, `/v1/coulisses/m/${module}${c}`, corps, { cookie }));
  const eux = (module: string, methode: string, c = '', corps?: unknown, requete?: Record<string, string>) => bien(m.appel(methode, `/v1/admin/candidats/${id}/m/${module}${c}`, corps, { ...admin, ...(requete ? { requete } : {}) }));
  await bien(m.appel('POST', '/v1/coulisses/alertes', { appareil: appareil() }, { cookie }));

  // Candidatures
  const a = await lui('candidatures', 'POST', '', { entreprise: `Atelier de ${prenom}`, poste: 'Assistante', lien: 'https://exemple.fr/offre', etape: 'a_relire' }), b = await eux('candidatures', 'POST', '', { entreprise: 'Studio Loire', poste: 'Chargée de projet' });
  await lui('candidatures', 'PUT', '/etape', { id: b.id, etape: 'relancee', version: b.version });
  const e40 = randomBytes(20).toString('hex'); await eux('candidatures', 'PUT', '/impression/morceau', { id: a.id, empreinte: e40, i: 0, morceau: Buffer.from('%PDF-1.5 offre').toString('base64') }); await eux('candidatures', 'PUT', '/impression', { id: a.id, empreinte: e40, morceaux: 1, pages: 1, texte: 'Une offre.' });
  await lui('candidatures', 'POST', '/impression', { id: a.id }); await eux('candidatures', 'POST', '/impression', { id: a.id });
  await eux('candidatures', 'PUT', '/document', { id: b.id, quoi: 'lettre', texte: `Bonjour, je suis ${prenom}.`, version: 0 }); await eux('candidatures', 'PUT', '/plus-tard', { id: b.id });
  // CV
  await eux('cv', 'PUT', '/consignes', { texte: 'Les mêmes pour tous.', version: (await eux('cv', 'GET', '/consignes')).version });
  const f1 = await lui('cv', 'POST', '/fabriquer', { code: `\\name{${prenom}}` }), f2 = await eux('cv', 'POST', '/fabriquer', { code: `\\name{${prenom}} repris` }); await lui('cv', 'POST', '/lire', { empreinte: f1.empreinte }); await eux('cv', 'POST', '/lire', { empreinte: f2.empreinte });
  await lui('cv', 'PUT', '/aide', { candidatureId: a.id, code: '\\casse', ligne: 1, dit: 'Je ne comprends pas.' });
  await lui('cv', 'PUT', '/confirmer', { candidatureId: a.id, empreinte: f1.empreinte, version: 0 }); const vu = await eux('cv', 'PUT', '/vu', { id: a.id }), an = await eux('cv', 'PUT', '/analyse', { id: a.id, analyse: [], version: vu.version });
  await eux('cv', 'PUT', '/proposer', { candidatureId: a.id, empreinte: f2.empreinte, version: an.version }); const p = (await lui('cv', 'GET')).offres[0]; await lui('cv', 'PUT', '/accord', { id: a.id, empreinte: f2.empreinte, version: p.version });
  await lui('cv', 'PUT', '/aide', { candidatureId: a.id, code: '\\casse', ligne: 1, dit: 'Encore bloquée.' });
  await eux('candidatures', 'PUT', '/feu-vert', { id: a.id, version: a.version });
  // Entretiens, parcours
  const e1 = await eux('entretiens', 'PUT', '', { candidatureId: b.id, type: 'rh', debut: '2027-01-20T09:00:00Z', lieu: 'Lyon', questions: 'Pourquoi nous ?' }), e2 = await eux('entretiens', 'PUT', '', { candidatureId: b.id, debut: '2027-01-21T09:00:00Z' });
  await eux('entretiens', 'DELETE', '', undefined, { id: e2.id }); await lui('entretiens', 'PUT', '/retour', { id: e1.id, ressenti: 'bien', suite: 'semaine', mot: 'Ouf.', version: e1.version }); await eux('parcours', 'PUT', '', { bloquait: 'Un seul CV pour tout', acompte: 'recu', version: 0 });
  // Rendez-vous : un pris puis déplacé (il tient une heure de l'agenda), d'autres demandés, proposés, choisis, annulés, racontés.
  const heures = async () => (await lui('rendez-vous', 'POST', '/heures', { type: 'point' })).heures, pris = await lui('rendez-vous', 'POST', '', { type: 'point', heure: (await heures())[0].id, sujet: 'Mon CV' });
  await eux('rendez-vous', 'PUT', '/vu', { id: pris.id }); await lui('rendez-vous', 'PUT', '/deplacer', { id: pris.id, heure: (await heures())[0].id, version: pris.version });
  const metier = await lui('rendez-vous', 'POST', '', { type: 'metier', candidatureId: a.id, sujet: 'Le métier' }); await eux('rendez-vous', 'PUT', '/personne', { id: metier.id, version: metier.version }); await lui('rendez-vous', 'PUT', '/annuler', { id: metier.id, version: metier.version + 1 });
  const bientot = new Date(m.maintenant().getTime() + 3_600_000).toISOString(), q = await eux('rendez-vous', 'PUT', '/proposer', { type: 'negociation', candidatureId: b.id, heures: [bientot] }); await lui('rendez-vous', 'PUT', '/autres', { id: q.id, mot: 'Plus tard ?', version: q.version });
  const q2 = await eux('rendez-vous', 'PUT', '/proposer', { id: q.id, heures: [bientot], version: q.version + 1 }), fixe = await lui('rendez-vous', 'PUT', '/choisir', { id: q.id, debut: bientot, version: q2.version });
  const q3 = await eux('rendez-vous', 'PUT', '/proposer', { type: 'codes', candidatureId: b.id, heures: [bientot] }); await eux('rendez-vous', 'PUT', '/annuler', { id: q3.id, mot: 'Je suis malade.', version: q3.version });
  // Messages, des deux côtés
  const deposer = async (qui: typeof lui, nature: string, octets: string, envoi: string, plus: object = {}) => { const d = await qui('messages', 'POST', '/depot', { nature }); m.coffre.objets.set(d.champs.key, { octets: new Uint8Array(Buffer.from(octets.padEnd(40, 'x'), 'latin1')), type: '', analyse: 'attente' }); return qui('messages', 'POST', '', { envoi, piece: { nature, depot: d.depot, duree: 4, ...plus } }); };
  let sticker = '';
  for (const [cote, qui] of [['candidat', lui], ['equipe', eux]] as const) {
    const t = (n: string) => `${cote}-${n}-0001`, s = await qui('messages', 'POST', '', { texte: `Un mot de ${prenom}`, envoi: t('texte') }), z = await qui('messages', 'POST', '', { texte: 'À retirer', envoi: t('retrait'), cite: s.id });
    await qui('messages', 'PUT', '/modifier', { id: s.id, texte: `Un autre mot de ${prenom}` }); await qui('messages', 'PUT', '/supprimer', { id: z.id }); await qui('messages', 'PUT', '/reaction', { id: s.id, emoji: '💪' }); await qui('messages', 'PUT', '/garder', { id: s.id, garde: true }); await qui('messages', 'PUT', '/ecrit', {}); await qui('messages', 'PUT', '/lu', {});
    for (const [n, o, plus] of [['voix', '....ftypM4A ', {}], ['photo', '\xff\xd8\xff', {}], ['document', '%PDF-1.7', { nom: `CV ${prenom}.pdf` }], ['video', '....ftypmp42', {}]] as const) await deposer(qui, n, o, t(n), plus);
    const x = await deposer(qui, 'sticker', `${PNG}${cote === 'candidat' ? prenom : 'de l’équipe'}`, t('sticker')); await qui('messages', 'PUT', '/stickers/garder', { id: x.id });
    if (cote === 'candidat') { sticker = x.piece.sticker; await eux('messages', 'PUT', '/stickers/garder', { id: x.id }); await eux('messages', 'POST', '', { envoi: 'equipe-reprise-01', piece: { nature: 'sticker', sticker } }); }
    const y = await deposer(qui, 'sticker', `${PNG}${cote} ${prenom} deux`, t('second')); await qui('messages', 'PUT', '/stickers/retirer', { sticker: y.piece.sticker });
    await qui('messages', 'POST', '', { envoi: t('banque'), piece: { nature: 'banque', genre: 'gifs', slug: 'bravo', url: 'https://static.klipy.com/a.webp' } });
    await qui('messages', 'POST', '/depot', { nature: 'photo' });
  }
  const oublie = await lui('messages', 'POST', '/depot', { nature: 'photo' }); m.coffre.objets.set(oublie.champs.key, { octets: new Uint8Array(4), type: '', analyse: 'attente' }); // un envoi jamais terminé
  // Une connexion abandonnée, et l'échange raconté une fois passé.
  await m.appel('POST', '/v1/coulisses/connexion', { email });
  m.avancer(2 * 3_600_000); await eux('rendez-vous', 'PUT', '/absent', { id: q.id, version: fixe.version }); await eux('rendez-vous', 'PUT', '/bilan', { id: q.id, bien: 'Clair.', version: fixe.version + 1 }); await lui('rendez-vous', 'PUT', '/retour', { id: q.id, mot: 'Merci.', version: fixe.version + 2 });
  return { id, email, cookie, sticker, lui, eux };
}
/** Tout ce qui parle encore de cette personne, où que ce soit dans la base et le coffre. */
function traces(m: Monde, x: { id: string; email: string }, prenom: string, sauf: readonly string[] = []) {
  const mots = [x.id, x.email, prenom, empreinteEmail(x.email), marqueDiscussion(x.id)], dit = (t: string) => mots.some((k) => t.includes(k));
  return [
    ...[...m.magasin.tiroirs].filter(([t]) => !sauf.includes(t)).flatMap(([t, l]) => [...l].filter(([k, f]) => dit(t) || dit(k) || dit(JSON.stringify(f))).map(([k]) => `${t}/${k}`)),
    ...[...m.coffre.objets].filter(([k, o]) => dit(k) || dit(Buffer.from(o.octets).toString('latin1'))).map(([k]) => k),
    ...[...m.stockage.creneaux.values()].filter((c) => dit(JSON.stringify(c))).map((c) => `creneau/${c.id}`), ...[...m.comptes].filter(dit).map((c) => `compte/${c}`),
  ];
}
const etatDe = (m: Monde, sauf: readonly string[]) => JSON.stringify([[...m.magasin.tiroirs].filter(([t, l]) => !sauf.includes(t) && l.size).map(([t, l]) => [t, [...l]]), [...m.coffre.objets.keys()].sort()]);

test('effacer : chaque module a servi, puis il ne reste rien, et la base redevient vide', async (t) => {
  process.env.BANQUE_RETENIR = 'oui'; t.after(() => { delete process.env.BANQUE_RETENIR; });
  const m = await monde({ avecReservation: true }), lina = await vivre(m, 'Lina');
  // Le filet : une écriture ajoutée à un module, et absente d'ici, fait échouer ce test. Ajoutez-la à `vivre`.
  const attendues = MODULES.flatMap((x) => ([['candidat', x.routes], ['equipe', x.equipe ?? {}]] as const).flatMap(([qui, r]) => Object.keys(r).filter((k) => !k.startsWith('GET ')).map((k) => `${qui} ${x.id} ${k}`)));
  assert.deepEqual(attendues.filter((k) => !m.appelees.has(k)), [], 'chaque écriture de chaque module doit servir avant d’effacer');
  assert.ok(traces(m, lina, 'Lina').length > 60);
  const r = await m.effacer(lina.id, 'Lina', { stickers: true }); assert.equal(r.statut, 200, r.corps); assert.equal(r.json.fini, true);
  assert.deepEqual(traces(m, lina, 'Lina', [BILLETS]), []); assert.equal(m.stockage.reservations.size, 0);
  // Ce qui reste est à l'équipe : ses consignes, ses propres stickers, son reçu. Aucune session, aucun défi, aucune heure prise.
  const restes = [...m.magasin.tiroirs].filter(([, l]) => l.size).map(([k]) => k).sort(); assert.deepEqual(restes, ['COMMUN', BILLETS, RECUS].sort());
  assert.ok([...m.coffre.objets.keys()].every((k) => k.startsWith('collection/equipe-ilyas/')), [...m.coffre.objets.keys()].join()); assert.ok(!(await m.magasin.cles('COMMUN')).some((k) => k.endsWith(lina.sticker)));
  assert.ok([...m.stockage.creneaux.values()].every((c) => c.statut === 'libre'));
  const billet = (await m.magasin.lire<any>(BILLETS, lina.id))!; assert.deepEqual(Object.keys(billet.valeur).sort(), ['demandeLe', 'fini', 'id', 'numero', 'revu']);
});

test('effacer : le voisin ne perd rien, ni ses fichiers, ni les stickers venus d’elle', async () => {
  const m = await monde(), lina = await vivre(m, 'Lina'), nora = await vivre(m, 'Nora');
  const envoi = await m.appel('POST', `/v1/admin/candidats/${nora.id}/m/messages`, { envoi: 'sticker-de-lina', piece: { nature: 'sticker', sticker: lina.sticker } }, admin); assert.equal(envoi.statut, 200);
  const chezNora = () => JSON.stringify([[...m.magasin.tiroirs.get(`CAND#${nora.id}`)!], [...m.coffre.objets.keys()].filter((k) => k.includes(nora.id)).sort(), [...m.stockage.creneaux.values()].filter((c) => c.candidatId === nora.id)]), avant = chezNora();
  const vu = (await m.appel('GET', `/v1/admin/candidats/${lina.id}/effacement`, undefined, admin)).json; assert.deepEqual([vu.candidatures, vu.cv, vu.entretiens, vu.rendezVous, vu.stickers], [2, 1, 1, 4, 1]); assert.equal(vu.reservationJusqua, '2028-01-11T10:00:00.000Z');
  const r = await m.effacer(lina.id, 'Lina'); assert.equal(r.json.fini, true); assert.equal(chezNora(), avant);
  // Sans le demander, l'équipe garde la copie qu'elle avait prise ; le reçu le compte.
  assert.equal(r.json.recu.stickersGardes, 1); assert.ok((await m.magasin.cles('COMMUN')).some((k) => k.endsWith(lina.sticker))); assert.ok(m.coffre.objets.has(`collection/equipe-ilyas/${lina.sticker}`));
  assert.equal((await m.appel('GET', '/v1/coulisses/moi', undefined, { cookie: nora.cookie })).statut, 200); assert.ok(m.comptes.has(nora.email));
  // La réservation suit encore sa règle : rien ne la réclame dans « À traiter », et personne ne rouvre ce dossier par mégarde.
  assert.equal(r.json.recu.reservationJusqua, '2028-01-11T10:00:00.000Z'); assert.ok(!(await m.appel('GET', '/v1/admin/a-traiter', undefined, admin)).json.choses.some((c: any) => c.type === 'acces'));
  assert.equal((await m.appel('POST', '/v1/admin/candidats', { reservationId: lina.id }, admin)).json.code, 'dossier_efface');
});

test('effacer : l’accès se ferme au premier geste, et plus personne n’écrit dans le dossier', async () => {
  const m = await monde(), lina = await vivre(m, 'Lina');
  const debut = await m.demander(lina.id, 'Lina'); assert.equal(debut.json.fini, false); assert.equal(debut.json.faits, 0); assert.ok(debut.json.total > 60, 'la demande répond tout de suite, avec le compte');
  assert.ok(traces(m, lina, 'Lina').length > 60); const r = await m.demander(lina.id, ''); assert.equal(r.json.fini, false); assert.ok(r.json.attendre > 0, 'une requête déjà partie peut encore écrire : on attend avant de conclure');
  assert.equal((await m.appel('GET', '/v1/coulisses/moi', undefined, { cookie: lina.cookie })).statut, 401); assert.ok(!m.comptes.has(lina.email)); assert.ok(![...m.magasin.tiroirs].some(([t, l]) => /^(SESSION|DEFI)#/.test(t) && l.size));
  for (const [methode, c] of [['POST', 'invitation'], ['POST', 'reouverture'], ['POST', 'suspension'], ['PUT', 'm/parcours'], ['GET', 'm/messages']]) assert.equal((await m.appel(methode!, `/v1/admin/candidats/${lina.id}/${c}`, methode === 'GET' ? undefined : {}, admin)).json.code, 'effacement_en_cours', c);
  // Une entrée qui se terminait à cet instant ne rouvre rien.
  assert.equal((await new Candidats(m.magasin).modifier(lina.id, { etat: 'actif' }))!.etat, 'suspendu');
  // Ce qu'une requête partie avant la fermeture écrit quand même est repris par le contrôle.
  await m.magasin.ecrire(`CAND#${lina.id}`, 'messages#m-tardif', { texte: 'Lina' }, 0); m.coffre.objets.set(`voix/${lina.id}/tardif`, { octets: new Uint8Array(4), type: '', analyse: 'sain' });
  assert.equal((await m.effacer(lina.id, 'Lina')).json.fini, true); assert.deepEqual(traces(m, lina, 'Lina', [BILLETS]).filter((x) => !x.startsWith('collection/equipe') && !x.startsWith('COMMUN')), []);
});

test('effacer : il faut le prénom et l’origine ; sans eux, rien ne bouge', async () => {
  const m = await monde(), lina = await vivre(m, 'Lina'), avant = etatDe(m, []);
  for (const [corps, champ] of [[{ prenom: 'Nora', origine: 'equipe' }, 'prenom'], [{ prenom: '', origine: 'equipe' }, 'prenom'], [{ origine: 'personne' }, 'prenom'], [{ prenom: 'Lina' }, 'origine'], [{ prenom: 'Lina', origine: 'autre' }, 'origine']] as const) { const r = await m.appel('POST', `/v1/admin/candidats/${lina.id}/effacement`, corps, admin); assert.equal(r.statut, 422); assert.ok(r.json.erreurs[champ]); }
  assert.equal((await m.appel('POST', `/v1/admin/candidats/${lina.id}/effacement`, { prenom: 'Lina', origine: 'personne' }, { cookie: lina.cookie })).statut, 401, 'jamais depuis les Coulisses');
  assert.equal((await m.demander(nouvelIdentifiant(), 'Lina')).statut, 404); assert.equal(etatDe(m, []), avant); assert.equal((await m.demander(lina.id, '  lINA ')).statut, 200);
});

test('effacer : une panne à n’importe quel moment se reprend, et le résultat est le même', async () => {
  // On casse la n-ième écriture ou suppression, pour n de 1 à la fin : chaque coupure possible passe ici.
  for (let n = 1, coupures = 1; coupures; n++) {
    const m = await monde(), lina = await vivre(m, 'Lina'); let k = 0; coupures = 0;
    const panne = <A extends unknown[], R>(o: any, nom: string) => { const vrai = o[nom].bind(o) as (...a: A) => Promise<R>; o[nom] = async (...a: A) => { if (++k === n) { coupures++; throw Object.assign(new Error('coupure'), { name: 'Coupure' }); } return vrai(...a); }; };
    for (const nom of ['supprimer', 'ecrire']) panne(m.magasin, nom); panne(m.coffre, 'vider'); panne(m.stockage, 'deplacerCreneaux');
    let r = await m.demander(lina.id, 'Lina'); for (let i = 0; i < 80 && !(r.statut === 200 && r.json.fini); i++) { m.avancer(5000); r = await m.demander(lina.id, 'Lina'); }
    assert.equal(r.json?.fini, true, `coupure n° ${n}`); assert.deepEqual(traces(m, lina, 'Lina', [BILLETS]).filter((x) => !/equipe|COMMUN/.test(x)), [], `coupure n° ${n}`); assert.equal((await m.magasin.cles(RECUS)).length, 1);
  }
});

test('effacer : une réponse perdue se redemande, et deux personnes à la fois ne font qu’un reçu', async () => {
  const m = await monde(), lina = await vivre(m, 'Lina'); await Promise.all([m.demander(lina.id, 'Lina'), m.demander(lina.id, 'Lina')]);
  const a = (await m.effacer(lina.id, 'Lina')).json, b = (await m.demander(lina.id, '')).json; assert.deepEqual(a, b); assert.equal((await m.magasin.cles(RECUS)).length, 1);
});

test('effacer : sans le droit de supprimer le compte, rien n’est détruit, et l’accès reste fermé', async () => {
  const m = await monde(), lina = await vivre(m, 'Lina'), lignes = (await m.magasin.cles(`CAND#${lina.id}`, 'messages#')).length, fichiers = m.coffre.objets.size, vrai = m.comptes.delete.bind(m.comptes);
  m.comptes.delete = () => { throw Object.assign(new Error('x'), { name: 'AccessDeniedException' }); };
  assert.equal((await m.demander(lina.id, 'Lina')).statut, 500); assert.equal((await m.magasin.cles(`CAND#${lina.id}`, 'messages#')).length, lignes); assert.equal(m.coffre.objets.size, fichiers); assert.equal((await m.appel('GET', '/v1/coulisses/moi', undefined, { cookie: lina.cookie })).statut, 401);
  m.comptes.delete = vrai; assert.equal((await m.effacer(lina.id, 'Lina')).json.fini, true);
});

test('effacer : des fichiers existent mais le coffre n’est pas branché, on refuse', async () => {
  const m = await monde({ coffre: null }), id = await m.ouvrir('Lina'); await m.magasin.ecrire(`CAND#${id}`, 'messages#usage-2027-01', {}, 0);
  assert.equal((await m.demander(id, 'Lina')).json.code, 'coffre_absent'); assert.equal((await m.magasin.cles(BILLETS)).length, 0); await m.magasin.supprimer(`CAND#${id}`, 'messages#usage-2027-01'); assert.equal((await m.effacer(id, 'Lina')).json.fini, true);
});

test('effacer : un module ajouté demain est vidé aussi, et le filet voit une donnée rangée ailleurs', async () => {
  const demain: ModuleServeur = { id: 'journal', etat: 'ouvert', routes: { 'PUT ': async (c) => { await c.rayon.ecrire('jour', { dit: 'Lina est contente' }, 0); return {}; } }, equipe: { 'PUT ': async (c) => { await c.commun.ecrire('derniers', { qui: c.candidat.id }, 0); return {}; } } };
  const m = await monde({ modules: [...MODULES, demain] }), id = await m.ouvrir('Lina'), x = { id, email: 'lina@exemple.fr' }, cookie = await m.entrer(x.email);
  await m.appel('PUT', '/v1/coulisses/m/journal', {}, { cookie }); assert.equal((await m.magasin.cles(`CAND#${id}`, 'journal#')).length, 1);
  await m.appel('PUT', `/v1/admin/candidats/${id}/m/journal`, {}, admin); await m.effacer(id, 'Lina');
  assert.deepEqual(traces(m, x, 'Lina', [BILLETS]), ['COMMUN/journal#derniers'], 'le tiroir est vide ; ce qui est écrit chez l’équipe se voit, et le premier test échouerait');
});

test('reçu : rien de personnel, et un second contrôle une heure plus tard', async () => {
  const m = await monde(), lina = await vivre(m, 'Lina'), { recu } = (await m.effacer(lina.id, 'Lina')).json;
  assert.ok(recu.elements > 40 && recu.fichiers >= 10); assert.equal(recu.origine, 'personne'); assert.equal(recu.controle, 'rien'); assert.equal(recu.par, 'compte-equipe-1'); assert.match(recu.numero, /^2027-01-12-[0-9a-f]{8}$/);
  for (const k of [lina.id, lina.email, 'Lina', marqueDiscussion(lina.id), empreinteEmail(lina.email)]) assert.ok(!JSON.stringify(recu).includes(k), k);
  const liste = async (sub = 'compte-equipe-1') => (await m.appel('GET', '/v1/admin/effacements', undefined, { ...admin, sub })).json; assert.equal((await liste())[0].revu, null); assert.equal((await liste())[0].parVous, true); assert.equal((await liste('autre'))[0].parVous, false);
  // Un long envoi, commencé juste avant la fermeture, arrive après le premier contrôle.
  m.coffre.objets.set(`depot/${lina.id}/tardif`, { octets: new Uint8Array(4), type: '', analyse: 'attente' }); m.avancer(66 * 60_000);
  assert.equal((await liste())[0].revu.trouves, 1); assert.ok(![...m.coffre.objets.keys()].some((k) => k.includes(lina.id))); m.avancer(66 * 60_000); assert.equal((await liste())[0].revu.trouves, 1);
  assert.ok(!JSON.stringify(m.journal).includes('exemple.fr') && !JSON.stringify(m.journal).includes('"Lina"'));
});

test('effacer : une page fermée en route se termine toute seule au passage suivant', async () => {
  const m = await monde(), lina = await vivre(m, 'Lina'); await m.demander(lina.id, 'Lina');
  assert.ok((await m.appel('GET', '/v1/admin/candidats', undefined, admin)).json[0].effacement); m.avancer(6 * 60_000);
  assert.deepEqual((await m.appel('GET', '/v1/admin/candidats', undefined, admin)).json, []); assert.equal((await m.magasin.cles(RECUS)).length, 1);
});

test('Amazon : compter ne charge que les clés, un fichier qui résiste est dit, un compte déjà parti n’est pas une erreur', async () => {
  const vues: any[] = [], pages = [{ Items: [{ SK: 'a' }], LastEvaluatedKey: { SK: 'a' } }, { Items: [{ SK: 'b' }] }], base = new MagasinDynamoDB({ send: async (c: any) => { assert.ok(c instanceof QueryCommand); vues.push(c.input); return pages.shift(); } } as never, 't');
  assert.deepEqual(await base.cles('CAND#x'), ['a', 'b']); assert.ok(vues.every((v) => v.ProjectionExpression === 'SK' && v.ConsistentRead)); assert.deepEqual(vues[1].ExclusiveStartKey, { SK: 'a' });
  const s3: any[] = [], suite = [{ Contents: [{ Key: 'voix/x/1' }], IsTruncated: true, NextContinuationToken: 'n' }, { Contents: [{ Key: 'voix/x/2' }] }, {}, { Errors: [{ Code: 'AccessDenied' }] }], coffre = new CoffreS3({ send: async (c: any) => { s3.push(c); return suite.shift(); } } as never, 'seau');
  assert.deepEqual(await coffre.lister('voix/x/'), ['voix/x/1', 'voix/x/2']); assert.ok(s3[1] instanceof ListObjectsV2Command); assert.equal(s3[1].input.ContinuationToken, 'n'); await coffre.vider(['voix/x/1']); assert.ok(s3[2] instanceof DeleteObjectsCommand); await assert.rejects(coffre.vider(['voix/x/2']), { name: 'AccessDenied' }); await coffre.vider([]); assert.equal(s3.length, 4);
  const noms = ['', 'UserNotFoundException', 'AccessDeniedException'], p = portierCognito({ send: async (c: any) => { assert.ok(c instanceof AdminDeleteUserCommand); assert.equal(c.input.Username, 'lina@exemple.fr'); const name = noms.shift(); if (name) throw Object.assign(new Error('x'), { name }); return {}; } } as never, { pool: 'p', client: 'c' });
  assert.equal(await p.supprimer('Lina@exemple.fr'), true); assert.equal(await p.supprimer('lina@exemple.fr'), false); await assert.rejects(p.supprimer('lina@exemple.fr'), { name: 'AccessDeniedException' });
});
