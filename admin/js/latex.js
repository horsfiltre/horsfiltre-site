// Lire un code LaTeX sans jamais le compiler : garder le code dans une réponse de Claude, expliquer une faute en français,
// réparer les fautes simples. C'est toujours le moteur, sur le serveur, qui décide si le CV passe. Le même fichier sert à l'équipe.
/** On peut coller toute la réponse de Claude : seul le CV est gardé. */
export const extraire = (s) => { const t = s.replace(/\r\n?/g, '\n'), a = t.indexOf('\\documentclass'), z = t.lastIndexOf('\\end{document}'); return (a < 0 ? t : t.slice(a, z > a ? z + 14 : undefined)).replace(/\n```[\s\S]*$/, '').trim(); };
const CASE = /\[(?:Prénom|Métier visé|Intitulé|Entreprise|Diplôme|École|Ville|Année|Mois|Mission|Outil|outil|Nom du projet|L’entreprise|Domaine|Qualité|Certification|Organisme|Engagement|Langue|niveau)[^\]\n]*\]/g;
const corpsDe = (c) => c.slice(Math.max(0, c.indexOf('\\begin{document}')));
/** Les cases du modèle qu'on a oublié de remplir. */
export const casesVides = (c) => [...corpsDe(c).replace(/(?<!\\)%.*$/gm, '').matchAll(CASE)].map((m) => m[0]);
const faute = (ligne, dit, repare) => ({ ligne, dit, ...(repare ? { repare } : {}) });
const accolades = (l) => (l.match(/(?<!\\)\{/g) ?? []).length - (l.match(/(?<!\\)\}/g) ?? []).length;
const sansNote = (l) => l.replace(/(?<!\\)%.*$/, '');

/** Un code coupé ou qui n'en est pas un : inutile de déranger le moteur. */
export function entier(c) {
  if (!c) return faute(null, 'Rien n’a été collé.');
  if (!c.includes('\\documentclass')) return faute(null, 'Ce texte n’est pas un CV en LaTeX. Recopiez la réponse de Claude, celle qui commence par \\documentclass.');
  if (!c.includes('\\begin{document}') || !c.includes('\\end{document}')) return faute(null, 'La fin manque. Recopiez toute la réponse de Claude, jusqu’à la dernière ligne.');
  return null;
}
/** LaTeX ne dit rien ici, et pourtant la fin de la phrase disparaît : « 30 % de ventes » devient « 30 ». */
export function pourcents(c) {
  const L = c.split('\n'), d = L.findIndex((l) => l.includes('\\begin{document}'));
  for (let i = d + 1; i < L.length; i++) {
    const p = L[i].match(/\d[\s\u202f\u00a0~]*%(?=[\s\S]*\S)/);
    if (!p || /(?<!\\)%/.test(L[i].slice(0, p.index))) continue;
    const M = [...L]; M[i] = L[i].replace(/(\d[\s\u202f\u00a0~]*)%/g, '$1\\%');
    return faute(i + 1, 'Le signe % effaçait la fin de la phrase.', M.join('\n'));
  }
  return null;
}
/** Le moteur a refusé : on cherche la vraie ligne, celle d'un oubli, pas celle où LaTeX s'en est aperçu. */
export function expliquer(c, r = {}) {
  const L = c.split('\n'), N = L.map(sansNote), d = L.findIndex((l) => l.includes('\\begin{document}')), avec = (i, x) => { const M = [...L]; M[i] = x; return M.join('\n'); };
  let bilan = 0; for (let i = d + 1; i < N.length; i++) bilan += accolades(N[i]);
  if (bilan) {
    const i = N.findIndex((l, k) => k > d && Math.sign(accolades(l)) === Math.sign(bilan));
    if (bilan < 0) return faute(i + 1, 'Il y a une accolade } de trop.', avec(i, L[i].replace(/\}(?=[^}]*$)/, '')));
    // « \textbf{Outils : Excel » : on referme après les deux-points, sinon toute la ligne passerait en gras.
    const apres = L[i].replace(/\\textbf\{([^{}]*?:)(?=\s)(?![^{}]*\})/, '\\textbf{$1}');
    return faute(i + 1, 'Il manque une accolade }.', avec(i, apres !== L[i] && accolades(sansNote(apres)) === 0 ? apres : `${L[i].trimEnd()}${'}'.repeat(accolades(N[i]))}`));
  }
  const ouverts = [];
  for (let i = d + 1; i < N.length; i++) {
    for (const [, sens, nom] of N[i].matchAll(/\\(begin|end)\{([^}]+)\}/g)) {
      if (sens === 'begin') { ouverts.push([nom, i]); continue; }
      const x = ouverts.pop();
      if (nom === 'document' && !x) break;
      if (!x) return faute(i + 1, `Le bloc « ${nom} » se ferme sans avoir été ouvert.`);
      if (x[0] !== nom) { // on referme avant la partie suivante, là où une liste s'arrête d'ordinaire
        const suite = N.findIndex((l, k) => k > x[1] && k < i && /\\section/.test(l)), j = suite < 0 ? i : suite;
        return faute(x[1] + 1, /itemize|enumerate/.test(x[0]) ? 'Une liste n’était pas refermée.' : `Le bloc « ${x[0]} » n’était pas refermé.`, avec(j, `\\end{${x[0]}}\n${L[j]}`));
      }
    }
    if (ouverts.some(([n]) => /tabular|array|align/.test(n))) continue;
    const nue = N[i].replace(/\\(?:href|url)(?:\[[^\]]*\])?\{[^}]*\}/g, ''), s = nue.match(/(?<!\\)[&#]/) ?? (nue.includes('$') ? null : nue.match(/(?<!\\)[_^]/));
    if (s) return faute(i + 1, `Le signe ${s[0]} doit être protégé.`, avec(i, L[i].replace(/(?<!\\)([&#_])(?![^{]*\}\{)/g, '\\$1').replace(/(?<!\\)\^/g, '\\textasciicircum{}')));
  }
  const n = Number.isInteger(r.ligne) && r.ligne > 0 && r.ligne <= L.length ? r.ligne : null, t = r.brut ?? '';
  if (r.dit) return faute(n, r.dit);
  const inconnue = n && /^Undefined control sequence/.test(t) ? L[n - 1].match(/\\[a-zA-Z]+/g)?.at(-1) : null;
  const dits = [[/^Undefined control sequence/, inconnue ? `La commande ${inconnue}, ou une autre sur cette ligne, n’existe pas.` : 'Une commande n’existe pas.'], [/not defined|undefined/i, 'Cette ligne utilise quelque chose qui n’existe pas dans le modèle.'], [/Missing \$/, 'Un signe de cette ligne n’est permis que dans une formule.'], [/lonely \\item|missing \\item/i, 'Un point de liste est écrit en dehors d’une liste, ou une liste est vide.'], [/alignment tab/, 'Le signe & doit être protégé.'], [/Unicode character (.)/u, `Le signe « ${t.match(/Unicode character (.)/u)?.[1] ?? '?'} » n’existe pas dans cette police.`], [/There's no line here to end/, 'Un retour à la ligne \\\\ est posé dans le vide.'], [/(Illegal unit|Missing number)/, 'Une distance est mal écrite sur cette ligne.'], [/File ended|Emergency stop|Runaway|Paragraph ended/, 'Une accolade manque quelque part avant cette ligne.']];
  const types = { 'trop-long-a-compiler': 'Ce code tourne en rond : il ne finit jamais.', 'page-vide': 'La page est vide.', 'pdf-trop-lourd': 'Le PDF est trop lourd pour un CV.', 'pdf-refuse': 'Le PDF contient quelque chose d’inattendu.', arrete: 'Le moteur s’est arrêté sur ce code.' };
  return faute(n, types[r.type] ?? dits.find(([x]) => x.test(t))?.[1] ?? 'LaTeX ne comprend pas cette ligne.');
}
/** Ce que le candidat recolle dans Claude quand on ne sait pas réparer seul. */
export const pourClaude = (c, f, r = {}) => `Ce code LaTeX ne se compile pas.\n${f.ligne ? `Ligne ${f.ligne} : ` : ''}${f.dit}${r.brut ? `\nMessage de LaTeX : ${r.brut}` : ''}\n\nCorrige seulement cette erreur. Ne change ni le contenu, ni la mise en page. Redonne le code complet.\n\n${c}`;

/**
 * Fait le CV, et répare en chemin ce qui se répare sans risque. Chaque réparation est racontée, jamais cachée.
 * @param {string} brut @param {(code: string) => Promise<any>} moteur
 */
export async function faire(brut, moteur, reparer = true) {
  let code = extraire(brut); const faits = [];
  const coupe = entier(code); if (coupe) return { ok: false, code, faute: coupe, reparations: [], r: {} };
  const noter = (f) => { const a = code.split('\n'), b = f.repare.split('\n'); faits.push({ ligne: f.ligne, dit: f.dit, avant: a[f.ligne - 1].trim(), apres: b[f.ligne - 1].trim() }); code = f.repare; };
  if (reparer) for (let i = 0, f; i < 30 && (f = pourcents(code)); i++) noter(f);
  for (let essai = 0; ; essai++) {
    const r = await moteur(code);
    if (r.ok) return { ok: true, code, reparations: faits, ...r };
    const f = expliquer(code, r);
    if (!reparer || !f.repare || f.repare === code || essai >= 5) return { ok: false, code, faute: f, reparations: faits, r };
    noter(f);
  }
}
