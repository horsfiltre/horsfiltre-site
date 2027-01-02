// Qui prévient quand ce qui prévient s'arrête ? La surveillance du site, qui tourne à part, chaque minute, avec ses propres droits.
//
// La fonction des alertes laisse la date de son dernier passage complet dans la petite table de la surveillance (ligne « alertes »).
// C'est elle qui écrit chez la surveillance, et jamais l'inverse : la surveillance n'a toujours aucun droit sur les données (ADR-0010).
// Passé 25 minutes, comme à l'écran, l'équipe reçoit UN e-mail. Pas de sonnerie : personne n'est bloqué, on est seulement aveugle.
import { GetCommand, UpdateCommand, type DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';
import type { Envoyeur } from './courriel.mts';
import { motifErreur } from './motif-erreur.mts';
import type { Journal } from './notifications.mts';
import { MUETTE_MS } from './veille.mts';

const ID = 'alertes';
type Client = Pick<DynamoDBDocumentClient, 'send'>;
/** `ditLe` : l'e-mail est parti, on n'en envoie pas un second. */
export type Marque = { vuLe?: string; ditLe?: string };

/** Côté alertes : un passage complet vient de finir. Seule cette ligne est touchée, et ce que la surveillance y a noté reste. */
export const creerMarque = (client: Client, table: string) => async (vuLe: string): Promise<void> => { await client.send(new UpdateCommand({ TableName: table, Key: { id: ID }, UpdateExpression: 'SET vuLe = :v', ExpressionAttributeValues: { ':v': vuLe } })); };

/** Côté surveillance : lire, puis noter « c'est dit » ou « c'est revenu ». Faux : un autre passage vient de le faire. */
export function creerGuet(client: Client, table: string) {
  const changer = async (UpdateExpression: string, ConditionExpression: string, valeurs?: Record<string, string>) => {
    try { await client.send(new UpdateCommand({ TableName: table, Key: { id: ID }, UpdateExpression, ConditionExpression, ...(valeurs ? { ExpressionAttributeValues: valeurs } : {}) })); return true; } catch (e) { if ((e as Error)?.name === 'ConditionalCheckFailedException') return false; throw e; }
  };
  return {
    lire: async () => (await client.send(new GetCommand({ TableName: table, Key: { id: ID }, ConsistentRead: true }))).Item as Marque | undefined,
    dire: (le: string) => changer('SET ditLe = :d', 'attribute_exists(vuLe) AND attribute_not_exists(ditLe)', { ':d': le }),
    oublier: () => changer('REMOVE ditLe', 'attribute_exists(ditLe)'),
  };
}
export type DependancesGuet = ReturnType<typeof creerGuet> & { envoyer: Envoyeur; destinataire: string; maintenant: () => Date; journal: Journal };

const heure = (iso: string) => new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }).format(new Date(iso)).replace(':', ' h ');
/** Ne lève jamais : ce guet passe après la surveillance du site et ne doit rien lui coûter. Sans ligne « alertes », rien n'est installé, rien n'est dit. */
export async function guetter(d: DependancesGuet): Promise<'rien' | 'muettes' | 'revenues' | 'echec'> {
  try {
    const m = await d.lire(); if (!m?.vuLe) return 'rien';
    const muettes = !(d.maintenant().getTime() - Date.parse(m.vuLe) <= MUETTE_MS); // une date illisible compte comme un silence
    if (muettes === Boolean(m.ditLe)) return 'rien';
    const ecrire = (sujet: string, lignes: string[]) => d.envoyer({ a: d.destinataire, sujet, texte: lignes.join('\n\n'), html: lignes.map((l) => `<p>${l}</p>`).join('') });
    // Noter AVANT d'écrire : si l'on ne sait plus noter, mieux vaut pas d'e-mail qu'un e-mail par minute.
    if (!muettes) { if (!(await d.oublier())) return 'rien'; await ecrire('Les alertes sont revenues', ['La fonction des alertes tourne de nouveau. Rien à faire.']); return 'revenues'; }
    if (!(await d.dire(d.maintenant().toISOString()))) return 'rien';
    try {
      const date = Date.parse(m.vuLe);
      await ecrire('Les alertes ne passent plus', [
        `Dernier passage complet : ${Number.isNaN(date) ? 'inconnu' : heure(m.vuLe)}.`,
        'Le site, lui, est surveillé à part. Mais la fonction des alertes ne va plus au bout, ou ne joint plus la ligne qui réveille : ne comptez ni sur la sonnerie de la plateforme, ni sur les notifications.',
        'À faire : demandez à Claude de lire les journaux de la fonction des alertes. Un e-mail vous dira quand elle est revenue.',
      ]);
    } catch (e) { await d.oublier(); throw e; } // l'e-mail n'est pas parti : on réessaie dans une minute
    d.journal({ niveau: 'erreur', evenement: 'alertes_muettes', vuLe: m.vuLe });
    return 'muettes';
  } catch (e) { d.journal({ niveau: 'erreur', evenement: 'guet_en_echec', ...motifErreur(e) }); return 'echec'; }
}
