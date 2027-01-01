// La conversation. Le même fichier dans les Coulisses et dans l'administration (un test refuse qu'ils diffèrent) : ce que
// l'un voit, l'autre le voit. Il ne connaît ni l'adresse du serveur ni la page : on lui donne `api`, `dire` et une mémoire.
//
// Un message écrit ne se perd jamais : il attend dans la mémoire du téléphone, et part dès que le réseau revient, une seule fois.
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
  return [...recus, ...attente.filter((a) => !arrives.has(a.envoi)).map((a) => ({ id: `attente-${a.envoi}`, de: moi, texte: a.texte, le: a.le, attend: true, ...(a.cite ? { cite: a.cite } : {}) }))];
};
const TZ = 'Europe/Paris', cleJour = new Intl.DateTimeFormat('en-CA', { timeZone: TZ }), enJour = new Intl.DateTimeFormat('fr-FR', { timeZone: TZ, weekday: 'long', day: 'numeric', month: 'long' }), enHeure = new Intl.DateTimeFormat('fr-FR', { timeZone: TZ, hour: 'numeric', minute: '2-digit', hourCycle: 'h23' });
export const heureDe = (iso) => { const p = Object.fromEntries(enHeure.formatToParts(new Date(iso)).map((x) => [x.type, x.value])); return `${Number(p.hour)}\u00a0h${p.minute === '00' ? '' : `\u00a0${p.minute}`}`; };
export function jourDe(iso, maintenant = new Date()) {
  const n = Math.round((Date.parse(cleJour.format(maintenant)) - Date.parse(cleJour.format(new Date(iso)))) / 86_400_000);
  const t = enJour.format(new Date(iso)).replace(/ 1 /, ' 1er ');
  return n <= 0 ? 'Aujourd’hui' : n === 1 ? 'Hier' : t[0].toLocaleUpperCase('fr') + t.slice(1);
}

// ------------------------------------------------------------------------------------------ l'écran

const SVG = 'http://www.w3.org/2000/svg';
const TRAITS = { envoi: 'M12 20V5M5.5 11 12 4.5 18.5 11', sourire: 'M12 3a9 9 0 1 0 .01 0M8 14.5q4 4.5 8 0M9 9.5v.01M15 9.5v.01', loupe: 'M10.5 4a6.5 6.5 0 1 0 .01 0M15.5 15.5l5 5', non: 'M6 6l12 12M18 6 6 18', photo: 'M7 5h10a4 4 0 0 1 4 4v7a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V9a4 4 0 0 1 4-4zM12 9a3.5 3.5 0 1 0 .01 0' };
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

/**
 * `moi` : 'candidat' ou 'equipe'. `autre` : le prénom de l'autre. `api(methode, chemin, corps)` : les adresses du module `messages`.
 * `plein` : occupe tout l'écran, et suit le clavier du téléphone. Rend l'élément, et de quoi l'arrêter.
 */
export function creerConversation({ moi, autre, sous = '', api, dire, memoire, depart, plein = false, clair = false, lus = () => {} }) {
  let recus = depart?.messages ?? [], repere = depart?.repere ?? -1, vu = depart?.vu ?? null, ecrit = false;
  let attente = memoire.lire('attente') ?? [], recents = memoire.lire('recents') ?? [], refus = null;
  let cite = null, edite = null, pourQui = null, cherche = '', vivant = true, minuteur, geste = Date.now(), dernierEcrit = 0, panneau = false, part = false, coupe = false;
  const connus = new Set(recus.map((m) => m.id)), lignes = new Map();

  // --- la charpente
  const fil = h('div', { class: 'cv-fil', role: 'log', 'aria-label': `Messages avec ${autre}`, tabindex: '0' });
  const etat = h('span', { role: 'status' }, sous), champCherche = h('input', { class: 'cv-cherche', type: 'search', placeholder: 'Chercher un mot', 'aria-label': 'Chercher un mot', autocomplete: 'off', hidden: true });
  const loupe = h('button', { type: 'button', 'aria-label': 'Chercher dans la conversation', 'aria-expanded': 'false' }, trait('loupe'));
  const tete = h('header', { class: 'cv-tete' }, h('div', {}, h('button', { type: 'button', class: 'cv-rond', 'aria-label': 'Changer l’ambiance', onclick: () => ambiances() }, graphemes(autre || '·')[0].toLocaleUpperCase('fr')), h('div', { class: 'cv-nom' }, h(plein ? 'h1' : 'h3', { tabindex: '-1' }, autre), etat), loupe), champCherche);
  const texte = h('textarea', { rows: '1', placeholder: `Écrire à ${autre}`, 'aria-label': `Écrire à ${autre}`, maxlength: '4000' });
  const sourire = h('button', { type: 'button', 'aria-label': 'Emojis', 'aria-expanded': 'false' }, trait('sourire')), envoi = h('button', { type: 'submit', class: 'cv-envoi', 'aria-label': 'Envoyer' }, trait('envoi'));
  const sur = h('div', { class: 'cv-sur', hidden: true }), idees = h('div', { class: 'cv-idees', hidden: true }), pano = h('div', { class: 'cv-pano', hidden: true }), pluie = h('div', { class: 'cv-pluie', 'aria-hidden': 'true' });
  const pied = h('form', { class: 'cv-pied' }, idees, h('div', { class: 'cv-saisie' }, h('div', { class: 'cv-boite' }, sur, h('div', {}, texte, sourire)), envoi), pano);
  const el = h('section', { class: `conv${plein ? ' plein-e' : ''}${clair ? ' clair' : ''}` }, fil, tete, pied, pluie);

  // --- les messages
  const enBas = () => fil.scrollHeight - fil.scrollTop - fil.clientHeight < 140;
  const descendre = (doux) => fil.scrollTo({ top: fil.scrollHeight, behavior: doux && !calme() ? 'smooth' : 'instant' });
  const tous = () => ranger(recus, attente, moi), trouver = (id) => recus.find((m) => m.id === id);
  const resume = (m) => (!m || m.supprime ? 'Message supprimé' : m.texte);

  function corps(m) {
    if (m.supprime) return [h('i', {}, 'Message supprimé')];
    const n = seuls(m.texte); if (n) return [h('div', { class: `cv-gros${n > 2 ? ' g2' : ''}` }, m.texte)];
    if (cherche) { const a = sansAccent(m.texte), i = a.length === m.texte.length ? a.indexOf(cherche) : -1; if (i >= 0) return [m.texte.slice(0, i), h('mark', {}, m.texte.slice(i, i + cherche.length)), m.texte.slice(i + cherche.length)]; }
    return morceaux(m.texte).map((x) => (x.lien ? h('a', { href: x.lien, target: '_blank', rel: 'noopener noreferrer' }, x.texte) : x.texte));
  }
  function ligne(m, avant, apres) {
    const mien = m.de === moi, bout = !apres || apres.de !== m.de || jourDe(apres.le) !== jourDe(m.le), neuf = !avant || avant.de !== m.de, c = m.cite ? trouver(m.cite) : null, rx = Object.values(m.reactions ?? {});
    const echec = m.attend && refus === m.id.slice(8), cle = JSON.stringify([m, bout, neuf, cherche, c && resume(c), echec, jourDe(m.le)]), deja = lignes.get(m.id);
    if (deja?.cle === cle) return deja.el;
    const b = h('div', { class: `cv-b${!m.supprime && seuls(m.texte) ? ' nu' : ''}`, tabindex: '0', role: 'group', 'aria-label': `${mien ? 'Vous' : autre}, ${heureDe(m.le)}` },
      m.cite ? h('button', { type: 'button', class: 'cv-cite', onclick: () => aller(m.cite) }, h('b', {}, c?.de === moi ? 'Vous' : autre), resume(c)) : null,
      corps(m), bout || m.modifie ? h('time', { datetime: m.le }, `${heureDe(m.le)}${m.modifie ? ', modifié' : ''}`) : null, rx.length ? h('span', { class: 'cv-rx', 'aria-label': `Réactions : ${rx.join(' ')}` }, [...new Set(rx)].join('')) : null);
    const e = h('div', { class: `cv-m${mien ? ' moi' : ''}${bout ? ' bout' : ''}${neuf ? ' neuf' : ''}${rx.length ? ' a-rx' : ''}${m.garde ? ' garde' : ''}${m.attend ? ' attend' : ''}` }, b, echec ? h('button', { type: 'button', class: 'cv-refus', onclick: () => reprendre(m) }, 'Pas parti. Touchez pour le reprendre.') : null);
    if (!m.attend && !m.supprime) toucher(b, m.id);
    lignes.set(m.id, { cle, el: e });
    return e;
  }
  const suite = h('div', { class: 'cv-suite' });
  function dessiner(bas = enBas()) {
    const l = cherche ? tous().filter((m) => !m.supprime && sansAccent(m.texte).includes(cherche)) : tous(), voulu = [];
    l.forEach((m, i) => { const j = jourDe(m.le); if (!i || jourDe(l[i - 1].le) !== j) { const k = `jour-${j}`; if (!lignes.has(k)) lignes.set(k, { el: h('div', { class: 'cv-jour' }, j) }); voulu.push(lignes.get(k).el); } voulu.push(ligne(m, l[i - 1], l[i + 1])); });
    if (!l.length) voulu.push(h('p', { class: 'cv-vide' }, cherche ? 'Aucun message avec ce mot.' : `Écrivez à ${autre}. Même juste un emoji.`));
    const fin = l.at(-1);
    suite.replaceChildren(...(ecrit && !cherche ? [h('div', { class: 'cv-ecrit', role: 'img', 'aria-label': `${autre} écrit` }, h('i'), h('i'), h('i'))] : []), ...(fin?.de === moi && !cherche ? [h('div', { class: 'cv-vu' }, fin.attend ? (coupe ? 'Partira avec le réseau' : 'Envoi…') : vu && vu > fin.le ? 'Vu' : 'Envoyé')] : []));
    voulu.push(suite);
    // On ne touche que ce qui change : une page relue toutes les trois secondes ne doit ni clignoter, ni perdre le doigt posé dessus.
    if (voulu.length !== fil.children.length || voulu.some((x, i) => x !== fil.children[i])) fil.replaceChildren(...voulu);
    if (bas && !cherche) descendre(true);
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
    vu = r.vu ?? vu; ecrit = Boolean(r.ecrit);
    if (r.messages) {
      const neufs = r.messages.filter((m) => !connus.has(m.id) && m.de !== moi);
      recus = r.messages; repere = r.repere; for (const m of recus) connus.add(m.id);
      const ids = new Set(recus.map((m) => m.id)); attente = attente.filter((a) => !recus.some((m) => m.de === moi && m.id.endsWith(a.envoi))); memoire.ecrire('attente', attente);
      for (const k of lignes.keys()) if (!ids.has(k) && !k.startsWith('jour-') && !k.startsWith('attente-')) lignes.delete(k);
      if (neufs.length) ecrit = false;
      dessiner(bas); neufs.forEach((m) => arriver(m.id)); if (neufs.length) { vibrer(8); feter(neufs.at(-1).texte); }
      if (r.nouveaux) marquerLu();
    } else if (avant !== JSON.stringify([ecrit, vu])) dessiner(bas);
  }
  const marquerLu = () => { if (!document.hidden) api('PUT', '/lu', {}).then(lus, () => {}); };
  const remplacer = (m) => { recus = recus.map((x) => (x.id === m.id ? m : x)); dessiner(); };
  async function relire() {
    clearTimeout(minuteur);
    if (!vivant) return;
    if (!document.hidden) {
      try { if (attente.length) await partir(); const r = await api('GET', `/direct?repere=${repere}`); if (coupe) { coupe = false; etat.textContent = sous; dessiner(); } recevoir(r); }
      catch (e) { if (!e.statut && !coupe) { coupe = true; etat.textContent = 'Pas de réseau'; dessiner(); } }
    }
    if (vivant) minuteur = setTimeout(relire, Date.now() - geste > CALME_APRES_MS ? RELIRE_CALME_MS : RELIRE_MS);
  }
  const revenir = () => { if (!document.hidden) { geste = Date.now(); relire(); } };

  // --- envoyer
  /** Un à la fois, dans l'ordre. Le serveur reconnaît un envoi déjà reçu : recommencer n'en fait jamais deux. */
  async function partir() {
    if (part) return; part = true;
    try {
      while (attente.length && vivant) {
        const a = attente[0]; if (refus === a.envoi) break;
        let m;
        try { m = await api('POST', '', { texte: a.texte, envoi: a.envoi, ...(a.cite ? { cite: a.cite } : {}) }); }
        catch (e) { if (e.statut >= 400 && e.statut < 500 && e.statut !== 401 && e.statut !== 429) { refus = a.envoi; dire(e.message); dessiner(); break; } throw e; }
        const l = lignes.get(`attente-${a.envoi}`); lignes.delete(`attente-${a.envoi}`);
        attente = attente.filter((x) => x.envoi !== a.envoi); memoire.ecrire('attente', attente); connus.add(m.id);
        if (!trouver(m.id)) recus = [...recus, m];
        if (l) l.el.classList.remove('attend');
        dessiner();
      }
    } finally { part = false; }
  }
  function reprendre(m) { attente = attente.filter((a) => `attente-${a.envoi}` !== m.id); memoire.ecrire('attente', attente); refus = null; texte.value = m.texte; ajuster(); texte.focus(); dessiner(); }
  async function envoyer(t = texte.value.trim()) {
    if (!t) return;
    geste = Date.now();
    if (edite) { const m = edite; edite = null; poser(''); if (t !== m.texte) try { remplacer(await api('PUT', '/modifier', { id: m.id, texte: t })); } catch (e) { dire(e.message); texte.value = t; ajuster(); } return; }
    const a = { envoi: crypto.randomUUID(), texte: t, le: new Date().toISOString(), ...(cite ? { cite: cite.id } : {}) };
    attente.push(a); memoire.ecrire('attente', attente); cite = null; poser(''); vibrer(8);
    if (cherche) fermerRecherche();
    dessiner(true); arriver(`attente-${a.envoi}`); feter(t);
    try { await partir(); } catch { /* il attend : la prochaine lecture le renverra */ }
  }
  /** Vide le champ, et ce qui était au-dessus. */
  function poser(t) { texte.value = t; memoire.ecrire('brouillon', t); ajuster(); dessus(); idees.hidden = true; }
  function dessus() {
    const m = edite ?? cite; sur.hidden = !m;
    sur.replaceChildren(...(m ? [h('div', {}, h('b', {}, edite ? 'Modifier' : m.de === moi ? 'Vous' : autre), h('span', {}, m.texte)), h('button', { type: 'button', 'aria-label': 'Annuler', onclick: () => { const e = edite; edite = cite = null; if (e) poser(''); else dessus(); texte.focus(); } }, trait('non'))] : []));
  }
  function ajuster() { texte.style.height = 'auto'; texte.style.height = `${Math.min(texte.scrollHeight, 132)}px`; envoi.classList.toggle('pret', Boolean(texte.value.trim())); }

  // --- toucher un message : appui long, glisser pour répondre, deux touches pour un cœur
  function toucher(b, id) {
    let t, x0, y0, dx = 0, tenu = false, dernier = 0;
    const fin = () => { clearTimeout(t); b.classList.remove('tenu'); if (dx > 56) { repondre(trouver(id)); vibrer(10); } b.style.transform = ''; dx = 0; };
    b.addEventListener('pointerdown', (e) => { if (e.target.closest('button,a') || e.button) return; x0 = e.clientX; y0 = e.clientY; tenu = false; if (e.pointerType !== 'mouse') t = setTimeout(() => { tenu = true; b.classList.add('tenu'); vibrer(14); menu(id, b); }, 380); });
    b.addEventListener('pointermove', (e) => { if (x0 == null || e.pointerType === 'mouse') return; const a = e.clientX - x0, v = Math.abs(e.clientY - y0); if (Math.abs(a) > 8 || v > 8) clearTimeout(t); if (a > 10 && v < 26 && !tenu) { dx = Math.min(a * .7, 84); b.style.transform = `translateX(${dx}px)`; } });
    b.addEventListener('pointerup', (e) => {
      const court = x0 != null && !tenu && dx < 8 && Math.abs(e.clientX - x0) < 8 && Math.abs(e.clientY - y0) < 8; fin(); x0 = null; if (!court) return;
      if (Date.now() - dernier < 320) { dernier = 0; const m = trouver(id); reagir(id, m?.reactions?.[moi] === '❤️' ? null : '❤️'); } else { dernier = Date.now(); const m = trouver(id); if (m && seuls(m.texte)) pleuvoir(graphemes(m.texte.replace(/\s/g, '')), 14); }
    });
    b.addEventListener('pointercancel', () => { dx = 0; fin(); x0 = null; });
    b.addEventListener('contextmenu', (e) => { if (e.target.closest('a')) return; e.preventDefault(); if (!tenu) menu(id, b); });
    b.addEventListener('keydown', (e) => { if (e.target === b && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); menu(id, b); } });
  }
  function repondre(m) { if (!m || m.supprime) return; const e = edite; edite = null; if (e) poser(''); cite = m; dessus(); texte.focus(); }
  async function reagir(id, emoji) { vibrer(10); const m = trouver(id); if (!m) return; const { [moi]: _avant, ...reste } = m.reactions ?? {}; remplacer({ ...m, reactions: emoji ? { ...reste, [moi]: emoji } : reste }); try { remplacer(await api('PUT', '/reaction', { id, emoji })); } catch (e) { remplacer(m); dire(e.message); } }

  /** Une fenêtre par-dessus la conversation. Échap ou toucher à côté la ferme, et le clavier revient où il était. */
  function fenetre(nom, classe, retour, ...contenu) {
    const z = h('div', { class: classe, role: 'dialog', 'aria-modal': 'true', 'aria-label': nom }, contenu);
    const fermer = () => { z.remove(); for (const x of [fil, tete, pied]) x.inert = false; if (retour?.isConnected) retour.focus({ preventScroll: true }); };
    z.addEventListener('click', (e) => { if (e.target === z) fermer(); });
    z.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); fermer(); } });
    for (const x of [fil, tete, pied]) x.inert = true;
    el.append(z); z.querySelector('button')?.focus({ preventScroll: true });
    return fermer;
  }
  function menu(id, b) {
    const m = trouver(id); if (!m || m.supprime || el.querySelector('.cv-menu')) return;
    let fermer; const un = (t, f, c) => h('button', { type: 'button', class: c, onclick: (e) => { if (f(e) !== false) fermer(); } }, t), actuel = m.reactions?.[moi];
    const faire = (chemin, corpsR, mot) => { api('PUT', chemin, { id, ...corpsR }).then((r) => { remplacer(r); if (mot) dire(mot); }, (e) => dire(e.message)); };
    fermer = fenetre('Ce message', 'cv-menu', b,
      h('div', { class: 'cv-rs' }, REACTIONS.map((r) => h('button', { type: 'button', 'aria-label': `Réagir ${r}`, 'aria-pressed': String(actuel === r), onclick: () => { fermer(); reagir(id, actuel === r ? null : r); } }, r)), h('button', { type: 'button', class: 'cv-autre', 'aria-label': 'Choisir un autre emoji', onclick: () => { fermer(); pourQui = id; ouvrirPano(true); } }, '+')),
      h('div', { class: 'cv-ap' }, m.texte),
      h('div', { class: 'cv-ac' },
        un('Répondre', () => { fermer(); repondre(m); return false; }),
        un('Copier', () => { navigator.clipboard?.writeText(m.texte).then(() => dire('Copié.'), () => dire('La copie a été refusée.')); }),
        un(m.garde ? 'Ne plus garder' : 'Garder', () => faire('/garder', { garde: !m.garde }, m.garde ? 'Retiré.' : 'Gardé, pour vous seul.')),
        m.de === moi ? un('Modifier', () => { fermer(); cite = null; edite = m; texte.value = m.texte; ajuster(); dessus(); texte.focus(); return false; }) : null,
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
    texte.blur(); idees.hidden = true;
    if (!pano.firstChild) {
      pano.append(h('p', { class: 'cv-vide' }, 'Les emojis arrivent…'));
      try { const { EMOJIS } = await import('./emojis.js'); pano.replaceChildren(...remplir(EMOJIS)); } catch { pano.replaceChildren(); ouvrirPano(false); dire('Les emojis n’arrivent pas. Réessayez dans un instant.'); return; }
    }
    pano.montrer('top'); descendre(true);
  }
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
  texte.addEventListener('focus', () => { if (panneau) ouvrirPano(false); });
  texte.addEventListener('input', () => { geste = Date.now(); if (!edite) memoire.ecrire('brouillon', texte.value); ajuster(); suggerer(); if (texte.value.trim() && Date.now() - dernierEcrit > ECRIT_TOUS_LES_MS) { dernierEcrit = Date.now(); api('PUT', '/ecrit', {}).catch(() => {}); } });
  // Sur un téléphone, « Entrée » va à la ligne, comme partout. Avec un vrai clavier, elle envoie.
  texte.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && matchMedia('(pointer: fine)').matches) { e.preventDefault(); envoyer(); } });
  envoi.addEventListener('pointerdown', (e) => e.preventDefault()); // le clavier reste ouvert
  pied.addEventListener('submit', (e) => { e.preventDefault(); envoyer(); });
  fil.addEventListener('pointerdown', () => { geste = Date.now(); if (panneau) ouvrirPano(false); });
  const taille = new ResizeObserver(() => { const bas = enBas(); fil.style.paddingTop = `${tete.offsetHeight + 6}px`; fil.style.paddingBottom = `${pied.offsetHeight + 8}px`; if (bas) descendre(); });
  taille.observe(tete); taille.observe(pied); taille.observe(el);
  const vue = plein ? window.visualViewport : null, suivreClavier = () => { el.style.height = `${vue.height}px`; el.style.transform = vue.offsetTop ? `translateY(${vue.offsetTop}px)` : ''; el.classList.toggle('clavier', innerHeight - vue.height > 120); };
  vue?.addEventListener('resize', suivreClavier); vue?.addEventListener('scroll', suivreClavier);
  document.addEventListener('visibilitychange', revenir); addEventListener('online', revenir);

  texte.value = memoire.lire('brouillon') ?? ''; vetir(); dessiner(false);
  requestAnimationFrame(() => { ajuster(); descendre(); });
  if (depart?.nouveaux) marquerLu();
  minuteur = setTimeout(relire, depart ? 400 : 0);
  return { el, arreter() { vivant = false; clearTimeout(minuteur); taille.disconnect(); vue?.removeEventListener('resize', suivreClavier); vue?.removeEventListener('scroll', suivreClavier); document.removeEventListener('visibilitychange', revenir); removeEventListener('online', revenir); } };
}
