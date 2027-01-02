// Les entretiens : quand, avec qui, ce qu'il faut répéter avant, et comment ça s'est passé.
import { nouvelIdentifiant } from '../../../../shared/src/index.mts';
import type { ContexteModule, ModuleServeur } from '../noyau.mts';
import { FINIES, type Candidature } from './candidatures.mts';
import { quandDit } from '../mots.mts';
import { introuvable, ligne, objet, refuser, texteLong, version } from './outils.mts';

export const RESSENTIS = ['bien', 'moyen', 'difficile'] as const, SUITES = ['semaine', 'plus_tard', 'pas_dit'] as const;
export type Retour = { ressenti: (typeof RESSENTIS)[number]; suite: (typeof SUITES)[number]; revoir: string | null; mot: string | null; le: string };
export type Entretien = { id: string; candidatureId: string; type: 'rh' | 'technique'; debut: string; lieu: string; questions: string; retour: Retour | null };
const HEURE = 3_600_000;
const liste = async ({ rayon, autre }: ContexteModule) => {
  const noms = new Map((await autre('candidatures').lister<Candidature>('c-')).map((f) => [f.valeur.id, f.valeur]));
  return { entretiens: (await rayon.lister<Entretien>('e-')).flatMap((f) => { const c = noms.get(f.valeur.candidatureId); return c ? [{ ...f.valeur, version: f.version, entreprise: c.entreprise, poste: c.poste, etoffe: c.etoffe, finie: FINIES.includes(c.etape) }] : []; }).sort((a, b) => a.debut.localeCompare(b.debut)) };
};

export const entretiens: ModuleServeur = {
  id: 'entretiens', etat: 'ouvert', lit: ['candidatures'],
  nouvelles: async (c) => (await liste(c)).entretiens.filter((e) => !e.retour && !e.finie).flatMap((e) => {
    const dans = Date.parse(e.debut) - c.maintenant.getTime(), un = (cle: string, texte: string, urgent = false) => ({ cle: `${cle}:${e.id}:${e.debut}`, titre: e.entreprise, texte, urgent });
    for (const ecart of [-24 * HEURE, -65 * 60_000, 0, HEURE, 48 * HEURE]) c.revoir(Date.parse(e.debut) + ecart);
    if (dans <= 0) return dans < -HEURE && dans > -48 * HEURE ? [un('apres', 'Alors, cet entretien ? Trois touches suffisent.')] : [];
    return [e.questions ? un('questions', 'Vos questions sont prêtes. Répétez-les à voix haute.') : null, dans <= 65 * 60_000 ? un('heure', `Votre entretien commence bientôt. ${quandDit(e.debut, c.maintenant)}.`, true) : dans <= 24 * HEURE ? un('veille', `Votre entretien : ${quandDit(e.debut, c.maintenant)}.`) : null].filter((x) => x !== null);
  }),
  routes: {
    'GET ': liste,
    'PUT /retour': async ({ rayon, corps, maintenant }) => {
      const o = objet(corps()), f = await rayon.lire<Entretien>(`e-${String(o.id ?? '')}`);
      if (!f) return introuvable('Cet entretien n’existe plus.');
      const ressenti = RESSENTIS.find((x) => x === o.ressenti) ?? refuser('Dites comment ça s’est passé.'), suite = SUITES.find((x) => x === o.suite) ?? refuser('Dites s’ils ont donné une date.');
      const r = await rayon.ecrire<Entretien>(`e-${f.valeur.id}`, { ...f.valeur, retour: { ressenti, suite, revoir: ligne(o.revoir, 120) ?? null, mot: o.mot ? texteLong(o.mot, 2000) || null : null, le: maintenant.toISOString() } }, version(o.version));
      return { ...r.valeur, version: r.version };
    },
  },
  equipe: {
    'GET ': liste,
    'PUT ': async ({ rayon, autre, corps }) => {
      const o = objet(corps()), debut = typeof o.debut === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d(\.\d+)?)?Z$/.test(o.debut) && !Number.isNaN(Date.parse(o.debut)) ? new Date(o.debut).toISOString() : refuser('Indiquez le jour et l’heure.');
      const f = o.id ? await rayon.lire<Entretien>(`e-${String(o.id)}`) : undefined, candidatureId = f?.valeur.candidatureId ?? String(o.candidatureId ?? '');
      if (o.id && !f) return introuvable('Cet entretien n’existe plus.');
      if (!(await autre('candidatures').lire(`c-${candidatureId}`))) return introuvable('Choisissez la candidature.');
      const id = f?.valeur.id ?? nouvelIdentifiant();
      const r = await rayon.ecrire<Entretien>(`e-${id}`, { id, candidatureId, type: o.type === 'technique' ? 'technique' : 'rh', debut, lieu: ligne(o.lieu, 300) ?? '', questions: texteLong(o.questions ?? ''), retour: f?.valeur.retour ?? null }, f ? version(o.version) : 0);
      return { ...r.valeur, version: r.version };
    },
    'DELETE ': async ({ rayon, requete }) => { await rayon.supprimer(`e-${String(requete.id ?? '')}`); return {}; },
  },
};
