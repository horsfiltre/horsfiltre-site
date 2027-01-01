// L'atelier : le code à gauche, la vraie page à droite. Elle se refait pendant qu'on écrit, et montre ce qui a changé.
// Toucher un mot de la page mène à sa ligne. Rien ne part sans « Envoyer à … », et rien ne change chez le candidat sans son accord.
import { h } from './dom.js';
import { messageErreur } from './api.js';
import { casesVides, expliquer, entier, extraire, pourcents } from './latex.js';
import { bilan, demanderLecture, lireAnalyse, verifier } from './offre.js';
import { preuves } from './preuves.js';
import { cases, comparer, feuille, lire, simple, telecharger, vignette } from './page.js';

const ATTENTE_MS = 900;
const garde = { lire(k) { try { return sessionStorage.getItem(`brouillon:${k}`); } catch { return null; } }, ecrire(k, v) { try { sessionStorage.setItem(`brouillon:${k}`, v); } catch { /* plein ou refusé */ } }, oublier(k) { try { sessionStorage.removeItem(`brouillon:${k}`); } catch { /* rien */ } } };
const pluriel = (n, un, des) => (n > 1 ? `${n} ${des}` : un);

/** La ligne du code où se trouve un mot de la page : celle qui contient aussi ses voisins. */
export function ligneDuMot(code, mots, mot) {
  const i = mots.indexOf(mot), autour = mots.slice(Math.max(0, i - 4), i + 5).map((m) => simple(m.t).replace(/[^a-z0-9]/g, '')).filter((t) => t.length > 1), cible = simple(mot.t).replace(/[^a-z0-9]/g, ''), L = code.split('\n'), d = L.findIndex((l) => l.includes('\\begin{document}'));
  let mieux = -1, score = 0;
  L.forEach((l, k) => { if (k <= d) return; const t = simple(l).replace(/[^a-z0-9]/g, ''); if (!cible || !t.includes(cible)) return; const s = 1 + autour.filter((a) => t.includes(a)).length; if (s > score) { score = s; mieux = k; } });
  return mieux + 1;
}

/**
 * @param {{ departs?: { nom: string, code: () => Promise<string> }[], titre: string, sous: string, prenom: string, nom: string, cle: string, code: string, reference?: string | null, offre?: string, faute?: { ligne: number | null, dit: string } | null,
 *   fabriquer: (code: string) => Promise<any>, lire: (empreinte: string) => Promise<any>, envoyer: (empreinte: string, vignette: string | null) => Promise<unknown>, feuVert?: (() => Promise<unknown>) | null, fermer: () => unknown }} o
 *   `reference` : la version confirmée par le candidat, à laquelle on compare.
 */
export function atelier(o) {
  const numeros = h('div', { class: 'num-l', 'aria-hidden': 'true' }), miroir = h('div', { class: 'code-l miroir', 'aria-hidden': 'true' }), zone = h('textarea', { class: 'code-l', spellcheck: 'false', autocapitalize: 'off', autocomplete: 'off', 'aria-label': `Le code du CV, ${o.titre}` }), page = h('div', { class: 'page-l vueA', tabindex: '0', role: 'region', 'aria-label': 'La page' });
  const etat = h('p', { class: 'etat-l', role: 'status' }), vues = h('div', { class: 'vues-l', role: 'group', 'aria-label': 'Voir' }), erreur = h('p', { class: 'fiche-erreur', role: 'alert' }), plus = h('div', { class: 'plus-l' }), tete = h('div', { class: 'tete-l' });
  const envoyer = h('button', { type: 'button', class: 'principal' }, `Envoyer à ${o.prenom}`), feu = o.feuVert ? h('button', { type: 'button', class: 'feu-l' }, 'Donner le feu vert') : null, voir = h('button', { type: 'button', class: 'lien voir' });
  const boite = h('dialog', { class: 'ecrire atelier', 'aria-label': `L’atelier : ${o.titre}` },
    h('header', {}, h('div', {}, h('h2', {}, o.titre), h('p', {}, o.sous)), h('div', { class: 'gestes-l' }, h('button', { type: 'button', class: 'lien', onclick: () => actuelle && telecharger(actuelle.doc.base64, `CV ${o.prenom} ${o.nom}`).catch(() => { erreur.textContent = 'Le fichier n’est pas parti. Réessayez.'; }) }, 'PDF'), h('button', { type: 'button', class: 'lien', onclick: () => boite.close() }, 'Fermer'))),
    etat, h('div', { class: 'deux-l' }, h('div', { class: 'cote-l' }, numeros, h('div', { class: 'zone-l' }, miroir, zone)), h('div', { class: 'droite-l' }, vues, tete, page)), h('footer', {}, erreur, h('div', {}, voir, feu, envoyer)));
  let tour = 0, minuteur, vivant = true, actuelle = null, avant = null, vue = 'page', fautive = 0, premier = true;
  const change = () => Boolean(actuelle && o.reference !== actuelle.empreinte);

  function numeroter() {
    // Les longues lignes passent à la ligne : un double invisible du texte donne à chaque numéro la hauteur de sa ligne.
    const L = zone.value.split('\n'), M = [...miroir.children]; miroir.style.width = `${zone.clientWidth}px`;
    L.forEach((l, i) => { const t = l || ' '; if (!M[i]) miroir.append(h('div', {}, t)); else if (M[i].textContent !== t) M[i].textContent = t; }); M.slice(L.length).forEach((x) => x.remove());
    const hauts = [...miroir.children].map((x) => x.offsetHeight);
    if (numeros.childElementCount !== L.length) numeros.replaceChildren(...L.map((_, i) => h('span', {}, String(i + 1))));
    [...numeros.children].forEach((s, i) => { s.style.height = `${hauts[i]}px`; }); numeros.scrollTop = zone.scrollTop;
    [...numeros.children].forEach((s, i) => s.classList.toggle('faute', i + 1 === fautive));
  }
  const montrer = (n, part) => { const l = miroir.children[n - 1]; if (l) zone.scrollTop = numeros.scrollTop = Math.max(0, l.offsetTop - zone.clientHeight * part); };
  function aller(n) {
    if (!n) return; const L = zone.value.split('\n'), d = L.slice(0, n - 1).reduce((a, l) => a + l.length + 1, 0);
    boite.classList.remove('voir-tel'); nommer(); zone.focus({ preventScroll: true }); zone.setSelectionRange(d, d + L[n - 1].length); montrer(n, .4);
  }
  const dire = (t, classe = '') => { etat.className = `etat-l ${classe}`; etat.replaceChildren(...[t].flat()); };
  function regarder() {
    if (!actuelle) { vues.replaceChildren(); return; }
    const { doc, f, trous } = actuelle, r = avant && change() ? comparer(avant.doc, doc) : null, l = [['page', 'La page'], ...(r?.endroits ? [['change', 'Ce qui change']] : []), ...(avant && change() ? [['avant', 'Avant']] : []), ...(o.offre?.trim() ? [['offre', 'Face à l’offre']] : [])];
    if (!l.some(([k]) => k === vue)) vue = 'page';
    vues.replaceChildren(...l.map(([k, n]) => h('button', { type: 'button', 'aria-pressed': String(k === vue), onclick: () => { vue = k; regarder(); } }, n)));
    const quoi = vue === 'avant' ? avant.f : f, haut = page.scrollTop; if (page.firstChild !== quoi.el) page.replaceChildren(quoi.el, plus); page.scrollTop = haut; plus.replaceChildren(); tete.replaceChildren();
    const taille = `${doc.pages.length > 1 ? `${doc.pages.length} pages` : 'Une page'}.`;
    if (vue === 'change') { f.allumer(r.neufs); dire(`${pluriel(r.endroits, 'Un endroit change', 'endroits changent')}. ${taille}`); } else if (vue === 'avant') { avant.f.allumer(r?.partis.length ? r.partis : null, false); dire(`La version confirmée par ${o.prenom}.`); }
    else if (vue === 'offre') regarderOffre(doc, f);
    else { f.allumer(trous ? cases(doc) : null, false); dire(trous ? `${pluriel(trous, 'Une case reste', 'cases restent')} à remplir. ${taille}` : `${taille} Touchez un mot pour aller à sa ligne.`, trous ? 'manque' : ''); }
  }
  /** La lecture de l'offre est celle du candidat ; les preuves, elles, sont recherchées sur la page telle qu'elle est maintenant. */
  function regarderOffre(doc, f) {
    const l = o.analyse && verifier(o.analyse, o.offre, doc);
    if (l?.length) { dire(bilan(l), l.some((x) => !x.preuve && x.poids === 'indispensable') ? 'manque' : ''); const p = preuves({ liste: l, f }); tete.replaceChildren(p.el); p.montrer(); } else { f.allumer(null); dire('L’offre n’a pas encore été lue.'); }
    plus.append(h('button', { type: 'button', class: 'lien', onclick: async () => { try { await navigator.clipboard.writeText(demanderLecture(zone.value, o.offre)); dire('Copié. Collez dans Claude, puis rapportez sa réponse.'); } catch { dire('Votre navigateur a refusé la copie.', 'souci'); } } }, l?.length ? 'Relire l’offre avec Claude' : 'Copier la demande pour Claude'),
      h('button', { type: 'button', class: 'lien', onclick: async () => { let a = null; try { a = lireAnalyse(await navigator.clipboard.readText()); } catch { /* refusé */ } if (!a) { dire('Copiez d’abord toute la réponse de Claude.', 'souci'); return; } o.analyse = a; try { await o.garderAnalyse?.(a); } catch (e) { erreur.textContent = messageErreur(e); } regarder(); } }, 'Coller sa réponse'));
  }
  function boutons(occupe = false) {
    envoyer.disabled = occupe || !actuelle || !change() || actuelle.trous > 0; envoyer.textContent = change() ? `Envoyer à ${o.prenom}` : 'Rien à envoyer';
    if (feu) { feu.disabled = occupe || !o.reference; feu.textContent = change() ? 'Feu vert, sans rien changer' : 'Donner le feu vert'; }
  }
  const souci = (f) => { fautive = f.ligne ?? 0; numeroter(); dire([f.ligne ? `Ligne ${f.ligne}. ` : '', f.dit, ' ', f.ligne ? h('button', { type: 'button', class: 'lien', onclick: () => aller(f.ligne) }, 'Y aller') : null, f.repare ? h('button', { type: 'button', class: 'lien', onclick: () => { zone.value = f.repare; refaire(0); } }, 'Réparer') : null].filter(Boolean), 'souci'); page.classList.add('vieille'); envoyer.disabled = true; };
  /** Chaque frappe annule la fabrication d'avant : seule la dernière page compte. */
  async function fabriquer() {
    const moi = ++tour, code = zone.value.trim(), f0 = entier(code) ?? pourcents(code);
    if (f0) { souci(f0); return; }
    page.classList.add('vieille'); if (!premier) dire('La page se refait…');
    try {
      const r = await o.fabriquer(code); if (moi !== tour || !vivant) return;
      if (!r.ok) { souci(expliquer(code, r)); return; }
      const doc = await lire(r.pdf); if (moi !== tour || !vivant) { doc.fermer(); return; }
      const f = feuille(doc, { nom: 'La page', surMot: (m) => aller(ligneDuMot(zone.value, doc.mots, m)) }); actuelle?.doc.fermer(); actuelle = { empreinte: r.empreinte, doc, f, trous: casesVides(code).length };
      fautive = 0; numeroter(); page.classList.remove('vieille'); erreur.textContent = '';
      if (!premier && vue === 'page' && change()) vue = 'change'; // la première fois qu'on touche au code, on voit tout de suite où
      premier = false; regarder(); boutons();
    } catch (e) { if (moi === tour && vivant) { if (!e.statut) console.error(e); dire(messageErreur(e), 'souci'); page.classList.remove('vieille'); } }
  }
  function refaire(ms = ATTENTE_MS) { if (zone.value === o.code) garde.oublier(o.cle); else garde.ecrire(o.cle, zone.value); fautive = 0; numeroter(); envoyer.disabled = true; clearTimeout(minuteur); minuteur = setTimeout(fabriquer, ms); }
  const nommer = () => { voir.textContent = boite.classList.contains('voir-tel') ? 'Le code' : 'La page'; };
  voir.addEventListener('click', () => { boite.classList.toggle('voir-tel'); nommer(); });
  zone.addEventListener('input', () => refaire());
  zone.addEventListener('paste', () => setTimeout(() => { const t = extraire(zone.value); if (t.startsWith('\\documentclass') && t !== zone.value.trim()) zone.value = t; refaire(0); }));
  zone.addEventListener('scroll', () => { numeros.scrollTop = zone.scrollTop; }, { passive: true });
  const partir = async (b, faire) => { b.disabled = true; erreur.textContent = ''; try { await faire(); garde.oublier(o.cle); boite.close(); } catch (e) { erreur.textContent = e.statut === 409 ? 'Ce CV vient de changer de l’autre côté. Votre code est gardé : fermez, rouvrez, puis renvoyez.' : messageErreur(e); boutons(); } };
  envoyer.addEventListener('click', () => partir(envoyer, async () => o.envoyer(actuelle.empreinte, await vignette(actuelle.doc).catch(() => null))));
  feu?.addEventListener('click', () => partir(feu, o.feuVert));
  boite.addEventListener('close', () => { vivant = false; clearTimeout(minuteur); actuelle?.doc.fermer(); avant?.doc.fermer(); boite.remove(); Promise.resolve(o.fermer()).catch(() => {}); });
  document.body.append(boite); boite.showModal(); nommer(); zone.value = garde.lire(o.cle) ?? o.code; numeroter(); new ResizeObserver(numeroter).observe(zone); montrer(zone.value.split('\n').findIndex((l) => l.includes('\\begin{document}')) + 1, 0); boutons(); // l'en-tête du modèle ne se touche pas : on arrive sur le CV
  if (zone.value) dire('La page arrive…'); else { boite.classList.toggle('voir-tel', false); dire(['Collez le code, ou ', ...(o.departs?.length ? [`partez d’un autre CV\u00a0: `, ...o.departs.map((x) => h('button', { type: 'button', class: 'lien', onclick: async () => { try { zone.value = await x.code(); refaire(0); } catch (e) { dire(messageErreur(e), 'souci'); } } }, x.nom))] : ['écrivez-le ici.'])]); }
  if (o.reference) o.lire(o.reference).then(async (r) => { const doc = await lire(r.pdf); avant = { doc, f: feuille(doc, { nom: 'La version d’avant' }) }; if (actuelle) regarder(); }).catch(() => {});
  if (o.faute) souci(o.faute); else if (zone.value) fabriquer();
}
