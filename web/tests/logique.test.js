import test from 'node:test';
import assert from 'node:assert/strict';
import { filtrer, trier, normaliserUrl } from '../js/raccourcis.js';
import { appliquerRemiseAZero } from '../js/finances.js';

const R = [
  { id: '1', nom: 'GitHub', url: 'https://github.com', groupe: 'Travail', utilisations: 1, ordre: 0 },
  { id: '2', nom: 'Boulanger', url: 'https://boulanger.com', groupe: 'Argent', utilisations: 0, ordre: 1 },
  { id: '3', nom: 'Ma Bourse en ligne', url: 'https://exemple.fr', groupe: 'Argent', utilisations: 5, ordre: 2 },
  { id: '4', nom: 'École numérique', url: 'https://ent.fr', groupe: 'École', utilisations: 0, ordre: 3 },
];

test('bou_trouve_le_nom_qui_commence_par_bou (commence par, avant contient)', () => {
  assert.deepEqual(filtrer(R, 'bou').map((r) => r.id), ['2', '3']);
});

test('accents_ignores', () => {
  assert.deepEqual(filtrer(R, 'ecole').map((r) => r.id), ['4']);
  assert.deepEqual(filtrer(R, '  ').length, 4);
});

test('plus_utilises_en_premier, groupes dans l’ordre', () => {
  assert.deepEqual(trier(R).map((r) => r.id), ['4', '1', '3', '2']);
});

test('url_sans_https_completee et url_javascript_refusee', () => {
  assert.equal(normaliserUrl('boulanger.com'), 'https://boulanger.com/');
  assert.equal(normaliserUrl(' https://a.fr/x '), 'https://a.fr/x');
  assert.equal(normaliserUrl('http://192.168.1.10:8006'), 'http://192.168.1.10:8006/');
  assert.equal(normaliserUrl('javascript:alert(1)'), null);
  assert.equal(normaliserUrl('data:text/html,x'), null);
  assert.equal(normaliserUrl(''), null);
});

test('remise_a_zero_au_changement_de_mois', () => {
  const etat = { mois: '2026-12', taches: [{ id: 't', texte: 'PEA', faite: true }], dates: [] };
  const apres = appliquerRemiseAZero(etat, new Date(2027, 0, 1, 0, 1));
  assert.equal(apres.mois, '2027-01');
  assert.deepEqual(apres.taches, [{ id: 't', texte: 'PEA', faite: false }]);
});

test('pas_de_remise_dans_le_meme_mois', () => {
  const etat = { mois: '2026-12', taches: [{ id: 't', texte: 'PEA', faite: true }], dates: [] };
  assert.equal(appliquerRemiseAZero(etat, new Date(2026, 11, 31, 23, 59)).taches[0].faite, true);
});
