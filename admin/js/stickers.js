// L'atelier : une photo devient un sticker. Le même fichier dans les Coulisses et dans l'administration.
//
// Le fond s'enlève dans le téléphone (`detourage/`). Si la découpe se trompe, le doigt efface ou remet ; si elle ne trouve rien, il entoure.
import { h } from './dom.js';

const COTE = 512, MARGE = 14, N = 320;
let ouvrier = null, suivant = 0; const attend = new Map();
function demander(envoi = {}, transferts = []) {
  if (!ouvrier) {
    const tomber = () => { for (const { non } of attend.values()) non(new Error('detourage')); attend.clear(); ouvrier?.terminate(); ouvrier = null; };
    ouvrier = new Worker('/detourage/1/ouvrier.js', { type: 'module' });
    ouvrier.addEventListener('error', tomber);
    ouvrier.addEventListener('message', ({ data }) => { const a = attend.get(data.id); attend.delete(data.id); if (data.erreur) a?.non(new Error('detourage')); else a?.oui(data.masque ?? null); });
  }
  return new Promise((oui, non) => { const id = ++suivant; attend.set(id, { oui, non }); ouvrier.postMessage({ ...envoi, id }, transferts); });
}
/** Le moteur se charge pendant qu'on choisit sa photo. */
export const preparer = () => { try { demander().catch(() => {}); } catch { /* le doigt suffira */ } };

const toile = (l, ht, lire) => { const c = h('canvas', { width: l, height: ht }); return [c, c.getContext('2d', lire ? { willReadFrequently: true } : undefined)]; };
/** La plus petite boîte qui contient tout ce qui se voit. */
export function cadre(d, l, ht) {
  let a = l, b = ht, c = -1, e = -1;
  for (let y = 0; y < ht; y++) for (let x = 0; x < l; x++) if (d[(y * l + x) * 4 + 3] > 10) { if (x < a) a = x; if (x > c) c = x; if (y < b) b = y; if (y > e) e = y; }
  return c < 0 ? null : { x: a, y: b, l: c - a + 1, h: e - b + 1 };
}
/** Déjà découpée ailleurs (« Copier le sujet » de l'iPhone, un sticker enregistré) : on n'y retouche pas. */
export const decoupee = (d) => { let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] < 40) n++; return n > d.length / 4 * .03; };

/** Rend le contenu de la fenêtre. `fini(blob, {l, h})` quand il est prêt, `partir()` pour fermer. */
export async function creerAtelier(fichier, { dire, calme, vibrer, fini, partir }) {
  const im = await createImageBitmap(fichier, { imageOrientation: 'from-image' }), k = Math.min(1, (COTE - 2 * MARGE) / Math.max(im.width, im.height)), l = Math.max(1, Math.round(im.width * k)), ht = Math.max(1, Math.round(im.height * k)), L = l + 2 * MARGE, H = ht + 2 * MARGE;
  const [photo, gp] = toile(l, ht, true), [vue, g] = toile(L, H), [calque, gc] = toile(L, H), [ombre, go] = toile(L, H), [masque, gm] = toile(l, ht);
  gp.imageSmoothingQuality = 'high'; gp.drawImage(im, 0, 0, l, ht); im.close?.();
  const points = gp.getImageData(0, 0, l, ht), deja = decoupee(points.data);
  let forme = deja ? 'entier' : 'auto', pret = false, outil = null, trace = [], appui = null, vivant = true;
  vue.setAttribute('role', 'img'); vue.setAttribute('aria-label', 'Aperçu de votre sticker');

  const aide = h('p', { role: 'status' }), formes = h('div', { class: 'cv-choix', role: 'group', 'aria-label': 'La découpe' }), outils = h('div', { class: 'cv-choix', role: 'group', 'aria-label': 'Corriger', hidden: true });
  const mot = h('input', { type: 'text', maxlength: '28', placeholder: 'Un mot dessus, si vous voulez', 'aria-label': 'Un mot sur le sticker', autocomplete: 'off', oninput: () => peindre() });
  const ok = h('button', { type: 'button', class: 'cv-ok', onclick: () => finir() }, 'Envoyer');

  function silhouette() {
    gc.clearRect(0, 0, L, H);
    if (forme === 'auto') { gc.drawImage(masque, MARGE, MARGE); gc.globalCompositeOperation = 'source-in'; gc.drawImage(photo, MARGE, MARGE); gc.globalCompositeOperation = 'source-over'; return true; }
    const p = new Path2D();
    if (forme === 'rond') p.arc(L / 2, H / 2, Math.min(l, ht) / 2, 0, 7);
    else if (forme === 'doigt' && trace.length > 8 && !appui) { trace.forEach(([x, y], i) => (i ? p.lineTo(x, y) : p.moveTo(x, y))); p.closePath(); }
    else if (forme === 'entier' && !deja) p.roundRect(MARGE, MARGE, l, ht, 26);
    else if (!deja || forme === 'doigt') return false;
    else { gc.drawImage(photo, MARGE, MARGE); return true; }
    gc.save(); gc.clip(p); gc.drawImage(photo, MARGE, MARGE); gc.restore();
    return true;
  }
  function peindre(final = false) {
    g.clearRect(0, 0, L, H);
    if (forme === 'auto' && !pret) { g.drawImage(photo, MARGE, MARGE); return; }
    const coupe = silhouette();
    if (!final && (!coupe || forme === 'doigt' || outil === 'remettre')) { g.globalAlpha = coupe ? .28 : 1; g.drawImage(photo, MARGE, MARGE); g.globalAlpha = 1; }
    if (coupe) { // le contour blanc d'un vrai sticker : il se détache sur tous les fonds
      go.clearRect(0, 0, L, H); go.drawImage(calque, 0, 0); go.globalCompositeOperation = 'source-in'; go.fillStyle = '#fff'; go.fillRect(0, 0, L, H); go.globalCompositeOperation = 'source-over';
      const e = Math.max(3, Math.max(L, H) / 75); for (let i = 0; i < 28; i++) g.drawImage(ombre, Math.cos(i / 28 * 6.2832) * e, Math.sin(i / 28 * 6.2832) * e);
      g.drawImage(calque, 0, 0);
    } else if (trace.length > 1) { g.beginPath(); trace.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.lineWidth = 7; g.lineCap = g.lineJoin = 'round'; g.strokeStyle = '#fff'; g.stroke(); }
    const t = mot.value.trim(); if (!t) return;
    let n = L / 6.5; const police = () => { g.font = `800 ${n}px Geist, system-ui, sans-serif`; }; police(); while (g.measureText(t).width > L * .9 && n > 14) { n -= 2; police(); }
    g.textAlign = 'center'; g.lineJoin = 'round'; g.lineWidth = n / 4.5; g.strokeStyle = '#0b0b0e'; g.fillStyle = '#fff'; g.strokeText(t, L / 2, H - n * .4); g.fillText(t, L / 2, H - n * .4);
  }
  function suivre() {
    formes.replaceChildren(...[...(pret || (forme === 'auto' && !deja) ? [['auto', 'Sans fond']] : []), ['entier', deja ? 'Telle quelle' : 'Entière'], ['rond', 'Ronde'], ['doigt', 'Au doigt']].map(([x, n]) => h('button', { type: 'button', 'aria-pressed': String(x === forme), onclick: () => { forme = x; outil = null; trace = []; vibrer(6); suivre(); } }, n)));
    outils.hidden = forme !== 'auto' || !pret;
    outils.replaceChildren(...[['effacer', 'Effacer'], ['remettre', 'Remettre']].map(([x, n]) => h('button', { type: 'button', 'aria-pressed': String(x === outil), onclick: () => { outil = outil === x ? null : x; suivre(); } }, n)));
    aide.textContent = forme === 'auto' ? (!pret ? 'On enlève le fond…' : outil === 'effacer' ? 'Passez le doigt sur ce qui est en trop.' : outil === 'remettre' ? 'Passez le doigt sur ce qui manque.' : 'Le fond est parti.') : forme === 'doigt' ? (trace.length > 8 ? 'Recommencez si besoin.' : 'Entourez ce que vous gardez.') : forme === 'rond' ? 'En rond, avec son fond.' : deja ? 'Le fond est déjà parti.' : 'La photo garde son fond.';
    ok.disabled = (forme === 'auto' && !pret) || (forme === 'doigt' && trace.length <= 8);
    peindre();
  }
  async function decouper() {
    const [, gn] = toile(N, N, true); gn.drawImage(photo, 0, 0, N, N);
    vue.classList.add('cherche');
    try {
      const petite = gn.getImageData(0, 0, N, N).data, m = await demander({ petite, image: points.data, l, h: ht });
      if (!vivant) return;
      if (!m) throw new Error('rien');
      const z = gm.createImageData(l, ht); for (let i = 0; i < m.length; i++) z.data[i * 4 + 3] = m[i]; gm.putImageData(z, 0, 0); pret = true;
      if (forme === 'auto') { vibrer([8, 40, 14]); if (!calme()) vue.animate([{ transform: 'scale(.93)' }, { transform: 'none' }], { duration: 620, easing: 'cubic-bezier(.16,1.4,.3,1)' }); }
    } catch (e) { if (!vivant) return; if (forme === 'auto') forme = 'doigt'; dire(e.message === 'rien' ? 'Rien ne se détache du fond. Entourez au doigt.' : 'Le fond ne s’enlève pas ici. Entourez au doigt.'); }
    vue.classList.remove('cherche'); suivre();
  }
  function finir() {
    outil = null; peindre(true);
    const b = cadre(g.getImageData(0, 0, L, H).data, L, H); if (!b) { dire('Il ne reste rien. Remettez un morceau.'); suivre(); return; }
    const [c, x] = toile(b.l, b.h); x.drawImage(vue, -b.x, -b.y); ok.disabled = true;
    c.toBlob((blob) => { if (blob) fini(blob, { l: b.l, h: b.h }); else { ok.disabled = false; dire('Le sticker ne s’est pas fait. Recommencez.'); } }, 'image/webp', .92); // Safari rend un PNG : les deux passent
  }

  // --- le doigt
  const ou = (e) => { const r = vue.getBoundingClientRect(); return [(e.clientX - r.left) * L / r.width, (e.clientY - r.top) * H / r.height]; };
  function frotter(e) {
    const [x, y] = ou(e).map((v) => v - MARGE); gm.globalCompositeOperation = outil === 'effacer' ? 'destination-out' : 'source-over'; gm.lineWidth = Math.max(l, ht) / 14; gm.lineCap = 'round'; gm.strokeStyle = '#000';
    gm.beginPath(); gm.moveTo(...(appui ?? [x, y])); gm.lineTo(x + .1, y); gm.stroke(); appui = [x, y]; peindre();
  }
  vue.addEventListener('pointerdown', (e) => { if (e.button) return; if (forme === 'auto' && pret && outil) { vue.setPointerCapture(e.pointerId); frotter(e); } else if (forme === 'doigt') { vue.setPointerCapture(e.pointerId); trace = [appui = ou(e)]; peindre(); } });
  vue.addEventListener('pointermove', (e) => { if (!appui) return; if (forme === 'doigt') { trace.push(ou(e)); peindre(); } else frotter(e); });
  for (const n of ['pointerup', 'pointercancel']) vue.addEventListener(n, () => { if (!appui) return; appui = null; if (forme === 'doigt') suivre(); else peindre(); });

  suivre(); if (!deja) decouper();
  document.fonts?.load('800 40px Geist').catch(() => {});
  return { contenu: [h('h2', {}, 'Votre sticker.'), aide, h('div', { class: 'cv-table' }, vue), formes, outils, mot, ok, h('button', { type: 'button', class: 'cv-sans', onclick: partir }, 'Annuler')], arreter() { vivant = false; } };
}
