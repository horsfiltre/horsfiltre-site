// Les rendez-vous : choisir pour quoi, toucher une heure, dire ce qu'on veut régler. Trois écrans, jamais un formulaire.
import { h } from '../../js/dom.js';
import { drap, ENCRE } from '../../js/etoffe.js';
import { affiche, bouton, carte, scene, titre, tourner } from '../../js/pieces.js';
import { vibrer } from '../../js/gestes.js';
import { lHeure, leJour, nuits, quand } from '../../js/mots.js';

/** `pour` : faut-il une candidature ? Le serveur tient la même règle. */
const TYPES = {
  point: { nom: 'Faire le point', sous: '30 minutes', pour: 'libre', dit: 'Un point' }, simulation_rh: { nom: 'Répéter l’entretien RH', sous: 'Une heure, comme en vrai', pour: 'libre', dit: 'Une répétition RH' },
  simulation_technique: { nom: 'Répéter le technique', sous: 'Une heure, comme en vrai', pour: 'exigee', dit: 'Une répétition technique' }, codes: { nom: 'Les codes du technique', sous: '30 minutes, avant de répéter', pour: 'exigee', dit: 'Les codes du technique' },
  metier: { nom: 'Quelqu’un du métier', sous: 'Il fait déjà ce travail', pour: 'exigee', dit: 'Quelqu’un du métier' }, negociation: { nom: 'Négocier', sous: 'Ils vous ont fait une proposition', pour: 'exigee', dit: 'La proposition' }, premier_cv: { nom: 'Votre premier CV', sous: '30 minutes', pour: 'aucune', dit: 'Votre premier CV' },
};
const SUJETS = { point: 'Qu’est-ce qui vous bloque ?', simulation_rh: 'Que voulez-vous travailler ?', simulation_technique: 'Quel sujet vous inquiète ?', codes: 'Que savez-vous déjà de cet entretien ?', metier: 'Que voulez-vous lui demander ?', negociation: 'Que vous proposent-ils ?', premier_cv: 'Quel travail cherchez-vous ?' };
const VISIO_MS = 1_200_000, NEUF_MS = 14 * 86_400_000;
const teinte = (r) => r.etoffe ?? ENCRE, avecQui = (r) => (r.avec ? `${r.avec.prenom}, ${r.avec.metier}${r.avec.entreprise ? ` chez ${r.avec.entreprise}` : ''}` : r.prenom);
const dit = (r) => `${TYPES[r.type].dit}${r.entreprise ? `, ${r.entreprise}` : ''}`, aVenir = (r) => r.etat === 'fixe' && !r.fini, vivant = (r) => ['demande', 'propose', 'sans_personne'].includes(r.etat) || aVenir(r);
const bas = (t) => t[0].toLocaleLowerCase('fr') + t.slice(1);
const duree = (r) => (r.minutes === 60 ? 'Une heure' : `${r.minutes} minutes`);
const restantes = (r) => r.propose.filter((x) => Date.parse(x) > Date.now());
const etat = (r) => (r.etat === 'demande' ? 'Demande envoyée' : r.etat === 'propose' ? (restantes(r).length ? 'Choisissez une heure' : 'Ces heures sont passées') : r.etat === 'sans_personne' ? 'Personne de libre' : r.fini ? (r.bilan ? 'Ce qu’on retient' : 'Passé') : quand(r.debut));
/** Personne du métier n'était libre, et une répétition a été prise à la place : il n'y a plus rien à proposer. */
const remplace = (r, l) => l.some((x) => x.type.startsWith('simulation_') && x.candidatureId === r.candidatureId && x.etat !== 'annule' && x.creeLe > r.bougeLe);
const lu = (ctx, r) => ctx.memoire.lire(`lu:${r.id}`) === (r.bilan?.le ?? r.bougeLe), marquer = (ctx, r) => ctx.memoire.ecrire(`lu:${r.id}`, r.bilan?.le ?? r.bougeLe);

export function affiches(ctx, { rendezvous }) {
  const une = (r, rang, haut, t, texte, b, geste) => ({ rang, haut, titre: t, texte, bouton: b, etoffe: teinte(r), nom: r.entreprise ?? 'Rendez-vous', geste });
  return rendezvous.flatMap((r) => {
    if (aVenir(r)) { const proche = Date.parse(r.debut) - Date.now() < VISIO_MS; return nuits(r.debut) > 6 ? [] : [une(r, proche ? 1 : 19 + nuits(r.debut), dit(r), `${quand(r.debut)}.`, `Avec ${avecQui(r)}. ${duree(r)}${r.lien ? ', en visio' : ''}.`, proche && r.lien ? 'Rejoindre' : 'Voir', () => (proche && r.lien ? rejoindre(r) : ouvrirRdv(ctx, r)))]; }
    if (r.etat === 'propose' && !restantes(r).length) return [une(r, 12, dit(r), 'Ces heures sont passées.', 'Dites quand vous êtes libre, pour en recevoir d’autres.', 'Répondre', () => choisirParmi(ctx, r))];
    if (r.etat === 'propose') return [une(r, 12, dit(r), 'Choisissez une heure.', r.avec ? `${avecQui(r)} est libre pour vous.` : r.mot || `${r.prenom} vous propose ${restantes(r).length > 1 ? 'des heures' : 'une heure'}.`, 'Choisir', () => choisirParmi(ctx, r))];
    if (r.etat === 'sans_personne') return remplace(r, rendezvous) ? [] : [une(r, 13, dit(r), 'Personne de libre.', `Personne du métier n’est disponible. Vous pouvez répéter avec ${ctx.moi.accompagnant}.`, 'Choisir une heure', () => remplacer(ctx, r))];
    if (r.etat === 'annule' && r.mot && !lu(ctx, r) && Date.now() - Date.parse(r.bougeLe) < NEUF_MS) return [une(r, 11, dit(r), 'Annulé.', r.mot, r.type === 'metier' ? 'Redemander' : 'Choisir une autre heure', () => { marquer(ctx, r); prendre(ctx, r); })];
    if (r.bilan && !lu(ctx, r) && Date.now() - Date.parse(r.bilan.le) < NEUF_MS) return [une(r, 28, dit(r), 'Ce qu’on retient.', `${ctx.moi.accompagnant} vous l’a écrit.`, 'Lire', () => ouvrirRdv(ctx, r))];
    return [];
  });
}
/** Un jour sans rien à faire : le prochain, s'il y en a un. Ceux des six jours ont déjà leur affiche. */
export const point = (ctx, { rendezvous }) => { const r = rendezvous.filter(aVenir).sort((a, b) => a.debut.localeCompare(b.debut))[0]; return r ? { texte: `Prochain rendez-vous : ${bas(quand(r.debut))}.` } : null; };
export function etage(ctx, { rendezvous }) {
  const l = rendezvous.filter((r) => (vivant(r) && !(r.etat === 'sans_personne' && remplace(r, rendezvous))) || r.fini), plus = h('button', { type: 'button', class: 'lecon plusR', onclick: () => prendre(ctx) }, h('b', {}, 'Prendre rendez-vous'), h('em', {}, `Avec ${ctx.moi.accompagnant}, ou quelqu’un du métier`));
  const une = (r) => carte(teinte(r), TYPES[r.type].dit, [r.entreprise, etat(r)].filter(Boolean).join('. '), () => (r.etat === 'propose' ? choisirParmi(ctx, r) : r.etat === 'sans_personne' ? remplacer(ctx, r) : ouvrirRdv(ctx, r)));
  return { titre: 'Vos rendez-vous', cartes: [...l.filter(vivant).map(une), plus, ...l.filter((r) => r.fini).reverse().map(une)] };
}
export const gestes = { prendre: (ctx, d, o) => prendre(ctx, o) };
const rejoindre = (r) => window.open(r.lien, '_blank', 'noopener,noreferrer');
const remplacer = (ctx, r) => prendre(ctx, { type: ctx.autre('entretiens')?.entretiens.some((e) => e.candidatureId === r.candidatureId && e.type === 'technique' && !e.retour) ? 'simulation_technique' : 'simulation_rh', candidatureId: r.candidatureId, entreprise: r.entreprise, etoffe: r.etoffe });

// ------------------------------------------------------------------------------------------------ prendre une heure

/** `o` : ce qu'on sait déjà (`type`, `candidatureId`, `entreprise`, `etoffe`). On ne redemande jamais ce qui est connu. */
function prendre(ctx, o = {}) {
  const e = { type: o.type ?? null, candidatureId: o.candidatureId ?? null, entreprise: o.entreprise ?? null, etoffe: o.etoffe ?? ENCRE, su: Boolean(o.candidatureId) };
  const zone = h('div', { class: 'grandT' }), aUnCv = ((x) => Boolean(x) && [...x.bases, ...x.offres].some((v) => v.actuelle || v.proposee))(ctx.autre('cv')), ouvertes = (ctx.autre('candidatures')?.candidatures ?? []).filter((c) => !['refusee', 'signee'].includes(c.etape));
  ctx.ouvrir('Prendre rendez-vous', [drap(e.etoffe, e.entreprise ?? 'Rendez-vous', 'fond'), zone]);
  const suivant = () => (!e.type ? quoi() : !e.su && TYPES[e.type].pour !== 'aucune' && (ouvertes.length || TYPES[e.type].pour === 'exigee') ? pourQui() : e.type === 'metier' ? sujet(null) : heures());
  function quoi() {
    const l = Object.entries(TYPES).filter(([, t]) => t.pour !== 'exigee' || ouvertes.length || e.su).filter(([k]) => k !== 'premier_cv' || !aUnCv).filter(([k]) => k !== 'negociation' || ouvertes.some((c) => c.etape === 'proposition'));
    tourner(zone, titre('Pour quoi faire ?'), h('div', { class: 'quoiR' }, l.map(([k, t]) => h('button', { type: 'button', onclick: () => { vibrer(6); e.type = k; suivant(); } }, h('b', {}, t.nom), h('em', {}, t.sous)))));
  }
  function pourQui() {
    const l = e.type === 'negociation' ? ouvertes.filter((c) => c.etape === 'proposition') : ouvertes, choisir = (c) => { e.su = true; if (c) Object.assign(e, { candidatureId: c.id, entreprise: c.entreprise, etoffe: c.etoffe }); suivant(); };
    tourner(zone, titre('Pour quelle entreprise ?'), h('div', { class: 'grilleA' }, l.map((c) => affiche(c.etoffe, c.entreprise, c.poste, () => choisir(c)))), TYPES[e.type].pour === 'libre' ? bouton('Aucune en particulier', () => choisir(null), 'plein doux') : '');
  }
  async function heures() {
    const attente = h('p', { role: 'status' }, 'On regarde les heures libres.'); tourner(zone, titre('Quand ?'), attente);
    let l; try { l = (await ctx.api('POST', '/heures', { type: e.type })).heures; } catch (x) { attente.textContent = x.message; zone.append(bouton('Réessayer', heures, 'plein doux')); return; }
    if (!zone.isConnected) return;
    if (!l.length) { tourner(zone, titre('Aucune heure libre.'), h('p', {}, 'Demandez quand même. Les heures proposées s’afficheront ici.'), bouton('Demander une heure', () => sujet(null))); return; }
    tourner(zone, titre('Quand ?'), h('p', {}, `${TYPES[e.type].dit}${e.entreprise ? ` pour ${e.entreprise}` : ''}. Heure de Paris.`), grille(l, (x) => sujet(x)), bouton('Aucune ne me va', () => sujet(null), 'lien'));
  }
  function sujet(heure) {
    const z = h('textarea', { id: 'sujetR', maxlength: '1000', rows: '3' }), ok = bouton(heure ? 'Réserver' : 'Demander', async () => {
      ok.disabled = true;
      try {
        const r = await ctx.api('POST', '', { type: e.type, candidatureId: e.candidatureId, sujet: z.value, ...(heure ? { heure: heure.id } : {}) }); vibrer([10, 50, 20]); await ctx.relire();
        tourner(zone, titre(r.etat === 'fixe' ? 'C’est réservé.' : 'C’est demandé.'), h('p', {}, r.etat === 'fixe' ? `${quand(r.debut)}. Vous le retrouvez dans vos rendez-vous.` : 'Votre demande est partie. Les heures proposées s’afficheront ici.'), bouton('D’accord', () => ctx.fermer(9)));
      } catch (x) { ctx.dire(x.message); ok.disabled = false; if (x.code === 'creneau_indisponible') heures(); }
    });
    tourner(zone, titre(SUJETS[e.type]), h('p', {}, heure ? `${quand(heure.debut)}, avec ${heure.prenom}.` : 'Dites aussi quand vous êtes libre.'), h('div', { class: 'champs' }, h('label', { class: 'invisible', for: 'sujetR' }, SUJETS[e.type]), z, ok), h('p', { class: 'petitR' }, heure ? 'Vous pouvez laisser vide.' : ''));
  }
  suivant();
}
/** Les jours d'abord, puis les heures de ce jour, en gros. */
function grille(l, choisir) {
  const jours = [...Map.groupBy ? Map.groupBy(l, (x) => leJour(x.debut)) : l.reduce((m, x) => m.set(leJour(x.debut), [...(m.get(leJour(x.debut)) ?? []), x]), new Map())], rang = h('div', { class: 'joursR', role: 'group', 'aria-label': 'Le jour' }), bas = h('div', { class: 'heuresR', role: 'group', 'aria-label': 'L’heure' });
  const montrer = (i) => { [...rang.children].forEach((b, k) => b.setAttribute('aria-pressed', String(k === i))); bas.replaceChildren(...jours[i][1].map((x) => h('button', { type: 'button', onclick: () => { vibrer(8); choisir(x); } }, lHeure(x.debut)))); };
  rang.append(...jours.map(([, xs], i) => { const [j] = quand(xs[0].debut).split(','); return h('button', { type: 'button', onclick: () => { vibrer(5); montrer(i); } }, j.replace(/^Le /, '')); })); montrer(0);
  return h('div', { class: 'quandR' }, rang, bas);
}

// ------------------------------------------------------------------------------------------------ un rendez-vous

/** Une écriture, puis on relit tout : l'écran suivant part toujours de la vérité du serveur. */
async function faire(ctx, b, methode, chemin, corps, fait) { b.disabled = true; try { await ctx.api(methode, chemin, corps); await ctx.relire(); ctx.fermer(9); ctx.dire(fait); } catch (x) { ctx.dire(x.message); b.disabled = false; if (x.statut === 409) await ctx.relire(); } }

function choisirParmi(ctx, r) {
  const l = restantes(r).map((debut) => ({ debut }));
  const zone = h('div', { class: 'grandT' }); ctx.ouvrir('Choisir une heure', [drap(teinte(r), r.entreprise ?? 'Rendez-vous', 'fond'), zone]);
  const autres = () => { const z = h('textarea', { id: 'autresR', maxlength: '300', rows: '3' }), ok = bouton('Envoyer', () => faire(ctx, ok, 'PUT', '/autres', { id: r.id, mot: z.value, version: r.version }, 'C’est envoyé. Les prochaines heures s’afficheront ici.')); tourner(zone, titre('Quand êtes-vous libre ?'), h('div', { class: 'champs' }, h('label', { class: 'invisible', for: 'autresR' }, 'Quand êtes-vous libre ?'), z, ok)); };
  if (!l.length) { autres(); return; }
  tourner(zone, titre('Quelle heure ?'), h('p', {}, `Avec ${avecQui(r)}. ${duree(r)}.`), r.mot ? h('p', {}, `« ${r.mot} »`) : '', h('div', { class: 'trois' }, l.map((x) => { const b = bouton(quand(x.debut), () => faire(ctx, b, 'PUT', '/choisir', { id: r.id, debut: x.debut, version: r.version }, `C’est réservé. ${quand(x.debut)}.`)); return b; })), bouton('Aucune ne me va', autres, 'lien'));
}
function ouvrirRdv(ctx, r) {
  if (r.fini || r.etat === 'annule') { relire(ctx, r); return; }
  const zone = h('div', { class: 'grandT' }), fixe = aVenir(r), proche = fixe && Date.parse(r.debut) - Date.now() < VISIO_MS; ctx.ouvrir(TYPES[r.type].dit, [drap(teinte(r), r.entreprise ?? 'Rendez-vous', 'fond vif'), zone]);
  const deplacer = async () => {
    const attente = h('p', { role: 'status' }, 'On regarde les heures libres.'); tourner(zone, titre('Plutôt quand ?'), attente);
    try { const { heures } = await ctx.api('POST', '/heures', { id: r.id }); if (heures.length) tourner(zone, titre('Plutôt quand ?'), h('p', {}, `Pour l’instant : ${bas(quand(r.debut))}.`), grille(heures, (x) => { const b = bouton('Déplacer', () => faire(ctx, b, 'PUT', '/deplacer', { id: r.id, heure: x.id, version: r.version }, `C’est déplacé. ${quand(x.debut)}.`)); tourner(zone, titre(`${quand(x.debut)}.`), h('p', {}, `À la place de : ${bas(quand(r.debut))}.`), h('div', { class: 'trois' }, b, bouton('Non', () => ctx.fermer(), 'plein doux'))); })); else attente.textContent = `Aucune autre heure libre. Écrivez à ${ctx.moi.accompagnant}.`; } catch (x) { attente.textContent = x.message; }
  };
  const annuler = () => { const b = bouton('Oui, annuler', () => faire(ctx, b, 'PUT', '/annuler', { id: r.id, version: r.version }, 'C’est annulé. L’heure est rendue.')); tourner(zone, titre('Annuler ?'), h('p', {}, fixe ? `${r.avec ? r.avec.prenom : ctx.moi.accompagnant} ne vous attendra pas.` : 'Votre demande sera retirée.'), h('div', { class: 'trois' }, b, bouton('Non, je garde', () => ctx.fermer(), 'plein doux'))); };
  const surAgenda = fixe && r.surAgenda;
  tourner(zone, titre(fixe ? `${quand(r.debut)}.` : 'C’est demandé.'), h('p', {}, fixe ? `${dit(r)}. Avec ${avecQui(r)}. ${duree(r)}.` : `${dit(r)}. Les heures proposées s’afficheront ici.`), r.sujet ? h('p', { class: 'sujetR' }, r.sujet) : '',
    h('div', { class: 'trois' }, fixe && r.lien ? h('a', { class: proche ? 'plein' : 'plein doux', href: r.lien, target: '_blank', rel: 'noopener noreferrer' }, 'Rejoindre la visio') : null, surAgenda ? bouton('Déplacer', deplacer, 'plein doux') : null), bouton('Annuler ce rendez-vous', annuler, 'lien'));
}
/** Après : ce qui va, ce qu'on travaille, et quoi faire d'ici la prochaine fois. Puis son mot à lui. */
function relire(ctx, r) {
  marquer(ctx, r); const b = r.bilan, bloc = (t, x) => (x ? h('div', {}, h('b', {}, t), x.split('\n').filter(Boolean).map((l) => h('p', {}, l.replace(/^[-•]\s*/, '')))) : null);
  const z = h('textarea', { id: 'retourR', maxlength: '2000', rows: '3' }), ok = bouton('Envoyer', () => faire(ctx, ok, 'PUT', '/retour', { id: r.id, mot: z.value, version: r.version }, 'Merci. C’est envoyé.'), 'plein doux');
  ctx.ouvrir(TYPES[r.type].dit, scene(teinte(r), r.entreprise ?? 'Rendez-vous', titre(b ? 'Ce qu’on retient.' : r.etat === 'annule' ? 'Annulé.' : 'C’est passé.'), h('p', {}, `${dit(r)}.${r.debut ? ` ${quand(r.debut)}.` : ''}`), b ? h('div', { class: 'bilanR' }, bloc('Ce qui va', b.bien), bloc('Ce qu’on travaille', b.travailler), bloc('D’ici la prochaine fois', b.faire)) : h('p', {}, 'Rien d’écrit pour l’instant.'),
    r.retour ? h('p', { class: 'sujetR' }, r.retour.mot) : h('div', { class: 'champs' }, h('label', { for: 'retourR' }, 'Et vous, comment c’était ?'), z, ok)));
}
