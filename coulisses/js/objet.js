// Un objet filmé image par image. Il ne se charge que s'il est montré, et s'arrête sur sa dernière image.
import { h } from './dom.js';
import { calme } from './gestes.js';

export function creerObjet(nom, total, ips) {
  const el = h('canvas', { class: 'objet', 'aria-hidden': 'true', width: '576', height: '720' });
  let vivant = true;
  const image = (i) => new Promise((ok) => { const im = new Image(); im.onload = () => (im.decode?.() ?? Promise.resolve()).then(() => ok(im), () => ok(im)); im.onerror = () => ok(null); im.src = `/objets/${nom}-${String(i).padStart(2, '0')}.webp`; });
  return {
    el,
    async jouer() {
      const fin = total - 1, suite = calme() ? [await image(fin)] : await Promise.all(Array.from({ length: total }, (_, i) => image(i)));
      if (!vivant || suite.includes(null)) return; // une image manque : l'écran se lit très bien sans l'objet
      el.width = suite[0].naturalWidth; el.height = suite[0].naturalHeight;
      const x = el.getContext('2d'), t0 = performance.now(); let k = -1;
      const pas = (t) => { if (!vivant) return; const i = Math.min(suite.length - 1, Math.max(0, Math.floor((t - t0) / 1000 * ips))); if (i !== k) { k = i; x.clearRect(0, 0, el.width, el.height); x.drawImage(suite[i], 0, 0); } if (i < suite.length - 1) requestAnimationFrame(pas); };
      requestAnimationFrame(pas);
    },
    fermer() { vivant = false; },
  };
}
