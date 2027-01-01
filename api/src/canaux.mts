// D'où viennent les visiteurs, en clair (ADR-0015). PostHog donne un nom de domaine (« l.instagram.com ») ou, avec accord, l'étiquette du
// lien (« tiktok »). On en fait un nom que l'on comprend, et une famille : un réseau, une IA, un moteur de recherche.
export type Famille = 'ia' | 'reseau' | 'moteur' | 'direct' | 'site';
type Regle = [RegExp, string, Famille];

// L'ordre compte : Gemini vit chez Google, Copilot chez Microsoft, et ce sont des IA avant d'être des moteurs.
const REGLES: Regle[] = [
  [/chatgpt|openai/, 'ChatGPT', 'ia'], [/perplexity/, 'Perplexity', 'ia'], [/gemini|bard\.google/, 'Gemini', 'ia'], [/copilot/, 'Copilot', 'ia'],
  [/(^|\.)claude(\.|$)|anthropic/, 'Claude', 'ia'], [/mistral/, 'Le Chat', 'ia'], [/deepseek/, 'DeepSeek', 'ia'], [/(^|\.)grok(\.|$)/, 'Grok', 'ia'], [/(^|\.)meta\.ai$/, 'Meta AI', 'ia'],
  [/tiktok/, 'TikTok', 'reseau'], [/instagram|^ig$/, 'Instagram', 'reseau'], [/linkedin|(^|\.)lnkd\.in$/, 'LinkedIn', 'reseau'], [/facebook|^fb$|(^|\.)fb\.(com|me)$|messenger/, 'Facebook', 'reseau'],
  [/twitter|^x$|(^|\.)x\.com$|^t\.co$/, 'X', 'reseau'], [/whatsapp|(^|\.)wa\.me$/, 'WhatsApp', 'reseau'], [/youtube|(^|\.)youtu\.be$/, 'YouTube', 'reseau'], [/snapchat/, 'Snapchat', 'reseau'],
  [/threads/, 'Threads', 'reseau'], [/reddit/, 'Reddit', 'reseau'], [/discord/, 'Discord', 'reseau'], [/telegram|^t\.me$/, 'Telegram', 'reseau'], [/pinterest/, 'Pinterest', 'reseau'],
  [/(^|\.)google\./, 'Google', 'moteur'], [/^google$|googlequicksearchbox/, 'Google', 'moteur'], [/(^|\.)bing\.|^bing$/, 'Bing', 'moteur'], [/qwant/, 'Qwant', 'moteur'], [/ecosia/, 'Ecosia', 'moteur'], [/duckduckgo/, 'DuckDuckGo', 'moteur'], [/yahoo/, 'Yahoo', 'moteur'],
];

export function canalDe(brut: string): { nom: string; famille: Famille } {
  const x = brut.trim().toLowerCase().replace(/^www\./, '');
  if (!x || x === '$direct') return { nom: 'Lien direct', famille: 'direct' };
  const r = REGLES.find(([motif]) => motif.test(x));
  return r ? { nom: r[1], famille: r[2] } : { nom: x.slice(0, 60), famille: 'site' };
}
