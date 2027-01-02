// La construction des Coulisses, la page des candidats : validation de sa configuration, et politique de sécurité fabriquée
// à partir d'elle. Fonctions pures, sans accès au disque. Le pendant de admin-construction.mjs.
import { politiqueMessagerie, remplacerPolitique as remplacer, verifierApiProduction, verifierCles, verifierCoffre, verifierOrigine } from './construction-commune.mjs';

/** Valide la configuration de production. Lève une erreur qui dit exactement quoi corriger. */
export function validerConfiguration(config) {
  verifierCles(config, ['api', 'coffre']);
  verifierOrigine(config, 'api'); verifierApiProduction(config.api); verifierCoffre(config.coffre);
  return config;
}
/** Ce que la page lit vraiment. Le coffre ne sert qu'à la politique : ses adresses, signées, viennent de l'API. */
export const configurationPubliee = ({ api }) => ({ api });
export const politiqueSecurite = ({ api, coffre }) => politiqueMessagerie({ api, coffre });
export const remplacerPolitique = (texteEntetes, config) => remplacer(texteEntetes, politiqueSecurite(config));
