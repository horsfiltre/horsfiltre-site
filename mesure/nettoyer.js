// Ce qui a le droit de partir. Une liste de ce qui est permis, et non de ce qui est interdit : une nouveauté de PostHog n'envoie rien de plus.
const PERMIS = new Set([
  'token', 'distinct_id', '$cookieless_mode', '$process_person_profile', '$raw_user_agent', '$host', '$timezone_offset', // exigées pour compter sans cookie
  '$pathname', '$current_url', '$prev_pageview_pathname', '$prev_pageview_duration', '$prev_pageview_max_scroll_percentage', '$prev_pageview_last_scroll_percentage', '$prev_pageview_max_content_percentage', '$pageview_id',
  '$referring_domain', '$browser', '$os', '$device_type', '$event_type', '$elements', '$elements_chain', '$el_text', '$external_click_url',
  '$lib', '$lib_version', '$insert_id', '$time', '$is_identified', '$config_defaults', '$ce_version',
]);
// En plus, avec accord : de quoi relier les pages d'une même personne et retrouver l'enregistrement.
const AVEC_ACCORD = new Set(['$device_id', '$session_id', '$window_id', '$session_recording_start_reason', '$recording_status', '$viewport_height', '$viewport_width', '$session_entry_pathname', '$session_entry_referring_domain']);

export function nettoyer(evenement, accord = false) {
  if (!evenement) return null;
  const p = {};
  for (const [nom, valeur] of Object.entries(evenement.properties ?? {})) if (PERMIS.has(nom) || (accord && AVEC_ACCORD.has(nom))) p[nom] = valeur;
  // L'adresse sans ses paramètres ni son ancre : un lien peut contenir un jeton, un nom, une adresse e-mail.
  if (typeof p.$current_url === 'string') p.$current_url = p.$current_url.split(/[?#]/)[0];
  if (typeof p.$external_click_url === 'string') p.$external_click_url = /^https?:/.test(p.$external_click_url) ? p.$external_click_url.split(/[?#]/)[0] : undefined;
  p.$geoip_disable = true;
  const { $set, $set_once, ...reste } = evenement;
  return { ...reste, properties: p };
}
