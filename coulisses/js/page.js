// La vraie page : le PDF sorti du moteur, dessiné tel quel, et lu mot à mot. Le même fichier sert à l'équipe.
// C'est ce qui permet d'allumer, sur la page elle-même, ce qui a changé ou ce que l'offre demande.
import { h } from './dom.js';

/** Beaucoup d'iPhone ne savent pas encore parcourir un flux avec « for await », et le lecteur de PDF s'en sert pour le texte. */
export function completerFlux(Flux = globalThis.ReadableStream) {
  if (!Flux || Flux.prototype[Symbol.asyncIterator]) return;
  Flux.prototype[Symbol.asyncIterator] = async function* parcourir() { const l = this.getReader(); try { for (;;) { const { done, value } = await l.read(); if (done) return; yield value; } } finally { l.releaseLock(); } };
}
let lecteur;
const ouvrirLecteur = () => (completerFlux(), lecteur ??= import('./pdf/pdf.js').then((m) => { m.GlobalWorkerOptions.workerSrc = new URL('./pdf/pdf.worker.js', import.meta.url).href; return m; }).catch((e) => { lecteur = undefined; throw e; }));
/** À appeler dès qu'on sait qu'une page va arriver : le lecteur sera déjà là. */
export const prechauffer = () => { ouvrirLecteur().catch(() => {}); };
export const octets = (base64) => Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
export const simple = (t) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/œ/g, 'oe').replace(/Œ/g, 'OE').toLowerCase();

let regle;
/** La largeur de chaque lettre, à peu près : le PDF ne donne que celle du morceau. */
function largeurs(texte, total) {
  regle ??= document.createElement('canvas').getContext('2d'); regle.font = '20px Times, serif';
  const l = [...texte].map((c) => regle.measureText(c).width || 1), somme = l.reduce((a, b) => a + b, 0) || 1;
  return l.map((x) => x * total / somme);
}
/** Des morceaux de texte posés n'importe comment deviennent des mots, avec leur place. */
function motsDe(items, page) {
  const mots = []; let mot = null, fin = -1e9, ligne = -1e9;
  const clore = () => { if (mot) mots.push(mot); mot = null; };
  for (const i of items) {
    if (!i.str) { if (i.hasEOL) clore(); continue; }
    const haut = Math.hypot(i.transform[2], i.transform[3]) || i.height, y = i.transform[5]; let x = i.transform[4];
    if (Math.abs(y - ligne) > haut * .45 || x - fin > haut * .16 || x < fin - haut) clore();
    ligne = y; const l = largeurs(i.str, i.width); let k = 0;
    for (const c of i.str) {
      if (/\s/.test(c)) clore(); else { mot ??= { t: '', x, y, h: haut, page, l: 0 }; mot.t += c; mot.l = x + l[k] - mot.x; mot.h = Math.max(mot.h, haut); }
      x += l[k]; k += 1;
    }
    fin = x; if (i.hasEOL) clore();
  }
  clore();
  // Les icônes sont des dessins : leur « lettre » n'est pas du texte.
  return mots.filter((m) => /[\p{L}\p{N}]/u.test(m.t) && !/^[\u0080-\u00ff]$/.test(m.t));
}
/** Ouvre un PDF et le lit. `etranger` : il ne vient pas de notre moteur, ses polices peuvent manquer. Rien de ce qu'il contient ne s'exécute : on dessine, c'est tout. */
export async function lire(base64, { etranger = false } = {}) {
  const { getDocument } = await ouvrirLecteur(), tache = getDocument({ data: octets(base64), isEvalSupported: false, enableXfa: false, disableFontFace: !etranger, useSystemFonts: etranger, useWasm: false, verbosity: 0 }), doc = await tache.promise;
  const pages = [], mots = [], liens = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const p = await doc.getPage(n), v = p.getViewport({ scale: 1 }), [t, a] = await Promise.all([p.getTextContent(), p.getAnnotations()]);
    pages.push({ p, l: v.width, h: v.height }); mots.push(...motsDe(t.items, n - 1)); liens.push(...a.flatMap((x) => (x.url ? [x.url] : [])));
  }
  return { base64, pages, mots, liens: [...new Set(liens)], fermer: () => tache.destroy().catch(() => {}) };
}

// ------------------------------------------------------------------------------------------------ ce que la page dit

/** Ce qui change entre deux pages, au mot près : les mots neufs, les mots partis, et chaque endroit, avec deux mots autour pour s'y retrouver. */
export function comparer(avant, apres) {
  const a = avant.mots, b = apres.mots, A = a.map((m) => m.t), B = b.map((m) => m.t); let d = 0, fa = A.length, fb = B.length;
  while (d < fa && d < fb && A[d] === B[d]) d++;
  while (fa > d && fb > d && A[fa - 1] === B[fb - 1]) { fa--; fb--; }
  const n = fa - d, m = fb - d, T = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) T[i][j] = A[d + i] === B[d + j] ? T[i + 1][j + 1] + 1 : Math.max(T[i + 1][j], T[i][j + 1]);
  const neufs = [], partis = []; const lieux = []; let i = 0, j = 0, lieu = null;
  while (i < n || j < m) {
    if (i < n && j < m && A[d + i] === B[d + j]) { i++; j++; lieu = null; continue; }
    if (!lieu) lieux.push(lieu = { debut: B.slice(Math.max(0, d + j - 2), d + j).join(' '), avant: [], apres: [], j: 0 });
    if (j < m && (i >= n || T[i][j + 1] >= T[i + 1][j])) { lieu.apres.push(B[d + j]); neufs.push(b[d + j++]); } else { lieu.avant.push(A[d + i]); partis.push(a[d + i++]); }
    lieu.j = d + j;
  }
  return { neufs, partis, endroits: lieux.length, lieux: lieux.map((x) => ({ debut: x.debut, avant: x.avant.join(' '), apres: x.apres.join(' '), fin: B.slice(x.j, x.j + 2).join(' ') })) };
}
/** Les cases du modèle restées vides, là où elles sont sur la page. */
export function cases(page) { const r = []; let dedans = false; for (const m of page.mots) { if (m.t.includes('[')) dedans = true; if (dedans) r.push(m); if (m.t.includes(']')) dedans = false; } return r; }

// ------------------------------------------------------------------------------------------------ la page à l'écran

const svg = (nom, attributs, ...enfants) => { const e = document.createElementNS('http://www.w3.org/2000/svg', nom); for (const [k, v] of Object.entries(attributs)) e.setAttribute(k, v); e.append(...enfants); return e; };
/** Les mots voisins d'une même ligne ne font qu'une seule lumière. */
function regrouper(mots) {
  const r = [];
  for (const m of [...mots].sort((a, b) => a.page - b.page || b.y - a.y || a.x - b.x)) { const d = r.at(-1); if (d && d.page === m.page && Math.abs(d.y - m.y) < 2 && m.x - (d.x + d.l) < m.h * .7) { d.l = Math.max(d.l, m.x + m.l - d.x); d.h = Math.max(d.h, m.h); } else r.push({ ...m }); }
  return r;
}
/** Ce qui défile autour d'un élément : l'écran chez le candidat, la colonne de droite chez l'équipe. */
const defileur = (el) => { for (let x = el.parentElement; x; x = x.parentElement) if (/auto|scroll/.test(getComputedStyle(x).overflowY) && x.scrollHeight > x.clientHeight + 1) return x; return null; };
let numero = 0;
/**
 * Dessine les pages, nettes à toutes les tailles. `allumer(mots)` éteint tout sauf eux ; `allumer(null)` rallume la page.
 * @param {{ nom: string, surMot?: (mot: any) => void, zoom?: boolean }} o
 */
export function feuille(doc, { nom, surMot, zoom = true }) {
  const planches = doc.pages.map(({ l, h: haut }, i) => {
    const toile = h('canvas', { 'aria-hidden': 'true' }), id = `lum-${++numero}`, trous = svg('g', { fill: '#000' }), voile = svg('svg', { viewBox: `0 0 ${l} ${haut}`, class: 'voile', 'aria-hidden': 'true' }, svg('mask', { id, maskUnits: 'userSpaceOnUse', x: '0', y: '0', width: l, height: haut }, svg('rect', { width: l, height: haut, fill: '#fff' }), trous), svg('rect', { width: l, height: haut, mask: `url(#${id})` }));
    const el = h('div', { class: 'planche' }, toile, voile); el.style.aspectRatio = `${l} / ${haut}`;
    return { el, toile, trous, i, faite: 0, tache: null };
  });
  const suite = h('div', { class: 'planches' }, planches.map((p) => p.el)), el = h('div', { class: 'tirage', role: 'group', tabindex: '0', 'aria-label': nom }, suite, h('p', { class: 'invisible' }, doc.mots.map((m) => m.t).join(' ')));
  async function dessiner(p) {
    const { p: page, l } = doc.pages[p.i], large = p.el.clientWidth; if (!large) return;
    const voulue = Math.min(doc.pages.length > 3 ? 1400 : 2600, Math.round(large * Math.min(devicePixelRatio || 1, 3))); if (Math.abs(voulue - p.faite) < 24) return;
    p.faite = voulue; p.tache?.cancel();
    const v = page.getViewport({ scale: voulue / l }), t = document.createElement('canvas'); t.width = Math.round(v.width); t.height = Math.round(v.height);
    p.tache = page.render({ canvas: t, canvasContext: t.getContext('2d', { alpha: false }), viewport: v, annotationMode: 0 });
    try { await p.tache.promise; } catch (e) { if (e?.name === 'RenderingCancelledException') return; throw e; }
    p.toile.width = t.width; p.toile.height = t.height; p.toile.getContext('2d').drawImage(t, 0, 0); t.width = 0;
  }
  const tout = () => Promise.all(planches.map(dessiner)); let attente;
  new ResizeObserver(() => { clearTimeout(attente); attente = setTimeout(() => tout().catch(() => {}), 60); }).observe(el);
  const trouver = (e) => { const p = planches.find((x) => x.el.contains(e.target)); if (!p) return null; const r = p.el.getBoundingClientRect(), { l, h: haut } = doc.pages[p.i], x = (e.clientX - r.left) * l / r.width, y = haut - (e.clientY - r.top) * haut / r.height; return doc.mots.filter((m) => m.page === p.i && y > m.y - m.h * .5 && y < m.y + m.h * 1.1).sort((a, b) => Math.abs(a.x + a.l / 2 - x) - Math.abs(b.x + b.l / 2 - x))[0] ?? null; };
  suite.addEventListener('click', (e) => {
    if (surMot) { const m = trouver(e); if (m) surMot(m); return; }
    if (!zoom) return;
    // On touche la page : elle grandit, et l'endroit touché reste sous le doigt.
    const r = suite.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height, b = el.getBoundingClientRect();
    const grand = el.classList.toggle('grand'), s = suite.getBoundingClientRect();
    if (grand) el.scrollLeft = x * s.width - (e.clientX - b.left);
    const defile = defileur(el); if (defile) defile.scrollTop += y * s.height - y * r.height;
  });
  return {
    el, pret: tout,
    allumer(mots, montrer = true) {
      el.classList.toggle('lumiere', Boolean(mots));
      if (!mots) return;
      const g = regrouper(mots); planches.forEach((p) => p.trous.replaceChildren(...g.filter((m) => m.page === p.i).map((m) => svg('rect', { x: (m.x - 2.2).toFixed(1), y: (doc.pages[p.i].h - m.y - m.h * .92).toFixed(1), width: (m.l + 4.4).toFixed(1), height: (m.h * 1.28).toFixed(1), rx: '2.6' }))));
      if (montrer && g[0]) { const d = defileur(el), p = planches[g[0].page].el, { h: haut } = doc.pages[g[0].page]; if (d) d.scrollTo({ top: d.scrollTop + p.getBoundingClientRect().top - d.getBoundingClientRect().top + (haut - g[0].y) / haut * p.offsetHeight - d.clientHeight * .4, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' }); }
    },
  };
}
/** Une petite image de la première page : on reconnaît son CV d'un coup d'œil, sans ouvrir le PDF. */
export async function vignette(doc) {
  const { p, l } = doc.pages[0], v = p.getViewport({ scale: 340 / l }), t = document.createElement('canvas'); t.width = Math.round(v.width); t.height = Math.round(v.height);
  await p.render({ canvas: t, canvasContext: t.getContext('2d', { alpha: false }), viewport: v, annotationMode: 0 }).promise;
  for (const q of [.74, .5, .3]) { const u = t.toDataURL('image/jpeg', q); if (u.length <= 58_000) return u; }
  return null;
}
/** Le fichier part dans le téléphone : la feuille de partage s'il en a une, un téléchargement sinon. */
export async function telecharger(base64, nom) {
  const f = new File([octets(base64)], `${nom.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w]+/g, '-').replace(/^-|-$/g, '')}.pdf`, { type: 'application/pdf' });
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [f] })) { try { await navigator.share({ files: [f] }); } catch (e) { if (e.name !== 'AbortError') throw e; } return; }
  const u = URL.createObjectURL(f), a = h('a', { href: u, download: f.name }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 30_000);
}
