// Ce qu'on utilise le plus, montré en premier. Une seule règle, pour les stickers à soi et pour ceux de la banque.
//
// Compter les envois ne suffit pas : un vieux favori resterait devant pour toujours, et une blague envoyée dix fois de suite
// prendrait sa place en une minute. On garde donc deux mémoires, qui s'effacent toutes seules :
//   - la vive (moitié oubliée en 4 jours) : ce qu'on aime en ce moment ;
//   - la longue (moitié oubliée en 60 jours) : les fidèles, qui reviennent même après deux semaines sans servir.
// Une rafale ne compte presque pas plus qu'un envoi, et servir dans plusieurs discussions compte davantage que servir dans une seule.
// Deux nombres suffisent : rien à recalculer, aucun historique de qui a envoyé quoi et quand.

export type Habitude = { vive: number; longue: number; le: string; fois: number; rafale?: number; avec?: string[] };
const JOUR = 86_400_000, VIVE = 4, LONGUE = 60, RAFALE_MS = 10 * 60_000, DISCUSSIONS = 6;
const reste = (jours: number, moitie: number) => 2 ** (-jours / moitie);
const ecart = (h: Habitude, maintenant: Date) => Math.max(0, maintenant.getTime() - Date.parse(h.le)) / JOUR;

/** Il vient de servir, dans la discussion `avec`. */
export function servir(h: Habitude | undefined, maintenant: Date, avec: string): Habitude {
  const le = maintenant.toISOString(); if (!h) return { vive: 1, longue: 1, le, fois: 1, avec: [avec] };
  const j = ecart(h, maintenant), suite = j * JOUR < RAFALE_MS, rafale = suite ? (h.rafale ?? 0) + 1 : 0, ailleurs = !h.avec?.includes(avec);
  const poids = (suite && !ailleurs ? 1 / (1 + rafale) ** 2 : 1) * (ailleurs ? 1.5 : 1);
  return { vive: h.vive * reste(j, VIVE) + poids, longue: h.longue * reste(j, LONGUE) + poids, le, fois: h.fois + (suite && !ailleurs ? 0 : 1), ...(rafale ? { rafale } : {}), avec: [avec, ...(h.avec ?? []).filter((x) => x !== avec)].slice(0, DISCUSSIONS) };
}
/** Combien de fois par jour, à peu près : la moyenne de ce que disent les deux mémoires. */
export function note(h: Habitude | undefined, maintenant: Date): number {
  if (!h) return 0;
  const j = ecart(h, maintenant); return Math.LN2 * (h.vive * reste(j, VIVE) / VIVE + h.longue * reste(j, LONGUE) / LONGUE) / 2;
}
/** Un préféré a servi au moins deux fois, à des moments différents, et sert encore. */
const ENCORE = .004;
/** Les préférés d'abord, du plus au moins aimé ; puis les autres, le dernier arrivé devant. */
export function classer<T extends { le: string; usage?: Habitude }>(l: readonly T[], maintenant: Date, places: number, minimum = 2): { preferes: T[]; autres: T[] } {
  const notes = new Map(l.map((x) => [x, note(x.usage, maintenant)])), recent = (a: T, b: T) => b.le.localeCompare(a.le);
  const preferes = l.filter((x) => (x.usage?.fois ?? 0) >= minimum && notes.get(x)! >= ENCORE).sort((a, b) => notes.get(b)! - notes.get(a)! || recent(a, b)).slice(0, places), pris = new Set(preferes);
  return { preferes, autres: l.filter((x) => !pris.has(x)).sort(recent) };
}
