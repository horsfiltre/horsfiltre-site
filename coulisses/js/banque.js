// La banque publique (KLIPY) : stickers, GIF et extraits avec le son. Le même fichier dans les Coulisses et dans l'administration.
//
// Leurs règles, suivies ici : le téléphone les appelle lui-même, rien n'est recopié chez nous, l'ordre des résultats reste le leur,
// ils ne se mélangent pas aux nôtres (ceux qu'on a déjà envoyés sont au-dessus, à part), et le champ dit « Search KLIPY ». On ne leur envoie aucun identifiant.
import { h } from './dom.js';

const ADRESSE = 'https://api.klipy.com/api/v1', GENRES = { stickers: 'Stickers', gifs: 'GIF', clips: 'Avec le son' };
const RANG_PERSONNEL = false;
const TAILLES = ['xs', 'sm', 'md', 'hd'];
/** Un résultat de chez eux, réduit à ce qui sert ici. Rien d'utilisable (une publicité, un format inconnu) : rien. */
export function lireResultat(x, genre) {
  if (!x?.slug || x.type === 'ad' || !x.file) return null;
  const base = { genre, slug: String(x.slug), titre: typeof x.title === 'string' ? x.title.slice(0, 120) : '' };
  if (genre === 'clips') { const m = x.file_meta?.mp4 ?? x.file_meta?.gif; return typeof x.file.mp4 === 'string' ? { ...base, url: x.file.mp4, vue: x.file.webp ?? x.file.gif ?? null, ...(m?.width && m?.height ? { l: m.width, h: m.height } : {}) } : null; }
  const images = TAILLES.map((t) => x.file[t]?.webp ?? x.file[t]?.gif ?? x.file[t]?.png).filter((f) => f?.url); if (!images.length) return null;
  const grande = images.find((f) => f.width >= 240) ?? images.at(-1), petite = images.find((f) => f.width >= 110) ?? grande;
  return { ...base, url: grande.url, vue: petite.url, ...(grande.width && grande.height ? { l: grande.width, h: grande.height } : {}) };
}
const appeler = async (cle, chemin, corps) => {
  const r = await fetch(`${ADRESSE}/${encodeURIComponent(cle)}/${chemin}`, corps ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(corps) } : {});
  if (!r.ok) throw Object.assign(new Error('banque'), { statut: r.status }); return r.json();
};
/** Ils apprennent ce qui plaît, sans savoir à qui. Un échec ne dérange personne. */
export const partager = (cle, x, q) => appeler(cle, `${x.genre}/share/${encodeURIComponent(x.slug)}`, { q }).catch(() => {});
export const signaler = (cle, x) => appeler(cle, `${x.genre}/report/${encodeURIComponent(x.slug)}`, { reason: 'offensive' });

export function creerBanque({ cle, connus, choisir, figer }) {
  let genre = 'stickers', page = 0, suite = true, tour = 0, charge = false, attente;
  const q = h('input', { type: 'search', placeholder: 'Search KLIPY', 'aria-label': 'Chercher un sticker ou un GIF', autocomplete: 'off', maxlength: '60' });
  const grille = h('div', { class: 'cv-sts cv-bk' }), dit = h('p', { class: 'cv-vide', role: 'status' }), siens = h('div', { class: 'cv-siens' }), defile = h('div', { class: 'cv-defile', tabindex: '-1' }, siens, grille, dit), marque = h('p', { class: 'cv-par' }, 'Powered by ', h('a', { href: 'https://klipy.com', target: '_blank', rel: 'noopener noreferrer' }, 'KLIPY'));
  const choix = h('div', { class: 'cv-genres', role: 'group', 'aria-label': 'Ce que vous cherchez' }, Object.entries(GENRES).map(([k, n]) => h('button', { type: 'button', 'data-k': k, onclick: () => { if (genre !== k) { genre = k; repartir(); } } }, n)));
  async function charger() {
    if (charge || !suite) return; charge = true; const t = tour, mot = q.value.trim();
    try {
      const p = new URLSearchParams({ page: String(page + 1), per_page: '24', locale: 'fr', content_filter: 'medium', ...(mot ? { q: mot } : {}) }), r = await appeler(cle, `${genre}/${mot ? 'search' : 'trending'}?${p}`);
      if (t !== tour) return;
      page++; suite = Boolean(r.data?.has_next);
      for (const x of (r.data?.data ?? []).map((y) => lireResultat(y, genre)).filter(Boolean)) grille.append(carreau(x, mot));
      dit.textContent = grille.children.length ? '' : mot ? 'Rien avec ce mot. Essayez-en un autre.' : 'Rien pour le moment.'; if (!grille.children.length) suite = false;
    } catch (e) { if (t === tour) { suite = false; dit.textContent = e.statut === 429 ? 'Trop de recherches d’un coup. Réessayez dans un moment.' : 'La banque ne répond pas. Vos stickers, eux, sont là.'; } }
    finally { if (t === tour) { charge = false; if (suite && defile.clientHeight && defile.scrollHeight <= defile.clientHeight + 40) charger(); } }
  }
  function carreau(x, mot) {
    const im = h('img', { src: x.vue ?? '', alt: '', loading: 'lazy', decoding: 'async', draggable: 'false' });
    figer(im); im.addEventListener('error', () => im.remove());
    return h('button', { type: 'button', class: 'cv-st', 'aria-label': `Envoyer : ${x.titre || GENRES[genre]}`, onclick: () => { partager(cle, x, mot); const { nature: _n, vue, ...garde } = x; choisir({ ...garde, ...(vue ? { vue } : {}) }); } }, im);
  }
  function repartir() {
    clearTimeout(attente); tour++; page = 0; suite = true; charge = false; grille.replaceChildren(); dit.textContent = 'Ça arrive…'; defile.scrollTop = 0; grille.dataset.genre = genre;
    // Leurs conditions interdisent de se faire une collection : la ligne attend leur accord écrit (ADR-0025).
    const l = !RANG_PERSONNEL || q.value.trim() ? [] : connus()[genre] ?? [], rang = h('div', { class: 'cv-sts cv-bk', 'data-genre': genre }, l.map((x) => carreau(x, '')));
    siens.replaceChildren(...(l.length ? [h('p', { class: 'cv-t' }, 'Vous les utilisez'), rang, h('p', { class: 'cv-t' }, 'En ce moment')] : []));
    for (const b of choix.children) b.setAttribute('aria-pressed', String(b.dataset.k === genre)); charger();
  }
  q.addEventListener('input', () => { clearTimeout(attente); attente = setTimeout(repartir, 450); });
  q.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); repartir(); } });
  defile.addEventListener('scroll', () => { if (defile.scrollHeight - defile.scrollTop - defile.clientHeight < 300) charger(); }, { passive: true });
  return { contenu: [q, choix, defile, marque], ouvrir() { q.value = ''; repartir(); } };
}
