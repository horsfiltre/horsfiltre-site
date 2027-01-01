// Quels modules montrer, et dans quel ordre. Sans page et sans réseau : tout se teste.
export const CONTRAT = 1;
export const PLACES = 4;

const valide = (m) => m && typeof m === 'object' && /^[a-z][a-z-]{1,23}$/.test(m.id) && m.contrat === CONTRAT && typeof m.titre === 'string' && m.titre.length > 0 && m.titre.length <= 14 && Number.isFinite(m.ordre) && typeof m.charger === 'function';

/** Un module mal écrit, en double ou non ouvert par le serveur est laissé de côté ; les autres n'en savent rien. */
export function choisir(modules, ouverts, signaler = () => {}) {
  const vus = new Set();
  return modules.filter((m) => {
    if (!valide(m) || vus.has(m.id)) { signaler(m?.id ?? 'inconnu'); return false; }
    vus.add(m.id);
    return ouverts.includes(m.id);
  }).sort((a, b) => a.ordre - b.ordre || a.id.localeCompare(b.id));
}

/** La barre tient quatre places. Au cinquième module, la dernière devient « Plus » : on peut en ajouter autant qu'on veut. */
export function ranger(modules) {
  return modules.length <= PLACES ? { barre: modules, plus: [] } : { barre: modules.slice(0, PLACES - 1), plus: modules.slice(PLACES - 1) };
}
