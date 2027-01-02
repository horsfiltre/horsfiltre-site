// L'agenda de l'équipe, vu depuis Les Coulisses. Mêmes heures que le site public, mais un candidat suivi peut en prendre deux
// de suite, et réserver plus tard : deux heures avant suffisent.
import { ErreurMetier, HORIZON_JOURS, PAUSE_MINUTES, diagnostiquerConflits, type Creneau, type Stockage } from '../../../shared/src/index.mts';
import type { Contexte } from '../commun.mts';
import type { Candidat } from './candidats.mts';

export const DELAI_HEURES = 2, SEANCE_DOUBLE_MINUTES = 60;
const MINUTE = 60_000;
export type Heure = { id: string; debut: string; fin: string; accompagnantId: string; creneaux: string[] };
export type Agenda = {
  /** Les débuts possibles. `places` : 1 pour une demi-heure, 2 pour une heure. `tenus` : ce que ce rendez-vous occupe déjà, et pourrait garder. */
  libres(places: 1 | 2, tenus?: readonly string[]): Promise<Heure[]>;
  /** Prend une heure, et rend les anciennes dans la même écriture. Indéfini : quelqu'un vient de la prendre. */
  prendre(rendezVousId: string, heure: Heure, rendre?: readonly string[]): Promise<boolean>;
  rendre(rendezVousId: string, creneaux: readonly string[]): Promise<void>;
  qui(accompagnantId: string): Promise<{ prenom: string; lien: string }>;
  /** Les rendez-vous posés sur une heure où l'accompagnant n'est plus là. */
  genes(): Promise<ReadonlySet<string>>;
};

/** Pur : des créneaux libres, les débuts qu'on peut vraiment proposer. */
export function heures(creneaux: readonly Creneau[], places: 1 | 2, tenus: readonly string[] = []): Heure[] {
  const libres = creneaux.filter((c) => c.statut === 'libre' || tenus.includes(c.id)).sort((a, b) => a.debut.localeCompare(b.debut));
  return libres.flatMap((c) => {
    if (places === 1) return [{ id: c.id, debut: c.debut, fin: c.fin, accompagnantId: c.accompagnantId, creneaux: [c.id] }];
    // Le suivant commence juste après, ou après la pause habituelle : une heure de séance, et la marge qui reste.
    const fin = Date.parse(c.fin), suite = libres.find((x) => x.accompagnantId === c.accompagnantId && Date.parse(x.debut) >= fin && Date.parse(x.debut) <= fin + PAUSE_MINUTES * MINUTE);
    return suite ? [{ id: c.id, debut: c.debut, fin: new Date(Date.parse(c.debut) + SEANCE_DOUBLE_MINUTES * MINUTE).toISOString(), accompagnantId: c.accompagnantId, creneaux: [c.id, suite.id] }] : [];
  });
}

// Une seule lecture par requête, même quand la liste passe chez tous les candidats.
const connus = new WeakMap<Contexte, Promise<Creneau[]>>();
/** Les heures de rendez-vous de suivi où l'accompagnant n'est plus là. */
export const conflitsDe = (c: Contexte): Promise<Creneau[]> => { let p = connus.get(c); if (!p) { p = diagnostiquerConflits(c.deps.stockage, c.maintenant).then((l) => l.filter((x) => x.candidatId && x.reservationId)); connus.set(c, p); } return p; };

export function agendaDe(c: Contexte, candidat: Pick<Candidat, 'id' | 'accompagnantId'>): Agenda {
  const { stockage } = c.deps, t = c.maintenant.getTime();
  return {
    async libres(places, tenus = []) {
      const [tous, accompagnants] = await Promise.all([stockage.listerCreneaux(new Date(t + DELAI_HEURES * 3_600_000).toISOString(), new Date(t + HORIZON_JOURS * 86_400_000).toISOString()), stockage.listerAccompagnants()]);
      const actifs = new Set(accompagnants.filter((a) => a.actif).map((a) => a.id)), h = heures(tous.filter((x) => actifs.has(x.accompagnantId)), places, tenus), siens = h.filter((x) => x.accompagnantId === candidat.accompagnantId);
      return siens.length ? siens : h; // son accompagnant d'abord ; s'il n'est pas là, un autre prend le relais
    },
    async prendre(id, heure, rendre = []) {
      try { await stockage.deplacerCreneaux({ id, candidatId: candidat.id }, heure.creneaux, rendre); return true; } catch (e) { if (e instanceof ErreurMetier && ['creneau_indisponible', 'creneau_introuvable'].includes(e.code)) return false; throw e; }
    },
    rendre: (id, creneaux) => (creneaux.length ? stockage.deplacerCreneaux({ id, candidatId: candidat.id }, [], creneaux) : Promise.resolve()),
    async qui(id) { const a = await stockage.lireAccompagnant(id); return { prenom: a?.prenom ?? '', lien: a?.lienVisio ?? '' }; },
    genes: async () => new Set((await conflitsDe(c)).map((x) => x.reservationId!)),
  };
}
