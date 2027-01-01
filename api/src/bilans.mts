// Deux messages par semaine, et pas un de plus (ADR-0015) :
//   vendredi, 17 h : où l'on perd du monde, et une seule chose à faire pendant le week-end ;
//   lundi, 8 h : ce qui vous attend cette semaine.
// Déclenchés par la tâche des rappels, toutes les cinq minutes. Réclamés avant l'envoi : un seul message, même si deux exécutions se croisent.
import { dateParis, decalageParisMs, fenetreReservation, jourDeLaSemaine, type Stockage } from '../../shared/src/index.mts';
import { listerATraiter } from './a-traiter.mts';
import type { Envoyeur } from './courriel.mts';
import { envoyerSurs, type Journal } from './notifications.mts';
import { construirePilotage, taux, type Passage, type Sante } from './pilotage.mts';
import type { Mesure } from './posthog.mts';

export type DependancesBilans = {
  stockage: Stockage; envoyer: Envoyeur; destinataire: string; urlAdministration: string; maintenant: () => Date; journal: Journal;
  mesure?: () => Promise<Mesure | undefined>; sante?: () => Promise<Sante | undefined>;
};
export type Bilan = 'vendredi' | 'lundi';

/** Dans l'heure qui suit l'horaire prévu : une panne de quelques minutes ne fait pas sauter le message. */
export function bilanDu(maintenant: Date): Bilan | undefined {
  const semaine = jourDeLaSemaine(dateParis(maintenant)), heure = new Date(maintenant.getTime() + decalageParisMs(maintenant.getTime())).getUTCHours();
  if (semaine === 'vendredi' && heure === 17) return 'vendredi';
  if (semaine === 'lundi' && heure === 8) return 'lundi';
  return undefined;
}

const echapper = (t: string): string => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const message = (sujet: string, lignes: string[], bouton: { texte: string; lien: string }) => ({
  sujet, texte: `${lignes.join('\n\n')}\n\n${bouton.texte} : ${bouton.lien}`,
  html: `${lignes.map((l, i) => (i ? `<p>${echapper(l).replace(/\n/g, '<br>')}</p>` : `<p><strong>${echapper(l)}</strong></p>`)).join('')}<p><a href="${echapper(bouton.lien)}">${echapper(bouton.texte)}</a></p>`,
});
const nombre = (n: number, un: string, plusieurs = `${un}s`): string => `${n ? n.toLocaleString('fr-FR') : 'Aucun'} ${n > 1 ? plusieurs : un}`;
const ligne = (p: Passage): string => { const t = taux(p), a = taux(p.avant); return `${p.nom} : ${p.restent} sur ${p.sur}${t === null ? '' : ` (${t} %${a === null ? '' : `, ${a} % la semaine d’avant`})`}`; };

export async function messageVendredi(d: DependancesBilans, maintenant: Date) {
  const p = await construirePilotage({ stockage: d.stockage, mesure: await d.mesure?.().catch(() => undefined), journal: d.journal }, maintenant);
  const sante = await d.sante?.().catch(() => undefined), semaine = (sante?.pannes ?? []).filter((x) => x.jusqua >= p.du).length;
  return message(`Votre semaine : ${p.titre.charAt(0).toLocaleLowerCase('fr')}${p.titre.slice(1).replace(/\.$/, '')}`, [
    p.titre, p.sous,
    p.passages.filter((x) => x.sur).map(ligne).join('\n') || 'Aucun échange à compter cette semaine.',
    ...(p.conseil ? [`Ce week-end, une seule chose. ${p.conseil.titre} ${p.conseil.texte}`] : ['Ce week-end, rien à corriger.']),
    ...(semaine ? [`${semaine} panne${semaine > 1 ? 's' : ''} cette semaine. Le détail est dans Pilotage.`] : []),
  ], { texte: 'Ouvrir Pilotage', lien: `${d.urlAdministration}/#pilotage` });
}

export async function messageLundi(d: DependancesBilans, maintenant: Date) {
  const fin = new Date(maintenant.getTime() + 7 * 86_400_000), fenetre = fenetreReservation(maintenant);
  const [{ choses }, reservations, creneaux] = await Promise.all([
    listerATraiter(d.stockage, maintenant), d.stockage.listerReservations(maintenant.toISOString(), fin.toISOString()),
    d.stockage.listerCreneaux(fenetre.debut.toISOString(), (fin < fenetre.fin ? fin : fenetre.fin).toISOString()),
  ]);
  const echanges = reservations.filter((r) => r.statut === 'confirmee').length, libres = creneaux.filter((c) => c.statut === 'libre').length, urgentes = choses.filter((c) => c.urgent).length;
  const decisions = choses.filter((c) => c.type === 'decision').length;
  return message(`Votre semaine commence : ${nombre(echanges, 'échange').toLocaleLowerCase('fr')}`, [
    `${nombre(echanges, 'échange')} dans les sept jours.`,
    ...(decisions ? [`${decisions} personne${decisions > 1 ? 's attendent' : ' attend'} votre décision après un échange.`] : []),
    ...(urgentes ? [`${urgentes} chose${urgentes > 1 ? 's urgentes' : ' urgente'} à traiter.`] : []),
    libres ? `${nombre(libres, 'heure libre', 'heures libres')} sur le site cette semaine.` : 'Aucune heure n’est libre cette semaine : personne ne peut réserver. Ouvrez-en une ou deux ce matin.',
  ], { texte: 'Voir ce qu’il faut traiter', lien: `${d.urlAdministration}/#a-traiter` });
}

export async function envoyerBilan(d: DependancesBilans): Promise<Bilan | undefined> {
  const maintenant = d.maintenant(), lequel = bilanDu(maintenant);
  if (!lequel || !(await d.stockage.prendreQuota(`bilan:${lequel}`, dateParis(maintenant), 1))) return undefined;
  await envoyerSurs(d, `bilan_${lequel}`, lequel, async () => ({ a: d.destinataire, ...(await (lequel === 'vendredi' ? messageVendredi : messageLundi)(d, maintenant)) }));
  return lequel;
}
