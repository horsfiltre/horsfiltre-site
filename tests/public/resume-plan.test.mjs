import { test } from 'node:test';
import assert from 'node:assert/strict';
import { refus, resumer } from '../../scripts/resume-plan.mjs';

const plan = (...l) => ({ resource_changes: l.map(([address, ...actions]) => ({ address, change: { actions, after: { secret: 'valeur-privee' } } })) });

test('plan : seules les adresses et les actions sortent, jamais une valeur', () => {
  const r = resumer(plan(['b', 'create'], ['a', 'update'], ['c', 'no-op'], ['d', 'read']), 'abc');
  assert.deepEqual(r.lignes, ['ajouter : b', 'modifier : a']);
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
