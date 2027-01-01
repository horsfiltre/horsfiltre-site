// Les mots et les dates, sans toucher à la page : tout se teste.
export const ETAPES = { a_relire: 'À relire', prete: 'Feu vert', envoyee: 'Envoyée', relancee: 'Relancée', entretien: 'Entretien', proposition: 'Proposition', signee: 'Signée', refusee: 'Refusée' };
const TZ = 'Europe/Paris', JOUR = 86_400_000;
const date = new Intl.DateTimeFormat('fr-FR', { timeZone: TZ, day: 'numeric', month: 'long' }), semaine = new Intl.DateTimeFormat('fr-FR', { timeZone: TZ, weekday: 'long' }), cle = new Intl.DateTimeFormat('en-CA', { timeZone: TZ }), heure = new Intl.DateTimeFormat('fr-FR', { timeZone: TZ, hour: 'numeric', minute: '2-digit', hourCycle: 'h23' });
const maj = (t) => t[0].toLocaleUpperCase('fr') + t.slice(1);
export const leJour = (iso) => date.format(new Date(iso)).replace(/^1 /, '1er ');
export const lHeure = (iso) => { const p = Object.fromEntries(heure.formatToParts(new Date(iso)).map((x) => [x.type, x.value])); return `${Number(p.hour)}\u00a0h${p.minute === '00' ? '' : `\u00a0${p.minute}`}`; };
/** Combien de nuits d'ici là, à Paris. */
export const nuits = (iso, maintenant = new Date()) => Math.round((Date.parse(cle.format(new Date(iso))) - Date.parse(cle.format(maintenant))) / JOUR);
export function quand(iso, maintenant = new Date()) {
  const n = nuits(iso, maintenant), j = n === 0 ? 'Aujourd’hui' : n === 1 ? 'Demain' : n > 1 && n < 7 ? maj(semaine.format(new Date(iso))) : `Le ${leJour(iso)}`;
  return `${j}, ${lHeure(iso)}`;
}
export const depuis = (iso, maintenant = new Date()) => { const n = -nuits(iso, maintenant); return n <= 0 ? 'aujourd’hui' : n === 1 ? 'hier' : n < 7 ? semaine.format(new Date(iso)) : `le ${leJour(iso)}`; };
/** « Élan » se trouve en tapant « elan », « le petit atelier » en tapant « atel ». */
export const simple = (t) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
export const correspond = (nom, cherche) => { const q = simple(cherche), n = simple(nom); return !q || n.startsWith(q) || n.includes(` ${q}`) || (q.length > 2 && n.includes(q)); };
/** Des questions séparées par une ligne vide : la première ligne est la question, le reste la réponse. */
export const questions = (t) => t.split(/\n\s*\n/).map((b) => b.split('\n').map((l) => l.trim()).filter(Boolean)).filter((b) => b.length).map(([q, ...r]) => ({ question: q.replace(/^(#+|[-•]|\d+[.)])\s*/, ''), reponse: r.join(' ') }));
