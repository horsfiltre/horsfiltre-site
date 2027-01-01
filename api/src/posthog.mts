// Lire la mesure d'audience dans PostHog (ADR-0015) : des totaux, jamais une personne. La clé ne permet que de lire.
const instant = (d: Date): string => `toDateTime('${d.toISOString().slice(0, 19).replace('T', ' ')}', 'UTC')`;

/**
 * Le chemin des visiteurs, sur la période et sur celle d'avant. Une personne compte une fois par jour : sans cookie, rien ne
 * permet de la reconnaître le lendemain, et c'est voulu. Qui réserve a forcément ouvert l'agenda : chaque étape contient la suivante.
 */
export const requeteChemin = (avant: Date, debut: Date, fin: Date): string => `SELECT periode, count() AS visites, countIf(a) AS agenda, countIf(h) AS heure, countIf(r) AS reserve, countIf(t) AS telephone FROM (
  SELECT distinct_id, toDate(timestamp) AS jour, if(min(timestamp) >= ${instant(debut)}, 'maintenant', 'avant') AS periode,
    max(event = 'échange réservé') AS r, max(event IN ('heure choisie', 'échange réservé')) AS h,
    max(event IN ('heure choisie', 'échange réservé') OR (event = '$pageview' AND properties.$pathname = '/reserver/')) AS a,
    max(properties.$device_type = 'Mobile') AS t
  FROM events WHERE timestamp >= ${instant(avant)} AND timestamp < ${instant(fin)}
  GROUP BY distinct_id, jour HAVING countIf(event = '$pageview') > 0) GROUP BY periode`;

/**
 * Où l'on part, par quelle page et par quel chemin on arrive, ce qu'on touche, ce qui bloque. `n` : combien ; `r` : combien ont réservé.
 * L'étiquette d'un lien (« tiktok ») n'existe qu'avec l'accord de la personne ; sinon, seul le nom du site d'où elle vient est connu.
 */
export const requeteDetails = (debut: Date, fin: Date): string => {
  const quand = `timestamp >= ${instant(debut)} AND timestamp < ${instant(fin)}`;
  const garder = (genre: string, combien: number, sous: string) => `SELECT '${genre}' AS genre, toString(nom) AS nom, n, r FROM (${sous} ORDER BY n DESC LIMIT ${combien})`;
  const parVisite = (nom: string) => `SELECT nom, count() AS n, countIf(reserve) AS r FROM (SELECT distinct_id, toDate(timestamp) AS jour, ${nom} AS nom, max(event = 'échange réservé') AS reserve, countIf(event = '$pageview') AS vues FROM events WHERE ${quand} GROUP BY distinct_id, jour) WHERE vues > 0 AND nom != '' GROUP BY nom`;
  return [
    garder('depart', 5, `SELECT nom, count() AS n, 0 AS r FROM (SELECT distinct_id, toDate(timestamp) AS jour, argMaxIf(properties.$pathname, timestamp, event = '$pageview') AS nom, max(event = 'échange réservé') AS reserve, countIf(event = '$pageview') AS vues FROM events WHERE ${quand} GROUP BY distinct_id, jour) WHERE reserve = 0 AND vues > 0 GROUP BY nom`),
    garder('origine', 40, parVisite(`argMinIf(coalesce(nullIf(toString(properties.utm_source), ''), toString(properties.$referring_domain)), timestamp, event = '$pageview')`)),
    garder('entree', 8, parVisite(`argMinIf(properties.$pathname, timestamp, event = '$pageview')`)),
    garder('touche', 5, `SELECT properties.$el_text AS nom, count() AS n, 0 AS r FROM events WHERE ${quand} AND event = '$autocapture' AND properties.$event_type = 'click' AND properties.$el_text != '' GROUP BY nom`),
    garder('blocage', 5, `SELECT event AS nom, uniq(distinct_id) AS n, 0 AS r FROM events WHERE ${quand} AND event IN ('aucun créneau libre', 'formulaire incomplet', 'formulaire abandonné', '$rageclick') GROUP BY nom`),
  ].join(' UNION ALL ');
};

export type LigneChemin = { visites: number; agenda: number; heure: number; reserve: number; telephone: number };
export type Detail = { nom: string; n: number; r: number };
export type Details = Record<'depart' | 'origine' | 'entree' | 'touche' | 'blocage', Detail[]>;
export type Mesure = {
  chemin: (avant: Date, debut: Date, fin: Date) => Promise<{ maintenant: LigneChemin; avant: LigneChemin }>;
  details: (debut: Date, fin: Date) => Promise<Details>;
};

const nombre = (v: unknown): number => { const n = Number(v); return Number.isFinite(n) && n >= 0 ? Math.round(n) : 0; };

export function creerMesure(o: { cle: string; projet: string; hote?: string; fetchImpl?: typeof fetch }): Mesure {
  const { cle, projet, hote = 'https://eu.posthog.com', fetchImpl = fetch } = o;
  const interroger = async (name: string, query: string): Promise<unknown[][]> => {
    const r = await fetchImpl(`${hote}/api/projects/${encodeURIComponent(projet)}/query/`, {
      method: 'POST', signal: AbortSignal.timeout(7_000), headers: { authorization: `Bearer ${cle}`, 'content-type': 'application/json' },
      body: JSON.stringify({ name, query: { kind: 'HogQLQuery', query } }),
    });
    // Le corps d'une erreur n'est ni lu ni journalisé : il peut recopier la demande.
    if (!r.ok) throw Object.assign(new Error(`PostHog : code ${r.status}`), { name: `PostHog${r.status}` });
    const corps = await r.json() as { results?: unknown };
    if (!Array.isArray(corps.results)) throw new Error('PostHog : réponse inattendue');
    return corps.results as unknown[][];
  };
  return {
    async chemin(avant, debut, fin) {
      const vide = (): LigneChemin => ({ visites: 0, agenda: 0, heure: 0, reserve: 0, telephone: 0 });
      const resultat = { maintenant: vide(), avant: vide() };
      for (const l of await interroger('pilotage : chemin', requeteChemin(avant, debut, fin))) {
        if (l[0] === 'maintenant' || l[0] === 'avant') resultat[l[0]] = { visites: nombre(l[1]), agenda: nombre(l[2]), heure: nombre(l[3]), reserve: nombre(l[4]), telephone: nombre(l[5]) };
      }
      return resultat;
    },
    async details(debut, fin) {
      const d: Details = { depart: [], origine: [], entree: [], touche: [], blocage: [] };
      for (const [genre, nom, n, r] of await interroger('pilotage : détails', requeteDetails(debut, fin))) {
        if (typeof genre === 'string' && Object.hasOwn(d, genre)) d[genre as keyof Details].push({ nom: String(nom ?? '').trim().slice(0, 80), n: nombre(n), r: nombre(r) });
      }
      for (const l of Object.values(d)) l.sort((a, b) => b.n - a.n);
      return d;
    },
  };
}
