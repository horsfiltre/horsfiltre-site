// La mesure sans accord (ADR-0012), construite par `npm run construire:mesure` dans public/assets/js/posthog.js.
// Sans cookie, sans rien écrire dans le navigateur, sans enregistrement d'écran, sans identité.
import posthog from 'posthog-js/dist/module.slim.no-external';
import { AnalyticsExtensions } from 'posthog-js/dist/extension-bundles';
import { nettoyer } from './nettoyer.js';
import { COMMUN } from './reglages.js';

/** `cle` : la clé de projet, publique par nature (elle ne permet que d'envoyer). `actif` : faux dès que la personne refuse ou passe à l'autre mode. */
window.HFposthog = (cle, actif) => {
  posthog.init(cle, {
    ...COMMUN, cookieless_mode: 'always', person_profiles: 'never', disable_session_recording: true,
    extensionClasses: { autocapture: AnalyticsExtensions.autocapture },
    before_send: (e) => (actif() ? nettoyer(e) : null),
  });
  return { signaler: (nom, options) => posthog.capture(nom, {}, options) };
};
