// Les alertes. Aucun module n'envoie rien : il dit ce qui attend l'équipe (`aFaire`) et ce qui attend le candidat (`nouvelles`).
// Ici, on compare avec ce qui était déjà connu : ce qui vient d'apparaître part une fois, sur les téléphones, ou par e-mail en secours.
// Deux moments : juste après un geste (l'autre côté est prévenu aussitôt), et toutes les cinq minutes (ce qui dépend de l'heure).
import { empreinteEmail } from '../../../shared/src/index.mts';
import { listerATraiter, type Chose } from '../a-traiter.mts';
import { json, lireJson, probleme, type Contexte, type DependancesHttp, type Reponse } from '../commun.mts';
import type { Envoi, Envoyeur } from '../courriel.mts';
import { motifErreur } from '../motif-erreur.mts';
import { envoyerSurs, type Journal } from '../notifications.mts';
import { conflitsDe } from './agenda.mts';
import { Candidats, LISTE, type Candidat } from './candidats.mts';
import { ErreurVersion, parLots, type Magasin } from './magasin.mts';
import { heureParis, quandDit } from './mots.mts';
import { aSignaler, aveugler, compter, juger, lisible, suivre, type EtatVeille, type Mesures, type Voyant } from '../veille.mts';
import type { DependancesCoulisses, Nouvelle, Tache } from './noyau.mts';
import { CLE_RESUME, URGENT, actualiser, cleTache, heureDuCourriel, laisserDormir, moduleDe, regler, type Cote, type Vue } from './resume.mts';
import { lireAbonnement, marqueDe, type Abonnement, type Alerte, type Poussee } from './pousser.mts';

export type Alertes = { pousser: Poussee; clePublique: string; envoyer: Envoyeur; equipe: string; urlAdministration: string };
const EQUIPE = 'EQUIPE', MINUTE = 60_000, APPAREILS_MAX = 5, tiroirDe = (id: string) => `CAND#${id}`;
const pluriel = (n: number) => `${n}\u00a0choses`;

// ------------------------------------------------------------------------------------------------ les mots

/** Les mêmes que dans l'administration (`admin/js/taches.js`) : un test le vérifie. */
export const MOTS: Record<Tache['quoi'], string> = {
  imminent: 'Rendez-vous maintenant', bloque: 'Bloqué sur son CV', urgence: 'Cherche une heure, entretien proche', relire: 'CV à relire', feu_vert: 'Feu vert à donner', deplacer: 'Rendez-vous pendant votre absence', demande: 'Attend une heure',
  message: 'Message à lire', offre: 'Offre à imprimer', patch: 'Patch à écrire', rendezvous: 'Rendez-vous pris', bilan: 'Ce qu’on retient, à écrire', entretien: 'Entretien à préparer',
};
const AVEC_HEURE = new Set<Tache['quoi']>(['imminent', 'deplacer', 'rendezvous', 'entretien']);
const pageDe = (id: string, t: Tache) => `/#candidats/${id}/${t.candidatureId ?? (t.rendezVousId ? `rendez-vous/${t.rendezVousId}` : t.quoi === 'message' ? 'messages' : 'cv')}`;
type Chose1 = { cle: string; urgent: boolean; titre: string; texte: string; url: string };
const deTache = (c: Candidat, t: Tache, maintenant: Date): Chose1 => ({
  cle: cleTache(t), urgent: URGENT.has(t.quoi), titre: c.prenom, url: pageDe(c.id, t),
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
 * `attendent` : ce qui existe encore sans pouvoir prévenir maintenant. Déjà connu, il le reste ; nouveau, il attend son heure.
 */
async function comparer(m: Magasin, tiroir: string, cle: string, presentes: readonly string[], maintenant: Date, attendent: readonly string[] = []) {
  const f = await m.lire<Suivi>(tiroir, cle), avant = f?.valeur.connues ?? {}, actuelles = [...new Set([...presentes, ...attendent.filter((k) => Object.hasOwn(avant, k))])], neuves = new Set(actuelles.filter((k) => !Object.hasOwn(avant, k)));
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

/** Un service d'alerte lent ne fait pas attendre celui qui vient d'écrire. Passé ce délai, l'envoi continue seul ; s'il se perd, l'e-mail de secours reste dû. */
const PATIENCE_MS = 700;
const auPlus = async (ms: number, p: Promise<void>): Promise<void> => { let t: NodeJS.Timeout | undefined; try { await Promise.race([p, new Promise<void>((ok) => { t = setTimeout(ok, ms); })]); } finally { clearTimeout(t); } };
const noterEchec = (c: Contexte) => (e: unknown) => { c.deps.journal?.({ niveau: 'erreur', evenement: 'alerte_en_echec', erreur: e instanceof Error ? e.name : 'inconnue' }); };

/** `heure` : le passage régulier, le seul qui écrit les e-mails groupés. `range` : le résumé est écrit, ce qui suit ne peut plus se perdre. */
type Tour = { modules?: Iterable<string>; cotes: readonly Cote[]; heure: boolean; range?: () => Promise<void> };
async function prevenir(c: Contexte, d: DependancesCoulisses, a: Alertes | undefined, x: Candidat, { modules = [], cotes, heure, range }: Tour): Promise<void> {
  const t = c.maintenant.getTime(), qui = a ? cotes.filter((k) => k === 'equipe' || x.inviteLe) : []; let adresse: Promise<boolean> | undefined;
  const joignable = () => (adresse ??= c.deps.stockage.adresseInjoignable(empreinteEmail(x.email)).then((non) => !non));
  const v = await actualiser(c, d, x, {
    modules, cotes: qui, agenda: heure,
    async choisir({ resume: { connues }, taches, signaux }) {
      const du = (cote: Cote, s: { cle: string; urgent?: true }) => { const k = connues[cote][s.cle]; return heure && qui.includes(cote) && typeof k === 'string' && heureDuCourriel(cote, s, k, t) <= t; };
      // Un rendez-vous fixé s'écrit toujours, et tout de suite, avec de quoi l'ajouter au calendrier : c'est une trace, pas seulement une alerte.
      const traces = qui.includes('candidat') ? signaux.filter((s) => s.agenda && typeof connues.candidat[s.cle] === 'string') : [], attente = signaux.filter((s) => !s.agenda && du('candidat', s));
      return { equipe: taches.map(cleTache).filter((cle) => du('equipe', { cle })), candidat: [...traces, ...(attente.length && await joignable() ? attente : [])].map((s) => s.cle) };
    },
  });
  await range?.();
  if (!v || !a) return;
  const pousses = [...(qui.includes('equipe') ? [() => verEquipe(c, d, a, x, v)] : []), ...(qui.includes('candidat') ? [() => verCandidat(c, d, a, x, v)] : [])];
  if (qui.includes('candidat')) await ecrireTraces(c, d, a, x, v, joignable);
  for (const f of pousses) await (heure ? f() : auPlus(PATIENCE_MS, f().catch(noterEchec(c))));
  if (heure) await ecrireAttente(c, d, a, x, v);
}
const enChose = (y: Nouvelle): Chose1 => ({ cle: y.cle, urgent: Boolean(y.urgent), titre: y.titre, texte: y.texte, url: '/' });
async function verEquipe(c: Contexte, d: DependancesCoulisses, a: Alertes, x: Candidat, v: Vue): Promise<void> {
  const neuves = v.taches.map((t) => deTache(x, t, c.maintenant)).filter((y) => v.neuves.equipe.has(y.cle));
  // Ce qui est urgent garde son e-mail de secours : s'il est encore là dans dix minutes, l'alerte n'a pas été vue.
  if (neuves.length && await pousser(c, a, d.magasin, EQUIPE, grouper(neuves, x.prenom, `/#candidats/${x.id}`, (n) => `${pluriel(n)} vous attendent.`))) await regler(c, d, x, 'equipe', neuves.filter((y) => !y.urgent).map((y) => y.cle));
}
async function verCandidat(c: Contexte, d: DependancesCoulisses, a: Alertes, x: Candidat, v: Vue): Promise<void> {
  const neuves = v.signaux.flatMap((s) => { const y = v.pleines.get(s.cle); return v.neuves.candidat.has(s.cle) && y && !y.calendrier ? [enChose(y)] : []; });
  if (neuves.length && await pousser(c, a, d.magasin, tiroirDe(x.id), grouper(neuves, 'Les Coulisses', '/', (k) => `${pluriel(k)} vous attendent.`))) await regler(c, d, x, 'candidat', neuves.map((y) => y.cle));
}
const entrer = (d: DependancesCoulisses) => ({ nom: 'Ouvrir Les Coulisses', url: `${d.urlCoulisses}/` });
async function ecrireTraces(c: Contexte, d: DependancesCoulisses, a: Alertes, x: Candidat, v: Vue, joignable: () => Promise<boolean>): Promise<void> {
  for (const s of v.signaux) {
    const y = s.agenda && v.courriels.candidat.has(s.cle) ? v.pleines.get(s.cle) : undefined; if (!y?.calendrier || !(await joignable())) continue;
    await ecrire(c, a, 'rendezvous_candidat', x.id, { a: x.email, ...courrier(`${y.titre} : ${y.texte}`, y.detail ? [{ titre: '', texte: y.detail }] : [], entrer(d), y.calendrier.methode === 'PUBLISH' ? 'Vous pouvez déplacer ou annuler depuis Les Coulisses.' : 'Vous pouvez choisir une autre heure dans Les Coulisses.'), ics: y.calendrier });
  }
}
/** Sans téléphone prévenu : un seul e-mail par personne, qui regroupe. */
async function ecrireAttente(c: Contexte, d: DependancesCoulisses, a: Alertes, x: Candidat, v: Vue): Promise<void> {
  const eux = v.taches.map((t) => deTache(x, t, c.maintenant)).filter((y) => v.courriels.equipe.has(y.cle)), seule = eux.length === 1 ? eux[0]! : undefined;
  if (eux.length) await ecrire(c, a, 'alerte_equipe', x.id, { a: a.equipe, ...courrier(seule ? `${x.prenom} : ${seule.texte}` : `${x.prenom} : ${pluriel(eux.length)} vous attendent`, seule ? [] : eux.map((y) => ({ titre: '', texte: y.texte })), { nom: 'Ouvrir', url: `${a.urlAdministration}${seule ? seule.url : `/#candidats/${x.id}`}` }, 'Les alertes sur votre téléphone se règlent dans « À traiter ».') });
  const lui = v.signaux.flatMap((s) => { const y = !s.agenda && v.courriels.candidat.has(s.cle) ? v.pleines.get(s.cle) : undefined; return y ? [enChose(y)] : []; }), une = lui.length === 1 ? lui[0]! : undefined;
  if (lui.length) await ecrire(c, a, 'alerte_candidat', x.id, { a: x.email, ...courrier(une ? `${une.titre} : ${une.texte}` : `${pluriel(lui.length)} vous attendent`, une ? [] : lui, entrer(d), `${x.prenom}, tout est dans vos Coulisses.`) });
}

// ------------------------------------------------------------------------------------------------ la plateforme elle-même

export type Veille = {
  mesurer: (maintenant: Date) => Promise<Mesures>; budget: number;
  /** Ce qui réveille, et sa fin. Absents : rien ne sonne, tout reste à l'écran. */ sonner?: (titre: string, texte: string) => Promise<void>; cesser?: () => Promise<void>;
  /** La clé est-elle lisible ? L'écran ne promet une sonnerie que si oui. */ prete?: () => Promise<boolean>;
};
const VEILLE = 'VEILLE', DIX = 10 * MINUTE, MESURE_MAX_MS = 30_000, ESSAI_MS = 2 * MINUTE;
/** Le dernier état connu. Rien tant qu'aucune mesure n'a réussi : l'écran dit alors qu'il attend, il n'affiche pas des zéros. */
export const lireVeille = async (m: Magasin): Promise<EtatVeille | undefined> => { const e = (await m.lire<EtatVeille>(VEILLE, 'etat'))?.valeur; return lisible(e) && e.vuLe ? e : undefined; };
const borne = async <T,>(p: Promise<T>, ms: number): Promise<T> => { let t: NodeJS.Timeout | undefined; try { return await Promise.race([p, new Promise<never>((_, non) => { t = setTimeout(() => non(new Error(`la mesure dépasse ${ms / 1000} secondes`)), ms); })]); } finally { clearTimeout(t); } };

/** `active` : ilert a accepté l'alarme, et pas encore sa fin. `essaiLe` : un passage est en train de l'appeler. */
type Sonnerie = { active: boolean; le: string; essaiLe?: string };
/**
 * Met le téléphone d'accord avec l'état : il doit sonner, ou se taire. À chaque passage, toutes les cinq minutes : ce qu'ilert n'a pas
 * accepté est donc retenté, et n'est jamais noté comme fait. Réserver avant d'appeler évite que deux passages sonnent ensemble ; si la
 * réservation elle-même est impossible, on sonne quand même : ilert regroupe les doublons. Rend faux si ilert n'a pas répondu.
 */
async function accorder(c: Contexte, d: DependancesCoulisses, v: Veille, e: EtatVeille): Promise<boolean> {
  if (!v.sonner || !v.cesser) return true;
  const voulue = Boolean(e.alarme), noter = (evenement: string, x: unknown) => c.deps.journal?.({ niveau: 'erreur', evenement, ...motifErreur(x) });
  let version: number | undefined, avant: Sonnerie | undefined;
  try { const f = await d.magasin.lire<Sonnerie>(VEILLE, 'sonnerie'); version = f?.version ?? 0; avant = f?.valeur; } catch (x) { noter('sonnerie_illisible', x); }
  // Sans savoir si ça sonne déjà : on sonne si c'est grave, on ne fait rien taire sinon. Et on ne réveille personne pour ce qui vient de se calmer.
  if (version === undefined ? !voulue : Boolean(avant?.active) === voulue) return true;
  if (e.alarme?.calmes && !avant?.active) return true;
  const t = c.maintenant.getTime(), le = c.maintenant.toISOString();
  if (version !== undefined) {
    const depuisEssai = t - Date.parse(avant?.essaiLe ?? ''); if (depuisEssai >= 0 && depuisEssai < ESSAI_MS) return true;
    try { version = (await d.magasin.ecrire<Sonnerie>(VEILLE, 'sonnerie', { active: Boolean(avant?.active), le: avant?.le ?? le, essaiLe: le }, version)).version; }
    catch (x) { if (x instanceof ErreurVersion) return true; noter('sonnerie_non_notee', x); version = undefined; if (!voulue) return true; }
  }
  try {
    if (voulue) await v.sonner('Hors Filtre : des gens sont bloqués', [e.alarme!.phrase, e.alarme!.faire, d.alertes && `${d.alertes.urlAdministration}/#pilotage/plateforme`].filter(Boolean).join('\n\n'));
    else await v.cesser();
  } catch (x) { noter(voulue ? 'sonnerie_en_echec' : 'fin_de_sonnerie_en_echec', x); return false; }
  c.deps.journal?.({ niveau: 'info', evenement: voulue ? 'sonnerie_partie' : 'sonnerie_finie' });
  if (version !== undefined) try { await d.magasin.ecrire<Sonnerie>(VEILLE, 'sonnerie', { active: voulue, le }, version); } catch (x) { noter('sonnerie_non_notee', x); } // au pire, un appel de plus, qu'ilert regroupe
  return true;
}
/** Mesurer, juger, noter. Une mesure ou une mémoire en panne ne lève pas : ce qu'on sait suffit à décider si l'on sonne. */
async function controler(c: Contexte, d: DependancesCoulisses, v: Veille): Promise<EtatVeille> {
  const noter = (evenement: string, x: unknown) => c.deps.journal?.({ niveau: 'erreur', evenement, ...motifErreur(x) });
  let version: number | undefined, lu: EtatVeille | undefined;
  try { const f = await d.magasin.lire<EtatVeille>(VEILLE, 'etat'); version = f?.version ?? 0; lu = f?.valeur; } catch (x) { noter('veille_illisible', x); }
  const perdu = version === undefined || (version > 0 && !lisible(lu)); let avant = lisible(lu) ? lu : undefined;
  // Une heure dans le futur ne vaut rien non plus : on mesure.
  const age = avant ? c.maintenant.getTime() - Date.parse(avant.vuLe) : NaN; if (avant && age >= 0 && age < DIX - MINUTE) return avant;
  let e: EtatVeille, m: Mesures | undefined;
  try { m = await borne(v.mesurer(c.maintenant), MESURE_MAX_MS); } catch (x) { noter('veille_aveugle', x); }
  if (m) { const cout = compter(m, v.budget, c.maintenant); e = suivre(avant, juger(m, cout, c.maintenant), cout, c.maintenant); } else e = aveugler(avant, v.budget, c.maintenant);
  // Mémoire perdue pendant que ça sonne : ce contrôle calme n'est que le premier, il en faut un autre pour arrêter.
  if (perdu && !e.alarme) try { const s = (await d.magasin.lire<Sonnerie>(VEILLE, 'sonnerie'))?.valeur; if (s?.active) e.alarme = { depuis: s.le, calmes: m ? 1 : 0, phrase: 'Des gens étaient bloqués.' }; } catch { /* déjà au journal, et « accorder » ne fait rien taire sans savoir */ }
  e.sonne = Boolean(v.sonner) && await (v.prete?.() ?? Promise.resolve(true)).catch(() => false);
  if (version !== undefined) try { await d.magasin.ecrire(VEILLE, 'etat', e, version); } catch (x) {
    if (!(x instanceof ErreurVersion)) noter('veille_non_notee', x);
    else { avant = (await d.magasin.lire<EtatVeille>(VEILLE, 'etat').catch(() => undefined))?.valeur; if (lisible(avant)) return avant; } // un autre passage vient de le faire
  }
  return e;
}
/** Le dernier passage a-t-il pu joindre la ligne qui réveille ? Faux : il faudra le dire autrement. */
export type Veillee = { etat: EtatVeille; jointe: boolean };
/**
 * Toutes les dix minutes, un contrôle ; toutes les cinq, la sonnerie remise d'accord. Une seule notification quand quelque chose apparaît,
 * jamais entre 21 h et 8 h si personne n'est bloqué. Ce qui est grave sonne aussi sur la ligne qui réveille, et se tait tout seul quand c'est réparé.
 */
export async function veiller(c: Contexte, d: DependancesCoulisses, v: Veille): Promise<Veillee> {
  const e = await controler(c, d, v), jointe = await accorder(c, d, v, e); // ce qui réveille passe avant tout le reste
  const l = aSignaler(e), graves = l.filter((x) => x.niveau === 'grave'), h = heureParis(c.maintenant), nuit = h < 8 || h >= 21; if (!d.alertes || (nuit && !graves.length)) return { etat: e, jointe };
  // Ce qui s'aggrave prévient de nouveau si rien ne peut sonner : sinon, la sonnerie s'en charge.
  const cles = (x: Voyant) => { const k = `veille:${x.cle}:${e.suivis[x.cle]!.depuis}`; return x.niveau === 'grave' && !e.sonne ? [k, `${k}:grave`] : [k]; };
  const choses = (nuit ? graves : l).map((x) => ({ cles: cles(x), dire: { cle: cles(x)[0]!, urgent: x.niveau === 'grave', titre: 'La plateforme', texte: x.phrase, url: '/#pilotage/plateforme' } satisfies Chose1 }));
  const s = await comparer(d.magasin, EQUIPE, 'alertes#veille', choses.flatMap((x) => x.cles), c.maintenant, nuit ? l.flatMap(cles) : []), neuves = s ? choses.filter((x) => x.cles.some((k) => s.neuves.has(k))).map((x) => x.dire) : [];
  if (neuves.length) await pousser(c, d.alertes, d.magasin, EQUIPE, grouper(neuves, 'La plateforme', '/#pilotage/plateforme', (n) => `${pluriel(n)} à voir.`));
  return { etat: e, jointe };
}

/**
 * Après un geste : le résumé suit, et l'autre côté est prévenu (`echo`). Une alerte ratée ne fait jamais échouer le geste : sa marque
 * reste alors dans le dossier, et le passage suivant reprend.
 */
export async function apresGeste(c: Contexte, d: DependancesCoulisses, x: Candidat, g: { module: string; marque: string; parEquipe: boolean; echo: boolean }): Promise<void> {
  try { await prevenir(c, d, d.alertes, x, { modules: [g.module], cotes: g.echo ? [g.parEquipe ? 'candidat' : 'equipe'] : [], heure: false, range: () => d.magasin.supprimer(tiroirDe(x.id), g.marque) }); } catch (e) { noterEchec(c)(e); }
}
/** Toutes les cinq minutes : ce que l'heure fait apparaître, et les e-mails de secours. Un candidat en panne n'arrête pas les autres. */
export async function passage(deps: DependancesHttp): Promise<{ candidats: number; ouverts: number; echecs: number }> {
  const d = deps.coulisses, a = d?.alertes; if (!d || !a) return { candidats: 0, ouverts: 0, echecs: 0 };
  const neuf = (): Contexte => ({ deps, maintenant: deps.maintenant(), parametres: [], req: { methode: 'GET', chemin: '', requete: {}, entetes: {}, corps: null, idRequete: 'passage' } });
  const c = neuf(); let echecs = 0, jointe = true;
  const essayer = async (f: () => Promise<void>) => { try { await f(); } catch (e) { echecs++; deps.journal?.({ niveau: 'erreur', evenement: 'alerte_en_echec', erreur: e instanceof Error ? e.name : 'inconnue' }); } };
  // La veille d'abord : si les données ne répondent plus, c'est justement là qu'elle doit sonner.
  if (deps.veille) await essayer(async () => { jointe = false; jointe = (await veiller(c, d, deps.veille!)).jointe; });
  const ids = (await d.magasin.lister<{ id: string }>(LISTE)).map((f) => f.valeur.id);
  await essayer(async () => {
    const l = (await listerATraiter(deps.stockage, c.maintenant, d.magasin)).choses.flatMap((x) => deAgenda(x, c.maintenant)), s = await comparer(d.magasin, EQUIPE, 'alertes#agenda', l.map((x) => x.cle), c.maintenant), neuves = s ? l.filter((x) => s.neuves.has(x.cle)) : [];
    if (neuves.length) await pousser(c, a, d.magasin, EQUIPE, grouper(neuves, 'Hors Filtre', '/#a-traiter', (n) => `${pluriel(n)} à traiter.`)); // l'e-mail existe déjà pour les échanges
  });
  const aVoir = await dossiersAVoir(c, d, ids, essayer);
  await parLots([...aVoir], 5, ([id, marques]) => essayer(async () => {
    const x = (await new Candidats(d.magasin).lire(id))?.valeur; if (!x || x.effacement) return; // l'effacement vide aussi le résumé et ses marques
    const oublier = async () => { for (const k of marques) await d.magasin.supprimer(tiroirDe(id), k); };
    if (x.etat === 'suspendu') { await laisserDormir(c, d, x); await oublier(); return; }
    await prevenir(c, d, a, x, { modules: marques.map((k) => moduleDe(k)!), cotes: ['equipe', 'candidat'], heure: true, range: oublier });
  }));
  // La preuve qu'un passage est allé au bout, lue par la surveillance du site (guet.mts). Pas de preuve si la ligne qui réveille est coupée.
  if (deps.noterPassageAlertes && jointe) await essayer(() => deps.noterPassageAlertes!(c.maintenant.toISOString()));
  deps.journal?.({ niveau: 'info', evenement: 'alertes_passage', candidats: ids.length, ouverts: aVoir.size, echecs });
  return { candidats: ids.length, ouverts: aVoir.size, echecs };
}
/** Dossiers sans résumé (d'avant lui, ou perdus) : une tranche à chaque passage, tous en une heure. */
const TRANCHES = 12, TRANCHE_MIN = 12;
/**
 * Les dossiers à rouvrir, et eux seuls : une échéance est venue, un geste a été coupé, ou l'agenda de l'équipe vient de gêner un rendez-vous.
 * Ce qui échoue ici reste dû : le passage suivant le retrouve.
 */
async function dossiersAVoir(c: Contexte, d: DependancesCoulisses, ids: readonly string[], essayer: (f: () => Promise<void>) => Promise<void>): Promise<Map<string, string[]>> {
  const r = new Map<string, string[]>(), voir = (id: string) => { let l = r.get(id); if (!l) { l = []; r.set(id, l); } return l; };
  // Sans cette liste, le passage n'a rien fait : l'erreur sort, et aucune preuve de passage n'est laissée.
  for (const { tiroir: ou, cle } of await d.magasin.echus(c.maintenant.toISOString())) { const l = voir(ou.slice(tiroirDe('').length)); if (moduleDe(cle) !== undefined) l.push(cle); }
  await essayer(async () => { for (const x of await conflitsDe(c)) voir(x.candidatId!); });
  await essayer(async () => {
    const n = Math.max(TRANCHE_MIN, Math.ceil(ids.length / TRANCHES)), i = Math.floor(c.maintenant.getTime() / (5 * MINUTE)) % Math.max(1, Math.ceil(ids.length / n));
    await parLots(ids.slice(i * n, (i + 1) * n).filter((id) => !r.has(id)), 25, async (id) => { if (!(await d.magasin.cles(tiroirDe(id), CLE_RESUME, 1)).length) voir(id); });
  });
  return r;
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
