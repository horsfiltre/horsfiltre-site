// « Pilotage » : de la visite à l'accompagnement, où perd-on du monde ? (ADR-0015)
// Les mots sont écrits ici, une seule fois : l'écran et le message du vendredi disent la même chose.
// Aucune interprétation par une IA : des règles simples, et le silence quand il y a trop peu de monde pour conclure.
import { HORIZON_JOURS, fenetreReservation, type Recherche, type Reservation, type Stockage } from '../../shared/src/index.mts';
import { canalDe, type Famille } from './canaux.mts';
import type { Detail, Details, LigneChemin, Mesure } from './posthog.mts';

const JOUR = 86_400_000;
export const SEMAINE_MS = 7 * JOUR;
/** En dessous, un pourcentage ne veut rien dire : on montre le compte, on ne conclut pas. */
export const MONDE_MINIMUM = 30;
/** Une baisse plus petite que cela est du bruit. */
const BAISSE_NETTE = 0.1;

export type ClePassage = 'agenda' | 'heure' | 'reserve' | 'venu' | 'accompagne';
/** `sur` : combien étaient là ; `restent` : combien ont continué. `avant` : la même chose, la semaine d'avant. */
export type Passage = { cle: ClePassage; nom: string; sur: number; restent: number; avant: { sur: number; restent: number } };
export type Panne = { depuis: string; jusqua: string; cibles: string[]; retour: boolean; alarme: boolean };
export type Sante = { vuLe: string | null; enPanne: { depuis: string; cibles: string[] } | null; mode: 'observation' | 'actif' | null; pannes: Panne[] };
export type Conseil = { titre: string; texte: string; lien: 'creneaux' | 'a-traiter' | null };
/** Un chemin d'arrivée : combien de visites, combien ont réservé. */
export type Origine = { nom: string; famille: Famille; visites: number; reservations: number };
/** Une semaine glissante, comptée dans la base de la plateforme : aucun bloqueur de publicité ne la fausse. */
export type Semaine = { du: string; au: string; reservees: number; annulees: number };
export type Pilotage = {
  genereLe: string; du: string; au: string;
  /** « absente » : la clé de lecture n'est pas encore en place. « indisponible » : PostHog n'a pas répondu. */
  mesure: 'ok' | 'absente' | 'indisponible';
  visites: number; visitesAvant: number; telephone: number;
  titre: string; sous: string; passages: Passage[]; conseil: Conseil | null;
  details: Pick<Details, 'depart' | 'touche' | 'blocage'>; placesLibres: number; prochainLibre: string | null;
  origines: Origine[]; entrees: Detail[];
  /** Les réservations réelles des sept jours, et ce que ces personnes cherchent. */
  reservations: { total: number; avant: number; annulees: number; vues: number; recherches: { recherche: Recherche; n: number }[] };
  semaines: Semaine[]; placesPrises: number;
};

const NOMS: Record<ClePassage, string> = {
  agenda: 'Une visite ouvre l’agenda', heure: 'La personne choisit une heure', reserve: 'Elle va jusqu’à réserver',
  venu: 'Elle vient à l’échange', accompagne: 'On accepte de l’accompagner',
};
export const taux = (x: { sur: number; restent: number }): number | null => (x.sur ? Math.round((x.restent / x.sur) * 100) : null);
const pluriel = (n: number, un: string, plusieurs = `${un}s`): string => `${n.toLocaleString('fr-FR')} ${n > 1 ? plusieurs : un}`;

function passagesDe(m: { maintenant: LigneChemin; avant: LigneChemin } | undefined, echanges: { maintenant: Reservation[]; avant: Reservation[] }): Passage[] {
  const p = (cle: ClePassage, lire: (quand: 'maintenant' | 'avant') => [number, number]): Passage => {
    const [sur, restent] = lire('maintenant'), [surAvant, restentAvant] = lire('avant');
    return { cle, nom: NOMS[cle], sur, restent, avant: { sur: surAvant, restent: restentAvant } };
  };
  // Un échange compte une fois que l'équipe a dit ce qu'il en était.
  const regles = (q: 'maintenant' | 'avant') => echanges[q].filter((r) => r.issue);
  return [
    ...(m ? [
      p('agenda', (q) => [m[q].visites, m[q].agenda]), p('heure', (q) => [m[q].agenda, m[q].heure]), p('reserve', (q) => [m[q].heure, m[q].reserve]),
    ] : []),
    p('venu', (q) => [regles(q).length, regles(q).filter((r) => r.issue !== 'absent').length]),
    p('accompagne', (q) => { const venus = regles(q).filter((r) => r.issue !== 'absent'); return [venus.length, venus.filter((r) => r.issue === 'accompagne').length]; }),
  ];
}

/** Le passage qui a le plus baissé, s'il y a assez de monde les deux semaines pour le dire. */
export function pireBaisse(passages: readonly Passage[]): Passage | undefined {
  const baisse = (p: Passage): number => {
    if (p.sur < MONDE_MINIMUM || p.avant.sur < MONDE_MINIMUM || !p.avant.restent) return 0;
    return 1 - p.restent / p.sur / (p.avant.restent / p.avant.sur);
  };
  return passages.map((p) => ({ p, b: baisse(p) })).filter((x) => x.b >= BAISSE_NETTE).sort((a, b) => b.b - a.b)[0]?.p;
}

const PERTES: Record<ClePassage, string> = {
  agenda: 'Moins de visites arrivent à l’agenda.', heure: 'On perd du monde à l’agenda.', reserve: 'On perd du monde au formulaire.',
  venu: 'Moins de personnes viennent à l’échange.', accompagne: 'On accompagne moins de personnes.',
};

export function lire(o: { passages: Passage[]; mesure: Pilotage['mesure']; visites: number; visitesAvant: number; details: Pick<Details, 'depart'>; placesLibres: number }): { titre: string; sous: string; conseil: Conseil | null } {
  const { passages, visites, details } = o;
  const sansPlace: Conseil | null = o.placesLibres === 0
    ? { titre: 'Ouvrir des heures.', texte: 'Aucune place n’est libre dans les sept prochains jours. Une personne qui veut vous parler ne peut pas.', lien: 'creneaux' } : null;
  if (o.mesure === 'absente') return { titre: 'La mesure n’est pas encore branchée.', sous: 'Il manque la clé qui permet de lire les visites. Les échanges, eux, sont déjà comptés.', conseil: sansPlace };
  if (o.mesure === 'indisponible') return { titre: 'Les visites ne répondent pas.', sous: 'PostHog n’a pas donné ses chiffres. Rien n’est perdu : ils reviendront à la prochaine lecture.', conseil: sansPlace };
  if (!visites) return { titre: 'Personne n’est encore venu.', sous: 'Aucune visite comptée sur les sept derniers jours.', conseil: sansPlace };
  const compte = `${pluriel(visites, 'visite')} en sept jours${o.visitesAvant ? `, contre ${o.visitesAvant.toLocaleString('fr-FR')} la semaine d’avant` : ''}.`;
  if (visites < MONDE_MINIMUM) return { titre: 'Trop tôt pour conclure.', sous: `${compte} Il en faut une trentaine pour que les pourcentages veuillent dire quelque chose.`, conseil: sansPlace };
  const perte = pireBaisse(passages);
  if (!perte) return { titre: o.visitesAvant >= MONDE_MINIMUM ? 'Rien ne se dégrade.' : 'Une première semaine.', sous: compte, conseil: sansPlace };

  const page = details.depart.find((d) => d.nom !== '/reserver/')?.nom;
  const conseils: Record<ClePassage, Conseil> = {
    agenda: { titre: 'Une page à revoir.', texte: page ? `C’est depuis la page « ${nomPage(page)} » que l’on part le plus. Relisez-la comme si vous la découvriez.` : 'Relisez la page la plus vue comme si vous la découvriez.', lien: null },
    heure: sansPlace ?? { titre: 'Des heures qui conviennent.', texte: `${pluriel(o.placesLibres, 'place libre', 'places libres')} dans les sept jours, mais on repart sans choisir. Essayez d’ouvrir d’autres moments, le soir ou le week-end.`, lien: 'creneaux' },
    reserve: { titre: 'Le formulaire.', texte: 'On choisit une heure, puis on s’arrête. Faites une réservation d’essai sur votre téléphone, et annulez-la.', lien: null },
    venu: { titre: 'Un mot la veille.', texte: 'Plus d’échanges manqués que la semaine d’avant. Écrivez vous-même aux personnes prévues ces prochains jours.', lien: 'a-traiter' },
    accompagne: { titre: 'Qui réserve ?', texte: 'On vient à l’échange, mais on vous correspond moins. Regardez ce que cherchent les dernières personnes reçues.', lien: 'a-traiter' },
  };
  return { titre: PERTES[perte.cle], sous: `${NOMS[perte.cle]} : ${perte.restent} sur ${perte.sur} cette semaine, ${perte.avant.restent} sur ${perte.avant.sur} la semaine d’avant.`, conseil: sansPlace ?? conseils[perte.cle] };
}

const PAGES: Record<string, string> = {
  '/': 'Accueil', '/reserver/': 'Réserver', '/prix/': 'Prix', '/methode/': 'La méthode', '/coulisses/': 'Les Coulisses', '/alternance/': 'Alternance', '/stage/': 'Stage',
  '/premier-emploi/': 'Premier emploi', '/freelance/': 'Freelance', '/orientation/': 'Orientation', '/mesure/': 'Ce que nous mesurons', '/reserver/confirmation/': 'Confirmation', '/reserver/gerer/': 'Gérer son échange',
};
export const nomPage = (chemin: string): string => PAGES[chemin] ?? chemin;
const SIGNAUX: Record<string, string> = { 'aucun créneau libre': 'Aucune heure libre affichée', 'formulaire incomplet': 'Formulaire envoyé incomplet', 'formulaire abandonné': 'Formulaire commencé, puis quitté', $rageclick: 'Clics répétés, comme si rien ne se passait' };
const enClair = (d: Details): Pilotage['details'] => ({
  depart: d.depart.map((x) => ({ ...x, nom: nomPage(x.nom) })), touche: d.touche, blocage: d.blocage.map((x) => ({ ...x, nom: SIGNAUX[x.nom] ?? x.nom })),
});

/** Les adresses d'un même réseau (« l.instagram.com », « instagram.com ») sont réunies. Au-delà de dix, le reste est regroupé. */
export function originesDe(lignes: readonly Detail[]): Origine[] {
  const par = new Map<string, Origine>();
  for (const l of lignes) {
    if (/(^|\.)horsfiltre\.fr$/.test(l.nom)) continue; // une page rechargée n'est pas une origine
    const { nom, famille } = canalDe(l.nom), o = par.get(nom) ?? { nom, famille, visites: 0, reservations: 0 };
    o.visites += l.n; o.reservations += l.r; par.set(nom, o);
  }
  return [...par.values()].sort((a, b) => b.reservations - a.reservations || b.visites - a.visites).slice(0, 10);
}

export const NOMBRE_SEMAINES = 8;
/** Huit semaines glissantes, la plus ancienne d'abord. Une réservation compte le jour où elle est prise. */
export function semainesDe(reservations: readonly Reservation[], maintenant: Date): Semaine[] {
  return Array.from({ length: NOMBRE_SEMAINES }, (_, i) => {
    const au = new Date(maintenant.getTime() - (NOMBRE_SEMAINES - 1 - i) * SEMAINE_MS).toISOString(), du = new Date(Date.parse(au) - SEMAINE_MS).toISOString();
    const prises = reservations.filter((r) => r.creeLe > du && r.creeLe <= au);
    return { du, au, reservees: prises.length, annulees: prises.filter((r) => r.statut === 'annulee').length };
  });
}

export async function construirePilotage(d: { stockage: Stockage; mesure?: Mesure | undefined; journal?: (e: Record<string, unknown>) => void }, maintenant: Date): Promise<Pilotage> {
  const debut = new Date(maintenant.getTime() - SEMAINE_MS), avant = new Date(maintenant.getTime() - 2 * SEMAINE_MS), fenetre = fenetreReservation(maintenant);
  const vides: Details = { depart: [], origine: [], entree: [], touche: [], blocage: [] };
  const lireMesure = async () => {
    if (!d.mesure) return { etat: 'absente' as const, chemin: undefined, details: vides };
    try {
      const [chemin, details] = await Promise.all([d.mesure.chemin(avant, debut, maintenant), d.mesure.details(debut, maintenant)]);
      return { etat: 'ok' as const, chemin, details };
    } catch (e) {
      d.journal?.({ niveau: 'erreur', evenement: 'mesure_illisible', erreur: e instanceof Error ? e.name : 'inconnue' });
      return { etat: 'indisponible' as const, chemin: undefined, details: vides };
    }
  };
  // Une réservation porte au plus sur trois semaines : tout ce qui a été pris depuis huit semaines tient dans cet intervalle.
  const ilYA = new Date(maintenant.getTime() - NOMBRE_SEMAINES * SEMAINE_MS), plusTard = new Date(maintenant.getTime() + (HORIZON_JOURS + 1) * JOUR);
  const [m, toutes, creneaux] = await Promise.all([
    lireMesure(), d.stockage.listerReservations(ilYA.toISOString(), plusTard.toISOString()), d.stockage.listerCreneaux(fenetre.debut.toISOString(), fenetre.fin.toISOString()),
  ]);
  const finis = toutes.filter((r) => r.statut === 'confirmee' && r.debut >= avant.toISOString() && Date.parse(r.fin) <= maintenant.getTime());
  const passages = passagesDe(m.chemin, { maintenant: finis.filter((r) => r.debut >= debut.toISOString()), avant: finis.filter((r) => r.debut < debut.toISOString()) });
  const libres = creneaux.filter((c) => c.statut === 'libre').map((c) => c.debut).sort();
  const dansSeptJours = (x: string) => Date.parse(x) <= maintenant.getTime() + SEMAINE_MS;
  const placesLibres = libres.filter(dansSeptJours).length, placesPrises = creneaux.filter((c) => c.statut === 'reserve' && dansSeptJours(c.debut)).length;
  const semaines = semainesDe(toutes, maintenant), cette = semaines.at(-1)!, precedente = semaines.at(-2)!;
  const recherches = new Map<Recherche, number>();
  for (const r of toutes) if (r.creeLe > cette.du && r.creeLe <= cette.au) recherches.set(r.recherche, (recherches.get(r.recherche) ?? 0) + 1);
  const visites = m.chemin?.maintenant.visites ?? 0, visitesAvant = m.chemin?.avant.visites ?? 0;
  return {
    genereLe: maintenant.toISOString(), du: debut.toISOString(), au: maintenant.toISOString(), mesure: m.etat, visites, visitesAvant, telephone: m.chemin?.maintenant.telephone ?? 0,
    ...lire({ passages, mesure: m.etat, visites, visitesAvant, details: m.details, placesLibres }),
    passages, details: enClair(m.details), placesLibres, placesPrises, prochainLibre: libres[0] ?? null,
    origines: originesDe(m.details.origine), entrees: m.details.entree.map((x) => ({ ...x, nom: nomPage(x.nom) })), semaines,
    reservations: { total: cette.reservees, avant: precedente.reservees, annulees: cette.annulees, vues: m.chemin?.maintenant.reserve ?? 0, recherches: [...recherches].map(([recherche, n]) => ({ recherche, n })).sort((a, b) => b.n - a.n) },
  };
}

/** Dix minutes : assez frais pour piloter, assez long pour ne pas interroger PostHog à chaque ouverture. */
const MEMOIRE_MS = 10 * 60_000;
/** À changer dès que la forme de `Pilotage` change : un souvenir d'une version précédente ne doit jamais arriver à l'écran. */
const MEMOIRE = 'pilotage:1';

/** Le pilotage, depuis la mémoire courte s'il est récent. Si PostHog se tait, les derniers chiffres connus valent mieux que rien. */
export async function lirePilotage(d: { stockage: Stockage; mesure?: (() => Promise<Mesure | undefined>) | undefined; journal?: (e: Record<string, unknown>) => void }, maintenant: Date): Promise<Pilotage> {
  const garde = await d.stockage.lireMemo(MEMOIRE).catch(() => undefined), age = garde ? maintenant.getTime() - Date.parse(garde.quand) : Infinity;
  const ancien = garde?.valeur as Pilotage | undefined;
  if (ancien && age < MEMOIRE_MS && age >= 0) return ancien;
  const mesure = await d.mesure?.().catch((e: unknown) => { d.journal?.({ niveau: 'erreur', evenement: 'cle_mesure_illisible', erreur: e instanceof Error ? e.name : 'inconnue' }); return undefined; });
  const frais = await construirePilotage({ stockage: d.stockage, mesure, ...(d.journal ? { journal: d.journal } : {}) }, maintenant);
  if (frais.mesure === 'indisponible' && ancien?.mesure === 'ok' && age < JOUR) return ancien;
  if (frais.mesure === 'ok') await d.stockage.ecrireMemo(MEMOIRE, frais, maintenant.toISOString()).catch(() => undefined);
  return frais;
}
