// « Mes stickers ». Le candidat a les siens ; l'accompagnant a les siens, et les retrouve chez tous ses candidats, les préférés devant.
// Un sticker gardé est une copie : il reste quand le message disparaît, et s'en va seulement quand son propriétaire l'enlève.
import { ErreurVersion } from '../magasin.mts';
import type { ContexteModule } from '../noyau.mts';
import { FORMAT_DEPOT, numero, type DeLaBanque, type Piece } from '../coffre.mts';
import { classer, servir, type Habitude } from '../preferes.mts';
import { refuser } from './outils.mts';

/** `le` : quand il est arrivé ou a servi pour la dernière fois. */
type Garde = { id: string; type: string; octets: number; le: string; l?: number; h?: number; usage?: Habitude };
/** De la banque, on ne garde que l'adresse de ce qu'on a envoyé, pour le retrouver. */
type Connu = { le: string; x: DeLaBanque; usage: Habitude };
const PLACES = 8, PLACES_BANQUE = 12, CONNUS = 60;
/** La marque d'une discussion dans les habitudes de l'équipe : huit signes, pas un nom. L'effacement d'un candidat la retire. */
export const marqueDiscussion = (candidatId: string) => numero(candidatId).slice(0, 8);
const parti = () => refuser('Ce sticker n’est plus dans votre collection.', 409, 'sticker_absent');

export const gardeDe = (c: ContexteModule, qui: 'candidat' | 'equipe') => {
  const etagere = qui === 'equipe' ? c.commun : c.rayon, a = qui === 'equipe' ? `${c.accompagnantId}-` : '', debut = `st-${a}`, banque = `bk-${a}`;
  const lire = async (v: unknown) => (typeof v === 'string' && FORMAT_DEPOT.test(v) ? etagere.lire<Garde>(debut + v) : undefined);
  const poser = async <T,>(cle: string, faire: (avant: T | undefined) => T) => { for (let essai = 1; ; essai++) { const f = await etagere.lire<T>(cle); try { await etagere.ecrire<T>(cle, faire(f?.valeur), f?.version ?? 0); return; } catch (e) { if (!(e instanceof ErreurVersion) || essai === 5) throw e; } } };
  const le = c.maintenant.toISOString(), sert = (h?: Habitude) => servir(h, c.maintenant, marqueDiscussion(c.candidat.id));
  return {
    async lister() {
      const { fichiers } = c, { preferes, autres } = classer((await etagere.lister<Garde>(debut)).map((f) => f.valeur), c.maintenant, PLACES), montrer = async ({ id, type, l, h }: Garde) => ({ id, ...(l && h ? { l, h } : {}), url: await fichiers.adresseGarde({ id, type }) });
      return Promise.all([...preferes.map(async (g) => ({ ...await montrer(g), prefere: true as const })), ...autres.map(montrer)]);
    },
    /** Le fichier d'abord, la ligne ensuite : une ligne sans image ne peut pas exister. */
    async garder(p: Piece, envoye = false) {
      if (!await c.fichiers.garder(p)) return false;
      await poser<Garde>(debut + p.sticker!, (g) => { const usage = envoye ? sert(g?.usage) : g?.usage; return { id: p.sticker!, type: p.type, octets: p.octets, le, ...(p.l && p.h ? { l: p.l, h: p.h } : {}), ...(usage ? { usage } : {}) }; });
      return true;
    },
    async envoyer(v: unknown, fichier: string): Promise<Piece> {
      const g = (await lire(v))?.valeur ?? parti();
      if (!await c.fichiers.reprendre(g, fichier)) return parti();
      await poser<Garde>(debut + g.id, (x) => ({ ...(x ?? g), le, usage: sert((x ?? g).usage) }));
      return { nature: 'sticker', fichier, type: g.type, octets: g.octets, sticker: g.id, ...(g.l && g.h ? { l: g.l, h: g.h } : {}) };
    },
    async retirer(v: unknown) { const g = await lire(v); if (!g) return; await etagere.supprimer(debut + g.valeur.id); await c.fichiers.oublier(g.valeur.id); },
    /** Un GIF de la banque vient de partir : il sera devant la prochaine fois. Les moins aimés laissent la place. */
    async retenir(x: DeLaBanque) {
      await poser<Connu>(banque + numero(`${x.genre}:${x.slug}`), (k) => ({ le, x, usage: sert(k?.usage) }));
      const tous = await etagere.lister<Connu>(banque); if (tous.length <= CONNUS) return;
      const { preferes } = classer(tous.map((f) => ({ ...f.valeur, cle: f.cle })), c.maintenant, CONNUS, 1), reste = new Set(preferes.map((k) => k.cle));
      await Promise.all(tous.filter((f) => !reste.has(f.cle)).map((f) => etagere.supprimer(f.cle)));
    },
    /** Rangés par genre : chaque onglet montre les siens. */
    async connus() {
      const tous = (await etagere.lister<Connu>(banque)).map((f) => f.valeur);
      return Object.fromEntries((['stickers', 'gifs', 'clips'] as const).map((g) => [g, classer(tous.filter((k) => k.x.genre === g), c.maintenant, PLACES_BANQUE, 1).preferes.map((k) => k.x)]));
    },
  };
};
