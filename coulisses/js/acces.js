// Cloudflare Access garde la porte de la page, pas celle de l'API. Quand son passage expire sur une page restée ouverte, l'API répond
// encore, mais tout fichier demandé à la page part vers un écran de connexion : il n'arrive jamais, et l'erreur ressemble à une panne
// de réseau. On le reconnaît, et on dit quoi faire. Le même fichier dans les Coulisses et dans l'administration.

/** Vrai si la page elle-même demande à se réidentifier. Sans réseau, on ne sait pas : faux. */
export async function portePerimee(fetchImpl = (...a) => fetch(...a)) {
  try { const r = await fetchImpl('/config.json', { cache: 'no-store', redirect: 'manual' }); return r.type === 'opaqueredirect' || r.status === 401 || r.status === 403; } catch { return false; }
}
const CHAQUE = 10 * 60_000, RETOUR = 60_000;
/** Au retour sur la page, puis toutes les dix minutes. Jamais de rechargement d'office : un message en cours d'écriture serait perdu. */
export function surveillerPorte(montrer, verifier = portePerimee) {
  let perimee = false, vu = Date.now();
  const voir = async (attente) => {
    if (document.hidden) return;
    if (!perimee && Date.now() - vu >= attente) { vu = Date.now(); perimee = await verifier(); }
    if (perimee) montrer();
  };
  document.addEventListener('visibilitychange', () => voir(RETOUR));
  setInterval(() => voir(CHAQUE), 30_000);
}
