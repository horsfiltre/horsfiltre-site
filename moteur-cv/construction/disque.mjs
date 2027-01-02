// Le disque imaginaire du moteur : un seul bloc d'octets, et la liste qui dit où commence chaque fichier. Mêmes fichiers, mêmes octets.

/** La liste des fichiers permis : un dossier fini par « / », puis ses fichiers sur des lignes décalées. */
export const lireListe = (texte) => {
  const tous = []; let d = '';
  for (const l of texte.split('\n')) { if (!l.trim() || l.startsWith('#')) continue; if (!l.startsWith(' ')) { d = l.trim(); if (!d.endsWith('/')) throw new Error(`fichiers.txt : ${l}`); } else tous.push(...l.trim().split(/\s+/).map((f) => d + f)); }
  if (new Set(tous).size !== tous.length || tous.some((c) => /(?:^|\/)\.\.?(?:\/|$)/.test(c))) throw new Error('fichiers.txt : un nom en double ou interdit');
  return tous;
};

/** Nos réglages d'abord, puis ceux de TeX Live sans les lignes que nous remplaçons : aucun chemin hors du disque, aucun programme. */
export const composerCnf = (notre, texlive) => notre + texlive.replace(/^\s*(?:TEXMF\w*|openin_any|openout_any|shell_escape|VARTEXFONTS|max_print_line|TEXINPUTS\.pdflatex|TEXFORMATS)\s*=.*(?:\n(?<=\\\n).*)*\n/gm, '');

/* Les polices EC n'existent ici qu'en mesures : on les dessine avec Latin Modern, leur jumelle. */
const JUMELLES = { rm: 'r', ti: 'ri', bx: 'bx', bi: 'bxi', sl: 'ro', ss: 'ss', sx: 'ssbx', si: 'sso', tt: 'tt', it: 'tti', cc: 'csc', xc: 'csc', rb: 'bx', st: 'tt', vt: 'tt', so: 'ssbxo', bl: 'bxi' };
const TAILLES = '0500 0600 0700 0800 0900 1000 1095 1200 1440 1728 2074 2488 2986 3583'.split(' ');
/** La carte des polices : une ligne n'y entre que si tous les fichiers qu'elle demande sont sur le disque. */
export const composerCarte = (cartes, fichiers) => {
  const la = new Set([...fichiers.keys()].map((c) => c.split('/').pop())), lignes = new Map();
  for (const l of cartes.join('\n').split('\n')) {
    const voulus = [...l.matchAll(/<<?\[?([\w.-]+)/g)].map((m) => m[1]), nom = l.split(/\s/)[0];
    if (!nom || nom.startsWith('%') || !voulus.length || !voulus.every((f) => la.has(f))) continue;
    if (lignes.has(nom) && lignes.get(nom) !== l.trim()) throw new Error(`police ${nom} décrite deux fois`);
    lignes.set(nom, l.trim());
  }
  for (const [ec, lm] of Object.entries(JUMELLES)) for (const t of TAILLES) for (const [a, b] of [['ec', 'ec-lm'], ['tc', 'ts1-lm']]) {
    const modele = lignes.get(`${b}${lm}10`); if (modele && la.has(`${a}${ec}${t}.tfm`)) lignes.set(`${a}${ec}${t}`, `${a}${ec}${t} ${modele.split(/\s+/).slice(1).join(' ')}`);
  }
  return Buffer.from([...lignes.values()].sort().join('\n') + '\n', 'latin1');
};

/** L'index que pdfTeX consulte à la place du disque (ls-R) : ce qui n'y est pas n'existe pas pour lui. */
const annuaire = (chemins) => {
  const D = new Map(), mettre = (d, f) => { if (!D.has(d)) D.set(d, new Set()); D.get(d).add(f); };
  for (const c of chemins) { const p = c.split('/'); for (let k = p.length; k > 0; k--) mettre(k > 1 ? `./${p.slice(0, k - 1).join('/')}` : '.', p[k - 1]); }
  return Buffer.from('% ls-R -- maintained by MakeTeXls-R; do not change unnecessarily.\n\n' + [...D].sort(([a], [b]) => (a < b ? -1 : 1)).map(([d, s]) => `${d}:\n${[...s].sort().join('\n')}\n`).join('\n'));
};

/** `tete` : des fichiers à un endroit précis. `fichiers` : chemin dans TeX → contenu, rangés par ordre de nom. */
export const composerDisque = (tete, fichiers) => {
  const chemins = [...fichiers.keys()].sort(), tous = [...tete, ...chemins.map((c) => [`/tex/texmf/${c}`, fichiers.get(c)]), ['/tex/texmf/ls-R', annuaire(chemins)]], index = []; let n = 0;
  for (const [c, b] of tous) { const o = Buffer.from(b); index.push([c, n, o.length]); n += o.length; }
  const blob = new SharedArrayBuffer(n), octets = new Uint8Array(blob); tous.forEach(([, b], i) => octets.set(Buffer.from(b), index[i][1]));
  return { index, blob };
};
