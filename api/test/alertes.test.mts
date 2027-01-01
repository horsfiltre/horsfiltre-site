import test from 'node:test';
import assert from 'node:assert/strict';
import { createECDH, createPublicKey, randomBytes, verify } from 'node:crypto';
import { StockageMemoire, nouvelIdentifiant } from '../../shared/src/index.mts';
import { MOTS, passage, type Alertes } from '../src/coulisses/alertes.mts';
import { chiffrer, creerPoussee, lireAbonnement, vapidDe, type Abonnement, type Alerte } from '../src/coulisses/pousser.mts';
import { MagasinMemoire } from '../src/coulisses/magasin.mts';
import { Candidats } from '../src/coulisses/candidats.mts';
import { creerGestionnaire } from '../src/http.mts';
import { PRIORITES } from '../src/coulisses/noyau.mts';
import type { Envoi } from '../src/courriel.mts';
import { quoiFaire } from '../../admin/js/taches.js';

test('chiffrement : exactement l’exemple de la norme (RFC 8291)', () => {
  const b = (t: string) => Buffer.from(t, 'base64url');
  const r = chiffrer({ endpoint: '', p256dh: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4', auth: 'BTBZMqHH6r4Tts7J_aSIgg' }, Buffer.from('When I grow up, I want to be a watermelon'), { privee: b('yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw'), sel: b('DGv6ra1nlYgDCS1FRnbzlw') });
  assert.equal(r.toString('base64url'), 'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN');
});
test('signature : stable pour un même secret, vérifiable, et propre à chaque service', () => {
  const s = 'secret-de-test-assez-long-pour-aller', v = vapidDe(s, 'mailto:contact@horsfiltre.fr'); assert.equal(v.publique, vapidDe(s, 'mailto:x@y.fr').publique); assert.notEqual(v.publique, vapidDe(`${s}2`, 'mailto:x@y.fr').publique);
  const h = v.signer('https://web.push.apple.com', new Date('2027-01-01T00:00:00Z')), jeton = h.match(/t=([^,]+)/)![1]!, [a, b, c] = jeton.split('.') as [string, string, string], pub = Buffer.from(v.publique, 'base64url');
  const cle = createPublicKey({ key: { kty: 'EC', crv: 'P-256', x: pub.subarray(1, 33).toString('base64url'), y: pub.subarray(33).toString('base64url') }, format: 'jwk' });
  assert.ok(verify('sha256', Buffer.from(`${a}.${b}`), { key: cle, dsaEncoding: 'ieee-p1363' }, Buffer.from(c, 'base64url'))); assert.equal(JSON.parse(Buffer.from(b, 'base64url').toString()).aud, 'https://web.push.apple.com');
});
const appareil = (hote = 'web.push.apple.com') => { const e = createECDH('prime256v1'); e.generateKeys(); return { endpoint: `https://${hote}/${randomBytes(8).toString('hex')}`, keys: { p256dh: e.getPublicKey().toString('base64url'), auth: randomBytes(16).toString('base64url') } }; };
test('appareil : seuls les vrais services d’alerte sont appelés, jamais une adresse choisie par un inconnu', () => {
  assert.ok(lireAbonnement(appareil())); assert.ok(lireAbonnement(appareil('fcm.googleapis.com')));
  for (const h of ['169.254.169.254', 'localhost', 'exemple.fr', 'web.push.apple.com.exemple.fr', 'fcm.googleapis.com:8443', 'x@exemple.fr']) assert.equal(lireAbonnement(appareil(h)), undefined, h);
  const a = appareil(); assert.equal(lireAbonnement({ ...a, endpoint: a.endpoint.replace('https', 'http') }), undefined); assert.equal(lireAbonnement({ ...a, keys: { ...a.keys, p256dh: Buffer.concat([Buffer.from([4]), Buffer.alloc(64, 7)]).toString('base64url') } }), undefined, 'un point hors de la courbe'); for (const x of [null, {}, 'x', { endpoint: 3 }]) assert.equal(lireAbonnement(x), undefined);
});
test('envoi : un appareil disparu est reconnu, une panne ne lève jamais', async () => {
  const a = lireAbonnement(appareil())!, x: Alerte = { titre: 'T', texte: 'é'.repeat(300), url: '/', marque: 'm' }, v = vapidDe('secret-de-test-assez-long-pour-aller', 'mailto:a@b.fr'), o = { urgent: true, maintenant: new Date() };
  let vu: any; const avec = (f: () => unknown) => creerPoussee(v, (async (_u: string, i: any) => { vu = i; return f(); }) as never)(a, x, o);
  assert.equal(await avec(() => ({ status: 201 })), 'ok'); assert.equal(vu.headers.urgency, 'high'); assert.ok(vu.headers.topic.length <= 32); assert.equal(vu.redirect, 'error'); assert.ok(!Buffer.from(vu.body).includes('éé'), 'rien en clair');
  assert.equal(await avec(() => ({ status: 410 })), 'parti'); assert.equal(await avec(() => ({ status: 500 })), 'echec'); assert.equal(await avec(() => { throw new Error('réseau'); }), 'echec');
});

const C = 'https://coulisses.horsfiltre.fr', A = 'https://admin.horsfiltre.fr';
async function monde() {
  const stockage = new StockageMemoire(), magasin = new MagasinMemoire(), pousses: { a: Abonnement; x: Alerte; urgent: boolean }[] = [], mails: Envoi[] = [], journal: Record<string, unknown>[] = []; let t = new Date('2027-01-12T10:00:00Z'), reponse: 'ok' | 'parti' | 'echec' = 'ok';
  await stockage.ecrireAccompagnant({ id: 'ilyas', prenom: 'Ilyas', lienVisio: 'https://meet.google.com/abc', actif: true });
  const creneau = { id: 'H'.repeat(26), accompagnantId: 'ilyas', debut: '2027-01-15T17:00:00.000Z', fin: '2027-01-15T17:30:00.000Z', statut: 'libre' as const, origine: 'ponctuel' as const, regleId: null, reservationId: null }; await stockage.ecrireCreneaux([creneau]);
  const alertes: Alertes = { clePublique: 'k', equipe: 'equipe@exemple.fr', urlAdministration: A, envoyer: async (e) => { mails.push(e); }, pousser: async (a, x, { urgent }) => { pousses.push({ a, x, urgent }); return reponse; } };
  const portier = { inviter: async () => {}, suspendre: async () => {}, rouvrir: async () => {}, commencer: async () => ({ session: 's' }), verifier: async () => ({ acces: 'a' }), preparerCle: async () => ({}), enregistrerCle: async () => {} };
  const deps = { stockage, maintenant: () => t, secretJeton: 'secret-de-test-assez-long-pour-aller', verifierTurnstile: async () => 'valide' as never, prenomDe: async () => 'Ilyas', originesAutorisees: [], originesAdministration: [A], originesCoulisses: [C], journal: (e: Record<string, unknown>) => { journal.push(e); }, coulisses: { magasin, portier: portier as never, urlCoulisses: C, inviter: async () => true, alertes } };
  const id = nouvelIdentifiant(), c = new Candidats(magasin); await c.creer({ id, recherche: 'alternance', accompagnantId: 'ilyas' } as never, { prenom: 'Lina', email: 'lina@exemple.fr' }, t); await c.modifier(id, { inviteLe: t.toISOString() });
  const g = creerGestionnaire(deps), appel = async (methode: string, chemin: string, corps?: unknown, cookie?: string) => { const r = await g({ methode, chemin, requete: {}, entetes: { origin: cookie ? C : A, 'content-type': 'application/json' }, corps: corps === undefined ? null : JSON.stringify(corps), cookies: cookie ? [cookie] : [], idRequete: 'x', ...(cookie === undefined ? { identite: { sub: 'a', groupes: ['administrateurs'] } } : {}) }); return { ...r, json: JSON.parse(r.corps || 'null') as any }; };
  const e = await appel('POST', '/v1/coulisses/connexion', { email: 'lina@exemple.fr' }, 'x=1'), cookie = (await appel('POST', '/v1/coulisses/entree', { defi: e.json.defi, code: '12345678' }, 'x=1')).cookies![0]!.split(';')[0]!;
  const moi = (m: string, u: string, b?: unknown) => appel(m, `/v1/coulisses${u}`, b, cookie), eux = (m: string, u: string, b?: unknown) => appel(m, `/v1/admin${u}`, b), dossier = (u: string) => `/candidats/${id}/m/${u}`;
  return { stockage, magasin, pousses, mails, journal, deps, id, creneau, moi, eux, dossier, passer: async (min = 0) => { t = new Date(t.getTime() + min * 60_000); return passage(deps); }, repond: (r: typeof reponse) => { reponse = r; }, vider: () => { pousses.length = 0; mails.length = 0; } };
}
test('mots : l’alerte dit la même chose que l’administration', () => { for (const q of PRIORITES) assert.equal(MOTS[q], quoiFaire({ quoi: q } as never)); });

test('équipe : une demande du candidat part aussitôt sur le téléphone, une seule fois, et ouvre la bonne page', async () => {
  const m = await monde(); assert.equal((await m.eux('GET', '/alertes')).json.cle, 'k'); assert.deepEqual((await m.eux('POST', '/alertes', { appareil: appareil() })).json, { nouveau: true, arrivee: true }); await m.passer(); m.vider();
  const c = (await m.moi('POST', '/m/candidatures', { entreprise: 'Safran', poste: 'P', lien: 'https://exemple.fr/o', etape: 'a_relire' })).json;
  assert.equal(m.pousses.length, 1); assert.deepEqual([m.pousses[0]!.x.titre, m.pousses[0]!.x.texte, m.pousses[0]!.x.url], ['Lina', 'Safran. Offre à imprimer.', `/#candidats/${m.id}/${c.id}`]);
  await m.passer(20); await m.passer(20); assert.equal(m.pousses.length, 1); assert.equal(m.mails.length, 0, 'vu sur le téléphone : pas d’e-mail en plus');
});
test('équipe : ce qui est urgent et resté sans réponse dix minutes part aussi par e-mail, une fois', async () => {
  const m = await monde(); await m.eux('POST', '/alertes', { appareil: appareil() }); const c = (await m.moi('POST', '/m/candidatures', { entreprise: 'Safran', poste: 'P', etape: 'envoyee' })).json;
  await m.eux('PUT', m.dossier('entretiens'), { candidatureId: c.id, type: 'rh', debut: '2027-01-14T09:00:00Z', questions: 'Q', lieu: '' }); m.vider();
  await m.moi('POST', '/m/rendez-vous', { type: 'simulation_rh', candidatureId: c.id }); assert.equal(m.pousses[0]!.urgent, true); assert.match(m.pousses[0]!.x.texte, /Cherche une heure/);
  const siens = () => m.mails.filter((x) => x.a === 'equipe@exemple.fr'); await m.passer(4); assert.equal(siens().length, 0); await m.passer(8); assert.equal(siens().length, 1); assert.match(siens()[0]!.texte, /#candidats\/.+\/rendez-vous\//); await m.passer(8); assert.equal(siens().length, 1);
});
test('équipe : sans téléphone, un e-mail qui regroupe ; « Plus tard » prévient quand ça revient', async () => {
  const m = await monde(); await m.moi('POST', '/m/candidatures', { entreprise: 'Safran', poste: 'P', etape: 'envoyee' }); await m.moi('POST', '/m/messages', { texte: 'Bonjour', envoi: 'abcdefgh' });
  await m.passer(11); const e = m.mails.filter((x) => x.a === 'equipe@exemple.fr'); assert.equal(e.length, 1); assert.match(e[0]!.sujet, /2.choses/); assert.ok(!e[0]!.texte.includes('Bonjour'), 'jamais le contenu d’un message');
  await m.eux('POST', '/alertes', { appareil: appareil() }); const id = (await m.moi('GET', '/m/candidatures')).json.candidatures[0].id; await m.eux('PUT', m.dossier('candidatures/plus-tard'), { id }); await m.passer(5); m.vider();
  await m.passer(60); assert.equal(m.pousses.length, 0); await m.passer(70); assert.equal(m.pousses.filter((p) => /Patch à écrire/.test(p.x.texte)).length, 1);
});
test('candidat : le patch prêt arrive sur son téléphone ; sans téléphone, par un seul e-mail, jamais la nuit', async () => {
  const m = await monde(), c = (await m.moi('POST', '/m/candidatures', { entreprise: 'Safran', poste: 'P', etape: 'envoyee' })).json; m.vider();
  await m.eux('PUT', m.dossier('candidatures/document'), { id: c.id, quoi: 'patch', texte: 'Bonjour', version: 0 }); await m.eux('POST', m.dossier('messages'), { texte: 'Regardez', envoi: 'abcdefgh' });
  await m.passer(11); const e = m.mails.filter((x) => x.a === 'lina@exemple.fr'); assert.equal(e.length, 1); assert.match(e[0]!.texte, /Safran : Votre patch est prêt/); assert.match(e[0]!.texte, /Un message pour vous/); assert.ok(!e[0]!.texte.includes('Regardez'));
  await m.moi('POST', '/alertes', { appareil: appareil() }); m.vider(); await m.eux('POST', m.dossier('messages'), { texte: 'Encore', envoi: 'abcdefgi' }); assert.deepEqual([m.pousses[0]!.x.titre, m.pousses[0]!.x.texte], ['Ilyas', '2 messages pour vous.']);
  await m.passer(12 * 60); m.repond('echec'); m.vider(); await m.eux('POST', m.dossier('messages'), { texte: 'Nuit', envoi: 'abcdefgj' }); await m.passer(15); assert.equal(m.mails.filter((x) => x.a === 'lina@exemple.fr').length, 0, '23 h 30 à Paris'); await m.passer(10 * 60); assert.equal(m.mails.filter((x) => x.a === 'lina@exemple.fr').length, 1);
});
test('candidat : un rendez-vous fixé s’écrit avec l’événement de calendrier, la veille et l’heure se rappellent, l’annulation le retire', async () => {
  const m = await monde(); await m.moi('POST', '/alertes', { appareil: appareil() }); await m.moi('POST', '/m/rendez-vous', { type: 'point', heure: m.creneau.id }); await m.passer(5);
  let e = m.mails.filter((x) => x.a === 'lina@exemple.fr'); assert.equal(e.length, 1); assert.equal(e[0]!.ics!.methode, 'PUBLISH'); assert.match(e[0]!.ics!.contenu, /DTSTART:20270115T170000Z/); m.vider();
  await m.passer(56 * 60); assert.deepEqual(m.pousses.filter((p) => p.x.url === '/').map((p) => p.x.texte), ['Demain, 18\u00a0h, avec Ilyas.']); m.vider(); // jeudi 14, 18 h 05
  await m.passer(22 * 60); assert.ok(m.pousses.some((p) => p.urgent && /vous attend bientôt/.test(p.x.texte))); m.vider();
  const r = (await m.moi('GET', '/m/rendez-vous')).json.rendezvous[0]; await m.moi('PUT', '/m/rendez-vous/annuler', { id: r.id, version: r.version }); await m.passer(5); e = m.mails.filter((x) => x.a === 'lina@exemple.fr'); assert.equal(e.length, 1); assert.equal(e[0]!.ics!.methode, 'CANCEL'); assert.match(e[0]!.ics!.contenu, /STATUS:CANCELLED/);
});
test('appareils : disparu, il est oublié ; cinq au plus ; un accès fermé n’en garde aucun ; une alerte en panne ne bloque pas le geste', async () => {
  const m = await monde(), n = async (t: string) => (await m.magasin.lister(t, 'alertes#abo-')).length; for (let i = 0; i < 7; i++) await m.moi('POST', '/alertes', { appareil: appareil() }); assert.equal(await n(`CAND#${m.id}`), 5);
  assert.equal((await m.moi('POST', '/alertes', { appareil: appareil('exemple.fr') })).statut, 422); const a = appareil(); await m.eux('POST', '/alertes', { appareil: a }); assert.equal(await n('EQUIPE'), 1); await m.eux('POST', '/alertes/retrait', { endpoint: a.endpoint }); assert.equal(await n('EQUIPE'), 0);
  m.repond('parti'); await m.eux('POST', m.dossier('messages'), { texte: 'x', envoi: 'abcdefgh' }); assert.equal(await n(`CAND#${m.id}`), 0); m.repond('ok'); await m.moi('POST', '/alertes', { appareil: appareil() }); await m.eux('POST', `/candidats/${m.id}/suspension`, {}); assert.equal(await n(`CAND#${m.id}`), 0);
  const b = await monde(); b.deps.coulisses.alertes.pousser = async () => { throw new Error('x'); }; await b.magasin.ecrire('EQUIPE', 'alertes#abo-x', { endpoint: 'e' }, 0); assert.equal((await b.moi('POST', '/m/messages', { texte: 'x', envoi: 'abcdefgh' })).statut, 200); assert.ok(b.journal.some((j) => j.evenement === 'alerte_en_echec')); assert.ok(!JSON.stringify(b.journal).includes('exemple.fr'), 'aucune adresse dans les journaux');
});
