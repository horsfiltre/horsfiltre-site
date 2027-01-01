// Le rideau devant la page : il respire pendant que le moteur travaille, puis s'ouvre sur le vrai PDF.
import { h } from './dom.js';
import { atelier, tissu } from './etoffe.js';
import { calme, vibrer } from './gestes.js';

const DUREE = 1250;
export function rideau(teinte, nom) {
  const toile = h('canvas', { class: 'rideauP', 'aria-hidden': 'true' }), peindre = calme() ? null : atelier(toile), etoffe = tissu(teinte, nom);
  let image = 0, vif = true; const t0 = performance.now();
  const taille = () => { const d = Math.min(devicePixelRatio || 1, 1.5), l = Math.round(toile.clientWidth * d), k = Math.round(toile.clientHeight * d); if (l && (toile.width !== l || toile.height !== k)) { toile.width = l; toile.height = k; } };
  const respirer = (t) => { if (!vif) return; taille(); peindre(etoffe, .013 + .011 * Math.sin((t - t0) / 420), (t - t0) / 900, 3.6); image = requestAnimationFrame(respirer); };
  const partir = () => { vif = false; cancelAnimationFrame(image); toile.getContext('webgl')?.getExtension('WEBGL_lose_context')?.loseContext(); toile.remove(); };
  if (peindre) image = requestAnimationFrame(respirer);
  return {
    el: toile, partir,
    ouvrir() {
      cancelAnimationFrame(image); vif = false; vibrer([8, 30, 14]);
      if (!peindre || !toile.isConnected) { partir(); return Promise.resolve(); }
      return new Promise((ok) => {
        const a = performance.now(); let fini = false; const fin = () => { if (!fini) { fini = true; partir(); ok(); } };
        const pas = (t) => { const p = Math.min(1, Math.max(0, (t - a) / DUREE)), k = p < .5 ? 8 * p ** 4 : 1 - ((-2 * p + 2) ** 4) / 2; peindre(etoffe, .013 + k * 1.17, (t - t0) / 900, 3.6); if (p < 1 && !fini) requestAnimationFrame(pas); else fin(); };
        requestAnimationFrame(pas); setTimeout(fin, DUREE + 1500);
      });
    },
  };
}
