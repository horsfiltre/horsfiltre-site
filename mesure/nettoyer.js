// Ce qui a le droit de partir. Une liste de ce qui est permis, et non de ce qui est interdit : une nouveauté de PostHog n'envoie rien de plus.
const PERMIS = new Set([
  'token', 'distinct_id', '$cookieless_mode', '$process_person_profile', '$raw_user_agent', '$host', '$timezone_offset', // exigées pour compter sans cookie
  '$pathname', '$current_url', '$prev_pageview_pathname', '$prev_pageview_duration', '$prev_pageview_max_scroll_percentage', '$prev_pageview_last_scroll_percentage', '$prev_pageview_max_content_percentage', '$pageview_id',
  '$referring_domain', '$browser', '$os', '$device_type', '$event_type', '$elements', '$elements_chain', '$el_text', '$external_click_url',
  '$lib', '$lib_version', '$insert_id', '$time', '$is_identified', '$config_defaults', '$ce_version',
]);
// En plus, avec accord : de quoi relier les pages d'une même personne et retrouver l'enregistrement.
const AVEC_ACCORD = new Set(['$device_id', '$session_id', '$window_id', '$session_recording_start_reason', '$recording_status', '$viewport_height', '$viewport_width', '$session_entry_pathname', '$session_entry_referring_domain',
  'utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', '$screen_height', '$screen_width', '$browser_version', '$os_version', '$heatmap_data', 'question', 'recherche', 'champ']);
const FAMILLES = /^\$(web_vitals_|dead_click_|exception_|session_entry_utm_)/;

export function nettoyer(evenement, accord = false) {
  if (!evenement) return null;
  const p = {};
  for (const [nom, valeur] of Object.entries(evenement.properties ?? {})) if (PERMIS.has(nom) || (accord && (AVEC_ACCORD.has(nom) || FAMILLES.test(nom)))) p[nom] = valeur;
  // L'adresse sans ses paramètres ni son ancre : un lien peut contenir un jeton, un nom, une adresse e-mail.
  if (typeof p.$current_url === 'string') p.$current_url = p.$current_url.split(/[?#]/)[0];
  if (typeof p.$external_click_url === 'string') p.$external_click_url = /^https?:/.test(p.$external_click_url) ? p.$external_click_url.split(/[?#]/)[0] : undefined;
  // Les zones touchées sont rangées par adresse de page : même nettoyage.
  if (p.$heatmap_data) p.$heatmap_data = Object.entries(p.$heatmap_data).reduce((r, [url, points]) => { const u = url.split(/[?#]/)[0]; r[u] = [...(r[u] ?? []), ...points]; return r; }, {});
  p.$geoip_disable = true;
  const { $set, $set_once, ...reste } = evenement;
  return { ...reste, properties: p };
}

/** L'enregistrement aussi contient l'adresse de la page : ses paramètres et son ancre sont retirés partout où ils apparaissent. */
export function nettoyerFilm(evenement, adresse) {
  const parametres = [adresse.search, adresse.hash].filter((x) => x.length > 1);
  if (!parametres.length) return evenement;
  const passer = (v) => {
    if (typeof v === 'string') return parametres.reduce((t, x) => t.replaceAll(x, ''), v);
    if (Array.isArray(v)) return v.map(passer);
    return v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, passer(x)])) : v;
  };
  return { ...evenement, properties: passer(evenement.properties) };
}
