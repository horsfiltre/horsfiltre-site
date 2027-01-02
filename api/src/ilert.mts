// La ligne qui réveille : ilert. Un seul client pour tout le monde, la surveillance du site et la veille de la plateforme.
//
// Chaque source a SA clé d'alerte : la fin d'une panne ne ferme jamais l'alarme d'une autre. Chez ilert, un second appel sur une
// alerte encore ouverte s'y ajoute sans sonner de nouveau, et une fin sans alerte ouverte ne fait rien : réessayer est donc sans risque.
// La clé d'intégration voyage dans le corps de la demande : elle n'apparaît ni dans une adresse, ni dans une erreur, ni au journal.

export const CLES_ALERTE = { site: 'horsfiltre-production', plateforme: 'horsfiltre-plateforme', essai: 'horsfiltre-exercice' } as const;
export type Ligne = { sonner: (resume: string, details: string) => Promise<void>; cesser: () => Promise<void> };

const DELAI_MS = 6_000;
const exiger = (r: Response, quoi: string) => { if (!r.ok) throw new Error(`${quoi} : code ${r.status}`); };

/** L'alarme (priorité haute) et sa fin. `cle` : la clé, ou de quoi la lire au moment de s'en servir. */
export function creerIlert(cle: string | (() => Promise<string | undefined>), alerte: (typeof CLES_ALERTE)[keyof typeof CLES_ALERTE], fetchImpl: typeof fetch = fetch): Ligne {
  const evenement = async (corps: Record<string, unknown>) => {
    const integrationKey = typeof cle === 'string' ? cle : await cle();
    if (!integrationKey) throw new Error('ilert : clé absente ou illisible');
    exiger(await fetchImpl('https://api.ilert.com/api/events', { method: 'POST', signal: AbortSignal.timeout(DELAI_MS), headers: { 'content-type': 'application/json' }, body: JSON.stringify({ integrationKey, alertKey: alerte, ...corps }) }), 'ilert');
  };
  return { sonner: (summary, details) => evenement({ eventType: 'ALERT', priority: 'HIGH', summary, details }), cesser: () => evenement({ eventType: 'RESOLVE' }) };
}
/** Le battement : il prouve que la surveillance elle-même tourne. Son absence sonne. */
export const creerBattement = (cle: string, fetchImpl: typeof fetch = fetch) => async (): Promise<void> => {
  exiger(await fetchImpl(`https://beat.ilert.com/api/pings/${encodeURIComponent(cle)}`, { method: 'POST', signal: AbortSignal.timeout(DELAI_MS) }), 'battement');
};
