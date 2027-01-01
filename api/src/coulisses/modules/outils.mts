// Ce que tous les modules vérifient de la même façon.
import { RefusModule } from '../noyau.mts';

export const objet = (v: unknown) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {}) as Record<string, unknown>;
export const refuser = (message: string, statut = 422, code = 'donnees_invalides'): never => { throw new RefusModule(statut, code, message); };
export const introuvable = (message: string): never => refuser(message, 404, 'ressource_introuvable');
/** Une ligne : un nom, un poste, un domaine. */
export const ligne = (v: unknown, max: number) => { const t = typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim() : ''; return t && t.length <= max ? t : undefined; };
/** Un texte long, gardé tel quel : c'est l'écran qui le met en page. */
export const TEXTE_MAX = 20_000;
export function texteLong(v: unknown, max = TEXTE_MAX): string {
  if (typeof v !== 'string') return refuser('Le texte manque.');
  const t = v.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '').trim();
  return t.length > max ? refuser(`Ce texte est trop long : ${max.toLocaleString('fr-FR')} signes au plus.`) : t;
}
export const lienSur = (v: unknown): string | null | undefined => {
  if (v === undefined || v === null || v === '') return null;
  try { const u = new URL(String(v).trim()); return u.protocol === 'https:' && !u.username && u.href.length <= 800 ? u.href : undefined; } catch { return undefined; }
};
export const version = (v: unknown) => { const n = Number(v ?? 0); return Number.isSafeInteger(n) && n >= 0 ? n : refuser('Rechargez la page, puis recommencez.'); };
/** « Un patch à écrire », « 3 patchs à écrire », ou rien. */
export const compte = (n: number, un: string, des: string): string[] => (n ? [n === 1 ? un : `${n} ${des}`] : []);
