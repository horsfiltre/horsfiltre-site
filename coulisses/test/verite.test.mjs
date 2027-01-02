// Aucune phrase fausse : chaque écran est dessiné pour de vrai, état par état, à partir de ce que le serveur sait.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { lu, poserPage } from './page-factice.mjs';

const body = poserPage();
const { creerNoyau } = await import('../js/noyau.js');
const { MODULES } = await import('../modules/index.js');
const { aRelancer, fil, noteeLe } = await import('../js/candidature.js');
const { bilan, chiffres, phraseCalme, resume, titreBilan } = await import('../js/bilan.js');
const { aLEcran, lireJusqua } = await import('../js/conversation.js');
await import('../../api/src/coulisses/modules/index.mts'); // d'abord l'index : les modules et le noyau se connaissent
const { compter } = await import('../../api/src/coulisses/modules/parcours.mts');

const J = 86_400_000, le = (n) => new Date(Date.now() + n * J).toISOString(), tard = () => new Promise((ok) => setTimeout(ok, 0));
const cand = (id, etape, x = {}) => ({ id, entreprise: `Maison ${id}`, poste: 'Assistante', lien: null, etape, envoyeeLe: le(-9), bougeLe: le(-2), etoffe: 0, passages: { [etape]: le(-2) }, version: 1, documents: {}, versionDocuments: 0, impression: null, ...x });
const entr = (candidatureId, debut, x = {}) => ({ id: `e${candidatureId}`, candidatureId, type: 'rh', debut, lieu: 'https://meet.google.com/abc', questions: '', retour: null, finie: false, version: 1, entreprise: `Maison ${candidatureId}`, poste: 'P', etoffe: 0, ...x });
const rdv = (x) => ({ id: 'r', type: 'point', candidatureId: null, etat: 'fixe', creeLe: le(-3), bougeLe: le(-3), sujet: '', debut: le(1), fin: le(1.02), avec: null, lien: 'https://meet.google.com/abc', propose: [], mot: '', bilan: null, retour: null, version: 1, nom: 'Un point', minutes: 30, entreprise: null, etoffe: null, fini: false, surAgenda: true, prenom: 'Ilyas', ...x });
const cvDe = (id, x = {}) => ({ id, domaine: null, candidatureId: id, actuelle: { empreinte: 'a', le: le(-1), pages: 1 }, proposee: null, versions: [], aLire: false, version: 1, ...x });

/** La vraie scène, avec les vrais modules, et les réponses qu'on lui donne. */
async function scene({ candidatures = [], entretiens = [], rendezvous = [], offres = candidatures.map((c) => cvDe(c.id)), bases = [], parcours = {}, panne = [] } = {}) {
  body.replaceChildren(); globalThis.localStorage.getItem = () => null;
  const ecran = document.createElement('main'); body.append(ecran);
  const appels = [], d = { candidatures: { candidatures }, entretiens: { entretiens }, 'rendez-vous': { rendezvous }, cv: { bases, offres, consignes: true }, messages: { messages: [], nouveaux: 0, repere: 0, lu: '', vu: null }, appel: { candidatures: [] },
    parcours: { bloquait: '', acompte: 'a_venir', solde: 'sans_objet', version: 0, depuis: le(-30), signature: null, ...compter(candidatures, entretiens), ...parcours } };
  const api = async (methode, chemin, corps) => { const [, , id] = chemin.split('/'); appels.push([methode, chemin, corps]); if (panne.includes(id)) throw new Error('panne'); return methode === 'GET' ? structuredClone(d[id]) : {}; };
  const noyau = creerNoyau({ scene: ecran, api, moi: { prenom: 'Lina', accompagnant: 'Ilyas', recherche: 'alternance', modules: MODULES.map((m) => m.id) }, modules: MODULES, sortir() {} });
  await noyau.demarrer();
  const dernier = () => body.querySelectorAll('.ecran').at(-1), boutons = (ou, t) => ou.querySelectorAll('button').filter((b) => lu(b).includes(t));
  return { ecran, appels, une: () => lu(ecran.querySelector('.affiches')), accueil: () => lu(ecran), dernier, async ouvrir(t, ou = ecran) { const [b] = boutons(ou, t); assert.ok(b, `bouton « ${t} » dans : ${lu(ou)}`); b.toucher(); await tard(); return lu(dernier()); } };
}
const EQUIPE = /Ilyas (prépare|relit|cherche|s’en occupe|vous attend|vous répond|vous écrit)/;

test('accueil : un jour sans nouvelle dit où l’on en est, jamais le message du premier jour', async () => {
  const s = await scene({ candidatures: [cand('A', 'envoyee'), cand('B', 'envoyee'), cand('C', 'relancee'), cand('D', 'refusee')] });
  assert.match(s.une(), /Bonjour Lina\. 3 candidatures en attente de réponse\./); assert.doesNotMatch(s.une(), /vous y êtes|première étape|refus/i);
  assert.match((await scene()).une(), /Lina, vous y êtes\. Ajoutez votre première candidature\./);
  assert.match((await scene({ candidatures: [cand('D', 'refusee')] })).une(), /Bonjour Lina\. Aucune candidature en cours\./);
  const loin = await scene({ candidatures: [cand('A', 'entretien')], entretiens: [entr('A', le(12))], rendezvous: [rdv({ debut: le(9), fin: le(9.02) })] });
  assert.match(loin.une(), /1 candidature en cours\./); assert.match(loin.une(), /Prochain entretien : le /); assert.match(loin.une(), /Prochain rendez-vous : le /);
  const panne = await scene({ candidatures: [cand('A', 'envoyee')], panne: ['entretiens'] });
  assert.match(panne.une(), /Une partie de la page ne s’affiche pas/);
});

test('aucun écran ne dit ce que l’équipe est en train de faire : il ne le sait pas', async () => {
  for (const etape of ['a_relire', 'prete', 'envoyee', 'relancee', 'entretien', 'proposition', 'signee', 'refusee']) for (const avecCv of [true, false]) {
    const s = await scene({ candidatures: [cand('A', etape)], offres: avecCv ? [cvDe('A')] : [] });
    assert.doesNotMatch(s.accueil(), EQUIPE, etape); assert.doesNotMatch(await s.ouvrir('Maison A'), EQUIPE, `dossier, ${etape}`);
  }
  for (const r of [rdv({ etat: 'demande', debut: null, fin: null }), rdv({ etat: 'demande', type: 'metier', debut: null, fin: null }), rdv({ debut: le(-1), fin: le(-.9), fini: true }), rdv({ debut: le(.005), fin: le(.03) })]) { const s = await scene({ rendezvous: [r] }); assert.doesNotMatch(s.accueil(), EQUIPE); assert.doesNotMatch(await s.ouvrir(r.type === 'metier' ? 'Quelqu’un du métier' : 'Un point'), EQUIPE); }
});

test('dossier : refusé ou signé, plus rien n’est annoncé ni réclamé', async () => {
  for (const etape of ['refusee', 'signee']) {
    const s = await scene({ candidatures: [cand('A', etape, { documents: { message: 'Bonjour,' } })], offres: [], entretiens: [entr('A', le(1), { finie: true })] });
    assert.doesNotMatch(s.une(), /Demain|répéter/); const t = await s.ouvrir('Maison A');
    assert.doesNotMatch(t, /patch|À ajouter|Il manque|Demain/i, etape);
    assert.doesNotMatch(await s.ouvrir('Le recruteur', s.dernier()), /L’envoyer/);
  }
  const repris = await scene({ candidatures: [cand('A', 'refusee')], offres: [cvDe('A', { proposee: { empreinte: 'b', le: le(-1) } })] });
  assert.doesNotMatch(repris.une(), /CV a changé/);
});

test('fil : seules les étapes qui ont eu lieu sont cochées, et une proposition a son nom', () => {
  const dit = (c, e) => fil(c, e).map((x) => `${x.nom}${x.etat ? `:${x.etat}` : ''}`).join(' ');
  assert.equal(dit({ etape: 'entretien', passages: { envoyee: le(-5), entretien: le(-1) } }), 'Envoyée:oui Entretien:ici Signée');
  assert.equal(dit({ etape: 'entretien', passages: { envoyee: le(-9), relancee: le(-4), entretien: le(-1) } }), 'Envoyée:oui Relancée:oui Entretien:ici Signée');
  assert.equal(dit({ etape: 'proposition', passages: { proposition: le(-1) } }), 'Envoyée:oui Proposition:ici Signée');
  assert.equal(dit({ etape: 'signee', passages: { entretien: le(-4), signee: le(-1) } }), 'Envoyée:oui Entretien:oui Signée:oui');
  assert.equal(dit({ etape: 'envoyee', passages: {} }, true), 'Envoyée:oui Entretien:ici Signée');
  for (const etape of ['a_relire', 'prete', 'refusee']) assert.equal(dit({ etape, passages: {} }, true), '');
});

test('dates : on ne date que ce qu’on sait, et un entretien prévu n’appelle pas de relance', async () => {
  assert.equal(noteeLe({ etape: 'envoyee', bougeLe: le(0), passages: {} }), null);
  const c = { etape: 'envoyee', bougeLe: le(-8), passages: {} }; assert.equal(aRelancer(c), true); assert.equal(aRelancer(c, true), false); assert.equal(aRelancer({ ...c, bougeLe: le(-6) }), false);
  const s = await scene({ candidatures: [cand('A', 'envoyee', { bougeLe: le(0), passages: {} }), cand('B', 'entretien', { bougeLe: le(0), passages: { entretien: le(0) } })] });
  assert.doesNotMatch(s.accueil(), /(Envoyée|Entretien) aujourd’hui/);
});

const serveur = (candidatures, entretiens = [], x = {}) => ({ signature: null, ...compter(candidatures, entretiens), ...x });
test('« Où vous en êtes » : un seul calcul, et il compte juste', () => {
  const l = [cand('A', 'a_relire', { passages: { a_relire: le(-3) } }), cand('B', 'prete'), cand('C', 'envoyee', { passages: {} }), cand('D', 'refusee', { passages: { envoyee: le(-9), entretien: le(-5), refusee: le(-1) } }), cand('E', 'refusee', { passages: { refusee: le(-1) } }), cand('F', 'refusee', { passages: { a_relire: le(-5), refusee: le(-1) } }), cand('G', 'proposition')];
  const n = compter(l, [entr('C', le(1)), entr('E', le(3)), entr('D', le(-4))]);
  assert.equal(n.envoyees, 4, 'ni à relire, ni feu vert, ni abandonnée avant l’envoi');
  assert.equal(n.interesses.length, 3, 'C a un entretien, D s’était intéressée avant de dire non, G propose');
  assert.equal(n.entretiens.length, 2, 'celui d’une candidature finie avant n’aura pas lieu'); assert.equal(n.enAttente, 0); assert.equal(n.enDiscussion, 2);
});
test('« Où vous en êtes » : la carte et l’écran disent les mêmes nombres, sans zéro ni refus', async () => {
  const s = await scene({ candidatures: [cand('A', 'envoyee'), cand('B', 'a_relire'), cand('C', 'refusee')], entretiens: [entr('A', le(1))] });
  const carte = lu(s.ecran.querySelectorAll('button').find((b) => lu(b).includes('Où vous en êtes'))); assert.match(carte, /1 intéressé, 1 entretien demain/);
  const t = await s.ouvrir('Où vous en êtes'), gros = s.dernier().querySelector('.chiffres');
  assert.match(lu(gros), /^1 intéressé 1 entretien demain$/); assert.match(t, /2 candidatures envoyées/); assert.doesNotMatch(t, /réponse|refus/i);
  const vide = await scene({ candidatures: [cand('A', 'envoyee')] }), v = await vide.ouvrir('Où vous en êtes');
  assert.match(v, /C’est parti\. 1 candidature envoyée\./); assert.equal(vide.dernier().querySelector('.chiffres'), null, 'un zéro ne s’affiche pas'); assert.equal(vide.dernier().querySelector('svg'), null, 'ni une courbe plate');
  const avant = await scene({ candidatures: [cand('A', 'a_relire')] }); assert.match(await avant.ouvrir('Où vous en êtes'), /Avant l’envoi\. Aucune candidature n’est encore partie\./);
});
test('« Où vous en êtes » : les mots suivent les faits', () => {
  const b = (l, e) => bilan(serveur(l, e));
  assert.equal(resume(b([cand('A', 'entretien')], [entr('A', le(-3)), entr('A', le(9))])), '1 intéressé, 2 entretiens, dont 1 à venir');
  assert.equal(titreBilan(b([cand('A', 'refusee', { passages: { entretien: le(-5), refusee: le(-1) } })])), 'C’est parti.', 'rien n’avance si tout est fini');
  assert.deepEqual(chiffres(b([cand('A', 'envoyee')])), []); assert.equal(phraseCalme(b([cand('A', 'a_relire')])), '1 candidature en cours.');
  assert.equal(chiffres(bilan({ candidatures: 2 })).length, 0, 'une ancienne copie gardée par le téléphone ne casse rien');
});
test('courbe : aucun orangé, seulement des couleurs déjà dans la feuille de style', () => {
  const t = readFileSync(new URL('../modules/parcours/vue.js', import.meta.url), 'utf8'), css = readFileSync(new URL('../styles.css', import.meta.url), 'utf8');
  assert.ok(!t.includes('#f2b36b')); for (const c of t.match(/#[0-9a-f]{3,6}\b/gi)) assert.ok(css.includes(c), c);
});
test('paiement : la carte et l’écran s’accordent, et « si vous signez » s’arrête à la signature', async () => {
  const s = async (parcours) => { const x = await scene({ parcours }); return [x.accueil(), await x.ouvrir('Le paiement')]; };
  const [carte, ecran] = await s({ acompte: 'recu', solde: 'attendu' }); assert.match(carte, /Le reste à régler/); assert.doesNotMatch(carte, /Rien à payer/); assert.match(ecran, /Le reste à régler\./);
  assert.doesNotMatch((await s({ acompte: 'recu', signature: { entreprise: 'X', etoffe: 0, le: le(-1) } }))[1], /si vous signez/);
  assert.doesNotMatch((await s({ acompte: 'attendu', solde: 'recu' }))[1], /ne devez plus rien/);
});
test('rendez-vous : des heures passées ne se choisissent plus, et « Rejoindre » ne se promet qu’avec un lien', async () => {
  assert.match((await scene({ rendezvous: [rdv({ etat: 'propose', debut: null, fin: null, propose: [le(-1)] })] })).accueil(), /Ces heures sont passées/);
  const s = await scene({ rendezvous: [rdv({ debut: le(.005), fin: le(.03), lien: null })] }); assert.doesNotMatch(s.une(), /Rejoindre|en visio|vous attend/);
  const pris = [rdv({ id: 'm', type: 'metier', candidatureId: 'A', etat: 'sans_personne', debut: null, fin: null }), rdv({ id: 's', type: 'simulation_rh', candidatureId: 'A', creeLe: le(-1) })];
  assert.match((await scene({ rendezvous: pris.slice(0, 1) })).une(), /Personne de libre/); assert.doesNotMatch((await scene({ rendezvous: pris })).accueil(), /Personne de libre/);
  for (const [bases, oui] of [[[], true], [[{ ...cvDe('B'), domaine: 'Vente', candidatureId: null }], false]]) { const x = await scene({ bases }); assert.equal((await x.ouvrir('Prendre rendez-vous')).includes('Votre premier CV'), oui); }
});
test('entretien passé ou candidature finie : ni visio à rejoindre, ni répétition à prendre', async () => {
  const s = await scene({ candidatures: [cand('A', 'entretien')], entretiens: [entr('A', le(-2), { questions: 'Pourquoi nous ?', retour: { ressenti: 'bien' } })] });
  const b = s.ecran.querySelectorAll('button').find((x) => lu(x).includes('Raconté')); b.toucher(); await tard();
  assert.doesNotMatch(lu(s.dernier()), /Rejoindre|Répéter avec|du métier/);
});
test('porte : elle ne promet rien, et n’affirme pas qu’un code est parti', () => {
  const t = readFileSync(new URL('../js/porte.js', import.meta.url), 'utf8'); assert.doesNotMatch(t, /Tout est prêt|partis vers|code est parti/);
});

test('lu : un message qui n’est pas passé sous les yeux reste à lire, même si les suivants ont été vus', () => {
  const m = (i, de = 'candidat', x = {}) => ({ id: `m${i}`, de, le: `2027-01-02T10:0${i}:00.000Z`, ...x }), l = [m(1), m(2, 'equipe'), m(3), m(4, 'candidat', { supprime: true }), m(5)];
  assert.equal(lireJusqua(l, 'equipe', '', new Set()), null); assert.equal(lireJusqua(l, 'equipe', '', new Set(['m5'])), null);
  assert.equal(lireJusqua(l, 'equipe', '', new Set(['m1', 'm5'])), m(1).le); assert.equal(lireJusqua(l, 'equipe', m(1).le, new Set(['m3', 'm5'])), m(5).le);
});
test('lu : plus bas que l’écran, derrière l’en-tête ou à peine entré, un message n’est pas vu', () => {
  assert.equal(aLEcran({ top: 1245, bottom: 1300 }, 0, 900), false); assert.equal(aLEcran({ top: 20, bottom: 70 }, 60, 800), false); assert.equal(aLEcran({ top: 780, bottom: 880 }, 60, 800), false);
  assert.equal(aLEcran({ top: 300, bottom: 350 }, 60, 800), true); assert.equal(aLEcran({ top: -900, bottom: 900 }, 60, 800), true, 'un message plus grand que l’écran finit par être lu');
});
test('lu : plus aucun écran ne marque tout comme lu d’un coup', () => {
  for (const d of ['coulisses', 'admin']) for (const f of readdirSync(new URL(`../../${d}/js`, import.meta.url), { recursive: true }).filter((x) => x.endsWith('.js'))) assert.doesNotMatch(readFileSync(new URL(`../../${d}/js/${f}`, import.meta.url), 'utf8'), /'\/lu', \{\}/, `${d}/js/${f}`);
});
/** La vraie conversation, posée à une hauteur donnée de l'écran. */
async function ouvrirConversation(o) {
  globalThis.requestAnimationFrame = (f) => setTimeout(f, 0);
  const { creerConversation } = await import('../js/conversation.js'), envois = [], etat = { haut: o.haut, recouvert: false }; document.hasFocus = () => o.actif !== false; document.hidden = Boolean(o.cache);
  const m = (i) => ({ id: `2027-01-02T10:0${i}:00.000Z-essai000${i}`, de: 'candidat', texte: `Mot ${i}`, le: `2027-01-02T10:0${i}:00.000Z` });
  const c = creerConversation({ moi: 'equipe', autre: 'Lina', dire() {}, memoire: { lire: () => null, ecrire() {}, oublier() {} }, depart: { messages: [m(1), m(2)], nouveaux: 2, repere: 1, lu: '', vu: null }, api: async (methode, chemin, corps) => { if (chemin === '/lu') envois.push(corps); return { repere: 1, vu: null, ecrit: false }; } });
  body.replaceChildren(c.el); const fil = c.el.querySelector('.cv-fil'); fil.scrollTo = () => {};
  const P = Object.getPrototypeOf(body); P.offsetHeight = 0;
  P.getBoundingClientRect = function () { const i = c.el.querySelectorAll('.cv-b').indexOf(this); return i < 0 ? { top: etat.haut, bottom: etat.haut + 600, left: 0, width: 300 } : { top: etat.haut + 40 + i * 60, bottom: etat.haut + 90 + i * 60, left: 0, width: 300 }; };
  P.contains = function (x) { return x === this || this.tous((y) => y === x).length > 0; }; document.elementFromPoint = () => (etat.recouvert ? body : fil.querySelector('.cv-b'));
  return { c, envois, etat, attendre: (ms) => new Promise((ok) => setTimeout(ok, ms)) };
}
test('lu : ouvrir une page où la conversation est hors de l’écran, cachée ou recouverte ne marque rien ; la voir, oui', async () => {
  for (const o of [{ haut: 1245 }, { haut: 100, actif: false }, { haut: 100, cache: true }]) { const x = await ouvrirConversation(o); await x.attendre(1300); x.c.arreter(); assert.deepEqual(x.envois, [], JSON.stringify(o)); }
  const x = await ouvrirConversation({ haut: 100 }); x.etat.recouvert = true; await x.attendre(1300); assert.deepEqual(x.envois, [], 'derrière une fenêtre');
  x.etat.recouvert = false; x.c.arreter(); const y = await ouvrirConversation({ haut: 100 }); await y.attendre(1300); y.c.arreter();
  assert.deepEqual(y.envois, [{ jusqua: '2027-01-02T10:02:00.000Z' }], 'une fois, jusqu’au dernier vu');
  document.hidden = false; globalThis.requestAnimationFrame = () => {};
});
