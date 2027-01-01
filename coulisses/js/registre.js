// Quels modules montrer, et dans quel ordre. Sans page et sans réseau : tout se teste.
export const CONTRAT = 2;
/** `etage` : une rangée de la scène. `toujours` : le bouton du bas. `coin` : le rond en haut. */
export const PLACES = ['etage', 'toujours', 'coin'];
const valide = (m) => m && typeof m === 'object' && /^[a-z][a-z-]{1,23}$/.test(m.id) && m.contrat === CONTRAT && PLACES.includes(m.place) && typeof m.titre === 'string' && m.titre.length > 0 && m.titre.length <= 24 && Number.isFinite(m.ordre) && typeof m.charger === 'function' && (m.lit === undefined || Array.isArray(m.lit));

/** Un module mal écrit, en double ou non ouvert par le serveur est laissé de côté ; les autres n'en savent rien. */
export function choisir(modules, ouverts, signaler = () => {}) {
  const vus = new Set(), seuls = new Set();
  return modules.filter((m) => {
    if (!valide(m) || vus.has(m.id) || (m.place !== 'etage' && seuls.has(m.place))) { signaler(m?.id ?? 'inconnu'); return false; }
    vus.add(m.id);
    if (!ouverts.includes(m.id)) return false;
    if (m.place !== 'etage') seuls.add(m.place);
    return true;
  }).sort((a, b) => a.ordre - b.ordre || a.id.localeCompare(b.id));
}
