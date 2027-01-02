// Les messages avec l'accompagnant. Un message part une fois, même si le téléphone le renvoie.
//
// Le direct ne coûte presque rien : la conversation ouverte demande `/direct` toutes les quelques secondes, et le serveur ne
// relit les messages que si le repère `fil` a changé. Chaque écriture visible avance ce repère APRÈS avoir écrit : on peut
// relire une fois de trop, jamais manquer un message.
import { ErreurVersion } from '../magasin.mts';
import type { ContexteModule, ModuleServeur } from '../noyau.mts';
import type { DeLaBanque, Nature, Piece } from '../coffre.mts';
import { FORMAT_DEPOT, numero } from '../coffre.mts';
import { gardeDe } from './stickers.mts';
import { introuvable, ligne, objet, refuser, texteLong } from './outils.mts';

type Qui = 'candidat' | 'equipe';
export type Message = {
  id: string; de: Qui; texte: string; le: string;
  /** Le message auquel on répond. Son numéro seulement : s'il est supprimé, plus rien n'en reste ici. */
  cite?: string;
  /** Un vocal, une photo ou un document. Le fichier est dans le coffre ; ici, de quoi le montrer. */
  piece?: Piece | DeLaBanque;
  modifie?: string; supprime?: true;
  reactions?: Partial<Record<Qui, string>>;
  garde?: Partial<Record<Qui, true>>;
};
/** Ce qui part à l'écran : ce que l'autre garde pour lui ne se voit pas. */
type Vu = Omit<Message, 'garde' | 'piece'> & { garde?: true; piece?: Omit<Piece, 'fichier'> | DeLaBanque };
type Lu = Partial<Record<Qui, string>>;
/** KLIPY interdit de se faire une collection de ses contenus : on ne retient rien tant qu'elle n'a pas dit oui par écrit. */
const retenirLaBanque = () => process.env.BANQUE_RETENIR === 'oui';
/** Sans demande précise, les 400 derniers, comme avant les pages. Une réponse reste loin des 6 Mo d'une fonction Amazon, même en emojis. */
const GARDES = 400, OCTETS_PAR_PAGE = 3 * 1024 * 1024, SIGNES = 4000, ECRIT_MS = 7000;
const FORMAT_HEURE = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/;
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
const NATURES: readonly Nature[] = ['voix', 'photo', 'document', 'sticker', 'video'];
const nature = (v: unknown): Nature => NATURES.find((n) => n === v) ?? refuser('Ce fichier n’est pas pris en charge.');
const entier = (v: unknown, max: number) => (typeof v === 'number' && v > 0 && v <= max ? Math.round(v) : undefined);
/** Une adresse de la banque, et de nulle part ailleurs : sinon n'importe qui ferait charger n'importe quoi au téléphone de l'autre. */
function deLaBanque(o: Record<string, unknown>): DeLaBanque {
  const non = (): never => refuser('Ce GIF ne passe pas. Choisissez-en un autre.'), genre = (['stickers', 'gifs', 'clips'] as const).find((g) => g === o.genre) ?? non();
  const slug = typeof o.slug === 'string' && /^[\p{L}\p{N}_-]{1,200}$/u.test(o.slug) ? o.slug : non(), chezEux = (v: unknown) => { let u: URL; try { u = new URL(typeof v === 'string' && v.length <= 500 ? v : ''); } catch { return non(); } return u.protocol !== 'https:' || u.username || u.password || u.port || !/^([a-z0-9-]+\.)*klipy\.com$/.test(u.hostname) ? non() : u.href; };
  const url = chezEux(o.url), vue = o.vue === undefined || o.vue === null ? undefined : chezEux(o.vue);
  const titre = ligne(o.titre, 120), l = entier(o.l, 9000), h = entier(o.h, 9000);
  return { nature: 'banque', genre, slug, url, ...(vue ? { vue } : {}), ...(titre ? { titre } : {}), ...(l && h ? { l, h } : {}) };
}
/** Ce que le téléphone dit du fichier sert à l'affichage, jamais à la sécurité : le type et le poids, c'est nous qui les lisons. */
async function prendre(c: ContexteModule, qui: Qui, envoi: string, v: unknown): Promise<Piece | DeLaBanque> {
  const o = objet(v); if (o.nature === 'banque') return deLaBanque(o);
  const { fichiers } = c, n = nature(o.nature);
  if (n === 'sticker' && o.sticker !== undefined) return gardeDe(c, qui).envoyer(o.sticker, numero(`${qui}:${envoi}`)); // déjà dans sa collection : rien à envoyer
  const depot = typeof o.depot === 'string' && FORMAT_DEPOT.test(o.depot) ? o.depot : refuser('L’envoi est à refaire.'), nom = n === 'document' ? ligne(o.nom, 120) ?? 'Document' : undefined;
  const r = await fichiers.ranger(depot, n, nom);
  if (r === 'absent') return refuser('Le fichier n’est pas arrivé. Renvoyez-le.', 409, 'fichier_absent');
  if (r === 'inconnu') return refuser(n === 'document' ? 'Ce fichier ne passe pas. Envoyez un PDF, un Word, un Excel, un PowerPoint ou une image.' : 'Ce fichier ne passe pas.', 422, 'fichier_refuse');
  const duree = n === 'voix' || n === 'video' ? entier(o.duree, 86_400) : undefined, onde = n === 'voix' && Array.isArray(o.onde) ? o.onde.slice(0, 48).map((x) => Math.min(100, Math.max(4, Math.round(Number(x) || 4)))) : undefined, image = n === 'photo' || n === 'sticker' || n === 'video', l = image ? entier(o.l, 9000) : undefined, h = image ? entier(o.h, 9000) : undefined;
  const p: Piece = { nature: n, fichier: depot, ...r, ...(nom ? { nom } : {}), ...(duree ? { duree } : {}), ...(onde?.length ? { onde } : {}), ...(l && h ? { l, h } : {}) };
  if (n === 'sticker') await gardeDe(c, qui).garder(p, true); // ce qu'on crée, on le retrouve
  return p;
}
/** Ce que ce candidat a utilisé dans le mois, et ce que l'équipe lui a envoyé. Supprimer un message ne l'enlève pas : le service a été rendu. */
export type Usage = { fichiers: number; octets: number; voix: number };
export const cleUsage = (d: Date) => `usage-${d.toISOString().slice(0, 7)}`;
const noter = (c: ContexteModule, qui: Qui, p: Piece) => changer<Partial<Record<Qui, Usage>>>(c, cleUsage(c.maintenant), (u) => { const x = u?.[qui] ?? { fichiers: 0, octets: 0, voix: 0 }; return { ...u, [qui]: { fichiers: x.fichiers + 1, octets: x.octets + p.octets, voix: x.voix + (p.nature === 'voix' ? p.duree ?? 0 : 0) } }; });
const avancer = (c: ContexteModule) => changer<{ le: string }>(c, 'fil', () => ({ le: c.maintenant.toISOString() }));

const sien = (qui: Qui) => {
  const autre: Qui = qui === 'candidat' ? 'equipe' : 'candidat';
  const montrer = ({ garde, piece, ...m }: Message): Vu => { const { fichier: _cle, ...p } = { fichier: '', ...piece }; return { ...m, ...(piece ? { piece: p as Vu['piece'] } : {}), ...(garde?.[qui] ? { garde: true as const } : {}) }; };
  /** Une page, du plus ancien au plus récent. `suite` : le curseur à redonner en `avant` pour lire plus haut ; absent, on est au début. */
  const page = async ({ rayon, requete }: ContexteModule, avant?: string) => {
    const n = Number(requete.nombre ?? GARDES), max = Number.isInteger(n) && n >= 1 && n <= GARDES ? n : refuser(`Demandez entre 1 et ${GARDES} messages.`);
    const l = await rayon.derniers<Message>('m-', { max: max + 1, ...(avant ? { avant } : {}) }), messages: Vu[] = []; let octets = 0;
    for (const { valeur } of l.slice(0, max)) { const m = montrer(valeur); octets += Buffer.byteLength(JSON.stringify(m)); if (messages.length && octets > OCTETS_PAR_PAGE) break; messages.unshift(m); }
    return { messages, suite: messages.length < l.length ? messages[0]!.id : null };
  };
  /** Ce que l'autre a écrit depuis la dernière lecture, sans relire la conversation. Au-delà de 400, on ne compte plus. */
  const nonLus = async ({ rayon }: ContexteModule) => { const jusqua = (await rayon.lire<Lu>('lu'))?.valeur[qui] ?? ''; return (await rayon.derniers<Message>('m-', { max: GARDES, depuis: jusqua })).map((f) => f.valeur).filter((x) => x.de !== qui && !x.supprime && x.le > jusqua).reverse(); };
  const tout = async (c: ContexteModule) => {
    const fil = await c.rayon.lire('fil'); // avant les messages : ce qui arrive pendant la lecture sera relu
    const [p, nouveaux, lu] = await Promise.all([page(c), nonLus(c), c.rayon.lire<Lu>('lu')]);
    return { ...p, nouveaux: nouveaux.length, repere: fil?.version ?? 0, lu: lu?.valeur[qui] ?? '', vu: lu?.valeur[autre] ?? null };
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
    nonLus,
    routes: {
    /** `?nombre=50` : les 50 derniers. `?avant=<suite>` : ceux d'avant, et rien d'autre. */
    'GET ': async (c: ContexteModule): Promise<unknown> => (c.requete.avant === undefined ? tout(c) : page(c, FORMAT_ID.test(c.requete.avant) ? c.requete.avant : refuser('Rechargez la conversation.'))),
    'GET /direct': async (c: ContexteModule) => {
      const connu = Number(c.requete.repere), [fil, lu, e] = await Promise.all([c.rayon.lire('fil'), c.rayon.lire<Lu>('lu'), c.rayon.lire<{ le: string }>(`ecrit-${autre}`)]);
      const ecrit = Boolean(e && c.maintenant.getTime() - Date.parse(e.valeur.le) < ECRIT_MS);
      return (fil?.version ?? 0) === connu ? { repere: connu, vu: lu?.valeur[autre] ?? null, ecrit } : { ...await tout(c), ecrit };
    },
    'POST ': async (c: ContexteModule) => {
      const { rayon, corps, maintenant } = c, o = objet(corps()), avec = o.piece !== undefined, texte = avec ? '' : texteLong(o.texte, SIGNES) || refuser('Votre message est vide.');
      const envoi = typeof o.envoi === 'string' && /^[\w-]{8,40}$/.test(o.envoi) ? o.envoi : refuser('Rechargez la page, puis recommencez.');
      const cite = o.cite === undefined || o.cite === null ? undefined : typeof o.cite === 'string' && FORMAT_ID.test(o.cite) && await rayon.lire(`m-${o.cite}`) ? o.cite : introuvable('Le message auquel vous répondez n’existe plus.');
      // La trace ne garde que le numéro et l'heure : supprimer un message n'en laisse aucune copie.
      let { le } = { le: maintenant.toISOString() };
      const trace = `envoi-${qui}-${envoi}`;
      try { await rayon.ecrire(trace, { le }, 0); } catch (e) { if (!(e instanceof ErreurVersion)) throw e; le = (await rayon.lire<{ le: string }>(trace))!.valeur.le; }
      // Déjà arrivé : on rend ce qui est rangé. Coupé entre la trace et le message : on finit le travail.
      const id = `${le}-${envoi}`, deja = await rayon.lire<Message>(`m-${id}`);
      if (deja) return montrer(deja.valeur);
      const m: Message = { id, de: qui, texte, le, ...(cite ? { cite } : {}), ...(avec ? { piece: await prendre(c, qui, envoi, o.piece) } : {}) };
      try { await rayon.ecrire(`m-${id}`, m, 0); } catch (e) { if (!(e instanceof ErreurVersion)) throw e; return montrer((await rayon.lire<Message>(`m-${id}`))!.valeur); }
      await avancer(c);
      if (m.piece?.nature === 'banque') { if (retenirLaBanque()) await gardeDe(c, qui).retenir(m.piece).catch(() => {}); } else if (m.piece) await noter(c, qui, m.piece).catch(() => {}); // un compteur ne fait jamais échouer un envoi
      return montrer(m);
    },
    /** Une place dans l'entrée du coffre, pour un seul fichier. */
    'POST /depot': async (c: ContexteModule) => { const n = nature(objet(c.corps()).nature); const { fichiers } = c; await fichiers.surveiller(); return fichiers.deposer(n); },
    /** Où lire la pièce d'un message, pour une heure. Un document ne s'ouvre qu'une fois l'antivirus passé. */
    'GET /piece': async (c: ContexteModule) => {
      const id = c.requete.id ?? '', f = FORMAT_ID.test(id) ? await c.rayon.lire<Message>(`m-${id}`) : undefined, p = f?.valeur.piece; if (!p || p.nature === 'banque') return introuvable('Ce fichier n’existe plus.');
      if (p.refuse) return { etat: 'refuse' };
      const a = await c.fichiers.analyse(p);
      if (a === 'attente') return { etat: 'attente' };
      if (a === 'sain') return { etat: 'pret', url: await c.fichiers.adresse(p) };
      await c.fichiers.supprimer(p); await changer<Message>(c, `m-${id}`, (m) => m?.piece && m.piece.nature !== 'banque' ? { ...m, piece: { ...m.piece, refuse: true } } : undefined); await avancer(c);
      return { etat: 'refuse' };
    },
    /** La clé part au téléphone : la banque exige qu'il l'appelle lui-même, sans passer par nous. Ce n'est pas un secret. */
    'GET /banque': async (c: ContexteModule) => { const cle = await c.banque() ?? null; return { cle, connus: cle ? await gardeDe(c, qui).connus() : {} }; },
    // « Mes stickers » : chacun les siens. L'autre ne voit que ceux qu'on lui envoie.
    'GET /stickers': async (c: ContexteModule) => ({ stickers: await gardeDe(c, qui).lister() }),
    'PUT /stickers/garder': async (c: ContexteModule) => {
      const id = objet(c.corps()).id, m = typeof id === 'string' && FORMAT_ID.test(id) ? (await c.rayon.lire<Message>(`m-${id}`))?.valeur : undefined;
      if (m?.piece?.nature !== 'sticker' || !await gardeDe(c, qui).garder(m.piece)) return introuvable('Ce sticker n’existe plus.');
      return { stickers: await gardeDe(c, qui).lister() };
    },
    'PUT /stickers/retirer': async (c: ContexteModule) => { await gardeDe(c, qui).retirer(objet(c.corps()).sticker); return { stickers: await gardeDe(c, qui).lister() }; },
    'PUT /modifier': (c: ContexteModule) => sur(c, true, (m, o) => (m.piece ? refuser('Seul un texte se modifie.') : { ...m, texte: texteLong(o.texte, SIGNES) || refuser('Votre message est vide.'), modifie: c.maintenant.toISOString() })),
    'PUT /supprimer': async (c: ContexteModule) => {
      let piece: Piece | DeLaBanque | undefined;
      const r = await sur(c, true, (m) => { piece = m.piece; return { id: m.id, de: m.de, le: m.le, texte: '', supprime: true }; });
      if (piece && piece.nature !== 'banque' && !piece.refuse) await c.fichiers.supprimer(piece); // le fichier part avec le message
      return r;
    },
    'PUT /reaction': (c: ContexteModule) => sur(c, false, (m, o) => {
      const { [qui]: _avant, ...reste } = m.reactions ?? {};
      if (o.emoji === null) return { ...m, reactions: reste };
      return typeof o.emoji === 'string' && unSeul(o.emoji) ? { ...m, reactions: { ...reste, [qui]: o.emoji } } : refuser('Choisissez un emoji.');
    }),
    'PUT /garder': (c: ContexteModule) => sur(c, false, (m, o) => { const { [qui]: _avant, ...reste } = m.garde ?? {}; return { ...m, garde: o.garde === true ? { ...reste, [qui]: true as const } : reste }; }),
    /** Répété pendant la frappe : au plus une écriture toutes les deux secondes, quoi qu'envoie le téléphone. */
    'PUT /ecrit': async (c: ContexteModule) => { await changer<{ le: string }>(c, `ecrit-${qui}`, (e) => (e && Math.abs(c.maintenant.getTime() - Date.parse(e.le)) < 2000 ? undefined : { le: c.maintenant.toISOString() })); return {}; },
    /** `jusqua` : l'heure du dernier message vraiment passé sous ses yeux. Ce qui est arrivé après reste à lire. On n'avance que vers l'avant. */
    'PUT /lu': async (c: ContexteModule) => {
      const o = objet(c.corps()), ici = c.maintenant.toISOString(), jusqua = o.jusqua === undefined ? ici : typeof o.jusqua === 'string' && FORMAT_HEURE.test(o.jusqua) && o.jusqua <= ici ? o.jusqua : refuser('Rechargez la page, puis recommencez.');
      await changer<Lu>(c, 'lu', (l) => ((l?.[qui] ?? '') >= jusqua ? undefined : { ...l, [qui]: jusqua })); return {};
    },
    },
  };
};

const candidat = sien('candidat'), equipe = sien('equipe');
export const messages: ModuleServeur = {
  id: 'messages', etat: 'ouvert', routes: candidat.routes, equipe: equipe.routes,
  nouvelles: async (c) => {
    const l = await candidat.nonLus(c), dernier = l.at(-1);
    return dernier ? [{ cle: `message:${dernier.id}`, titre: c.accompagnant, texte: l.length > 1 ? `${l.length} messages pour vous.` : `${dernier.piece ? { voix: 'Un vocal', photo: 'Une photo', document: 'Un document', sticker: 'Un sticker', video: 'Une vidéo', banque: 'Un GIF' }[dernier.piece.nature] : 'Un message'} pour vous.` }] : [];
  },
  aFaire: async (c) => { const l = await equipe.nonLus(c); return l[0] ? [{ quoi: 'message' as const, depuis: l[0].le, candidatureId: null, titre: null, nombre: l.length }] : []; },
};
