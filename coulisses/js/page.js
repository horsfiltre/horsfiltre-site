// La vraie page : le PDF sorti du moteur, dessiné tel quel, et lu mot à mot. Le même fichier sert à l'équipe.
// C'est ce qui permet d'allumer, sur la page elle-même, ce qui a changé ou ce que l'offre demande.
import { h } from './dom.js';

let lecteur;
const ouvrirLecteur = () => (lecteur ??= import('./pdf/pdf.js').then((m) => { m.GlobalWorkerOptions.workerSrc = new URL('./pdf/pdf.worker.js', import.meta.url).href; return m; }).catch((e) => { lecteur = undefined; throw e; }));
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
/** Ouvre un PDF venu du moteur et le lit. Rien de ce qu'il contient ne s'exécute : on dessine, c'est tout. */
export async function lire(base64) {
  const { getDocument } = await ouvrirLecteur(), tache = getDocument({ data: octets(base64), isEvalSupported: false, enableXfa: false, disableFontFace: true, useSystemFonts: false, useWasm: false, verbosity: 0 }), doc = await tache.promise;
  const pages = [], mots = [], liens = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const p = await doc.getPage(n), v = p.getViewport({ scale: 1 }), [t, a] = await Promise.all([p.getTextContent(), p.getAnnotations()]);
    pages.push({ p, l: v.width, h: v.height }); mots.push(...motsDe(t.items, n - 1)); liens.push(...a.flatMap((x) => (x.url ? [x.url] : [])));
  }
  return { base64, pages, mots, liens: [...new Set(liens)], fermer: () => tache.destroy().catch(() => {}) };
}

// ------------------------------------------------------------------------------------------------ ce que la page dit

const nu = (t) => simple(t).replace(/^[^a-z0-9+#]+|[^a-z0-9+#]+$/g, '');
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
const COURANTS = new Set(('avec dans pour vous votre vos nous notre nos leur leurs elle elles sont etre avoir cette ces celui ceux comme plus moins tres bien tout tous toute toutes sera serez seront aura aurez etes sommes ainsi afin chez entre sous sans vers lors selon aussi autre autres meme dont donc mais quand quel quelle quels quelles parmi depuis pendant apres avant jusqu chaque plusieurs notamment etc '
  + 'poste postes offre offres emploi entreprise entreprises societe groupe mission missions profil candidat candidate candidats candidature candidatures recherche recherchons recherchez rejoindre rejoignez rejoint contrat alternance alternant alternante apprentissage stage stagiaire apprenti rythme duree semaine semaines mois annee annees jour jours temps plein partiel date debut lieu salaire remuneration avantages tickets restaurant mutuelle teletravail prevoyance environ minimum bonne bonnes bon bons forte fort solide capacite aisance appreciee apprecie souhaite souhaitee requis requise idealement type niveau formation diplome ecole bac master licence preparez preparation '
  + 'principales principale principaux responsabilites savoir faire faites aimez envie sens esprit equipe equipes integrer integrerez participer participerez participez assurer assurerez charge chargee travail travailler travaillez experience experiences premiere premier connaissance connaissances maitrise maitriser logiciel logiciels passion passionne dynamique motive motivee rigueur rigoureux autonome autonomie curieux curieuse organise organisee description propos postuler postulez france paris lyon').split(' '));
const racine = (m) => m.replace(/(?:ations?|ements?|euses?|rices?|eurs?|ees?|es|er|ez|ir|s|e|x)$/, '');
/** Deux formes du même mot : « projets » et « projet », « coordonner » et « coordination ». */
const pareil = (a, b) => a === b || (a.length > 4 && b.length > 4 && (() => { const x = racine(a), y = racine(b), n = Math.min(x.length, y.length); return n >= 4 && (x === y || (n >= 6 && x.slice(0, n) === y.slice(0, n))); })());
/** Ce que l'offre demande, et ce que la page en montre. Des mots comptés, jamais un avis. */
export function faceALoffre(offre, page) {
  const vus = new Map();
  for (const { 0: brut, index } of offre.matchAll(/[\p{L}\p{N}][\p{L}\p{N}+#]*/gu)) {
    const m = nu(brut), sigle = /^(?=.*\p{Lu})[\p{Lu}\d+#]{2,6}$/u.test(brut); if (/^\d+$/.test(m) || COURANTS.has(m) || (m.length < 5 && !sigle)) continue;
    const deja = [...vus.keys()].find((k) => pareil(k, m)); if (deja) { vus.get(deja).n++; continue; }
    // Un nom propre garde sa majuscule : Excel, Canva. Le premier mot d'une phrase, non.
    const propre = /^\p{Lu}/u.test(brut) && /[\p{L},;(/] ?$/u.test(offre.slice(Math.max(0, index - 2), index));
    vus.set(m, { mot: sigle || propre ? brut : brut.toLocaleLowerCase('fr'), n: 1, sigle });
  }
  const sur = page.mots.flatMap((m) => nu(m.t).split(/[^a-z0-9+#]+/).filter(Boolean).map((t) => [t, m])), presents = [], absents = [], marques = new Set();
  const tries = [...vus].sort(([, a], [, b]) => (b.n + (b.sigle ? 2 : 0)) - (a.n + (a.sigle ? 2 : 0))).slice(0, 40);
  for (const [k, x] of tries) { const ici = sur.filter(([t]) => pareil(k, t)); if (ici.length) { presents.push(x.mot); ici.forEach(([, m]) => marques.add(m)); } else if (!/ez$/.test(k)) absents.push(x.mot); }
  return { presents, absents, marques: [...marques] };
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
    const voulue = Math.min(2600, Math.round(large * Math.min(devicePixelRatio || 1, 3))); if (Math.abs(voulue - p.faite) < 24) return;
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
    const defile = el.closest('.ecran, .vueA'); if (defile) defile.scrollTop += y * s.height - y * r.height;
  });
  return {
    el, pret: tout,
    allumer(mots, montrer = true) {
      el.classList.toggle('lumiere', Boolean(mots));
      if (!mots) return;
      const g = regrouper(mots); planches.forEach((p) => p.trous.replaceChildren(...g.filter((m) => m.page === p.i).map((m) => svg('rect', { x: (m.x - 2.2).toFixed(1), y: (doc.pages[p.i].h - m.y - m.h * .92).toFixed(1), width: (m.l + 4.4).toFixed(1), height: (m.h * 1.28).toFixed(1), rx: '2.6' }))));
      if (montrer && g[0]) { const d = el.closest('.vueA'), p = planches[g[0].page].el, { h: haut } = doc.pages[g[0].page]; if (d) d.scrollTo({ top: p.offsetTop + (haut - g[0].y) / haut * p.offsetHeight - d.clientHeight * .4, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' }); }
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
