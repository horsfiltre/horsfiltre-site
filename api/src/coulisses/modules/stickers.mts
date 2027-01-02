// « Mes stickers ». Le candidat a les siens ; l'accompagnant a les siens, et les retrouve chez tous ses candidats.
// Un sticker gardé est une copie : il reste quand le message disparaît, et s'en va seulement quand son propriétaire l'enlève.
import { ErreurVersion } from '../magasin.mts';
import type { ContexteModule } from '../noyau.mts';
import { FORMAT_DEPOT, type Piece } from '../coffre.mts';
import { refuser } from './outils.mts';

/** `le` : la dernière fois qu'il a servi. Le dernier utilisé est le premier sous le doigt. */
type Garde = { id: string; type: string; octets: number; le: string; l?: number; h?: number };
const parti = () => refuser('Ce sticker n’est plus dans votre collection.', 409, 'sticker_absent');

export const gardeDe = (c: ContexteModule, qui: 'candidat' | 'equipe') => {
  const etagere = qui === 'equipe' ? c.commun : c.rayon, debut = qui === 'equipe' ? `st-${c.accompagnantId}-` : 'st-';
  const lire = async (v: unknown) => (typeof v === 'string' && FORMAT_DEPOT.test(v) ? etagere.lire<Garde>(debut + v) : undefined);
  const poser = async (g: Garde) => { for (let essai = 1; ; essai++) try { await etagere.ecrire<Garde>(debut + g.id, g, (await etagere.lire(debut + g.id))?.version ?? 0); return; } catch (e) { if (!(e instanceof ErreurVersion) || essai === 4) throw e; } };
  return {
    async lister() {
      const { fichiers } = c, l = (await etagere.lister<Garde>(debut)).map((f) => f.valeur).sort((a, b) => b.le.localeCompare(a.le));
      return Promise.all(l.map(async ({ id, type, l: large, h }) => ({ id, ...(large && h ? { l: large, h } : {}), url: await fichiers.adresseGarde({ id, type }) })));
    },
    /** Le fichier d'abord, la ligne ensuite : une ligne sans image ne peut pas exister. */
    async garder(p: Piece) {
      if (!await c.fichiers.garder(p)) return false;
      await poser({ id: p.sticker!, type: p.type, octets: p.octets, le: c.maintenant.toISOString(), ...(p.l && p.h ? { l: p.l, h: p.h } : {}) });
      return true;
    },
    async envoyer(v: unknown, fichier: string): Promise<Piece> {
      const g = (await lire(v))?.valeur ?? parti();
      if (!await c.fichiers.reprendre(g, fichier)) return parti();
      await poser({ ...g, le: c.maintenant.toISOString() });
      return { nature: 'sticker', fichier, type: g.type, octets: g.octets, sticker: g.id, ...(g.l && g.h ? { l: g.l, h: g.h } : {}) };
    },
    async retirer(v: unknown) { const g = await lire(v); if (!g) return; await etagere.supprimer(debut + g.valeur.id); await c.fichiers.oublier(g.valeur.id); },
  };
};
