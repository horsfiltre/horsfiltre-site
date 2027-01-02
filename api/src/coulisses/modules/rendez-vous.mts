// Les rendez-vous de suivi : un point, une répétition, quelqu'un du métier. Le candidat choisit une heure ouverte, ou demande.
// Trois chemins : il réserve (`fixe`) ; il demande, l'équipe propose des heures (`demande` puis `propose`), il choisit ; il annule.
import { evenementIcs, nouvelIdentifiant } from '../../../../shared/src/index.mts';
import type { Heure } from '../agenda.mts';
import type { ContexteModule, ModuleServeur, Nouvelle, Tache } from '../noyau.mts';
import type { Candidature } from './candidatures.mts';
import type { Entretien } from './entretiens.mts';
import { quandDit } from '../mots.mts';
import { introuvable, lienSur, ligne, objet, refuser, texteLong, version } from './outils.mts';

/** `places` : deux heures de suite pour tout ce qui se répète. `pour` : la candidature est-elle nécessaire ? */
export const TYPES = {
  point: { nom: 'Un point', places: 1, pour: 'libre' }, premier_cv: { nom: 'Premier CV', places: 1, pour: 'aucune' }, codes: { nom: 'Les codes du technique', places: 1, pour: 'exigee' },
  simulation_rh: { nom: 'Répétition RH', places: 2, pour: 'libre' }, simulation_technique: { nom: 'Répétition technique', places: 2, pour: 'exigee' },
  metier: { nom: 'Quelqu’un du métier', places: 2, pour: 'exigee' }, negociation: { nom: 'Négocier', places: 1, pour: 'exigee' },
} as const satisfies Record<string, { nom: string; places: 1 | 2; pour: 'libre' | 'aucune' | 'exigee' }>;
export type Type = keyof typeof TYPES;
export type RendezVous = {
  id: string; type: Type; candidatureId: string | null; etat: 'demande' | 'propose' | 'sans_personne' | 'fixe' | 'annule'; creeLe: string; bougeLe: string;
  /** Ce qu'il veut régler, avec ses mots. Posé avant, le rendez-vous sert mieux. */
  sujet: string; debut: string | null; fin: string | null; creneaux: string[]; accompagnantId: string | null;
  /** La personne du métier : un prénom, son métier, son entreprise. Rien d'autre n'est gardé. */
  avec: { prenom: string; metier: string; entreprise: string } | null; lien: string | null; propose: string[]; mot: string;
  bilan: { bien: string; travailler: string; faire: string; le: string } | null; retour: { mot: string; le: string } | null;
  /** Pour l'équipe seulement. */
  absent: boolean;
};
const MAX_A_VENIR = 3, HEURE = 3_600_000, JOUR = 24 * HEURE, DUREE = (t: Type) => (TYPES[t].places === 2 ? HEURE : HEURE / 2);
const actif = (r: RendezVous, t: number) => ['demande', 'propose'].includes(r.etat) || (r.etat === 'fixe' && Date.parse(r.fin!) > t);
const fini = (r: RendezVous, t: number) => r.etat === 'fixe' && Date.parse(r.fin!) <= t;
const tous = async ({ rayon }: ContexteModule) => rayon.lister<RendezVous>('r-');
const lire = async ({ rayon }: ContexteModule, id: unknown) => (await rayon.lire<RendezVous>(`r-${String(id ?? '')}`)) ?? introuvable('Ce rendez-vous n’existe plus.');
const prisEntretemps = () => refuser('Cette heure vient d’être prise. Choisissez-en une autre.', 409, 'creneau_indisponible');
const garder = ({ rayon, maintenant }: ContexteModule, r: RendezVous, v: number) => rayon.ecrire<RendezVous>(`r-${r.id}`, { ...r, bougeLe: maintenant.toISOString() }, v);

async function vue(c: ContexteModule, equipe: boolean) {
  const noms = new Map((await c.autre('candidatures').lister<Candidature>('c-')).map((f) => [f.valeur.id, f.valeur])), t = c.maintenant.getTime();
  const l = await Promise.all((await tous(c)).map(async ({ valeur: r, version: v }) => {
    const x = r.candidatureId ? noms.get(r.candidatureId) : undefined, { absent, creneaux, accompagnantId, ...reste } = r, lui = accompagnantId ? await c.agenda.qui(accompagnantId) : null;
    return { ...reste, version: v, nom: TYPES[r.type].nom, minutes: DUREE(r.type) / 60_000, entreprise: x?.entreprise ?? null, etoffe: x?.etoffe ?? null, fini: fini(r, t), surAgenda: creneaux.length > 0, prenom: r.avec?.prenom ?? lui?.prenom ?? c.accompagnant, lien: r.lien ?? (lui?.lien || null), ...(equipe ? { absent } : {}) };
  }));
  return { rendezvous: l.sort((a, b) => (a.debut ?? a.creeLe).localeCompare(b.debut ?? b.creeLe)) };
}
/** Un entretien dans les trois jours, pour cette candidature ou n'importe laquelle. */
async function presse(c: ContexteModule, candidatureId: string | null) {
  const t = c.maintenant.getTime(), l = await c.autre('entretiens').lister<Entretien>('e-'); for (const { valeur: e } of l) { c.revoir(Date.parse(e.debut) - 3 * JOUR); c.revoir(Date.parse(e.debut)); }
  return l.some(({ valeur: e }) => !e.retour && (!candidatureId || e.candidatureId === candidatureId) && Date.parse(e.debut) > t && Date.parse(e.debut) - t < 3 * JOUR);
}
async function pourQuoi(c: ContexteModule, o: Record<string, unknown>) {
  const type = Object.hasOwn(TYPES, String(o.type)) ? String(o.type) as Type : refuser('Choisissez un rendez-vous.'), regle = TYPES[type].pour, id = regle === 'aucune' || !o.candidatureId ? null : String(o.candidatureId);
  if (regle === 'exigee' && !id) return refuser('Dites pour quelle candidature.');
  if (id && !(await c.autre('candidatures').lire(`c-${id}`))) return introuvable('Cette candidature n’existe plus.');
  return { type, candidatureId: id };
}
const heureVoulue = async (c: ContexteModule, type: Type, id: unknown, tenus: readonly string[] = []): Promise<Heure> => (await c.agenda.libres(TYPES[type].places, tenus)).find((h) => h.id === id) ?? prisEntretemps();
const fixer = (r: RendezVous, h: Heure): RendezVous => ({ ...r, etat: 'fixe', debut: h.debut, fin: h.fin, creneaux: h.creneaux, accompagnantId: h.accompagnantId, propose: [] });
/** Lui non plus ne peut pas être à deux endroits : ses propres rendez-vous et ses entretiens comptent. */
async function dejaPris(c: ContexteModule, r: RendezVous, debut: string) {
  const a = Date.parse(debut), z = a + DUREE(r.type), croise = (d: string, duree: number) => Date.parse(d) < z && a < Date.parse(d) + duree;
  if ((await tous(c)).some(({ valeur: x }) => x.id !== r.id && x.etat === 'fixe' && croise(x.debut!, DUREE(x.type)))) return refuser('Vous avez déjà un rendez-vous à cette heure.', 409, 'creneau_indisponible');
  if ((await c.autre('entretiens').lister<Entretien>('e-')).some(({ valeur: e }) => !e.retour && croise(e.debut, HEURE))) return refuser('Vous avez un entretien à cette heure.', 409, 'creneau_indisponible');
  return undefined;
}
/** Prend l'heure, puis écrit la fiche. Si la fiche ne s'écrit pas, l'heure est rendue : jamais d'heure perdue pour les autres. */
async function prendre(c: ContexteModule, r: RendezVous, h: Heure, v: number) {
  await dejaPris(c, r, h.debut);
  if (!(await c.agenda.prendre(r.id, h, r.creneaux))) return prisEntretemps();
  try { return await garder(c, fixer(r, h), v); } catch (e) {
    // On défait seulement ce qu'on vient de faire, et dans une seule écriture.
    await (r.creneaux.length ? c.agenda.prendre(r.id, { ...h, creneaux: r.creneaux }, h.creneaux) : c.agenda.rendre(r.id, h.creneaux)).catch(() => {});
    throw e;
  }
}
async function annuler(c: ContexteModule, equipe: boolean) {
  const o = objet(c.corps()), f = await lire(c, o.id), r = f.valeur;
  if (!actif(r, c.maintenant.getTime()) && r.etat !== 'sans_personne') return refuser('Ce rendez-vous est déjà passé.', 409, 'trop_tard');
  // Le mot est pour lui : il dit pourquoi, quand c'est l'équipe qui annule.
  const n = await garder(c, { ...r, etat: 'annule', creneaux: [], propose: [], mot: equipe ? ligne(o.mot, 400) ?? refuser('Dites-lui pourquoi, en une phrase.') : '' }, version(o.version));
  await c.agenda.rendre(r.id, r.creneaux);
  return { version: n.version };
}

export const rendezVous: ModuleServeur = {
  id: 'rendez-vous', etat: 'ouvert', lit: ['candidatures', 'entretiens'],
  routes: {
    'GET ': (c) => vue(c, false),
    'POST /heures': async (c) => {
      const o = objet(c.corps()), f = o.id ? await lire(c, o.id) : undefined, type = f?.valeur.type ?? (Object.hasOwn(TYPES, String(o.type)) ? String(o.type) as Type : refuser('Choisissez un rendez-vous.'));
      if (type === 'metier') return { heures: [] };
      const l = (await c.agenda.libres(TYPES[type].places, f?.valeur.creneaux)).filter((h) => h.debut !== f?.valeur.debut), noms = new Map(await Promise.all([...new Set(l.map((h) => h.accompagnantId))].map(async (a) => [a, (await c.agenda.qui(a)).prenom] as const)));
      // Deux accompagnants libres à la même heure : une seule ligne.
      return { heures: l.filter((h, i) => l.findIndex((x) => x.debut === h.debut) === i).map((h) => ({ id: h.id, debut: h.debut, fin: h.fin, prenom: noms.get(h.accompagnantId) })) };
    },
    'POST ': async (c) => {
      const o = objet(c.corps()), { type, candidatureId } = await pourQuoi(c, o), t = c.maintenant.getTime(), avant = (await tous(c)).map((f) => f.valeur).filter((r) => actif(r, t));
      if (avant.some((r) => r.type === type && r.candidatureId === candidatureId)) return refuser('Ce rendez-vous est déjà pris ou demandé. Vous pouvez le déplacer.', 409, 'deja_pris');
      if (avant.length >= MAX_A_VENIR) return refuser('Vous avez déjà trois rendez-vous à venir. Faites-en un, puis prenez le suivant.', 409, 'trop_de_rendez_vous');
      const r: RendezVous = { id: nouvelIdentifiant(), type, candidatureId, etat: 'demande', creeLe: c.maintenant.toISOString(), bougeLe: '', sujet: o.sujet ? texteLong(o.sujet, 1000) : '', debut: null, fin: null, creneaux: [], accompagnantId: null, avec: null, lien: null, propose: [], mot: '', bilan: null, retour: null, absent: false };
      const n = o.heure && type !== 'metier' ? await prendre(c, r, await heureVoulue(c, type, o.heure), 0) : await garder(c, r, 0);
      return { id: r.id, etat: n.valeur.etat, debut: n.valeur.debut, version: n.version };
    },
    /** Parmi les heures que l'équipe a proposées. */
    'PUT /choisir': async (c) => {
      const o = objet(c.corps()), { valeur: r } = await lire(c, o.id), debut = r.propose.find((x) => x === o.debut && Date.parse(x) > c.maintenant.getTime());
      if (r.etat !== 'propose' || !debut) return refuser('Cette heure n’est plus proposée.', 409, 'creneau_indisponible');
      await dejaPris(c, r, debut);
      const n = await garder(c, { ...r, etat: 'fixe', debut, fin: new Date(Date.parse(debut) + DUREE(r.type)).toISOString(), propose: [] }, version(o.version));
      return { version: n.version };
    },
    /** Aucune des heures proposées ne convient : la demande repart, avec ce qu'il dit. */
    'PUT /autres': async (c) => { const o = objet(c.corps()), { valeur: r } = await lire(c, o.id); if (r.etat !== 'propose') return refuser('Rechargez la page.', 409, 'deja_modifie'); const n = await garder(c, { ...r, etat: 'demande', propose: [], sujet: [r.sujet, ligne(o.mot, 300)].filter(Boolean).join('\n') }, version(o.version)); return { version: n.version }; },
    'PUT /deplacer': async (c) => {
      const o = objet(c.corps()), f = await lire(c, o.id), r = f.valeur, v = version(o.version);
      if (v !== f.version) return refuser('Ce rendez-vous vient de changer. Relisez-le.', 409, 'deja_modifie');
      if (r.etat !== 'fixe' || fini(r, c.maintenant.getTime())) return refuser('Ce rendez-vous ne peut plus être déplacé.', 409, 'trop_tard');
      if (!r.creneaux.length) return refuser('Cette heure a été convenue avec vous. Écrivez un message pour la changer.', 409, 'sur_mesure');
      const n = await prendre(c, r, await heureVoulue(c, r.type, o.heure, r.creneaux), v);
      return { version: n.version, debut: n.valeur.debut };
    },
    'PUT /annuler': (c) => annuler(c, false),
    'PUT /retour': async (c) => { const o = objet(c.corps()), { valeur: r } = await lire(c, o.id); if (!fini(r, c.maintenant.getTime())) return refuser('Ce rendez-vous n’a pas encore eu lieu.', 409, 'trop_tot'); const n = await garder(c, { ...r, retour: { mot: texteLong(o.mot, 2000) || refuser('Écrivez quelques mots.'), le: c.maintenant.toISOString() } }, version(o.version)); return { version: n.version }; },
  },
  equipe: {
    'GET ': (c) => vue(c, true),
    /** Des heures qui ne sont pas dans l'agenda : celles de la personne du métier, ou une place trouvée pour une urgence. */
    'PUT /proposer': async (c) => {
      const o = objet(c.corps()), f = o.id ? await lire(c, o.id) : undefined, t = c.maintenant.getTime(), p = f ? { type: f.valeur.type, candidatureId: f.valeur.candidatureId } : await pourQuoi(c, o);
      if (f && !['demande', 'propose', 'sans_personne'].includes(f.valeur.etat)) return refuser('Ce rendez-vous a déjà son heure.', 409, 'deja_modifie');
      const heures = [...new Set((Array.isArray(o.heures) ? o.heures : []).map((x) => (typeof x === 'string' && !Number.isNaN(Date.parse(x)) ? new Date(x).toISOString() : '')))].filter((x) => x && Date.parse(x) > t).sort().slice(0, 6);
      if (!heures.length) return refuser('Proposez au moins une heure à venir.');
      const lien = lienSur(o.lien); if (lien === undefined) return refuser('Ce lien n’a pas l’air juste. Il commence par https://');
      let avec: RendezVous['avec'] = null, accompagnantId: string | null = null;
      if (p.type === 'metier') { const a = objet(o.avec); avec = { prenom: ligne(a.prenom, 40) ?? refuser('Indiquez son prénom.'), metier: ligne(a.metier, 80) ?? refuser('Indiquez son métier.'), entreprise: ligne(a.entreprise, 80) ?? '' }; if (!lien) return refuser('Il faut un lien de visio pour cette personne.'); } else accompagnantId = c.accompagnantId;
      const base: RendezVous = f?.valeur ?? { id: nouvelIdentifiant(), ...p, etat: 'demande', creeLe: c.maintenant.toISOString(), bougeLe: '', sujet: '', debut: null, fin: null, creneaux: [], accompagnantId: null, avec: null, lien: null, propose: [], mot: '', bilan: null, retour: null, absent: false };
      const n = await garder(c, { ...base, etat: 'propose', propose: heures, avec, lien, accompagnantId, mot: ligne(o.mot, 400) ?? '' }, f ? version(o.version) : 0);
      return { id: base.id, version: n.version };
    },
    /** Personne du métier n'est libre : on le dit, et une répétition avec l'accompagnant est proposée à la place. */
    'PUT /personne': async (c) => { const o = objet(c.corps()), { valeur: r } = await lire(c, o.id); if (r.type !== 'metier' || r.etat !== 'demande') return refuser('Rechargez la page.', 409, 'deja_modifie'); const n = await garder(c, { ...r, etat: 'sans_personne' }, version(o.version)); return { version: n.version }; },
    'PUT /bilan': async (c) => {
      const o = objet(c.corps()), { valeur: r } = await lire(c, o.id); if (!fini(r, c.maintenant.getTime())) return refuser('Ce rendez-vous n’a pas encore eu lieu.', 409, 'trop_tot');
      const b = { bien: texteLong(o.bien ?? '', 2000), travailler: texteLong(o.travailler ?? '', 2000), faire: texteLong(o.faire ?? '', 2000) }; if (!b.bien && !b.travailler && !b.faire) return refuser('Écrivez au moins une ligne.');
      const n = await garder(c, { ...r, absent: false, bilan: { ...b, le: c.maintenant.toISOString() } }, version(o.version)); return { version: n.version };
    },
    'PUT /absent': async (c) => { const o = objet(c.corps()), { valeur: r } = await lire(c, o.id); if (r.etat !== 'fixe' || Date.parse(r.debut!) > c.maintenant.getTime()) return refuser('Ce rendez-vous n’a pas encore commencé.', 409, 'trop_tot'); const n = await garder(c, { ...r, absent: true }, version(o.version)); return { version: n.version }; },
    'PUT /annuler': (c) => annuler(c, true),
    /** Vu pour CETTE heure : déplacé, il redevient nouveau. Noté à part, pour ne pas gêner le candidat qui le change au même moment. */
    'PUT /vu': async (c) => { const o = objet(c.corps()), { valeur: r } = await lire(c, o.id); const v = await c.rayon.lire(`v-${r.id}`); if (r.debut) await c.rayon.ecrire(`v-${r.id}`, r.debut, v?.version ?? 0); return {}; },
  },
  async nouvelles(c) {
    const t = c.maintenant.getTime(), { rendezvous: l } = await vue(c, false);
    return l.flatMap((r) => {
      for (const ms of [...(r.debut ? [-JOUR, -65 * 60_000, 0].map((e) => Date.parse(r.debut!) + e) : []), ...(r.fin ? [Date.parse(r.fin)] : []), Date.parse(r.bougeLe) + 2 * JOUR, ...(r.bilan ? [Date.parse(r.bilan.le) + 2 * JOUR] : [])]) c.revoir(ms);
      const nom = [r.nom, r.entreprise].filter(Boolean).join(', '), un = (cle: string, texte: string, plus: Partial<Nouvelle> = {}): Nouvelle => ({ cle: `${cle}:${r.id}`, titre: nom, texte, ...plus }), recent = (iso: string) => t - Date.parse(iso) < 2 * JOUR;
      const agenda = (methode: 'PUBLISH' | 'CANCEL') => ({ methode, contenu: evenementIcs({ id: r.id, debut: r.debut!, fin: r.fin!, titre: `${nom}. Hors Filtre`, lieu: r.lien ?? '', description: `Avec ${r.prenom}. ${r.lien ?? ''}` }, c.maintenant, { methode, sequence: Math.floor(Date.parse(r.bougeLe) / 1000) }) });
      if (r.etat === 'propose') return [un(`propose-${r.propose[0]}`, r.avec ? `${r.avec.prenom} est libre pour vous. Choisissez une heure.` : `${c.accompagnant} vous propose des heures.`)];
      if (r.etat === 'sans_personne') return [un('personne', `Personne n’est libre. ${c.accompagnant} peut répéter avec vous.`)];
      if (r.etat === 'annule') return r.debut && Date.parse(r.debut) > t && recent(r.bougeLe) ? [un(`annule-${r.debut}`, `Annulé. ${quandDit(r.debut, c.maintenant)}.`, { calendrier: agenda('CANCEL'), ...(r.mot ? { detail: `« ${r.mot} »` } : {}) })] : [];
      if (r.etat !== 'fixe') return [];
      if (r.fini) return r.bilan && recent(r.bilan.le) ? [un('bilan', `${c.accompagnant} vous a écrit ce qu’on retient.`)] : [];
      const dans = Date.parse(r.debut!) - t, quand = quandDit(r.debut!, c.maintenant);
      return [un(`fixe-${r.debut}`, `${quand}.`, { calendrier: agenda('PUBLISH'), detail: `Avec ${r.prenom}, ${r.minutes === 60 ? 'une heure' : `${r.minutes} minutes`}. Le lien de la visio est dans Les Coulisses.` }),
        // Pris la veille pour le lendemain : il vient de l'apprendre, on ne le répète pas.
        ...(dans <= 65 * 60_000 ? [un(`heure-${r.debut}`, `${r.prenom} vous attend bientôt. ${quand}.`, { urgent: true })] : dans <= JOUR && Date.parse(r.debut!) - Date.parse(r.bougeLe) > JOUR ? [un(`veille-${r.debut}`, `${quand}, avec ${r.prenom}.`)] : [])];
    });
  },
  async aFaire(c) {
    const t = c.maintenant.getTime(), l = (await tous(c)).map((f) => f.valeur); if (!l.length) return [];
    const [cand, vus] = await Promise.all([c.autre('candidatures').lister<Candidature>('c-'), c.rayon.lister<string>('v-')]), noms = new Map(cand.map((f) => [f.valeur.id, f.valeur.entreprise])), vuPour = new Map(vus.map((f) => [f.cle.slice(2), f.valeur])), genes = l.some((r) => r.creneaux.length && actif(r, t)) ? await c.agenda.genes() : new Set<string>();
    return Promise.all(l.flatMap((r): Promise<Tache>[] => {
      if (r.etat === 'fixe') for (const ms of [Date.parse(r.debut!) - JOUR, Date.parse(r.debut!) - 2 * HEURE, Date.parse(r.fin!), Date.parse(r.fin!) + 30 * JOUR]) c.revoir(ms);
      const de = (quoi: Tache['quoi'], depuis: string): Tache => ({ quoi, depuis, candidatureId: null, rendezVousId: r.id, titre: [TYPES[r.type].nom, r.candidatureId ? noms.get(r.candidatureId) : null].filter(Boolean).join(', ') });
      if (r.etat === 'demande') return [presse(c, r.candidatureId).then((p) => de(p ? 'urgence' : 'demande', r.bougeLe))];
      if (r.etat !== 'fixe') return [];
      if (fini(r, t)) return r.bilan || r.absent || t - Date.parse(r.fin!) > 30 * JOUR ? [] : [Promise.resolve(de('bilan', r.fin!))];
      const dans = Date.parse(r.debut!) - t;
      return dans < 2 * HEURE ? [Promise.resolve(de('imminent', r.debut!))] : genes.has(r.id) ? [Promise.resolve(de('deplacer', r.debut!))] : vuPour.get(r.id) !== r.debut || dans < JOUR ? [Promise.resolve(de('rendezvous', r.debut!))] : [];
    }));
  },
};
