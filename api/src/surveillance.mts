// La surveillance de la production, une fois par minute. Trois questions : le site s'affiche-t-il, la page de réservation aussi,
// et l'API donne-t-elle les créneaux ? Une panne n'est retenue qu'après trois essais ratés dans la même minute.
//
// En cas de panne :
//   1. si elle suit de près une mise en ligne, le site revient à la version d'avant (jamais l'API, jamais les données) ;
//   2. si cela ne suffit pas, ou si ce n'est pas la cause, l'alarme sonne. Une seule fois par panne.
//
// Règle de sûreté : ce qui réveille part toujours en premier. Un e-mail ou un enregistrement raté n'empêche jamais l'alarme,
// et une alarme qui n'a pas pu partir supprime le battement : c'est alors son absence qui réveille.
import type { Envoyeur } from './courriel.mts';
import { motifErreur } from './motif-erreur.mts';
import type { Journal } from './notifications.mts';

const MINUTE = 60_000;
/** Une mise en ligne plus ancienne n'est plus tenue pour responsable de la panne. */
export const FENETRE_RETOUR_MS = 30 * MINUTE;
/** Le temps laissé à la version d'avant pour répondre partout, avant de réveiller quelqu'un. */
export const DELAI_APRES_RETOUR_MS = 2 * MINUTE;
/** Jamais deux retours automatiques rapprochés : le second serait un signe que la cause est ailleurs. */
export const REPOS_ENTRE_RETOURS_MS = 24 * 60 * MINUTE;

export type Cible = { nom: 'site' | 'reservation' | 'api'; url: string; attendu: (statut: number, corps: string) => boolean };
export type Resultat = { nom: Cible['nom']; ok: boolean; motif?: string };
export type Etat = { panne: boolean; depuis?: string; cibles?: string[]; retourLe?: string; alarme?: boolean };

export type PanneFinie = { depuis: string; jusqua: string; cibles: string[]; retour: boolean; alarme: boolean };

export type Deploiement = { id: string; creeLe: string; reussi: boolean };
export type Hebergeur = { actuel: () => Promise<Deploiement>; precedents: () => Promise<Deploiement[]>; revenir: (id: string) => Promise<void> };

export type DependancesSurveillance = {
  /** « observation » : tout est mesuré et raconté par e-mail, rien ne sonne et rien n'est modifié. */
  mode: 'observation' | 'actif';
  verifier: () => Promise<Resultat[]>;
  lireEtat: () => Promise<Etat>;
  ecrireEtat: (etat: Etat) => Promise<void>;
  /** Le dernier passage et les pannes finies, que l'administration affiche. Un échec ici ne fait jamais taire l'alarme. */
  noterPassage?: (vuLe: string, panne?: PanneFinie) => Promise<void>;
  sonner: (resume: string, details: string) => Promise<void>;
  cesser: () => Promise<void>;
  battre: () => Promise<void>;
  /** Absent : pas de retour automatique, l'alarme sonne directement. */
  hebergeur?: Hebergeur;
  envoyer: Envoyeur;
  destinataire: string;
  maintenant: () => Date;
  journal: Journal;
};

/** Le texte attendu prouve que c'est bien notre page, et non une page d'erreur servie avec un code 200. */
export function cibles(urlSite: string, urlApi: string): Cible[] {
  const page = (statut: number, corps: string) => statut === 200 && /<title>[^<]*Hors Filtre[^<]*<\/title>/.test(corps);
  return [
    { nom: 'site', url: `${urlSite}/`, attendu: page },
    { nom: 'reservation', url: `${urlSite}/reserver/`, attendu: page },
    {
      nom: 'api', url: `${urlApi}/v1/creneaux`,
      attendu: (statut, corps) => { try { return statut === 200 && Array.isArray((JSON.parse(corps) as { creneaux?: unknown }).creneaux); } catch { return false; } },
    },
  ];
}

export async function verifierCible(c: Cible, o: { fetchImpl?: typeof fetch; attendre?: (ms: number) => Promise<void>; essais?: number } = {}): Promise<Resultat> {
  const { fetchImpl = fetch, attendre = (ms) => new Promise((r) => setTimeout(r, ms)), essais = 3 } = o;
  let motif = '';
  for (let i = 0; i < essais; i++) {
    if (i > 0) await attendre(8_000);
    try {
      const r = await fetchImpl(c.url, { signal: AbortSignal.timeout(6_000), headers: { 'user-agent': 'HorsFiltre-Surveillance/1', 'cache-control': 'no-cache' } });
      const corps = await r.text();
      if (c.attendu(r.status, corps)) return { nom: c.nom, ok: true };
      motif = r.status === 200 ? 'contenu inattendu' : `code ${r.status}`;
    } catch (e) {
      motif = e instanceof Error && e.name === 'TimeoutError' ? 'aucune réponse en 6 secondes' : 'connexion impossible';
    }
  }
  return { nom: c.nom, ok: false, motif };
}

const NOMS: Record<Cible['nom'], string> = { site: 'le site', reservation: 'la page de réservation', api: 'l’agenda' };
const heure = (d: Date) => new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', hour: '2-digit', minute: '2-digit' }).format(d).replace(':', ' h ');
const echapper = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;');

export type Bilan = { action: 'rien' | 'retour' | 'attente' | 'alarme' | 'reparee' };

export async function surveiller(d: DependancesSurveillance): Promise<Bilan> {
  const maintenant = d.maintenant();
  const essayer = async (quoi: string, f: () => Promise<void>): Promise<boolean> => {
    try { await f(); return true; } catch (e) { d.journal({ niveau: 'erreur', evenement: 'surveillance_action_en_echec', quoi, ...motifErreur(e) }); return false; }
  };
  const raconter = (sujet: string, lignes: string[]) => essayer('courriel', () => d.envoyer({ a: d.destinataire, sujet, texte: lignes.join('\n\n'), html: lignes.map((l) => `<p>${echapper(l)}</p>`).join('') }));

  const resultats = await d.verifier();
  const rates = resultats.filter((r) => !r.ok);
  // Un état illisible ne doit jamais faire taire l'alarme : on repart d'un état neuf, et ilert regroupe les doublons.
  let etat: Etat = { panne: false };
  await essayer('lecture_etat', async () => { etat = await d.lireEtat(); });
  const actif = d.mode === 'actif';
  const prefixe = actif ? '' : '[Observation] ';
  let bilan: Bilan = { action: 'rien' };
  let alarmePartie = true;
  let finie: PanneFinie | undefined;

  if (rates.length === 0) {
    if (etat.panne) {
      if (etat.alarme && actif) alarmePartie = await essayer('fin_alarme', d.cesser);
      const minutes = Math.max(1, Math.round((maintenant.getTime() - Date.parse(etat.depuis ?? maintenant.toISOString())) / MINUTE));
      await raconter(`${prefixe}Tout fonctionne à nouveau`, [
        `Panne de ${heure(new Date(etat.depuis ?? maintenant))} à ${heure(maintenant)}, soit ${minutes} minute${minutes > 1 ? 's' : ''}.`,
        `Touché : ${(etat.cibles ?? []).join(', ') || 'non précisé'}.`,
        ...(etat.retourLe && Date.parse(etat.retourLe) >= Date.parse(etat.depuis ?? '') ? ['Le site est revenu tout seul à la version d’avant. La dernière mise en ligne contient sans doute le défaut : à corriger avant de la remettre.'] : []),
      ]);
      finie = { depuis: etat.depuis ?? maintenant.toISOString(), jusqua: maintenant.toISOString(), cibles: etat.cibles ?? [], retour: !!etat.retourLe && Date.parse(etat.retourLe) >= Date.parse(etat.depuis ?? ''), alarme: etat.alarme === true };
      // La date du dernier retour reste en mémoire : elle interdit un second retour dans les 24 heures.
      if (alarmePartie) await essayer('ecriture_etat', () => d.ecrireEtat({ panne: false, ...(etat.retourLe ? { retourLe: etat.retourLe } : {}) }));
      bilan = { action: 'reparee' };
    }
  } else {
    const touches = rates.map((r) => NOMS[r.nom]);
    const details = rates.map((r) => `${NOMS[r.nom]} : ${r.motif ?? 'sans réponse'}`).join(' ; ');
    const suite: Etat = etat.panne ? { ...etat, cibles: [...new Set([...(etat.cibles ?? []), ...touches])] } : { panne: true, depuis: maintenant.toISOString(), cibles: touches, ...(etat.retourLe ? { retourLe: etat.retourLe } : {}) };
    d.journal({ niveau: 'erreur', evenement: 'panne_constatee', cibles: rates.map((r) => r.nom), details });

    const dernierRetour = suite.retourLe ? Date.parse(suite.retourLe) : 0;
    const retourCettePanne = dernierRetour >= Date.parse(suite.depuis!);
    const siteTouche = rates.some((r) => r.nom !== 'api');
    let revenu = false;

    // Le retour à la version d'avant : seulement pour le site, seulement une fois, seulement juste après une mise en ligne.
    if (!suite.alarme && siteTouche && d.hebergeur && maintenant.getTime() - dernierRetour > REPOS_ENTRE_RETOURS_MS) {
      await essayer('retour_version', async () => {
        const actuel = await d.hebergeur!.actuel();
        if (maintenant.getTime() - Date.parse(actuel.creeLe) > FENETRE_RETOUR_MS) return;
        const avant = (await d.hebergeur!.precedents()).filter((x) => x.reussi && x.id !== actuel.id && Date.parse(x.creeLe) < Date.parse(actuel.creeLe)).sort((a, b) => Date.parse(b.creeLe) - Date.parse(a.creeLe))[0];
        if (!avant) return;
        d.journal({ niveau: 'info', evenement: actif ? 'retour_version_demande' : 'retour_version_simule', de: actuel.id, vers: avant.id });
        if (!actif) return;
        await d.hebergeur!.revenir(avant.id);
        revenu = true;
      });
    }

    if (revenu) {
      suite.retourLe = maintenant.toISOString();
      bilan = { action: 'retour' };
    } else if (retourCettePanne && !suite.alarme && maintenant.getTime() - dernierRetour < DELAI_APRES_RETOUR_MS) {
      bilan = { action: 'attente' };
    } else if (!suite.alarme) {
      if (actif) alarmePartie = await essayer('alarme', () => d.sonner(`Hors Filtre : ${touches.join(' et ')} ne répond${touches.length > 1 ? 'ent' : ''} plus`, details));
      suite.alarme = alarmePartie;
      await raconter(`${prefixe}Panne : ${touches.join(' et ')}`, [
        `Constatée à ${heure(maintenant)}, après trois essais ratés.`, details,
        actif ? `${retourCettePanne ? 'Le retour à la version d’avant n’a pas suffi. ' : ''}${alarmePartie ? 'L’alarme a sonné.' : 'L’alarme n’a pas pu partir : nouvel essai dans une minute.'}` : 'Mode observation : l’alarme aurait sonné. Rien n’a été modifié.',
      ]);
      bilan = { action: 'alarme' };
    } else bilan = { action: 'attente' };
    await essayer('ecriture_etat', () => d.ecrireEtat(suite));
  }

  if (alarmePartie) await essayer('battement', d.battre);
  // Notée seulement quand l'état « réparé » a pu être écrit : une panne n'est jamais comptée deux fois.
  if (d.noterPassage) await essayer('passage', () => d.noterPassage!(maintenant.toISOString(), alarmePartie ? finie : undefined));
  return bilan;
}
