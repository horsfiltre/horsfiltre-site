// Le premier écran : ce dont le candidat a besoin maintenant, et rien d'autre.
import type { ModuleServeur } from '../noyau.mts';

export const maintenant: ModuleServeur = {
  id: 'maintenant', etat: 'ouvert',
  routes: {
    'GET ': async ({ candidat, accompagnant }) => ({ moment: 'arrivee', prenom: candidat.prenom, recherche: candidat.recherche, accompagnant }),
  },
};
