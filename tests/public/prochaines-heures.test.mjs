import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { choisirDeux, libelle, moment } from '../../public/assets/js/prochaines-heures.js';

const c = (debut, disponible = true) => ({ id: debut, debut, disponible });
const ids = (l) => choisirDeux(l).heures.map((x) => x.id);

test('deux heures vraiment différentes : un autre jour, et un autre moment', () => {
  // Jeudi soir, jeudi plus tard, vendredi soir, samedi matin.
  const l = ['2027-01-07T18:00:00Z', '2027-01-07T18:45:00Z', '2027-01-08T18:00:00Z', '2027-01-09T09:00:00Z'].map((x) => c(x));
  assert.deepEqual(ids(l), ['2027-01-07T18:00:00Z', '2027-01-09T09:00:00Z']);
  assert.equal(choisirDeux(l).autres, 2);
  assert.deepEqual(ids(l.slice(0, 3)), ['2027-01-07T18:00:00Z', '2027-01-08T18:00:00Z'], 'à défaut, un autre jour');
  assert.deepEqual(ids([l[0], l[2], c('2027-01-09T18:00:00Z')]), ['2027-01-07T18:00:00Z', '2027-01-09T18:00:00Z'], 'que des soirées : la semaine, puis le week-end');
  assert.deepEqual(ids([l[0], l[2], c('2027-01-25T09:00:00Z')]), ['2027-01-07T18:00:00Z', '2027-01-08T18:00:00Z'], 'une heure différente mais trop loin ne vaut pas un jour proche');
  assert.deepEqual(ids(l.slice(0, 2)), ['2027-01-07T18:00:00Z'], 'deux heures qui se suivent ne sont pas un choix');
});

test('une heure prise n’est jamais montrée, et un agenda plein ne montre rien', () => {
  assert.deepEqual(ids([c('2027-01-07T18:00:00Z', false), c('2027-01-08T09:00:00Z')]), ['2027-01-08T09:00:00Z']);
  assert.deepEqual(choisirDeux([c('2027-01-07T18:00:00Z', false)]), { heures: [], autres: 0 });
});

test('la même heure chez deux personnes compte une fois', () => {
  const l = [c('2027-01-07T18:00:00Z'), { ...c('2027-01-07T18:00:00Z'), id: 'b' }, c('2027-01-08T09:00:00Z')];
  assert.equal(choisirDeux(l).autres, 0);
});

test('le moment et le jour se lisent à l’heure de Paris', () => {
  assert.equal(moment(new Date('2027-01-08T17:00:00Z')), 'soir'); assert.equal(moment(new Date('2027-07-09T15:30:00Z')), 'après-midi'); assert.equal(moment(new Date('2027-01-09T09:00:00Z')), 'matin');
  const m = new Date('2027-01-07T08:00:00Z');
  assert.equal(libelle(new Date('2027-01-07T18:00:00Z'), m), 'Ce soir'); assert.equal(libelle(new Date('2027-01-08T09:00:00Z'), m), 'Demain'); assert.equal(libelle(new Date('2027-02-01T09:00:00Z'), m), 'Lundi 1er février');
});

test('plus jamais de créneau inventé : aucune page publique n’en montre, et aucune ne se dit maquette', () => {
  const fichiers = (d) => readdirSync(d).flatMap((n) => { const f = join(d, n); return statSync(f).isDirectory() ? fichiers(f) : [f]; });
  for (const f of fichiers('public').filter((x) => x.endsWith('.html') || /accueil-.*\.js$/.test(x))) {
    const texte = readFileSync(f, 'utf8');
    assert.doesNotMatch(texte, /créneaux? d[’']exemple|setDate\(/i, f);
    assert.doesNotMatch(texte, /name="claude:/, f);
  }
  assert.ok(existsSync('public/assets/js/prochaines-heures.js'));
});

test('minuit n’est pas mis en avant, sauf s’il n’y a rien d’autre', () => {
  const soir = c('2027-01-01T19:00:00Z'), minuit = c('2027-01-02T23:00:00Z'), samedi = c('2027-01-16T10:00:00Z');
  assert.deepEqual(ids([soir, minuit, samedi]), [soir.id, samedi.id]); assert.equal(choisirDeux([soir, minuit, samedi]).autres, 1);
  assert.deepEqual(ids([minuit]), [minuit.id]);
});
