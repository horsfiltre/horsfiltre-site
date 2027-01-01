// Une ligne d'afficheur à palettes : chaque texte arrive en tournant, comme dans une gare.
import { h } from './dom.js';

const calme = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
// Un mot long est resserré pour tenir dans sa palette ; au-delà, il est coupé proprement.
const echelle = (texte, place) => Math.min(1, place / Math.max(1, texte.length));
const face = (cote, texte, place) => {
  const mot = h('span', {}, texte);
  mot.style.setProperty('--k', echelle(texte, place));
  return h('div', { class: `face ${cote}` }, mot);
};

export class Palette {
  /** `defile` : les mots qui passent avant le bon. `place` : le nombre de lettres qui tiennent à pleine taille. */
  constructor(el, defile, place) {
    Object.assign(this, { el, defile, place, texte: '', tour: 0 });
    el.replaceChildren(face('haut', '', place), face('bas', '', place));
  }

  async #tourner(texte, ms) {
    const { el, place } = this, avant = this.texte;
    const haut = face('haut', texte, place), bas = face('bas', avant, place);
    const tombe = face('haut vole', avant, place), arrive = face('bas vole', texte, place);
    el.replaceChildren(haut, bas, tombe, arrive);
    const a = tombe.animate([{ transform: 'rotateX(0)', filter: 'brightness(1)' }, { transform: 'rotateX(-90deg)', filter: 'brightness(.35)' }], { duration: ms / 2, easing: 'cubic-bezier(.5,0,.9,.5)', fill: 'forwards' });
    const b = arrive.animate([{ transform: 'rotateX(90deg)', filter: 'brightness(1.5)' }, { transform: 'rotateX(0)', filter: 'brightness(1)' }], { duration: ms / 2, delay: ms / 2, easing: 'cubic-bezier(.1,.6,.3,1.25)', fill: 'both' });
    await Promise.allSettled([a.finished, b.finished]);
    this.#poser(texte);
  }
  #poser(texte) {
    this.texte = texte;
    this.el.replaceChildren(face('haut', texte, this.place), face('bas', texte, this.place));
  }

  async vers(texte, tours = 4) {
    if (texte === this.cible) return;
    this.cible = texte;
    const moi = ++this.tour;
    await this.encours;
    if (moi !== this.tour) return;
    // Page cachée ou animations réduites : le texte est posé, sans tourner.
    if (calme() || document.hidden) { this.#poser(texte); return; }
    const passages = Array.from({ length: texte.trim() ? tours - 1 : 0 }, () => this.defile[Math.floor(Math.random() * this.defile.length)]);
    for (const [i, t] of [...passages, texte].entries()) {
      if (moi !== this.tour) return;
      this.encours = this.#tourner(t, i === passages.length ? 330 : 105 + i * 28);
      await this.encours;
    }
  }
}
