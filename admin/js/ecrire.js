// Écrire pour un candidat : on colle ou on tape à gauche, on voit son téléphone à droite. Rien ne part sans « Mettre chez … ».
import { h } from './dom.js';
import { messageErreur } from './api.js';
import { mettreEnPage, rangerPatch } from './patch.js';

const AIDE = {
  patch: 'Collez votre patch tel quel. Une ligne seule devient un titre. « RH : » pour ce qu’on lui demande. Entre parenthèses, une note pour lui.',
  page: 'Collez le texte. Une ligne seule devient un titre, un tiret devient un point.', courrier: 'Collez le texte. Il s’affiche tel quel.',
};
// Le brouillon vit le temps de l'onglet : il survit à un rechargement, et ne reste pas sur l'ordinateur ensuite.
const garde = { lire(k) { try { return sessionStorage.getItem(`brouillon:${k}`); } catch { return null; } }, ecrire(k, v) { try { sessionStorage.setItem(`brouillon:${k}`, v); } catch { /* plein ou refusé */ } }, oublier(k) { try { sessionStorage.removeItem(`brouillon:${k}`); } catch { /* rien à oublier */ } } };

/** Ce que le candidat verra, avec les mêmes règles que son téléphone. */
export function apercu(forme, texte) {
  if (!texte.trim()) return [h('p', { class: 'rien' }, 'Son téléphone s’allume dès que vous écrivez.')];
  if (forme === 'patch') return rangerPatch(texte).flatMap((p) => [p.titre ? h('small', {}, p.titre) : null, ...p.lignes.map((l) => h('p', { class: l.qui }, l.texte))]).filter(Boolean);
  if (forme === 'courrier') return [h('div', { class: 'feuille-a' }, texte.split(/\n\s*\n/).map((p) => h('p', {}, p)))];
  return [h('div', { class: 'feuille-a' }, mettreEnPage(texte).map(([quoi, t]) => h('p', { class: `p-${quoi}` }, t)))];
}

/**
 * @param {{ titre: string, sous: string, prenom: string, cle: string, lien?: string | null, pages: { k: string, nom: string, forme: string, texte: string }[],
 *   reprises?: Record<string, { nom: string, texte: string }[]>, garder: (k: string, texte: string) => Promise<void>, relire: () => Promise<Record<string, string>>, fermer: () => unknown }} o
 */
export function ecrire(o) {
  const cle = (p) => `${o.cle}:${p.k}`, erreur = h('p', { class: 'fiche-erreur', role: 'alert' }), aide = h('p', { class: 'aide-e' }), zone = h('textarea', { spellcheck: 'true' }), ecran = h('div', { class: 'ecran-a', tabindex: '0', role: 'region', 'aria-label': `Le téléphone de ${o.prenom}` });
  const ok = h('button', { type: 'button', class: 'principal' }), reprendre = h('div', { class: 'reprises' }), voir = h('button', { type: 'button', class: 'lien voir' });
  const onglets = h('div', { class: 'onglets-e', role: 'group', 'aria-label': 'Documents', hidden: o.pages.length < 2 }, o.pages.map((p) => h('button', { type: 'button', onclick: () => montrer(p) }, p.nom)));
  const boite = h('dialog', { class: 'ecrire', 'aria-label': `Écrire pour ${o.prenom} : ${o.titre}` },
    h('header', {}, h('div', {}, h('h2', {}, o.titre), h('p', {}, o.sous, o.lien ? [' · ', h('a', { href: o.lien, target: '_blank', rel: 'noopener noreferrer' }, 'L’offre')] : null)), h('button', { type: 'button', class: 'lien', onclick: () => boite.close() }, 'Fermer')),
    onglets, h('div', { class: 'deux-e' }, h('div', { class: 'texte-e' }, aide, zone, reprendre), h('div', { class: 'tel' }, ecran)), h('footer', {}, erreur, h('div', {}, voir, ok)));
  let page = o.pages[0], image = 0;
  const change = (p) => p.saisi !== undefined && p.saisi.trim() !== p.texte.trim();
  function peindre() { image = 0; ecran.replaceChildren(...apercu(page.forme, zone.value)); }
  function etat() {
    ok.disabled = !change(page); ok.textContent = change(page) ? `Mettre chez ${o.prenom}` : page.texte ? `C’est chez ${o.prenom}` : 'Rien à envoyer';
    [...onglets.children].forEach((b, i) => { const p = o.pages[i]; b.setAttribute('aria-pressed', String(p === page)); b.classList.toggle('plein-e', Boolean(p.texte)); b.classList.toggle('modifie', change(p)); });
    reprendre.replaceChildren(...(zone.value.trim() ? [] : (o.reprises?.[page.k] ?? []).map((r) => h('button', { type: 'button', class: 'secondaire', onclick: () => { zone.value = r.texte; saisir(); zone.focus(); } }, `Partir du CV « ${r.nom} »`))));
  }
  function saisir() { page.saisi = zone.value; if (change(page)) garde.ecrire(cle(page), zone.value); else garde.oublier(cle(page)); etat(); image ||= requestAnimationFrame(peindre); }
  function montrer(p) {
    page = p; p.saisi ??= garde.lire(cle(p)) ?? undefined; zone.value = p.saisi ?? p.texte; zone.setAttribute('aria-label', `${p.nom}, ${o.titre}`); aide.textContent = AIDE[p.forme]; erreur.textContent = ''; zone.scrollTop = ecran.scrollTop = 0; etat(); peindre();
  }
  const basculer = (v) => { boite.classList.toggle('voir-tel', v); voir.textContent = v ? 'Revenir au texte' : `Voir chez ${o.prenom}`; if (v) peindre(); };
  zone.addEventListener('input', saisir);
  voir.addEventListener('click', () => basculer(!boite.classList.contains('voir-tel')));
  ok.addEventListener('click', async () => {
    const p = page, texte = zone.value; ok.disabled = true; ok.textContent = 'Envoi…'; erreur.textContent = '';
    try { await o.garder(p.k, texte); p.texte = texte; garde.oublier(cle(p)); } catch (e) {
      // Quelqu'un d'autre a écrit entre-temps : on relit, on garde votre texte, et c'est vous qui décidez.
      if (e.statut === 409) { try { const neuf = await o.relire(); for (const x of o.pages) x.texte = neuf[x.k] ?? ''; } catch { /* le message ci-dessous suffit */ } erreur.textContent = 'Ce dossier vient de changer. Votre texte est toujours là : relisez, puis appuyez de nouveau pour le remplacer.'; } else erreur.textContent = messageErreur(e);
    }
    etat();
  });
  boite.addEventListener('close', () => { boite.remove(); Promise.resolve(o.fermer()).catch(() => {}); });
  document.body.append(boite); boite.showModal(); basculer(false); montrer(page);
}
