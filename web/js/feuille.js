// La « feuille » : le panneau du condensé et des formulaires.
// Téléphone : elle monte du bas, suit le doigt et se ferme d'un geste vers le bas.
// PC : elle arrive de la droite et repart à droite.

import { $, mouvementReduit, surTelephone } from './dom.js';
import { ressort, projeter, elastique } from './ressort.js';

let feuille, voile, contenu, anim = null, position = 0, taille = 1, ouverte = false, enFermeture = false, focusAvant = null;

const axe = () => (surTelephone() ? 'Y' : 'X');

function appliquer(p) {
  position = p;
  if (mouvementReduit()) return;
  feuille.style.transform = `translate${axe()}(${p}px)`;
  voile.style.opacity = String(Math.max(0, Math.min(1, 1 - p / taille)));
}

function mesurer() {
  taille = (axe() === 'Y' ? feuille.offsetHeight : feuille.offsetWidth) || 1;
}

let minuteurReduit = 0;

function animerVers(cible, vitesse = 0, fin) {
  anim?.arreter();
  clearTimeout(minuteurReduit);
  if (mouvementReduit()) {
    position = cible;
    feuille.classList.toggle('visible', cible === 0);
    voile.classList.toggle('visible', cible === 0);
    if (fin) minuteurReduit = setTimeout(fin, 200);
    return;
  }
  anim = ressort({ de: position, vers: cible, vitesse, reponse: 0.35, amortissement: 1, surImage: appliquer, fin });
}

function cacher() {
  enFermeture = false;
  feuille.hidden = true;
  voile.hidden = true;
  ouverte = false;
  for (const n of document.querySelectorAll('[data-inerte]')) n.inert = false;
  focusAvant?.focus?.({ preventScroll: true });
}

export function ouvrir(construire, etiquette = 'Détails') {
  construire(contenu);
  contenu.scrollTop = 0;
  feuille.setAttribute('aria-label', etiquette);
  if (ouverte && !enFermeture) return;
  if (!ouverte) {
    focusAvant = document.activeElement;
    feuille.hidden = false;
    voile.hidden = false;
    for (const n of document.querySelectorAll('[data-inerte]')) n.inert = true;
    mesurer();
    appliquer(taille); // part de l'extérieur de l'écran
  }
  ouverte = true;
  enFermeture = false; // rouverte pendant qu'elle se fermait : elle repart de là où elle est
  history.pushState({ feuille: true }, '');
  requestAnimationFrame(() => {
    animerVers(0);
    (contenu.querySelector('[autofocus]') || feuille.querySelector('.feuille-fermer'))?.focus({ preventScroll: true });
  });
}

/** Ferme la feuille (en passant par l'historique, pour que le bouton retour du téléphone marche aussi). */
export function fermer() {
  if (!ouverte) return;
  if (history.state?.feuille) history.back();
  else fermerVraiment();
}

function fermerVraiment(vitesse = 0) {
  if (!ouverte || enFermeture) return;
  enFermeture = true;
  mesurer();
  animerVers(taille, vitesse, cacher);
}

export const estOuverte = () => ouverte && !enFermeture;

function brancherGeste(zone) {
  let depart = null, p0 = 0, historique = [];
  zone.addEventListener('pointerdown', (e) => {
    if (!surTelephone() || e.button !== 0 || e.target.closest('button, a, input')) return;
    anim?.arreter(); // on rattrape la feuille en vol…
    enFermeture = false; // …même si elle était en train de partir
    zone.setPointerCapture(e.pointerId);
    mesurer();
    depart = e.clientY; p0 = position; historique = [{ y: e.clientY, t: e.timeStamp }];
  });
  zone.addEventListener('pointermove', (e) => {
    if (depart == null) return;
    const brut = p0 + (e.clientY - depart);
    appliquer(brut < 0 ? elastique(brut, taille) : brut);
    historique.push({ y: e.clientY, t: e.timeStamp });
    if (historique.length > 6) historique.shift();
  });
  const lacher = (e) => {
    if (depart == null) return;
    depart = null;
    const a = historique[0], b = historique.at(-1);
    const vitesse = b.t > a.t ? ((b.y - a.y) / (b.t - a.t)) * 1000 : 0; // px/s
    const arrivee = position + projeter(vitesse);
    if (arrivee > taille / 2) {
      enFermeture = true;
      animerVers(taille, vitesse, cacher); // garde la vitesse du doigt
      if (history.state?.feuille) history.back(); // ignoré par popstate : déjà en fermeture
    } else {
      animerVers(0, vitesse);
      if (!history.state?.feuille) history.pushState({ feuille: true }, ''); // le bouton retour marche encore
    }
  };
  zone.addEventListener('pointerup', lacher);
  zone.addEventListener('pointercancel', lacher);
}

export function monterFeuille() {
  feuille = $('#feuille');
  voile = $('#voile');
  contenu = $('#feuille-contenu');
  voile.addEventListener('click', fermer);
  feuille.querySelector('.feuille-fermer').addEventListener('click', fermer);
  brancherGeste(feuille.querySelector('.feuille-tete'));
  addEventListener('popstate', () => { if (ouverte) fermerVraiment(); });
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && ouverte) fermer(); });
  matchMedia('(max-width: 860px)').addEventListener('change', () => {
    if (!ouverte) return;
    feuille.style.transform = '';
    mesurer();
    appliquer(0);
  });
}
