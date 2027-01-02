// Ce qui a le droit d'entrer dans le moteur : une liste de ce qui est permis, jamais une liste d'interdits.
// Le texte compilé est celui que ce filtre a lu, commentaires retirés : rien ne peut se cacher entre les deux.
const mots = (s) => new Set(s.trim().split(/\s+/));
export const COMMANDES = mots(`documentclass usepackage geometry definecolor titleformat titlespacing titlerule newcommand
 begin end item section subsection textbf textit emph underline textsc texttt textrm textsf textmd textup textnormal textsuperscript textsubscript
 bfseries itshape scshape ttfamily sffamily rmfamily mdseries upshape normalfont tiny scriptsize footnotesize small normalsize large Large LARGE huge Huge
 color textcolor customblue href url faIcon hfill hspace vspace smallskip medskip bigskip quad qquad enspace thinspace par newline linebreak pagebreak newpage clearpage noindent centering raggedright raggedleft
 textwidth linewidth paperwidth textheight baselineskip parskip parindent itemsep topsep parsep partopsep tabcolsep arraystretch fill stretch hrule hrulefill dotfill rule strut mbox
 pagestyle thispagestyle setlength setlist renewcommand labelitemi labelitemii
 textbullet textendash textemdash textbar textbackslash textasciitilde textasciicircum textgreater textless textdegree textquoteright textquoteleft textquotedblleft textquotedblright textquotesingle textrightarrow textperiodcentered texttrademark textregistered textcopyright texteuro guillemotleft guillemotright og fg ldots dots slash
 bullet cdot circ times rightarrow leftarrow Rightarrow leftrightarrow to approx sim pm geq leq ge le star diamond
 i j ae AE oe OE ss o O aa AA c H k v u r d b L l S P today textls hline cline toprule midrule bottomrule tabularnewline multicolumn ignorespaces`);
const SIGNES = new Set([...'\\&%#_${},;:!/- \n\'`^"~=.@']);
const PAQUETS = mots('geometry enumitem titlesec parskip xcolor fontawesome5 hyperref graphicx fancyhdr mdframed tikz fontenc inputenc babel lmodern microtype array tabularx multicol ragged2e textcomp cmap booktabs');
const MILIEUX = mots('document center flushleft flushright itemize enumerate description minipage tabular tabularx multicols');
/* les options du document arrivent aussi aux extensions, hyperref compris : seules celles de la mise en page portent une valeur */
const CLASSE = /^\s*(?:[hv]?margin|top|bottom|left|right|inner|outer|textwidth|textheight|paper)\s*=/;
const LIENS = /^(?:https?:\/\/[^\s\\{}<>"'`^]+|mailto:[^\s\\{}<>"'`^]+|tel:[+\d ().-]+)$/i;
export const LIMITES = { octets: 60_000, lignes: 2_000, commandes: 15, profondeur: 30, ligne: 4_000 };
const refus = (ligne, dit, quoi) => ({ ok: false, type: 'refus', ligne, dit, brut: quoi });

export const filtrer = (brut) => {
  if (typeof brut !== 'string') return refus(null, 'Le code est vide.', 'type');
  if (Buffer.byteLength(brut) > LIMITES.octets) return refus(null, 'Ce code est trop long pour un CV.', 'taille');
  if (!brut.isWellFormed()) return refus(null, 'Ce texte est abîmé. Copiez-le de nouveau.', 'unicode');
  let code = brut.replace(/\r\n?/g, '\n').replace(/^\uFEFF/, '');
  const ou = (i) => code.slice(0, i).split('\n').length;
  const ctl = code.search(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u2069\ufeff\ufff0-\uffff]/u);
  if (ctl >= 0) return refus(ou(ctl), 'Cette ligne contient un caractère invisible.', 'caractère invisible');
  // les commentaires partent, les numéros de ligne restent
  code = code.split('\n').map((l) => { for (let i = 0; i < l.length; i++) { if (l[i] === '\\') { i++; continue; } if (l[i] === '%') return l.slice(0, i); } return l; }).join('\n');
  const L = code.split('\n'); if (L.length > LIMITES.lignes) return refus(null, 'Ce code est trop long pour un CV.', 'lignes');
  const longue = L.findIndex((l) => l.length > LIMITES.ligne); if (longue >= 0) return refus(longue + 1, 'Cette ligne est trop longue.', 'ligne');
  const cc = code.indexOf('^^'); if (cc >= 0) return refus(ou(cc), 'L’écriture ^^ n’est pas permise.', '^^');
  if (!/^\s*\\documentclass(?:\[[\w ,.=]*\])?\{article\}/.test(code)) return refus(1, 'Le CV doit partir du modèle d’Ilyas.', '\\documentclass');
  const debut = code.indexOf('\\begin{document}'), fin = code.indexOf('\\end{document}');
  if (debut < 0 || fin < debut || code.slice(fin + 14).trim() || code.indexOf('\\begin{document}', debut + 1) >= 0) return refus(null, 'La fin du code manque. Recopiez toute la réponse de Claude.', 'document');

  const miennes = new Set(); let prof = 0, classe = 0;
  const arg = (i) => { while (code[i] === ' ' || code[i] === '\n') i++; const m = /^\{([^{}\\]*)\}/.exec(code.slice(i, i + 2_100)); return m ? m[1] : null; };
  const passer = (i) => { while (code[i] === ' ') i++; if (code[i] !== '[') return i; const f = code.indexOf(']', i); return f < 0 ? i : f + 1; };
  for (let i = 0; i < code.length; i++) {
    const x = code[i];
    if (x === '{') { if (++prof > LIMITES.profondeur) return refus(ou(i), 'Trop d’accolades imbriquées.', 'profondeur'); continue; }
    if (x === '}') { if (--prof < 0) return refus(ou(i), 'Il y a une accolade } de trop.', 'Extra }'); continue; }
    if (x !== '\\') continue;
    const m = /^\\([a-zA-Z]+)(\*?)/.exec(code.slice(i, i + 80));
    if (!m) { if (!SIGNES.has(code[i + 1])) return refus(ou(i), `La commande \\${code[i + 1] ?? ''} n’est pas permise.`, `\\${code[i + 1] ?? ''}`); i++; continue; }
    const n = m[1], apres = i + m[0].length;
    if (/^@/.test(code.slice(apres, apres + 1))) return refus(ou(i), 'Le signe @ collé à une commande n’est pas permis.', `\\${n}@`);
    if (!COMMANDES.has(n) && !miennes.has(n)) return refus(ou(i), `La commande \\${n} n’est pas permise dans un CV.`, `\\${n}`);
    if (n === 'begin' || n === 'end') { const e = arg(apres); if (e === null || !MILIEUX.has(e.replace(/\*$/, ''))) return refus(ou(i), `Le bloc « ${e ?? '?'} » n’est pas permis dans un CV.`, `\\${n}{${e ?? '?'}}`); }
    else if (n === 'usepackage' || n === 'documentclass') {
      if (i > debut) return refus(ou(i), `\\${n} se place avant le début du CV.`, `\\${n}`);
      const o = /^\s*\[([^\]]*)\]/.exec(code.slice(apres)), q = arg(passer(apres));
      if (o && !/^[\w\s,.=+-]*$/.test(o[1])) return refus(ou(i), 'Une option de cette extension n’est pas permise.', o[1].slice(0, 60));
      if (n === 'documentclass' && (classe++ || (o?.[1] ?? '').split(',').some((x) => x.includes('=') && !CLASSE.test(x)))) return refus(ou(i), 'Une option du document n’est pas permise.', (o?.[1] ?? n).slice(0, 60));
      if (n === 'usepackage' && (q === null || q.split(',').some((p) => !PAQUETS.has(p.trim())))) return refus(ou(i), `L’extension « ${q ?? '?'} » n’est pas permise dans un CV.`, `\\usepackage{${q ?? '?'}}`);
      if (n === 'usepackage' && o && /hyperref/.test(q) && !/^\s*(?:hidelinks|unicode|colorlinks(?:=(?:true|false))?|[a-z]+color=\w+)(?:\s*,\s*(?:hidelinks|unicode|colorlinks(?:=(?:true|false))?|[a-z]+color=\w+))*\s*$/.test(o[1])) return refus(ou(i), 'Une option des liens n’est pas permise.', o[1].slice(0, 60));
    } else if (n === 'href' || n === 'url') {
      const j = passer(apres); if (j !== apres && /\[/.test(code.slice(apres, j))) return refus(ou(i), 'Ce lien a une option qui n’est pas permise.', `\\${n}[`);
      const u = arg(apres); if (u === null || !LIENS.test(u.trim())) return refus(ou(i), 'Ce lien doit commencer par https://, mailto: ou tel:.', `\\${n}{${(u ?? '?').slice(0, 60)}}`);
    } else if (n === 'faIcon') { const f = arg(passer(apres)); if (f === null || !/^[a-z0-9-]{1,40}$/.test(f)) return refus(ou(i), 'Cette icône n’est pas valide.', '\\faIcon'); }
    else if (n === 'newcommand' || n === 'renewcommand') {
      const d = /^\s*(?:\{\s*\\([a-zA-Z]+)\s*\}|\\([a-zA-Z]+))\s*(?:\[([1-9])\])?\s*(?=\{)/.exec(code.slice(apres, apres + 200)), q = d && (d[1] ?? d[2]);
      if (!d || i > debut) return refus(ou(i), 'Cette définition n’est pas permise.', `\\${n}`);
      if (n === 'renewcommand') { if (!/^(?:labelitemi|labelitemii|arraystretch)$/.test(q)) return refus(ou(i), `On ne peut pas redéfinir \\${q}.`, `\\${q}`); }
      else { if (COMMANDES.has(q) || miennes.has(q) || miennes.size >= LIMITES.commandes) return refus(ou(i), `On ne peut pas définir \\${q}.`, `\\${q}`); }
      // le corps ne voit que les commandes déjà connues : aucune boucle possible
      let j = apres + d[0].length, p = 0; const k = j; do { if (code[j] === '\\') j++; else if (code[j] === '{') p++; else if (code[j] === '}') p--; j++; } while (p && j < code.length);
      const corps = code.slice(k, j); if (n === 'newcommand' && new RegExp(`\\\\${q}(?![a-zA-Z])`).test(corps)) return refus(ou(i), `\\${q} s’appelle elle-même.`, `\\${q}`);
      for (const c of corps.matchAll(/\\([a-zA-Z]+)/g)) if (!COMMANDES.has(c[1]) && !miennes.has(c[1])) return refus(ou(i), `La commande \\${c[1]} n’est pas permise dans un CV.`, `\\${c[1]}`);
      if (/\\(?:newcommand|renewcommand|usepackage|documentclass|begin\s*\{\s*document|end\s*\{\s*document)/.test(corps)) return refus(ou(i), 'Cette définition n’est pas permise.', `\\${q}`);
      if (n === 'newcommand') miennes.add(q);
      i += m[0].length - 1 + d[0].length; continue;
    }
    i += m[0].length - 1;
  }
  if (prof) return refus(null, 'Il manque une accolade }.', 'Missing }');
  return { ok: true, code: adapter(nommer(code, miennes)) };
};

/* Une commande définie par le CV pourrait porter le nom qu'une extension attend (\pgfsysdriver choisit un fichier à lire, par exemple).
   Chacune reçoit donc un préfixe qu'aucune extension n'utilise : elle ne peut plus en remplacer une. L'équipe et le candidat ne le voient pas. */
const PREFIXE = 'hfcv';
const nommer = (c, miennes) => (miennes.size ? c.replace(/\\(?:([a-zA-Z]+)|[\s\S])/g, (m, n) => (n && miennes.has(n) ? `\\${PREFIXE}${n}` : m)) : c);
export const rendreNoms = (s) => s.replaceAll(`\\${PREFIXE}`, '\\');

/* des signes courants que la police du modèle ne connaît pas : on les écrit autrement, sans toucher aux numéros de ligne */
const ECRIRE = { '\u202f': '~', '\u00a0': '~', '\u2009': '~', '\u2011': '-', '\u2212': '-', '≥': '$\\geq$', '≤': '$\\leq$', '≈': '$\\approx$', '±': '$\\pm$', '×': '$\\times$', '→': '$\\rightarrow$', '←': '$\\leftarrow$', '●': '\\textbullet{}', '▪': '\\textbullet{}', '•': '\\textbullet{}' };
/* OT1, l'encodage du modèle, dessine « é » en deux signes : un accent, puis un e. À l'œil, rien ne se voit ; mais un logiciel qui lit le CV
   trouve « Exp´eriences », et aucun mot accentué n'y est retrouvé. On prend donc la vraie lettre dans la même famille (Latin Modern) :
   même dessin, même largeur, et le texte du PDF redevient du français. Ajouté après le filtre, sur la ligne de \\begin{document}. */
const LETTRES = (() => {
  const P = [["'", {a:225,e:233,i:237,o:243,u:250,y:253,A:193,E:201,I:205,O:211,U:218,c:162,n:171,s:177}], ['`', {a:224,e:232,i:236,o:242,u:249,A:192,E:200,I:204,O:210,U:217}], ['^', {a:226,e:234,i:238,o:244,u:251,A:194,E:202,I:206,O:212,U:219}], ['"', {a:228,e:235,i:239,o:246,u:252,y:184,A:196,E:203,I:207,O:214,U:220,Y:152}], ['~', {a:227,n:241,o:245,A:195,N:209,O:213}], ['c', {c:231,C:199}], ['v', {c:163,s:178,z:186,S:146,Z:154}]];
  return '\\makeatletter\\def\\hfcmr{cmr}\\def\\hfcmss{cmss}\\def\\hfcmtt{cmtt}\\def\\hfac#1{{\\edef\\hfam{\\ifx\\f@family\\hfcmr lmr\\else\\ifx\\f@family\\hfcmss lmss\\else\\ifx\\f@family\\hfcmtt lmtt\\else\\f@family\\fi\\fi\\fi}\\fontencoding{T1}\\fontfamily{\\hfam}\\selectfont\\char#1 }}'
    + P.flatMap(([a, l]) => Object.entries(l).flatMap(([x, n]) => [x, ...(x === 'i' ? ['\\i'] : [])].map((y) => `\\DeclareTextCompositeCommand{\\${a}}{OT1}{${y}}{\\hfac{${n}}}`))).join('') + '\\makeatother';
})();
const adapter = (c) => {
  const t1 = /\\usepackage\s*\[[^\]]*T1[^\]]*\]\s*\{fontenc\}/.test(c), babel = /\{babel\}/.test(c);
  const d = c.replace(/[\u202f\u00a0\u2009\u2011\u2212≥≤≈±×→←●▪•]/g, (x) => ECRIRE[x]);
  return t1 ? d : (babel ? d : d.replace(/«~?/g, '\\hfac{19}~').replace(/~?»/g, '~\\hfac{20}')).replace('\\begin{document}', () => LETTRES + '\\begin{document}');
};
