// Les messages écrits et pas encore partis. Chacun a sa propre place dans la mémoire de l'appareil : deux onglets ne peuvent plus
// s'effacer l'un l'autre, et une page fermée ou une session finie ne perd rien. Le même fichier sert au candidat et à l'équipe
// (un test refuse qu'ils diffèrent).
//
// `rayon` dit à qui sont ces messages : sous un autre compte, ils ne se voient pas et ne partent pas.
// Un fichier (photo, vocal, document) est trop lourd pour cette mémoire : il attend dans la page. Si la mémoire est pleine ou refusée,
// un texte attend là aussi, et le navigateur prévient avant de fermer.
const PREFIXE = 'hf-attente:', JOUR = 86_400_000;
const pages = new Map(); // par rayon : ce que cette page sait, même écran fermé
const deLAppareil = () => { try { return globalThis.localStorage ?? null; } catch { return null; } };
const cles = (s, debut) => { try { return Array.from({ length: s.length }, (_, i) => s.key(i)).filter((k) => k.startsWith(debut)); } catch { return []; } };
const lire = (s, k) => { try { const a = JSON.parse(s.getItem(k)); return a && typeof a.envoi === 'string' && typeof a.le === 'string' ? a : null; } catch { return null; } };
/** Tient dans la mémoire de l'appareil : un texte, un sticker de la collection, un GIF de la banque. Pas un fichier. */
const leger = (a) => !a.piece || Boolean(a.piece.sticker) || a.piece.nature === 'banque';

const fragiles = () => [...pages.values()].some((p) => [...p.m.values()].some((x) => !x.sur));
const prevenir = (e) => e.preventDefault();
/** « Quitter cette page ? » : seulement s'il y a vraiment quelque chose à perdre. */
const veiller = () => { if (fragiles()) globalThis.addEventListener?.('beforeunload', prevenir); else globalThis.removeEventListener?.('beforeunload', prevenir); };

/** `liberer` : fait de la place quand la mémoire est pleine. Une copie qu'on peut relire vaut moins qu'un message. */
export function creerAttente(rayon, { stockage = deLAppareil(), liberer = () => {} } = {}) {
  const debut = `${PREFIXE}${rayon}:`, page = pages.get(rayon) ?? { m: new Map(), part: false, coupures: new Set() };
  pages.set(rayon, page);
  const poser = (a) => { try { stockage.setItem(debut + a.envoi, JSON.stringify(a)); return true; } catch { return false; } };
  const ranger = (x) => { x.sur = leger(x.a) && (poser(x.a) || (Boolean(stockage) && (liberer(), poser(x.a)))); };
  return {
    /** Tout ce qui attend, le plus ancien d'abord, y compris ce qu'un autre onglet vient d'écrire. */
    liste() {
      for (const k of cles(stockage, debut)) { const a = lire(stockage, k); if (a && !page.m.has(a.envoi)) page.m.set(a.envoi, { a, sur: true }); }
      return [...page.m.values()].map((x) => x.a).sort((a, b) => a.le.localeCompare(b.le));
    },
    garder(a, blob) { const x = { a, blob, sur: false }; page.m.set(a.envoi, x); ranger(x); veiller(); },
    enlever(envoi) { page.m.delete(envoi); try { stockage.removeItem(debut + envoi); } catch { /* rien à enlever */ } veiller(); },
    fichier: (envoi) => page.m.get(envoi)?.blob,
    /** Fermer la page en perdrait : on le dit. */
    fragile: () => [...page.m.values()].some((x) => !x.sur),
    /** Un seul envoi à la fois pour ces messages, même si l'écran se ferme et se rouvre pendant ce temps. */
    async seul(faire) { if (page.part) return; page.part = true; try { await faire(); } finally { page.part = false; } },
    /** Un fichier en route s'arrête avec la session. Rend de quoi se retirer. */
    surCoupure(f) { page.coupures.add(f); return () => page.coupures.delete(f); },
    couper() { for (const f of [...page.coupures]) f(); },
    /** Déconnexion voulue : plus rien ici. */
    vider() { this.couper(); page.m.clear(); for (const k of cles(stockage, debut)) try { stockage.removeItem(k); } catch { /* rien à enlever */ } veiller(); },
  };
}
/** Ce que le serveur attend pour un message sans fichier. Le même numéro d'envoi : le recevoir deux fois n'en fait qu'un. */
export const corpsDe = (a) => ({ ...(a.piece ? { piece: a.piece } : { texte: a.texte }), envoi: a.envoi, ...(a.cite ? { cite: a.cite } : {}) });
/** Refusé pour de bon : recommencer ne servirait à rien. Une session finie ou trop de demandes, elles, passent. */
export const refuse = (e) => e.statut >= 400 && e.statut < 500 && ![401, 408, 429].includes(e.statut);
/** Envoie ce qui attend, dans l'ordre, sans écran. Au premier échec on s'arrête : la conversation montrera le reste. */
export const poster = (file, envoyer) => file.seul(async () => {
  for (const a of file.liste()) { if (!leger(a)) return; try { await envoyer(corpsDe(a)); } catch { return; } file.enlever(a.envoi); }
});
/** Les rayons qui ont quelque chose à envoyer, parmi ceux qui commencent ainsi. */
export const enAttente = (debut, stockage = deLAppareil()) => [...new Set(cles(stockage, PREFIXE + debut).map((k) => k.slice(PREFIXE.length, k.lastIndexOf(':'))))];
/** Les messages d'un autre compte ne dorment pas ici sans fin : trente jours, comme une session. Ceux du compte ouvert restent. */
export function purger(sien, maintenant = Date.now(), stockage = deLAppareil()) {
  for (const k of cles(stockage, PREFIXE)) { if (k.startsWith(PREFIXE + sien)) continue; const a = lire(stockage, k); if (!a || maintenant - Date.parse(a.le) > 30 * JOUR) try { stockage.removeItem(k); } catch { /* tant pis */ } }
}
