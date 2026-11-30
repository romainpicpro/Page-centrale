import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';

class FauxStockage {
  constructor() { this.m = new Map(); }
  getItem(k) { return this.m.has(k) ? this.m.get(k) : null; }
  setItem(k, v) { this.m.set(k, String(v)); }
}

const { lire, ecrire, exporter, importer } = await import('../js/memoire.js');

beforeEach(() => { globalThis.localStorage = new FauxStockage(); });

test('lire_json_corrompu_renvoie_defaut', () => {
  localStorage.setItem('pc.raccourcis', '{cassé');
  assert.deepEqual(lire('raccourcis', []), []);
});

test('stockage_indisponible_ne_plante_pas', () => {
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true, get() { throw new Error('SecurityError'); },
  });
  ecrire('x', { a: 1 });
  assert.deepEqual(lire('x', null), { a: 1 });
  delete globalThis.localStorage;
});

const SAUVEGARDE = {
  version: 1,
  raccourcis: [{ id: 'r1', nom: 'GitHub', url: 'https://github.com', groupe: 'Travail' }],
  finances: { taches: [{ id: 't1', texte: 'Plan PEA', faite: false }],
              dates: [{ id: 'd1', texte: 'Offre', date: '2026-12-08' }] },
  favoris: {},
};

test('export_puis_import_identique', () => {
  assert.equal(importer(JSON.stringify(SAUVEGARDE), 'remplacer').ok, true);
  const avant = JSON.parse(exporter());
  localStorage.m.clear();
  importer(JSON.stringify(avant), 'remplacer');
  const apres = JSON.parse(exporter());
  delete avant.exporte_le; delete apres.exporte_le;
  assert.deepEqual(apres, avant);
  assert.equal(apres.raccourcis[0].nom, 'GitHub');
});

test('import_fichier_invalide_ne_touche_rien', () => {
  ecrire('raccourcis', [{ id: 'a', nom: 'A', url: 'https://a', groupe: 'Perso' }]);
  for (const mauvais of ['pas du json', '{"version":2}', JSON.stringify({ version: 1, raccourcis: [{ nom: 3 }] })]) {
    assert.equal(importer(mauvais).ok, false);
  }
  assert.equal(lire('raccourcis', []).length, 1);
});

test('import_met_a_jour_un_element_modifie_ailleurs', () => {
  importer(JSON.stringify(SAUVEGARDE), 'fusionner');
  const renomme = structuredClone(SAUVEGARDE);
  renomme.raccourcis[0].nom = 'GitHub perso';
  renomme.finances.dates[0].date = '2026-12-15';
  importer(JSON.stringify(renomme), 'fusionner');
  assert.equal(lire('raccourcis', [])[0].nom, 'GitHub perso');
  assert.equal(lire('finances', {}).dates[0].date, '2026-12-15');
});

test('import_d_un_autre_mois_decoche', () => {
  const vieux = structuredClone(SAUVEGARDE);
  vieux.finances.mois = '2000-01';
  vieux.finances.taches[0].faite = true;
  importer(JSON.stringify(vieux), 'remplacer');
  assert.equal(lire('finances', {}).taches[0].faite, false);
});

test('import_refuse_url_javascript_et_favori_casse', () => {
  const piege = structuredClone(SAUVEGARDE);
  piege.raccourcis.push({ id: 'x', nom: 'X', url: 'javascript:alert(1)', groupe: 'Perso' });
  piege.favoris = { a: null, b: { id: 'b', titre: 'ok', lien: 'https://ok.fr' } };
  importer(JSON.stringify(piege), 'remplacer');
  assert.equal(lire('raccourcis', []).length, 1);
  assert.deepEqual(Object.keys(lire('favoris', {})), ['b']);
});

test('fusion_sans_doublons', () => {
  importer(JSON.stringify(SAUVEGARDE), 'fusionner');
  importer(JSON.stringify(SAUVEGARDE), 'fusionner');
  assert.equal(lire('raccourcis', []).length, 1);
  assert.equal(lire('finances', {}).taches.length, 1);
});
