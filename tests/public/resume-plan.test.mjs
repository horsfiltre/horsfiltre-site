import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { refus, resumer } from '../../scripts/resume-plan.mjs';

const plan = (...l) => ({ resource_changes: l.map(([address, ...actions]) => ({ address, change: { actions, after: { secret: 'valeur-privee' } } })) });

test('plan : seules les adresses et les actions sortent, jamais une valeur', () => {
  const r = resumer(plan(['b', 'create'], ['a', 'update'], ['c', 'no-op'], ['d', 'read']), 'abc');
  assert.deepEqual(r.lignes, ['ajouter : b', 'modifier : a (secret)']);
  assert.ok(!JSON.stringify(r).includes('valeur-privee'));
  assert.equal(refus(r, r.empreinte), undefined); assert.equal(refus(r, undefined), undefined);
});

test('plan : une suppression ou un remplacement est toujours refusé, même avec la bonne empreinte', () => {
  for (const actions of [['delete'], ['delete', 'create'], ['create', 'delete']]) {
    const r = resumer(plan(['a', ...actions]), 'abc'); assert.match(refus(r, r.empreinte), /supprime/);
  }
});

test('plan : un autre commit, une ressource de plus ou une empreinte vide sont refusés', () => {
  const r = resumer(plan(['a', 'create']), 'abc');
  assert.match(refus(resumer(plan(['a', 'create']), 'abd'), r.empreinte), /relire/);
  assert.match(refus(resumer(plan(['a', 'create'], ['b', 'create']), 'abc'), r.empreinte), /relire/);
  assert.match(refus(r, ''), /relire/);
});

test('plan : une modification nomme les réglages touchés, sans leurs valeurs', () => {
  const change = { actions: ['update'], before: { nom: 'x', bloc: [{ a: 'prive-1', b: 2 }], vide: [], absent: null }, after: { nom: 'x', bloc: [{ a: 'prive-2', b: 2 }], vide: [{ c: 'prive-3' }], absent: null }, after_unknown: { calcule: true } };
  const { lignes } = resumer({ resource_changes: [{ address: 'm', change }] }, 'abc');
  assert.deepEqual(lignes, ['modifier : m (bloc.a, calcule, vide.c)']);
});

test('plan : un bloc vide retiré est nommé aussi', () => {
  const { lignes } = resumer({ resource_changes: [{ address: 'm', change: { actions: ['update'], before: { suivi: [{}] }, after: { suivi: [] }, after_unknown: {} } }] }, 'abc');
  assert.deepEqual(lignes, ['modifier : m (suivi)']);
});

test('plan : dans le workflow, un refus arrête vraiment le job malgré « | tee »', () => {
  const yaml = readFileSync(new URL('../../.github/workflows/infrastructure.yml', import.meta.url), 'utf8');
  assert.match(yaml, /^defaults:\n {2}run:\n {4}shell: bash$/m);
  // Ce que GitHub lance pour « shell: bash » : bash --noprofile --norc -eo pipefail.
  const script = new URL('../../scripts/resume-plan.mjs', import.meta.url).pathname;
  const lancer = (...options) => spawnSync('bash', [...options, '-c', `echo '{"resource_changes":[]}' | node "${script}" --commit abc --attendu faux | tee /dev/null`]).status;
  assert.equal(lancer('--noprofile', '--norc', '-eo', 'pipefail'), 1);
});
