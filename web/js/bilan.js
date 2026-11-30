// Écran « Bilan » : ta semaine, ta régularité de lecture, le programme SISR, ton lexique.

import { el, $, vider } from './dom.js';
import { lire } from './memoire.js';
import { ouvrir } from './feuille.js';
import { semaine, serieJours, calendrier, lecturesParTheme, peaResume, parisStats } from './calculs.js';
import { barres, calendrierCases, euros, finaliser } from './graphiques.js';
import { lirePea } from './pea.js';
import { lireParis } from './paris.js';
import { bandeauAlertes } from './bourse.js';

const tuile = (nom, valeur, detail, classe = '') => el('div', { class: `tuile ${classe}` },
  el('span', { class: 'tuile-nom' }, nom), el('span', { class: 'tuile-valeur' }, valeur),
  detail ? el('span', { class: 'tuile-detail' }, detail) : null);

function lexique() {
  ouvrir((zone) => {
    const mots = Object.entries(lire('mots', {})).sort((a, b) => a[0].localeCompare(b[0], 'fr'));
    vider(zone, el('h2', { class: 'drawer-title' }, `Ton lexique (${mots.length})`),
      mots.length ? el('dl', { class: 'lexique-liste' }, mots.map(([mot, m]) => [el('dt', {}, mot), el('dd', {}, m.definition)]))
        : el('p', { class: 'aide' }, 'Touche un mot souligné dans un condensé : il s’ajoute ici.'));
  }, 'Ton lexique');
}

export function rendreBilan() {
  const zone = $('#bilan-contenu');
  const lectures = lire('lectures', []);
  const sem = semaine(lectures);
  const serie = serieJours(lectures);
  const pea = peaResume(lirePea());
  const paris = parisStats(lireParis());
  const fin = lire('finances', { taches: [] });
  const faites = (fin.taches ?? []).filter((t) => t.faite).length;
  const themes = lecturesParTheme(lectures, 30);
  const moinsLus = themes.filter((t) => t.n === Math.min(...themes.map((x) => x.n))).map((t) => t.nom);
  const mots = Object.entries(lire('mots', {})).sort((a, b) => (b[1].jour ?? '').localeCompare(a[1].jour ?? ''));

  const bourse = bandeauAlertes();
  vider(zone,
    bourse ? el('section', { class: 'carte' }, bourse) : null,
    el('section', { class: 'carte' },
      el('div', { class: 'carte-entete' }, el('h3', {}, 'Ta semaine')),
      el('div', { class: 'tuiles tuiles-4' },
        tuile('Actus lues', String(sem.lues), sem.bts ? `dont ${sem.bts} BTS` : null),
        tuile('Série', `${serie} j`, serie > 1 ? 'd’affilée' : null),
        tuile('Obligations', fin.taches?.length ? `${faites}/${fin.taches.length}` : '—', 'ce mois'),
        tuile('Urgentes lues', String(sem.urgentes)),
        pea.gain != null ? tuile('PEA', euros(pea.gain, true), `${pea.gainPct > 0 ? '+' : ''}${pea.gainPct?.toLocaleString('fr-FR')} %`, pea.gain > 0 ? 'hausse' : pea.gain < 0 ? 'baisse' : '') : null,
        paris.n ? tuile('Paris ce mois', euros(paris.netMois, true), paris.limite ? `${euros(paris.misesMois)} misés / ${euros(paris.limite)}` : null,
          paris.etatLimite === 'depasse' ? 'baisse' : '') : null)),
    el('section', { class: 'carte' },
      el('div', { class: 'carte-entete' }, el('h3', {}, 'Ta régularité'), el('span', { class: 'carte-note' }, '12 dernières semaines')),
      calendrierCases(calendrier(lectures, 12), 'Nombre d’actus lues par jour sur 12 semaines')),
    el('section', { class: 'carte' },
      el('div', { class: 'carte-entete' }, el('h3', {}, 'Programme SISR'), el('span', { class: 'carte-note' }, '30 derniers jours')),
      barres(themes, { titre: 'Actus lues par thème du programme' }),
      lectures.length ? el('p', { class: 'aide' }, `À creuser : ${moinsLus.slice(0, 3).join(', ')}.`) : null),
    el('section', { class: 'carte' },
      el('div', { class: 'carte-entete' }, el('h3', {}, 'Ton lexique'),
        el('button', { type: 'button', class: 'text-action', onclick: lexique }, mots.length ? `Tout voir (${mots.length})` : 'Comment ça marche')),
      mots.length ? el('div', { class: 'lexicon-chips' }, mots.slice(0, 10).map(([mot]) => el('span', { class: 'chip statique' }, mot)))
        : el('p', { class: 'aide' }, 'Les mots que tu touches dans les condensés s’ajoutent ici, pour réviser.')));
  finaliser(zone);
}

export function monterBilan() {
  for (const ev of ['pc:donnees', 'pc:lecture', 'pc:marches']) addEventListener(ev, rendreBilan);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) rendreBilan(); });
  rendreBilan();
}
