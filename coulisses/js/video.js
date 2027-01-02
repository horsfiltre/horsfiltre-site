// Une vidéo avant son départ : sa durée, sa forme, et sans le lieu où elle a été filmée.
// Le même fichier dans les Coulisses et dans l'administration.
import { h } from './dom.js';

const nomDe = (d, i) => String.fromCharCode(d.getUint8(i + 4), d.getUint8(i + 5), d.getUint8(i + 6), d.getUint8(i + 7));
const LIBRE = new Uint8Array([0x66, 0x72, 0x65, 0x65]); // « free » : une boîte que tous les lecteurs sautent
const BAVARDES = new Set(['udta', 'meta', 'uuid']);
function taire(d, debut, fin) {
  for (let i = debut; i + 8 <= fin;) {
    let t = d.getUint32(i), entete = 8; const nom = nomDe(d, i);
    if (t === 1 && i + 16 <= fin) { t = Number(d.getBigUint64(i + 8)); entete = 16; } else if (t === 0) t = fin - i;
    if (t < entete || i + t > fin) return;
    if (BAVARDES.has(nom)) LIBRE.forEach((v, k) => d.setUint8(i + 4 + k, v)); else if (nom === 'moov' || nom === 'trak') taire(d, i + entete, i + t);
    i += t;
  }
}
/**
 * Le téléphone écrit le lieu, l'appareil et l'heure dans des boîtes à part. On change leur nom, jamais leur taille : l'image et
 * le son ne bougent pas d'un octet, et il n'y a rien à refaire. Ce qui n'est pas un MP4 passe tel quel.
 */
export async function sansLieu(blob) {
  const bouts = []; let i = 0, premier = true;
  while (i + 8 <= blob.size) {
    const d = new DataView(await blob.slice(i, i + 16).arrayBuffer()), nom = nomDe(d, 0); let t = d.getUint32(0);
    if (premier && nom !== 'ftyp') return blob; premier = false;
    if (t === 1 && d.byteLength === 16) t = Number(d.getBigUint64(8)); else if (t === 0) t = blob.size - i;
    if (t < 8 || i + t > blob.size) return blob;
    if (nom === 'moov') { const b = await blob.slice(i, i + t).arrayBuffer(); taire(new DataView(b), 0, t); bouts.push(b); }
    else if (BAVARDES.has(nom)) bouts.push(blob.slice(i, i + 4), LIBRE, blob.slice(i + 8, i + t));
    else bouts.push(blob.slice(i, i + t));
    i += t;
  }
  if (i < blob.size) bouts.push(blob.slice(i));
  return new Blob(bouts, { type: blob.type });
}
/** Sa durée et sa forme. Ce que ce téléphone ne sait pas lire part quand même : l'autre saura peut-être. */
export const mesurer = (url) => new Promise((ok) => {
  const v = h('video', { preload: 'metadata', playsinline: true }), fin = (r) => { clearTimeout(t); v.removeAttribute('src'); v.load(); ok(r); }, t = setTimeout(() => fin({}), 8000); v.muted = true;
  v.addEventListener('loadedmetadata', () => fin({ ...(Number.isFinite(v.duration) ? { duree: Math.max(1, Math.round(v.duration)) } : {}), ...(v.videoWidth ? { l: v.videoWidth, h: v.videoHeight } : {}) }));
  v.addEventListener('error', () => fin({})); v.src = url;
});
