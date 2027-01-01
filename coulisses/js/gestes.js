export const calme = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
export const vibrer = (v) => { try { navigator.vibrate?.(v); } catch { /* sans vibreur */ } };
export const attendre = (ms) => new Promise((ok) => setTimeout(ok, calme() ? 0 : ms));
/** Une mémoire qui ne fait jamais tomber la page : navigation privée, stockage plein, tout est permis. */
export const memoire = (rayon) => ({
  lire(cle) { try { return JSON.parse(localStorage.getItem(`hf:${rayon}:${cle}`)); } catch { return null; } },
  ecrire(cle, v) { try { localStorage.setItem(`hf:${rayon}:${cle}`, JSON.stringify(v)); } catch { /* tant pis */ } },
  oublier(cle) { try { localStorage.removeItem(`hf:${rayon}:${cle}`); } catch { /* tant pis */ } },
});
export const toutOublier = () => { try { for (const k of Object.keys(localStorage)) if (k.startsWith('hf:') && !k.startsWith('hf:porte:')) localStorage.removeItem(k); } catch { /* tant pis */ } };
/** Les enfants arrivent l'un après l'autre. */
export function entrer(el) {
  if (calme()) return;
  [...el.children].forEach((e, i) => e.animate([{ transform: 'translateY(38px)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 760, delay: i * 70, easing: 'cubic-bezier(.16,1,.3,1)', fill: 'backwards' }));
}
