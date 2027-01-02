// La conversation. Le même fichier dans les Coulisses et dans l'administration (un test refuse qu'ils diffèrent) : ce que
// l'un voit, l'autre le voit. Il ne connaît ni l'adresse du serveur ni la page : on lui donne `api`, `dire` et une mémoire.
//
// Un message écrit ne se perd jamais : il attend dans la mémoire du téléphone (`attente.js`), et part dès que le réseau revient, une seule fois.
// Une lecture ne se coupe jamais toute seule : un vocal, une photo ou un document garde le même élément du début à la fin, quoi
// que l'autre écrive pendant ce temps (`objets`). Un fichier pas encore parti attend, lui, tant que la page reste ouverte.
import { corpsDe, refuse } from './attente.js';
import { h } from './dom.js';

const RELIRE_MS = 3000, RELIRE_CALME_MS = 12_000, CALME_APRES_MS = 120_000, ECRIT_TOUS_LES_MS = 4000, RECENTS = 24;
const TOP = '😂 ❤️ 😭 🔥 🤣 🙏 😍 🥰 👍 😊 ✨ 💀 🫶 😅 🥹 🎉 👏 💪 😘 🤔 🫠 😎 🙌 💯 😁 🥲 👀 😮‍💨 🤯 🤝 😏 🥳 🫡 🤞 😴 🙄 😱 🤡 🚀 ✅'.split(' ');
const ARGOT = { mdr: '😂 🤣 💀 😹', ptdr: '🤣 💀 😂', lol: '😂 😆 🤣', haha: '😂 🤣 😆', stress: '😰 😬 🫠 😮‍💨', peur: '😱 😰 😨 🫣', merci: '🙏 🥰 ❤️ 🫶', bravo: '👏 🎉 🥳 🔥', félicitations: '🎉 🥳 👏 🍾', oui: '✅ 👍 🙌 😁', non: '❌ 🙅 😒 👎', café: '☕ 🥐 😴', entretien: '👔 💼 🤞 😬', cv: '📄 ✍️ 🔥', fatigué: '😴 🥱 😮‍💨', signé: '🖊️ 🎉 🥳 🚀', courage: '💪 🔥 🙏', cool: '😎 🔥 🤙', bonjour: '👋 😊 ☀️', salut: '👋 😄 🤙' };
const RAYONS = { 0: ['😀', 'Visages'], 1: ['👋', 'Gestes et gens'], 3: ['🐻', 'Animaux et nature'], 4: ['🍕', 'À manger'], 5: ['✈️', 'Voyages'], 6: ['⚽', 'Activités'], 7: ['💡', 'Objets'], 8: ['❤️', 'Symboles'], 9: ['🏁', 'Drapeaux'] };
// Des mondes, pas des papiers peints : un seul sujet, une vraie lumière, et des bulles accordées. Images : /mondes/, rendues par
// nous (voir docs/mondes.md). Chaque monde : le nom, les deux couleurs de vos bulles, celle des bulles de l'autre, et celle du fond.
// Un test vérifie que le blanc se lit sur chacune.
export const MONDES = {
  meduse: ['Abysses', '#8a3bb4', '#5b3bb8', '#241a3a', '#03010f'],
  cheval: ['Élan', '#8a4d9c', '#4750b4', '#1f2040', '#04040f'],
  lune: ['Pas à pas', '#4a66b0', '#33477f', '#1c2233', '#03040b'],
  chat: ['Complice', '#a83a9a', '#4a3ad0', '#221a44', '#04020f'],
  lion: ['Courage', '#8a5c12', '#6b4510', '#26221a', '#010303'],
  terre: ['Horizon', '#1a6cb0', '#12508a', '#16222f', '#010104'],
  place: ['Votre place', '#16765a', '#0d5a48', '#14241f', '#010504'],
  ruban: ['Ruban', '#b03a8c', '#3a58c8', '#20203a', '#02010c'],
  carre: ['Hors cadre', '#2a6fc0', '#1f5c94', '#182030', '#010206'],
};
const SANS_BULLE = ['photo', 'sticker', 'video', 'banque'];
const REACTIONS = ['❤️', '😂', '😭', '🔥', '👍', '🙏'];

// ------------------------------------------------------------------------------------------ les mots, sans toucher à la page

export const sansAccent = (t) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const graphemes = (t) => [...new Intl.Segmenter('fr', { granularity: 'grapheme' }).segment(t)].map((x) => x.segment);
/** Combien d'emojis, si le message n'est fait que de cela (et de quatre au plus). Sinon zéro. */
export function seuls(texte) {
  const x = texte.replace(/\s/g, '');
  if (!x || !/^(?:\p{Extended_Pictographic}|\p{Emoji_Modifier}|\p{Regional_Indicator}|[\u200d\ufe0f\u20e3]|[\u{e0020}-\u{e007f}])+$/u.test(x)) return 0;
  const n = graphemes(x).length;
  return n < 5 ? n : 0;
}
export const suggestions = (texte) => {
  const d = sansAccent(texte.trim().split(/\s+/).at(-1) ?? '');
  if (d.length < 3) return [];
  return Object.entries(ARGOT).find(([k]) => { const s = sansAccent(k); return s.startsWith(d) || (s.length > 2 && d.startsWith(s)); })?.[1].split(' ') ?? [];
};
export function chercherEmojis(tous, cherche) {
  const q = sansAccent(cherche.trim()); if (!q) return [];
  const argot = Object.entries(ARGOT).filter(([k]) => sansAccent(k).startsWith(q)).flatMap(([, v]) => v.split(' '));
  return [...new Set([...argot, ...Object.values(tous).flat().filter(([, m]) => sansAccent(m).split(' ').some((w) => w.startsWith(q))).map(([e]) => e)])].slice(0, 120);
}
/** Le texte en morceaux : du texte, et des liens `https` seulement. */
export const morceaux = (texte) => texte.split(/(https:\/\/[^\s<>"]+)/).filter(Boolean).flatMap((t) => {
  if (!t.startsWith('https://')) return [{ texte: t }];
  const fin = /[.,;:!?)\]»…]+$/.exec(t)?.[0] ?? '', lien = t.slice(0, t.length - fin.length);
  let u; try { u = new URL(lien); } catch { return [{ texte: t }]; }
  return u.username || u.password ? [{ texte: t }] : [{ texte: lien, lien: u.href }, ...(fin ? [{ texte: fin }] : [])];
});
/** Le serveur et ce qui n'est pas encore parti, dans l'ordre où on les a écrits. */
export const ranger = (recus, attente, moi) => {
  const arrives = new Set(recus.filter((m) => m.de === moi).map((m) => m.id.slice(25)));
  return [...recus, ...attente.filter((a) => !arrives.has(a.envoi)).map((a) => ({ id: `attente-${a.envoi}`, de: moi, texte: a.texte, le: a.le, attend: true, ...(a.piece ? { piece: a.piece } : {}), ...(a.cite ? { cite: a.cite } : {}) }))];
};
export const minutes = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
export const poids = (o) => (o >= 1e6 ? `${(o / 1e6).toFixed(1).replace('.', ',')}\u00a0Mo` : `${Math.max(1, Math.round(o / 1e3))}\u00a0Ko`);
/** Ce qu'on dit d'un message quand on ne montre pas tout. */
export const enBref = (m) => (!m || m.supprime ? 'Message supprimé' : m.piece ? { voix: `Vocal, ${minutes(m.piece.duree ?? 0)}`, photo: 'Photo', sticker: 'Sticker', video: m.piece.duree ? `Vidéo, ${minutes(m.piece.duree)}` : 'Vidéo', banque: m.piece.genre === 'stickers' ? 'Sticker' : m.piece.genre === 'clips' ? 'Extrait' : 'GIF', document: m.piece.nom }[m.piece.nature] : m.texte);
/** Une onde de `n` barres, quelle que soit la longueur du vocal. */
export function onde(mesures, n = 40) {
  if (!mesures.length) return Array(n).fill(8);
  const haut = Math.max(...mesures, .02);
  return Array.from({ length: n }, (_, i) => { const a = Math.floor(i * mesures.length / n), b = Math.max(a + 1, Math.floor((i + 1) * mesures.length / n)); return Math.round(8 + 92 * Math.min(1, Math.max(...mesures.slice(a, b)) / haut) ** .7); });
}
const TZ = 'Europe/Paris', cleJour = new Intl.DateTimeFormat('en-CA', { timeZone: TZ }), enJour = new Intl.DateTimeFormat('fr-FR', { timeZone: TZ, weekday: 'long', day: 'numeric', month: 'long' }), enHeure = new Intl.DateTimeFormat('fr-FR', { timeZone: TZ, hour: 'numeric', minute: '2-digit', hourCycle: 'h23' });
export const heureDe = (iso) => { const p = Object.fromEntries(enHeure.formatToParts(new Date(iso)).map((x) => [x.type, x.value])); return `${Number(p.hour)}\u00a0h${p.minute === '00' ? '' : `\u00a0${p.minute}`}`; };
export function jourDe(iso, maintenant = new Date()) {
  const n = Math.round((Date.parse(cleJour.format(maintenant)) - Date.parse(cleJour.format(new Date(iso)))) / 86_400_000);
  const t = enJour.format(new Date(iso)).replace(/ 1 /, ' 1er ');
  return n <= 0 ? 'Aujourd’hui' : n === 1 ? 'Hier' : t[0].toLocaleUpperCase('fr') + t.slice(1);
}

// ------------------------------------------------------------------------------------------ l'écran

const SVG = 'http://www.w3.org/2000/svg';
const TRAITS = { envoi: 'M12 20V5M5.5 11 12 4.5 18.5 11', sourire: 'M12 3a9 9 0 1 0 .01 0M8 14.5q4 4.5 8 0M9 9.5v.01M15 9.5v.01', loupe: 'M10.5 4a6.5 6.5 0 1 0 .01 0M15.5 15.5l5 5', non: 'M6 6l12 12M18 6 6 18', micro: 'M12 3a3 3 0 0 1 3 3v5a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3zM5 11a7 7 0 0 0 14 0M12 18v3', plus: 'M12 5v14M5 12h14', jeter: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13', jouer: 'M8 5.5v13l10.5-6.5z', muet: 'M4 10v4h3l5 4V6L7 10zM16 9.5l5 5M21 9.5l-5 5', sonore: 'M4 10v4h3l5 4V6L7 10zM15.5 9a4.2 4.2 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11', pause: 'M8.5 6v12M15.5 6v12', fichier: 'M14 3H8a3 3 0 0 0-3 3v12a3 3 0 0 0 3 3h8a3 3 0 0 0 3-3V8zM14 3v5h5', photo: 'M7 5h10a4 4 0 0 1 4 4v7a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V9a4 4 0 0 1 4-4zM12 9a3.5 3.5 0 1 0 .01 0' };
function trait(nom) {
  const s = document.createElementNS(SVG, 'svg'), p = document.createElementNS(SVG, 'path');
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); p.setAttribute('d', TRAITS[nom]); s.append(p);
  return s;
}
const calme = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const vibrer = (v) => { try { navigator.vibrate?.(v); } catch { /* sans vibreur */ } };

/** Un emoji que cet appareil ne sait pas dessiner ne s'affiche pas en carré vide. */
const peint = (() => {
  const vus = new Map(); let g, vide;
  const dessin = (t) => { g ??= Object.assign(h('canvas'), { width: 20, height: 20 }).getContext('2d', { willReadFrequently: true }); g.clearRect(0, 0, 20, 20); g.textBaseline = 'top'; g.font = '14px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif'; g.fillText(t, 1, 2); return g.getImageData(0, 0, 20, 20).data.join(); };
  return (e) => { vide ??= dessin('\u{1FFFE}'); if (!vus.has(e)) vus.set(e, dessin(e) !== vide); return vus.get(e); };
})();

/** Un message compte comme vu après ce temps sous les yeux : le croiser en faisant défiler ne suffit pas. */
const REGARD_MS = 700;
const nonLus = (recus, moi, lu) => recus.filter((m) => m.de !== moi && !m.supprime && m.le > lu);
/** Jusqu'où c'est lu : on s'arrête au premier message qui n'est pas passé sous les yeux, même si les suivants l'ont été. */
export function lireJusqua(recus, moi, lu, vus) { let r = null; for (const m of nonLus(recus, moi, lu)) { if (!vus.has(m.id)) break; r = m.le; } return r; }
/** Un message est à l'écran quand on en voit plus de la moitié, ou qu'il occupe la moitié de la place. `haut` et `bas` : la zone libre. */
export const aLEcran = (r, haut, bas) => { const vu = Math.min(r.bottom, bas) - Math.max(r.top, haut); return vu > 0 && vu >= Math.min((r.bottom - r.top) * .6, (bas - haut) / 2); };

/**
 * `moi` : 'candidat' ou 'equipe'. `autre` : le prénom de l'autre. `api(methode, chemin, corps)` : les adresses du module `messages`.
 * `plein` : occupe tout l'écran, et suit le clavier du téléphone. Rend l'élément, et de quoi l'arrêter.
 */
export function creerConversation({ moi, autre, sous = '', api, dire, memoire, depart, plein = false, clair = false, lus = () => {} }) {
  let recus = depart?.messages ?? [], repere = depart?.repere ?? -1, vu = depart?.vu ?? null, lu = depart?.lu ?? '', ecrit = false;
  const blobs = new Map(), objets = new Map(); // par numéro d'envoi : le même avant et après l'arrivée
  const file = memoire.attente;
  for (const a of memoire.lire('attente') ?? []) file.garder(a); memoire.oublier('attente'); // la file d'avant, toute dans une seule case
  let attente = file.liste(), recents = memoire.lire('recents') ?? [], refus = null;
  let cite = null, edite = null, pourQui = null, cherche = '', vivant = true, minuteur, geste = Date.now(), dernierEcrit = 0, panneau = false, coupe = false;
  for (const a of attente) if (file.fichier(a.envoi)) blobs.set(a.envoi, { blob: file.fichier(a.envoi), url: URL.createObjectURL(file.fichier(a.envoi)) }); // un fichier pas encore parti, écran refermé entre-temps
  const connus = new Set(recus.map((m) => m.id)), lignes = new Map();

  // --- la charpente
  const fil = h('div', { class: 'cv-fil', role: 'log', 'aria-label': `Messages avec ${autre}`, tabindex: '0' });
  const etat = h('span', { role: 'status' }, sous), champCherche = h('input', { class: 'cv-cherche', type: 'search', placeholder: 'Chercher un mot', 'aria-label': 'Chercher un mot', autocomplete: 'off', hidden: true });
  const loupe = h('button', { type: 'button', 'aria-label': 'Chercher dans la conversation', 'aria-expanded': 'false' }, trait('loupe'));
  const tete = h('header', { class: 'cv-tete' }, h('div', {}, h('button', { type: 'button', class: 'cv-rond', 'aria-label': 'Changer l’ambiance', onclick: () => ambiances() }, graphemes(autre || '·')[0].toLocaleUpperCase('fr')), h('div', { class: 'cv-nom' }, h(plein ? 'h1' : 'h3', { tabindex: '-1' }, autre), etat), loupe), champCherche);
  const texte = h('textarea', { rows: '1', placeholder: `Écrire à ${autre}`, 'aria-label': `Écrire à ${autre}`, maxlength: '4000' });
  const sourire = h('button', { type: 'button', 'aria-label': 'Emojis et stickers', 'aria-expanded': 'false' }, trait('sourire')), envoi = h('button', { type: 'button', class: 'cv-envoi' }), plus = h('button', { type: 'button', class: 'cv-plus', 'aria-label': 'Ajouter une photo, une vidéo ou un fichier', 'aria-expanded': 'false' }, trait('plus'));
  const ajout = h('div', { class: 'cv-ajout', hidden: true }), prise = h('div', { class: 'cv-prise', hidden: true });
  const sur = h('div', { class: 'cv-sur', hidden: true }), idees = h('div', { class: 'cv-idees', hidden: true }), pano = h('div', { class: 'cv-pano', hidden: true }), pluie = h('div', { class: 'cv-pluie', 'aria-hidden': 'true' });
  const pied = h('form', { class: 'cv-pied' }, idees, h('div', { class: 'cv-saisie' }, plus, h('div', { class: 'cv-boite' }, sur, h('div', {}, texte, sourire)), prise, envoi), ajout, pano);
  const el = h('section', { class: `conv${plein ? ' plein-e' : ''}${clair ? ' clair' : ''}` }, fil, tete, pied, pluie);

  const oter = (envoi) => { file.enlever(envoi); attente = attente.filter((a) => a.envoi !== envoi); };
  // --- les messages
  // Après un envoi, on reste en bas le temps que tout se pose (le panneau se ferme, l'image arrive), sauf si le doigt reprend la main.
  let colle = Date.now() + 2000; // à l'ouverture aussi : on arrive sur le dernier message, même si la page n'était pas encore posée
  const enBas = () => Date.now() < colle || fil.scrollHeight - fil.scrollTop - fil.clientHeight < 140;
  const descendre = (doux) => fil.scrollTo({ top: fil.scrollHeight, behavior: doux && !calme() ? 'smooth' : 'instant' });
  const tous = () => ranger(recus, attente, moi), trouver = (id) => recus.find((m) => m.id === id);

  function corps(m) {
    if (m.supprime) return [h('i', {}, 'Message supprimé')];
    if (m.piece) return [objet(m)];
    const n = seuls(m.texte); if (n) return [h('div', { class: `cv-gros${n > 2 ? ' g2' : ''}` }, m.texte)];
    if (cherche) { const a = sansAccent(m.texte), i = a.length === m.texte.length ? a.indexOf(cherche) : -1; if (i >= 0) return [m.texte.slice(0, i), h('mark', {}, m.texte.slice(i, i + cherche.length)), m.texte.slice(i + cherche.length)]; }
    return morceaux(m.texte).map((x) => (x.lien ? h('a', { href: x.lien, target: '_blank', rel: 'noopener noreferrer' }, x.texte) : x.texte));
  }
  function ligne(m, avant, apres) {
    const mien = m.de === moi, bout = !apres || apres.de !== m.de || jourDe(apres.le) !== jourDe(m.le), neuf = !avant || avant.de !== m.de, c = m.cite ? trouver(m.cite) : null, rx = Object.values(m.reactions ?? {});
    const echec = m.attend && refus === m.id.slice(8), cle = JSON.stringify([m, bout, neuf, cherche, c && enBref(c), echec, jourDe(m.le)]), deja = lignes.get(m.id);
    if (deja?.cle === cle) return deja.el;
    const b = h('div', { class: `cv-b${!m.supprime && (SANS_BULLE.includes(m.piece?.nature) || seuls(m.texte)) ? ' nu' : ''}${SANS_BULLE.includes(m.piece?.nature) ? ' ph' : ''}`, tabindex: '0', role: 'group', 'aria-label': `${mien ? 'Vous' : autre}, ${heureDe(m.le)}` },
      m.cite ? h('button', { type: 'button', class: 'cv-cite', onclick: () => aller(m.cite) }, h('b', {}, c?.de === moi ? 'Vous' : autre), enBref(c)) : null,
      corps(m), bout || m.modifie ? h('time', { datetime: m.le }, `${heureDe(m.le)}${m.modifie ? ', modifié' : ''}`) : null, rx.length ? h('span', { class: 'cv-rx', 'aria-label': `Réactions : ${rx.join(' ')}` }, [...new Set(rx)].join('')) : null);
    const e = h('div', { class: `cv-m${mien ? ' moi' : ''}${bout ? ' bout' : ''}${neuf ? ' neuf' : ''}${rx.length ? ' a-rx' : ''}${m.garde ? ' garde' : ''}${m.attend ? ' attend' : ''}` }, b, echec ? h('button', { type: 'button', class: 'cv-refus', onclick: () => reprendre(m) }, m.piece ? 'Pas parti. Touchez pour l’enlever.' : 'Pas parti. Touchez pour le reprendre.') : null);
    if (!m.attend && !m.supprime) toucher(b, m.id);
    lignes.set(m.id, { cle, el: e });
    return e;
  }
  const suite = h('div', { class: 'cv-suite' });
  function dessiner(bas = enBas()) {
    const l = cherche ? tous().filter((m) => !m.supprime && sansAccent(enBref(m)).includes(cherche)) : tous(), voulu = [];
    l.forEach((m, i) => { const j = jourDe(m.le); if (!i || jourDe(l[i - 1].le) !== j) { const k = `jour-${j}`; if (!lignes.has(k)) lignes.set(k, { el: h('div', { class: 'cv-jour' }, j) }); voulu.push(lignes.get(k).el); } voulu.push(ligne(m, l[i - 1], l[i + 1])); });
    if (!l.length) voulu.push(h('p', { class: 'cv-vide' }, cherche ? 'Aucun message avec ce mot.' : `Écrivez à ${autre}. Même juste un emoji.`));
    const fin = l.at(-1);
    suite.replaceChildren(...(ecrit && !cherche ? [h('div', { class: 'cv-ecrit', role: 'img', 'aria-label': `${autre} écrit` }, h('i'), h('i'), h('i'))] : []), ...(fin?.de === moi && !cherche ? [h('div', { class: 'cv-vu' }, fin.attend ? (refus === fin.id.slice(8) ? '' : coupe ? 'Partira avec le réseau' : 'Envoi…') : vu && vu >= fin.le ? 'Vu' : 'Envoyé')] : []));
    voulu.push(suite);
    // On ne touche que ce qui change : une page relue toutes les trois secondes ne doit ni clignoter, ni perdre le doigt posé dessus.
    if (voulu.length !== fil.children.length || voulu.some((x, i) => x !== fil.children[i])) fil.replaceChildren(...voulu);
    if (bas && !cherche) { colle = Date.now() + 900; descendre(true); }
  }
  const arriver = (id) => { const e = lignes.get(id)?.el; if (e && !calme()) e.firstChild.animate([{ transform: 'translateY(34px) scale(.86)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 460, easing: 'cubic-bezier(.16,1,.3,1)' }); };
  function aller(id) { const e = lignes.get(id)?.el; if (!e?.isConnected) return; e.scrollIntoView({ block: 'center', behavior: calme() ? 'instant' : 'smooth' }); e.animate([{ opacity: .35 }, { opacity: 1 }], { duration: 900 }); }
  function pleuvoir(l, n) {
    if (calme()) return;
    for (let k = 0; k < n; k++) {
      const e = h('i', {}, l[k % l.length]); e.style.left = `${Math.random() * 96}%`; e.style.fontSize = `${24 + Math.random() * 26}px`; pluie.append(e);
      e.animate([{ transform: 'none' }, { transform: `translate(${Math.random() * 120 - 60}px,${el.clientHeight + 120}px) rotate(${Math.random() * 500 - 250}deg)` }], { duration: 1500 + Math.random() * 1500, delay: Math.random() * 500, easing: 'cubic-bezier(.3,.1,.7,1)', fill: 'backwards' }).onfinish = () => e.remove();
    }
  }
  const feter = (t) => { const s = sansAccent(t); if (/\b(mdr+|ptdr+)\b/.test(s)) pleuvoir(['😂', '🤣', '💀'], 18); else if (/\b(bravo|felicitations)\b/.test(s)) pleuvoir(['🎉', '👏', '🥳'], 22); };

  // --- ce qui vient du serveur
  function recevoir(r) {
    const avant = JSON.stringify([ecrit, vu]), bas = enBas();
    vu = r.vu ?? vu; ecrit = Boolean(r.ecrit); if (r.lu > lu) lu = r.lu;
    if (r.messages) {
      const neufs = r.messages.filter((m) => !connus.has(m.id) && m.de !== moi);
      recus = r.messages; repere = r.repere; for (const m of recus) connus.add(m.id);
      const ids = new Set(recus.map((m) => m.id)); for (const a of attente) if (recus.some((m) => m.de === moi && m.id.endsWith(a.envoi))) oter(a.envoi);
      for (const k of lignes.keys()) if (!ids.has(k) && !k.startsWith('jour-') && !k.startsWith('attente-')) lignes.delete(k);
      if (neufs.length) ecrit = false;
      dessiner(bas); neufs.forEach((m) => arriver(m.id)); if (neufs.length) { vibrer(8); feter(neufs.at(-1).texte); }
      if (!arrive) arriverLire();
    } else if (avant !== JSON.stringify([ecrit, vu])) dessiner(bas);
    regarder();
  }

  // --- « lu » : seulement ce qui est passé sous les yeux. La conversation peut être ouverte plus bas dans la page, ou derrière une fenêtre.
  const vus = new Set(); let regard = 0, arrive = false;
  const present = () => vivant && !document.hidden && document.hasFocus();
  function visible(m) {
    const b = lignes.get(m.id)?.el.firstChild; if (!b?.isConnected) return false;
    const r = b.getBoundingClientRect(), f = fil.getBoundingClientRect(), haut = Math.max(0, f.top + tete.offsetHeight), bas = Math.min(innerHeight, f.bottom - pied.offsetHeight);
    if (!aLEcran(r, haut, bas)) return false;
    return fil.contains(document.elementFromPoint(r.left + r.width / 2, (Math.max(r.top, haut) + Math.min(r.bottom, bas)) / 2)); // rien ne le recouvre
  }
  function regarder() {
    if (regard || !present()) return;
    const la = nonLus(recus, moi, lu).filter(visible); if (!la.length) return;
    regard = setTimeout(async () => {
      regard = 0; if (!present()) return;
      for (const m of la) if (visible(m)) vus.add(m.id);
      const jusqua = lireJusqua(recus, moi, lu, vus);
      if (jusqua) try { await api('PUT', '/lu', { jusqua }); if (jusqua > lu) lu = jusqua; lus(); } catch { return; /* la prochaine lecture recommencera */ }
      if (nonLus(recus, moi, lu).some((m) => !vus.has(m.id) && visible(m))) regarder();
    }, REGARD_MS);
  }
  /** À l'ouverture, on arrive en bas ; sauf si les nouveaux messages n'y tiennent pas : alors sur le premier d'entre eux. */
  function arriverLire() {
    arrive = true; const b = lignes.get(nonLus(recus, moi, lu)[0]?.id)?.el; if (!b) return;
    const y = b.getBoundingClientRect().top - fil.getBoundingClientRect().top + fil.scrollTop, place = fil.clientHeight - tete.offsetHeight - pied.offsetHeight;
    if (fil.clientHeight && fil.scrollHeight - pied.offsetHeight - y > place) { colle = 0; fil.scrollTo({ top: y - tete.offsetHeight - 12, behavior: 'instant' }); }
  }
  const remplacer = (m) => { recus = recus.map((x) => (x.id === m.id ? m : x)); dessiner(); };
  async function relire() {
    clearTimeout(minuteur);
    if (!vivant) return;
    if (!document.hidden) {
      try { const avant = attente.length; attente = file.liste(); if (attente.length !== avant) dessiner(); if (attente.length) await partir(); const r = await api('GET', `/direct?repere=${repere}`); if (coupe) { coupe = false; etat.textContent = sous; dessiner(); } recevoir(r); }
      catch (e) { if (!e.statut && vivant) { etat.textContent = file.fragile() ? 'Pas de réseau. Gardez cette page ouverte.' : 'Pas de réseau'; if (!coupe) { coupe = true; dessiner(); } } }
    }
    regarder();
    if (vivant) minuteur = setTimeout(relire, Date.now() - geste > CALME_APRES_MS ? RELIRE_CALME_MS : RELIRE_MS);
  }
  const revenir = () => { if (!document.hidden) { geste = Date.now(); relire(); } };

  // --- envoyer
  /** Un à la fois, dans l'ordre. Le serveur reconnaît un envoi déjà reçu : recommencer n'en fait jamais deux. */
  const partir = () => file.seul(async () => {
    // L'écran refermé, on continue : un fichier en route arrive quand même. Seule la fin de la session arrête tout.
    while (attente.length) {
      const a = attente[0]; if (refus === a.envoi) break;
      let m;
      try { m = await api('POST', '', corpsDe(blobs.get(a.envoi)?.blob ? { ...a, piece: { ...a.piece, depot: await deposer(a) } } : a)); }
      catch (e) { if (e.code === 'fichier_absent' && !a.refait) { a.depot = null; a.refait = true; continue; } if (refuse(e)) { refus = a.envoi; dire(e.message); dessiner(); break; } throw e; }
      const l = lignes.get(`attente-${a.envoi}`); lignes.delete(`attente-${a.envoi}`);
      oter(a.envoi); connus.add(m.id);
      if (!trouver(m.id)) recus = [...recus, m];
      if (m.piece?.sticker) { if (miens) miens.le = 0; if (!panneau) lireMiens().catch(() => {}); } // les préférés ont bougé : prêts pour la prochaine ouverture
      if (m.piece?.nature === 'banque') lireBanque().catch(() => {});
      if (l) l.el.classList.remove('attend');
      dessiner();
    }
  });
  function reprendre(m) { oter(m.id.slice(8)); refus = null; if (m.piece) { dessiner(); return; } texte.value = m.texte; ajuster(); texte.focus(); dessiner(); }
  async function envoyer(t = texte.value.trim()) {
    if (!t) return;
    geste = Date.now();
    if (edite) { const m = edite; edite = null; poser(''); if (t !== m.texte) try { remplacer(await api('PUT', '/modifier', { id: m.id, texte: t })); } catch (e) { dire(e.message); texte.value = t; ajuster(); } return; }
    const a = { envoi: crypto.randomUUID(), texte: t, le: new Date().toISOString(), ...(cite ? { cite: cite.id } : {}) };
    file.garder(a); attente.push(a); cite = null; poser(''); vibrer(8);
    if (cherche) fermerRecherche();
    dessiner(true); arriver(`attente-${a.envoi}`); feter(t);
    try { await partir(); } catch { /* il attend : la prochaine lecture le renverra */ }
  }
  function joindre(blob, piece) {
    const a = { envoi: crypto.randomUUID(), texte: '', le: new Date().toISOString(), piece: { type: blob.type, octets: blob.size, ...piece }, ...(cite ? { cite: cite.id } : {}) };
    blobs.set(a.envoi, { blob, url: URL.createObjectURL(blob) }); ajouter(a);
  }
  /** Un sticker déjà dans la collection : rien à envoyer, le serveur le recopie. */
  function reprendreSticker(x) {
    const a = { envoi: crypto.randomUUID(), texte: '', le: new Date().toISOString(), piece: { nature: 'sticker', sticker: x.id, ...(x.l && x.h ? { l: x.l, h: x.h } : {}) }, ...(cite ? { cite: cite.id } : {}) };
    blobs.set(a.envoi, { url: x.url }); ajouter(a);
  }
  function ajouter(a) {
    file.garder(a, blobs.get(a.envoi)?.blob); attente.push(a); cite = null; geste = Date.now(); dessus(); ouvrirAjout(false); if (cherche) fermerRecherche();
    dessiner(true); arriver(`attente-${a.envoi}`); vibrer(8); partir().catch(() => { /* il attend : la prochaine lecture le renverra */ });
  }
  /** Le fichier va droit dans le coffre. Recommencer après une coupure reprend la même place tant qu'il n'est pas arrivé. */
  async function deposer(a) {
    if (a.depot) return a.depot;
    const { depot, url, champs } = await api('POST', '/depot', { nature: a.piece.nature }), corpsF = new FormData();
    for (const [k, v] of Object.entries(champs)) corpsF.append(k, v);
    corpsF.append('file', blobs.get(a.envoi).blob);
    await new Promise((oui, non) => {
      const x = new XMLHttpRequest(), rate = (statut, message) => non(Object.assign(new Error(message), { statut }));
      x.upload.onprogress = (e) => { if (e.lengthComputable) objets.get(a.envoi)?.avance?.(e.loaded / e.total); };
      x.onload = () => (x.status < 300 ? oui() : rate(x.status === 400 || x.status === 403 ? 422 : 0, x.responseText.includes('EntityTooLarge') ? 'Ce fichier est trop lourd.' : 'L’envoi a été refusé. Recommencez.'));
      x.onerror = x.ontimeout = () => rate(0, 'Pas de réseau.'); x.timeout = 3_600_000; x.open('POST', url); x.send(corpsF);
      const fini = file.surCoupure(() => x.abort()); x.onabort = () => rate(0, 'Arrêté.'); x.onloadend = fini;
    });
    objets.get(a.envoi)?.avance?.(1); a.depot = depot;
    return depot;
  }

  // --- les vocaux, les photos et les documents : un élément par pièce, gardé
  const voyant = new IntersectionObserver((l) => l.forEach((x) => { if (x.isIntersecting) x.target.voir?.(); }), { root: fil, rootMargin: '300px' });
  const LIEN_MS = 50 * 60_000;
  function objet(m) {
    const envoiM = m.attend ? m.id.slice(8) : m.id.slice(25);
    let o = objets.get(envoiM);
    if (!o) {
      const la = blobs.get(envoiM)?.url ?? m.piece.url; // celui de la banque vient toujours de chez elle
      o = { m, url: la ?? null, pris: la ? Infinity : 0 };
      /** L'adresse de lecture, demandée une fois, refaite avant qu'elle n'expire. */
      o.lien = async () => {
        if (o.url && (o.pris === Infinity || Date.now() - o.pris < LIEN_MS)) return o.url;
        if (o.m.attend) return null;
        o.demande ??= api('GET', `/piece?id=${encodeURIComponent(o.m.id)}`).finally(() => { o.demande = null; });
        const x = await o.demande; o.etat = x.etat; if (x.url) { o.url = x.url; o.pris = Date.now(); } return x.url ?? null;
      };
      ({ voix: vocal, photo: image, sticker: collant, video: film, banque: publique, document: papier })[m.piece.nature](o); voyant.observe(o.el); objets.set(envoiM, o);
    }
    o.m = m; o.el.classList.toggle('part', Boolean(m.attend)); o.suivre?.();
    return o.el;
  }

  // Un seul son à la fois, et il ne dépend d'aucun élément de la page : redessiner la conversation ne peut pas l'arrêter.
  const son = new Audio(); son.preload = 'auto';
  let ecoute = null, vitesse = 1;
  const pauser = () => { son.pause(); };
  function vocal(o) {
    const n = o.m.piece, duree = n.duree ?? 1, barres = (n.onde ?? onde([])).map((v) => { const i = h('i'); i.style.height = `${v}%`; return i; });
    const jouer = h('button', { type: 'button', class: 'cv-jouer', 'aria-label': 'Écouter le vocal' }, trait('jouer')), temps = h('button', { type: 'button', class: 'cv-vit', 'aria-label': 'Vitesse de lecture' }, minutes(duree));
    const curseur = h('input', { type: 'range', min: '0', max: '100', step: '1', value: '0', 'aria-label': 'Avancer dans le vocal' });
    o.place = 0;
    o.peindre = () => {
      const actif = ecoute === o, va = actif && !son.paused, p = Math.min(1, o.place / duree);
      barres.forEach((b, i) => b.classList.toggle('lu', i / barres.length < p)); if (document.activeElement !== curseur) curseur.value = String(Math.round(p * 100)); curseur.setAttribute('aria-valuetext', `${minutes(o.place)} sur ${minutes(duree)}`);
      if (o.va !== va) { o.va = va; jouer.replaceChildren(trait(va ? 'pause' : 'jouer')); jouer.setAttribute('aria-label', va ? 'Mettre en pause' : 'Écouter le vocal'); }
      temps.textContent = va ? `${String(vitesse).replace('.', ',')}×` : minutes(o.place > 0 ? o.place : duree);
    };
    o.lancer = async () => {
      taireClip();
      if (ecoute && ecoute !== o) { const avant = ecoute; son.pause(); ecoute = null; avant.peindre(); }
      let u = o.url && (o.pris === Infinity || Date.now() - o.pris < LIEN_MS) ? o.url : null;
      try {
        u ??= await o.lien(); if (!u) { dire('Ce vocal arrive. Encore un instant.'); return; }
        if (ecoute !== o || son.src !== u) { ecoute = o; son.src = u; if (o.place > 0 && o.place < duree - .3) { const la = o.place; son.addEventListener('loadedmetadata', () => { son.currentTime = la; }, { once: true }); } else o.place = 0; }
        son.playbackRate = vitesse; await son.play();
      } catch (e) { if (e.name === 'AbortError') return; o.peindre(); dire(e.name === 'NotAllowedError' ? 'Touchez encore pour écouter.' : e.statut !== undefined ? e.message : 'Ce vocal ne se lit pas ici.'); }
    };
    jouer.addEventListener('click', () => { geste = Date.now(); if (ecoute === o && !son.paused) pauser(); else o.lancer(); });
    temps.addEventListener('click', () => { vitesse = { 1: 1.5, 1.5: 2, 2: 1 }[vitesse]; son.playbackRate = vitesse; if (ecoute === o && !son.paused) o.peindre(); else o.lancer(); });
    curseur.addEventListener('input', () => { o.place = Number(curseur.value) / 100 * duree; if (ecoute === o) son.currentTime = o.place; o.peindre(); });
    o.avance = (p) => { if (p < 1) temps.textContent = `${Math.round(p * 100)} %`; else o.peindre(); };
    o.el = h('div', { class: 'cv-vocal' }, jouer, h('div', { class: 'cv-onde' }, barres, curseur), temps); o.el.voir = () => o.lien().catch(() => {}); o.peindre();
  }
  const suivreSon = () => { if (ecoute) { if (!son.seeking) ecoute.place = son.currentTime; ecoute.peindre(); } };
  let battement; const battre = () => { suivreSon(); battement = son.paused ? 0 : requestAnimationFrame(battre); };
  son.addEventListener('play', () => { cancelAnimationFrame(battement); battre(); }); son.addEventListener('pause', suivreSon);
  son.addEventListener('ended', () => {
    const o = ecoute; if (!o) return; ecoute = null; o.place = 0; o.peindre();
    const l = tous(), suivant = l[l.findIndex((m) => m.id === o.m.id) + 1]; // deux vocaux qui se suivent s'écoutent d'un trait
    if (suivant?.piece?.nature === 'voix' && suivant.de === o.m.de) { objet(suivant); objets.get(suivant.attend ? suivant.id.slice(8) : suivant.id.slice(25)).lancer(); }
  });

  function image(o) {
    const { l, h: haut } = o.m.piece, im = h('img', { alt: o.m.de === moi ? 'Votre photo' : `Photo de ${autre}`, decoding: 'async', draggable: 'false' });
    if (l && haut) im.style.aspectRatio = `${l} / ${haut}`;
    let essais = 0;
    o.el = h('button', { type: 'button', class: 'cv-photo', 'aria-label': `Ouvrir la photo${o.m.de === moi ? '' : ` de ${autre}`}`, onclick: () => { if (im.src) agrandir(im.src, o.el); } }, im, h('span', { class: 'cv-avance', hidden: true }));
    o.el.voir = async () => { if (im.src) return; try { const u = await o.lien(); if (u) im.src = u; } catch { /* au prochain passage */ } };
    im.addEventListener('load', () => { if (enBas()) descendre(); });
    im.addEventListener('error', () => { if (essais++ < 1) { o.url = null; o.pris = 0; im.removeAttribute('src'); o.el.voir(); } });
    o.avance = (p) => { const a = o.el.querySelector('.cv-avance'); a.hidden = p >= 1; a.textContent = `${Math.round(p * 100)} %`; };
    if (o.url) im.src = o.url;
  }
  /** « Réduire les animations » : l'image s'arrête sur son premier instant. */
  const figer = (im) => { if (calme()) im.addEventListener('load', () => { const c = h('canvas', { width: im.naturalWidth, height: im.naturalHeight, 'aria-hidden': 'true' }); c.getContext('2d').drawImage(im, 0, 0); im.replaceWith(c); }, { once: true }); };
  /** Une vidéo montre sa première image. On la touche : elle s'ouvre en grand, avec ses commandes. */
  function film(o) {
    const { l, h: haut, duree } = o.m.piece, v = h('video', { preload: 'metadata', playsinline: true, tabindex: '-1', 'aria-hidden': 'true' }); v.muted = true;
    if (l && haut) v.style.aspectRatio = `${l} / ${haut}`;
    const marque = h('span', { class: 'cv-marque', 'aria-hidden': 'true' }, trait('jouer'), duree ? minutes(duree) : ''), avance = h('span', { class: 'cv-avance', hidden: true });
    o.el = h('button', { type: 'button', class: 'cv-photo cv-film', 'aria-label': `Lire la vidéo${o.m.de === moi ? '' : ` de ${autre}`}${duree ? `, ${minutes(duree)}` : ''}`, onclick: async () => {
      try {
        const u = await o.lien(); if (!u) { dire('Cette vidéo arrive. Encore un instant.'); return; }
        pauser(); taireClip(); const grand = h('video', { src: u, controls: true, autoplay: true, playsinline: true });
        grand.addEventListener('error', () => grand.replaceWith(h('p', {}, 'Cette vidéo ne se lit pas ici. ', h('a', { href: u, target: '_blank', rel: 'noopener noreferrer' }, 'L’ouvrir à part'))), { once: true });
        const fermer = fenetre('La vidéo', 'cv-menu cv-grande', o.el, h('button', { type: 'button', class: 'cv-fermer', 'aria-label': 'Fermer la vidéo', onclick: () => fermer() }, trait('non')), grand); fermer.el.auDepart = () => grand.pause();
      } catch (e) { dire(e.message); }
    } }, v, marque, avance);
    o.el.voir = async () => { if (v.src) return; try { const u = await o.lien(); if (u) v.src = `${u}#t=0.1`; } catch { /* au prochain passage */ } };
    v.addEventListener('loadedmetadata', () => { if (enBas()) descendre(); });
    o.avance = (p) => { avance.hidden = p >= 1; marque.hidden = p < 1; avance.textContent = `${Math.round(p * 100)} %`; };
    o.suivre = () => { if (!o.m.attend && !v.src) o.el.voir(); };
    if (o.url) v.src = `${o.url}#t=0.1`;
  }
  // Un extrait tourne sans bruit. On le touche : il reprend au début, avec le son. Un seul à la fois, et jamais par-dessus un vocal.
  let clip = null; const taireClip = () => { clip?.taire(); clip = null; };
  function publique(o) {
    const p = o.m.piece, nom = p.titre || enBref(o.m);
    if (o.m.de !== moi && !cleBanque && !cleDemandee) { cleDemandee = true; lireBanque().catch(() => {}); } // pour pouvoir le signaler
    if (p.genre !== 'clips') {
      const im = h('img', { alt: nom, decoding: 'async', draggable: 'false' }); if (p.l && p.h) { im.width = p.l; im.height = p.h; }
      o.el = h('button', { type: 'button', class: p.genre === 'stickers' ? 'cv-sticker' : 'cv-photo cv-gif', 'aria-label': nom, onclick: () => { if (!o.m.attend) menu(o.m.id, o.el); } }, im);
      figer(im); im.addEventListener('load', () => { if (enBas()) descendre(); }); im.addEventListener('error', () => im.replaceWith(h('span', { class: 'cv-parti' }, 'Plus disponible')), { once: true }); im.src = p.url; return;
    }
    const v = h('video', { src: p.url, loop: true, playsinline: true, preload: 'metadata', tabindex: '-1', 'aria-hidden': 'true' }), marque = h('span', { class: 'cv-marque', 'aria-hidden': 'true' }, trait('muet')); v.muted = true;
    if (p.l && p.h) v.style.aspectRatio = `${p.l} / ${p.h}`;
    const dort = () => { v.muted = true; if (calme()) v.pause(); marque.replaceChildren(trait('muet')); o.el.setAttribute('aria-label', `Écouter : ${nom}`); };
    o.el = h('button', { type: 'button', class: 'cv-photo cv-clip', onclick: () => { if (clip === o) { taireClip(); return; } pauser(); taireClip(); clip = o; v.currentTime = 0; v.muted = false; marque.replaceChildren(trait('sonore')); o.el.setAttribute('aria-label', `Couper le son : ${nom}`); v.play().catch(() => taireClip()); } }, v, marque);
    o.taire = dort; dort(); o.el.voir = () => { if (!calme() && v.paused) v.play().catch(() => {}); };
    v.addEventListener('loadedmetadata', () => { if (enBas()) descendre(); }); v.addEventListener('error', () => v.replaceWith(h('span', { class: 'cv-parti' }, 'Plus disponible')), { once: true });
  }
  /** Un sticker se touche : on peut le garder, y répondre, y réagir. */
  function collant(o) {
    const { l, h: haut } = o.m.piece, im = h('img', { alt: o.m.de === moi ? 'Votre sticker' : `Sticker de ${autre}`, decoding: 'async', draggable: 'false' });
    if (l && haut) { im.width = l; im.height = haut; }
    let essais = 0;
    o.el = h('button', { type: 'button', class: 'cv-sticker', 'aria-label': `Sticker${o.m.de === moi ? '' : ` de ${autre}`}`, onclick: () => { if (!o.m.attend) menu(o.m.id, o.el); } }, im);
    o.el.voir = async () => { if (im.src) return; try { const u = await o.lien(); if (u) im.src = u; } catch { /* au prochain passage */ } };
    im.addEventListener('load', () => { if (enBas()) descendre(); });
    im.addEventListener('error', () => { if (essais++ < 1) { o.url = null; o.pris = 0; im.removeAttribute('src'); o.el.voir(); } });
    o.suivre = () => { if (!o.m.attend && !im.src) o.el.voir(); };
    if (o.url) im.src = o.url;
  }
  function agrandir(u, retour) { const fermer = fenetre('La photo', 'cv-menu cv-grande', retour, h('button', { type: 'button', class: 'cv-fermer', 'aria-label': 'Fermer la photo', onclick: () => fermer() }, trait('non')), h('img', { src: u, alt: 'La photo en grand' })); }

  function papier(o) {
    const p = o.m.piece, ext = (p.nom.split('.').length > 1 ? p.nom.split('.').at(-1) : 'doc').slice(0, 4).toUpperCase(), dit = h('span', {}, poids(p.octets)), a = h('a', { class: 'cv-papier', role: 'link', 'aria-disabled': 'true', tabindex: '0', target: '_blank', rel: 'noopener noreferrer' }, h('i', { 'aria-hidden': 'true' }, ext), h('div', {}, h('b', {}, p.nom), dit));
    let tours = 0, prevu;
    const montrer = async () => {
      clearTimeout(prevu);
      if (o.m.attend) return;
      try {
        const u = await o.lien();
        if (u) { a.href = u; a.removeAttribute('aria-disabled'); dit.textContent = poids(p.octets); } else if (o.etat === 'refuse') { a.classList.add('bloque'); dit.textContent = 'Bloqué par l’antivirus'; } else { dit.textContent = 'On le vérifie…'; if (vivant && tours++ < 40) prevu = setTimeout(montrer, 3000); }
      } catch { if (vivant && tours++ < 40) prevu = setTimeout(montrer, 6000); }
    };
    a.addEventListener('click', (e) => { if (!a.href) { e.preventDefault(); dire(o.etat === 'refuse' ? 'Ce fichier a été bloqué par l’antivirus.' : 'L’antivirus le vérifie. Encore un instant.'); montrer(); } });
    o.avance = (x) => { dit.textContent = x < 1 ? `${Math.round(x * 100)} %` : 'On le vérifie…'; };
    o.suivre = () => { if (!o.m.attend && !a.href && !prevu && o.etat !== 'refuse') montrer(); };
    o.url = null; o.pris = 0; // même le sien ne s'ouvre qu'une fois vérifié
    o.el = a; a.voir = montrer;
  }

  // --- enregistrer : toucher pour parler, ou garder le doigt appuyé et relâcher pour envoyer
  const FORMATS = ['audio/mp4;codecs=mp4a.40.2', 'audio/mp4', 'audio/webm;codecs=opus', 'audio/ogg;codecs=opus'];
  let prend = null, appui = null, ignorer = false;
  async function commencer() {
    if (prend) return;
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) { dire('Ce navigateur ne sait pas enregistrer. Essayez avec Safari ou Chrome.'); return; }
    const p = prend = { mesures: [], debut: 0 }; pauser(); if (panneau) ouvrirPano(false); ouvrirAjout(false);
    try { p.flux = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } }); }
    catch (e) { if (prend === p) prend = null; bouton(); dire(e.name === 'NotAllowedError' ? 'Autorisez le micro dans les réglages du navigateur.' : 'Aucun micro trouvé.'); return; }
    if (prend !== p || !vivant) { p.flux.getTracks().forEach((t) => t.stop()); return; }
    const type = FORMATS.find((t) => MediaRecorder.isTypeSupported(t)), bouts = [];
    p.rec = new MediaRecorder(p.flux, { ...(type ? { mimeType: type } : {}), audioBitsPerSecond: 32_000 });
    p.rec.addEventListener('dataavailable', (e) => { if (e.data.size) bouts.push(e.data); });
    p.fini = new Promise((ok) => { p.rec.addEventListener('stop', () => ok(new Blob(bouts, { type: (p.rec.mimeType || type || 'audio/mp4').split(';')[0] })), { once: true }); });
    navigator.wakeLock?.request('screen').then((v) => { if (prend === p) p.veille = v; else v.release(); }, () => {}); // l'écran reste allumé : un téléphone qui s'endort coupe le micro
    p.rec.start(1000); p.debut = performance.now(); vibrer(12);
    const chrono = h('b', {}, '0:00'), vive = h('div', { class: 'cv-onde', 'aria-hidden': 'true' });
    prise.replaceChildren(h('button', { type: 'button', 'aria-label': 'Jeter ce vocal', onclick: () => finir(false) }, trait('jeter')), chrono, vive); prise.hidden = false; el.classList.add('prend'); bouton();
    try { p.ctx = new AudioContext(); const an = p.ctx.createAnalyser(); an.fftSize = 1024; p.ctx.createMediaStreamSource(p.flux).connect(an); p.lire = () => { const d = new Float32Array(an.fftSize); an.getFloatTimeDomainData(d); return Math.sqrt(d.reduce((t, x) => t + x * x, 0) / d.length); }; } catch { p.lire = () => .05; }
    p.tic = setInterval(() => {
      const s = (performance.now() - p.debut) / 1000, v = p.lire(); p.mesures.push(v); chrono.textContent = minutes(s);
      const i = h('i'); i.style.height = `${Math.min(100, 10 + v * 420)}%`; vive.append(i); while (vive.children.length > 60) vive.firstChild.remove();
    }, 90);
  }
  async function finir(garder) {
    const p = prend; if (!p) return; prend = null; clearInterval(p.tic);
    const duree = p.debut ? (performance.now() - p.debut) / 1000 : 0;
    if (p.rec && p.rec.state !== 'inactive') p.rec.stop();
    const blob = p.fini ? await p.fini : null; p.flux?.getTracks().forEach((t) => t.stop()); p.ctx?.close().catch(() => {}); p.veille?.release().catch(() => {});
    if (!prend) { prise.hidden = true; el.classList.remove('prend'); bouton(); }
    if (!garder || !vivant) return;
    if (duree < 1 || !blob?.size) { dire('Trop court. Parlez un peu plus longtemps.'); return; }
    joindre(blob, { nature: 'voix', duree: Math.max(1, Math.round(duree)), onde: onde(p.mesures) });
  }
  /** Le bouton dit ce qu'il fera : parler quand il n'y a rien d'écrit, envoyer sinon. */
  function bouton() {
    const quoi = prend || edite || texte.value.trim() ? 'envoi' : 'micro';
    envoi.classList.toggle('pret', quoi === 'envoi'); if (envoi.dataset.quoi === quoi) return;
    envoi.dataset.quoi = quoi; envoi.replaceChildren(trait(quoi)); envoi.setAttribute('aria-label', quoi === 'envoi' ? 'Envoyer' : 'Enregistrer un vocal');
  }

  // --- photos et fichiers
  const CHOIX_FICHIER = '.pdf,.docx,.xlsx,.pptx,image/jpeg,image/png,image/webp', COTE_MAX = 1600, LOURD = 200 * 1024 * 1024;
  const fPhoto = h('input', { type: 'file', accept: 'image/*,video/*', multiple: true, hidden: true }), fFichier = h('input', { type: 'file', accept: CHOIX_FICHIER, hidden: true });
  /** Le téléphone allège la photo, et le lieu où elle a été prise disparaît avec. */
  async function alleger(f) {
    const im = await createImageBitmap(f, { imageOrientation: 'from-image' }), k = Math.min(1, COTE_MAX / Math.max(im.width, im.height)), c = Object.assign(h('canvas'), { width: Math.max(1, Math.round(im.width * k)), height: Math.max(1, Math.round(im.height * k)) }), g = c.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(im, 0, 0, c.width, c.height); im.close?.();
    return { blob: await new Promise((ok, non) => { c.toBlob((b) => (b ? ok(b) : non(new Error('photo'))), 'image/jpeg', .8); }), l: c.width, h: c.height };
  }
  async function envoyerFichiers(l) {
    for (const f of [...l].slice(0, 10)) {
      if (f.type.startsWith('image/') && !/svg/.test(f.type)) { try { const { blob, ...t } = await alleger(f); joindre(blob, { nature: 'photo', ...t }); } catch { dire('Cette photo ne s’ouvre pas. Essayez-en une autre.'); } }
      else if (f.type.startsWith('video/')) {
        if (f.size > LOURD) { dire('Cette vidéo est trop lourde. 200 Mo au plus.'); continue; }
        try { const { mesurer, sansLieu } = await import('./video.js'), b = await sansLieu(f), u = URL.createObjectURL(b), t = await mesurer(u); URL.revokeObjectURL(u); joindre(b, { nature: 'video', ...t }); } catch { dire('Cette vidéo ne s’ouvre pas. Essayez-en une autre.'); }
      } else if (!/\.(pdf|docx|xlsx|pptx)$/i.test(f.name)) dire('Envoyez un PDF, un Word, un Excel, un PowerPoint ou une image.');
      else if (f.size > LOURD) dire('Ce fichier est trop lourd. 200 Mo au plus.');
      else joindre(f, { nature: 'document', nom: f.name.slice(0, 120) });
    }
  }
  for (const f of [fPhoto, fFichier]) f.addEventListener('change', () => { const l = [...f.files]; f.value = ''; envoyerFichiers(l); });
  ajout.append(...[['photo', 'Photo, vidéo', fPhoto], ['fichier', 'Fichier', fFichier]].map(([t, n, f]) => h('button', { type: 'button', onclick: () => f.click() }, h('i', {}, trait(t)), n)), fPhoto, fFichier);
  function ouvrirAjout(oui) { if (oui && panneau) ouvrirPano(false); ajout.hidden = !oui; plus.setAttribute('aria-expanded', String(oui)); if (oui) { texte.blur(); ajout.querySelector('button').focus({ preventScroll: true }); } }

  /** Vide le champ, et ce qui était au-dessus. */
  function poser(t) { texte.value = t; memoire.ecrire('brouillon', t); ajuster(); dessus(); idees.hidden = true; }
  function dessus() {
    const m = edite ?? cite; sur.hidden = !m;
    sur.replaceChildren(...(m ? [h('div', {}, h('b', {}, edite ? 'Modifier' : m.de === moi ? 'Vous' : autre), h('span', {}, enBref(m))), h('button', { type: 'button', 'aria-label': 'Annuler', onclick: () => { const e = edite; edite = cite = null; if (e) poser(''); else dessus(); texte.focus(); } }, trait('non'))] : []));
  }
  function ajuster() { texte.style.height = 'auto'; texte.style.height = `${Math.min(texte.scrollHeight, 132)}px`; bouton(); }

  // --- toucher un message : appui long, glisser pour répondre, deux touches pour un cœur
  function toucher(b, id) {
    let t, x0, y0, dx = 0, tenu = false, dernier = 0, dedans = null, avaler = false;
    const fin = () => { clearTimeout(t); b.classList.remove('tenu'); if (dx > 56) { repondre(trouver(id)); vibrer(10); } b.style.transform = ''; dx = 0; };
    b.addEventListener('pointerdown', (e) => { dedans = e.target.closest('button,a,input'); if ((dedans && !dedans.matches('.cv-photo,.cv-papier,.cv-sticker')) || e.button) { x0 = null; return; } x0 = e.clientX; y0 = e.clientY; tenu = false; if (e.pointerType !== 'mouse') t = setTimeout(() => { tenu = true; b.classList.add('tenu'); vibrer(14); menu(id, b); }, 380); });
    b.addEventListener('pointermove', (e) => { if (x0 == null || e.pointerType === 'mouse') return; const a = e.clientX - x0, v = Math.abs(e.clientY - y0); if (Math.abs(a) > 8 || v > 8) clearTimeout(t); if (a > 10 && v < 26 && !tenu) { dx = Math.min(a * .7, 84); b.style.transform = `translateX(${dx}px)`; } });
    b.addEventListener('pointerup', (e) => {
      const court = x0 != null && !tenu && dx < 8 && Math.abs(e.clientX - x0) < 8 && Math.abs(e.clientY - y0) < 8; avaler = Boolean(dedans) && (tenu || dx > 8); setTimeout(() => { avaler = false; }, 80); fin(); x0 = null; if (!court || dedans) return;
      if (Date.now() - dernier < 320) { dernier = 0; const m = trouver(id); reagir(id, m?.reactions?.[moi] === '❤️' ? null : '❤️'); } else { dernier = Date.now(); const m = trouver(id); if (m && !m.piece && seuls(m.texte)) pleuvoir(graphemes(m.texte.replace(/\s/g, '')), 14); }
    });
    b.addEventListener('click', (e) => { if (avaler) { avaler = false; e.preventDefault(); e.stopPropagation(); } }, true);
    b.addEventListener('pointercancel', () => { dx = 0; fin(); x0 = null; });
    b.addEventListener('contextmenu', (e) => { if (e.target.closest('a')) return; e.preventDefault(); if (!tenu) menu(id, b); });
    b.addEventListener('keydown', (e) => { if (e.target === b && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); menu(id, b); } });
  }
  function repondre(m) { if (!m || m.supprime) return; const e = edite; edite = null; if (e) poser(''); cite = m; dessus(); texte.focus(); }
  async function reagir(id, emoji) { vibrer(10); const m = trouver(id); if (!m) return; const { [moi]: _avant, ...reste } = m.reactions ?? {}; remplacer({ ...m, reactions: emoji ? { ...reste, [moi]: emoji } : reste }); try { remplacer(await api('PUT', '/reaction', { id, emoji })); } catch (e) { remplacer(m); dire(e.message); } }

  /** Une fenêtre par-dessus la conversation. Échap ou toucher à côté la ferme, et le clavier revient où il était. */
  function fenetre(nom, classe, retour, ...contenu) {
    const z = h('div', { class: classe, role: 'dialog', 'aria-modal': 'true', 'aria-label': nom }, contenu);
    const fermer = () => { z.remove(); z.auDepart?.(); for (const x of [fil, tete, pied]) x.inert = false; if (retour?.isConnected) retour.focus({ preventScroll: true }); };
    // Le doigt qui a ouvert la fenêtre se relève dedans : ce relâchement-là ne choisit rien et ne ferme rien.
    let pose = null;
    z.addEventListener('pointerdown', (e) => { pose = e.target; }, true);
    z.addEventListener('click', (e) => { if (e.detail && !pose) { e.preventDefault(); e.stopPropagation(); } }, true);
    z.addEventListener('click', (e) => { if (e.target === z && pose === z) fermer(); });
    z.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); fermer(); } });
    for (const x of [fil, tete, pied]) x.inert = true;
    el.append(z); z.querySelector('button')?.focus({ preventScroll: true }); fermer.el = z;
    return fermer;
  }
  function menu(id, b) {
    const m = trouver(id); if (!m || m.supprime || el.querySelector('.cv-menu')) return;
    let fermer; const un = (t, f, c) => h('button', { type: 'button', class: c, onclick: (e) => { if (f(e) !== false) fermer(); } }, t), actuel = m.reactions?.[moi];
    const faire = (chemin, corpsR, mot) => { api('PUT', chemin, { id, ...corpsR }).then((r) => { remplacer(r); if (mot) dire(mot); }, (e) => dire(e.message)); };
    fermer = fenetre('Ce message', 'cv-menu', b,
      h('div', { class: 'cv-rs' }, REACTIONS.map((r) => h('button', { type: 'button', 'aria-label': `Réagir ${r}`, 'aria-pressed': String(actuel === r), onclick: () => { fermer(); reagir(id, actuel === r ? null : r); } }, r)), h('button', { type: 'button', class: 'cv-autre', 'aria-label': 'Choisir un autre emoji', onclick: () => { fermer(); pourQui = id; ouvrirPano(true); } }, '+')),
      (m.piece?.nature === 'sticker' || (m.piece?.nature === 'banque' && m.piece.genre !== 'clips' && !calme())) && objets.get(m.id.slice(25))?.url ? h('img', { class: 'cv-ap-s', src: objets.get(m.id.slice(25)).url, alt: 'Le sticker' }) : h('div', { class: 'cv-ap' }, enBref(m)),
      h('div', { class: 'cv-ac' },
        un('Répondre', () => { fermer(); repondre(m); return false; }),
        m.piece ? null : un('Copier', () => { navigator.clipboard?.writeText(m.texte).then(() => dire('Copié.'), () => dire('La copie a été refusée.')); }),
        m.piece?.nature === 'sticker' && !miens?.some((x) => x.id === m.piece.sticker) ? un('Ajouter à mes stickers', () => { api('PUT', '/stickers/garder', { id }).then((r) => { miens = Object.assign(r.stickers, { le: Date.now() }); dire('Ajouté à vos stickers.'); }, (e) => dire(e.message)); }) : null,
        m.piece?.nature === 'banque' && m.de !== moi && cleBanque ? un('Signaler', async () => { try { await (await import('./banque.js')).signaler(cleBanque, m.piece); dire('Signalé à KLIPY. Merci.'); } catch { dire('Le signalement n’est pas parti. Réessayez.'); } }) : null,
        un(m.garde ? 'Ne plus garder' : 'Garder', () => faire('/garder', { garde: !m.garde }, m.garde ? 'Retiré.' : 'Gardé, pour vous seul.')),
        m.de === moi && !m.piece ? un('Modifier', () => { fermer(); cite = null; edite = m; texte.value = m.texte; ajuster(); dessus(); texte.focus(); return false; }) : null,
        m.de === moi ? un('Supprimer', (e) => { const x = e.currentTarget; if (x.dataset.sur) { faire('/supprimer', {}, 'Supprimé pour vous deux.'); return true; } x.dataset.sur = '1'; x.textContent = 'Supprimer pour vous deux ?'; return false; }, 'non') : null));
  }

  // --- l'ambiance : sur cet appareil seulement
  const decor = h('div', { class: 'cv-monde', 'aria-hidden': 'true' });
  el.prepend(decor);
  function vetir() {
    const a = memoire.lire('ambiance'), m = Object.hasOwn(MONDES, a) ? MONDES[a] : null, p = a === 'photo' ? memoire.lire('photo') : null;
    el.classList.toggle('monde', Boolean(m)); el.classList.toggle('fond2', Boolean(p)); el.classList.toggle('clair', clair && !m);
    ['--moi', '--lui', '--fond'].forEach((v, i) => { if (m) el.style.setProperty(v, i ? m[i + 2] : `linear-gradient(135deg, ${m[1]}, ${m[2]})`); else el.style.removeProperty(v); });
    decor.style.backgroundImage = m ? `url("/mondes/${a}.webp")` : '';
    el.style.backgroundImage = p ? `url("${p}")` : '';
  }
  async function maPhoto(f) {
    try {
      const im = await createImageBitmap(f), k = Math.min(1, 1200 / Math.max(im.width, im.height)), c = Object.assign(h('canvas'), { width: Math.round(im.width * k), height: Math.round(im.height * k) });
      c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
      const d = c.toDataURL('image/jpeg', .72); memoire.ecrire('photo', d); memoire.ecrire('ambiance', 'photo'); vetir();
      if (memoire.lire('photo') !== d) { el.classList.add('fond2'); el.style.backgroundImage = `url("${d}")`; dire('La photo est trop lourde pour être gardée. Elle reste jusqu’à la fermeture.'); }
    } catch { dire('Cette photo ne s’ouvre pas. Essayez-en une autre.'); }
  }
  function ambiances() {
    const a = memoire.lire('ambiance'), ici = a === 'photo' || Object.hasOwn(MONDES, a) ? a : ''; let fermer;
    const photo = h('input', { type: 'file', accept: 'image/*', hidden: true, onchange: (e) => { const f = e.target.files[0]; fermer(); if (f) maPhoto(f); } });
    const choix = (id, nom, vue, geste) => h('button', { type: 'button', 'aria-pressed': String(ici === id), onclick: geste }, vue, nom);
    const prendre = (id) => () => { memoire.ecrire('ambiance', id); memoire.oublier('photo'); vetir(); vibrer(10); fermer(); if (id && !calme()) decor.animate([{ opacity: 0, transform: 'scale(1.06)' }, { opacity: 1, transform: 'none' }], { duration: 900, easing: 'cubic-bezier(.16,1,.3,1)' }); };
    fermer = fenetre('Choisissez votre monde', 'cv-menu bas-m', tete.querySelector('.cv-rond'), h('div', { class: 'cv-amb' }, h('h2', {}, 'Choisissez votre monde.'), h('p', {}, `${autre} garde le sien.`), h('div', {},
      Object.entries(MONDES).map(([id, [nom]]) => choix(id, nom, h('img', { src: `/mondes/${id}-petit.webp`, alt: '', width: '240', height: '427', loading: 'lazy', decoding: 'async' }), prendre(id))),
      choix('', clair ? 'Clair' : 'Noir', h('i', { class: 'uni' }), prendre('')), choix('photo', 'Votre photo', h('i', {}, trait('photo')), () => photo.click())), photo));
  }

  // --- les emojis
  const noter = (e) => { recents = [e, ...recents.filter((x) => x !== e)].slice(0, RECENTS); memoire.ecrire('recents', recents); };
  function choisir(e) {
    noter(e); vibrer(6);
    if (pourQui) { const id = pourQui; ouvrirPano(false); reagir(id, e); return; }
    const a = texte.selectionStart ?? texte.value.length, b = texte.selectionEnd ?? a;
    texte.value = texte.value.slice(0, a) + e + texte.value.slice(b); texte.selectionStart = texte.selectionEnd = a + e.length; memoire.ecrire('brouillon', texte.value); ajuster();
  }
  async function ouvrirPano(oui) {
    panneau = oui; if (!oui) pourQui = null;
    sourire.setAttribute('aria-expanded', String(oui)); pano.hidden = !oui; if (!oui) return;
    ouvrirAjout(false); texte.blur(); idees.hidden = true;
    if (!pano.firstChild) {
      pano.append(h('p', { class: 'cv-vide' }, 'Les emojis arrivent…'));
      try { const { EMOJIS } = await import('./emojis.js'); pano.emojis = h('div', { class: 'cv-casier' }, remplir(EMOJIS)); pano.replaceChildren(onglets, pano.emojis, casier, tendances, fSticker); } catch { pano.replaceChildren(); ouvrirPano(false); dire('Les emojis n’arrivent pas. Réessayez dans un instant.'); return; }
    }
    onglets.hidden = Boolean(pourQui); montrerOnglet(pourQui ? 'emojis' : onglet); descendre(true); demanderBanque();
  }
  // --- les stickers
  let miens = null, onglet = memoire.lire('onglet') ?? 'emojis', tri = false, cleBanque = null, cleDemandee = false, servis = {}, banque = null;
  const fSticker = h('input', { type: 'file', accept: 'image/*', hidden: true }), casier = h('div', { class: 'cv-casier', hidden: true }), tendances = h('div', { class: 'cv-casier', hidden: true });
  const onglets = h('div', { class: 'cv-onglets', role: 'group', 'aria-label': 'Que voulez-vous envoyer ?' }, [['emojis', 'Emojis'], ['stickers', 'Stickers'], ['banque', 'Tendances']].map(([k, n]) => h('button', { type: 'button', 'data-k': k, hidden: k === 'banque', onclick: () => { memoire.ecrire('onglet', k); montrerOnglet(k); } }, n)));
  /** L'onglet de la banque n'apparaît que si sa clé est en place. */
  const lireBanque = async () => { const r = await api('GET', '/banque'); cleBanque = r.cle; servis = r.connus; };
  async function demanderBanque() {
    if (cleBanque) return;
    try { await lireBanque(); } catch { return; }
    if (cleBanque) { onglets.lastChild.hidden = false; if (onglet === 'banque' && panneau && !pourQui) montrerOnglet('banque'); }
  }
  async function ouvrirBanque() {
    try { banque ??= (await import('./banque.js')).creerBanque({ cle: cleBanque, connus: () => servis, figer, choisir: (x) => { vibrer(8); ouvrirPano(false); ajouter({ envoi: crypto.randomUUID(), texte: '', le: new Date().toISOString(), piece: { nature: 'banque', ...x }, ...(cite ? { cite: cite.id } : {}) }); } }); } catch { dire('La banque n’arrive pas. Réessayez dans un instant.'); return; }
    if (!tendances.firstChild) tendances.append(...banque.contenu); banque.ouvrir();
  }
  function montrerOnglet(voulu) {
    const k = voulu === 'banque' && !cleBanque ? 'emojis' : voulu;
    if (!pourQui) onglet = voulu;
    for (const b of onglets.children) b.setAttribute('aria-pressed', String(b.dataset.k === k));
    pano.classList.toggle('haut', k === 'banque'); casier.hidden = k !== 'stickers'; tendances.hidden = k !== 'banque'; pano.emojis.hidden = k !== 'emojis'; tri = false;
    if (k === 'stickers') relireCasier(); else if (k === 'banque') ouvrirBanque(); else pano.montrer('top');
  }
  /** Si la liste est déjà sous les yeux, rien ne change de place sous le doigt : seules les adresses se renouvellent. */
  async function lireMiens() {
    const { stickers } = await api('GET', '/stickers'), vus = panneau && onglet === 'stickers' && miens?.length === stickers.length ? miens : null, neufs = new Map(stickers.map((x) => [x.id, x]));
    miens = Object.assign(vus?.every((x) => neufs.has(x.id)) ? vus.map((x) => ({ ...neufs.get(x.id), prefere: x.prefere })) : stickers, { le: Date.now() });
  }
  async function relireCasier() {
    dessinerCasier(); if (miens && Date.now() - miens.le < LIEN_MS) return;
    try { await lireMiens(); dessinerCasier(); } catch (e) { if (!miens) casier.replaceChildren(h('p', { class: 'cv-vide' }, e.statut ? e.message : 'Vos stickers arrivent avec le réseau.')); }
  }
  function dessinerCasier() {
    const creer = h('button', { type: 'button', class: 'cv-creer', onclick: () => { import('./stickers.js').then((x) => x.preparer(), () => {}); fSticker.click(); } }, trait('plus'), 'Créer');
    const un = (x, i) => h('button', { type: 'button', class: 'cv-st', 'aria-label': tri ? `Enlever le sticker ${i + 1}` : `Envoyer le sticker ${i + 1}`, onclick: () => (tri ? enlever(x) : (vibrer(8), ouvrirPano(false), reprendreSticker(x))) }, h('img', { src: x.url, alt: '', loading: 'lazy', decoding: 'async', draggable: 'false' }), tri ? h('i', { 'aria-hidden': 'true' }, trait('non')) : null);
    const l = miens ?? [], aimes = l.filter((x) => x.prefere);
    casier.classList.toggle('tri', tri);
    casier.replaceChildren(h('div', { class: 'cv-t' }, h('span', {}, aimes.length ? 'Les plus utilisés' : l.length || !miens ? 'Mes stickers' : 'Votre premier sticker'), miens?.length ? h('button', { type: 'button', onclick: () => { tri = !tri; dessinerCasier(); casier.querySelector('.cv-t button')?.focus(); } }, tri ? 'Terminé' : 'Enlever') : null),
      h('div', { class: 'cv-sts' }, creer, aimes.map(un), aimes.length && aimes.length < l.length ? h('p', { class: 'cv-t' }, 'Tous les autres') : null, l.slice(aimes.length).map((x, i) => un(x, i + aimes.length))), miens && !miens.length ? h('p', { class: 'cv-vide' }, 'Choisissez une photo : le fond s’enlève tout seul.') : '');
  }
  async function enlever(x) { const avant = miens; miens = Object.assign(miens.filter((y) => y !== x), { le: miens.le }); if (!miens.length) tri = false; dessinerCasier(); try { await api('PUT', '/stickers/retirer', { sticker: x.id }); } catch (e) { miens = avant; dessinerCasier(); dire(e.message); } }
  async function fabriquer(f) {
    if (el.querySelector('.cv-menu')) return;
    let atelier, fermer;
    try {
      const { creerAtelier } = await import('./stickers.js');
      atelier = await creerAtelier(f, { dire, calme, vibrer, partir: () => fermer(), fini: (blob, t) => { fermer(); if (panneau) ouvrirPano(false); joindre(blob, { nature: 'sticker', ...t }); } });
    } catch { dire('Cette photo ne s’ouvre pas. Essayez-en une autre.'); return; }
    fermer = fenetre('Créer un sticker', 'cv-menu cv-atelier', sourire, atelier.contenu); fermer.el.auDepart = atelier.arreter;
  }
  /** Un sujet copié depuis Photos arrive déjà sans son fond : c'est un sticker. Une capture d'écran reste une photo. */
  async function coller(f) {
    let sans = false;
    try { const im = await createImageBitmap(f), c = Object.assign(h('canvas'), { width: 64, height: 64 }), g = c.getContext('2d'); g.drawImage(im, 0, 0, 64, 64); im.close?.(); sans = (await import('./stickers.js')).decoupee(g.getImageData(0, 0, 64, 64).data); } catch { /* une photo, alors */ }
    if (sans) fabriquer(f); else envoyerFichiers([f]);
  }
  fSticker.addEventListener('change', () => { const [f] = fSticker.files; fSticker.value = ''; if (f) fabriquer(f); });
  function remplir(tousE) {
    const zone = h('div', { class: 'cv-defile', tabindex: '-1' }), q = h('input', { type: 'search', placeholder: 'Chercher : mdr, café, stress…', 'aria-label': 'Chercher un emoji', autocomplete: 'off' });
    const nomDe = new Map(Object.values(tousE).flat().map(([e, m]) => [e, m.split(' ').slice(0, 4).join(' ')])), grille = (l) => h('div', { class: 'cv-emos' }, l.filter(peint).map((e) => h('button', { type: 'button', 'data-e': e, 'aria-label': `${e} ${nomDe.get(e) ?? ''}`.trim() }, e))), titre = (t) => h('p', { class: 'cv-t' }, t);
    const rayons = h('div', { class: 'cv-rayons' }, [['top', ['🕘', 'Les plus utilisés']], ...Object.entries(RAYONS)].map(([k, [e, n]]) => h('button', { type: 'button', 'data-k': k, 'aria-label': n, onclick: () => pano.montrer(k) }, e)));
    pano.montrer = (k) => { q.value = ''; for (const b of rayons.children) b.setAttribute('aria-pressed', String(b.dataset.k === k)); zone.scrollTop = 0; zone.replaceChildren(...(k === 'top' ? [...(recents.length ? [titre('Récents'), grille(recents)] : []), titre('Les plus utilisés'), grille(TOP), titre('Visages'), grille(tousE[0].map(([e]) => e))] : [titre(RAYONS[k][1]), grille(tousE[k].map(([e]) => e))])); };
    q.addEventListener('input', () => { if (!q.value.trim()) return pano.montrer('top'); const l = chercherEmojis(tousE, q.value); return zone.replaceChildren(l.length ? grille(l) : titre('Aucun emoji avec ce mot.')); });
    q.addEventListener('keydown', (e) => { if (e.key === 'Enter') e.preventDefault(); });
    zone.addEventListener('click', (e) => { const b = e.target.closest('[data-e]'); if (b) choisir(b.dataset.e); });
    return [q, zone, rayons];
  }
  function suggerer() {
    const l = suggestions(texte.value).filter(peint); idees.hidden = !l.length || panneau;
    idees.replaceChildren(...l.map((e) => h('button', { type: 'button', 'aria-label': `Ajouter ${e}`, onclick: () => { noter(e); texte.value = `${texte.value.trim()} ${e}`; memoire.ecrire('brouillon', texte.value); ajuster(); suggerer(); texte.focus(); } }, e)));
  }

  // --- les écoutes
  function fermerRecherche() { champCherche.hidden = true; champCherche.value = ''; cherche = ''; loupe.setAttribute('aria-expanded', 'false'); dessiner(false); descendre(); }
  loupe.addEventListener('click', () => { if (!champCherche.hidden) { fermerRecherche(); return; } champCherche.hidden = false; loupe.setAttribute('aria-expanded', 'true'); champCherche.focus(); });
  champCherche.addEventListener('input', () => { cherche = sansAccent(champCherche.value.trim()); dessiner(false); });
  sourire.addEventListener('click', () => { const o = !panneau; ouvrirPano(o); if (!o) texte.focus(); });
  plus.addEventListener('click', () => ouvrirAjout(ajout.hidden));
  texte.addEventListener('focus', () => { if (panneau) ouvrirPano(false); if (!ajout.hidden) ouvrirAjout(false); });
  texte.addEventListener('input', () => { geste = Date.now(); if (!edite) memoire.ecrire('brouillon', texte.value); ajuster(); suggerer(); if (texte.value.trim() && Date.now() - dernierEcrit > ECRIT_TOUS_LES_MS) { dernierEcrit = Date.now(); api('PUT', '/ecrit', {}).catch(() => {}); } });
  // Sur un téléphone, « Entrée » va à la ligne, comme partout. Avec un vrai clavier, elle envoie.
  texte.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && matchMedia('(pointer: fine)').matches) { e.preventDefault(); envoyer(); } });
  envoi.addEventListener('pointerdown', (e) => {
    e.preventDefault(); if (e.button || prend || envoi.dataset.quoi !== 'micro') return; // preventDefault : le clavier reste ouvert
    appui = { t: Date.now(), x: e.clientX }; ignorer = true; envoi.setPointerCapture?.(e.pointerId); commencer();
  });
  envoi.addEventListener('pointermove', (e) => { if (appui && prend?.debut && e.clientX - appui.x < -90) { appui = null; vibrer(20); finir(false); } });
  envoi.addEventListener('pointerup', () => { if (appui && prend?.debut && Date.now() - appui.t > 600) finir(true); appui = null; setTimeout(() => { ignorer = false; }, 60); });
  envoi.addEventListener('pointercancel', () => { appui = null; ignorer = false; });
  envoi.addEventListener('contextmenu', (e) => e.preventDefault());
  envoi.addEventListener('click', () => { if (ignorer) { ignorer = false; return; } if (prend) finir(true); else if (envoi.dataset.quoi === 'envoi') envoyer(); else commencer(); });
  pied.addEventListener('submit', (e) => { e.preventDefault(); envoyer(); });
  texte.addEventListener('paste', (e) => { const l = [...(e.clipboardData?.files ?? [])]; if (l.length) { e.preventDefault(); if (l.length === 1 && /^image\/(png|webp)$/.test(l[0].type)) coller(l[0]); else envoyerFichiers(l); } });
  el.addEventListener('dragover', (e) => { if (e.dataTransfer?.types.includes('Files')) e.preventDefault(); });
  el.addEventListener('drop', (e) => { if (e.dataTransfer?.files.length) { e.preventDefault(); envoyerFichiers(e.dataTransfer.files); } });
  fil.addEventListener('wheel', () => { colle = 0; }, { passive: true });
  fil.addEventListener('pointerdown', () => { geste = Date.now(); colle = 0; if (panneau) ouvrirPano(false); if (!ajout.hidden) ouvrirAjout(false); });
  const taille = new ResizeObserver(() => { const bas = enBas(); fil.style.paddingTop = `${tete.offsetHeight + 6}px`; fil.style.paddingBottom = `${pied.offsetHeight + 8}px`; if (bas) descendre(); });
  taille.observe(tete); taille.observe(pied); taille.observe(el);
  const vue = plein ? window.visualViewport : null, suivreClavier = () => { el.style.height = `${vue.height}px`; el.style.transform = vue.offsetTop ? `translateY(${vue.offsetTop}px)` : ''; el.classList.toggle('clavier', innerHeight - vue.height > 120); };
  vue?.addEventListener('resize', suivreClavier); vue?.addEventListener('scroll', suivreClavier);
  document.addEventListener('visibilitychange', revenir); addEventListener('online', revenir); addEventListener('focus', regarder); addEventListener('resize', regarder);
  addEventListener('scroll', regarder, { capture: true, passive: true }); // le fil, ou la page autour de lui

  texte.value = memoire.lire('brouillon') ?? ''; vetir(); dessiner(false);
  requestAnimationFrame(() => { ajuster(); descendre(); if (depart) arriverLire(); regarder(); });
  minuteur = setTimeout(relire, depart ? 400 : 0);
  return { el, arreter() { vivant = false; finir(false); taireClip(); son.pause(); son.removeAttribute('src'); voyant.disconnect(); for (const b of blobs.values()) URL.revokeObjectURL(b.url); clearTimeout(minuteur); clearTimeout(regard); removeEventListener('focus', regarder); removeEventListener('resize', regarder); removeEventListener('scroll', regarder, { capture: true }); taille.disconnect(); vue?.removeEventListener('resize', suivreClavier); vue?.removeEventListener('scroll', suivreClavier); document.removeEventListener('visibilitychange', revenir); removeEventListener('online', revenir); } };
}
