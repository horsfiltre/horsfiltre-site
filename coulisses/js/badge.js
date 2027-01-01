// Le badge des Coulisses : il tombe au bout de son cordon, tourne, et porte le prénom du candidat.
import { h } from './dom.js';
import { calme, vibrer } from './gestes.js';

let charge;
const images = () => (charge ??= (async () => {
  const coins = await (await fetch('/objets/badge.json')).json();
  const suite = await Promise.all(Array.from({ length: 31 }, (_, i) => new Promise((ok, non) => { const im = new Image(); im.onload = () => (im.decode?.() ?? Promise.resolve()).then(() => ok(im), () => ok(im)); im.onerror = non; im.src = `/objets/badge-${String(i).padStart(2, '0')}.webp`; })));
  return { coins: coins.c, suite };
})().catch((e) => { charge = undefined; throw e; }));
export const preparerBadge = () => { images().catch(() => {}); };

/** Plaque le recto (560 × 890) sur les quatre coins du badge, image par image. */
function plaquer(el, q, w, l) {
  const [a, b, c, d] = q.map((p) => [p[0] * w, p[1] * l]), W = 560, H = 890;
  const x1 = b[0] - c[0], x2 = d[0] - c[0], x3 = a[0] - b[0] + c[0] - d[0], y1 = b[1] - c[1], y2 = d[1] - c[1], y3 = a[1] - b[1] + c[1] - d[1];
  const z = x1 * y2 - x2 * y1, g = (x3 * y2 - x2 * y3) / z, i = (x1 * y3 - x3 * y1) / z;
  el.style.transform = `matrix3d(${(b[0] - a[0] + g * b[0]) / W},${(b[1] - a[1] + g * b[1]) / W},0,${g / W},${(d[0] - a[0] + i * d[0]) / H},${(d[1] - a[1] + i * d[1]) / H},0,${i / H},0,0,1,0,${a[0]},${a[1]},0,1)`;
}

export function creerBadge({ haut, prenom, lignes }) {
  const toile = h('canvas', { 'aria-hidden': 'true' }), nom = h('p', { class: 'n' }, prenom);
  const recto = h('div', { class: 'recto', 'aria-hidden': 'true' }, h('p', { class: 'a' }, haut), nom, h('p', { class: 'l1' }, lignes[0][0]), h('p', { class: 'v1' }, lignes[0][1]), h('p', { class: 'l2' }, lignes[1][0]), h('p', { class: 'v2' }, lignes[1][1]));
  const el = h('div', { class: 'badge', role: 'img', 'aria-label': `Votre badge : ${prenom}` }, toile, recto);
  // Un long prénom se resserre pour tenir ; il n'est jamais coupé.
  nom.style.fontSize = `${Math.min(104, Math.floor(830 / Math.max(4, prenom.length)))}px`;
  let d, k = -1, tour = 0;
  const poser = (i) => {
    k = i;
    const x = toile.getContext('2d'); x.clearRect(0, 0, toile.width, toile.height); x.drawImage(d.suite[i], 0, 0);
    const q = d.coins[i].slice(1);
    recto.style.visibility = q[0][1] < -0.02 && q[2][1] < 0.05 ? 'hidden' : 'visible';
    plaquer(recto, q, toile.clientWidth, toile.clientHeight);
  };
  const taille = new ResizeObserver(() => { if (d && k >= 0) poser(k); });
  taille.observe(el);
  return {
    el,
    async jouer() {
      try { d = await images(); } catch { el.classList.add('sans-image'); return; } // sans les images, le badge reste lisible à plat
      toile.width = d.suite[0].naturalWidth; toile.height = d.suite[0].naturalHeight;
      const moi = ++tour, fin = d.suite.length - 1;
      if (calme()) { poser(fin); return; }
      await new Promise((ok) => {
        const t0 = performance.now();
        const pas = (t) => { if (moi !== tour) return ok(); const i = Math.min(fin, Math.floor((t - t0) / 1000 * 24)); if (i !== k) poser(Math.max(0, i)); if (i < fin) requestAnimationFrame(pas); else ok(); };
        requestAnimationFrame(pas);
      });
      vibrer([12, 60, 24]);
    },
    fermer() { tour++; taille.disconnect(); },
  };
}
