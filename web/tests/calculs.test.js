import test from 'node:test';
import assert from 'node:assert/strict';
import { peaSerie, peaResume, peaCinqAns, gainPari, parisStats, lecturesParTheme, calendrier, serieJours, semaine }
  from '../js/calculs.js';

const pea = {
  versements: [{ date: '2026-11-05', montant: 100 }, { date: '2026-12-05', montant: 100 }, { date: '2027-01-05', montant: 50 }],
  valeurs: [{ date: '2026-11-30', valeur: 103 }, { date: '2026-12-31', valeur: 196 }],
};

test('PEA : versé cumulé et valeur, gain comparé au versé à la même date', () => {
  const s = peaSerie(pea);
  assert.deepEqual(s.map((p) => [p.date, p.verse, p.valeur]), [
    ['2026-11-05', 100, null], ['2026-11-30', 100, 103], ['2026-12-05', 200, 103],
    ['2026-12-31', 200, 196], ['2027-01-05', 250, 196]]);
  assert.deepEqual(peaResume(pea), { verse: 250, valeur: 196, gain: -4, gainPct: -2, dateValeur: '2026-12-31' });
  assert.equal(peaResume({}).valeur, null);
});

test('PEA : les 5 ans', () => {
  const c = peaCinqAns('2026-11-27', new Date(2026, 10, 30, 22));
  assert.equal(c.fin, '2031-11-27');
  assert.equal(c.joursRestants, 1823);
  assert.ok(c.part > 0 && c.part < 0.01);
  assert.equal(peaCinqAns('2020-01-01', new Date(2026, 0, 1)).part, 1);
  assert.equal(peaCinqAns(null), null);
});

test('paris : gains, rendement, réussite, cagnotte', () => {
  assert.equal(gainPari({ mise: 10, cote: 2.5, resultat: 'gagne' }), 15);
  assert.equal(gainPari({ mise: 10, cote: 2.5, resultat: 'perdu' }), -10);
  assert.equal(gainPari({ mise: 10, resultat: 'rembourse' }), 0);
  assert.equal(gainPari({ mise: 10, resultat: 'en_cours' }), null);
  const s = parisStats({ limiteMois: 30, paris: [
    { date: '2026-11-02', sport: 'Foot', mise: 10, cote: 2, resultat: 'gagne' },
    { date: '2026-11-10', sport: 'Foot', mise: 10, cote: 3, resultat: 'perdu' },
    { date: '2026-11-20', sport: 'Tennis', mise: 5, cote: 1.5, resultat: 'rembourse' },
    { date: '2026-11-29', sport: 'Tennis', mise: 5, cote: 1.8, resultat: 'en_cours' }] }, new Date(2026, 10, 30));
  assert.equal(s.net, 0);
  assert.equal(s.mises, 25);
  assert.equal(s.rendement, 0);
  assert.equal(s.reussite, 50);               // le remboursé ne compte pas
  assert.deepEqual(s.cagnotte.map((c) => c.net), [10, 0, 0]);
  assert.equal(s.enCours.length, 1);
  assert.equal(s.misesMois, 30);              // en cours compris : c'est de l'argent engagé
  assert.equal(s.etatLimite, 'attention');    // 30 / 30 → ≥ 80 %
  assert.deepEqual(s.parSport.Foot, { mises: 20, net: 0, n: 2 });
});

test('paris : limite dépassée, et carnet vide', () => {
  const s = parisStats({ limiteMois: 20, paris: [{ date: '2026-11-02', mise: 25, cote: 2, resultat: 'perdu' }] }, new Date(2026, 10, 30));
  assert.equal(s.etatLimite, 'depasse');
  const v = parisStats({});
  assert.equal(v.rendement, null);
  assert.equal(v.reussite, null);
  assert.equal(v.etatLimite, null);
});

const lectures = [
  { jour: '2026-11-30', theme: 'reseau', bts: true, importance: 'urgente' },
  { jour: '2026-11-30', theme: 'cybersecurite', bts: true },
  { jour: '2026-11-29', theme: 'reseau' },
  { jour: '2026-11-27', theme: 'finance' },
  { jour: '2026-10-01', theme: 'reseau' },
];
const lundi30 = new Date(2026, 10, 30, 20); // lundi 30 novembre 2026

test('lectures par thème du programme (30 jours, thèmes hors programme ignorés)', () => {
  const r = Object.fromEntries(lecturesParTheme(lectures, 30, lundi30).map((x) => [x.theme, x.n]));
  assert.deepEqual(r, { reseau: 2, systeme: 0, cybersecurite: 1, cloud: 0, developpement: 0, donnees: 0 });
});

test('calendrier : semaines du lundi au dimanche, finit aujourd’hui', () => {
  const c = calendrier(lectures, 2, lundi30);
  assert.equal(c[0].jour, '2026-11-23');
  assert.equal(c[0].jourSemaine, 0);
  assert.equal(c.at(-1).jour, '2026-11-30');
  assert.equal(c.at(-1).n, 2);
  assert.equal(c.at(-1).semaine, 1);
});

test('série de jours et semaine en cours', () => {
  assert.equal(serieJours(lectures, lundi30), 2);
  assert.equal(serieJours(lectures, new Date(2026, 11, 1, 9)), 2); // pas encore lu aujourd'hui : la série tient
  assert.deepEqual(semaine(lectures, lundi30), { lues: 2, bts: 2, urgentes: 1 });
});
