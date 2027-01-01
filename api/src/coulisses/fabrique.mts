// Le moteur de CV, vu d'ici : un code LaTeX entre, un PDF ou une faute sort. Il tourne à part, dans un réseau fermé, sans aucun
// droit sur nos données (ADR-0019). Cette API ne compile donc jamais rien elle-même.
import { InvokeCommand, type LambdaClient } from '@aws-sdk/client-lambda';

export type Fabrication =
  | { ok: true; pages: number; manque: string[]; pdf: string }
  /** `refus` : une commande interdite, déjà expliquée en français (`dit`). `erreur` : LaTeX s'est arrêté (`brut`). */
  | { ok: false; type: string; ligne: number | null; dit?: string; brut?: string };
export type Fabrique = (code: string) => Promise<Fabrication>;

const court = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : undefined);
/** Le moteur lit du code écrit par d'autres : sa réponse est relue comme une donnée étrangère. */
export function lireFabrication(v: unknown): Fabrication {
  const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  if (o.ok === true && typeof o.pdf === 'string' && /^JVBERi[A-Za-z0-9+/]*={0,2}$/.test(o.pdf) && Number.isInteger(o.pages) && Number(o.pages) >= 1) return { ok: true, pages: Number(o.pages), manque: Array.isArray(o.manque) ? o.manque.slice(0, 10).map((x) => String(x).slice(0, 40)) : [], pdf: o.pdf };
  if (o.ok === false && typeof o.type === 'string') { const dit = court(o.dit, 300), brut = court(o.brut, 300); return { ok: false, type: o.type.slice(0, 40), ligne: Number.isInteger(o.ligne) && Number(o.ligne) > 0 ? Number(o.ligne) : null, ...(dit ? { dit } : {}), ...(brut ? { brut } : {}) }; }
  return { ok: false, type: 'arrete', ligne: null };
}

export const fabriqueLambda = (client: Pick<LambdaClient, 'send'>, fonction: string): Fabrique => async (code) => {
  try {
    const r = await client.send(new InvokeCommand({ FunctionName: fonction, Payload: new TextEncoder().encode(JSON.stringify({ code })) }));
    if (r.FunctionError || !r.Payload) return { ok: false, type: 'arrete', ligne: null };
    return lireFabrication(JSON.parse(new TextDecoder().decode(r.Payload)));
  } catch (e) {
    if ((e as Error)?.name === 'TooManyRequestsException') return { ok: false, type: 'occupe', ligne: null };
    throw e;
  }
};
