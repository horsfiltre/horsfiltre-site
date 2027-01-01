// Les candidatures : une affiche par entreprise, et derrière chacune, tout son dossier.
import { h } from '../../js/dom.js';
import { drap } from '../../js/etoffe.js';
import { affiche, bouton, courrier, lecteur, lecture, papier, scene, titre } from '../../js/pieces.js';
import { ETAPES, depuis, nuits, quand } from '../../js/mots.js';

const RELANCE_JOURS = 7, FIL = ['envoyee', 'relancee', 'entretien', 'signee'];
const aRelancer = (c) => c.etape === 'envoyee' && -nuits(c.bougeLe) >= RELANCE_JOURS;
const sous = (c, e) => (e ? quand(e.debut) : aRelancer(c) ? (c.documents.message ? 'Relance prête' : 'À relancer') : `${ETAPES[c.etape]}${c.etape === 'refusee' ? '' : ` ${depuis(c.bougeLe)}`}`);
const prochain = (ctx, c) => ctx.autre('entretiens')?.entretiens.find((e) => e.candidatureId === c.id && !e.retour && Date.parse(e.debut) > Date.now());

export function affiches(ctx, { candidatures }) {
  return candidatures.filter((c) => aRelancer(c) && c.documents.message).map((c) => ({ rang: 50, haut: c.entreprise, titre: `${-nuits(c.bougeLe)} jours.`, texte: 'Pas de réponse. Votre relance est écrite.', bouton: 'La relire', etoffe: c.etoffe, nom: c.entreprise, geste: () => relancer(ctx, c) }));
}
export function etage(ctx, { candidatures }) {
  const plus = h('button', { type: 'button', class: 'affiche plus', onclick: (e) => ajouter(ctx, e.currentTarget) }, h('b', {}, 'Ajouter'), h('em', {}, candidatures.length ? 'Une candidature' : 'Votre première'));
  return { titre: 'Vos candidatures', cartes: [...candidatures.filter((c) => c.etape !== 'refusee').map((c) => affiche(c.etoffe, c.entreprise, sous(c, prochain(ctx, c)), (el) => dossier(ctx, c, el))), plus, ...candidatures.filter((c) => c.etape === 'refusee').map((c) => affiche(c.etoffe, c.entreprise, sous(c), (el) => dossier(ctx, c, el)))] };
}

const piece = (nom, texte, geste, grand) => h('button', { type: 'button', class: `piece${grand ? ' grand' : ''}`, onclick: geste }, h('b', {}, nom), h('em', {}, texte));

function dossier(ctx, c, depuisEl) {
  const d = c.documents, e = prochain(ctx, c), i = FIL.indexOf(c.etape === 'proposition' ? 'entretien' : c.etape);
  const lire = (nom, contenu, ...bas) => ctx.ouvrir(nom, lecture(nom, contenu, ...bas));
  const pieces = [
    aRelancer(c) && d.message ? piece('Relancer', 'Le message est écrit', () => relancer(ctx, c), true) : null,
    d.patch ? piece('Le patch', 'Quoi dire au téléphone', () => ctx.ouvrir(c.entreprise, [drap(c.etoffe, c.entreprise, 'fond'), h('div', { class: 'dire' }, h('h1', { class: 'qui', tabindex: '-1' }, c.entreprise), lecteur(d.patch))]), !aRelancer(c)) : null,
    d.cv ? piece('Le CV', 'Celui que vous avez envoyé', () => lire('Le CV', papier(d.cv))) : null,
    d.lettre ? piece('La lettre', 'Celle qui l’accompagne', () => lire('La lettre', courrier(d.lettre))) : null,
    d.message && !aRelancer(c) ? piece('Le recruteur', 'Le message à envoyer', () => relancer(ctx, c)) : null,
    d.offre ? piece('L’offre', 'Gardée ici, même retirée', () => lire('L’offre', papier(d.offre), c.lien ? lien(c.lien) : null)) : c.lien ? h('a', { class: 'piece', href: c.lien, target: '_blank', rel: 'noopener noreferrer' }, h('b', {}, 'L’offre'), h('em', {}, 'Sur leur site')) : null,
    d.entreprise ? piece('L’entreprise', 'Ce que d’autres en racontent', () => lire(c.entreprise, papier(d.entreprise))) : null,
    piece('Où en êtes-vous ?', ETAPES[c.etape], () => avancer(ctx, c)),
  ].filter(Boolean);
  const preparation = d.patch ? null : h('p', { class: 'vide' }, `${ctx.moi.accompagnant} prépare votre patch. Il arrivera ici.`);
  ctx.ouvrir(c.entreprise, [
    h('div', { class: 'tete' }, drap(c.etoffe, c.entreprise), h('div', { class: 'ombre' }), titre(c.entreprise), h('p', {}, `${c.poste}. ${sous(c, e)}.`)),
    i < 0 ? null : h('ol', { class: 'fil' }, FIL.map((x, k) => h('li', { class: k < i || c.etape === 'signee' ? 'oui' : k === i ? 'ici' : '' }, ETAPES[x]))),
    preparation, h('div', { class: 'pieces' }, pieces)], { depuis: depuisEl });
}
const lien = (href) => h('a', { class: 'plein', href, target: '_blank', rel: 'noopener noreferrer' }, 'Voir sur leur site');

function relancer(ctx, c) {
  const envoyer = h('a', { class: 'plein', href: `mailto:?subject=${encodeURIComponent(`${c.poste}, ma candidature`)}&body=${encodeURIComponent(c.documents.message)}` }, 'L’envoyer');
  const fait = bouton('C’est envoyé', async () => {
    fait.disabled = true;
    try { await ctx.api('PUT', '/etape', { id: c.id, etape: 'relancee', version: c.version }); await ctx.relire(); ctx.fermer(9); ctx.dire('C’est noté. À eux de jouer.'); } catch (e) { ctx.dire(e.message); fait.disabled = false; }
  }, 'plein doux');
  ctx.ouvrir(`Message pour ${c.entreprise}`, lecture(c.entreprise, courrier(c.documents.message), envoyer, ...(c.etape === 'envoyee' ? [fait] : [])));
}

function avancer(ctx, c) {
  const choix = h('div', { class: 'etapes' }, Object.entries(ETAPES).map(([etape, nom]) => h('button', { type: 'button', 'aria-pressed': String(etape === c.etape), onclick: async () => {
    if (etape === c.etape) { ctx.fermer(); return; }
    choix.inert = true;
    try { await ctx.api('PUT', '/etape', { id: c.id, etape, version: c.version }); await ctx.relire(); ctx.fermer(9); ctx.dire(etape === 'refusee' ? `On regarde ensemble pourquoi, avec ${ctx.moi.accompagnant}.` : `${c.entreprise} : ${nom.toLocaleLowerCase('fr')}.`); } catch (e) { ctx.dire(e.message); choix.inert = false; }
  } }, nom)));
  ctx.ouvrir('Où en êtes-vous ?', scene(c.etoffe, c.entreprise, titre('Où en êtes-vous ?'), h('p', {}, c.entreprise), choix));
}

function ajouter(ctx, el) {
  const champ = (nom, attributs) => { const i = h('input', { autocomplete: 'off', ...attributs }); return [h('label', { for: attributs.id }, nom), i]; };
  const [l1, entreprise] = champ('Entreprise', { id: 'c-e', maxlength: '80' }), [l2, poste] = champ('Poste', { id: 'c-p', maxlength: '120' }), [l3, adresse] = champ('Lien de l’offre, si vous l’avez', { id: 'c-l', type: 'url', inputmode: 'url', placeholder: 'https://' });
  const err = h('p', { class: 'erreur', role: 'alert' }), ok = h('button', { class: 'plein' }, 'Ajouter');
  ctx.ouvrir('Ajouter une candidature', scene(5, 'Ajouter', titre('Vous avez postulé où ?'), h('form', { class: 'champs', novalidate: true, onsubmit: async (ev) => {
    ev.preventDefault(); ok.disabled = true; err.textContent = '';
    try { await ctx.api('POST', '', { entreprise: entreprise.value, poste: poste.value, lien: adresse.value }); await ctx.relire(); ctx.fermer(); ctx.dire(`${entreprise.value.trim()} a son affiche.`); } catch (e) { err.textContent = e.message; } finally { ok.disabled = false; }
  } }, l1, entreprise, l2, poste, l3, adresse, err, ok)), { depuis: el });
}
