// Les candidatures : une affiche par entreprise, et derrière chacune, tout son dossier.
import { h } from '../../js/dom.js';
import { drap } from '../../js/etoffe.js';
import { affiche, bouton, courrier, lecteur, lecture, papier, scene, titre } from '../../js/pieces.js';
import { feuille, lire as lirePdf } from '../../js/page.js';
import { ETAPES, depuis, quand } from '../../js/mots.js';
import { aRelancer as relance, attente, fil, finie, noteeLe } from '../../js/candidature.js';

const siens = (ctx, c) => ctx.autre('entretiens')?.entretiens.filter((e) => e.candidatureId === c.id) ?? [];
const aRelancer = (ctx, c) => relance(c, siens(ctx, c).length > 0);
const cvDe = (ctx, c) => ctx.autre('cv')?.offres.find((x) => x.candidatureId === c.id);
/** Avant l'envoi : ce qui manque encore, dans l'ordre. */
const avant = (ctx, c) => { const v = cvDe(ctx, c); return finie(c) ? null : v?.proposee ? 'cv_repris' : !v?.actuelle && ['a_relire', 'prete'].includes(c.etape) ? 'cv_absent' : c.etape === 'a_relire' ? 'relecture' : c.etape === 'prete' ? 'feu_vert' : null; };
const AVANT = { cv_repris: 'CV à confirmer', cv_absent: 'Il manque le CV', relecture: 'Feu vert attendu', feu_vert: 'Feu vert' };
const versCv = (ctx, c) => ctx.demander('cv', 'voir', { candidatureId: c.id, nom: c.entreprise, etoffe: c.etoffe, offre: c.documents.offre ?? '', lien: c.lien, suite: () => confirme(ctx, c) });
const prochain = (ctx, c) => (finie(c) ? undefined : siens(ctx, c).find((e) => !e.retour && Date.parse(e.debut) > Date.now()));
/** Une date n'est dite que si elle est connue : le jour où l'on touche « Entretien » n'est pas celui de l'entretien. */
function sous(ctx, c) {
  const e = prochain(ctx, c), passe = siens(ctx, c).findLast((x) => Date.parse(x.debut) <= Date.now()), le = noteeLe(c);
  if (c.etape === 'refusee') return ETAPES.refusee;
  if (e) return quand(e.debut);
  if (aRelancer(ctx, c)) return c.documents.message ? 'Relance prête' : 'À relancer';
  if (['envoyee', 'relancee', 'entretien'].includes(c.etape) && passe) return `Entretien ${depuis(passe.debut)}`;
  return le && c.etape !== 'entretien' ? `${ETAPES[c.etape]} ${depuis(le)}` : ETAPES[c.etape];
}
/** Repris s'il en avait un, écrit sinon. */
const ditCv = (ctx, c) => (cvDe(ctx, c)?.actuelle ? { titre: 'Votre CV a changé.', texte: `${ctx.moi.accompagnant} l’a repris. Voyez ce qui change, puis dites si c’est bien vous.`, bouton: 'Voir ce qui change' } : { titre: 'Votre CV est prêt.', texte: `${ctx.moi.accompagnant} l’a écrit. Lisez-le, puis dites si c’est bien vous.`, bouton: 'Le lire' });

export function affiches(ctx, { candidatures }) {
  const une = (c, rang, titreA, texte, nom, geste) => ({ rang, haut: c.entreprise, titre: titreA, texte, bouton: nom, etoffe: c.etoffe, nom: c.entreprise, geste });
  const avantEnvoi = candidatures.flatMap((c) => { const a = avant(ctx, c); return a === 'feu_vert' ? [une(c, 20, 'Feu vert.', `${ctx.moi.accompagnant} a relu votre CV. Votre candidature peut partir.`, 'Postuler', (el) => dossier(ctx, c, el))] : a === 'cv_repris' ? [une(c, 22, ditCv(ctx, c).titre, ditCv(ctx, c).texte, ditCv(ctx, c).bouton, () => versCv(ctx, c))] : a === 'cv_absent' ? [une(c, 24, 'Il manque votre CV.', 'Deux gestes, et la page se fait devant vous.', 'Le préparer', () => versCv(ctx, c))] : []; });
  return [...avantEnvoi, ...candidatures.filter((c) => aRelancer(ctx, c) && c.documents.message).map((c) => ({ rang: 50, haut: c.entreprise, titre: noteeLe(c) ? `${attente(c)} jours.` : 'Une semaine, au moins.', texte: 'Toujours pas de réponse ? Votre relance est écrite.', bouton: 'La relire', etoffe: c.etoffe, nom: c.entreprise, geste: () => relancer(ctx, c) }))];
}
export function etage(ctx, { candidatures }) {
  const plus = h('button', { type: 'button', class: 'affiche plus', onclick: (e) => ajouter(ctx, e.currentTarget) }, h('b', {}, 'Ajouter'), h('em', {}, candidatures.length ? 'Une candidature' : 'Votre première'));
  return { titre: 'Vos candidatures', cartes: [...candidatures.filter((c) => c.etape !== 'refusee').map((c) => affiche(c.etoffe, c.entreprise, AVANT[avant(ctx, c)] ?? sous(ctx, c), (el) => dossier(ctx, c, el))), plus, ...candidatures.filter((c) => c.etape === 'refusee').map((c) => affiche(c.etoffe, c.entreprise, sous(ctx, c), (el) => dossier(ctx, c, el)))] };
}

/** Ce qui est vrai : le CV attend un feu vert. Ce que fait l'équipe en ce moment, l'écran ne le sait pas. */
const RELECTURE = (ctx) => `Votre CV attend le feu vert ${deQui(ctx.moi.accompagnant)}. Patientez avant de postuler.`, deQui = (p) => (/^[aeiouyhàâéèêëîïôöùûü]/i.test(p) ? `d’${p}` : `de ${p}`);
const piece = (nom, texte, geste, grand) => h('button', { type: 'button', class: `piece${grand ? ' grand' : ''}`, onclick: geste }, h('b', {}, nom), h('em', {}, texte));

function dossier(ctx, c, depuisEl) {
  const d = c.documents, etapes = fil(c, siens(ctx, c).length > 0), close = finie(c), arelancer = aRelancer(ctx, c);
  const lire = (nom, contenu, ...bas) => ctx.ouvrir(nom, lecture(nom, contenu, ...bas));
  const a = avant(ctx, c), v = cvDe(ctx, c), cvGrand = ['cv_absent', 'cv_repris'].includes(a);
  const pieces = [
    a === 'feu_vert' ? piece('Postuler', 'Envoyez, puis revenez le dire', () => postuler(ctx, c), true) : null,
    cvGrand ? piece(a === 'cv_absent' ? 'Préparer le CV' : ditCv(ctx, c).titre.slice(0, -1), a === 'cv_absent' ? 'Deux gestes' : 'À confirmer', () => versCv(ctx, c), true) : null,
    arelancer && d.message ? piece('Relancer', 'Le message est écrit', () => relancer(ctx, c), true) : null,
    d.patch ? piece('Le patch', 'Quoi dire au téléphone', () => ctx.ouvrir(c.entreprise, [drap(c.etoffe, c.entreprise, 'fond'), h('div', { class: 'dire' }, h('h1', { class: 'qui', tabindex: '-1' }, c.entreprise), lecteur(d.patch))]), !arelancer && !cvGrand && !close) : null,
    cvGrand || (close && !v) ? null : piece('Le CV', v?.actuelle ? `Confirmé ${depuis(v.actuelle.le)}` : v?.proposee ? 'À lire' : 'À ajouter', () => versCv(ctx, c)),
    d.lettre ? piece('La lettre', 'Celle qui l’accompagne', () => lire('La lettre', courrier(d.lettre))) : null,
    d.message && !arelancer ? piece('Le recruteur', close ? 'Le message écrit pour lui' : 'Un message, si besoin', () => relancer(ctx, c)) : null,
    c.impression ? piece('L’offre', 'Gardée ici, même retirée', () => relireOffre(ctx, c)) : d.offre ? piece('L’offre', 'Gardée ici, même retirée', () => lire('L’offre', papier(d.offre), c.lien ? lien(c.lien) : null)) : c.lien ? h('a', { class: 'piece', href: c.lien, target: '_blank', rel: 'noopener noreferrer' }, h('b', {}, 'L’offre'), h('em', {}, 'Sur leur site')) : null,
    d.entreprise ? piece('L’entreprise', 'Ce que d’autres en racontent', () => lire(c.entreprise, papier(d.entreprise))) : null,
    c.etape === 'proposition' ? piece('Négocier', `Un point avec ${ctx.moi.accompagnant}`, () => ctx.demander('rendez-vous', 'prendre', { type: 'negociation', candidatureId: c.id, entreprise: c.entreprise, etoffe: c.etoffe })) : null,
    ['a_relire', 'prete'].includes(c.etape) ? null : piece('Où en êtes-vous ?', ETAPES[c.etape], () => avancer(ctx, c)),
  ].filter(Boolean);
  const preparation = a === 'relecture' ? h('p', { class: 'vide' }, RELECTURE(ctx)) : d.patch || a || close || c.etape === 'proposition' ? null : h('p', { class: 'vide' }, 'Pas encore de patch. Dès qu’il est prêt, il est ici.');
  ctx.ouvrir(c.entreprise, [
    h('div', { class: 'tete' }, drap(c.etoffe, c.entreprise), h('div', { class: 'ombre' }), titre(c.entreprise), h('p', {}, `${c.poste}. ${AVANT[a] ?? sous(ctx, c)}.`)),
    etapes.length ? h('ol', { class: 'fil' }, etapes.map((x) => h('li', { class: x.etat, 'aria-current': x.etat === 'ici' ? 'step' : null }, x.nom))) : null,
    preparation, h('div', { class: 'pieces' }, pieces)], { depuis: depuisEl });
}
/** L'annonce telle qu'elle était, imprimée par l'accompagnant. */
function relireOffre(ctx, c) {
  const etat = h('p', { class: 'etatC', role: 'status' }, 'L’offre arrive.'), lieu = h('div', { class: 'lieu' }); let doc;
  const el = ctx.ouvrir(`L’offre, ${c.entreprise}`, [drap(c.etoffe, c.entreprise, 'fond'), h('div', { class: 'vueA' }, h('h1', { class: 'qui', tabindex: '-1' }, c.entreprise), etat, lieu), c.lien ? h('div', { class: 'bas n1' }, h('a', { class: 'plein doux', href: c.lien, target: '_blank', rel: 'noopener noreferrer' }, 'Voir sur leur site')) : null], { enFermant: () => doc?.fermer() });
  (async () => {
    let pdf = '', de = 0; while (de !== null) { const r = await ctx.api('POST', '/impression', { id: c.id, de }); pdf += r.pdf; de = r.suite; }
    doc = await lirePdf(pdf, { etranger: true }); if (!el.isConnected) { doc.fermer(); return; }
    lieu.append(feuille(doc, { nom: 'L’offre' }).el); etat.textContent = `Gardée ${depuis(c.impression.le)}. Touchez la page pour l’agrandir.`;
  })().catch((e) => { etat.textContent = e.statut === undefined ? 'L’offre n’a pas pu s’afficher. Réessayez dans un instant.' : e.message; });
}
/** Le CV est confirmé : ce qui se passe ensuite dépend de l'envoi, déjà fait ou pas encore. */
function confirme(ctx, c) {
  ctx.ouvrir('C’est confirmé', scene(c.etoffe, c.entreprise, titre('C’est confirmé.'), h('p', {}, c.etape === 'a_relire' ? RELECTURE(ctx) : c.etape === 'prete' ? 'Votre candidature peut partir.' : finie(c) ? 'Ce CV reste ici.' : 'Le jour où ça sonne, cette page sera devant vous.'), bouton('D’accord', () => ctx.fermer(9))));
}
/** C'est toujours le candidat qui envoie. Ici, on lui tend l'annonce, puis on note que c'est parti. */
function postuler(ctx, c) {
  const fait = bouton('C’est envoyé', async () => { fait.disabled = true; try { await ctx.api('PUT', '/etape', { id: c.id, etape: 'envoyee', version: c.version }); await ctx.relire(); ctx.fermer(9); ctx.dire('C’est noté. À eux de jouer.'); } catch (e) { ctx.dire(e.message); fait.disabled = false; } }, 'plein doux');
  ctx.ouvrir(`Postuler chez ${c.entreprise}`, scene(c.etoffe, c.entreprise, titre('À vous de jouer.'), h('p', {}, 'Prenez votre CV, envoyez-le, puis revenez le dire ici.'), h('div', { class: 'trois' }, bouton('Prendre mon CV', () => versCv(ctx, c)), c.lien ? lien(c.lien) : null, fait)));
}
const lien = (href) => h('a', { class: 'plein', href, target: '_blank', rel: 'noopener noreferrer' }, 'Voir sur leur site');

function relancer(ctx, c) {
  const envoyer = h('a', { class: 'plein', href: `mailto:?subject=${encodeURIComponent(`${c.poste}, ma candidature`)}&body=${encodeURIComponent(c.documents.message)}` }, 'L’envoyer');
  const fait = bouton('C’est envoyé', async () => {
    fait.disabled = true;
    try { await ctx.api('PUT', '/etape', { id: c.id, etape: 'relancee', version: c.version }); await ctx.relire(); ctx.fermer(9); ctx.dire('C’est noté. À eux de jouer.'); } catch (e) { ctx.dire(e.message); fait.disabled = false; }
  }, 'plein doux');
  ctx.ouvrir(`Message pour ${c.entreprise}`, lecture(c.entreprise, courrier(c.documents.message), ...(finie(c) ? [] : [envoyer]), ...(c.etape === 'envoyee' ? [fait] : [])));
}

function avancer(ctx, c) {
  const choix = h('div', { class: 'etapes' }, Object.entries(ETAPES).filter(([k]) => !['a_relire', 'prete'].includes(k)).map(([etape, nom]) => h('button', { type: 'button', 'aria-pressed': String(etape === c.etape), onclick: async () => {
    if (etape === c.etape) { ctx.fermer(); return; }
    choix.inert = true;
    try { await ctx.api('PUT', '/etape', { id: c.id, etape, version: c.version }); await ctx.relire(); ctx.fermer(9); ctx.dire(etape === 'refusee' ? `C’est noté. Vous pouvez en parler avec ${ctx.moi.accompagnant}.` : `${c.entreprise} : ${nom.toLocaleLowerCase('fr')}.`); } catch (e) { ctx.dire(e.message); choix.inert = false; }
  } }, nom)));
  ctx.ouvrir('Où en êtes-vous ?', scene(c.etoffe, c.entreprise, titre('Où en êtes-vous ?'), h('p', {}, c.entreprise), choix));
}

function ajouter(ctx, el) {
  const garde = ctx.memoire.lire('ajout') ?? {}; let envoyee = Boolean(garde.envoyee);
  const champ = (nom, k, attributs = {}) => { const i = h('input', { id: `c-${k}`, autocomplete: 'off', ...attributs }); i.value = garde[k] ?? ''; return [h('label', { for: `c-${k}` }, nom), i]; };
  const [l1, entreprise] = champ('Entreprise', 'entreprise', { maxlength: '80' }), [l2, poste] = champ('Poste', 'poste', { maxlength: '120' }), [l3, adresse] = champ('Lien de l’offre', 'lien', { type: 'url', inputmode: 'url', placeholder: 'https://' });
  const ou = h('div', { class: 'vues', role: 'group', 'aria-label': 'Où en êtes-vous ?' }, ['À relire d’abord', 'Déjà envoyée'].map((t, i) => h('button', { type: 'button', 'aria-pressed': String(envoyee === Boolean(i)), onclick: () => { envoyee = Boolean(i); [...ou.children].forEach((b, k) => b.setAttribute('aria-pressed', String(k === i))); noter(); } }, t)));
  const noter = () => ctx.memoire.ecrire('ajout', { entreprise: entreprise.value, poste: poste.value, lien: adresse.value, envoyee });
  const err = h('p', { class: 'erreur', role: 'alert' }), ok = h('button', { class: 'plein' }, 'Continuer');
  ctx.ouvrir('Ajouter une candidature', scene(5, 'Ajouter', titre('Une nouvelle offre.'), h('form', { class: 'champs', novalidate: true, oninput: noter, onsubmit: async (ev) => {
    ev.preventDefault(); err.textContent = '';
    if (!adresse.value.trim()) { err.textContent = 'Il manque le lien de l’offre.'; adresse.focus(); return; }
    ok.disabled = true;
    try { const c = await ctx.api('POST', '', { entreprise: entreprise.value, poste: poste.value, lien: adresse.value, etape: envoyee ? 'envoyee' : 'a_relire' }); ctx.memoire.oublier('ajout'); await ctx.relire(); ctx.fermer(); versCv(ctx, c); } catch (e) { err.textContent = e.message; } finally { ok.disabled = false; }
  } }, l1, entreprise, l2, poste, l3, adresse, h('p', { class: 'etiquette' }, 'Où en êtes-vous ?'), ou, err, ok)), { depuis: el });
}
