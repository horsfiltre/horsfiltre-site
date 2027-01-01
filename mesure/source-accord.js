// La mesure AVEC accord (ADR-0012) : un cookie reconnaît la personne, et sa visite est enregistrée. Ce fichier n'est chargé qu'après un « D'accord ».
// Ce qui est tapé n'est jamais enregistré, ni les textes qui reprennent ses informations.
import posthog from 'posthog-js/dist/module.slim.no-external';
import { AnalyticsExtensions, ErrorTrackingExtensions, SessionReplayExtensions } from 'posthog-js/dist/extension-bundles';
import 'posthog-js/dist/posthog-recorder';
import 'posthog-js/dist/web-vitals';
import 'posthog-js/dist/dead-clicks-autocapture';
import 'posthog-js/dist/exception-autocapture';
import { nettoyer, nettoyerFilm } from './nettoyer.js';
import { COMMUN } from './reglages.js';

/** `deja` : la page vient d'être comptée par l'autre mode, on ne la compte pas deux fois. */
window.HFposthogAccord = (cle, actif, deja) => {
  posthog.init(cle, {
    ...COMMUN, capture_pageview: !deja, persistence: 'cookie', cookie_expiration: 180, cross_subdomain_cookie: false, person_profiles: 'identified_only', disable_session_recording: false,
    advanced_disable_flags: false, advanced_disable_feature_flags: true, // l'enregistrement a besoin des réglages du projet
    extensionClasses: { ...AnalyticsExtensions, ...ErrorTrackingExtensions, ...SessionReplayExtensions },
    // Avec accord seulement : zones touchées, touches sans effet, vitesse ressentie, erreurs, et la campagne qui a amené la personne.
    capture_heatmaps: true, capture_dead_clicks: true, capture_performance: { web_vitals: true, network_timing: false }, capture_exceptions: true, save_campaign_params: true,
    session_recording: { maskAllInputs: true, maskTextSelector: '[data-recap], .err-summary, [data-barre-quand], .ph-mask', blockSelector: '#turnstile, .ph-no-capture', recordCrossOriginIframes: false, captureCanvas: { recordCanvas: false } },
    before_send: (e) => (!actif() ? null : e?.event === '$snapshot' ? nettoyerFilm(e, location) : nettoyer(e, true)),
  });
  return {
    signaler: (nom, options, details) => posthog.capture(nom, details ?? {}, options),
    /** Retrait de l'accord : plus d'enregistrement, et le cookie disparaît. */
    effacer() {
      posthog.stopSessionRecording(); posthog.reset(true);
      posthog.set_config({ disable_persistence: true }); // sans cela, PostHog réécrit son cookie juste après
      for (const c of document.cookie.split(';')) { const n = c.split('=')[0].trim(); if (/^ph_/.test(n)) document.cookie = `${n}=; path=/; max-age=0`; }
      for (const s of [localStorage, sessionStorage]) for (const k of Object.keys(s)) if (/^ph_/.test(k)) s.removeItem(k);
    },
  };
};
