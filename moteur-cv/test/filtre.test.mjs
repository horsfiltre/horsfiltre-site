// La première barrière du moteur : ce que le filtre laisse entrer. Sans le moteur lui-même : voir test-moteur/ pour les essais complets.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { test } from 'node:test';
import { filtrer, rendreNoms } from '../src/filtre.mjs';

const cv = (avant, dans = 'x', options = '') => `\\documentclass${options}{article}\n${avant}\n\\begin{document}\n${dans}\n\\end{document}`;
const refuse = (code, motif) => { const r = filtrer(code); assert.equal(r.ok, false, `accepté : ${code.slice(0, 120)}`); assert.equal(r.type, 'refus'); if (motif) assert.match(r.brut, motif); };
const essais = new URL('../essais/', import.meta.url);

test('les CV d’exemple passent, et leurs lignes gardent leur numéro', () => {
  for (const f of readdirSync(essais).filter((x) => x.endsWith('.tex'))) { const code = readFileSync(new URL(f, essais), 'utf8'), r = filtrer(code); assert.equal(r.ok, true, `${f} : ${r.dit}`); assert.equal(r.code.split('\n').length, code.split('\n').length, f); }
});

test('les commandes qui lisent, écrivent, exécutent ou changent les règles sont refusées', () => {
  const interdites = 'input include openin read readline openout write immediate special catcode lowercase uppercase csname expandafter def edef gdef let futurelet scantokens directlua makeatletter pdfobj pdffilesize pdffiledump pdffilemoddate pdfmdfivesum pdfximage pdfcatalog pdfannot pdfinfo pdfliteral pdfmapfile pdfmapline pdfprimitive font loop verbatiminput lstinputlisting includegraphics InputIfFileExists AtBeginDocument RequirePackage PassOptionsToPackage newenvironment';
  for (const c of interdites.split(' ')) { refuse(cv('', `\\${c}{/etc/passwd}`)); refuse(cv(`\\newcommand{\\moi}{\\${c} x}`, '\\moi')); refuse(cv(`\\${c}{x}`)); }
});

test('aucun déguisement : ^^, caractères invisibles, @ collé, commentaire, environnement', () => {
  refuse(cv('', '^^5cinput{x}'), /\^\^/); refuse(cv('', '\\inp\u200but{x}')); refuse(cv('', '\u202ex')); refuse(cv('', '\\hfill@@input'));
  refuse(cv('', '\\begin{input}{/etc/passwd}\\end{input}')); refuse(cv('', '\\begin{verbatim}x\\end{verbatim}')); refuse(cv('', '\\begin{#1}'));
  // le code compilé est celui qui a été lu : un commentaire n'y est plus, et ne recolle jamais deux morceaux de commande
  const r = filtrer(cv('', '\\hfill% \\input{x}\na')); assert.equal(r.ok, true); assert.doesNotMatch(r.code, /input|%/);
  refuse(cv('', '\\inp%\nut{x}'), /\\inp/);
});

test('une option très longue est lue jusqu’au bout (au-delà de 500 signes, elle ne l’était pas)', () => {
  const long = 'hidelinks,'.repeat(60);
  assert.equal(filtrer(cv(`\\usepackage[${long}unicode]{hyperref}`)).ok, true);
  for (const o of ['pdfpagemode=FullScreen', 'baseurl={https://pirate.example}', 'customdriver={cv}', 'pdfmenubar=false']) { refuse(cv(`\\usepackage[${o}]{hyperref}`)); refuse(cv(`\\usepackage[${long}${o}]{hyperref}`)); }
  refuse(cv(`\\usepackage[${'a,'.repeat(300)}config={x}]{babel}`));
});

test('les options du document n’atteignent pas hyperref', () => {
  for (const o of ['pdfpagemode=FullScreen', '11pt,pdfmenubar=false', 'a4paper, pdftoolbar = false', 'baseurl=x']) refuse(cv('\\usepackage{hyperref}', 'x', `[${o}]`));
  for (const o of ['11pt,a4paper', 'a4paper, margin=2cm', '10pt,twocolumn,landscape']) assert.equal(filtrer(cv('', 'x', `[${o}]`)).ok, true, o);
  refuse(cv('\\documentclass{book}'));
});

test('une commande du CV ne peut pas prendre la place d’une commande attendue par une extension', () => {
  const r = filtrer(cv('\\newcommand{\\pgfsysdriver}{/tex/texmf.cnf}\n\\usepackage{tikz}', '\\pgfsysdriver\\\\pgfsysdriver'));
  assert.equal(r.ok, true); assert.match(r.code, /\\newcommand\{\\hfcvpgfsysdriver\}/);
  // « \\ » puis du texte : ce n'est pas un appel, le texte ne change pas
  assert.match(r.code, /\\hfcvpgfsysdriver\\\\pgfsysdriver/); assert.doesNotMatch(r.code, /(?<!\\)\\pgfsysdriver/);
  assert.equal(rendreNoms('Argument of \\hfcvposte has an extra }.'), 'Argument of \\poste has an extra }.');
  assert.match(filtrer(cv('\\newcommand{\\puce}{x}\\renewcommand{\\labelitemi}{\\puce}')).code, /\\renewcommand\{\\labelitemi\}\{\\hfcvpuce\}/);
});

test('aucune boucle : une commande ne voit que celles d’avant', () => {
  refuse(cv('\\newcommand{\\qa}{\\qa}', '\\qa')); refuse(cv('\\newcommand{\\qa}{\\qb}\\newcommand{\\qb}{\\qa}', '\\qa')); refuse(cv('\\renewcommand{\\section}{x}')); refuse(cv('\\newcommand{\\textbf}{x}')); refuse(cv('', '\\newcommand{\\qa}{x}'));
});

test('un lien mène au web, à une adresse ou à un téléphone', () => {
  for (const u of ['run:/bin/sh', 'file:///etc/passwd', 'JaVaScRiPt:alert(1)', 'data:text/html,x', '/x', '\\qa']) { refuse(cv('', `\\href{${u}}{x}`)); refuse(cv('', `\\url{${u}}`)); }
  refuse(cv('', '\\href[pdfnewwindow]{https://example.org}{x}')); refuse(cv('\\newcommand{\\qa}{\\href}', '\\qa{run:x}{y}')); refuse(cv('\\newcommand{\\qa}[1]{\\href{#1}{y}}', '\\qa{run:x}'));
  for (const u of ['https://example.org/a?b=c', 'mailto:a@example.org', 'tel:+33000000000']) assert.equal(filtrer(cv('', `\\href{${u}}{x}`)).ok, true, u);
});

test('le filtre reste rapide, même devant 60 Ko écrits pour le ralentir', () => {
  const lignes = (s, n) => `${s}\n`.repeat(n), pieges = ['{'.repeat(59_000), '\\'.repeat(59_000), cv('', lignes('%', 1_900)), cv('', lignes('\\textbf{a}'.repeat(3), 1_800)), cv(`\\usepackage[${lignes('T1'.repeat(15), 1_800)}]{fontenc}`), `\\documentclass{article}${'\\begin{'.repeat(8_000)}`, cv(lignes('\\usepackage[T1', 1_900))];
  for (const p of pieges) { const t = performance.now(); filtrer(p); assert.ok(performance.now() - t < 1_500, `${Math.round(performance.now() - t)} ms : ${p.slice(0, 40)}`); }
});
