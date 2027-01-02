// Les alertes. Aucun module n'envoie rien : il dit ce qui attend l'équipe (`aFaire`) et ce qui attend le candidat (`nouvelles`).
// Ici, on compare avec ce qui était déjà connu : ce qui vient d'apparaître part une fois, sur les téléphones, ou par e-mail en secours.
// Deux moments : juste après un geste (l'autre côté est prévenu aussitôt), et toutes les cinq minutes (ce qui dépend de l'heure).
import { empreinteEmail } from '../../../shared/src/index.mts';
import { listerATraiter, type Chose } from '../a-traiter.mts';
import { json, lireJson, probleme, type Contexte, type DependancesHttp, type Reponse } from '../commun.mts';
import type { Envoi, Envoyeur } from '../courriel.mts';
import { envoyerSurs, type Journal } from '../notifications.mts';
import { Candidats, type Candidat } from './candidats.mts';
import { ErreurVersion, type Magasin } from './magasin.mts';
import { heureParis, quandDit } from './mots.mts';
import { aSignaler, compter, juger, suivre, type EtatVeille, type Mesures } from '../veille.mts';
import { aFaire, nouvelles, type DependancesCoulisses, type Nouvelle, type Tache } from './noyau.mts';
import { lireAbonnement, marqueDe, type Abonnement, type Alerte, type Poussee } from './pousser.mts';

export type Alertes = { pousser: Poussee; clePublique: string; envoyer: Envoyeur; equipe: string; urlAdministration: string };
const EQUIPE = 'EQUIPE', MINUTE = 60_000, ATTENTE_MS = 10 * MINUTE, APPAREILS_MAX = 5, tiroirDe = (id: string) => `CAND#${id}`;
const pluriel = (n: number) => `${n}\u00a0choses`;

// ------------------------------------------------------------------------------------------------ les mots

/** Les mêmes que dans l'administration (`admin/js/taches.js`) : un test le vérifie. */
export const MOTS: Record<Tache['quoi'], string> = {
  imminent: 'Rendez-vous maintenant', bloque: 'Bloqué sur son CV', urgence: 'Cherche une heure, entretien proche', relire: 'CV à relire', feu_vert: 'Feu vert à donner', deplacer: 'Rendez-vous pendant votre absence', demande: 'Attend une heure',
  message: 'Message à lire', offre: 'Offre à imprimer', patch: 'Patch à écrire', rendezvous: 'Rendez-vous pris', bilan: 'Ce qu’on retient, à écrire', entretien: 'Entretien à préparer',
};
const URGENT = new Set<Tache['quoi']>(['imminent', 'bloque', 'urgence', 'deplacer']), AVEC_HEURE = new Set<Tache['quoi']>(['imminent', 'deplacer', 'rendezvous', 'entretien']);
const pageDe = (id: string, t: Tache) => `/#candidats/${id}/${t.candidatureId ?? (t.rendezVousId ? `rendez-vous/${t.rendezVousId}` : t.quoi === 'message' ? 'messages' : 'cv')}`;
type Chose1 = { cle: string; urgent: boolean; titre: string; texte: string; url: string };
const deTache = (c: Candidat, t: Tache, maintenant: Date): Chose1 => ({
  cle: `${t.quoi}:${t.candidatureId ?? t.rendezVousId ?? t.titre ?? ''}:${t.depuis}`, urgent: URGENT.has(t.quoi), titre: c.prenom, url: pageDe(c.id, t),
  texte: `${t.titre ? `${t.titre}. ` : ''}${MOTS[t.quoi]}.${AVEC_HEURE.has(t.quoi) ? ` ${quandDit(t.depuis, maintenant)}.` : ''}`,
});
function deAgenda(x: Chose, maintenant: Date): Chose1[] {
  const r = x.reservation, quand = r ? quandDit(r.debut, maintenant) : '', un = (texte: string): Chose1[] => [{ cle: `${x.type}:${r?.id ?? ''}:${r?.debut ?? ''}`, urgent: x.urgent, titre: r?.prenom ?? 'Votre agenda', texte, url: '/#a-traiter' }];
  if (x.type === 'echange') return x.urgent ? un(`Votre échange commence bientôt. ${quand}.`) : [];
  return un({ conflit: `Échange pendant votre absence. ${quand}.`, injoignable: `Son e-mail ne reçoit rien. Échange : ${quand}.`, decision: 'L’échange est fini. À vous de décider.', acces: 'Son accès aux Coulisses est à envoyer.', agenda: 'Aucune place ouverte dans les sept jours.', nouvelle: `Nouvel échange réservé. ${quand}.` }[x.type]);
}
const grouper = (l: Chose1[], qui: string, url: string, suite: (n: number) => string): Chose1 => (l.length === 1 ? l[0]! : { cle: 'groupe', urgent: l.some((x) => x.urgent), titre: qui, url, texte: `${suite(l.length)} D’abord : ${l[0]!.texte}` });

// ------------------------------------------------------------------------------------------------ ce qui est déjà connu

/** `mail` : plus besoin d'écrire, c'est parti autrement ou déjà parti. */
type Connue = { le: string; mail: boolean };
type Suivi = { connues: Record<string, Connue> };
/**
 * Note ce qui attend maintenant, et rend ce qui vient d'apparaître. L'écriture conditionnelle vient AVANT l'envoi : si deux
 * passages se croisent, un seul prévient. Une chose réglée sort de la mémoire ; si elle revient, elle prévient de nouveau.
 */
async function comparer(m: Magasin, tiroir: string, cle: string, actuelles: readonly string[], maintenant: Date) {
  const f = await m.lire<Suivi>(tiroir, cle), avant = f?.valeur.connues ?? {}, neuves = new Set(actuelles.filter((k) => !Object.hasOwn(avant, k)));
  const connues = Object.fromEntries(actuelles.map((k) => [k, avant[k] ?? { le: maintenant.toISOString(), mail: false }]));
  let v = f?.version ?? 0;
  const ecrire = async () => { try { v = (await m.ecrire<Suivi>(tiroir, cle, { connues }, v)).version; return true; } catch (e) { if (e instanceof ErreurVersion) return false; throw e; } };
  if (neuves.size || Object.keys(avant).some((k) => !Object.hasOwn(connues, k))) { if (!(await ecrire())) return null; }
  return { neuves, connues, /** Ne plus écrire d'e-mail pour celles-ci. Faux : un autre passage s'en occupe. */ async regler(cles: readonly string[]) { const l = cles.filter((k) => connues[k] && !connues[k]!.mail); if (!l.length) return false; for (const k of l) connues[k] = { ...connues[k]!, mail: true }; return ecrire(); } };
}
async function pousser(c: Contexte, a: Alertes, m: Magasin, tiroir: string, x: Chose1): Promise<boolean> {
  const l = await m.lister<Abonnement>(tiroir, 'alertes#abo-');
  const r = await Promise.all(l.map(async (f) => { const e = await a.pousser(f.valeur, { titre: x.titre, texte: x.texte, url: x.url, marque: x.cle } satisfies Alerte, { urgent: x.urgent, maintenant: c.maintenant }); if (e === 'parti') await m.supprimer(tiroir, f.cle); return e; }));
  if (r.length) c.deps.journal?.({ niveau: r.includes('ok') ? 'info' : 'erreur', evenement: 'alerte_poussee', ok: r.filter((e) => e === 'ok').length, partis: r.filter((e) => e === 'parti').length, echecs: r.filter((e) => e === 'echec').length });
  return r.includes('ok');
}
const meilleures = (c: Record<string, Connue>, l: readonly Chose1[], t: number) => l.filter((x) => c[x.cle] && !c[x.cle]!.mail && (x.urgent || t - Date.parse(c[x.cle]!.le) >= ATTENTE_MS));

// ------------------------------------------------------------------------------------------------ les e-mails

const sur = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
export function courrier(titre: string, lignes: readonly { titre: string; texte: string }[], bouton: { nom: string; url: string }, fin: string): Omit<Envoi, 'a'> {
  return {
    sujet: titre, texte: `${titre}\n\n${lignes.map((l) => `${l.titre ? `${l.titre} : ` : ''}${l.texte}`).join('\n')}\n\n${bouton.nom} : ${bouton.url}\n\n${fin}\nHors Filtre, contact@horsfiltre.fr`,
    html: `<div style="background:#F3F2F6;padding:40px 20px;font-family:Helvetica,Arial,sans-serif;color:#1d1d1f"><div style="max-width:460px;margin:0 auto;background:#ffffff;border-radius:28px;padding:40px 30px;text-align:center"><h1 style="margin:0 0 22px;font-size:32px;line-height:1.08;letter-spacing:-1.3px;font-weight:600">${sur(titre)}</h1>${lignes.map((l) => `<p style="margin:0 0 12px;font-size:18px;line-height:1.4;color:#45464d">${l.titre ? `<strong style="color:#1d1d1f">${sur(l.titre)}</strong><br>` : ''}${sur(l.texte)}</p>`).join('')}<p style="margin:28px 0 0"><a href="${sur(bouton.url)}" style="display:inline-block;background:#1F5C94;color:#ffffff;text-decoration:none;font-size:18px;font-weight:600;padding:17px 30px;border-radius:30px">${sur(bouton.nom)}</a></p></div><p style="max-width:460px;margin:20px auto 0;text-align:center;font-size:14px;line-height:1.5;color:#5f6067">${sur(fin)}<br>Hors Filtre, contact@horsfiltre.fr</p></div>`,
  };
}
const ecrire = (c: Contexte, a: Alertes, type: string, id: string, envoi: Envoi) => envoyerSurs({ envoyer: a.envoyer, journal: (c.deps.journal ?? (() => {})) as Journal }, type, id, async () => envoi);

// ------------------------------------------------------------------------------------------------ prévenir

/** `heure` : le passage régulier, le seul qui écrit les e-mails groupés. */
async function prevenirEquipe(c: Contexte, d: DependancesCoulisses, a: Alertes, x: Candidat, heure: boolean) {
  const l = (await aFaire(c, d, x)).map((t) => deTache(x, t, c.maintenant)), s = await comparer(d.magasin, tiroirDe(x.id), 'alertes#equipe', l.map((y) => y.cle), c.maintenant);
  if (!s) return;
  const neuves = l.filter((y) => s.neuves.has(y.cle));
  // Ce qui est urgent garde son e-mail de secours : s'il est encore là dans dix minutes, l'alerte n'a pas été vue.
  if (neuves.length && await pousser(c, a, d.magasin, EQUIPE, grouper(neuves, x.prenom, `/#candidats/${x.id}`, (n) => `${pluriel(n)} vous attendent.`))) await s.regler(neuves.filter((y) => !y.urgent).map((y) => y.cle));
  if (!heure) return;
  const t = c.maintenant.getTime(), attente = l.filter((y) => { const k = s.connues[y.cle]; return k && !k.mail && t - Date.parse(k.le) >= ATTENTE_MS; });
  if (attente.length && await s.regler(attente.map((y) => y.cle))) await ecrire(c, a, 'alerte_equipe', x.id, { a: a.equipe, ...courrier(attente.length === 1 ? `${x.prenom} : ${attente[0]!.texte}` : `${x.prenom} : ${pluriel(attente.length)} vous attendent`, attente.length === 1 ? [] : attente.map((y) => ({ titre: '', texte: y.texte })), { nom: 'Ouvrir', url: `${a.urlAdministration}${attente.length === 1 ? attente[0]!.url : `/#candidats/${x.id}`}` }, 'Les alertes sur votre téléphone se règlent dans « À traiter ».') });
}
async function prevenirCandidat(c: Contexte, d: DependancesCoulisses, a: Alertes, x: Candidat, heure: boolean) {
  const n: Nouvelle[] = await nouvelles(c, d, x), l = n.map((y): Chose1 => ({ cle: y.cle, urgent: Boolean(y.urgent), titre: y.titre, texte: y.texte, url: '/' })), s = await comparer(d.magasin, tiroirDe(x.id), 'alertes#candidat', l.map((y) => y.cle), c.maintenant);
  if (!s) return;
  const neuves = l.filter((y) => s.neuves.has(y.cle)), joignable = async () => !(await c.deps.stockage.adresseInjoignable(empreinteEmail(x.email))), fin = `${x.prenom}, tout est dans vos Coulisses.`, entrer = { nom: 'Ouvrir Les Coulisses', url: `${d.urlCoulisses}/` };
  // Un rendez-vous fixé s'écrit toujours, avec de quoi l'ajouter au calendrier : c'est une trace, pas seulement une alerte.
  for (const y of n.filter((z) => z.calendrier && s.connues[z.cle] && !s.connues[z.cle]!.mail)) if (await s.regler([y.cle]) && await joignable()) await ecrire(c, a, 'rendezvous_candidat', x.id, { a: x.email, ...courrier(`${y.titre} : ${y.texte}`, y.detail ? [{ titre: '', texte: y.detail }] : [], entrer, y.calendrier!.methode === 'PUBLISH' ? 'Vous pouvez déplacer ou annuler depuis Les Coulisses.' : 'Vous pouvez choisir une autre heure dans Les Coulisses.'), ics: y.calendrier! });
  const aPousser = neuves.filter((y) => !n.find((z) => z.cle === y.cle)!.calendrier);
  if (aPousser.length && await pousser(c, a, d.magasin, tiroirDe(x.id), grouper(aPousser, 'Les Coulisses', '/', (k) => `${pluriel(k)} vous attendent.`))) await s.regler(aPousser.map((y) => y.cle));
  if (!heure) return;
  // Sans téléphone prévenu : un seul e-mail, qui regroupe. Jamais la nuit, sauf pour un rendez-vous qui commence.
  const h = heureParis(c.maintenant), attente = meilleures(s.connues, l, c.maintenant.getTime()).filter((y) => y.urgent || (h >= 8 && h < 21));
  if (attente.length && await joignable() && await s.regler(attente.map((y) => y.cle))) await ecrire(c, a, 'alerte_candidat', x.id, { a: x.email, ...courrier(attente.length === 1 ? `${attente[0]!.titre} : ${attente[0]!.texte}` : `${pluriel(attente.length)} vous attendent`, attente.length === 1 ? [] : attente, entrer, fin) });
}

// ------------------------------------------------------------------------------------------------ la plateforme elle-même

export type Veille = { mesurer: (maintenant: Date) => Promise<Mesures>; budget: number; /** Ce qui réveille. Absent : rien ne sonne, tout reste à l'écran. */ sonner?: (titre: string, texte: string) => Promise<void>; cesser?: () => Promise<void> };
const VEILLE = 'VEILLE', DIX = 10 * MINUTE;
export const lireVeille = async (m: Magasin): Promise<EtatVeille | undefined> => (await m.lire<EtatVeille>(VEILLE, 'etat'))?.valeur;
/**
 * Toutes les dix minutes : mesurer, juger, noter. Une seule notification quand quelque chose apparaît, jamais entre 21 h et 8 h
 * si personne n'est bloqué. Ce qui est grave sonne aussi sur la ligne qui réveille, et se tait tout seul quand c'est réparé.
 */
export async function veiller(c: Contexte, d: DependancesCoulisses, v: Veille): Promise<EtatVeille | undefined> {
  const f = await d.magasin.lire<EtatVeille>(VEILLE, 'etat'), avant = f?.valeur;
  if (avant && c.maintenant.getTime() - Date.parse(avant.vuLe) < DIX - MINUTE) return avant;
  const m = await v.mesurer(c.maintenant), cout = compter(m, v.budget, c.maintenant), e = suivre(avant, juger(m, cout, c.maintenant), cout, c.maintenant);
  try { await d.magasin.ecrire(VEILLE, 'etat', e, f?.version ?? 0); } catch (x) { if (x instanceof ErreurVersion) return lireVeille(d.magasin); throw x; } // un autre passage vient de le faire
  const l = aSignaler(e), graves = l.filter((x) => x.niveau === 'grave'), gravesAvant = aSignaler(avant).some((x) => x.niveau === 'grave');
  if (graves.length && !gravesAvant) await v.sonner?.(`Hors Filtre : ${graves[0]!.nom.toLocaleLowerCase('fr')} ?`, graves.map((x) => x.phrase).join(' '));
  if (!graves.length && !e.voyants.some((x) => e.suivis[x.cle]?.niveau === 'grave') && Object.values(avant?.suivis ?? {}).some((s) => s.niveau === 'grave')) await v.cesser?.();
  const h = heureParis(c.maintenant), nuit = h < 8 || h >= 21; if (!d.alertes || (nuit && !graves.length)) return e;
  const choses = (nuit ? graves : l).map((x): Chose1 => ({ cle: `veille:${x.cle}:${e.suivis[x.cle]!.depuis}`, urgent: x.niveau === 'grave', titre: 'La plateforme', texte: x.phrase, url: '/#pilotage/plateforme' }));
  const s = await comparer(d.magasin, EQUIPE, 'alertes#veille', choses.map((x) => x.cle), c.maintenant), neuves = s ? choses.filter((x) => s.neuves.has(x.cle)) : [];
  if (neuves.length) await pousser(c, d.alertes, d.magasin, EQUIPE, grouper(neuves, 'La plateforme', '/#pilotage/plateforme', (n) => `${pluriel(n)} à voir.`));
  return e;
}

/** Après un geste : l'autre côté est prévenu. Une alerte ratée ne fait jamais échouer le geste. */
export async function apresGeste(c: Contexte, d: DependancesCoulisses, x: Candidat, parEquipe: boolean): Promise<void> {
  if (!d.alertes) return;
  try { await (parEquipe ? prevenirCandidat : prevenirEquipe)(c, d, d.alertes, x, false); } catch (e) { c.deps.journal?.({ niveau: 'erreur', evenement: 'alerte_en_echec', erreur: e instanceof Error ? e.name : 'inconnue' }); }
}
/** Toutes les cinq minutes : ce que l'heure fait apparaître, et les e-mails de secours. Un candidat en panne n'arrête pas les autres. */
export async function passage(deps: DependancesHttp): Promise<{ candidats: number; echecs: number }> {
  const d = deps.coulisses, a = d?.alertes; if (!d || !a) return { candidats: 0, echecs: 0 };
  const neuf = (): Contexte => ({ deps, maintenant: deps.maintenant(), parametres: [], req: { methode: 'GET', chemin: '', requete: {}, entetes: {}, corps: null, idRequete: 'passage' } });
  const c = neuf(), actifs = (await new Candidats(d.magasin).lister()).filter((x) => x.etat !== 'suspendu'); let echecs = 0;
  const essayer = async (f: () => Promise<void>) => { try { await f(); } catch (e) { echecs++; deps.journal?.({ niveau: 'erreur', evenement: 'alerte_en_echec', erreur: e instanceof Error ? e.name : 'inconnue' }); } };
  await essayer(async () => {
    const l = (await listerATraiter(deps.stockage, c.maintenant, d.magasin)).choses.flatMap((x) => deAgenda(x, c.maintenant)), s = await comparer(d.magasin, EQUIPE, 'alertes#agenda', l.map((x) => x.cle), c.maintenant), neuves = s ? l.filter((x) => s.neuves.has(x.cle)) : [];
    if (neuves.length) await pousser(c, a, d.magasin, EQUIPE, grouper(neuves, 'Hors Filtre', '/#a-traiter', (n) => `${pluriel(n)} à traiter.`)); // l'e-mail existe déjà pour les échanges
  });
  if (deps.veille) await essayer(async () => { await veiller(c, d, deps.veille!); });
  for (let i = 0; i < actifs.length; i += 5) await Promise.all(actifs.slice(i, i + 5).map(async (x) => { await essayer(() => prevenirEquipe(c, d, a, x, true)); if (x.inviteLe) await essayer(() => prevenirCandidat(c, d, a, x, true)); }));
  deps.journal?.({ niveau: 'info', evenement: 'alertes_passage', candidats: actifs.length, echecs });
  return { candidats: actifs.length, echecs };
}

// ------------------------------------------------------------------------------------------------ les appareils

const ABSENTES = () => probleme(404, 'alertes_absentes', 'Les alertes ne sont pas encore ouvertes ici.');
export const etatAlertes = (d: DependancesCoulisses): Reponse => (d.alertes ? json(200, { cle: d.alertes.clePublique }) : ABSENTES());
/** Range cet appareil, et lui parle aussitôt : on voit que ça marche, sans rien attendre. */
export async function abonner(c: Contexte, d: DependancesCoulisses, candidat: Candidat | null): Promise<Reponse> {
  if (!d.alertes) return ABSENTES();
  const corps = lireJson(c.req); if (!corps.ok) return corps.reponse;
  const a = lireAbonnement((corps.valeur as { appareil?: unknown } | null)?.appareil); if (!a) return probleme(422, 'donnees_invalides', 'Ce navigateur ne reçoit pas d’alertes.');
  const t = candidat ? tiroirDe(candidat.id) : EQUIPE, cle = `alertes#abo-${marqueDe(a)}`, deja = await d.magasin.lire(t, cle);
  if (deja) return json(200, { nouveau: false });
  const l = await d.magasin.lister<Abonnement & { le: string }>(t, 'alertes#abo-');
  for (const f of l.sort((x, y) => x.valeur.le.localeCompare(y.valeur.le)).slice(0, Math.max(0, l.length - APPAREILS_MAX + 1))) await d.magasin.supprimer(t, f.cle);
  try { await d.magasin.ecrire(t, cle, { ...a, le: c.maintenant.toISOString() }, 0); } catch (e) { if (!(e instanceof ErreurVersion)) throw e; return json(200, { nouveau: false }); }
  const r = await d.alertes.pousser(a, { titre: 'C’est prêt.', texte: candidat ? 'Vous serez prévenu ici.' : 'Vos alertes arriveront ici.', url: '/', marque: 'bienvenue' }, { urgent: true, maintenant: c.maintenant });
  return json(200, { nouveau: true, arrivee: r === 'ok' });
}
export async function retirer(c: Contexte, d: DependancesCoulisses, candidat: Candidat | null): Promise<Reponse> {
  const corps = lireJson(c.req); if (!corps.ok) return corps.reponse;
  const e = (corps.valeur as { endpoint?: unknown } | null)?.endpoint;
  if (typeof e === 'string') await d.magasin.supprimer(candidat ? tiroirDe(candidat.id) : EQUIPE, `alertes#abo-${marqueDe({ endpoint: e })}`);
  return json(200, {});
}
/** Un accès fermé ne reçoit plus rien. */
export async function oublierAppareils(d: DependancesCoulisses, candidatId: string) { for (const f of await d.magasin.lister(tiroirDe(candidatId), 'alertes#abo-')) await d.magasin.supprimer(tiroirDe(candidatId), f.cle); }
