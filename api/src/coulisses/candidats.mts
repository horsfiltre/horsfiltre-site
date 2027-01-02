// Les candidats qui ont accès aux Coulisses, et leurs sessions.
import { createHash, randomBytes } from 'node:crypto';
import { empreinteEmail, type Recherche, type Reservation } from '../../../shared/src/index.mts';
import { ErreurVersion, parLots, type Fiche, type Magasin } from './magasin.mts';

export type EtatAcces = 'invite' | 'actif' | 'suspendu';
export type Candidat = {
  id: string; prenom: string; email: string; recherche: Recherche; accompagnantId: string; etat: EtatAcces;
  creeLe: string; inviteLe: string | null; premiereVisite: string | null; derniereVisite: string | null; cle: boolean;
  /** Son effacement est commencé : plus rien ne peut rouvrir son accès, ni écrire chez lui. */
  effacement?: string;
};
export const PROFIL = 'profil', LISTE = 'CANDIDATS';
export const tiroir = (id: string) => `CAND#${id}`, parEmail = (email: string) => `CANDMAIL#${empreinteEmail(email)}`;

export class Candidats {
  private readonly m: Magasin;
  constructor(magasin: Magasin) { this.m = magasin; }
  lire(id: string): Promise<Fiche<Candidat> | undefined> { return this.m.lire<Candidat>(tiroir(id), PROFIL); }
  async parEmail(email: string) { const r = await this.m.lire<{ id: string }>(parEmail(email), PROFIL); return r && this.lire(r.valeur.id); }
  async lister(): Promise<Candidat[]> {
    const ids = await this.m.lister<{ id: string }>(LISTE);
    return (await parLots(ids, 50, (f) => this.lire(f.valeur.id))).flatMap((f) => (f ? [f.valeur] : []));
  }
  /** Un échange accepté donne UN candidat : son identifiant est celui de la réservation. Recommencer rend le même, sans rien écraser. */
  async creer(r: Reservation, choix: { prenom: string; email: string }, maintenant: Date): Promise<{ candidat: Candidat; nouveau: boolean } | 'email_pris'> {
    const deja = await this.lire(r.id);
    if (deja) return { candidat: deja.valeur, nouveau: false };
    const reserve = await this.m.lire<{ id: string }>(parEmail(choix.email), PROFIL);
    if (reserve && reserve.valeur.id !== r.id) return 'email_pris';
    const candidat: Candidat = {
      id: r.id, prenom: choix.prenom, email: choix.email, recherche: r.recherche, accompagnantId: r.accompagnantId, etat: 'invite',
      creeLe: maintenant.toISOString(), inviteLe: null, premiereVisite: null, derniereVisite: null, cle: false,
    };
    // L'adresse d'abord : c'est elle qui ne doit servir qu'une fois. Une création interrompue se reprend sans rien abîmer.
    try { if (!reserve) await this.m.ecrire(parEmail(choix.email), PROFIL, { id: r.id }, 0); } catch (e) { if (e instanceof ErreurVersion) return 'email_pris'; throw e; }
    if (!(await this.m.lire(LISTE, r.id))) await this.m.ecrire(LISTE, r.id, { id: r.id }, 0);
    await this.m.ecrire(tiroir(r.id), PROFIL, candidat, 0);
    return { candidat, nouveau: true };
  }
  /** Relit et recommence si quelqu'un a écrit entre-temps. */
  async modifier(id: string, change: Partial<Candidat>): Promise<Candidat | undefined> {
    for (let essai = 0; ; essai++) {
      const f = await this.lire(id);
      if (!f) return undefined;
      try { return (await this.m.ecrire(tiroir(id), PROFIL, { ...f.valeur, ...change, ...(f.valeur.effacement ? { etat: 'suspendu' as const } : {}) }, f.version)).valeur; } catch (e) { if (!(e instanceof ErreurVersion) || essai > 3) throw e; }
    }
  }
}

// ------------------------------------------------------------------------------------------------ sessions

export const COOKIE_SESSION = '__Host-hf_coulisses';
export const DUREE_SESSION_JOURS = 30;
/** `acces` : le jeton Cognito, gardé côté serveur une heure, le temps d'enregistrer une clé d'accès. Il ne va jamais au navigateur. */
export type Session = { candidatId: string; creeLe: string; expireLe: string; acces?: { jeton: string; jusqua: string } };
const empreinte = (jeton: string) => createHash('sha256').update(jeton).digest('hex');

export class Sessions {
  private readonly m: Magasin;
  constructor(magasin: Magasin) { this.m = magasin; }
  /** Le navigateur reçoit un jeton tiré au hasard ; on n'en garde que l'empreinte : lire la base ne permet pas d'entrer. */
  async ouvrir(candidatId: string, acces: string | undefined, maintenant: Date): Promise<string> {
    const jeton = randomBytes(32).toString('base64url'), h = empreinte(jeton), fin = maintenant.getTime() + DUREE_SESSION_JOURS * 86_400_000;
    const session: Session = { candidatId, creeLe: maintenant.toISOString(), expireLe: new Date(fin).toISOString(), ...(acces ? { acces: { jeton: acces, jusqua: new Date(maintenant.getTime() + 55 * 60_000).toISOString() } } : {}) };
    // Le renvoi d'abord : une session qui existe est toujours retrouvable depuis son candidat, donc toujours effaçable.
    await this.m.ecrire(tiroir(candidatId), `session#${h}`, {}, 0, Math.floor(fin / 1000));
    await this.m.ecrire(`SESSION#${h}`, PROFIL, session, 0, Math.floor(fin / 1000));
    return jeton;
  }
  async lire(jeton: string | undefined, maintenant: Date): Promise<Session | undefined> {
    if (!jeton || !/^[\w-]{43}$/.test(jeton)) return undefined;
    const f = await this.m.lire<Session>(`SESSION#${empreinte(jeton)}`, PROFIL);
    return f && Date.parse(f.valeur.expireLe) > maintenant.getTime() ? f.valeur : undefined;
  }
  async fermer(jeton: string): Promise<void> {
    const h = empreinte(jeton), f = await this.m.lire<Session>(`SESSION#${h}`, PROFIL);
    await this.m.supprimer(`SESSION#${h}`, PROFIL);
    if (f) await this.m.supprimer(tiroir(f.valeur.candidatId), `session#${h}`);
  }
  /** Suspendre quelqu'un ferme tous ses appareils, tout de suite. */
  async fermerToutes(candidatId: string): Promise<void> {
    for (const s of await this.m.lister(tiroir(candidatId), 'session#')) { await this.m.supprimer(`SESSION#${s.cle.slice(8)}`, PROFIL); await this.m.supprimer(tiroir(candidatId), s.cle); }
  }
}
/** Une connexion en cours. Le navigateur ne reçoit qu'un jeton au hasard, identique en tout point que l'adresse soit connue ou non. */
export type Defi = { email: string; session: string; essais: number };
export class Defis {
  private readonly m: Magasin;
  constructor(magasin: Magasin) { this.m = magasin; }
  async ouvrir(defi: Omit<Defi, 'essais'> | undefined, maintenant: Date): Promise<string> {
    const jeton = randomBytes(32).toString('base64url'), h = empreinte(jeton), fin = Math.floor(maintenant.getTime() / 1000) + 900;
    // Un défi porte l'adresse : son numéro est noté à côté d'elle, pour qu'un effacement le retrouve.
    if (defi) await this.m.ecrire(parEmail(defi.email), `defi#${h}`, {}, 0, fin);
    await this.m.ecrire(`DEFI#${h}`, PROFIL, defi ? { ...defi, essais: 0 } : null, 0, fin);
    return jeton;
  }
  /** Chaque lecture compte un essai ; au sixième, il faut un nouveau code. */
  async essayer(jeton: string): Promise<Defi | undefined> {
    if (!/^[\w-]{43}$/.test(jeton)) return undefined;
    const t = `DEFI#${empreinte(jeton)}`, f = await this.m.lire<Defi | null>(t, PROFIL);
    if (!f?.valeur || f.valeur.essais >= 5) return undefined;
    try { await this.m.ecrire(t, PROFIL, { ...f.valeur, essais: f.valeur.essais + 1 }, f.version); } catch (e) { if (e instanceof ErreurVersion) return undefined; throw e; }
    return f.valeur;
  }
  async avancer(jeton: string, session: string): Promise<void> {
    const t = `DEFI#${empreinte(jeton)}`, f = await this.m.lire<Defi>(t, PROFIL);
    if (f?.valeur) await this.m.ecrire(t, PROFIL, { ...f.valeur, session }, f.version);
  }
  async fermer(jeton: string): Promise<void> {
    const h = empreinte(jeton), f = await this.m.lire<Defi | null>(`DEFI#${h}`, PROFIL);
    await this.m.supprimer(`DEFI#${h}`, PROFIL);
    if (f?.valeur) await this.m.supprimer(parEmail(f.valeur.email), `defi#${h}`);
  }
}
export const cookieSession = (jeton: string) => `${COOKIE_SESSION}=${jeton}; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=${DUREE_SESSION_JOURS * 86_400}`;
export const cookieEfface = `${COOKIE_SESSION}=; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=0`;
export const lireCookie = (cookies: readonly string[] | undefined) => cookies?.map((c) => c.trim()).find((c) => c.startsWith(`${COOKIE_SESSION}=`))?.slice(COOKIE_SESSION.length + 1);
