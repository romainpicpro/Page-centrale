// Démarrage : thème, navigation téléphone, mode hors ligne.

import { $ } from './dom.js';
import { lire, ecrire } from './memoire.js';
import { monterFeuille } from './feuille.js';
import { monterActus, chargerActus, rendreFil } from './actus.js';
import { monterRaccourcis } from './raccourcis.js';
import { monterFinances } from './finances.js';
import { monterPea } from './pea.js';
import { monterParis } from './paris.js';
import { monterBilan } from './bilan.js';
import { monterBourse } from './bourse.js';

// ── Thème : suit le téléphone, sauf si on a choisi avec ◐ ──
const sombreSysteme = matchMedia('(prefers-color-scheme: dark)');
function appliquerTheme(anime = false) {
  const choix = lire('theme', null);
  const sombre = choix ? choix === 'sombre' : sombreSysteme.matches;
  const racine = document.documentElement;
  if (anime) {
    racine.classList.add('theme-anim');
    setTimeout(() => racine.classList.remove('theme-anim'), 350);
  }
  racine.dataset.theme = sombre ? 'dark' : 'light';
  $('meta[name="theme-color"]').content = sombre ? '#0E0E10' : '#F4F3F1';
  $('#theme-toggle').setAttribute('aria-label', sombre ? 'Passer en mode clair' : 'Passer en mode sombre');
}
sombreSysteme.addEventListener('change', () => appliquerTheme(true));

// ── Navigation téléphone : une vue à la fois ──
const VUES = ['actus', 'bilan', 'finances', 'raccourcis'];

// PC : la colonne principale montre le fil ou le bilan
function afficherVuePc(nom) {
  ecrire('vuePc', nom);
  document.body.dataset.vuePc = nom;
  for (const b of document.querySelectorAll('[data-vue-pc]')) b.setAttribute('aria-selected', String(b.dataset.vuePc === nom));
}
function afficherVue(nom) {
  if (!VUES.includes(nom)) nom = 'actus';
  ecrire('vue', nom);
  for (const s of document.querySelectorAll('[data-mobile-view]')) {
    s.classList.toggle('mobile-active', s.dataset.mobileView === nom);
  }
  for (const b of document.querySelectorAll('#mobile-nav button')) {
    const actif = b.dataset.target === nom;
    b.classList.toggle('active', actif);
    if (actif) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
  }
  scrollTo({ top: 0 });
}

function demarrer() {
  appliquerTheme();
  $('#theme-toggle').addEventListener('click', () => {
    ecrire('theme', document.documentElement.dataset.theme === 'dark' ? 'clair' : 'sombre');
    appliquerTheme(true);
  });
  for (const b of document.querySelectorAll('#mobile-nav button')) {
    b.addEventListener('click', () => afficherVue(b.dataset.target));
  }
  afficherVue(lire('vue', 'actus'));
  for (const b of document.querySelectorAll('[data-vue-pc]')) b.addEventListener('click', () => afficherVuePc(b.dataset.vuePc));
  afficherVuePc(lire('vuePc', 'fil'));

  // Fondu sous l'en-tête seulement quand du contenu passe dessous
  const entete = $('header.entete');
  const surveiller = () => entete.classList.toggle('defile', scrollY > 4);
  addEventListener('scroll', surveiller, { passive: true });
  surveiller();

  monterFeuille();
  monterActus();
  monterRaccourcis();
  monterFinances();
  monterPea();
  monterParis();
  monterBilan();
  monterBourse();
  addEventListener('pc:donnees', () => rendreFil());
  document.addEventListener('visibilitychange', () => { if (!document.hidden) chargerActus({ siVieux: true }); });

  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
}

demarrer();
