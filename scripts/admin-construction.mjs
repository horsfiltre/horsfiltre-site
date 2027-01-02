// La construction de l'interface d'administration pour un environnement : validation de sa configuration et fabrication de la
// politique de sécurité qui va avec. Fonctions pures, sans accès au disque : elles se testent sans rien écrire.
//
// Pourquoi ce module existe : la politique de sécurité de l'administration (admin/_headers) ne laisse sortir le navigateur que vers
// les adresses de SON environnement. Changer la configuration sans changer cette politique la rend inutilisable ;
// la changer à la main, c'est un oubli en attente. Ici, elle est fabriquée à partir de la configuration.
import { politiqueMessagerie, remplacerPolitique as remplacer, verifierApiProduction, verifierCles, verifierCoffre, verifierOrigine } from './construction-commune.mjs';

export { INTERDITS_EN_PRODUCTION, interditsTrouves, versPosix } from './construction-commune.mjs';
export const ENVIRONNEMENTS = ['production', 'preprod'];

const CLES = ['api', 'cognito', 'clientId', 'emailsActifs'];
const IDENTIFIANT_CLIENT = /^[a-z0-9]{20,32}$/;
const PAGE_DE_CONNEXION = /\.auth\.[a-z0-9-]+\.amazoncognito\.com$/i;

/** Valide une configuration d'administration. Lève une erreur qui dit exactement quoi corriger. */
export function validerConfiguration(config, environnement) {
  if (!ENVIRONNEMENTS.includes(environnement)) throw new Error(`Environnement inconnu : « ${environnement} » (attendu : ${ENVIRONNEMENTS.join(' ou ')}).`);
  verifierCles(config, CLES, ['coffre']);

  for (const cle of ['api', 'cognito']) verifierOrigine(config, cle);
  if (!PAGE_DE_CONNEXION.test(new URL(config.cognito).hostname)) throw new Error(`« cognito » doit être une page de connexion Cognito (…auth.<région>.amazoncognito.com).`);
  if (typeof config.clientId !== 'string' || !IDENTIFIANT_CLIENT.test(config.clientId)) throw new Error('« clientId » doit être un identifiant de client Cognito (20 à 32 caractères, minuscules et chiffres).');
  if (typeof config.emailsActifs !== 'boolean') throw new Error('« emailsActifs » doit être true ou false.');
  if (environnement === 'production') { verifierApiProduction(config.api); if (/preprod/i.test(config.cognito)) throw new Error('En production, aucune adresse de préproduction.'); }
  // Le coffre des candidats n'existe pas dans la préproduction de la réservation : il n'est obligatoire qu'en production.
  if (environnement === 'production' || 'coffre' in config) verifierCoffre(config.coffre);
  return config;
}

/** La politique de sécurité de l'administration : l'API, la page de connexion, et ce que demande la messagerie. */
export const politiqueSecurite = (config) => politiqueMessagerie(config);

/** Remplace la politique générale d'un fichier _headers, et seulement elle. Les autres en-têtes restent ceux du fichier. */
export const remplacerPolitique = (texteEntetes, config) => remplacer(texteEntetes, politiqueSecurite(config));
