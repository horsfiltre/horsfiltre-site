// « Qui vous appelle ? » Un RH est au bout du fil : deux touches, et tout est sous les yeux.
import { h } from '../../js/dom.js';
import { calme, entrer, vibrer } from '../../js/gestes.js';
import { ETAPES, correspond, leJour } from '../../js/mots.js';

const DOCUMENTS = [['patch', 'Patch'], ['cv', 'CV'], ['lettre', 'Lettre']];
const RECHERCHE_DES = 6;

export async function monter(el, ctx) {
  const { connu, frais } = ctx.lire();
  let attente;
  const liste = h('section', { class: 'liste' }), fiche = h('section', { class: 'fiche', hidden: true });
  const haut = h('div', { class: 'haut' }), fermer = h('button', { type: 'button', class: 'lien', onclick: () => ctx.fermer() }, 'Fermer');
  haut.append(fermer);
  el.append(haut, liste, fiche);

  // ------------------------------------------------------------------------------------------ la liste

  function dresser(candidatures) {
    liste.replaceChildren();
    const rangs = candidatures.map((c) => ({ c, el: h('button', { type: 'button', class: 'rang', onclick: (e) => ouvrir(c, e.currentTarget) }, h('span', { class: 'qui' }, h('b', {}, c.entreprise), h('span', {}, c.poste)), h('em', {}, ETAPES[c.etape])) }));
    if (!candidatures.length) {
      liste.append(h('h1', { tabindex: '-1' }, 'Personne, pour l’instant.'), h('p', { class: 'sous' }, 'Ajoutez une candidature. Le jour où l’entreprise appelle, tout sera ici.'), h('button', { type: 'button', class: 'principal', onclick: () => ctx.aller('candidatures') }, 'Ajouter une candidature'));
    } else {
      const rien = h('p', { class: 'sous', role: 'status' }), zone = h('div', { class: 'rangs' }, rangs.map((r) => r.el));
      const champ = h('input', { type: 'search', 'aria-label': 'Chercher une entreprise', placeholder: 'Les premières lettres', autocomplete: 'off', autocorrect: 'off', spellcheck: 'false', enterkeyhint: 'go' });
      const filtrer = () => { const vus = rangs.filter((r) => { const oui = correspond(r.c.entreprise, champ.value); r.el.hidden = !oui; return oui; }); rien.textContent = vus.length ? '' : 'Aucune entreprise ne commence ainsi.'; return vus; };
      champ.addEventListener('input', filtrer);
      champ.addEventListener('keydown', (e) => { if (e.key === 'Enter') { const [un] = filtrer(); if (un) { champ.blur(); ouvrir(un.c, un.el); } } });
      liste.append(h('h1', { tabindex: '-1' }, 'Qui vous appelle ?'), ...(candidatures.length >= RECHERCHE_DES ? [champ] : []), rien, zone);
    }
  }

  // ------------------------------------------------------------------------------------------ la fiche

  let verrou, origine, hauteur = 0;
  /** L'écran ne s'éteint pas pendant qu'on parle. */
  const veiller = async () => { try { verrou = await navigator.wakeLock?.request('screen'); } catch { /* le téléphone refuse : rien de grave */ } };
  const relacher = () => { verrou?.release().catch(() => {}); verrou = undefined; };
  const auRetour = () => { if (!fiche.hidden && verrou?.released) veiller(); };
  addEventListener('focus', auRetour);

  const partie = (p, premiere) => h('section', { class: premiere ? 'partie premiere' : 'partie' }, h('h2', {}, p.titre), p.texte ? p.texte.split(/\n+/).map((t) => h('p', {}, t)) : null, p.points?.length ? h('ul', {}, p.points.map((t) => h('li', {}, t))) : null);

  function page(c, cle, nom) {
    const parties = c.documents[cle] ?? [], defile = h('div', { class: 'defile', tabindex: '0', role: 'region', 'aria-label': nom });
    if (!parties.length) {
      // L'appel arrive avant le patch : on donne de quoi gagner une heure, et l'offre sous la main.
      if (cle === 'patch') {
        defile.append(partie({ titre: 'Votre patch n’est pas encore prêt. Dites ceci', texte: '« Merci de m’appeler. Je suis en déplacement, puis-je vous rappeler dans une heure ? »' }, true),
          partie({ titre: 'Avant de raccrocher, notez', points: ['Le nom de la personne', 'Son numéro', 'L’heure convenue'] }, false),
          c.lien ? h('a', { class: 'offre', href: c.lien, target: '_blank', rel: 'noopener noreferrer' }, 'Revoir l’offre') : '');
        return h('article', { class: 'page' }, defile);
      }
      defile.append(h('div', { class: 'attend' }, h('h2', {}, { cv: 'Le CV envoyé arrive.', lettre: 'Pas de lettre ici.' }[cle]), h('p', {}, cle === 'lettre' ? 'Vous n’en avez pas envoyé, ou elle n’est pas encore rangée.' : `${ctx.moi.accompagnant} le prépare.`)));
      return h('article', { class: 'page' }, defile);
    }
    const blocs = parties.map((p, i) => partie(p, cle === 'patch' && i === 0));
    defile.append(...blocs);
    // Un mot par partie : d'une touche, on est au bon endroit au moment où la question tombe.
    const puces = parties.length > 2 && cle === 'patch' ? h('div', { class: 'puces' }, parties.map((p, i) => h('button', { type: 'button', onclick: () => { vibrer(6); defile.scrollTo({ top: blocs[i].offsetTop - 26, behavior: calme() ? 'instant' : 'smooth' }); } }, p.titre))) : null;
    if (puces) {
      const marquer = () => { const fin = defile.scrollTop + defile.clientHeight >= defile.scrollHeight - 4, i = fin ? blocs.length - 1 : Math.max(0, blocs.findLastIndex((b) => b.offsetTop - 60 <= defile.scrollTop)); [...puces.children].forEach((b, n) => b.classList.toggle('ici', n === i)); const a = puces.children[i]; puces.scrollTo({ left: a.offsetLeft - (puces.clientWidth - a.offsetWidth) / 2, behavior: calme() ? 'instant' : 'smooth' }); };
      defile.addEventListener('scroll', () => requestAnimationFrame(marquer), { passive: true });
      requestAnimationFrame(marquer);
    }
    return h('article', { class: 'page' }, puces, defile);
  }

  function ouvrir(c, rang) {
    vibrer(10);
    hauteur = scrollY; origine = rang;
    const avant = rang.querySelector('b').getBoundingClientRect();
    const titre = h('h1', { tabindex: '-1' }, c.entreprise);
    const pages = h('div', { class: 'pages' }, DOCUMENTS.map(([cle, nom]) => page(c, cle, nom)));
    const choix = h('div', { class: 'choix', role: 'group', 'aria-label': 'Documents' }, DOCUMENTS.map(([, nom], i) => h('button', { type: 'button', 'aria-pressed': String(i === 0), onclick: () => { vibrer(6); pages.scrollTo({ left: i * pages.clientWidth, behavior: calme() ? 'instant' : 'smooth' }); } }, nom)));
    const suivre = () => { const p = pages.clientWidth ? pages.scrollLeft / pages.clientWidth : 0; choix.style.setProperty('--p', p.toFixed(3)); [...choix.children].forEach((b, n) => b.setAttribute('aria-pressed', String(n === Math.round(p)))); [...pages.children].forEach((x, n) => { x.inert = n !== Math.round(p); }); };
    pages.addEventListener('scroll', () => requestAnimationFrame(suivre), { passive: true });
    const entete = h('header', {}, titre, h('p', { class: 'sous' }, `${c.poste}. Envoyée le ${leJour(c.envoyeeLe)}.`));
    fiche.replaceChildren(entete, pages, choix);
    haut.replaceChildren(h('button', { type: 'button', class: 'lien', onclick: revenir }, 'Autre entreprise'), fermer);
    liste.hidden = true; fiche.hidden = false; el.classList.add('ouverte'); scrollTo(0, 0);
    suivre(); veiller(); titre.focus({ preventScroll: true });
    if (calme()) return;
    // Le nom touché monte et devient le titre : on sait qu'on a ouvert la bonne.
    entete.lastChild.animate([{ opacity: 0 }, { opacity: 0, offset: .45 }, { opacity: 1 }], { duration: 480 });
    const apres = titre.getBoundingClientRect(), mot = { duration: 480, easing: 'cubic-bezier(.16,1,.3,1)' }, k = avant.height / apres.height;
    titre.animate([{ transform: `translate(${avant.left + avant.width / 2 - apres.left - apres.width / 2}px, ${avant.top + avant.height / 2 - apres.top - apres.height / 2}px) scale(${k})` }, { transform: 'none' }], mot);
    pages.animate([{ transform: 'translateY(46px)', opacity: 0 }, { transform: 'none', opacity: 1 }], mot);
    choix.animate([{ transform: 'translateY(120%)' }, { transform: 'none' }], mot);
  }

  function revenir() {
    relacher();
    fiche.hidden = true; liste.hidden = false; el.classList.remove('ouverte'); haut.replaceChildren(fermer);
    if (attente) { dresser(attente); attente = undefined; }
    scrollTo(0, hauteur); if (origine?.isConnected) origine.focus({ preventScroll: true });
    if (!calme()) liste.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 220 });
  }
  const auClavier = (e) => { if (e.key === 'Escape') { if (fiche.hidden) ctx.fermer(); else revenir(); } };
  addEventListener('keydown', auClavier);

  // On montre aussitôt ce qu'on connaît. Si du neuf arrive, il prend sa place, sauf pendant qu'on lit une fiche.
  const cle = (l) => JSON.stringify(l);
  if (connu) {
    dresser(connu.candidatures);
    frais.then(({ candidatures }) => { if (!el.isConnected || cle(candidatures) === cle(connu.candidatures)) return; if (fiche.hidden && !liste.querySelector('input')?.value) dresser(candidatures); else attente = candidatures; }).catch(() => {});
  } else dresser((await frais).candidatures);
  entrer(liste);
  return () => { relacher(); removeEventListener('focus', auRetour); removeEventListener('keydown', auClavier); };
}
