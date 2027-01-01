export const ETAPES = { envoyee: 'Envoyée', relancee: 'Relancée', entretien: 'Entretien', proposition: 'Proposition', signee: 'Signée', refusee: 'Refusée' };
const jour = new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', day: 'numeric', month: 'long' });
export const leJour = (iso) => jour.format(new Date(iso)).replace(/^1 /, '1er ');
/** « Élan » se trouve en tapant « elan », « le petit atelier » en tapant « atel ». */
export const simple = (t) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
export const correspond = (nom, cherche) => { const q = simple(cherche), n = simple(nom); return !q || n.startsWith(q) || n.includes(` ${q}`) || (q.length > 2 && n.includes(q)); };
