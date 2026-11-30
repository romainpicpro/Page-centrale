import test from 'node:test';
import assert from 'node:assert/strict';
import { sujetTrouve, niveau, estEssentiel, analyserSujets } from '../js/importance.js';

const a = (titre, importance = 'normale', points = []) => ({ titre, importance, condense: { points } });

test('sujet trouvé dans le titre ou le condensé, sans accents ni casse', () => {
  assert.equal(sujetTrouve(a('Mise à jour urgente de NGINX'), ['Nginx']), 'Nginx');
  assert.equal(sujetTrouve(a('Rien', 'normale', ['Ton PEA en profite']), ['pea']), 'pea');
  assert.equal(sujetTrouve(a('Le réseau Écoles'), ['ecoles']), 'ecoles');
});

test('mot entier seulement', () => {
  assert.equal(sujetTrouve(a('Soin de la peau'), ['PEA']), null);
  assert.equal(sujetTrouve(a('Faille dans Ubuntu 26.04'), ['Ubuntu 26.04']), 'Ubuntu 26.04');
});

test('niveau : pour toi relève une actu normale en importante, jamais l’inverse', () => {
  assert.equal(niveau(a('Proxmox 9 sort'), ['Proxmox']), 'importante');
  assert.equal(niveau(a('Proxmox 9 sort', 'urgente'), ['Proxmox']), 'urgente');
  assert.equal(niveau(a('Météo'), ['Proxmox']), 'normale');
  assert.equal(niveau({ titre: 'x', importance: 'bizarre' }, []), 'normale');
  assert.equal(estEssentiel(a('Faille', 'importante'), []), true);
});

test('analyserSujets nettoie la saisie', () => {
  assert.deepEqual(analyserSujets(' Ubuntu, nginx ,, NGINX ; PEA\nÉcole '), ['Ubuntu', 'nginx', 'PEA', 'École']);
});
