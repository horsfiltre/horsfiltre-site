// Ce que l'administration lit en dehors de la table de la plateforme : la mesure d'audience et la mémoire de la surveillance.
// Tout est facultatif : sans ces réglages, l'administration fonctionne, et Pilotage dit simplement ce qui manque.
import { GetParameterCommand, type SSMClient } from '@aws-sdk/client-ssm';
import { GetCommand, type DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';
import type { DependancesHttp } from './commun.mts';
import type { Panne, Sante } from './pilotage.mts';
import { creerMesure, type Mesure } from './posthog.mts';

export function creerObservation(env: Record<string, string | undefined>, clients: { ssm: () => Pick<SSMClient, 'send'>; document: () => Pick<DynamoDBDocumentClient, 'send'>; fetchImpl?: typeof fetch }): Pick<DependancesHttp, 'mesure' | 'sante'> {
  const param = env.PARAM_CLE_MESURE?.trim(), projet = env.PROJET_MESURE?.trim(), table = env.TABLE_SURVEILLANCE?.trim();
  let mesure: Mesure | undefined;
  return {
    ...(param && projet ? {
      // La clé n'est lue qu'au premier besoin : son absence ne doit jamais empêcher l'API de démarrer, ni quelqu'un de réserver.
      mesure: async () => {
        if (mesure) return mesure;
        try {
          const cle = (await clients.ssm().send(new GetParameterCommand({ Name: param, WithDecryption: true }))).Parameter?.Value?.trim();
          if (cle) mesure = creerMesure({ cle, projet, ...(clients.fetchImpl ? { fetchImpl: clients.fetchImpl } : {}) });
          return mesure;
        } catch (e) {
          if (e instanceof Error && e.name === 'ParameterNotFound') return undefined; // pas encore rangée
          throw e;
        }
      },
    } : {}),
    ...(table ? {
      sante: async (): Promise<Sante> => {
        const lire = async (id: string) => (await clients.document().send(new GetCommand({ TableName: table, Key: { id } }))).Item;
        const [production, passages] = await Promise.all([lire('production'), lire('passages')]);
        const etat = production?.etat as { panne?: boolean; depuis?: string; cibles?: string[] } | undefined;
        return {
          vuLe: typeof passages?.vuLe === 'string' ? passages.vuLe : null, mode: passages?.mode === 'actif' || passages?.mode === 'observation' ? passages.mode : null,
          enPanne: etat?.panne ? { depuis: etat.depuis ?? '', cibles: etat.cibles ?? [] } : null, pannes: (passages?.pannes as Panne[] | undefined) ?? [],
        };
      },
    } : {}),
  };
}
