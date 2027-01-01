// Les pièces communes à tous les modules : une affiche, un dossier, une page, le lecteur de patch. Les dessiner une seule fois,
// c'est ce qui garde les Coulisses d'un seul tenant, même quand un module s'ajoute dans deux ans.
import { h } from './dom.js';
import { calme, vibrer } from './gestes.js';
import { drap } from './etoffe.js';
import { mettreEnPage, rangerPatch } from './patch.js';

export const bouton = (texte, onclick, classe = 'plein') => h('button', { type: 'button', class: classe, onclick }, texte);
export const affiche = (etoffe, nom, sous, geste) => h('button', { type: 'button', class: 'affiche', onclick: (e) => geste(e.currentTarget) }, drap(etoffe, nom), h('b', {}, nom), h('em', {}, sous));
export const carte = (etoffe, nom, sous, geste) => h('button', { type: 'button', class: 'lecon', onclick: (e) => geste(e.currentTarget) }, drap(etoffe, nom), h('div', { class: 'ombre' }), h('b', {}, nom), h('em', {}, sous));
/** Un écran qui ne dit qu'une chose, sur son étoffe. */
export const scene = (etoffe, nom, ...contenu) => [drap(etoffe, nom, 'fond vif'), h('div', { class: 'grandT' }, ...contenu)];
export const titre = (...t) => h('h1', { tabindex: '-1' }, ...t);
/** Un titre en haut, un contenu qui défile, des boutons en bas. */
export const lecture = (nom, contenu, ...bas) => h('div', { class: 'dire' }, h('h1', { class: 'qui', tabindex: '-1' }, nom), h('div', { class: 'feuille' }, contenu), bas.length ? h('div', { class: `bas n${bas.length}` }, ...bas) : null);

export function papier(texte) {
  const el = h('div', { class: 'papier' }); let liste;
  for (const [quoi, t] of mettreEnPage(texte)) {
    if (quoi === 'point') { if (!liste) el.append(liste = h('ul')); liste.append(h('li', {}, t)); continue; }
    liste = undefined;
    el.append(h({ nom: 'h2', sous: 'p', titre: 'h3', ligne: 'p' }[quoi], quoi === 'sous' ? { class: 'sous' } : quoi === 'nom' && t.length > 24 ? { class: 'long' } : {}, t));
  }
  return el;
}
/** Un texte simple, sans mise en page devinée : un message, une lettre, une offre. */
export const courrier = (texte) => h('div', { class: 'papier' }, texte.split(/\n\s*\n/).map((p) => h('p', {}, p)));

/** Le patch : la phrase à dire est allumée, les autres en retrait. On fait défiler en parlant, sans chercher sa ligne. */
export function lecteur(texte) {
  const parties = rangerPatch(texte), dites = [], defile = h('div', { class: 'texte', tabindex: '0', role: 'region', 'aria-label': 'Le patch' }), reperes = h('div', { class: 'reperes' });
  // La ligne de lecture part de la première phrase, puis descend à sa place (30 % de l'écran) : à l'ouverture, c'est bien elle qui est allumée.
  const milieu = (b) => b.offsetTop + b.offsetHeight / 2, haute = () => defile.clientHeight * .3, debut = () => Math.min(haute(), milieu(dites[0].el));
  const vers = (b) => { vibrer(6); defile.scrollTo({ top: Math.max((milieu(b) - debut()) / 2, milieu(b) - haute()), behavior: calme() ? 'instant' : 'smooth' }); };
  parties.forEach((p, k) => {
    reperes.append(h('button', { type: 'button', onclick: () => vers((dites.find((d) => d.k === k) ?? dites[0]).el) }, p.titre || 'Commencer'));
    p.lignes.forEach((l, j) => {
      const fin = j === p.lignes.length - 1 ? ' fin' : '';
      if (l.qui !== 'vous') { defile.append(h('p', { class: l.qui + fin }, l.qui === 'eux' ? h('b', {}, 'On vous demande') : null, l.texte)); return; }
      const el = h('button', { type: 'button', class: fin.trim(), onclick: () => vers(el) }, l.texte);
      dites.push({ el, k }); defile.append(el);
    });
  });
  if (!dites.length) return [h('div', { class: 'feuille' }, courrier(texte))];
  reperes.hidden = parties.length < 2;
  let ici = -1, demande = false;
  const suivre = () => {
    demande = false;
    const haut = Math.max(0, defile.scrollTop), y = haut + Math.min(haute(), debut() + haut); let m = 0, ecart = Infinity;
    dites.forEach((d, i) => { const e = Math.abs(milieu(d.el) - y); if (e < ecart) { ecart = e; m = i; } });
    if (m === ici) return;
    dites[ici]?.el.classList.remove('ici'); dites[m].el.classList.add('ici'); ici = m;
    [...reperes.children].forEach((b, i) => b.classList.toggle('ici', i === dites[m].k));
    const a = reperes.children[dites[m].k];
    reperes.scrollTo({ left: a.offsetLeft - (reperes.clientWidth - a.offsetWidth) / 2, behavior: calme() ? 'instant' : 'smooth' });
  };
  defile.addEventListener('scroll', () => { if (!demande) { demande = true; requestAnimationFrame(suivre); } }, { passive: true });
  requestAnimationFrame(suivre);
  return [reperes, defile];
}

/** Des questions posées une par une, chacune remplace la précédente. */
export function tourner(zone, ...contenu) {
  zone.replaceChildren(...contenu);
  zone.querySelector('h1,h2')?.focus({ preventScroll: true });
  if (!calme()) [...zone.children].forEach((e, i) => e.animate([{ opacity: 0, transform: 'translateY(26px)' }, { opacity: 1, transform: 'none' }], { duration: 520, delay: i * 60, fill: 'backwards', easing: 'cubic-bezier(.16,1,.3,1)' }));
}
