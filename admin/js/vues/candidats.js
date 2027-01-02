// Les candidats : ce qui vous reste à écrire pour chacun, et tout son dossier.
import { h, champ } from '../dom.js';
import { RECHERCHES } from '../mots.js';
import { ajouterJours, dateParis, heureParis, heureTexte, instantParis, libelleCourt } from '../paris.js';
import { messageErreur } from '../api.js';
import { atelier } from '../atelier.js';
import { ORDRE, adresse, chezQui, depuis, geste, nomTache, quoiFaire } from '../taches.js';
import { imprimer } from '../impression.js';
import { ecrire } from '../ecrire.js';
import { creerConversation, poids } from '../conversation.js';
import { demanderEffacement, faitsDuRecu, suivreEffacement } from '../effacer.js';

const ETAPES = { a_relire: 'À relire', prete: 'Feu vert donné', envoyee: 'Envoyée', relancee: 'Relancée', entretien: 'Entretien', proposition: 'Proposition', signee: 'Signée', refusee: 'Refusée' };
const DOCUMENTS = [['patch', 'Patch'], ['lettre', 'Lettre'], ['message', 'Recruteur'], ['entreprise', 'Entreprise']];
const pluriel = (n, un, des) => (n > 1 ? `${n} ${des}` : un);
const quand = (iso) => `${libelleCourt(iso)}, ${heureTexte(iso)}`;
const venue = (c) => (c.effacement ? 'Effacement à terminer' : c.etat === 'suspendu' ? 'Accès fermé' : c.derniereVisite ? `Dernière visite ${libelleCourt(c.derniereVisite).replace(/\.$/, '')}` : c.inviteLe ? 'Invitation envoyée, pas encore de visite' : 'Invitation pas encore partie');

/** `#candidats` : la liste. `#candidats/<candidat>` : sa fiche. `#candidats/<candidat>/<offre>` : une de ses offres. */
export const monter = (el, ctx, detail) => { const [id, quoi, precis] = detail.split('/'), partie = ['messages', 'cv', 'rendez-vous'].includes(quoi); return id ? dossier(el, ctx, id, partie ? undefined : quoi, partie ? quoi : undefined, precis) : liste(el, ctx); };

async function liste(el, ctx) {
  const tous = await ctx.api.get('/v1/admin/candidats'), n = tous.filter((c) => c.aFaire.length).length;
  const noms = ['Vos candidats.', 'Une personne vous attend.'], titre = !tous.length ? 'Vos candidats.' : noms[n] ?? `${n} personnes vous attendent.`;
  el.append(h('h2', { class: 'grand centre' }, titre));
  if (!tous.length) { el.append(h('p', { class: 'sous centre' }, 'Dites oui à quelqu’un après un échange : Les Coulisses s’ouvrent pour lui, et son dossier arrive ici.'), recus(ctx)); return; }
  // Un point rouge dit d'entrer ; le reste de la carte dit pourquoi. Jamais le détail de tout ce qui attend : c'est dans la fiche.
  el.append(h('div', { class: 'personnes' }, tous.map((c) => { const [t, ...reste] = c.aFaire; return h('a', { class: `personne${t ? ' attend' : ''}`, href: `#candidats/${c.id}` }, h('b', {}, c.prenom), h('span', {}, t ? `${t.titre ? `${t.titre}. ` : ''}${quoiFaire(t)}${reste.length ? `, et ${reste.length === 1 ? 'une autre chose' : `${reste.length}\u00a0autres`}` : ''}` : venue(c))); })));
  // Pas de quota : on regarde. Ouvert seulement quand on veut savoir, rien ne se charge avant.
  const corps = h('div', {}), d = h('details', { class: 'usage', ontoggle: async () => {
    if (!d.open || corps.firstChild) return;
    try {
      const l = await ctx.api.get('/v1/admin/usage'), dit = (x) => `${x.fichiers} fichier${x.fichiers > 1 ? 's' : ''}, ${poids(x.octets)}${x.voix ? `, ${Math.max(1, Math.round(x.voix / 60))}\u00a0min de vocal` : ''}`;
      corps.replaceChildren(l.length ? h('dl', { class: 'faits' }, l.map((x) => h('div', {}, h('dt', {}, x.prenom), h('dd', {}, x.mois.candidat.fichiers ? dit(x.mois.candidat) : 'Rien ce mois-ci', x.mois.equipe.fichiers ? h('small', {}, `Envoyé par vous : ${dit(x.mois.equipe)}`) : null)))) : h('p', { class: 'sous' }, 'Aucun fichier envoyé pour l’instant.'));
    } catch (x) { d.open = false; ctx.signaler(x); }
  } }, h('summary', {}, 'Qui utilise quoi ce mois-ci'), corps);
  el.append(d, recus(ctx));
}
/** La preuve de chaque effacement, sans rien de personnel. Repliée : on ne l'ouvre que si on la cherche. */
function recus(ctx) {
  const corps = h('div', {}), d = h('details', { class: 'usage', ontoggle: async () => {
    if (!d.open || corps.firstChild) return;
    try {
      const l = await ctx.api.get('/v1/admin/effacements');
      corps.replaceChildren(...(l.length ? l.map((r) => h('details', {}, h('summary', {}, `${quand(r.finiLe)}${r.parVous ? ', par vous' : ''}`), faitsDuRecu(r))) : [h('p', { class: 'sous' }, 'Aucun dossier effacé pour l’instant.')]));
    } catch (x) { d.open = false; ctx.signaler(x); }
  } }, h('summary', {}, 'Les dossiers effacés'), corps);
  return d;
}

/** Un brouillon ne reste que le temps de l'onglet ; l'ambiance et les emojis récents suivent l'appareil. */
const memoireDe = (id) => {
  const ou = (cle) => (cle === 'brouillon' || cle === 'attente' ? [sessionStorage, `hf-msg:${id}:${cle}`] : [localStorage, `hf-msg:${cle}`]);
  return {
    lire(cle) { try { const [s, k] = ou(cle); return JSON.parse(s.getItem(k)); } catch { return null; } },
    ecrire(cle, v) { try { const [s, k] = ou(cle); s.setItem(k, JSON.stringify(v)); } catch { /* tant pis */ } },
    oublier(cle) { try { const [s, k] = ou(cle); s.removeItem(k); } catch { /* tant pis */ } },
  };
};

async function dossier(el, ctx, id, offre, partie, precis) {
  const base = `/v1/admin/candidats/${encodeURIComponent(id)}`, m = (module, chemin = '') => `${base}/m/${module}${chemin}`;
  const c = (await ctx.api.get('/v1/admin/candidats')).find((x) => x.id === id);
  if (!c) { el.append(h('h2', { class: 'grand centre' }, 'Ce dossier n’existe plus.'), h('p', { class: 'centre' }, h('a', { class: 'lien', href: '#candidats' }, 'Revenir aux candidats'))); return undefined; }
  if (c.effacement) return suivreEffacement(el, ctx, c);
  let d = {}, arreter = null;
  const blocs = { ecrire: h('section', { class: 'offres-c' }), cv: h('section', { class: 'bloc' }), entretiens: h('section', { class: 'bloc' }), 'rendez-vous': h('section', { class: 'bloc' }), messages: h('section', { class: 'bloc' }), bloquait: h('section', { class: 'bloc' }), argent: h('section', { class: 'bloc' }), acces: h('section', { class: 'bloc' }) };
  if (offre) { blocs.ecrire.className = 'offre-o'; el.append(h('div', { class: 'haut-o' }, h('a', { class: 'lien retour vers-fiche', href: `#candidats/${id}`, 'aria-label': `${c.prenom}, retour à sa fiche` }, c.prenom), blocs.nav = h('div', { class: 'nav-o' })), blocs.ecrire); } else el.append(h('a', { class: 'lien retour', href: '#candidats' }, 'Tous les candidats'), h('h2', { class: 'grand centre' }, c.prenom), h('p', { class: 'sous centre' }, `${RECHERCHES[c.recherche] ?? c.recherche}. ${venue(c)}.`), blocs.ecrire,
    h('div', { class: 'colonnes dossier' }, h('div', {}, blocs['rendez-vous'], blocs.cv, blocs.entretiens), h('div', {}, blocs.messages, blocs.bloquait, blocs.argent, blocs.acces)),
    // Tout en bas, hors du chemin de tous les jours : rare, et définitif.
    h('p', { class: 'centre' }, h('button', { type: 'button', class: 'lien autres', onclick: (e) => essayer(e.currentTarget, () => demanderEffacement(ctx, c, (r) => { parole?.arreter(); arreter = suivreEffacement(el, ctx, c, r); })) }, 'Effacer son dossier')));

  const essayer = async (bouton, faire, fait) => { bouton.disabled = true; try { await faire(); if (fait) ctx.annoncer(fait); } catch (e) { ctx.signaler(e); } finally { bouton.disabled = false; } };
  const ligne = (nom, sous, geste, manque) => h('button', { type: 'button', class: `rangee-d${manque ? ' manque' : ''}`, onclick: geste }, h('b', {}, nom), h('span', {}, sous));
  const ajouter = (texte, geste) => h('button', { type: 'button', class: 'lien plus-d', onclick: geste }, texte);
  /** Une petite fenêtre avec des champs ; elle garde ce qui est tapé si le serveur refuse. */
  function demander(titre, champs, bouton, envoyer) {
    const erreur = h('p', { class: 'fiche-erreur', role: 'alert' }), ok = h('button', { class: 'principal', hidden: !bouton }, bouton);
    const fermer = ctx.dialogue(titre, h('form', { class: 'saisie', novalidate: true, onsubmit: async (e) => { e.preventDefault(); ok.disabled = true; erreur.textContent = ''; try { await envoyer(); fermer(); } catch (x) { erreur.textContent = messageErreur(x); } finally { ok.disabled = false; } } }, champs, erreur, ok, h('button', { type: 'button', class: 'lien', onclick: () => fermer() }, 'Fermer')));
  }

  // -------------------------------------------------------------------------------- les candidatures
  let combien = null;
  async function lireCandidatures() {
    const [r, tout] = await Promise.all([ctx.api.get(m('candidatures')), offre ? [] : ctx.api.get(`${base}/a-faire`)]);
    Object.assign(d, r, { autres: tout.filter((t) => !t.candidatureId) });
    if (offre) montrerOffre(); else montrerListe();
    // Une chose vient d'être réglée, ou repoussée : le nombre sur « À traiter » suit.
    const n = d.taches.filter((t) => !t.jusqua).length + d.autres.length; if (combien !== null && combien !== n) ctx.actualiserConflits(); combien = n;
  }
  const cvDe = (x) => d.cv.offres?.find((v) => v.candidatureId === x.id), tacheDe = (x) => d.taches.find((t) => t.candidatureId === x.id), aTitre = (t) => (t.jusqua ? `Revient à ${heureTexte(t.jusqua)}` : depuis(t));
  const plusTard = (t) => h('button', { type: 'button', class: 'tard', onclick: (e) => essayer(e.currentTarget, async () => { await ctx.api.put(m('candidatures', '/plus-tard'), { id: t.candidatureId }); await lireCandidatures(); }, 'Elle revient dans deux heures.') }, 'Plus tard');
  /** Le bouton d'une chose à faire ouvre directement l'écran où elle se règle. */
  function agir(t) {
    if (t.rendezVousId) return ouvrirRdv(d.rendezvous.find((r) => r.id === t.rendezVousId));
    if (!t.candidatureId) { blocs[t.quoi === 'message' ? 'messages' : 'cv'].scrollIntoView({ block: 'start', behavior: 'smooth' }); return undefined; }
    const x = d.candidatures.find((y) => y.id === t.candidatureId);
    if (['bloque', 'relire', 'feu_vert'].includes(t.quoi)) return ouvrirCvDe(x);
    if (t.quoi === 'offre') return ouvrirOffre(x);
    if (t.quoi === 'entretien') return reglerEntretien(d.entretiens.find((e) => e.candidatureId === x.id && e.debut === t.depuis));
    return ouvrirCandidature(x);
  }

  // Sa fiche : la chose la plus pressée en grand, puis une ligne par offre, rangées par « chez qui est la balle ? ».
  let vue = null, cherche = '', toutes = false;
  function montrerListe() {
    const [t, ...suite] = [...d.taches.filter((y) => !y.jusqua), ...d.autres].sort((a, b) => ORDRE.indexOf(a.quoi) - ORDRE.indexOf(b.quoi) || a.depuis.localeCompare(b.depuis)), ou = Object.groupBy ? Object.groupBy(d.candidatures, (x) => chezQui(x, tacheDe(x), cvDe(x))) : d.candidatures.reduce((r, x) => { (r[chezQui(x, tacheDe(x), cvDe(x))] ??= []).push(x); return r; }, {});
    const rangs = new Map(d.taches.map((y, i) => [y.candidatureId, i + (y.jusqua ? 1000 : 0)])), vous = (ou.vous ?? []).sort((a, b) => rangs.get(a.id) - rangs.get(b.id)).filter((x) => !t?.candidatureId || x.id !== t.candidatureId);
    const listes = [['vous', 'À vous', vous], ['candidat', `Chez ${c.prenom}`, ou.candidat ?? []], ['eux', 'Chez eux', ou.eux ?? []], ['fini', 'Finies', ou.fini ?? []]].filter(([k, , l]) => l.length || k !== 'fini');
    if (!listes.some(([k, , l]) => k === vue && l.length)) vue = (listes.find(([, , l]) => l.length) ?? listes[0])[0];
    const sous = (x) => { const y = tacheDe(x), v = cvDe(x); return y ? quoiFaire(y) : v?.proposee ? 'Doit confirmer votre correction' : x.etape === 'a_relire' ? 'Pas encore de CV' : x.etape === 'prete' ? 'Doit envoyer sa candidature' : ETAPES[x.etape]; };
    const rang = (x) => { const y = tacheDe(x); return h('a', { class: `ligne-o${y && !y.jusqua ? ' attend' : ''}`, href: `#candidats/${id}/${x.id}` }, h('b', {}, x.entreprise), h('span', {}, sous(x)), h('time', {}, y ? aTitre(y) : depuis({ depuis: x.bougeLe }))); };
    const lignes = h('div', { class: 'lignes-o' }), plus = h('button', { type: 'button', class: 'lien', onclick: () => { toutes = true; remplir(); } });
    const onglets = h('div', { class: 'balle', role: 'group', 'aria-label': 'Chez qui est la balle ?' }, listes.map(([k, nom, l]) => h('button', { type: 'button', 'aria-pressed': 'false', onclick: () => { vue = k; toutes = false; remplir(); } }, nom, h('i', {}, String(l.length)))));
    const remplir = () => {
      const q = cherche.trim().toLocaleLowerCase('fr'), l = q ? d.candidatures.filter((x) => `${x.entreprise} ${x.poste}`.toLocaleLowerCase('fr').includes(q)) : listes.find(([k]) => k === vue)[2], n = toutes || q ? l.length : Math.min(l.length, 8);
      [...onglets.children].forEach((b, i) => b.setAttribute('aria-pressed', String(!q && listes[i][0] === vue))); onglets.hidden = Boolean(q);
      lignes.replaceChildren(...l.slice(0, n).map(rang), ...(l.length ? [] : [h('p', { class: 'discret' }, q ? 'Aucune entreprise à ce nom.' : vue === 'vous' && t ? 'Rien d’autre ne vous attend.' : 'Rien ici.')])); plus.hidden = n >= l.length; plus.textContent = `Voir les ${l.length - n} autres`;
    };
    const champCherche = d.candidatures.length > 6 ? h('input', { class: 'cherche-o', type: 'search', placeholder: 'Chercher une entreprise', 'aria-label': 'Chercher une entreprise', autocomplete: 'off', value: cherche, oninput: (e) => { cherche = e.target.value; remplir(); } }) : null;
    blocs.ecrire.replaceChildren(...[t ? h('div', { class: `pile n${Math.min(suite.length, 2)}` }, h('section', { class: 'pressee' }, h('small', {}, `${suite.length ? `1 sur ${suite.length + 1}, ` : ''}${depuis(t)}`), h('h3', {}, nomTache(t)), h('p', {}, t.quoi === 'message' ? 'À lire.' : `${quoiFaire(t)}. ${t.poste ?? ''}`), h('button', { type: 'button', class: 'blanc-c', onclick: () => agir(t) }, geste(t)), t.candidatureId ? plusTard(t) : null)) : h('p', { class: 'rien-o' }, d.candidatures.length ? `Rien ne vous attend chez ${c.prenom}.` : `${c.prenom} n’a pas encore ajouté d’offre.`),
      d.candidatures.length ? h('div', { class: 'bloc offres-b' }, champCherche, onglets, lignes, plus) : null, ajouterCandidature()].filter(Boolean)); remplir();
    if (t && montree && montree !== `${t.candidatureId}:${t.quoi}` && !matchMedia('(prefers-reduced-motion: reduce)').matches) blocs.ecrire.querySelector('.pressee').animate([{ transform: 'translateY(26px) scale(.94)', opacity: .2 }, { transform: 'none', opacity: 1 }], { duration: 620, easing: 'cubic-bezier(.16,1,.3,1)' });
    montree = t ? `${t.candidatureId}:${t.quoi}` : '';
  }
  let montree = '';
  const ajouterCandidature = () => ajouter('Ajouter une candidature', () => { const e = h('input', { maxlength: '80', autocomplete: 'off' }), p = h('input', { maxlength: '120', autocomplete: 'off' }), l = h('input', { type: 'url', placeholder: 'https://', autocomplete: 'off' }), ou = h('select', {}, h('option', { value: 'a_relire' }, 'Pas encore envoyée'), h('option', { value: 'envoyee' }, 'Déjà envoyée')); demander('Une candidature', [champ('Entreprise', e), champ('Poste', p), champ('Lien de l’offre, facultatif', l), champ('Où en est-elle ?', ou)], 'Ajouter', async () => { const x = await ctx.api.post(m('candidatures'), { entreprise: e.value, poste: p.value, lien: l.value, etape: ou.value }); setTimeout(() => { location.hash = `#candidats/${id}/${x.id}`; }); }); });

  // Une offre : ses étapes dans l'ordre, et la vôtre allumée.
  function montrerOffre() {
    const x = d.candidatures.find((y) => y.id === offre);
    if (!x) { blocs.ecrire.replaceChildren(h('h2', { class: 'grand centre' }, 'Cette offre n’existe plus.')); return; }
    const t = tacheDe(x), v = cvDe(x), avantEnvoi = ['a_relire', 'prete'].includes(x.etape), fini = ['refusee', 'signee'].includes(x.etape), file = d.taches.filter((y) => !y.jusqua), ordre = file.some((y) => y.candidatureId === x.id) ? file.map((y) => y.candidatureId) : d.candidatures.map((y) => y.id), i = ordre.indexOf(x.id);
    blocs.nav.replaceChildren(...(ordre.length < 2 ? [] : [h('span', {}, `${i + 1} sur ${ordre.length}`), ...[[-1, 'L’offre d’avant'], [1, 'L’offre d’après']].map(([p, nom]) => h('a', { class: p < 0 ? 'avant' : 'apres', 'aria-label': nom, href: `#candidats/${id}/${ordre[(i + p + ordre.length) % ordre.length]}` }))]));
    const rdv = fini ? undefined : d.entretiens.filter((e) => e.candidatureId === x.id && !e.retour).sort((a, b) => a.debut.localeCompare(b.debut))[0];
    const pas = [
      { k: ['offre'], nom: 'L’offre', fait: Boolean(x.impression), dit: x.impression ? `Gardée, ${libelleCourt(x.impression.le)}` : fini ? 'Pas gardée' : x.lien ? 'À imprimer' : 'Pas de lien', faire: () => ouvrirOffre(x) },
      { k: ['bloque', 'relire'], nom: 'Son CV', fait: Boolean(v?.actuelle) && !v.aLire && !v.proposee, dit: t?.quoi === 'bloque' ? 'Une ligne l’empêche d’avancer' : v?.aLire ? `Nouveau, ${depuis({ depuis: v.actuelle.le })}` : v?.proposee ? `${c.prenom} doit confirmer votre correction` : v?.actuelle ? `Confirmé, ${libelleCourt(v.actuelle.le)}` : 'Pas encore de CV', faire: () => ouvrirCvDe(x) },
      avantEnvoi ? { k: ['feu_vert'], nom: 'Le feu vert', fait: x.etape === 'prete', dit: x.etape === 'prete' ? `${c.prenom} peut envoyer` : t?.quoi === 'feu_vert' ? 'Vous avez lu son CV' : 'Après le CV', faire: v?.actuelle ? () => ouvrirCvDe(x) : null } : null,
      { k: ['patch'], nom: 'Le patch', fait: Boolean(x.documents.patch), dit: x.documents.patch ? `Chez ${c.prenom}` : avantEnvoi ? 'Après l’envoi' : fini ? 'Pas écrit' : 'À écrire', faire: () => ouvrirCandidature(x) },
      rdv ? { k: ['entretien'], nom: rdv.type === 'technique' ? 'L’entretien technique' : 'L’entretien RH', fait: Boolean(rdv.questions) || passe(rdv), dit: ditEntretien(rdv), faire: () => reglerEntretien(rdv) } : null,
    ].filter(Boolean);
    const suivante = file.find((y) => y.candidatureId !== x.id), autres = DOCUMENTS.filter(([k]) => k !== 'patch').map(([, n]) => n).join(', ');
    blocs.ecrire.replaceChildren(h('h2', { class: 'grand centre' }, x.entreprise), h('p', { class: 'sous centre' }, `${x.poste}. ${ETAPES[x.etape]}.`),
      h('div', { class: 'pas-o' }, pas.map((p) => { const ici = t && !t.jusqua && p.k.includes(t.quoi), texte = [h('b', {}, p.nom), h('span', {}, p.dit)]; return ici ? h('section', { class: 'ici' }, h('i', { 'aria-hidden': 'true' }), texte, h('button', { type: 'button', class: 'blanc-c', onclick: p.faire }, geste(t)), plusTard(t)) : h('button', { type: 'button', class: p.fait ? 'fait' : '', disabled: !p.faire, onclick: p.faire }, h('i', { 'aria-hidden': 'true' }), texte); })),
      t && !t.jusqua ? '' : h('div', { class: 'apres-o' }, h('p', {}, t ? `Elle revient à ${heureTexte(t.jusqua)}.` : fini ? 'Cette candidature est finie.' : 'Rien à faire ici pour vous.'), suivante ? h('a', { class: 'principal', href: adresse(id, suivante) }, `Ensuite, ${suivante.titre}`) : h('a', { class: 'principal', href: '#a-traiter' }, 'Revenir à À traiter')),
      h('button', { type: 'button', class: 'lien centre-o', onclick: () => ouvrirCandidature(x) }, autres));
  }
  const ouvrirOffre = (x) => imprimer({
    titre: x.entreprise, sous: `L’offre. ${x.poste}`, prenom: c.prenom, lien: x.lien, impression: x.impression, fermer: lireCandidatures,
    async lire() { let pdf = '', de = 0; while (de !== null) { const r = await ctx.api.post(m('candidatures', '/impression'), { id: x.id, de }); pdf += r.pdf; de = r.suite; } return pdf; },
    async envoyer({ empreinte, morceaux, pages, texte }, suivre) {
      let faits = 0; const reste = morceaux.map((morceau, i) => ({ morceau, i }));
      await Promise.all(Array.from({ length: 3 }, async () => { for (let p; (p = reste.shift());) { await ctx.api.put(m('candidatures', '/impression/morceau'), { id: x.id, empreinte, ...p }); suivre(++faits / morceaux.length); } }));
      await ctx.api.put(m('candidatures', '/impression'), { id: x.id, empreinte, morceaux: morceaux.length, pages, texte }); ctx.annoncer(`L’offre est gardée. ${c.prenom} peut la relire.`);
    },
  });
  const ouvrirCandidature = (x) => ecrire({
    titre: x.entreprise, sous: x.poste, prenom: c.prenom, cle: `${id}:${x.id}`, pages: DOCUMENTS.map(([k, nom]) => ({ k, nom, forme: k === 'patch' ? 'patch' : ['lettre', 'message'].includes(k) ? 'courrier' : 'page', texte: x.documents[k] ?? '' })),
    lien: x.lien,
    async garder(k, texte) { const r = await ctx.api.put(m('candidatures', '/document'), { id: x.id, quoi: k, texte, version: x.versionDocuments }); x.documents = r.documents; x.versionDocuments = r.versionDocuments; },
    relire: async () => { await lireCandidatures(); const y = d.candidatures.find((z) => z.id === x.id); Object.assign(x, y); return x.documents; }, fermer: lireCandidatures,
  });

  // -------------------------------------------------------------------------------- les CV
  const apresCv = async () => { await Promise.all([lireCv(), lireCandidatures()]); };
  async function lireCv() {
    d.cv = await ctx.api.get(m('cv'));
    const etat = (v) => (d.cv.aides.some((a) => a.id === v.id) ? `${c.prenom} est bloqué sur une ligne` : v.aLire ? `${c.prenom} l’a changé, ${libelleCourt(v.actuelle.le)}` : v.proposee ? `En attente de la réponse de ${c.prenom}` : `Confirmé, ${libelleCourt(v.actuelle.le)}`);
    blocs.cv.replaceChildren(h('h3', {}, 'Ses CV de base.'), h('div', { class: 'liste-d' }, d.cv.bases.map((v) => ligne(v.domaine, etat(v), () => ouvrirBase(v), v.aLire || d.cv.aides.some((a) => a.id === v.id)))),
      ajouter('Ajouter un CV de base', () => { const o = h('input', { maxlength: '60', placeholder: 'Gestion de projet', autocomplete: 'off' }); demander('Un CV par domaine', [champ('Domaine', o)], 'Ouvrir l’atelier', async () => { if (!o.value.trim()) throw Object.assign(new Error(), { message: '' }); setTimeout(() => ouvrirBase({ domaine: o.value.trim(), actuelle: null, proposee: null, version: 0 })); }); }),
      ajouter(d.cv.consignes ? 'Vos consignes pour Claude' : 'Écrire vos consignes pour Claude', async () => {
        const r = await ctx.api.get(m('cv', '/consignes')), z = h('textarea', { rows: '12', spellcheck: 'true' }); z.value = r.texte;
        demander('Vos consignes', [h('p', { class: 'sous' }, 'Les mêmes pour tous vos candidats. Elles partent avec leur CV et l’offre, quand ils touchent « Tout copier pour Claude ».'), champ('Le texte', z)], 'Enregistrer', async () => { await ctx.api.put(m('cv', '/consignes'), { texte: z.value, version: r.version }); await lireCv(); ctx.annoncer('C’est enregistré pour tous.'); });
      }));
  }
  /** Ouvre l'atelier sur la version la plus récente : celle où il est bloqué, celle qu'on lui a proposée, ou la sienne. */
  async function ouvrirAtelier({ v, vers, titre, sous, nom, offre, feuVert, feuAvecEnvoi }) {
    const aide = d.cv.aides.find((a) => a.id === (v?.id ?? vers.candidatureId)), e = v?.proposee ?? v?.actuelle;
    try {
      const code = aide?.code ?? (e ? (await ctx.api.post(m('cv', '/lire'), { empreinte: e.empreinte })).code : '');
      if (v?.aLire) v = await ctx.api.put(m('cv', '/vu'), { id: v.id });
      atelier({
        titre, sous, prenom: c.prenom, nom, offre, code, faute: aide ? { ligne: aide.ligne, dit: aide.dit } : null, reference: v?.actuelle?.empreinte ?? null, cle: `${id}:cv:${v?.id ?? vers.candidatureId ?? vers.domaine}`,
        departs: d.cv.bases.filter((b) => b.id !== v?.id).map((b) => ({ nom: b.domaine, code: async () => (await ctx.api.post(m('cv', '/lire'), { empreinte: (b.proposee ?? b.actuelle).empreinte })).code })),
        fabriquer: (x) => ctx.api.post(m('cv', '/fabriquer'), { code: x }), lire: (empreinte) => ctx.api.post(m('cv', '/lire'), { empreinte }),
        async envoyer(empreinte, image) { await ctx.api.put(m('cv', '/proposer'), { empreinte, vignette: image, version: v?.version ?? 0, ...vers }); await feuAvecEnvoi?.(); ctx.annoncer(`C’est chez ${c.prenom}. Rien ne change tant que vous n’avez pas son accord.`); },
        analyse: v?.analyse ?? null, garderAnalyse: v ? async (a) => { v = await ctx.api.put(m('cv', '/analyse'), { id: v.id, version: v.version, analyse: a }); } : null,
        feuVert: feuVert ?? null, fermer: apresCv,
      });
    } catch (x) { ctx.signaler(x); }
  }
  const ouvrirBase = (v) => ouvrirAtelier({ v: v.id ? v : null, vers: v.id ? { id: v.id } : { domaine: v.domaine }, titre: v.domaine, sous: 'CV de base', nom: v.domaine });
  function ouvrirCvDe(x) {
    const vert = async () => { await ctx.api.put(m('candidatures', '/feu-vert'), { id: x.id, version: x.version }); };
    return ouvrirAtelier({ v: d.cv.offres.find((v) => v.candidatureId === x.id) ?? null, vers: { candidatureId: x.id }, titre: x.entreprise, sous: `Son CV. ${x.poste}`, nom: x.entreprise, offre: x.documents.offre, ...(x.etape === 'a_relire' ? { feuVert: async () => { await vert(); ctx.annoncer(`Feu vert donné. ${c.prenom} peut postuler.`); }, feuAvecEnvoi: vert } : {}) });
  }

  // -------------------------------------------------------------------------------- les entretiens
  const passe = (e) => Date.parse(e.debut) <= Date.now();
  /** Une fois passé, ou la candidature finie, il n'y a plus de questions à écrire. */
  const ditEntretien = (e) => `${quand(e.debut)}. ${e.finie ? 'Candidature finie' : passe(e) ? 'Pas encore raconté' : e.questions ? 'Questions prêtes' : 'Questions à écrire'}`;
  async function lireEntretiens() {
    d.entretiens = (await ctx.api.get(m('entretiens'))).entretiens; dessinerEntretiens();
  }
  function dessinerEntretiens() {
    const dit = { bien: 'Ça s’est bien passé', moyen: 'Moyen', difficile: 'Difficile' }, suite = { semaine: 'réponse cette semaine', plus_tard: 'réponse plus tard', pas_dit: 'aucune date donnée' };
    blocs.entretiens.replaceChildren(h('h3', {}, 'Ses entretiens.'), h('div', { class: 'liste-d' }, d.entretiens.map((e) => ligne(e.entreprise, e.retour ? `${dit[e.retour.ressenti]}, ${suite[e.retour.suite]}${e.retour.mot ? `. « ${e.retour.mot} »` : ''}` : ditEntretien(e), () => reglerEntretien(e), !e.retour && !e.finie && !e.questions && Date.parse(e.debut) > Date.now()))),
      d.candidatures.length ? ajouter('Ajouter un entretien', () => reglerEntretien()) : h('p', { class: 'discret' }, 'Ajoutez d’abord une candidature.'));
  }
  function reglerEntretien(e) {
    const qui = h('select', { disabled: Boolean(e) }, d.candidatures.map((x) => h('option', { value: x.id, selected: x.id === e?.candidatureId }, x.entreprise))), type = h('select', {}, h('option', { value: 'rh' }, 'Entretien RH'), h('option', { value: 'technique', selected: e?.type === 'technique' }, 'Entretien technique'));
    const jour = h('input', { type: 'date', value: e ? dateParis(new Date(e.debut)) : '' }), heure = h('input', { type: 'time', value: e ? heureParis(e.debut) : '14:00' }), lieu = h('input', { value: e?.lieu ?? '', maxlength: '300', placeholder: 'Lien de la visio, ou adresse', autocomplete: 'off' });
    const q = h('textarea', { rows: '8', placeholder: 'Parlez-moi de vous.\nSa réponse, en dessous.\n\nPourquoi nous ?\nSa réponse.' }); q.value = e?.questions ?? '';
    demander(e ? e.entreprise : 'Un entretien', [champ('Entreprise', qui), champ('Avec', type), h('div', { class: 'deux-c' }, champ('Jour', jour), champ('Heure', heure)), champ('Où', lieu), champ('À répéter : une question, sa réponse, une ligne vide', q)], 'Enregistrer', async () => {
      const debut = jour.value && heure.value ? new Date(instantParis(jour.value, heure.value)).toISOString() : '';
      await ctx.api.put(m('entretiens'), { ...(e ? { id: e.id, version: e.version } : { candidatureId: qui.value }), type: type.value, debut, lieu: lieu.value, questions: q.value }); await lireEntretiens(); await lireCandidatures(); ctx.annoncer(`C’est chez ${c.prenom}.`);
    });
  }

  // -------------------------------------------------------------------------------- les rendez-vous
  const RDV = { point: 'Un point', premier_cv: 'Premier CV', codes: 'Les codes du technique', simulation_rh: 'Répétition RH', simulation_technique: 'Répétition technique', metier: 'Quelqu’un du métier', negociation: 'Négocier' };
  const nomRdv = (r) => [RDV[r.type], r.entreprise].filter(Boolean).join(', '), aVenir = (r) => r.etat === 'fixe' && !r.fini;
  const ditRdv = (r) => (r.etat === 'demande' ? 'Attend des heures' : r.etat === 'propose' ? (r.propose.some((x) => Date.parse(x) > Date.now()) ? `${c.prenom} doit choisir une heure` : 'Les heures proposées sont passées') : r.etat === 'sans_personne' ? 'Une répétition lui est proposée' : r.etat === 'annule' ? 'Annulé' : aVenir(r) ? `${quand(r.debut)}${r.avec ? `, avec ${r.avec.prenom}` : ''}` : r.absent ? `${quand(r.debut)}. Absent` : r.bilan ? `${quand(r.debut)}. C’est écrit` : `${quand(r.debut)}. À raconter`);
  const apresRdv = () => Promise.all([lireRdv(), lireCandidatures()]);
  async function lireRdv() {
    d.rendezvous = (await ctx.api.get(m('rendez-vous'))).rendezvous;
    const l = d.rendezvous.filter((r) => r.etat !== 'annule'), devant = l.filter((r) => !r.fini), derriere = l.filter((r) => r.fini).reverse();
    blocs['rendez-vous'].replaceChildren(h('h3', {}, 'Ses rendez-vous.'), h('div', { class: 'liste-d' }, [...devant, ...derriere].map((r) => ligne(nomRdv(r), ditRdv(r), () => ouvrirRdv(r), r.etat === 'demande' || (r.fini && !r.bilan && !r.absent)))), ajouter('Lui proposer un rendez-vous', () => proposer()));
  }
  const heureCh = (nom, iso) => { const jour = h('input', { type: 'date', value: iso ? dateParis(new Date(iso)) : '', 'aria-label': `${nom}, le jour` }), heure = h('input', { type: 'time', step: '300', value: iso ? heureParis(iso) : '18:00', 'aria-label': `${nom}, l’heure` }); return { el: h('div', { class: 'deux-c' }, jour, heure), lire: () => (jour.value && heure.value ? new Date(instantParis(jour.value, heure.value)).toISOString() : null) }; };
  /** Des heures hors agenda : pour une demande, ou à votre initiative. */
  function proposer(r) {
    const type = h('select', {}, Object.entries(RDV).map(([k, n]) => h('option', { value: k }, n))), qui = h('select', {}, h('option', { value: '' }, 'Aucune en particulier'), d.candidatures.map((x) => h('option', { value: x.id }, x.entreprise)));
    const heures = [], lieu = h('div', { class: 'heures-d' }), encore = ajouter('Ajouter une autre heure', () => plusUne());
    // Un champ de date vide n'affiche rien sur iPhone : on part de demain, et on n'ajoute une ligne que si on la veut.
    const plusUne = (iso) => { const x = heureCh(`Heure ${heures.length + 1}`, iso ?? heures.at(-1)?.lire() ?? new Date(instantParis(ajouterJours(dateParis(new Date()), 1), '18:00')).toISOString()); heures.push(x); lieu.append(x.el); encore.hidden = heures.length >= 6; };
    (r?.propose?.length ? r.propose : [undefined]).forEach((x) => plusUne(x)); const t = (x, max, ph) => h('input', { value: x ?? '', maxlength: max, placeholder: ph, autocomplete: 'off' });
    const prenom = t(r?.avec?.prenom, '40', 'Nora'), metier = t(r?.avec?.metier, '80', 'Cheffe de projet'), chez = t(r?.avec?.entreprise, '80', 'Facultatif'), lien = t(r?.avec ? r.lien : '', '800', 'https://meet.google.com/…'), mot = t(r?.mot, '400', 'Facultatif');
    const personne = h('div', { class: 'saisie' }, champ('Son prénom', prenom), champ('Son métier', metier), champ('Son entreprise', chez), champ('Le lien de la visio', lien)), suivre = () => { personne.hidden = (r?.type ?? type.value) !== 'metier'; }; type.addEventListener('change', suivre); suivre();
    demander(r ? nomRdv(r) : 'Lui proposer un rendez-vous', [r ? (r.sujet ? h('p', { class: 'cite' }, r.sujet) : null) : [champ('Quoi', type), champ('Pour', qui)], personne, h('p', { class: 'sous' }, `${c.prenom} choisit parmi vos heures. Une seule suffit.`), lieu, encore, champ(`Un mot pour ${c.prenom}`, mot),
      r?.type === 'metier' && r.etat === 'demande' ? h('button', { type: 'button', class: 'lien', onclick: (e) => essayer(e.currentTarget, async () => { await ctx.api.put(m('rendez-vous', '/personne'), { id: r.id, version: r.version }); document.getElementById('dialogue').close(); await apresRdv(); }, `C’est dit à ${c.prenom}. Une répétition avec vous lui est proposée.`) }, 'Personne n’est libre') : null], 'Proposer', async () => {
      await ctx.api.put(m('rendez-vous', '/proposer'), { ...(r ? { id: r.id, version: r.version } : { type: type.value, candidatureId: qui.value || null }), heures: heures.map((x) => x.lire()).filter(Boolean), mot: mot.value, ...((r?.type ?? type.value) === 'metier' ? { lien: lien.value, avec: { prenom: prenom.value, metier: metier.value, entreprise: chez.value } } : {}) });
      await apresRdv(); ctx.annoncer(`C’est chez ${c.prenom}.`);
    });
  }
  function ouvrirRdv(r) {
    if (!r) return;
    if (['demande', 'propose', 'sans_personne'].includes(r.etat)) { proposer(r); return; }
    if (r.fini) { raconter(r); return; }
    ctx.api.put(m('rendez-vous', '/vu'), { id: r.id }).then(lireCandidatures).catch(() => {});
    const mot = h('input', { maxlength: '400', autocomplete: 'off', placeholder: 'Je dois décaler, choisissez une autre heure.' });
    demander(nomRdv(r), [h('p', { class: 'gros' }, `${quand(r.debut)}.`), h('p', { class: 'sous' }, `${r.minutes === 60 ? 'Une heure' : `${r.minutes} minutes`}, avec ${r.avec ? `${r.avec.prenom}, ${r.avec.metier}` : r.prenom}.`), r.sujet ? h('p', { class: 'cite' }, r.sujet) : null, r.lien ? h('a', { class: 'principal', href: r.lien, target: '_blank', rel: 'noopener noreferrer' }, 'Rejoindre la visio') : null, h('details', { class: 'annuler-d' }, h('summary', {}, 'Annuler ce rendez-vous'), champ(`Dites-lui pourquoi`, mot), h('button', { class: 'danger' }, 'Annuler'))], null, async () => { await ctx.api.put(m('rendez-vous', '/annuler'), { id: r.id, mot: mot.value, version: r.version }); await apresRdv(); ctx.annoncer(`C’est annulé. ${c.prenom} voit votre mot.`); });
  }
  /** Trois cases, et il sait quoi faire avant la prochaine fois. */
  function raconter(r) {
    const z = (v, ph) => { const x = h('textarea', { rows: '3', maxlength: '2000', placeholder: ph, class: 'court' }); x.value = v ?? ''; return x; }, bien = z(r.bilan?.bien, 'Clair dès la première phrase.'), travailler = z(r.bilan?.travailler, 'La fin : conclure sans s’excuser.'), aFaire = z(r.bilan?.faire, 'Une ligne par chose à faire.');
    demander(nomRdv(r), [h('p', { class: 'sous' }, `${quand(r.debut)}. ${c.prenom} lira ces lignes.`), r.retour ? h('p', { class: 'cite' }, r.retour.mot) : null, champ('Ce qui va', bien), champ('Ce qu’on travaille', travailler), champ('D’ici la prochaine fois', aFaire),
      r.bilan || r.absent ? null : h('button', { type: 'button', class: 'lien', onclick: (e) => essayer(e.currentTarget, async () => { await ctx.api.put(m('rendez-vous', '/absent'), { id: r.id, version: r.version }); document.getElementById('dialogue').close(); await apresRdv(); }, 'C’est noté, pour l’équipe seulement.') }, `${c.prenom} n’est pas venu(e)`)], `Mettre chez ${c.prenom}`, async () => {
      await ctx.api.put(m('rendez-vous', '/bilan'), { id: r.id, bien: bien.value, travailler: travailler.value, faire: aFaire.value, version: r.version }); await apresRdv(); ctx.annoncer(`C’est chez ${c.prenom}.`);
    });
  }

  // -------------------------------------------------------------------------------- les messages
  // Lus : « À traiter » suit, et la carte du haut aussi. Elle change de taille au-dessus de la conversation : on garde l'œil où il est.
  const apresLecture = async () => {
    const haut = () => blocs.messages.getBoundingClientRect().top, tout = await ctx.api.get(`${base}/a-faire`).catch(() => null); ctx.actualiserConflits();
    if (!tout || !blocs.messages.isConnected) return;
    d.autres = tout.filter((t) => !t.candidatureId); combien = d.taches.filter((t) => !t.jusqua).length + d.autres.length;
    const avant = haut(); montrerListe(); scrollBy({ top: haut() - avant, behavior: 'instant' });
  };
  const parole = offre ? null : creerConversation({
    lus: apresLecture, moi: 'equipe', autre: c.prenom, clair: true, dire: (t) => ctx.annoncer(t), memoire: memoireDe(id),
    api: (methode, chemin = '', corps) => ctx.api[methode.toLowerCase()](m('messages', chemin), corps),
  });
  if (parole) { blocs.messages.className = 'bloc parole'; blocs.messages.append(parole.el); }

  // -------------------------------------------------------------------------------- ce qui bloquait, le paiement
  async function lireParcours() {
    d.parcours = await ctx.api.get(m('parcours'));
    const points = d.parcours.bloquait.split('\n').filter(Boolean).map((l) => l.split('>').map((x) => x.trim()));
    const garder = async (x) => { await ctx.api.put(m('parcours'), { bloquait: d.parcours.bloquait, acompte: d.parcours.acompte, solde: d.parcours.solde, ...x, version: d.parcours.version }); await lireParcours(); };
    const paires = h('div', { class: 'paires' }), sans = (t) => t.replaceAll('>', ' ').trim();
    const paire = ([a = '', b = ''] = []) => { const x = h('input', { value: a, maxlength: '120', placeholder: 'Ce qui bloquait', 'aria-label': 'Ce qui bloquait' }), y = h('input', { value: b, maxlength: '160', placeholder: 'Ce qui a changé', 'aria-label': 'Ce qui a changé' }); paires.append(h('div', {}, x, y)); return x; };
    points.forEach(paire); if (!points.length) paire();
    blocs.bloquait.replaceChildren(h('h3', {}, 'Ce qui bloquait.'), paires, ajouter('Ajouter un point', () => paire().focus()), h('button', { type: 'button', class: 'principal', onclick: (e) => essayer(e.currentTarget, () => garder({ bloquait: [...paires.children].map((p) => [...p.children].map((i) => sans(i.value))).filter(([a]) => a).map(([a, b]) => (b ? `${a} > ${b}` : a)).join('\n') }), `C’est chez ${c.prenom}.`) }, 'Enregistrer'));
    const choix = (nom, cle, valeurs) => h('div', { class: 'choix', role: 'group', 'aria-label': nom }, h('p', {}, nom), h('div', {}, valeurs.map(([v, t]) => h('button', { type: 'button', 'aria-pressed': String(d.parcours[cle] === v), onclick: (e) => essayer(e.currentTarget, () => garder({ [cle]: v }), 'C’est noté.') }, t))));
    blocs.argent.replaceChildren(h('h3', {}, 'Le paiement.'), choix('50 €, au premier CV', 'acompte', [['a_venir', 'À venir'], ['attendu', 'Attendu'], ['recu', 'Reçu']]), choix('Le reste, à la signature', 'solde', [['sans_objet', 'À venir'], ['attendu', 'Attendu'], ['recu', 'Reçu']]));
  }

  // -------------------------------------------------------------------------------- l'accès
  function montrerAcces(x) {
    const faire = (geste, dit) => (e) => essayer(e.currentTarget, async () => montrerAcces(await ctx.api.post(`${base}/${geste}`, {})), dit);
    const suspendu = x.etat === 'suspendu';
    blocs.acces.replaceChildren(h('h3', {}, suspendu ? 'Accès fermé.' : 'Son accès.'), h('p', { class: 'sous' }, x.email), suspendu ? h('button', { type: 'button', class: 'principal', onclick: faire('reouverture', 'C’est rouvert.') }, 'Rouvrir') : h('div', { class: 'acces-d' }, h('button', { type: 'button', class: 'lien', onclick: faire('invitation', 'L’invitation est repartie.') }, 'Renvoyer l’invitation'),
      h('button', { type: 'button', class: 'lien', onclick: () => { const fermer = ctx.dialogue(`Fermer l’accès de ${c.prenom} ?`, h('p', { class: 'sous' }, 'Tous ses appareils sont déconnectés. Son dossier est gardé, et vous pouvez rouvrir quand vous voulez.'), h('div', { class: 'actions' }, h('button', { type: 'button', class: 'lien', onclick: () => fermer() }, 'Non'), h('button', { type: 'button', class: 'danger', onclick: async (e) => { await faire('suspension', 'L’accès est fermé.')(e); fermer(); } }, 'Fermer son accès'))); } }, 'Fermer l’accès')));
  }

  // Une partie en panne le dit chez elle ; les autres restent utilisables.
  const poser = async (bloc, lire) => { try { await lire(); } catch (e) { if (e.statut === 401) throw e; bloc.replaceChildren(h('p', { class: 'discret' }, messageErreur(e)), ajouter('Réessayer', () => poser(bloc, lire))); } };
  montrerAcces(c);
  d = { candidatures: [], taches: [], autres: [], rendezvous: [], cv: { bases: [], offres: [], aides: [] }, entretiens: [] };
  await Promise.all([Promise.all([poser(blocs.cv, lireCv), poser(blocs.entretiens, lireEntretiens), offre ? null : poser(blocs['rendez-vous'], lireRdv)]).then(() => poser(blocs.ecrire, lireCandidatures)).then(() => poser(blocs.entretiens, async () => dessinerEntretiens())), offre ? null : poser(blocs.bloquait, lireParcours)]);
  if (partie) requestAnimationFrame(() => blocs[partie].scrollIntoView({ block: 'start', behavior: 'instant' }));
  if (precis) { const r = d.rendezvous.find((x) => x.id === precis); if (r) ouvrirRdv(r); }
  return () => { arreter?.(); parole?.arreter(); document.querySelector('dialog.ecrire')?.remove(); };
}
