// Le noyau de l'écran : il monte les modules, et les garde séparés. Un module qui échoue laisse une carte calme à sa place ;
// la barre, les autres modules et la session continuent.
import { h } from './dom.js';
import { calme, entrer, memoire, vibrer } from './gestes.js';
import { choisir, ranger } from './registre.js';

const DELAI_MS = 15_000;
const delai = (p, ms) => { let t; return Promise.race([p, new Promise((_, non) => { t = setTimeout(() => non(new Error('trop_long')), ms); })]).finally(() => clearTimeout(t)); };

export function creerNoyau({ scene, barre, nuit = () => {}, api, moi, modules, sortir, deconnecter = sortir, annoncer, signaler = () => {} }) {
  const tous = choisir(modules, moi.modules, (id) => signaler(id, 'contrat')), { toujours, barre: places, plus } = ranger(tous);
  const oreilles = new Map();
  let ici, quitter, tour = 0, avant = '', rang = 0;

  const contexte = (m) => Object.freeze({
    moi: Object.freeze({ prenom: moi.prenom, recherche: moi.recherche, accompagnant: moi.accompagnant }),
    /** Le module n'appelle que ses propres adresses. */
    api: async (methode, chemin = '', corps) => {
      const garde = memoire(`lu:${m.id}`);
      try {
        const r = await api(methode, `/m/${m.id}${chemin}`, corps);
        if (methode === 'GET') garde.ecrire(chemin, r);
        return r;
      } catch (e) {
        if (e.statut === 401) sortir();
        // Sans réseau, une lecture rend ce qu'on avait vu la dernière fois. Aucun module n'a à s'en occuper.
        const avant = methode === 'GET' && e.statut === 0 ? garde.lire(chemin) : null;
        if (avant) return avant;
        throw e;
      }
    },
    /** Ce qu'on savait déjà, tout de suite, et ce qui vient d'arriver. L'écran s'ouvre sans attendre le réseau. */
    lire(chemin = '') { return { connu: memoire(`lu:${m.id}`).lire(chemin), frais: this.api('GET', chemin) }; },
    memoire: memoire(`m:${m.id}`),
    dire: (fait, detail) => { for (const f of oreilles.get(`${m.id}:${fait}`) ?? []) { try { f(detail); } catch { signaler(m.id, 'ecoute'); } } },
    ecouter: (nom, f) => { const s = oreilles.get(nom) ?? new Set(); s.add(f); oreilles.set(nom, s); return () => s.delete(f); },
    aller: (id) => { if (tous.some((x) => x.id === id)) location.hash = id; },
    /** Referme un écran ouvert par-dessus les autres, et revient là où l'on était. */
    fermer: () => { location.hash = avant || places[0]?.id || ''; },
    annoncer,
  });

  const styles = new Map();
  const style = (m) => { if (!m.style) return Promise.resolve(); if (!styles.has(m.id)) styles.set(m.id, new Promise((ok) => { const l = h('link', { rel: 'stylesheet', href: `/modules/${m.id}/style.css` }); l.onload = ok; l.onerror = ok; document.head.append(l); })); return styles.get(m.id); };

  function repos(m, recommencer) {
    return h('section', { class: 'repos' }, h('h1', { tabindex: '-1' }, 'Cette page se repose.'), h('p', { class: 'sous' }, navigator.onLine === false ? 'Vous n’avez pas de réseau. Elle revient avec lui.' : 'Le reste des Coulisses fonctionne. Réessayez dans un instant.'), h('button', { type: 'button', class: 'principal', onclick: recommencer }, 'Réessayer'));
  }

  /** La pastille blanche suit l'onglet choisi, quelle que soit la longueur des mots. */
  const glisser = () => { const a = barre.querySelector('[aria-current]'); if (a) { barre.style.setProperty('--x', `${a.offsetLeft}px`); barre.style.setProperty('--w', `${a.offsetWidth}px`); } };
  const taille = new ResizeObserver(glisser);

  async function afficher({ forcer = false } = {}) {
    const voulu = location.hash.slice(1), m = voulu === 'plus' && plus.length ? null : tous.find((x) => x.id === voulu) ?? places[0];
    const nom = m === null ? 'plus' : m?.id;
    if (nom === ici && !forcer) return;
    const dessus = Boolean(m) && m === toujours; // ouvert par-dessus : la barre et le compte s'effacent
    if (!dessus) avant = nom ?? '';
    ici = nom;
    document.body.classList.toggle('dessus', dessus); nuit(m?.fond === 'nuit');
    const sens = i => Math.sign(i - rang), moiMeme = ++tour;
    try { quitter?.(); } catch { signaler('inconnu', 'fermeture'); }
    quitter = undefined;
    const i = Math.max(0, m === null || plus.includes(m) ? places.length : places.indexOf(m));
    [...barre.querySelectorAll('a')].forEach((a, n) => (n === i ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')));
    glisser();
    const el = h('div', { class: `module m-${nom}` });
    const vers = dessus ? 0 : sens(i);
    if (!dessus) rang = i;
    if (!calme()) el.animate(dessus ? [{ transform: 'translateY(40px)', opacity: 0 }, { transform: 'none', opacity: 1 }] : [{ transform: `translateX(${vers * 32}px)`, opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 420, easing: 'cubic-bezier(.16,1,.3,1)' });
    scene.replaceChildren(el); scrollTo(0, 0);
    if (m === null) { el.append(h('h1', { tabindex: '-1' }, 'Et aussi.'), h('div', { class: 'suite' }, plus.map((x) => h('a', { href: `#${x.id}` }, x.titre)))); entrer(el); return; }
    if (!m) { el.append(repos(null, () => location.reload())); return; }
    try {
      const [vue] = await delai(Promise.all([m.charger(), style(m)]), DELAI_MS);
      if (moiMeme !== tour) return;
      const fin = await delai(Promise.resolve(vue.monter(el, contexte(m))), DELAI_MS);
      if (typeof fin === 'function') { if (moiMeme === tour) quitter = fin; else fin(); }
    } catch (e) {
      if (moiMeme !== tour || e.statut === 401) return;
      signaler(m.id, e.name);
      el.replaceChildren(repos(m, () => afficher({ forcer: true }))); entrer(el.firstChild);
    }
    if (moiMeme === tour) el.querySelector('h1')?.focus({ preventScroll: true });
  }

  const feuille = h('dialog', { class: 'feuille', 'aria-labelledby': 'vous-titre' });
  const vous = h('button', { type: 'button', class: 'vous', 'aria-label': 'Votre compte', onclick() {
    const corps = h('div', {}, h('h2', { id: 'vous-titre', tabindex: '-1' }, `${moi.prenom}.`), h('p', { class: 'sous' }, moi.cle ? 'Un regard suffit pour entrer.' : 'Vous entrez avec un code reçu par e-mail.'),
      h('button', { type: 'button', class: 'principal', onclick: () => feuille.close() }, 'Rester'), h('button', { type: 'button', class: 'lien large', onclick: () => { feuille.close(); deconnecter(); } }, 'Se déconnecter de cet appareil'));
    feuille.replaceChildren(corps); feuille.showModal(); entrer(corps);
  } }, [...moi.prenom][0].toLocaleUpperCase('fr'));
  document.body.append(vous, feuille);

  const liens = [...places.map((m) => [m.id, m.titre]), ...(plus.length ? [['plus', 'Plus']] : [])];
  barre.replaceChildren(...(liens.length > 1 ? liens : []).map(([id, t]) => h('a', { href: `#${id}`, onclick: () => vibrer(6) }, t)));
  barre.hidden = liens.length < 2;
  const permanent = toujours && h('nav', { class: 'toujours', 'aria-label': 'Un appel' }, h('a', { href: `#${toujours.id}`, onclick: () => vibrer(10) }, h('i', { 'aria-hidden': 'true' }), toujours.titre));
  if (permanent) document.body.append(permanent);
  /** Une fois l'écran posé, tout le reste se prépare en silence : les pages suivantes s'ouvrent d'un coup. */
  const preparer = () => tous.forEach((m) => { m.charger().catch(() => {}); style(m); if (m.precharge) contexte(m).api('GET').catch(() => {}); });
  const bientot = setTimeout(() => (globalThis.requestIdleCallback ?? setTimeout)(preparer), 1500);
  const auHash = () => afficher();
  addEventListener('hashchange', auHash);
  taille.observe(barre);
  return { demarrer: () => afficher({ forcer: true }), arreter() { tour++; removeEventListener('hashchange', auHash); clearTimeout(bientot); taille.disconnect(); permanent?.remove(); document.body.classList.remove('dessus'); vous.remove(); feuille.remove(); try { quitter?.(); } catch { /* on s'en va */ } barre.hidden = true; } };
}
