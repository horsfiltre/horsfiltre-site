// Les messages avec l'accompagnant. Un message part une fois, même si le téléphone le renvoie.
import { ErreurVersion } from '../magasin.mts';
import type { ContexteModule, ModuleServeur } from '../noyau.mts';
import { objet, refuser, texteLong } from './outils.mts';

export type Message = { id: string; de: 'candidat' | 'equipe'; texte: string; le: string };
type Lu = { candidat?: string; equipe?: string };
const GARDES = 400;
const sien = (qui: 'candidat' | 'equipe') => ({
  'GET ': async ({ rayon }: ContexteModule) => {
    const [m, lu] = await Promise.all([rayon.lister<Message>('m-'), rayon.lire<Lu>('lu')]);
    const messages = m.map((f) => f.valeur).slice(-GARDES), jusqua = lu?.valeur[qui] ?? '';
    return { messages, nouveaux: messages.filter((x) => x.de !== qui && x.le > jusqua).length };
  },
  'POST ': async ({ rayon, corps, maintenant }: ContexteModule) => {
    const o = objet(corps()), texte = texteLong(o.texte, 4000) || refuser('Votre message est vide.'), envoi = typeof o.envoi === 'string' && /^[\w-]{8,40}$/.test(o.envoi) ? o.envoi : refuser('Rechargez la page, puis recommencez.');
    const trace = await rayon.lire<Message>(`envoi-${qui}-${envoi}`);
    if (trace) return trace.valeur;
    const le = maintenant.toISOString(), m: Message = { id: `${le}-${envoi}`, de: qui, texte, le };
    try { await rayon.ecrire(`envoi-${qui}-${envoi}`, m, 0); } catch (e) { if (e instanceof ErreurVersion) return (await rayon.lire<Message>(`envoi-${qui}-${envoi}`))!.valeur; throw e; }
    await rayon.ecrire(`m-${m.id}`, m, 0);
    return m;
  },
  'PUT /lu': async ({ rayon, maintenant }: ContexteModule) => {
    const f = await rayon.lire<Lu>('lu');
    try { await rayon.ecrire<Lu>('lu', { ...f?.valeur, [qui]: maintenant.toISOString() }, f?.version ?? 0); } catch (e) { if (!(e instanceof ErreurVersion)) throw e; } // l'autre vient de lire aussi : sans conséquence
    return {};
  },
});
export const messages: ModuleServeur = { id: 'messages', etat: 'ouvert', nouvelles: async (c) => { const { nouveaux, messages: l } = await sien('candidat')['GET '](c), dernier = l.filter((m) => m.de === 'equipe').at(-1); return nouveaux && dernier ? [{ cle: `message:${dernier.id}`, titre: c.accompagnant, texte: nouveaux > 1 ? `${nouveaux} messages pour vous.` : 'Un message pour vous.' }] : []; }, aFaire: async (c) => { const { nouveaux, messages: l } = await sien('equipe')['GET '](c), premier = l.filter((m) => m.de === 'candidat').at(-nouveaux); return nouveaux && premier ? [{ quoi: 'message' as const, depuis: premier.le, candidatureId: null, titre: null, nombre: nouveaux }] : []; }, routes: sien('candidat'), equipe: sien('equipe') };
