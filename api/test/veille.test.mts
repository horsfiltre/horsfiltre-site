import assert from 'node:assert/strict';
import test from 'node:test';
import { aSignaler, compter, juger, parHeure, suivre, type EtatVeille, type Jour, type Mesures, type Serie } from '../src/veille.mts';
import { lireCibles, mesurer, type Cibles } from '../src/veille-aws.mts';
import { veiller, lireVeille } from '../src/coulisses/alertes.mts';
import { MagasinMemoire } from '../src/coulisses/magasin.mts';

const M = new Date('2027-01-20T10:02:00Z'), vide: Serie = { mois: [], cinq: [] };
const jours = (n: number | ((k: number) => number), d = 30): Jour[] => Array.from({ length: d }, (_, i) => ({ jour: new Date(+M - (d - 1 - i) * 864e5).toISOString().slice(0, 10), n: typeof n === 'number' ? n : n(d - 1 - i) }));
const cinq = (...l: [number, number][]) => ({ mois: [], cinq: l.map(([min, n]) => ({ t: new Date(+M - min * 6e4).toISOString(), n })) });
const mesures = (x: Partial<Mesures> = {}): Mesures => ({ demandes: cinq([10, 50], [600, 950]), pannes: vide, refus: vide, limite: 10, p95: 400, sortie: vide, fonctions: [], base: { lectures: [], ecritures: [], freins: vide }, courriels: { envoyes: jours(10), rebonds: .01, plaintes: 0 }, fichiers: { octets: 0, analyses: [], analyse: [], bloques: [], rates: [] }, journaux: [], ...x });
const voir = (m: Mesures, budget = 5) => { const c = compter(m, budget, M); return Object.fromEntries(juger(m, c, M).map((v) => [v.cle, v])); };

test('veille : quand tout va bien, rien n’est à voir, et rien n’invente un chiffre', () => {
  for (const v of Object.values(voir(mesures()))) { assert.equal(v!.niveau, 'ok', v!.cle); assert.ok(!v!.faire, v!.cle); }
  const calme = voir(mesures({ demandes: vide, p95: null, courriels: { envoyes: [], rebonds: null, plaintes: null } }));
  for (const v of Object.values(calme)) { assert.equal(v!.niveau, 'ok'); assert.ok(!/NaN|undefined|Infinity|null/.test(JSON.stringify(v)), JSON.stringify(v)); }
  assert.match(calme.repond!.phrase, /Personne/); assert.match(calme.courriels!.phrase, /Aucun\se-mail/);
});
test('veille : une erreur isolée ne dérange pas, des erreurs qui reviennent se voient, des gens bloqués réveillent', () => {
  assert.equal(voir(mesures({ pannes: cinq([300, 1]) })).repond!.niveau, 'ok');
  assert.equal(voir(mesures({ pannes: cinq([300, 9]) })).repond!.niveau, 'a_voir');
  assert.equal(voir(mesures({ pannes: cinq([300, 4]), demandes: cinq([300, 5000]) })).repond!.niveau, 'ok', 'quatre sur cinq mille');
  assert.equal(voir(mesures({ pannes: cinq([5, 20]) })).repond!.niveau, 'grave');
  assert.equal(voir(mesures({ pannes: cinq([5, 4]), demandes: cinq([5, 4]) })).repond!.niveau, 'a_voir', 'quatre demandes ne font pas une panne générale');
  const foule = voir(mesures({ pannes: cinq([300, 9]), refus: cinq([300, 9]) })).repond!; assert.match(foule.faire!, /accepte 10 à la fois/); assert.match(voir(mesures({ pannes: cinq([300, 9]), refus: cinq([300, 1]) })).repond!.faire!, /journaux/);
  assert.equal(voir(mesures({ p95: 9000 })).vitesse!.niveau, 'a_voir'); assert.equal(voir(mesures({ p95: 9000, demandes: cinq([10, 12]) })).vitesse!.niveau, 'ok', 'trop peu de monde');
});
test('veille : les e-mails, le moteur, la base et les fichiers ont chacun leur seuil', () => {
  const c = (rebonds: number, n = 10) => voir(mesures({ courriels: { envoyes: jours(n), rebonds, plaintes: 0 } })).courriels!.niveau;
  assert.deepEqual([c(.029), c(.03), c(.5, 1)], ['ok', 'a_voir', 'ok']); assert.equal(voir(mesures({ courriels: { envoyes: jours(10), rebonds: 0, plaintes: .001 } })).courriels!.niveau, 'a_voir');
  const moteur = (e: number, n: number) => voir(mesures({ fonctions: [{ cle: 'moteur', go: 2, appels: cinq([60, n]), erreurs: cinq([60, e]), duree: vide }] })).moteur!.niveau;
  assert.deepEqual([moteur(1, 5), moteur(2, 5), moteur(2, 100)], ['ok', 'a_voir', 'ok']);
  assert.equal(voir(mesures({ base: { lectures: [], ecritures: [], freins: cinq([60, 25]) } })).base!.niveau, 'a_voir');
  const f = (x: Partial<Mesures['fichiers']>) => voir(mesures({ fichiers: { octets: 0, analyses: [], analyse: [], bloques: [], rates: [], ...x } })).fichiers!;
  assert.equal(f({ bloques: [{ jour: '2027-01-19', n: 1 }] }).niveau, 'ok'); assert.match(f({ bloques: [{ jour: '2027-01-19', n: 2 }] }).phrase, /2\sfichiers dangereux.*bloqués et effacés/); assert.equal(f({ rates: [{ jour: '2027-01-19', n: 1 }] }).niveau, 'a_voir');
});
test('veille : le coût suit les prix publics, prévoit la fin du mois, et voit un pic', () => {
  const un = compter(mesures({ courriels: { envoyes: jours(0), rebonds: 0, plaintes: 0 }, fonctions: [{ cle: 'plateforme', go: .5, appels: { mois: [{ jour: '2027-01-10', n: 1_000_000 }], cinq: [] }, erreurs: vide, duree: { mois: [{ jour: '2027-01-10', n: 100_000_000 }], cinq: [] } }] }), 5, M);
  assert.ok(Math.abs(un.depense - (.2 + 50_000 * 1.33334e-5)) < 1e-6, String(un.depense));
  const compte = (n: (k: number) => number, budget = 5) => { const m = mesures({ courriels: { envoyes: jours(n), rebonds: 0, plaintes: 0 } }), c = compter(m, budget, M); return { c, v: juger(m, c, M).find((x) => x.cle === 'cout')! }; };
  const regulier = compte(() => 1000); assert.ok(Math.abs(regulier.c.depense - 2) < .11 && Math.abs(regulier.c.prevu - 3.1) < .2, JSON.stringify(regulier.c)); assert.equal(regulier.v.niveau, 'ok');
  assert.match(compte(() => 2000).v.phrase, /À ce rythme/); assert.match(compte(() => 3000).v.phrase, /sont atteints/); assert.match(compte((k) => (k === 1 ? 6000 : 100)).v.phrase, /Hier a coûté/); assert.equal(compte((k) => (k === 1 ? 900 : 10)).c.pic, false, 'neuf centimes ne sont pas un pic');
  assert.ok(compte(() => 1000).c.lignes.every((x) => x.n > 0));
});
test('veille : les barres sont les vraies heures, la dernière à droite', () => { const h = parHeure(cinq([1, 3], [61, 2], [1439, 7], [1600, 9]), M); assert.equal(h.length, 24); assert.deepEqual([h[23], h[22], h.reduce((a, b) => a + b)], [3, 2, 5 + (h[0] ? 7 : 0)]); });
test('veille : deux contrôles avant de déranger, deux avant de dire que c’est fini, et une panne grave tout de suite', () => {
  const pas = (e: EtatVeille | undefined, p: Serie, k: number) => { const m = mesures({ pannes: p }), c = compter(m, 5, M); return suivre(e, juger(m, c, M), c, new Date(+M + k * 6e5)); }, mal = cinq([300, 9]);
  const a = pas(undefined, mal, 0); assert.equal(aSignaler(a).length, 0); const b = pas(a, mal, 1); assert.deepEqual(aSignaler(b).map((v) => v.cle), ['repond']);
  const c = pas(b, vide, 2); assert.equal(c.passe.length, 0); const d = pas(c, vide, 3); assert.equal(d.passe.length, 1); assert.equal(d.passe[0]!.depuis, a.vuLe); assert.equal(pas(pas(a, vide, 1), vide, 2).passe.length, 0, 'un clignotement ne laisse pas de trace');
  assert.equal(aSignaler(pas(undefined, cinq([5, 20]), 0)).length, 1); assert.equal(pas(c, mal, 3).suivis.repond!.depuis, a.vuLe, 'revenu aussitôt : le même incident');
});
test('veille : une seule notification, rien la nuit sauf si des gens sont bloqués, et la sonnerie s’arrête toute seule', async () => {
  const magasin = new MagasinMemoire(), pousses: string[] = [], sons: string[] = []; await magasin.ecrire('EQUIPE', 'alertes#abo-x', { endpoint: 'https://a' }, 0);
  let p: Serie = cinq([300, 9]), mesurees = 0;
  const d = { magasin, alertes: { pousser: async (_a: unknown, x: { texte: string }) => { pousses.push(x.texte); return 'ok'; } } } as any, v = { budget: 5, mesurer: async (q: Date) => { mesurees++; const ici = (x: Serie): Serie => ({ mois: [], cinq: x.cinq.map((y) => ({ t: new Date(Date.parse(y.t) + +q - +M).toISOString(), n: y.n })) }), m = mesures({ pannes: p }); return { ...m, pannes: ici(m.pannes), demandes: ici(m.demandes) }; }, sonner: async (t: string) => { sons.push(t); }, cesser: async () => { sons.push('fin'); } };
  const a = (iso: string) => veiller({ maintenant: new Date(iso), deps: {} } as any, d, v);
  await a('2027-01-20T01:00:00Z'); await a('2027-01-20T01:10:00Z'); assert.equal(pousses.length, 0, 'la nuit'); await a('2027-01-20T01:12:00Z'); assert.equal(mesurees, 2, 'pas deux mesures en dix minutes');
  await a('2027-01-20T07:10:00Z'); await a('2027-01-20T07:20:00Z'); assert.equal(pousses.length, 1, 'une seule, au matin'); assert.equal(sons.length, 0);
  p = cinq([5, 20]); await a('2027-01-21T02:00:00Z'); await a('2027-01-21T02:10:00Z'); assert.equal(sons.length, 1, 'ça sonne, une fois'); assert.equal(pousses.length, 1, 'le même incident'); p = vide; await a('2027-01-21T02:20:00Z'); await a('2027-01-21T02:30:00Z'); await a('2027-01-21T02:40:00Z'); assert.deepEqual(sons.slice(1), ['fin']); assert.equal((await lireVeille(magasin))!.passe.length, 1);
});
test('veille : la lecture additionne sans rien demander de payant, et une configuration abîmée ne casse rien', async () => {
  for (const x of [undefined, '', '{', '{}', '{"fonctions":[],"api":[],"table":"t","budget":0}']) assert.equal(lireCibles(x), undefined);
  const noms: string[] = [], cw = { send: async (c: any) => { assert.equal(c.constructor.name, 'GetMetricStatisticsCommand'); noms.push(c.input.MetricName); return { Datapoints: [{ Timestamp: new Date('2027-01-20T00:00:00Z'), Sum: 2, Maximum: .01, Average: 5, ExtendedStatistics: { p95: 300 } }] }; } } as any;
  const c: Cibles = { fonctions: [{ cle: 'plateforme', nom: 'a', go: .5 }, { cle: 'moteur', nom: 'b', go: 2 }], api: ['x', 'y'], table: 't', index: ['G'], seau: 's', antivirus: 'v', budget: 5 }, m = await mesurer(cw, c, M);
  assert.deepEqual(m.demandes.mois, [{ jour: '2027-01-20', n: 4 }]); assert.equal(m.p95, 300); assert.equal(m.journaux[0]!.n, 4); assert.ok(noms.length < 50, String(noms.length)); assert.ok(noms.length * 6 * 24 * 31 < 250_000);
});
