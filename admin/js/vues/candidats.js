// Les candidats : ce qui vous reste à écrire pour chacun, et tout son dossier.
import { h, champ } from '../dom.js';
import { RECHERCHES } from '../mots.js';
import { dateParis, heureParis, heureTexte, instantParis, libelleCourt } from '../paris.js';
import { messageErreur } from '../api.js';
import { atelier } from '../atelier.js';
import { imprimer } from '../impression.js';
import { ecrire } from '../ecrire.js';

const ETAPES = { a_relire: 'À relire', prete: 'Feu vert donné', envoyee: 'Envoyée', relancee: 'Relancée', entretien: 'Entretien', proposition: 'Proposition', signee: 'Signée', refusee: 'Refusée' };
const DOCUMENTS = [['patch', 'Patch'], ['lettre', 'Lettre'], ['message', 'Recruteur'], ['entreprise', 'Entreprise']];
const RELIRE_MS = 20_000;
const pluriel = (n, un, des) => (n > 1 ? `${n} ${des}` : un);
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
    const fini = (x) => ['refusee', 'signee'].includes(x.etape), avantEnvoi = (x) => ['a_relire', 'prete'].includes(x.etape), sansPatch = (x) => !x.documents.patch && !fini(x) && !avantEnvoi(x);
    const cvDe = (x) => d.cv.offres?.find((v) => v.candidatureId === x.id), bloque = (x) => d.cv.aides?.some((a) => a.id === x.id);
    const dit = (x) => { const v = cvDe(x); return bloque(x) ? `${c.prenom} est bloqué sur une ligne` : !v ? 'Pas encore de CV' : v.aLire ? 'Nouveau, à lire' : v.proposee ? `En attente de la réponse de ${c.prenom}` : x.etape === 'a_relire' ? 'Lu, feu vert à donner' : `Confirmé, ${libelleCourt(v.actuelle.le)}`; };
    const cvAttend = (x) => bloque(x) || cvDe(x)?.aLire || (x.etape === 'a_relire' && cvDe(x)?.actuelle && !cvDe(x).proposee), aImprimer = (x) => Boolean(x.lien) && !x.impression && !fini(x), i = d.candidatures.filter(aImprimer).length, n = d.candidatures.filter(cvAttend).length, k = d.candidatures.filter(sansPatch).length;
    const phrase = [i ? pluriel(i, 'une offre à imprimer', 'offres à imprimer') : null, n ? pluriel(n, 'un CV à lire', 'CV à lire') : null, k ? pluriel(k, 'un patch à écrire', 'patchs à écrire') : null].filter(Boolean).join(', ');
    blocs.ecrire.replaceChildren(h('h3', {}, phrase ? `${phrase[0].toLocaleUpperCase('fr')}${phrase.slice(1)}.` : 'Ses candidatures.'),
      h('div', { class: 'offres-d' }, [...d.candidatures].sort((a, b) => Number(aImprimer(b)) - Number(aImprimer(a)) || Number(cvAttend(b)) - Number(cvAttend(a)) || Number(sansPatch(b)) - Number(sansPatch(a))).map((x) => {
        const faits = DOCUMENTS.filter(([q]) => x.documents[q]).map(([, t]) => t);
        return h('article', {}, h('p', { class: 'offre-t' }, h('b', {}, x.entreprise), h('span', {}, `${x.poste}. ${ETAPES[x.etape]}.`)), h('div', {}, h('button', { type: 'button', class: aImprimer(x) ? 'attend' : '', onclick: () => ouvrirOffre(x) }, h('b', {}, 'L’offre'), h('span', {}, x.impression ? `Gardée, ${libelleCourt(x.impression.le)}` : x.lien ? 'À imprimer' : 'Pas de lien')), h('button', { type: 'button', class: cvAttend(x) ? 'attend' : '', onclick: () => ouvrirCvDe(x) }, h('b', {}, 'Son CV'), h('span', {}, dit(x))), h('button', { type: 'button', class: sansPatch(x) ? 'attend' : '', onclick: () => ouvrirCandidature(x) }, h('b', {}, 'Son dossier'), h('span', {}, faits.length ? faits.join(', ') : 'Rien d’écrit'))));
      })),
      ajouter('Ajouter une candidature', () => { const e = h('input', { maxlength: '80', autocomplete: 'off' }), p = h('input', { maxlength: '120', autocomplete: 'off' }), l = h('input', { type: 'url', placeholder: 'https://', autocomplete: 'off' }); demander('Une candidature', [champ('Entreprise', e), champ('Poste', p), champ('Lien de l’offre, facultatif', l)], 'Ajouter', async () => { const x = await ctx.api.post(m('candidatures'), { entreprise: e.value, poste: p.value, lien: l.value }); await lireCandidatures(); setTimeout(() => ouvrirCandidature(x)); }); }));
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
  d = { candidatures: [], cv: { bases: [], offres: [], aides: [] }, entretiens: [] };
  await Promise.all([poser(blocs.cv, lireCv).then(() => poser(blocs.ecrire, lireCandidatures)).then(() => poser(blocs.entretiens, lireEntretiens)), lireMessages().catch(ctx.signaler), poser(blocs.bloquait, lireParcours)]);
  const minuteur = setInterval(() => { if (!document.hidden) lireMessages().catch(() => {}); }, RELIRE_MS);
  return () => { clearInterval(minuteur); document.querySelector('dialog.ecrire')?.remove(); };
}
