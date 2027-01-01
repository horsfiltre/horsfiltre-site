// Les messages avec l'accompagnant. Un message part une fois, même si le téléphone le renvoie.
//
// Le direct ne coûte presque rien : la conversation ouverte demande `/direct` toutes les quelques secondes, et le serveur ne
// relit les messages que si le repère `fil` a changé. Chaque écriture visible avance ce repère APRÈS avoir écrit : on peut
// relire une fois de trop, jamais manquer un message.
import { ErreurVersion } from '../magasin.mts';
import type { ContexteModule, ModuleServeur } from '../noyau.mts';
import { introuvable, objet, refuser, texteLong } from './outils.mts';

type Qui = 'candidat' | 'equipe';
export type Message = {
  id: string; de: Qui; texte: string; le: string;
  /** Le message auquel on répond. Son numéro seulement : s'il est supprimé, plus rien n'en reste ici. */
  cite?: string;
  modifie?: string; supprime?: true;
  reactions?: Partial<Record<Qui, string>>;
  garde?: Partial<Record<Qui, true>>;
};
/** Ce qui part à l'écran : ce que l'autre garde pour lui ne se voit pas. */
type Vu = Omit<Message, 'garde'> & { garde?: true };
type Lu = Partial<Record<Qui, string>>;
const GARDES = 400, SIGNES = 4000, ECRIT_MS = 7000;
const FORMAT_ID = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z-[\w-]{8,40}$/;
const EMOJI = /^(?=.{1,24}$)(?:\p{Extended_Pictographic}|\p{Emoji_Modifier}|\p{Regional_Indicator}|[\u200d\ufe0f\u20e3#*0-9]|[\u{e0020}-\u{e007f}])+$/u;
const unSeul = (t: string) => EMOJI.test(t) && /\p{Extended_Pictographic}|\p{Regional_Indicator}|\u20e3/u.test(t) && [...new Intl.Segmenter('fr', { granularity: 'grapheme' }).segment(t)].length === 1;

/** Écrire sur ce qu'on vient de lire ; si l'autre a écrit entre-temps, relire et recommencer. */
async function changer<T>({ rayon }: ContexteModule, cle: string, faire: (avant: T | undefined) => T | undefined): Promise<T | undefined> {
  for (let essai = 1; ; essai++) {
    const f = await rayon.lire<T>(cle), apres = faire(f?.valeur);
    if (apres === undefined) return f?.valeur;
    try { return (await rayon.ecrire<T>(cle, apres, f?.version ?? 0)).valeur; } catch (e) { if (!(e instanceof ErreurVersion) || essai === 6) throw e; }
  }
}
const avancer = (c: ContexteModule) => changer<{ le: string }>(c, 'fil', () => ({ le: c.maintenant.toISOString() }));

const sien = (qui: Qui) => {
  const autre: Qui = qui === 'candidat' ? 'equipe' : 'candidat';
  const montrer = ({ garde, ...m }: Message): Vu => (garde?.[qui] ? { ...m, garde: true } : m);
  const tout = async ({ rayon }: ContexteModule) => {
    const fil = await rayon.lire('fil'); // avant les messages : ce qui arrive pendant la lecture sera relu
    const [m, lu] = await Promise.all([rayon.lister<Message>('m-'), rayon.lire<Lu>('lu')]);
    const messages = m.map((f) => montrer(f.valeur)).slice(-GARDES), jusqua = lu?.valeur[qui] ?? '';
    return { messages, nouveaux: messages.filter((x) => x.de !== qui && !x.supprime && x.le > jusqua).length, repere: fil?.version ?? 0, vu: lu?.valeur[autre] ?? null };
  };
  /** Un geste sur un message qui existe, puis l'autre écran le voit. */
  const sur = async (c: ContexteModule, aMoi: boolean, faire: (m: Message, o: Record<string, unknown>) => Message) => {
    const o = objet(c.corps()), id = typeof o.id === 'string' && FORMAT_ID.test(o.id) ? o.id : introuvable('Ce message n’existe plus.');
    const m = await changer<Message>(c, `m-${id}`, (avant) => {
      if (!avant || avant.supprime) return introuvable('Ce message n’existe plus.');
      if (aMoi && avant.de !== qui) return refuser('Ce message n’est pas le vôtre.', 403, 'pas_le_votre');
      return faire(avant, o);
    });
    await avancer(c);
    return montrer(m!);
  };
  return {
    'GET ': tout,
    'GET /direct': async (c: ContexteModule) => {
      const connu = Number(c.requete.repere), [fil, lu, e] = await Promise.all([c.rayon.lire('fil'), c.rayon.lire<Lu>('lu'), c.rayon.lire<{ le: string }>(`ecrit-${autre}`)]);
      const ecrit = Boolean(e && c.maintenant.getTime() - Date.parse(e.valeur.le) < ECRIT_MS);
      return (fil?.version ?? 0) === connu ? { repere: connu, vu: lu?.valeur[autre] ?? null, ecrit } : { ...await tout(c), ecrit };
    },
    'POST ': async (c: ContexteModule) => {
      const { rayon, corps, maintenant } = c, o = objet(corps()), texte = texteLong(o.texte, SIGNES) || refuser('Votre message est vide.');
      const envoi = typeof o.envoi === 'string' && /^[\w-]{8,40}$/.test(o.envoi) ? o.envoi : refuser('Rechargez la page, puis recommencez.');
      const cite = o.cite === undefined || o.cite === null ? undefined : typeof o.cite === 'string' && FORMAT_ID.test(o.cite) && await rayon.lire(`m-${o.cite}`) ? o.cite : introuvable('Le message auquel vous répondez n’existe plus.');
      // La trace ne garde que le numéro et l'heure : supprimer un message n'en laisse aucune copie.
      let { le } = { le: maintenant.toISOString() };
      const trace = `envoi-${qui}-${envoi}`;
      try { await rayon.ecrire(trace, { le }, 0); } catch (e) { if (!(e instanceof ErreurVersion)) throw e; le = (await rayon.lire<{ le: string }>(trace))!.valeur.le; }
      const id = `${le}-${envoi}`, m: Message = { id, de: qui, texte, le, ...(cite ? { cite } : {}) };
      // Déjà arrivé : on rend ce qui est rangé. Coupé entre la trace et le message : on finit le travail.
      try { await rayon.ecrire(`m-${id}`, m, 0); } catch (e) { if (!(e instanceof ErreurVersion)) throw e; return montrer((await rayon.lire<Message>(`m-${id}`))!.valeur); }
      await avancer(c);
      return montrer(m);
    },
    'PUT /modifier': (c: ContexteModule) => sur(c, true, (m, o) => ({ ...m, texte: texteLong(o.texte, SIGNES) || refuser('Votre message est vide.'), modifie: c.maintenant.toISOString() })),
    'PUT /supprimer': (c: ContexteModule) => sur(c, true, (m) => ({ id: m.id, de: m.de, le: m.le, texte: '', supprime: true })),
    'PUT /reaction': (c: ContexteModule) => sur(c, false, (m, o) => {
      const { [qui]: _avant, ...reste } = m.reactions ?? {};
      if (o.emoji === null) return { ...m, reactions: reste };
      return typeof o.emoji === 'string' && unSeul(o.emoji) ? { ...m, reactions: { ...reste, [qui]: o.emoji } } : refuser('Choisissez un emoji.');
    }),
    'PUT /garder': (c: ContexteModule) => sur(c, false, (m, o) => { const { [qui]: _avant, ...reste } = m.garde ?? {}; return { ...m, garde: o.garde === true ? { ...reste, [qui]: true as const } : reste }; }),
    'PUT /ecrit': async (c: ContexteModule) => { await changer(c, `ecrit-${qui}`, () => ({ le: c.maintenant.toISOString() })); return {}; },
    'PUT /lu': async (c: ContexteModule) => { await changer<Lu>(c, 'lu', (l) => ({ ...l, [qui]: c.maintenant.toISOString() })); return {}; },
  };
};

export const messages: ModuleServeur = {
  id: 'messages', etat: 'ouvert', routes: sien('candidat'), equipe: sien('equipe'),
  nouvelles: async (c) => {
    const { nouveaux, messages: l } = await sien('candidat')['GET '](c), dernier = l.filter((m) => m.de === 'equipe' && !m.supprime).at(-1);
    return nouveaux && dernier ? [{ cle: `message:${dernier.id}`, titre: c.accompagnant, texte: nouveaux > 1 ? `${nouveaux} messages pour vous.` : 'Un message pour vous.' }] : [];
  },
  aFaire: async (c) => {
    const { nouveaux, messages: l } = await sien('equipe')['GET '](c), premier = l.filter((m) => m.de === 'candidat' && !m.supprime).at(-nouveaux);
    return nouveaux && premier ? [{ quoi: 'message' as const, depuis: premier.le, candidatureId: null, titre: null, nombre: nouveaux }] : [];
  },
};
