import test from 'node:test';
import assert from 'node:assert/strict';
import { rangerPatch } from '../js/patch.js';

const dites = (p) => p.lignes.filter((l) => l.qui === 'vous').map((l) => l.texte);
const mots = (t) => t.replace(/[*#_>•`\-–—]/g, ' ').toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];

test('texte simple : un titre court, puis une phrase par ligne', () => {
  const r = rangerPatch('Me présenter\nJe suis en troisième année. Je cherche une alternance !\n\nMes questions\nQui sera mon tuteur ?');
  assert.deepEqual(r.map((p) => p.titre), ['Me présenter', 'Mes questions']);
  assert.deepEqual(dites(r[0]), ['Je suis en troisième année.', 'Je cherche une alternance !']);
});
test('collé depuis un outil : gras, dièses, puces et numéros disparaissent', () => {
  const r = rangerPatch('## 1. Introduction\n\n**Bonjour**, c’est Lina.\n\n---\n\n**Ce que je cherche :**\n\n- Une alternance dès mars\n- Trois semaines sur quatre\n1) Un vrai projet');
  assert.deepEqual(r.map((p) => p.titre), ['Introduction', 'Ce que je cherche']);
  assert.deepEqual(dites(r[0]), ['Bonjour, c’est Lina.']);
  assert.deepEqual(dites(r[1]), ['Une alternance dès mars', 'Trois semaines sur quatre', 'Un vrai projet']);
});
test('dialogue : ce que dit le RH n’est pas à dire', () => {
  const [p] = rangerPatch('RH : Pouvez-vous vous présenter ? Je vous écoute.\nVous : Bien sûr. Je m’appelle Lina.\n(sourire, ça s’entend)');
  assert.deepEqual(p.lignes, [{ qui: 'eux', texte: 'Pouvez-vous vous présenter ? Je vous écoute.' }, { qui: 'vous', texte: 'Bien sûr.' }, { qui: 'vous', texte: 'Je m’appelle Lina.' }, { qui: 'note', texte: 'sourire, ça s’entend' }]);
});
test('points trompeurs : un nom, un nombre et « etc. » ne coupent pas', () => {
  const [p] = rangerPatch('J’ai travaillé avec M. Morel sur 3.5 projets, des devis, etc. et des relances. Il est parti.');
  assert.deepEqual(dites(p), ['J’ai travaillé avec M. Morel sur 3.5 projets, des devis, etc. et des relances.', 'Il est parti.']);
});
test('phrase longue : elle se coupe où l’on respire', () => {
  const [p] = rangerPatch('L’an dernier, j’ai organisé une collecte avec douze bénévoles, et j’ai suivi chaque étape depuis le premier appel jusqu’au dernier carton, parce que personne ne le faisait.');
  assert.ok(dites(p).length >= 2); for (const t of dites(p)) assert.ok(t.length <= 105, t);
});
test('sans aucun titre : tout est quand même à dire', () => { const r = rangerPatch('bonjour c’est lina je vous remercie de votre appel'); assert.equal(r.length, 1); assert.equal(dites(r[0]).length, 1); });
test('vide : rien', () => { assert.deepEqual(rangerPatch(' \n\n --- \n'), []); });
test('aucun mot ne se perd, quel que soit le mélange', () => {
  const morceaux = ['## Titre', '**Gras seul**', 'Une ligne', '- une puce', 'RH : Et alors ?', 'Vous : Voilà.', '(note)', '', '', '---', 'Fin. « Oui ! » Dit-elle…', 'Salaire : 1 150 €', 'Le 12 janvier à 14 h 30, M. X', '3) trois', '> citation', 'Mes points forts :', 'Une très longue phrase, avec des virgules, qui continue encore et encore, parce que la personne parle beaucoup, et ne s’arrête jamais vraiment.'];
  let g = 7; const hasard = () => (g = (g * 48271) % 2147483647) / 2147483647;
  for (let k = 0; k < 3000; k++) {
    const t = Array.from({ length: 1 + Math.floor(hasard() * 9) }, () => morceaux[Math.floor(hasard() * morceaux.length)]).join('\n');
    const sortie = mots(rangerPatch(t).flatMap((p) => [p.titre, ...p.lignes.map((l) => l.texte)]).join(' '));
    const entree = mots(t.replace(/^(RH|Vous) : /gm, '').replace(/^(?:- |\d\) )/gm, ''));
    assert.deepEqual(sortie, entree, t);
  }
});
