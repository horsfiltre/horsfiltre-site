// Les entretiens : répéter avant, raconter après.
import { h } from '../../js/dom.js';
import { drap } from '../../js/etoffe.js';
import { bouton, carte, scene, titre, tourner } from '../../js/pieces.js';
import { nuits, quand, questions } from '../../js/mots.js';

const DUREE_MS = 3_600_000;
const fini = (e) => Date.parse(e.debut) + DUREE_MS < Date.now(), genre = (e) => (e.type === 'technique' ? 'entretien technique' : 'entretien RH');
const visio = (e) => (/^https:\/\/\S+$/.test(e.lieu) ? e.lieu : null);

export function affiches(ctx, { entretiens }) {
  return entretiens.filter((e) => !e.retour).flatMap((e) => {
    if (fini(e)) return [{ rang: 10, haut: e.entreprise, titre: 'Alors ?', texte: 'Trois touches, et on prépare la suite ensemble.', bouton: 'Raconter', etoffe: e.etoffe, nom: e.entreprise, geste: () => raconter(ctx, e) }];
    if (nuits(e.debut) > 6) return [];
    const q = questions(e.questions).length;
    return [{ rang: 20 + nuits(e.debut), haut: `${e.entreprise}, ${genre(e)}`, titre: `${quand(e.debut)}.`, texte: q ? `${q} question${q > 1 ? 's' : ''} à répéter, et vous y êtes.` : `${ctx.moi.accompagnant} prépare vos questions.`, bouton: q ? 'Se préparer' : 'Voir', etoffe: e.etoffe, nom: e.entreprise, geste: () => ouvrirEntretien(ctx, e) }];
  });
}
export const etage = (ctx, { entretiens }) => ({ titre: 'Vos entretiens', cartes: [...entretiens].sort((a, b) => Number(Boolean(a.retour)) - Number(Boolean(b.retour))).map((e) => carte(e.etoffe, e.entreprise, e.retour ? 'Raconté' : fini(e) ? 'Racontez-le' : quand(e.debut), () => (fini(e) && !e.retour ? raconter(ctx, e) : ouvrirEntretien(ctx, e)))) });

function ouvrirEntretien(ctx, e) {
  const q = questions(e.questions), v = visio(e), bientot = Date.parse(e.debut) - Date.now() < 1_200_000; // vingt minutes avant, c'est la visio qui compte
  ctx.ouvrir(e.entreprise, scene(e.etoffe, e.entreprise, titre(`${quand(e.debut)}.`), h('p', {}, `${e.entreprise}, ${genre(e)}.${e.lieu && !v ? ` ${e.lieu}` : ''}`),
    h('div', { class: 'trois' }, q.length ? bouton('Répéter à voix haute', () => repeter(ctx, e, q), bientot ? 'plein doux' : 'plein') : null, v ? h('a', { class: bientot ? 'plein' : 'plein doux', href: v, target: '_blank', rel: 'noopener noreferrer' }, 'Rejoindre la visio') : null, bientot ? null : avecLui(ctx, e)), bientot || pris(ctx, e, ['metier']) ? null : bouton('Parler à quelqu’un du métier', () => ctx.demander('rendez-vous', 'prendre', pourElle(e, 'metier')), 'lien')));
}
const pourElle = (e, type) => ({ type, candidatureId: e.candidatureId, entreprise: e.entreprise, etoffe: e.etoffe });
const pris = (ctx, e, types) => ctx.autre('rendez-vous')?.rendezvous.some((r) => r.candidatureId === e.candidatureId && types.includes(r.type) && !r.fini && ['demande', 'propose', 'fixe'].includes(r.etat));
/** Répéter avec l'accompagnant, tant que ce n'est pas déjà prévu. */
function avecLui(ctx, e) { const type = e.type === 'technique' ? 'simulation_technique' : 'simulation_rh'; return pris(ctx, e, [type]) ? null : bouton(`Répéter avec ${ctx.moi.accompagnant}`, () => ctx.demander('rendez-vous', 'prendre', pourElle(e, type)), 'plein doux'); }
function repeter(ctx, e, q) {
  const zone = h('div', { class: 'repete' });
  let i = 0;
  const montrer = (vu) => {
    const dernier = i === q.length - 1, suite = () => { if (!vu && q[i].reponse) montrer(true); else if (dernier) { ctx.fermer(); ctx.dire('C’est prêt. Respirez.'); } else { i++; montrer(false); } };
    tourner(zone, h('small', {}, vu ? 'Votre réponse' : `Question ${i + 1} sur ${q.length}, à voix haute`), h('h2', { tabindex: '-1' }, q[i].question), vu ? h('p', {}, q[i].reponse) : '', h('div', { class: 'bas' }, bouton(!vu && q[i].reponse ? 'Voir ma réponse' : dernier ? 'C’est bon' : 'Question suivante', suite, vu ? 'plein' : 'plein doux')));
  };
  ctx.ouvrir('Se préparer', [drap(e.etoffe, e.entreprise, 'fond'), zone]);
  montrer(false);
}
function raconter(ctx, e) {
  const r = {}, zone = h('div', { class: 'grandT' });
  const choix = (t, sous, liste, suite) => tourner(zone, titre(t), h('p', {}, sous), h('div', { class: 'trois' }, liste.map(([nom, v]) => bouton(nom, () => suite(v), ''))));
  const un = () => choix('Alors ?', 'Une touche suffit.', [['Bien', 'bien'], ['Moyen', 'moyen'], ['Difficile', 'difficile']], (v) => { r.ressenti = v; deux(); });
  const deux = () => choix('Et la suite ?', 'Ont-ils donné une date ?', [['Cette semaine', 'semaine'], ['Plus tard', 'plus_tard'], ['Pas dit', 'pas_dit']], (v) => { r.suite = v; trois(); });
  const trois = () => {
    const mot = h('textarea', { id: 'mot', maxlength: '2000' }), ok = bouton('Envoyer', async () => {
      ok.disabled = true;
      try { await ctx.api('PUT', '/retour', { id: e.id, ...r, mot: mot.value, version: e.version }); await ctx.relire(); ctx.fermer(9); ctx.dire(`C’est noté. ${ctx.moi.accompagnant} vous répond dans la journée, en semaine.`); } catch (x) { ctx.dire(x.message); ok.disabled = false; }
    });
    tourner(zone, titre('Un mot de plus ?'), h('p', {}, 'Une question qui vous a surpris, un point à revoir. Ou rien du tout.'), h('div', { class: 'champs' }, h('label', { class: 'invisible', for: 'mot' }, 'Un mot de plus'), mot, ok));
  };
  ctx.ouvrir('Après l’entretien', [drap(e.etoffe, e.entreprise, 'fond vif'), zone]);
  un();
}
