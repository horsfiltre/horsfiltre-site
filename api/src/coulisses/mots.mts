// Les dates telles qu'on les dit, à l'heure de Paris.
const TZ = 'Europe/Paris', JOUR = 86_400_000;
const date = new Intl.DateTimeFormat('fr-FR', { timeZone: TZ, day: 'numeric', month: 'long' }), semaine = new Intl.DateTimeFormat('fr-FR', { timeZone: TZ, weekday: 'long' }), cle = new Intl.DateTimeFormat('en-CA', { timeZone: TZ }), hm = new Intl.DateTimeFormat('fr-FR', { timeZone: TZ, hour: 'numeric', minute: '2-digit', hourCycle: 'h23' });
export const heureDite = (iso: string) => { const p = Object.fromEntries(hm.formatToParts(new Date(iso)).map((x) => [x.type, x.value])); return `${Number(p.hour)}\u00a0h${p.minute === '00' ? '' : `\u00a0${p.minute}`}`; };
export const heureParis = (d: Date) => Number(hm.formatToParts(d).find((x) => x.type === 'hour')!.value);
/** « Demain, 14 h », « Jeudi, 18 h 45 », « Le 22 janvier, 9 h ». */
export function quandDit(iso: string, maintenant: Date): string {
  const d = new Date(iso), n = Math.round((Date.parse(cle.format(d)) - Date.parse(cle.format(maintenant))) / JOUR), s = semaine.format(d);
  return `${n === 0 ? 'Aujourd’hui' : n === 1 ? 'Demain' : n > 1 && n < 7 ? s[0]!.toLocaleUpperCase('fr') + s.slice(1) : `Le ${date.format(d).replace(/^1 /, '1er ')}`}, ${heureDite(iso)}`;
}
