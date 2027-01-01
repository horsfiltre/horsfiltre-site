import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MAXIMUM_EUROS, ORIENTATION_EUROS, calculerPrix } from '../src/prix.mts';

test('50 € pour le premier CV, puis 15 % du premier salaire brut mensuel', () => {
  assert.deepEqual(calculerPrix(1200), { total: 230, dejaVerse: 50, aLaSignature: 180 });
  assert.deepEqual(calculerPrix(600), { total: 140, dejaVerse: 50, aLaSignature: 90 });
  assert.deepEqual(calculerPrix(0), { total: 50, dejaVerse: 50, aLaSignature: 0 });
});

test('à la signature, jamais plus de 350 € ; en tout, jamais plus de 400 €', () => {
  for (const salaire of [2334, 3500, 10_000]) assert.deepEqual(calculerPrix(salaire), { total: 400, dejaVerse: 50, aLaSignature: 350 });
  assert.equal(MAXIMUM_EUROS, 400); assert.equal(ORIENTATION_EUROS, 400);
});

test('l’arrondi se fait à l’euro le plus proche', () => {
  assert.equal(calculerPrix(1210).aLaSignature, 182); // 181,5
  assert.equal(calculerPrix(1203).aLaSignature, 180); // 180,45
});

test('un salaire invalide est refusé', () => {
  assert.throws(() => calculerPrix(-1), RangeError);
  assert.throws(() => calculerPrix(Number.NaN), RangeError);
});
