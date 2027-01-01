import test from 'node:test';
import assert from 'node:assert/strict';
import { casesVides, entier, expliquer, extraire, faire, pourcents } from '../js/latex.js';
import { cases, comparer, faceALoffre } from '../js/page.js';
import { ligneDuMot } from '../../admin/js/atelier.js';

const cv = (...l) => ['\\documentclass{article}', '\\begin{document}', ...l, '\\end{document}'].join('\n');
const mots = (t) => ({ mots: t.split(/\s+/).map((m, i) => ({ t: m, x: i * 30, y: 700, l: 24, h: 10, page: 0 })) });

test('coller : toute la réponse de Claude suffit, le CV seul est gardé', () => {
  const c = cv('Lina'); assert.equal(extraire(`Voici votre CV :\r\n\`\`\`latex\r\n${c.replaceAll('\n', '\r\n')}\r\n\`\`\`\r\nBonne chance !`), c);
  assert.match(entier('Bonjour').dit, /pas un CV/); assert.match(entier(c.slice(0, 40)).dit, /fin manque/); assert.equal(entier(c), null);
});
test('réparer : le signe % qui efface une phrase, une accolade oubliée, une liste ouverte, un & nu', () => {
  assert.equal(pourcents(cv('Hausse de 30 % des dons')).repare, cv('Hausse de 30 \\% des dons')); assert.equal(pourcents(cv('Hausse de 30 \\% % note')), null); assert.equal(pourcents(cv('% 30 % en note')), null);
  assert.equal(expliquer(cv('\\textbf{Outils : Excel, Canva')).repare, cv('\\textbf{Outils :} Excel, Canva')); assert.equal(expliquer(cv('\\textbf{Lina')).repare, cv('\\textbf{Lina}')); assert.equal(expliquer(cv('Lina}')).repare, cv('Lina'));
  const l = expliquer(cv('\\begin{itemize}', '\\item A', '\\section{Suite}', 'B')); assert.equal(l.ligne, 3); assert.equal(l.repare, cv('\\begin{itemize}', '\\item A', '\\end{itemize}', '\\section{Suite}', 'B'));
  assert.equal(expliquer(cv('Recherche & développement')).repare, cv('Recherche \\& développement'));
  assert.match(expliquer(cv('\\foo'), { ligne: 3, brut: 'Undefined control sequence.' }).dit, /\\foo/); assert.equal(expliquer(cv('x'), { ligne: 999, brut: '?' }).ligne, null);
});
test('faire : on répare, on recommence, on raconte ; et une faute inconnue s’arrête sans tourner en rond', async () => {
  let n = 0; const moteur = async (c) => { n++; return /[^\\]&/.test(c) || c.split('{').length !== c.split('}').length ? { ok: false, type: 'erreur', ligne: 3, brut: 'x' } : { ok: true, pages: 1 }; };
  const r = await faire(cv('\\textbf{A & B'), moteur); assert.ok(r.ok); assert.equal(r.reparations.length, 2); assert.ok(r.reparations.every((x) => x.dit && x.avant && x.apres)); assert.equal(n, 3);
  n = 0; const k = await faire(cv('\\foo'), async () => { n++; return { ok: false, type: 'erreur', ligne: 3, brut: 'Undefined control sequence.' }; }); assert.equal(k.ok, false); assert.equal(k.faute.ligne, 3); assert.equal(n, 1);
  n = 0; assert.equal((await faire('rien', async () => { n++; })).ok, false); assert.equal(n, 0, 'le moteur n’est pas dérangé pour un texte qui n’est pas un CV');
});
test('modèle : une case oubliée se voit, un intervalle ou un crochet d’option non', () => {
  assert.deepEqual(casesVides(cv('\\textbf{[Prénom NOM]}', '\\item[leftmargin=0pt] [Ville]', '% [Ville]', '[sic]')), ['[Prénom NOM]', '[Ville]']);
  assert.deepEqual(cases(mots('Lina [Métier visé] Lyon')).map((m) => m.t), ['[Métier', 'visé]']);
});
test('comparer : seuls les mots changés, et chaque endroit une fois', () => {
  const r = comparer(mots('Coordination de douze bénévoles pendant trois campagnes à Lyon'), mots('Coordination de quinze bénévoles pendant trois campagnes, en huit mois, à Lyon'));
  assert.equal(r.endroits, 2); assert.deepEqual(r.neufs.map((m) => m.t), ['quinze', 'campagnes,', 'en', 'huit', 'mois,']); assert.deepEqual(r.partis.map((m) => m.t), ['douze', 'campagnes']);
  assert.deepEqual(r.lieux[0], { debut: 'Coordination de', avant: 'douze', apres: 'quinze', fin: 'bénévoles pendant' });
  assert.equal(comparer(mots('A B'), mots('A B')).endroits, 0);
});
test('face à l’offre : accents, pluriels et sigles se retrouvent, le blabla est écarté, rien n’est inventé', () => {
  const r = faceALoffre('Alternance. Vous suivez les budgets et les plannings, avec Excel. Vous rejoignez une équipe dynamique. SQL est un plus.', mots('Suivi du budget, planning partagé, SQL'));
  assert.deepEqual(r.presents.sort(), ['SQL', 'budgets', 'plannings']); assert.deepEqual(r.absents, ['Excel']); assert.deepEqual(r.marques.map((m) => m.t).sort(), ['SQL', 'budget,', 'planning']);
});
test('atelier : un mot de la page mène à sa ligne, même s’il apparaît deux fois', () => {
  const code = cv('\\item Accueil des clients, deux étés', '\\item Relance des \\textbf{clients}, chaque lundi'), p = mots('Accueil des clients, deux étés Relance des clients, chaque lundi');
  assert.equal(ligneDuMot(code, p.mots, p.mots[2]), 3); assert.equal(ligneDuMot(code, p.mots, p.mots[7]), 4);
});
