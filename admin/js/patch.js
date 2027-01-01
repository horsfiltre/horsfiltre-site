// D'un texte collé à un patch qu'on peut dire : des parties, et dans chacune une phrase par ligne allumée.
// La règle qui ne se discute pas : aucun mot du texte ne se perd. En cas de doute, c'est une phrase à dire.

const EUX = /^(?:l[ea]\s+)?(rh|recruteur|recruteuse|recruteur\s*\/\s*recruteuse|manager|employeur|entreprise|interlocuteur|interlocutrice|question)\s*:\s*/i;
const VOUS = /^(?:le\s+|la\s+)?(vous|moi|candidat|candidate|candidat\s*\/\s*candidate|réponse|toi)\s*:\s*/i;
const PUCE = /^(?:[-–—•▪◦‣*]\s+|\d{1,2}[.)]\s+|[☐☑✅➜→]\s*)/u;
const LONGUE = 105;
const nu = (t) => t.replace(/\*\*(.+?)\*\*/g, '$1').replace(/__(.+?)__/g, '$1').replace(/(^|\s)\*(\S.*?\S)\*(?=\s|$|[.,;:!?])/g, '$1$2').replace(/`([^`]+)`/g, '$1').replace(/\s+/g, ' ').trim();

// Un point n'est pas toujours une fin : « M. Morel », « etc. », « 3.5 ».
const ABREGES = /(?:^|[\s(«'’])(?:M|MM|Mme|Mlle|Dr|Pr|St|Ste|ex|p|cf|env|max|min|tél|n|J|av|bd)\.$/i;
function phrases(texte) {
  const r = [];
  let debut = 0;
  for (const m of texte.matchAll(/[.!?…]+(?:\s?[»"”)])*(?=\s+\S|$)/gu)) {
    const fin = m.index + m[0].length, avant = texte.slice(debut, fin), suite = texte.slice(fin).trimStart();
    if (m[0] === '.' && ABREGES.test(avant)) continue;
    if (suite && !/^[\p{Lu}\p{N}«"“([¿¡]/u.test(suite)) continue;
    r.push(avant.trim()); debut = fin;
  }
  const reste = texte.slice(debut).trim();
  if (reste) r.push(reste);
  return r;
}

/** Une phrase longue se coupe là où l'on respire, jamais au milieu d'un groupe de mots. */
function respirer(p) {
  if (p.length <= LONGUE) return [p];
  const milieu = p.length / 2, coupes = [...p.matchAll(/(?:[;:]\s|,\s(?=(?:et|mais|donc|car|puis|alors|parce|ce qui|avec|pour|où|qui|que)\b)|,\s|\s(?=(?:parce que|afin de|pour que|ainsi que)\b))/gu)].map((m) => m.index + m[0].length).filter((i) => i > 28 && i < p.length - 28);
  if (!coupes.length) return [p];
  const ici = coupes.reduce((a, b) => (Math.abs(b - milieu) < Math.abs(a - milieu) ? b : a));
  return [...respirer(p.slice(0, ici).trim()), ...respirer(p.slice(ici).trim())];
}

/**
 * @param {string} texte
 * @returns {{ titre: string, lignes: { qui: 'vous' | 'eux' | 'note', texte: string }[] }[]}
 */
export function rangerPatch(texte) {
  const lignes = texte.replace(/\r\n?/g, '\n').replace(/[\u200b\ufeff]/g, '').split('\n').map((l) => l.trim());
  const parties = [];
  let qui = 'vous';
  const courante = () => { if (!parties.length) parties.push({ titre: '', lignes: [] }); return parties.at(-1); };
  lignes.forEach((brute, i) => {
    if (!brute || /^(?:[-_*=]\s*){3,}$/.test(brute)) { if (!brute) qui = 'vous'; return; }
    const sansCitation = brute.replace(/^>\s*/, ''), diese = /^#{1,6}\s+/.test(sansCitation), sansDiese = sansCitation.replace(/^#{1,6}\s+/, '');
    const gras = /^\*\*[^*]+\*\*\s*:?$/.test(sansDiese) || /^__[^_]+__\s*:?$/.test(sansDiese);
    const puce = !diese && PUCE.test(sansDiese) && !gras, l = nu(diese || !puce ? sansDiese : sansDiese.replace(PUCE, ''));
    if (!l) return;
    const suivante = lignes.slice(i + 1).find(Boolean), isolee = i === 0 || !lignes[i - 1];
    const parle = EUX.test(l) || VOUS.test(l);
    const titre = !parle && !puce && suivante && l.length <= 60 && (diese || gras || /:$/.test(l) || (isolee && l.length <= 42 && !/[.!?…,;»"”)]$/u.test(l) && !/^[«"“(]/u.test(l)));
    if (titre) { parties.push({ titre: l.replace(/^\d{1,2}[.)]\s+/, '').replace(/\s*:$/, ''), lignes: [] }); qui = 'vous'; return; }
    let t = l;
    if (EUX.test(t)) { qui = 'eux'; t = t.replace(EUX, ''); } else if (VOUS.test(t)) { qui = 'vous'; t = t.replace(VOUS, ''); } else if (puce || isolee) qui = 'vous';
    if (!t) return;
    const note = /^[([].+[)\]]$/u.test(t);
    const p = courante();
    if (note) p.lignes.push({ qui: 'note', texte: t.slice(1, -1).trim() });
    else if (qui === 'eux') p.lignes.push({ qui, texte: t });
    else for (const x of phrases(t).flatMap(respirer)) p.lignes.push({ qui, texte: x });
  });
  // Un titre sans rien dessous reste à l'écran : il devient une phrase de la partie d'avant.
  return parties.reduce((r, p) => { if (p.lignes.length) r.push(p); else if (r.length) r.at(-1).lignes.push({ qui: 'vous', texte: p.titre }); else r.push({ titre: '', lignes: [{ qui: 'vous', texte: p.titre }] }); return r; }, []);
}

/** Un texte tapé devient une page : un nom, un sous-titre, des parties, des points. */
export function mettreEnPage(texte) {
  const lignes = texte.split('\n').map((l) => l.trim().replace(/\*\*/g, '')), r = [];
  lignes.forEach((l, i) => {
    if (!l || /^[-_*=]{3,}$/.test(l)) return;
    const seule = !lignes[i - 1], suivie = Boolean(lignes[i + 1]), courte = l.length <= 46 && !/[.!?,;:…]$/.test(l);
    if (!r.length) r.push(['nom', l.replace(/^#+\s*/, '')]);
    else if (r.length === 1 && lignes[i - 1]) r.push(['sous', l]);
    else if (/^#+\s/.test(l)) r.push(['titre', l.replace(/^#+\s*/, '')]);
    else if (/^[-•–*]\s+/.test(l)) r.push(['point', l.replace(/^[-•–*]\s+/, '')]);
    else if (/:$/.test(l) && l.length <= 60) r.push(['titre', l.slice(0, -1).trim()]);
    else if (seule && suivie && courte) r.push(['titre', l]);
    else r.push(['ligne', l]);
  });
  return r;
}
