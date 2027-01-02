export class ErreurApi extends Error { constructor(statut, code, message) { super(message); this.statut = statut; this.code = code; } }

export function creerApi(base, fetchImpl = (...a) => fetch(...a)) {
  return async function appeler(methode, chemin, corps) {
    let r;
    try {
      r = await fetchImpl(`${base}/v1/coulisses${chemin}`, { method: methode, credentials: 'include', signal: AbortSignal.timeout(chemin.endsWith('/fabriquer') ? 28_000 : 12_000), ...(corps === undefined ? {} : { headers: { 'content-type': 'application/json' }, body: JSON.stringify(corps) }) });
    } catch { throw new ErreurApi(0, 'reseau', 'Pas de réseau. Réessayez dans un instant.'); }
    const d = await r.json().catch(() => null);
    if (r.ok && d === null) throw new ErreurApi(0, 'reseau', 'Pas de réseau. Réessayez dans un instant.'); // coupé au milieu de la réponse : ce n'est pas une réponse vide
    if (!r.ok) throw new ErreurApi(r.status, d?.code ?? 'inconnue', d?.title ?? 'Une erreur s’est produite. Réessayez dans un instant.');
    return d;
  };
}
