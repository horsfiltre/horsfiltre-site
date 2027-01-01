// Les réglages de PostHog, communs aux deux modes. Tout ce qui n'est pas utile est éteint ici.
export const COMMUN = {
  api_host: 'https://eu.i.posthog.com', ui_host: 'https://eu.posthog.com', defaults: '2026-05-30',
  autocapture: { dom_event_allowlist: ['click', 'submit'], element_allowlist: ['a', 'button'], css_selector_ignorelist: ['.ph-no-capture', '[data-recap]', '.accord'], capture_copied_text: false },
  rageclick: true, capture_pageview: true, capture_pageleave: true, capture_heatmaps: false, capture_dead_clicks: false, capture_performance: false, capture_exceptions: false,
  disable_surveys: true, disable_external_dependency_loading: true, advanced_disable_flags: true,
  save_campaign_params: false, mask_personal_data_properties: true, respect_dnt: true,
};
