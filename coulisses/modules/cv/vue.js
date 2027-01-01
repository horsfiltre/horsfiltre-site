// Les CV. Deux gestes : copier pour Claude, coller sa réponse. Le moteur fabrique la vraie page, et le candidat confirme ce qu'il voit.
import { h } from '../../js/dom.js';
import { ENCRE, drap } from '../../js/etoffe.js';
import { attendre, calme, vibrer } from '../../js/gestes.js';
import { casesVides, extraire, faire, pourClaude } from '../../js/latex.js';
import { depuis } from '../../js/mots.js';
import { bilan as bilanOffre, completer, DEMANDE, demanderLecture, lireAnalyse, verifier } from '../../js/offre.js';
import { cases, comparer, feuille, lire, prechauffer, telecharger, vignette } from '../../js/page.js';
import { preuves } from '../../js/preuves.js';
import { bouton, scene, titre } from '../../js/pieces.js';
import { rideau } from '../../js/tissage.js';

const pluriel = (n, un, des) => (n > 1 ? `${n} ${des}` : un), petit = (t, f) => bouton(t, f, 'lien');
const nomDe = (ctx, nom) => `CV ${ctx.moi.prenom} ${nom}`;

// ------------------------------------------------------------------------------------------------ la scène

export const affiches = (ctx, { bases }) => bases.filter((c) => c.proposee).map((c) => ({ rang: 40, haut: c.domaine, titre: c.actuelle ? 'Votre CV a changé.' : 'Votre CV est prêt.', texte: c.actuelle ? `${ctx.moi.accompagnant} l’a repris. Voyez ce qui change, puis dites si c’est bien vous.` : `${ctx.moi.accompagnant} vient de l’écrire. Dites-lui si c’est bien vous.`, bouton: c.actuelle ? 'Voir ce qui change' : 'Le lire', etoffe: 4, nom: c.domaine, geste: () => proposition(ctx, c, c.domaine) }));
export const etage = (ctx, { bases }) => ({ titre: 'Vos CV', sous: 'un par domaine', cartes: bases.map((c) => h('button', { type: 'button', class: `page${c.vignette ? ' vraie' : ''}`, onclick: () => (c.proposee ? proposition(ctx, c, c.domaine) : base(ctx, c)) }, c.vignette ? h('img', { src: c.vignette, alt: '' }) : null, h('span', {}, h('b', {}, c.domaine), h('em', {}, c.proposee ? 'À lire' : `Modifié ${depuis(c.actuelle.le)}`)))) });
/** Ce que les autres modules peuvent demander à celui-ci. */
export const gestes = {
  preparer: (ctx, d, o) => preparer(ctx, d, o),
  voir: (ctx, d, o) => { const c = d.offres.find((x) => x.candidatureId === o.candidatureId); if (!c) preparer(ctx, d, o); else if (c.proposee) proposition(ctx, c, o.nom, o); else montrer(ctx, c, o); },
  page: (ctx, d, empreinte) => page(ctx, empreinte).then((x) => x.f.el),
};

// ------------------------------------------------------------------------------------------------ les pièces

/** Un titre, une phrase, la page, et deux boutons au plus. */
function cadre(ctx, nom, etoffe = ENCRE) {
  const etat = h('p', { class: 'etatC', role: 'status' }), lieu = h('div', { class: 'lieu' }), avant = h('div', { class: 'avantC' }), choix = h('div', { class: 'vues', role: 'group', 'aria-label': 'Voir', hidden: true }), plus = h('div', { class: 'plusC' }), bas = h('div', { class: 'bas n2' }), docs = [];
  const corps = h('div', { class: 'vueA' }, h('h1', { class: 'qui', tabindex: '-1' }, nom), etat, choix, avant, lieu, plus), el = ctx.ouvrir(nom, [drap(etoffe, nom, 'fond'), corps, bas], { enFermant: () => docs.forEach((d) => d.fermer()) });
  return { el, etat, avant, lieu, choix, plus, corps, bas: (...b) => { bas.replaceChildren(...b); bas.className = `bas n${b.length}`; }, fini: () => !el.isConnected, tenir(x) { docs.push(x.doc ?? x); if (!el.isConnected) docs.at(-1).fermer(); return x; } };
}
/** Plusieurs façons de regarder la même page : chaque vue dit sa phrase, et allume ce dont elle parle. */
function vues(c, liste, premiere) {
  const l = liste.filter(Boolean), aller = (v) => { vibrer(6); [...c.choix.children].forEach((b, i) => b.setAttribute('aria-pressed', String(l[i] === v))); c.plus.replaceChildren(); c.avant.replaceChildren(); v.faire(); };
  c.choix.replaceChildren(...l.map((v) => h('button', { type: 'button', 'aria-pressed': 'false', onclick: () => aller(v) }, v.nom))); c.choix.hidden = l.length < 2; aller(premiere ?? l[0]);
}
async function page(ctx, empreinte) { const r = await ctx.api('POST', '/lire', { empreinte }), doc = await lire(r.pdf); return { ...r, doc, f: feuille(doc, { nom: 'Votre CV' }) }; }
const bilan = (doc) => [doc.pages.length > 1 ? `${doc.pages.length} pages` : 'Une page', doc.liens.length ? pluriel(doc.liens.length, 'un lien', 'liens') : null].filter(Boolean).join(', ');
/** Ce que l'offre demande, et la phrase du CV qui le prouve. Sans lecture de l'offre, on propose de la demander à Claude. */
function vueOffre(ctx, c, { doc, f, code, analyse, offre, cible, d, relire }) {
  if (!offre?.trim()) return null;
  return { nom: 'Face à l’offre', faire() {
    const l = analyse && verifier(analyse, offre, doc);
    if (l?.length) {
      const k = `reponses:${cible?.candidatureId}`, garde = ctx.memoire.lire(k) ?? {};
      const p = preuves({ liste: l, f, garde, ...(code && cible ? { repondre: async (r) => { ctx.memoire.ecrire(k, garde); if (await copier(completer(code, offre, r))) { ctx.dire('Copié, avec vos réponses. Collez dans Claude.'); attendreReponse(ctx, c, cible, d); } else ctx.dire('Votre navigateur a refusé la copie.'); } } : {}) });
      c.etat.textContent = bilanOffre(l); c.avant.replaceChildren(p.el); p.montrer(); return;
    }
    f.allumer(null); c.etat.textContent = 'Claude lit l’offre comme un recruteur, et cherche vos preuves.';
    if (!code) { c.plus.append(h('p', {}, `${ctx.moi.accompagnant} s’en occupe avec vous.`)); return; }
    const un = bouton('Lui demander', async () => { if (!await copier(demanderLecture(code, offre))) { ctx.dire('Votre navigateur a refusé la copie.'); return; } ctx.dire('Copié. Collez dans Claude, puis rapportez sa réponse.'); un.replaceWith(bouton('Coller sa réponse', async () => { const t = await presse(), a = t && lireAnalyse(t); if (a) relire(a); else ctx.dire('Copiez d’abord toute la réponse de Claude.'); })); });
    c.plus.append(un);
  } };
}
/** Après « copier » : le bouton du bas devient celui qui rapporte la réponse. */
function attendreReponse(ctx, c, cible, d) { c.bas(bouton('Coller sa réponse', async () => { const t = await presse(); if (t?.trim()) { ctx.fermer(); lancer(ctx, t, cible, d); } else ctx.dire('Copiez d’abord la réponse de Claude.'); })); }
async function copier(texte) { try { await navigator.clipboard.writeText(texte); return true; } catch { return false; } }
/** Lire le presse-papiers demande un geste ; certains navigateurs refusent : on tape alors à la main. */
async function presse() { try { return await navigator.clipboard.readText(); } catch { return null; } }

// ------------------------------------------------------------------------------------------------ préparer : deux gestes

/** @param {{ candidatureId?: string, id?: string, nom: string, etoffe?: number, offre?: string, version?: number, garderOffre?: (t: string) => Promise<unknown>, suite?: (ctx: any) => void }} o */
function preparer(ctx, d, o) {
  prechauffer();
  const de = d.bases.filter((b) => b.actuelle), cible = { ...o, version: o.version ?? [...d.offres, ...d.bases].find((x) => x.id === (o.candidatureId ?? o.id))?.version ?? 0 }, k = `code:${o.candidatureId ?? o.id}`;
  const H = titre(`Le CV pour ${o.nom}.`), dit = h('p', {}, 'Deux gestes, et la page se fait devant vous.');
  let choisi = o.id ? de.find((b) => b.id === o.id) ?? de[0] : de[0], paquet = null, attendu = 0;
  const offre = o.offre?.trim() || !o.candidatureId ? null : h('textarea', { class: 'colle', 'aria-label': 'Le texte de l’offre', placeholder: 'D’abord, collez ici le texte de l’offre.' });
  const un = h('button', { type: 'button', class: 'geste premier', disabled: true }, h('b', {}, 'Tout copier pour Claude'), h('em', {}, '…')), deux = h('button', { type: 'button', class: 'geste', onclick: async () => { const t = await presse(); if (t === null) main(); else if (!t.trim()) ctx.dire('Rien n’est copié. Copiez d’abord la réponse de Claude.'); else lancer(ctx, t, cible, d); } }, h('b', {}, 'Coller sa réponse'), h('em', {}, 'Toute la réponse. On garde le CV.'));
  const groupe = de.length > 1 ? h('div', { class: 'vues', role: 'group', 'aria-label': 'Partir de quel CV' }, de.map((b) => h('button', { type: 'button', 'aria-pressed': String(b === choisi), onclick: (e) => { choisi = b; vibrer(6); [...groupe.children].forEach((x) => x.setAttribute('aria-pressed', String(x === e.currentTarget))); rassembler(); } }, b.domaine))) : null;
  /** Le presse-papiers n'attend pas : tout est rassemblé avant qu'on touche le bouton. */
  async function rassembler() {
    const tour = ++attendu; un.disabled = true; un.lastChild.textContent = 'On rassemble tout…';
    try { const [b, c] = await Promise.all([ctx.api('POST', '/lire', { empreinte: choisi.actuelle.empreinte }), ctx.api('GET', '/consignes')]); if (tour !== attendu) return; paquet = { base: b.code, consignes: c.texte }; un.disabled = false; un.lastChild.textContent = `Votre CV, l’offre et les consignes de ${ctx.moi.accompagnant}`; } catch (e) { if (tour === attendu) un.lastChild.textContent = e.message; }
  }
  un.addEventListener('click', async () => {
    const t = (offre?.value ?? o.offre ?? '').trim(); if (offre && !t) { offre.focus(); ctx.dire('Il manque le texte de l’offre.'); return; }
    if (!await copier([paquet.consignes, t ? DEMANDE : '', `MON CV, EN LATEX\n${paquet.base}`, t ? `L’OFFRE\n${t}` : ''].filter(Boolean).join('\n\n'))) { ctx.dire('Votre navigateur a refusé la copie. Réessayez.'); return; }
    vibrer([8, 40, 16]); if (offre) { cible.offre = o.offre = t; o.garderOffre?.(t).catch((e) => ctx.dire(e.message)); }
    H.textContent = 'C’est copié.'; dit.textContent = 'Collez dans Claude. Puis copiez sa réponse, et revenez ici.'; un.classList.remove('premier'); un.firstChild.textContent = 'Copier encore'; deux.classList.add('premier'); gestesEl.classList.add('copie');
  });
  const fichier = h('input', { type: 'file', class: 'invisible', accept: '.tex,.txt,text/plain,text/x-tex', onchange: async () => { const f = fichier.files[0]; if (!f) return; if (!/\.(tex|txt)$/i.test(f.name) || f.size > 200_000) { ctx.dire('Ici, il faut le code : un fichier .tex.'); return; } lancer(ctx, await f.text(), cible, d); fichier.value = ''; } });
  function main() { const z = h('textarea', { class: 'colle grand', 'aria-label': 'La réponse de Claude', placeholder: 'Collez ici toute la réponse de Claude.', spellcheck: 'false', autocapitalize: 'off' }); z.addEventListener('paste', () => setTimeout(() => { if (extraire(z.value).startsWith('\\documentclass')) lancer(ctx, z.value, cible, d); })); ctx.ouvrir('Coller la réponse', scene(ENCRE, o.nom, titre('Collez ici.'), z, bouton('Voir ma page', () => (z.value.trim() ? lancer(ctx, z.value, cible, d) : z.focus())))); z.focus(); }
  const brouillon = ctx.memoire.lire(k), gestesEl = h('div', { class: 'deuxG' }, de.length && d.consignes ? un : null, deux);
  if (!de.length || !d.consignes) { dit.textContent = 'Collez le code LaTeX de votre CV. La page se fait devant vous.'; deux.classList.add('premier'); deux.firstChild.textContent = 'Coller le code'; deux.lastChild.textContent = 'Même avec du texte autour'; } else rassembler();
  ctx.ouvrir(`Le CV pour ${o.nom}`, scene(o.etoffe ?? ENCRE, o.nom, H, dit, de.length && d.consignes ? [groupe, offre] : null, gestesEl, h('div', { class: 'deux' }, brouillon ? petit('Reprendre le dernier', () => lancer(ctx, brouillon, cible, d)) : null, petit('Coller à la main', main), h('label', { class: 'lien fichier' }, 'Choisir un fichier', fichier))));
}

// ------------------------------------------------------------------------------------------------ la page se fait

async function lancer(ctx, brut, cible, d) {
  const c = cadre(ctx, cible.nom, cible.etoffe), vide = h('div', { class: 'planche vierge' }), r = rideau(cible.etoffe ?? ENCRE, cible.nom), k = `code:${cible.candidatureId ?? cible.id}`;
  c.etat.textContent = 'Votre page se fait.'; c.etat.classList.add('va'); c.lieu.append(vide, r.el); ctx.memoire.ecrire(k, extraire(brut));
  let x, doc, analyse = lireAnalyse(brut) ?? cible.analyse ?? null;
  try {
    [x] = await Promise.all([faire(brut, (code) => ctx.api('POST', '/fabriquer', { code })), attendre(900)]);
    if (x.ok) doc = c.tenir(await lire(x.pdf));
  } catch (e) {
    r.partir(); if (c.fini()) return; c.etat.classList.remove('va'); c.etat.textContent = e.statut === undefined ? 'La page n’a pas pu s’afficher. Votre code est gardé.' : e.message; c.bas(bouton('Revenir', () => ctx.fermer(), 'plein doux'), bouton('Réessayer', () => { ctx.fermer(); lancer(ctx, brut, cible, d); })); return;
  }
  if (c.fini()) { r.partir(); return; }
  c.etat.classList.remove('va'); ctx.memoire.ecrire(k, x.code);
  if (!x.ok) { r.partir(); bloque(ctx, c, x, cible, d); return; }
  const f = feuille(doc, { nom: 'Votre CV' }), trous = casesVides(x.code);
  vide.replaceWith(f.el); await f.pret(); if (c.fini()) { r.partir(); return; }
  const avant = [...d.offres, ...d.bases].find((y) => y.id === (cible.candidatureId ?? cible.id))?.actuelle, deja = avant && avant.empreinte !== x.empreinte ? await page(ctx, avant.empreinte).then((y) => comparer(c.tenir(y).doc, doc)).catch(() => null) : null;
  const ok = bouton('Je confirme', async () => {
    if (trous.length) { ctx.dire('Il reste des cases entre crochets. Changez-les d’abord.'); return; }
    ok.disabled = true;
    try {
      await ctx.api('PUT', '/confirmer', { empreinte: x.empreinte, version: cible.version, ...(cible.candidatureId ? { candidatureId: cible.candidatureId, analyse } : { id: cible.id, vignette: await vignette(doc).catch(() => null) }) });
      ctx.memoire.oublier(k); await ctx.relire(); vibrer([10, 40, 16]); ctx.fermer(9);
      if (cible.suite) cible.suite(); else ctx.dire(`C’est confirmé. ${ctx.moi.accompagnant} est prévenu.`);
    } catch (e) { ctx.dire(e.message); ok.disabled = false; }
  });
  c.bas(bouton('Changer', () => ctx.fermer(), 'plein doux'), ok);
  const laPage = { nom: 'La page', faire() {
    f.allumer(trous.length ? cases(doc) : null, false); c.etat.classList.toggle('manque', trous.length > 0);
    c.etat.textContent = trous.length ? `${pluriel(trous.length, 'Une case reste', 'cases restent')} à remplir.` : `${bilan(doc)}. Relisez tout avant de confirmer.`;
    if (x.reparations.length) c.plus.append(h('h2', {}, pluriel(x.reparations.length, 'Une faute réparée', 'fautes réparées')), h('ul', { class: 'repares' }, x.reparations.slice(0, 8).map((q) => h('li', {}, h('b', {}, q.dit), q.avant !== q.apres ? [h('del', {}, morceau(q.avant, q.apres)), h('ins', {}, morceau(q.apres, q.avant))] : null))), h('p', {}, 'Vos mots n’ont pas changé. Vérifiez quand même ces lignes.'));
  } };
  // Quand Claude a lu l'offre, c'est par là qu'on commence : la page, puis ce qu'elle prouve.
  const regarder = (vers) => { const o = vueOffre(ctx, c, { doc, f, code: x.code, analyse, offre: cible.offre, cible, d, relire: (a) => { analyse = a; regarder('offre'); } }), l = [laPage, deja?.endroits ? vueChange(c, f, deja) : null, o]; vues(c, l, vers === 'offre' ? o : undefined); };
  regarder();
  await r.ouvrir();
}
/** Le bout de ligne où deux versions diffèrent, avec un peu de contexte. */
function morceau(a, b) { let i = 0; while (i < a.length && a[i] === b[i]) i++; const d = Math.max(0, i - 24), f = Math.min(a.length, i + 26); return `${d ? '…' : ''}${a.slice(d, f)}${f < a.length ? '…' : ''}`; }
const vueChange = (c, f, r) => ({ nom: 'Ce qui change', faire() { c.etat.textContent = r.neufs.length ? `${pluriel(r.endroits, 'Un endroit a changé', 'endroits ont changé')}.` : 'Des mots sont partis, aucun n’est nouveau.'; f.allumer(r.neufs, true); c.plus.append(h('ul', { class: 'lieux' }, r.lieux.slice(0, 20).map((x) => h('li', {}, x.avant ? h('del', {}, court(x.avant)) : null, h('p', {}, x.debut, ' ', x.apres ? h('ins', {}, court(x.apres)) : null, ' ', x.fin))))); } });
const court = (s) => (s.length > 260 ? `${s.slice(0, 258)}…` : s);

// ------------------------------------------------------------------------------------------------ une ligne bloque

function bloque(ctx, c, x, cible, d) {
  const { faute, code } = x, L = code.split('\n'), n = faute.ligne; vibrer([20, 60, 20]);
  const autour = n ? h('div', { class: 'autour', role: 'group', 'aria-label': `Ligne ${n}` }, [n - 2, n - 1, n, n + 1, n + 2].filter((i) => i >= 1 && i <= L.length).map((i) => h('p', { class: i === n ? 'ici' : '' }, L[i - 1].trim().slice(0, 170) || ' '))) : null;
  const reprendre = bouton('Coller sa réponse', async () => { const t = await presse(); if (t?.trim()) { ctx.fermer(); lancer(ctx, t, cible, d); } else { ctx.dire('Copiez d’abord la réponse de Claude.'); ctx.fermer(); } });
  const claude = bouton('Copier pour Claude', async () => { if (!await copier(pourClaude(code, faute, x.r))) { ctx.dire('Votre navigateur a refusé la copie.'); return; } ctx.dire('Copié, avec la faute et la demande. Collez dans Claude.'); claude.className = 'plein doux'; claude.textContent = 'Copier encore'; c.bas(claude, reprendre); });
  const aide = petit(`Demander à ${ctx.moi.accompagnant}`, async () => { aide.disabled = true; try { await ctx.api('PUT', '/aide', { ...(cible.candidatureId ? { candidatureId: cible.candidatureId } : { id: cible.id }), version: cible.version, code: code || ' ', ligne: n, dit: faute.dit }); ctx.fermer(9); ctx.dire(`${ctx.moi.accompagnant} a le code et la ligne. Il s’en occupe.`); } catch (e) { ctx.dire(e.message); aide.disabled = false; } });
  c.corps.classList.add('bloque'); c.corps.replaceChildren(...[titre(n ? 'Une ligne bloque.' : 'Il manque un morceau.'), h('p', { class: 'etatC', role: 'alert' }, faute.dit), autour, h('div', { class: 'deux' }, code.startsWith('\\documentclass') ? aide : null)].filter(Boolean));
  if (code.startsWith('\\documentclass')) c.bas(bouton('Revenir', () => ctx.fermer(), 'plein doux'), claude); else c.bas(bouton('Revenir', () => ctx.fermer()));
  c.corps.querySelector('h1').focus({ preventScroll: true });
  if (!calme()) autour?.querySelector('.ici')?.animate([{ opacity: .2 }, { opacity: 1 }], { duration: 700, easing: 'ease-out' });
}

// ------------------------------------------------------------------------------------------------ relire

const attente = (c, ctx, faire) => faire().catch((e) => { c.etat.textContent = e.statut === undefined ? 'La page n’a pas pu s’afficher. Réessayez dans un instant.' : e.message; c.bas(bouton('Revenir', () => ctx.fermer(), 'plein doux')); });
const poser = (c, f) => { c.lieu.replaceChildren(f.el); if (!calme()) f.el.animate([{ opacity: 0, transform: 'translateY(18px)' }, { opacity: 1, transform: 'none' }], { duration: 620, easing: 'cubic-bezier(.16,1,.3,1)' }); };
const recevoir = (ctx, x, nom) => bouton('Télécharger', () => telecharger(x.pdf, nomDe(ctx, nom)).catch(() => ctx.dire('Le fichier n’est pas parti. Réessayez.')));

/** Le CV d'une candidature : la page, et rien que la page. */
function montrer(ctx, v, o) {
  const c = cadre(ctx, o.nom, o.etoffe);
  attente(c, ctx, async () => {
    const x = c.tenir(await page(ctx, v.actuelle.empreinte)); if (c.fini()) return; poser(c, x.f);
    vues(c, [{ nom: 'La page', faire() { x.f.allumer(null); c.etat.textContent = `Confirmé ${depuis(v.actuelle.le)}. ${bilan(x.doc)}.`; if (v.versions.length > 1) c.plus.append(petit(`${v.versions.length - 1 > 1 ? 'Les versions' : 'La version'} d’avant`, () => anciennes(ctx, v, o.nom))); } }, vueOffre(ctx, c, { doc: x.doc, f: x.f, analyse: v.analyse, offre: o.offre })]);
    c.bas(bouton('Changer', () => preparer(ctx, ctx.donnees(), { ...o, analyse: v.analyse }), 'plein doux'), recevoir(ctx, x, o.nom));
  });
}
function anciennes(ctx, v, nom) {
  ctx.ouvrir('Versions', scene(ENCRE, nom, titre('Rien n’est perdu.'), h('div', { class: 'etapes une' }, v.versions.slice(1).map((y) => h('button', { type: 'button', onclick: () => { const c = cadre(ctx, `Version du ${new Date(y.le).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })}`); attente(c, ctx, async () => { const x = c.tenir(await page(ctx, y.empreinte)); if (c.fini()) return; poser(c, x.f); c.etat.textContent = `${bilan(x.doc)}.`; c.bas(recevoir(ctx, x, nom)); }); } }, `${new Date(y.le).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })}, ${y.par === 'equipe' ? ctx.moi.accompagnant : 'vous'}`)))));
}
/** Un CV de base : la page, et son code, qui sert à préparer tous les autres. */
function base(ctx, v) {
  const c = cadre(ctx, v.domaine, 4);
  attente(c, ctx, async () => {
    const x = c.tenir(await page(ctx, v.actuelle.empreinte)); if (c.fini()) return; poser(c, x.f);
    const code = h('pre', { class: 'codeB', tabindex: '0', 'aria-label': 'Le code LaTeX' }, x.code), rang = (quoi) => c.lieu.replaceChildren(quoi), recu = recevoir(ctx, x, v.domaine);
    const changer = () => bouton('Changer', () => preparer(ctx, ctx.donnees(), { id: v.id, nom: v.domaine, etoffe: 4 }), 'plein doux');
    vues(c, [{ nom: 'La page', faire() { rang(x.f.el); c.etat.textContent = `Modifié ${depuis(v.actuelle.le)}. ${bilan(x.doc)}.`; c.bas(changer(), recu); if (v.versions.length > 1) c.plus.append(petit('Les versions d’avant', () => anciennes(ctx, v, v.domaine))); } },
      { nom: 'Le code', faire() { rang(code); c.etat.textContent = 'C’est lui que Claude reprend pour chaque offre.'; c.bas(changer(), bouton('Copier le code', async () => ctx.dire(await copier(x.code) ? 'Copié.' : 'Votre navigateur a refusé la copie.'))); } }]);
  });
}
/** Repris par l'accompagnant : les mots changés sont allumés sur la page. Rien n'est à vous tant que vous n'avez pas dit oui. */
function proposition(ctx, v, nom, o = {}) {
  const c = cadre(ctx, nom, o.etoffe ?? 4);
  attente(c, ctx, async () => {
    const [x, a] = await Promise.all([page(ctx, v.proposee.empreinte), v.actuelle ? page(ctx, v.actuelle.empreinte) : null]); c.tenir(x); if (a) c.tenir(a); if (c.fini()) return; poser(c, x.f);
    const r = a && comparer(a.doc, x.doc), sur = (f) => { if (c.lieu.firstChild !== f.el) c.lieu.replaceChildren(f.el); };
    vues(c, [r?.endroits ? { ...vueChange(c, x.f, r), faire() { sur(x.f); vueChange(c, x.f, r).faire(); } } : null, { nom: 'La page', faire() { sur(x.f); x.f.allumer(null); c.etat.textContent = `${ctx.moi.accompagnant} l’a ${v.actuelle ? 'repris' : 'écrit'}. ${bilan(x.doc)}.`; } },
      a ? { nom: 'Avant', faire() { sur(a.f); a.f.allumer(r.partis.length ? r.partis : null, false); c.etat.textContent = 'Votre version à vous.'; } } : null, vueOffre(ctx, c, { doc: x.doc, f: x.f, analyse: v.analyse, offre: o.offre })]);
    const oui = bouton('C’est bien moi', async () => { oui.disabled = true; try { await ctx.api('PUT', '/accord', { id: v.id, empreinte: v.proposee.empreinte, version: v.version }); await ctx.relire(); vibrer([10, 40, 16]); ctx.fermer(9); if (o.suite) o.suite(); else ctx.dire('C’est confirmé.'); } catch (e) { ctx.dire(e.message); oui.disabled = false; } });
    c.bas(bouton('En parler', () => ctx.demander('messages', 'ouvrir'), 'plein doux'), oui);
  });
}
