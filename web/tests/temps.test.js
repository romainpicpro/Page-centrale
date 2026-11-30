import test from 'node:test';
import assert from 'node:assert/strict';
import { ilYA, moisCourant, joursRestants, libelleEcheance } from '../js/temps.js';

const now = new Date(2026, 10, 29, 22, 0); // 29 nov. 2026 22 h, heure locale

test('ilYA : les 5 cas', () => {
  assert.equal(ilYA(new Date(2026, 10, 29, 21, 59, 30).toISOString(), now), "à l'instant");
  assert.equal(ilYA(new Date(2026, 10, 29, 21, 55).toISOString(), now), 'il y a 5 min');
  assert.equal(ilYA(new Date(2026, 10, 29, 20, 0).toISOString(), now), 'il y a 2 h');
  assert.equal(ilYA(new Date(2026, 10, 28, 23, 0).toISOString(), now), 'il y a 23 h');
  assert.equal(ilYA(new Date(2026, 10, 28, 10, 0).toISOString(), now), 'hier');
  assert.equal(ilYA(new Date(2026, 10, 26, 12, 0).toISOString(), now), 'il y a 3 j');
  assert.equal(ilYA('pas une date', now), '');
});

test('moisCourant en heure locale, y compris le 1er à minuit', () => {
  assert.equal(moisCourant(new Date(2026, 11, 1, 0, 1)), '2026-12');
  assert.equal(moisCourant(new Date(2026, 10, 30, 23, 59)), '2026-11');
});

test('j_moins_n : quelle que soit l\'heure', () => {
  assert.equal(joursRestants('2026-12-08', new Date(2026, 10, 29, 0, 5)), 9);
  assert.equal(joursRestants('2026-12-08', new Date(2026, 10, 29, 23, 55)), 9);
  assert.equal(libelleEcheance(9), 'J-9');
});

test('compte_a_rebours_jour_meme et date_depassee', () => {
  assert.equal(libelleEcheance(joursRestants('2026-11-29', now)), "Aujourd'hui");
  assert.equal(libelleEcheance(joursRestants('2026-11-26', now)), 'Passé');
});

test('dates lointaines lisibles', () => {
  assert.equal(libelleEcheance(joursRestants('2028-11-30', now)), '2 ans');
  assert.equal(libelleEcheance(240), '7 mois');
  assert.ok(Number.isNaN(joursRestants('', now)));
});
