// Côté équipe : ouvrir, renvoyer, suspendre, rouvrir un accès aux Coulisses.
import { FORMAT_EMAIL_SIMPLE, nettoyerEmail, nettoyerPrenom } from './saisie.mts';
import { Candidats, Sessions, type Candidat } from './candidats.mts';
import { ID, json, lireJson, probleme, type Contexte, type Reponse, type Route } from '../commun.mts';
import { executer, trierTaches, PRIORITES, type DependancesCoulisses, type Tache } from './noyau.mts';
import { MODULES } from './modules/index.mts';
import { cleUsage, type Usage } from './modules/messages.mts';
import { parLots, rayon } from './magasin.mts';
import { reveiller, tachesDe } from './resume.mts';
import { abonner, etatAlertes, oublierAppareils, retirer } from './alertes.mts';
import { ORIGINES, avancer, coffreManquant, commencer, effaces, inventorier, listerRecus, revoirEffacements } from './effacement.mts';

const vue = (c: Candidat) => c;
const auditer = (c: Contexte, action: string, cible: string) => c.deps.journal?.({ niveau: 'info', evenement: 'admin_action', action, acteur: c.req.identite?.sub, cible });
const route = (methode: string, fin: string, nom: string, traiter: (c: Contexte, d: DependancesCoulisses) => Promise<Reponse>): Route => ({
  methode, motif: new RegExp(`^/v1/admin/${fin}$`), nom, admin: true,
  traiter: async (c) => (c.deps.coulisses ? traiter(c, c.deps.coulisses) : probleme(404, 'route_inconnue', 'Cette adresse n’existe pas.')),
});
const introuvable = () => probleme(404, 'ressource_introuvable', 'Ressource introuvable.');
/** Un dossier qu'on efface ne reçoit plus rien, même de l'équipe : sinon il ne serait jamais vide. */
const enEffacement = () => probleme(409, 'effacement_en_cours', 'Ce dossier est en train d’être effacé.');
/** Le prénom retapé se compare comme on le lit : ni la casse, ni l'apostrophe du clavier ne comptent. */
const commeOnLeLit = (v: unknown) => (typeof v === 'string' ? v : '').normalize('NFC').replace(/['’]/g, '’').replace(/\s+/g, ' ').trim().toLocaleLowerCase('fr');

/** L'e-mail d'abord, la date ensuite : « invité le » veut dire que le message est vraiment parti. */
async function inviter(c: Contexte, d: DependancesCoulisses, candidat: Candidat): Promise<Reponse> {
  await d.portier.inviter(candidat.email);
  if (!(await d.inviter(candidat))) return probleme(502, 'courriel_non_envoye', 'L’accès est prêt, mais l’e-mail n’est pas parti. Réessayez dans un instant.');
  await reveiller(d.magasin, candidat.id, c.maintenant);
  const apres = await new Candidats(d.magasin).modifier(candidat.id, { inviteLe: c.maintenant.toISOString() });
  auditer(c, 'acces_invite', candidat.id);
  return json(200, vue(apres!));
}

/** Un résumé à refaire relit un dossier entier : jamais tous à la fois dans la mémoire de la fonction. */
const DOSSIERS_ENSEMBLE = 25;
/** Tout ce qui attend l'équipe, chez tous les candidats, dans l'ordre de priorité. */
export async function tachesDeTous(c: Contexte, d: DependancesCoulisses) {
  const actifs = (await new Candidats(d.magasin).lister()).filter((x) => x.etat !== 'suspendu');
  return trierTaches((await parLots(actifs, DOSSIERS_ENSEMBLE, async (x) => (await tachesDe(c, d, x)).map((t) => ({ ...t, candidatId: x.id, prenom: x.prenom })))).flat());
}

/** Le plus gros consommateur d'abord, pour ce mois-ci et le précédent. */
export async function quiUtilise(c: Contexte, d: DependancesCoulisses) {
  const avant = new Date(Date.UTC(c.maintenant.getUTCFullYear(), c.maintenant.getUTCMonth() - 1, 1)), zero = { fichiers: 0, octets: 0, voix: 0 };
  const lire = async (id: string, mois: Date) => { const u = (await rayon(d.magasin, id, 'messages').lire<{ candidat?: Usage; equipe?: Usage }>(cleUsage(mois)))?.valeur; return { candidat: u?.candidat ?? zero, equipe: u?.equipe ?? zero }; };
  const l = await parLots(await new Candidats(d.magasin).lister(), 50, async (x) => ({ id: x.id, prenom: x.prenom, mois: await lire(x.id, c.maintenant), avant: await lire(x.id, avant) }));
  return l.filter((x) => [x.mois, x.avant].some((m) => m.candidat.fichiers + m.equipe.fichiers)).sort((a, b) => b.mois.candidat.octets + b.mois.equipe.octets - a.mois.candidat.octets - a.mois.equipe.octets);
}

const avecTaches = async (c: Contexte, d: DependancesCoulisses, x: Candidat) => ({ ...vue(x), aFaire: x.etat === 'suspendu' ? [] : await tachesDe(c, d, x) });

export const ROUTES_ADMIN_COULISSES: Route[] = [
  route('GET', 'candidats', 'admin_candidats', async (c, d) => {
    await revoirEffacements(c, d);
    const rang = (x: { aFaire: Tache[] }) => (x.aFaire[0] ? PRIORITES.indexOf(x.aFaire[0].quoi) : PRIORITES.length);
    const tous = await parLots(await new Candidats(d.magasin).lister(), DOSSIERS_ENSEMBLE, (x) => avecTaches(c, d, x));
    return json(200, tous.sort((a, b) => rang(a) - rang(b) || b.creeLe.localeCompare(a.creeLe)));
  }),
  /** Un seul dossier, sans lire les autres. */
  route('GET', `candidats/${ID}`, 'admin_candidat', async (c, d) => { const f = await new Candidats(d.magasin).lire(c.parametres[0]!); return f ? json(200, await avecTaches(c, d, f.valeur)) : introuvable(); }),
  // Aucun quota : on regarde. Le plus gros consommateur d'abord, pour ce mois-ci et le précédent.
  route('GET', 'usage', 'admin_usage', async (c, d) => json(200, await quiUtilise(c, d))),
  route('GET', 'alertes', 'admin_alertes', async (_c, d) => etatAlertes(d)),
  route('POST', 'alertes', 'admin_alertes_appareil', (c, d) => abonner(c, d, null)),
  route('POST', 'alertes/retrait', 'admin_alertes_retrait', (c, d) => retirer(c, d, null)),
  route('GET', `candidats/${ID}/a-faire`, 'admin_a_faire', async (c, d) => { const f = await new Candidats(d.magasin).lire(c.parametres[0]!); return f ? json(200, (await avecTaches(c, d, f.valeur)).aFaire) : introuvable(); }),
  route('POST', 'candidats', 'admin_ouvrir_acces', async (c, d) => {
    const corps = lireJson(c.req); if (!corps.ok) return corps.reponse;
    const o = (corps.valeur ?? {}) as Record<string, unknown>, id = typeof o.reservationId === 'string' ? o.reservationId : '';
    const r = new RegExp(`^${ID}$`).test(id) ? await c.deps.stockage.lireReservation(id) : undefined;
    if (!r) return introuvable();
    if ((await effaces(d)).has(id)) return probleme(409, 'dossier_efface', 'Ce dossier a été effacé. Pour revenir, cette personne réserve un nouvel échange.');
    if (r.issue !== 'accompagne') return probleme(409, 'pas_encore_accepte', 'Dites d’abord oui à cette personne.');
    const prenom = nettoyerPrenom(o.prenom ?? r.prenom), email = nettoyerEmail(o.email ?? r.email);
    const erreurs = { ...(prenom ? {} : { prenom: 'Indiquez son prénom.' }), ...(email && FORMAT_EMAIL_SIMPLE.test(email) ? {} : { email: 'Cette adresse n’a pas l’air juste.' }) };
    if (!prenom || !email || Object.keys(erreurs).length) return probleme(422, 'donnees_invalides', 'Une information est à corriger.', { erreurs });
    const cree = await new Candidats(d.magasin).creer(r, { prenom, email }, c.maintenant);
    if (cree === 'email_pris') return probleme(409, 'email_pris', 'Cette adresse a déjà un accès aux Coulisses.');
    // Un double appui ne renvoie pas un second message.
    return cree.candidat.inviteLe ? json(200, vue(cree.candidat)) : inviter(c, d, cree.candidat);
  }),
  ...['GET', 'POST', 'PUT', 'DELETE'].map((methode) => route(methode, `candidats/${ID}/m/([a-z][a-z-]{1,23})(/[\\w/-]{1,80})?`, 'admin_module', async (c, d) => {
    const [id, nom, chemin = ''] = c.parametres as [string, string, string?], f = await new Candidats(d.magasin).lire(id);
    if (!f) return introuvable();
    if (f.valeur.effacement) return enEffacement();
    const m = (d.modules ?? MODULES).find((x) => x.id === nom), r = await executer(c, d, f.valeur, m, m?.equipe, `${methode} ${chemin}`, true);
    // Une page refaite pendant la frappe n'est pas une action : rien n'est encore envoyé.
    if (methode !== 'GET' && !/^\/(fabriquer|lire|vu|ecrit|lu|depot|impression\/morceau)$/.test(chemin) && !(methode === 'POST' && chemin === '/impression') && r.statut < 400) auditer(c, `coulisses_${nom}`, id);
    return r;
  })),
  route('POST', `candidats/${ID}/(invitation|suspension|reouverture)`, 'admin_acces', async (c, d) => {
    const [id, geste] = c.parametres as [string, string], candidats = new Candidats(d.magasin), f = await candidats.lire(id);
    if (!f) return introuvable();
    if (f.valeur.effacement) return enEffacement();
    if (geste === 'invitation') return f.valeur.etat === 'suspendu' ? probleme(409, 'acces_suspendu', 'Rouvrez d’abord son accès.') : inviter(c, d, f.valeur);
    if (geste === 'suspension') {
      const apres = await candidats.modifier(id, { etat: 'suspendu' }); // le verrou d'abord, les appareils ensuite
      await new Sessions(d.magasin).fermerToutes(id);
      await oublierAppareils(d, id);
      await d.portier.suspendre(f.valeur.email);
      auditer(c, 'acces_suspendu', id);
      return json(200, vue(apres!));
    }
    await d.portier.rouvrir(f.valeur.email);
    await reveiller(d.magasin, id, c.maintenant);
    const apres = await candidats.modifier(id, { etat: f.valeur.premiereVisite ? 'actif' : 'invite' });
    auditer(c, 'acces_rouvert', id);
    return json(200, vue(apres!));
  }),
  // ------------------------------------------------------------------------------------------------ effacer (ADR-0029)
  route('GET', `candidats/${ID}/effacement`, 'admin_effacement', async (c, d) => { const f = await new Candidats(d.magasin).lire(c.parametres[0]!); return f ? json(200, await inventorier(c, d, f.valeur)) : introuvable(); }),
  // La même adresse demande, puis fait avancer. Le prénom n'est exigé que pour demander : une fois décidé, on termine.
  route('POST', `candidats/${ID}/effacement`, 'admin_effacer', async (c, d) => {
    const corps = lireJson(c.req); if (!corps.ok) return corps.reponse;
    const id = c.parametres[0]!, deja = (await effaces(d)).has(id), o = (corps.valeur ?? {}) as Record<string, unknown>;
    if (!deja) {
      const f = await new Candidats(d.magasin).lire(id); if (!f) return introuvable();
      const origine = ORIGINES.find((x) => x === o.origine), erreurs = { ...(origine ? {} : { origine: 'Dites qui le demande.' }), ...(commeOnLeLit(o.prenom) === commeOnLeLit(f.valeur.prenom) ? {} : { prenom: 'Ce n’est pas le prénom de ce dossier.' }) };
      if (!origine || Object.keys(erreurs).length) return probleme(422, 'donnees_invalides', 'Rien n’est effacé.', { erreurs });
      if (await coffreManquant(d, id)) return probleme(503, 'coffre_absent', 'Ses fichiers ne sont pas joignables en ce moment. Rien n’est effacé. Réessayez plus tard.');
      await commencer(c, d, f.valeur, { origine, stickers: o.stickers === true });
      auditer(c, 'effacement_demande', id);
    }
    // La demande ferme l'accès et compte, rien de plus : l'écran répond tout de suite, et montre la suite avancer.
    return json(200, await (deja ? avancer(c, d, id) : avancer(c, d, id, 0)));
  }),
  route('GET', 'effacements', 'admin_effacements', async (c, d) => { await revoirEffacements(c, d); return json(200, (await listerRecus(d)).map(({ par, ...r }) => ({ ...r, parVous: Boolean(par) && par === c.req.identite?.sub, par: par?.slice(0, 8) ?? null }))); }),
];
