// « Qui vous appelle ? » : tout arrive en une seule lecture. Pendant l'appel, plus rien n'est à attendre, même sans réseau.
import type { ModuleServeur } from '../noyau.mts';
import type { Candidature, Documents, Etape } from './candidatures.mts';

/** Les entreprises les plus susceptibles d'appeler d'abord. Une candidature signée ou refusée reste trouvable, en bas. */
const ORDRE: Record<Etape, number> = { entretien: 0, proposition: 0, relancee: 1, envoyee: 1, signee: 2, refusee: 2 };

export const appel: ModuleServeur = {
  id: 'appel', etat: 'ouvert', lit: ['candidatures'],
  routes: {
    'GET ': async ({ autre }) => {
      const r = autre('candidatures'), [liste, documents] = await Promise.all([r.lister<Candidature>('c-'), r.lister<Documents>('d-')]);
      const par = new Map(documents.map((d) => [d.cle.slice(2), d.valeur]));
      return { candidatures: liste.map(({ valeur: { id, entreprise, poste, lien, etape, bougeLe, etoffe } }) => { const { patch, cv, lettre } = par.get(id) ?? {}; return { id, entreprise, poste, lien, etape, bougeLe, etoffe, documents: { patch, cv, lettre } }; })
        .sort((a, b) => ORDRE[a.etape] - ORDRE[b.etape] || b.bougeLe.localeCompare(a.bougeLe)) };
    },
  },
};
