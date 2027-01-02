// La veille : toute la plateforme en sept questions, et une seule réponse. Ce fichier ne mesure rien et n'envoie rien : il juge.
//
// Trois niveaux, décidés avec l'équipe :
//   - `ok` : rien à faire, et on le dit ;
//   - `a_voir` : ça attend qu'on soit levé. Une ligne dans « À traiter », une notification, jamais la nuit ;
//   - `grave` : des gens sont bloqués en ce moment. Cela seul a le droit de réveiller.
// Un chiffre isolé ne prouve rien : chaque règle demande un minimum de monde, et deux contrôles de suite.

export type Niveau = 'ok' | 'a_voir' | 'grave';
/** `serie` : les 24 dernières heures, la plus ancienne d'abord. `faire` : le premier geste, en une phrase. */
export type Voyant = { cle: string; nom: string; niveau: Niveau; valeur: string; phrase: string; faire?: string; serie?: number[]; faits?: [string, string][] };
export type Jour = { jour: string; n: number };
/** Ce que les mesures gratuites d'Amazon racontent. `mois` : par jour, depuis 35 jours. `cinq` : par tranche de cinq minutes, depuis 24 heures. */
export type Serie = { mois: Jour[]; cinq: { t: string; n: number }[] };
export type Mesures = {
  demandes: Serie; pannes: Serie; /** Les demandes qu'Amazon a refusées faute de place, et combien il en accepte en même temps. */ refus: Serie; limite: number | null; /** Le temps que 95 réponses sur 100 ne dépassent pas, sur 24 heures. */ p95: number | null; sortie: Serie;
  fonctions: { cle: CleFonction; go: number; appels: Serie; erreurs: Serie; duree: Serie }[];
  base: { lectures: Jour[]; ecritures: Jour[]; freins: Serie };
  courriels: { envoyes: Jour[]; rebonds: number | null; plaintes: number | null };
  fichiers: { octets: number | null; analyses: Jour[]; analyse: Jour[]; bloques: Jour[]; rates: Jour[] };
  journaux: Jour[];
};
/**
 * Qui est mesuré. En production, le travail est réparti : `api` (la réservation publique), `coulisses` (les candidats et l'administration),
 * `alertes` (toutes les cinq minutes), `moteur` (les CV). `plateforme` : tout dans une seule fonction, comme à l'essai.
 */
export const FONCTIONS = { plateforme: 'Faire tourner la plateforme', api: 'Le site et la réservation', coulisses: 'Les Coulisses et l’administration', alertes: 'Les alertes', moteur: 'Fabriquer les CV' } as const;
export type CleFonction = keyof typeof FONCTIONS;
/** Celles dont une erreur est une page qui ne répond pas. Les deux autres ont leur propre question. */
const SERVENT = new Set<CleFonction>(['plateforme', 'api', 'coulisses']);
export type Cout = { depense: number; prevu: number; budget: number; hier: number; lignes: { nom: string; n: number }[]; jours: Jour[]; pic: boolean };

// ------------------------------------------------------------------------------------------------ les mots

const JOUR = 86_400_000, Go = 1024 ** 3, entier = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 });
export const dollars = (n: number) => `${n > 0 && n < .01 ? 'moins de 0,01' : n.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}\u00a0$`;
const nombre = (n: number, un: string, des = `${un}s`) => `${n ? entier.format(n) : 'Aucun'}${n || !/^(demande|erreur|panne)/.test(un) ? '' : 'e'}\u00a0${n > 1 ? des : un}`;
const secondes = (ms: number) => (ms < 1000 ? `${Math.max(1, Math.round(ms / 10) * 10)}\u00a0ms` : `${(ms / 1000).toLocaleString('fr-FR', { maximumFractionDigits: 1 })}\u00a0s`);
const poids = (o: number) => (o >= Go ? `${(o / Go).toLocaleString('fr-FR', { maximumFractionDigits: 1 })}\u00a0Go` : `${entier.format(Math.max(o ? 1 : 0, o / 1024 ** 2))}\u00a0Mo`);
const taux = (x: number) => `${(x * 100).toLocaleString('fr-FR', { maximumFractionDigits: 2 })}\u00a0%`;

// ------------------------------------------------------------------------------------------------ compter

const total = (l: readonly { n: number }[]) => l.reduce((t, x) => t + x.n, 0);
const depuis = (s: Serie, maintenant: Date, minutes: number) => total(s.cinq.filter((x) => Date.parse(x.t) > maintenant.getTime() - (minutes + 5) * 60_000));
const recents = (l: readonly Jour[], maintenant: Date, jours: number) => total(l.filter((x) => Date.parse(x.jour) > maintenant.getTime() - jours * JOUR));
/** Vingt-quatre heures, une barre chacune. */
export function parHeure(s: Serie, maintenant: Date): number[] {
  const h = Array<number>(24).fill(0), fin = Math.floor(maintenant.getTime() / 3_600_000);
  for (const x of s.cinq) { const i = 23 - (fin - Math.floor(Date.parse(x.t) / 3_600_000)); if (i >= 0 && i < 24) h[i]! += x.n; }
  return h;
}

// ------------------------------------------------------------------------------------------------ l'argent

/**
 * Les prix publics d'Amazon à Paris, en dollars, lus dans sa grille le 2 janvier 2027. Les quantités offertes chaque mois ne sont pas
 * retirées, sauf les 100 premiers Go sortis : la vraie facture est donc plus basse. L'alerte d'Amazon, elle, lit la vraie facture.
 */
export const PRIX = { appel: 2e-7, goSeconde: 1.33334e-5, demande: 1.17e-6, lecture: 1.487e-7, ecriture: 7.423e-7, courriel: 1e-4, goMois: .024, analyse: 3.27e-4, goAnalyse: .1365, goJournal: .5985, goSortie: .09 };
export function compter(m: Mesures, budget: number, maintenant: Date): Cout {
  const mois = maintenant.toISOString().slice(0, 7), ajd = maintenant.toISOString().slice(0, 10), jours = new Map<string, number>(), lignes = new Map<string, number>();
  const ajouter = (nom: string, l: readonly Jour[], prix: number) => { for (const x of l) { const j = x.jour.slice(0, 10), v = x.n * prix; jours.set(j, (jours.get(j) ?? 0) + v); if (j.startsWith(mois)) lignes.set(nom, (lignes.get(nom) ?? 0) + v); } };
  for (const f of m.fonctions) { const nom = FONCTIONS[f.cle]; ajouter(nom, f.appels.mois, PRIX.appel); ajouter(nom, f.duree.mois, f.go / 1000 * PRIX.goSeconde); }
  ajouter(m.fonctions.some((f) => f.cle === 'api') ? 'Recevoir les demandes' : FONCTIONS.plateforme, m.demandes.mois, PRIX.demande); ajouter('La base de données', m.base.lectures, PRIX.lecture); ajouter('La base de données', m.base.ecritures, PRIX.ecriture);
  ajouter('Les e-mails', m.courriels.envoyes, PRIX.courriel); ajouter('L’antivirus', m.fichiers.analyses, PRIX.analyse); ajouter('L’antivirus', m.fichiers.analyse, PRIX.goAnalyse / Go); ajouter('Les journaux', m.journaux, PRIX.goJournal / Go);
  const sortis = total(m.sortie.mois.filter((x) => x.jour.startsWith(mois))) / Go; if (sortis > 100) lignes.set('Les fichiers', (sortis - 100) * PRIX.goSortie);
  const jour = maintenant.getUTCDate(), duMois = new Date(Date.UTC(maintenant.getUTCFullYear(), maintenant.getUTCMonth() + 1, 0)).getUTCDate();
  if (m.fichiers.octets) lignes.set('Les fichiers', (lignes.get('Les fichiers') ?? 0) + m.fichiers.octets / Go * PRIX.goMois * jour / duMois);
  const suite = [...jours].map(([j, n]) => ({ jour: j, n })).sort((a, b) => a.jour.localeCompare(b.jour)), pleins = suite.filter((x) => x.jour < ajd), sept = pleins.slice(-8, -1).map((x) => x.n).sort((a, b) => a - b), hier = pleins.at(-1)?.n ?? 0;
  const depense = total([...lignes.values()].map((n) => ({ n }))), moyenne = pleins.length ? total(pleins.slice(-7)) / Math.min(7, pleins.length) : 0;
  return {
    depense, budget, hier, prevu: depense + Math.max(moyenne, depense / jour / 2) * (duMois - jour), jours: suite.slice(-14),
    lignes: [...lignes].map(([nom, n]) => ({ nom, n })).filter((x) => x.n > 0).sort((a, b) => b.n - a.n),
    // Un pic : hier coûte cinq fois une journée normale, et assez pour que cela compte.
    pic: sept.length >= 4 && hier > .25 && hier > 5 * sept[Math.floor(sept.length / 2)]!,
  };
}

// ------------------------------------------------------------------------------------------------ juger

export function juger(m: Mesures, cout: Cout, maintenant: Date): Voyant[] {
  const d24 = depuis(m.demandes, maintenant, 1440), p24 = depuis(m.pannes, maintenant, 1440), d15 = depuis(m.demandes, maintenant, 15), p15 = depuis(m.pannes, maintenant, 15);
  const moteur = m.fonctions.find((f) => f.cle === 'moteur'), alertes = m.fonctions.find((f) => f.cle === 'alertes'), l: Voyant[] = [];
  const plantees = total(m.fonctions.filter((f) => SERVENT.has(f.cle)).map((f) => ({ n: depuis(f.erreurs, maintenant, 1440) }))), ratees = Math.max(p24, plantees);

  const refus = depuis(m.refus, maintenant, 1440), foule = refus >= 3 && refus >= ratees / 2, bloque = p15 >= 5 && p15 >= d15 * .3, abimee = ratees >= 3 && ratees >= d24 * .005;
  l.push({ cle: 'repond', nom: 'La plateforme répond', niveau: bloque ? 'grave' : abimee ? 'a_voir' : 'ok', valeur: ratees ? nombre(ratees, 'erreur') : d24 ? 'Sans erreur' : 'Calme', serie: parHeure(m.demandes, maintenant),
    phrase: bloque ? `${entier.format(p15)} demandes sur ${entier.format(Math.max(d15, p15))} ont échoué en un quart d’heure.` : ratees ? `${nombre(ratees, 'demande')} sur ${entier.format(Math.max(d24, ratees))} ${ratees > 1 ? 'ont échoué' : 'a échoué'} en 24 heures.` : d24 ? `${nombre(d24, 'demande')} en 24 heures, toutes servies.` : 'Personne n’est venu depuis 24 heures.',
    ...((bloque || abimee) && foule ? { faire: `Elles sont arrivées trop nombreuses en même temps${m.limite ? ` : Amazon en accepte ${entier.format(m.limite)} à la fois sur ce compte` : ''}. Il faut demander à relever cette limite, c’est gratuit.` } : bloque ? { faire: 'Des gens sont bloqués en ce moment. Ouvrez la conversation avec Claude, il lit les journaux.' } : abimee ? { faire: 'Demandez à Claude de lire les journaux : il retrouve la cause et prépare la correction.' } : {}) });

  const lente = m.p95 !== null && d24 >= 50 && m.p95 > 4000;
  l.push({ cle: 'vitesse', nom: 'Elle répond vite', niveau: lente ? 'a_voir' : 'ok', valeur: m.p95 === null || !d24 ? '–' : secondes(m.p95), phrase: m.p95 === null || !d24 ? 'Rien à mesurer depuis 24 heures.' : `95 réponses sur 100 arrivent en moins de ${secondes(m.p95)}.`, ...(lente ? { faire: 'Au-delà de quatre secondes, on croit que c’est cassé. À regarder aujourd’hui.' } : {}) });

  const mois = recents(m.courriels.envoyes, maintenant, 30), r = m.courriels.rebonds ?? 0, pl = m.courriels.plaintes ?? 0, mauvais = mois >= 50 && (r >= .03 || pl >= .0008);
  l.push({ cle: 'courriels', nom: 'Les e-mails arrivent', niveau: mauvais ? 'a_voir' : 'ok', valeur: mois ? nombre(mois, 'envoyé') : 'Aucun envoi', phrase: mois < 50 ? `${nombre(mois, 'e-mail')} en 30 jours : trop peu pour juger.` : `${taux(r)} reviennent, ${taux(pl)} sont signalés comme indésirables.`,
    ...(mauvais ? { faire: 'Amazon examine un compte à 5 % de retours et peut le suspendre à 10 %. Cherchez les adresses mal écrites.' } : {}), faits: [['Retours acceptés', 'moins de 3 %'], ['Plaintes acceptées', 'moins de 0,08 %']] });

  if (moteur) {
    const n = depuis(moteur.appels, maintenant, 1440), e = depuis(moteur.erreurs, maintenant, 1440), ko = e >= 2 && e >= n * .1;
    l.push({ cle: 'moteur', nom: 'Les CV se fabriquent', niveau: ko ? 'a_voir' : 'ok', valeur: n ? `${entier.format(n)} en 24\u00a0h` : 'Calme', serie: parHeure(moteur.appels, maintenant), phrase: e ? `${nombre(e, 'fabrication')} sur ${entier.format(n)} ${e > 1 ? 'ont planté' : 'a planté'} en 24 heures.` : n ? `${nombre(n, 'page fabriquée', 'pages fabriquées')}, sans accroc.` : 'Aucun CV fabriqué depuis 24 heures.', ...(ko ? { faire: 'Un code de CV bloque sans doute le moteur. Demandez à Claude de le retrouver.' } : {}) });
  }

  if (alertes) {
    const n = depuis(alertes.appels, maintenant, 1440), e = depuis(alertes.erreurs, maintenant, 1440), ko = e >= 3;
    l.push({ cle: 'alertes', nom: 'Les alertes partent', niveau: ko ? 'a_voir' : 'ok', valeur: e ? nombre(e, 'échec') : n ? 'Sans accroc' : '–', phrase: e ? `${nombre(e, 'passage')} sur ${entier.format(Math.max(n, e))} ${e > 1 ? 'ont' : 'a'} échoué en 24 heures. Le suivant reprend ce qui manque.` : n ? `${nombre(n, 'passage')} en 24 heures, tous réussis.` : 'Rien à mesurer depuis 24 heures.', ...(ko ? { faire: 'Des notifications arrivent en retard. Demandez à Claude de lire les journaux des alertes.' } : {}) });
  }

  const freins = depuis(m.base.freins, maintenant, 1440);
  l.push({ cle: 'base', nom: 'Les données suivent', niveau: freins >= 20 ? 'a_voir' : 'ok', valeur: freins ? nombre(freins, 'attente') : 'Fluide', phrase: freins ? `Amazon a fait patienter ${nombre(freins, 'lecture ou écriture', 'lectures ou écritures')} en 24 heures. Elles sont refaites toutes seules.` : 'Aucune lecture ni écriture n’a dû attendre.', ...(freins >= 20 ? { faire: 'Trop de gestes en même temps au même endroit. À regarder avant que les gens le sentent.' } : {}) });

  const bloques = recents(m.fichiers.bloques, maintenant, 7), rates = recents(m.fichiers.rates, maintenant, 7);
  l.push({ cle: 'fichiers', nom: 'Les fichiers sont sains', niveau: rates ? 'a_voir' : 'ok', valeur: m.fichiers.octets ? poids(m.fichiers.octets) : bloques ? nombre(bloques, 'bloqué') : 'Rien à signaler', phrase: rates ? `${nombre(rates, 'fichier')} n’${rates > 1 ? 'ont' : 'a'} pas pu être vérifié${rates > 1 ? 's' : ''} cette semaine.` : bloques ? `${nombre(bloques, 'fichier dangereux', 'fichiers dangereux')} en sept jours, bloqué${bloques > 1 ? 's' : ''} et effacé${bloques > 1 ? 's' : ''}.` : 'Aucun fichier dangereux en sept jours.', ...(rates ? { faire: 'Ils restent fermés en attendant. Demandez à la personne de renvoyer le sien.' } : {}) });

  const depasse = cout.depense >= cout.budget, va = !depasse && maintenant.getUTCDate() >= 3 && cout.prevu > cout.budget;
  l.push({ cle: 'cout', nom: 'Le budget tient', niveau: depasse || va || cout.pic ? 'a_voir' : 'ok', valeur: dollars(cout.depense), phrase: depasse ? `Les ${dollars(cout.budget)} du mois sont atteints.` : cout.pic ? `Hier a coûté ${dollars(cout.hier)}, bien plus que d’habitude.` : va ? `À ce rythme, le mois finira à ${dollars(cout.prevu)}.` : `Sur ${dollars(cout.budget)} prévus pour le mois.`, ...(depasse || va || cout.pic ? { faire: 'Rien ne se coupe. Regardez ce qui coûte, puis qui l’utilise.' } : {}) });
  return l;
}

// ------------------------------------------------------------------------------------------------ dans le temps

export type Incident = { cle: string; nom: string; niveau: Niveau; phrase: string; depuis: string; jusqua: string };
type Suivi = { depuis: string; vus: number; calmes: number; niveau: Niveau; phrase: string };
/** Une panne grave en cours. `calmes` : combien de contrôles de suite sans gravité. Tant qu'elle est là, le téléphone doit sonner. */
export type Alarme = { depuis: string; calmes: number; phrase: string; faire?: string };
/**
 * `vuLe` : la dernière mesure RÉUSSIE, vide s'il n'y en a jamais eu. `muets` : combien de contrôles de suite n'ont rien pu lire, et `muetDepuis`.
 * `sonne` : la ligne qui réveille était prête au dernier contrôle. Écrit par les alertes, seules à avoir la clé ; lu par l'écran.
 */
export type EtatVeille = { vuLe: string; voyants: Voyant[]; cout: Cout; suivis: Record<string, Suivi>; passe: Incident[]; muets: number; muetDepuis?: string; alarme?: Alarme; sonne?: boolean };
/** Au-delà, on n'affirme plus rien : deux contrôles manqués. Le même délai à l'écran (`admin/js/mots-plateforme.js`). */
export const MUETTE_MS = 25 * 60_000;
/** Trois lectures ratées de suite, soit un quart d'heure : on le dit. */
const MUETS_MAX = 3;
/** Ce qui est rangé peut être abîmé, ou écrit par une version plus ancienne : on ne s'y fie que si l'essentiel y est. */
export const lisible = (e: EtatVeille | undefined): e is EtatVeille => Boolean(e && typeof e.vuLe === 'string' && Array.isArray(e.voyants) && Array.isArray(e.passe) && e.suivis && typeof e.suivis === 'object');
/** Le téléphone peut-il sonner, là, maintenant ? Une veille muette ne fera sonner personne, même avec la bonne clé. */
export const peutSonner = (e: EtatVeille | undefined, maintenant: Date) => Boolean(e?.sonne) && maintenant.getTime() - Date.parse(e!.vuLe) <= MUETTE_MS;
/**
 * Deux contrôles d'accord avant de déranger, deux contrôles calmes avant de dire que c'est fini : une mesure qui clignote ne sonne
 * pas dix fois. Une panne grave, elle, compte au premier.
 */
export function suivre(avant: EtatVeille | undefined, voyants: Voyant[], cout: Cout, maintenant: Date): EtatVeille {
  const le = maintenant.toISOString(), suivis: Record<string, Suivi> = {}, passe = [...(avant?.passe ?? [])];
  for (const v of voyants) {
    const s = avant?.suivis[v.cle];
    if (v.niveau !== 'ok') suivis[v.cle] = { depuis: s?.depuis ?? le, vus: (s?.vus ?? 0) + 1, calmes: 0, niveau: v.niveau, phrase: v.phrase };
    else if (s && (s.vus >= 2 || s.niveau === 'grave')) { if (s.calmes < 1) suivis[v.cle] = { ...s, calmes: s.calmes + 1 }; else passe.unshift({ cle: v.cle, nom: v.nom, niveau: s.niveau, phrase: s.phrase, depuis: s.depuis, jusqua: le }); }
  }
  const aveugle = avant?.suivis.mesure; if (aveugle) passe.unshift({ cle: 'mesure', nom: 'La veille voit clair', niveau: 'a_voir', phrase: aveugle.phrase, depuis: aveugle.depuis, jusqua: le });
  const alarme = sonnerOuNon(avant?.alarme, voyants, le);
  return { vuLe: le, voyants, cout, suivis, passe: passe.slice(0, 20), muets: 0, ...(alarme ? { alarme } : {}) };
}
/** Une panne grave sonne au premier contrôle, et ne se tait qu'au deuxième contrôle sans gravité, même s'il reste quelque chose à voir. */
function sonnerOuNon(a: Alarme | undefined, voyants: readonly Voyant[], le: string): Alarme | undefined {
  const g = voyants.filter((v) => v.niveau === 'grave');
  if (g.length) return { depuis: a?.depuis ?? le, calmes: 0, phrase: g.map((v) => v.phrase).join(' '), ...(g[0]!.faire ? { faire: g[0]!.faire } : {}) };
  return a && a.calmes < 1 ? { ...a, calmes: a.calmes + 1 } : undefined;
}
/**
 * La mesure a échoué. Rien n'est effacé et rien n'est affirmé : les voyants et l'heure restent ceux de la dernière mesure réussie, une alarme
 * en cours continue. Au troisième échec de suite, cela devient une chose à voir, de jour. Personne n'est bloqué pour autant : cela ne sonne pas.
 */
export function aveugler(avant: EtatVeille | undefined, budget: number, maintenant: Date): EtatVeille {
  const base = avant ?? { vuLe: '', voyants: [], cout: { depense: 0, prevu: 0, budget, hier: 0, lignes: [], jours: [], pic: false }, suivis: {}, passe: [], muets: 0 };
  const muets = base.muets + 1, muetDepuis = base.muets && base.muetDepuis ? base.muetDepuis : maintenant.toISOString(), e: EtatVeille = { ...base, muets, muetDepuis };
  if (muets < MUETS_MAX) return e;
  const v: Voyant = { cle: 'mesure', nom: 'La veille voit clair', niveau: 'a_voir', valeur: 'Aveugle', phrase: 'Les mesures d’Amazon ne répondent plus à la veille.', faire: 'Les autres chiffres datent. Demandez à Claude de vérifier les droits de la fonction des alertes.' };
  return { ...e, voyants: [...base.voyants.filter((x) => x.cle !== 'mesure'), v], suivis: { ...base.suivis, mesure: { depuis: muetDepuis, vus: muets, calmes: 0, niveau: v.niveau, phrase: v.phrase } } };
}
/** Ce qui mérite qu'on dérange quelqu'un, maintenant. */
export const aSignaler = (e: EtatVeille | undefined) => (e ? e.voyants.filter((v) => { const s = e.suivis[v.cle]; return s && !s.calmes && v.niveau !== 'ok' && (v.niveau === 'grave' || s.vus >= 2); }) : []);
