// Les candidats : ce qui vous reste à écrire pour chacun, et tout son dossier.
import { h, champ } from '../dom.js';
import { RECHERCHES } from '../mots.js';
import { dateParis, heureParis, heureTexte, instantParis, libelleCourt } from '../paris.js';
import { messageErreur } from '../api.js';
import { ecrire } from '../ecrire.js';

const ETAPES = { envoyee: 'Envoyée', relancee: 'Relancée', entretien: 'Entretien', proposition: 'Proposition', signee: 'Signée', refusee: 'Refusée' };
const DOCUMENTS = [['patch', 'Patch'], ['cv', 'CV'], ['lettre', 'Lettre'], ['message', 'Recruteur'], ['offre', 'Offre'], ['entreprise', 'Entreprise']];
const RELIRE_MS = 20_000;
const quand = (iso) => `${libelleCourt(iso)}, ${heureTexte(iso)}`;
const venue = (c) => (c.etat === 'suspendu' ? 'Accès fermé' : c.derniereVisite ? `Dernière visite ${libelleCourt(c.derniereVisite).replace(/\.$/, '')}` : c.inviteLe ? 'Invitation envoyée, pas encore de visite' : 'Invitation pas encore partie');

export const monter = (el, ctx, id) => (id ? dossier(el, ctx, id) : liste(el, ctx));

async function liste(el, ctx) {
  const tous = await ctx.api.get('/v1/admin/candidats'), n = tous.filter((c) => c.aFaire.length).length;
  const noms = ['Tout est écrit.', 'Une personne vous attend.'], titre = !tous.length ? 'Vos candidats.' : noms[n] ?? `${n} personnes vous attendent.`;
  el.append(h('h2', { class: 'grand centre' }, titre));
  if (!tous.length) { el.append(h('p', { class: 'sous centre' }, 'Dites oui à quelqu’un après un échange : Les Coulisses s’ouvrent pour lui, et son dossier arrive ici.')); return; }
  el.append(h('div', { class: 'personnes' }, tous.map((c) => h('a', { class: `personne${c.aFaire.length ? ' attend' : ''}`, href: `#candidats/${c.id}` }, h('b', {}, c.prenom), h('span', {}, c.aFaire.length ? c.aFaire.map((t, i) => (i ? t[0].toLocaleLowerCase('fr') + t.slice(1) : t)).join(', ') : venue(c))))));
}

async function dossier(el, ctx, id) {
  const base = `/v1/admin/candidats/${encodeURIComponent(id)}`, m = (module, chemin = '') => `${base}/m/${module}${chemin}`;
  const c = (await ctx.api.get('/v1/admin/candidats')).find((x) => x.id === id);
  if (!c) { el.append(h('h2', { class: 'grand centre' }, 'Ce dossier n’existe plus.'), h('p', { class: 'centre' }, h('a', { class: 'lien', href: '#candidats' }, 'Revenir aux candidats'))); return undefined; }
  let d = {};
  const blocs = { ecrire: h('section', { class: 'bloc' }), cv: h('section', { class: 'bloc' }), entretiens: h('section', { class: 'bloc' }), messages: h('section', { class: 'bloc' }), bloquait: h('section', { class: 'bloc' }), argent: h('section', { class: 'bloc' }), acces: h('section', { class: 'bloc' }) };
  el.append(h('a', { class: 'lien retour', href: '#candidats' }, 'Tous les candidats'), h('h2', { class: 'grand centre' }, c.prenom), h('p', { class: 'sous centre' }, `${RECHERCHES[c.recherche] ?? c.recherche}. ${venue(c)}.`),
    h('div', { class: 'colonnes dossier' }, h('div', {}, blocs.ecrire, blocs.cv, blocs.entretiens), h('div', {}, blocs.messages, blocs.bloquait, blocs.argent, blocs.acces)));

  const essayer = async (bouton, faire, fait) => { bouton.disabled = true; try { await faire(); if (fait) ctx.annoncer(fait); } catch (e) { ctx.signaler(e); } finally { bouton.disabled = false; } };
  const ligne = (nom, sous, geste, manque) => h('button', { type: 'button', class: `rangee-d${manque ? ' manque' : ''}`, onclick: geste }, h('b', {}, nom), h('span', {}, sous));
  const ajouter = (texte, geste) => h('button', { type: 'button', class: 'lien plus-d', onclick: geste }, texte);
  /** Une petite fenêtre avec des champs ; elle garde ce qui est tapé si le serveur refuse. */
  function demander(titre, champs, bouton, envoyer) {
    const erreur = h('p', { class: 'fiche-erreur', role: 'alert' }), ok = h('button', { class: 'principal' }, bouton);
    const fermer = ctx.dialogue(titre, h('form', { class: 'saisie', novalidate: true, onsubmit: async (e) => { e.preventDefault(); ok.disabled = true; erreur.textContent = ''; try { await envoyer(); fermer(); } catch (x) { erreur.textContent = messageErreur(x); } finally { ok.disabled = false; } } }, champs, erreur, ok, h('button', { type: 'button', class: 'lien', onclick: () => fermer() }, 'Fermer')));
  }

  // -------------------------------------------------------------------------------- les candidatures
  async function lireCandidatures() {
    d.candidatures = (await ctx.api.get(m('candidatures'))).candidatures;
    const manque = d.candidatures.filter((x) => !x.documents.patch && !['refusee', 'signee'].includes(x.etape)).length;
    blocs.ecrire.replaceChildren(h('h3', {}, manque ? (manque === 1 ? 'Un patch à écrire.' : `${manque} patchs à écrire.`) : 'Ses candidatures.'),
      h('div', { class: 'liste-d' }, d.candidatures.map((x) => { const faits = DOCUMENTS.filter(([k]) => x.documents[k]).map(([, n]) => n); return ligne(x.entreprise, `${x.poste}. ${ETAPES[x.etape]}. ${faits.length ? faits.join(', ') : 'Rien d’écrit'}`, () => ouvrirCandidature(x), !x.documents.patch && !['refusee', 'signee'].includes(x.etape)); })),
      ajouter('Ajouter une candidature', () => { const e = h('input', { maxlength: '80', autocomplete: 'off' }), p = h('input', { maxlength: '120', autocomplete: 'off' }), l = h('input', { type: 'url', placeholder: 'https://', autocomplete: 'off' }); demander('Une candidature', [champ('Entreprise', e), champ('Poste', p), champ('Lien de l’offre, facultatif', l)], 'Ajouter', async () => { const x = await ctx.api.post(m('candidatures'), { entreprise: e.value, poste: p.value, lien: l.value }); await lireCandidatures(); setTimeout(() => ouvrirCandidature(x)); }); }));
  }
  const ouvrirCandidature = (x) => ecrire({
    titre: x.entreprise, sous: x.poste, prenom: c.prenom, cle: `${id}:${x.id}`, pages: DOCUMENTS.map(([k, nom]) => ({ k, nom, forme: k === 'patch' ? 'patch' : ['lettre', 'message'].includes(k) ? 'courrier' : 'page', texte: x.documents[k] ?? '' })),
    reprises: { cv: (d.cv ?? []).map((v) => ({ nom: v.domaine, texte: v.texte })) }, lien: x.lien,
    async garder(k, texte) { const r = await ctx.api.put(m('candidatures', '/document'), { id: x.id, quoi: k, texte, version: x.versionDocuments }); x.documents = r.documents; x.versionDocuments = r.versionDocuments; },
    relire: async () => { await lireCandidatures(); const y = d.candidatures.find((z) => z.id === x.id); Object.assign(x, y); return x.documents; }, fermer: lireCandidatures,
  });

  // -------------------------------------------------------------------------------- les CV
  async function lireCv() {
    d.cv = (await ctx.api.get(m('cv'))).cv;
    blocs.cv.replaceChildren(h('h3', {}, 'Ses CV.'), h('div', { class: 'liste-d' }, d.cv.map((v) => ligne(v.domaine, v.par === 'candidat' ? `Modifié par ${c.prenom}, ${libelleCourt(v.modifieLe)}` : v.accordLe ? `${c.prenom} a dit : c’est bien moi` : `${c.prenom} ne l’a pas encore validé`, () => ouvrirCv(v)))),
      ajouter('Écrire un CV', () => { const o = h('input', { maxlength: '60', placeholder: 'Gestion de projet', autocomplete: 'off' }); demander('Un CV par domaine', [champ('Domaine', o)], 'Écrire', async () => { if (!o.value.trim()) throw Object.assign(new Error(), { message: '' }); setTimeout(() => ouvrirCv({ domaine: o.value.trim(), texte: '', version: 0 })); }); }));
  }
  const ouvrirCv = (v) => ecrire({
    titre: v.domaine, sous: 'CV', prenom: c.prenom, cle: `${id}:cv:${v.id ?? v.domaine}`, pages: [{ k: 'cv', nom: 'CV', forme: 'page', texte: v.texte }],
    reprises: { cv: d.cv.filter((x) => x.id !== v.id).map((x) => ({ nom: x.domaine, texte: x.texte })) },
    async garder(_k, texte) { Object.assign(v, await ctx.api.put(m('cv'), { ...(v.id ? { id: v.id } : {}), domaine: v.domaine, texte, version: v.version })); },
    relire: async () => { await lireCv(); Object.assign(v, d.cv.find((x) => x.id === v.id)); return { cv: v.texte }; }, fermer: lireCv,
  });

  // -------------------------------------------------------------------------------- les entretiens
  async function lireEntretiens() {
    d.entretiens = (await ctx.api.get(m('entretiens'))).entretiens;
    const dit = { bien: 'Ça s’est bien passé', moyen: 'Moyen', difficile: 'Difficile' }, suite = { semaine: 'réponse cette semaine', plus_tard: 'réponse plus tard', pas_dit: 'aucune date donnée' };
    blocs.entretiens.replaceChildren(h('h3', {}, 'Ses entretiens.'), h('div', { class: 'liste-d' }, d.entretiens.map((e) => ligne(e.entreprise, e.retour ? `${dit[e.retour.ressenti]}, ${suite[e.retour.suite]}${e.retour.mot ? `. « ${e.retour.mot} »` : ''}` : `${quand(e.debut)}. ${e.questions ? 'Questions prêtes' : 'Questions à écrire'}`, () => reglerEntretien(e), !e.retour && !e.questions && Date.parse(e.debut) > Date.now()))),
      d.candidatures.length ? ajouter('Ajouter un entretien', () => reglerEntretien()) : h('p', { class: 'discret' }, 'Ajoutez d’abord une candidature.'));
  }
  function reglerEntretien(e) {
    const qui = h('select', { disabled: Boolean(e) }, d.candidatures.map((x) => h('option', { value: x.id, selected: x.id === e?.candidatureId }, x.entreprise))), type = h('select', {}, h('option', { value: 'rh' }, 'Entretien RH'), h('option', { value: 'technique', selected: e?.type === 'technique' }, 'Entretien technique'));
    const jour = h('input', { type: 'date', value: e ? dateParis(new Date(e.debut)) : '' }), heure = h('input', { type: 'time', value: e ? heureParis(e.debut) : '14:00' }), lieu = h('input', { value: e?.lieu ?? '', maxlength: '300', placeholder: 'Lien de la visio, ou adresse', autocomplete: 'off' });
    const q = h('textarea', { rows: '8', placeholder: 'Parlez-moi de vous.\nSa réponse, en dessous.\n\nPourquoi nous ?\nSa réponse.' }); q.value = e?.questions ?? '';
    demander(e ? e.entreprise : 'Un entretien', [champ('Entreprise', qui), champ('Avec', type), h('div', { class: 'deux-c' }, champ('Jour', jour), champ('Heure', heure)), champ('Où', lieu), champ('À répéter : une question, sa réponse, une ligne vide', q)], 'Enregistrer', async () => {
      const debut = jour.value && heure.value ? new Date(instantParis(jour.value, heure.value)).toISOString() : '';
      await ctx.api.put(m('entretiens'), { ...(e ? { id: e.id, version: e.version } : { candidatureId: qui.value }), type: type.value, debut, lieu: lieu.value, questions: q.value }); await lireEntretiens(); ctx.annoncer(`C’est chez ${c.prenom}.`);
    });
  }

  // -------------------------------------------------------------------------------- les messages
  let envoi = '', vus = 0;
  const fil = h('div', { class: 'fil-d', role: 'log', 'aria-label': `Messages avec ${c.prenom}`, tabindex: '0' }), mot = h('textarea', { rows: '2', maxlength: '4000', 'aria-label': `Écrire à ${c.prenom}`, placeholder: `Écrire à ${c.prenom}` });
  blocs.messages.append(h('h3', {}, 'Vos messages.'), fil, h('form', { class: 'repondre', onsubmit: (e) => { e.preventDefault(); const texte = mot.value.trim(); if (!texte) return; envoi ||= crypto.randomUUID(); essayer(e.submitter, async () => { await ctx.api.post(m('messages'), { texte, envoi }); envoi = ''; mot.value = ''; await lireMessages(); }); } }, mot, h('button', { class: 'principal' }, 'Envoyer')));
  async function lireMessages() {
    const r = await ctx.api.get(m('messages'));
    if (r.messages.length !== vus) { vus = r.messages.length; fil.replaceChildren(...r.messages.map((x) => h('p', { class: x.de === 'equipe' ? 'moi' : '' }, x.texte, h('time', { datetime: x.le }, quand(x.le))))); fil.scrollTop = fil.scrollHeight; }
    fil.hidden = !r.messages.length;
    if (r.nouveaux) await ctx.api.put(m('messages', '/lu'), {});
  }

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
  d = { candidatures: [], cv: [], entretiens: [] };
  await Promise.all([poser(blocs.ecrire, lireCandidatures).then(() => poser(blocs.entretiens, lireEntretiens)), poser(blocs.cv, lireCv), lireMessages().catch(ctx.signaler), poser(blocs.bloquait, lireParcours)]);
  const minuteur = setInterval(() => { if (!document.hidden) lireMessages().catch(() => {}); }, RELIRE_MS);
  return () => { clearInterval(minuteur); document.querySelector('dialog.ecrire')?.remove(); };
}
