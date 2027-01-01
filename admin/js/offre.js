// Face à l'offre. Claude lit l'offre comme un recruteur qui trie et rend une liste de demandes, chacune avec sa preuve dans le CV.
// Ici, on vérifie derrière lui : une demande qui n'est pas dans l'offre est écartée, une preuve qui n'est pas sur la page ne compte pas.
import { simple } from './page.js';

export const POIDS = { indispensable: 'Indispensable', souhaite: 'Souhaité', plus: 'Un plus' };
const ORDRE = Object.keys(POIDS), MAX = 14;

/** S'ajoute après les consignes de l'accompagnant, sans jamais y toucher. */
export const DEMANDE = `EN PLUS DU CV : LA LECTURE DE L’OFFRE
Après le code LaTeX, ajoute un seul bloc \`\`\`json, sous cette forme :
{"offre":[{"demande":"Coordonner des bénévoles","mots":"vous coordonnez les bénévoles","poids":"indispensable","preuve":"Coordination de douze bénévoles pendant trois campagnes","question":null}]}

Lis l’offre comme le recruteur qui va trier les candidatures.
- Garde de 5 à 12 vraies demandes : missions, compétences, outils, diplôme, langues, conditions (date, rythme, permis). Une seule idée par demande.
- Écarte la présentation de l’entreprise, les avantages et les formules toutes faites (« dynamique », « esprit d’équipe »), sauf si l’offre en fait un vrai critère.
- "demande" : en quelques mots simples.
- "mots" : le passage exact de l’offre, recopié tel quel.
- "poids" : "indispensable" si une candidature sans cela serait écartée, "souhaite" si c’est attendu, "plus" si l’offre le présente comme un atout.
- "preuve" : la phrase exacte du CV que tu rends, recopiée telle qu’elle se lit sur la page, sans commande LaTeX. Une preuve montre ce qui a été fait ou obtenu. Le mot seul, dans une liste d’outils, n’est pas une preuve. Si le CV n’en contient pas, écris null.
- "question" : seulement quand "preuve" est null, une question courte et précise à poser au candidat, en le vouvoyant, pour savoir s’il l’a déjà fait. Sinon null.
N’invente rien. Une demande sans preuve vaut mieux qu’une fausse preuve.`;

/** L'offre n'est pas encore imprimée chez nous : Claude la lit à sa source, ou le dit franchement. */
export const OFFRE_PAR_LIEN = (lien) => `L’OFFRE\nElle est ici : ${lien}\nOuvre ce lien et lis l’offre en entier avant de commencer. Si tu n’arrives pas à l’ouvrir, ne devine rien : dis-le-moi, et attends.`;

const texte = (v, max) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');
/** Trouve la lecture de l'offre dans tout ce que le candidat a collé. Rien de sûr : rien. */
export function lireAnalyse(colle) {
  const i = colle.search(/\{\s*"offre"\s*:\s*\[/); if (i < 0) return null;
  let prof = 0, chaine = false, fin = -1;
  for (let k = i; k < colle.length && fin < 0; k++) { const c = colle[k]; if (chaine) { if (c === '\\') k++; else if (c === '"') chaine = false; } else if (c === '"') chaine = true; else if (c === '{') prof++; else if (c === '}' && !--prof) fin = k + 1; }
  let o; try { o = JSON.parse(colle.slice(i, fin < 0 ? undefined : fin)); } catch { return null; }
  const l = (Array.isArray(o.offre) ? o.offre : []).flatMap((x) => { const demande = texte(x?.demande, 90), mots = texte(x?.mots, 300); return demande && mots ? [{ demande, mots, poids: ORDRE.find((p) => p === simple(String(x.poids ?? ''))) ?? 'souhaite', preuve: texte(x.preuve, 400) || null, question: texte(x.question, 240) || null }] : []; }).slice(0, MAX);
  return l.length ? l : null;
}

/** « Anglais : professionnel » tient en deux mots et prouve pourtant quelque chose ; « Outils : Excel », non. */
const NIVEAU = /^(?!\s*(?:outils?|logiciels?|comp[ée]tences?)\b)[^:]+:\s*\S/i;
const jetons = (t) => simple(t).split(/[^a-z0-9+#]+/).filter(Boolean);
/** Le passage `cherche` dans une suite de mots : à la suite, à un mot manquant près sur huit. Rend les positions. */
function trouver(cherche, suite) {
  const n = cherche.length; if (!n) return null;
  const permis = Math.floor(n / 8); let mieux = null;
  for (let d = 0; d < suite.length; d++) {
    if (suite[d] !== cherche[0] && (!permis || suite[d] !== cherche[1])) continue;
    const pos = []; let i = d, rates = 0;
    for (const c of cherche) { let k = i; while (k < suite.length && k < i + 3 && suite[k] !== c) k++; if (suite[k] === c) { pos.push(k); i = k + 1; } else if (++rates > permis) break; }
    if (rates <= permis && (!mieux || pos.length > mieux.length)) mieux = pos; if (mieux?.length === n) break;
  }
  return mieux;
}
/**
 * La lecture de Claude, contrôlée. `marques` : les mots de la page qui portent la preuve.
 * @returns {{ demande: string, mots: string, poids: string, preuve: string | null, question: string | null, marques: any[] }[]}
 */
export function verifier(analyse, offre, page) {
  const O = jetons(offre), P = page.mots.flatMap((m) => jetons(m.t).map((j) => [j, m])), suite = P.map(([j]) => j);
  return analyse.filter((x) => trouver(jetons(x.mots), O)).map((x) => {
    // Un mot seul n'est pas une preuve : il en faut au moins trois, trouvés sur la page elle-même.
    const q = x.preuve ? jetons(x.preuve) : [], pos = q.length >= 3 || (q.length === 2 && NIVEAU.test(x.preuve)) ? trouver(q, suite) : null;
    return { ...x, preuve: pos ? x.preuve : null, marques: pos ? [...new Set(pos.map((k) => P[k][1]))] : [], question: pos ? null : x.question ?? `Avez-vous déjà fait ceci : ${x.demande[0].toLocaleLowerCase('fr')}${x.demande.slice(1)} ? Où, et pour quel résultat ?` };
  }).sort((a, b) => ORDRE.indexOf(a.poids) - ORDRE.indexOf(b.poids));
}
/** La phrase du haut : ce qui manque d'indispensable passe avant tout le reste. */
export function bilan(l) {
  const sans = l.filter((x) => !x.preuve), graves = sans.filter((x) => x.poids === 'indispensable').length;
  if (!sans.length) return l.length > 1 ? `Les ${l.length} demandes ont leur preuve.` : 'La demande a sa preuve.';
  return graves ? `${graves > 1 ? `${graves} demandes indispensables sont` : 'Une demande indispensable est'} sans preuve.` : l.length - sans.length > 1 ? `${l.length - sans.length} demandes sur ${l.length} ont leur preuve.` : `${l.length - sans.length || 'Aucune'} demande sur ${l.length} a sa preuve.`;
}
/** Seulement la lecture, quand le CV est déjà fait. */
export const demanderLecture = (code, offre) => `Voici un CV en LaTeX et une offre. Ne change pas le CV et ne le redonne pas.\n\n${DEMANDE}\n\nLE CV\n${code}\n\nL’OFFRE\n${offre}`;
/** Ce que le candidat a vraiment fait, avec ses mots, repart vers Claude. */
export const completer = (code, offre, reponses) => `Voici mon CV en LaTeX, une offre, et ce que j’ai vraiment fait. Ajoute chaque élément à l’endroit juste, en une phrase qui montre l’action et le résultat. N’ajoute rien d’autre, ne change pas la mise en page, et redonne le code complet.\n\nCE QUE J’AI FAIT\n${reponses.map((r) => `- ${r.demande} : ${r.texte}`).join('\n')}\n\n${DEMANDE}\n\nMON CV\n${code}\n\nL’OFFRE\n${offre}`;
