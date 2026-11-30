// Graphiques en SVG, dessinés dans la page (aucune bibliothèque, aucune ressource externe).
// Règles : traits fins (2 px), légende dès 2 séries + étiquettes au bout des courbes,
// une seule échelle, infobulle au survol / au toucher, tableau des données pour l'accessibilité.

import { el } from './dom.js';

const NS = 'http://www.w3.org/2000/svg';
function s(tag, attrs = {}, ...enfants) {
  const n = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) if (v != null && v !== false) n.setAttribute(k, String(v));
  for (const e of enfants.flat()) if (e != null) n.append(e instanceof Node ? e : document.createTextNode(String(e)));
  return n;
}

export const euros = (x, signe = false) => `${signe && x > 0 ? '+' : ''}${Number(x).toLocaleString('fr-FR', { maximumFractionDigits: 2 })} €`;
const dateCourte = (j) => new Date(`${j}T12:00:00`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });

/** Graduations « rondes » entre min et max. */
function graduations(min, max, n = 3) {
  if (min === max) { min -= 1; max += 1; }
  const pas0 = (max - min) / n;
  const p = 10 ** Math.floor(Math.log10(pas0));
  const pas = [1, 2, 2.5, 5, 10].map((m) => m * p).find((x) => x >= pas0);
  const bas = Math.floor(min / pas) * pas;
  const haut = Math.ceil(max / pas) * pas;
  const t = [];
  for (let v = bas; v <= haut + pas / 2; v += pas) t.push(Math.round(v * 100) / 100);
  return t;
}

/**
 * Courbes sur une même échelle.
 * series = [{ nom, classe: 'serie-1'|'serie-2', pointille?, points: [{ date: 'AAAA-MM-JJ', y }] }]
 */
export function courbes({ series, titre, format = euros, zero = false, hauteur = 170 }) {
  const W = 340, H = hauteur, G = 44, D = 64, Hh = 12, B = 24;
  const toutes = series.flatMap((x) => x.points);
  const racine = el('figure', { class: 'graphe' });
  if (toutes.length < 2) {
    racine.append(el('p', { class: 'graphe-vide' }, 'Pas encore assez de données pour une courbe : il faut au moins deux dates.'));
    return racine;
  }
  const dates = [...new Set(toutes.map((p) => p.date))].sort();
  const t0 = new Date(dates[0]).getTime(), t1 = new Date(dates.at(-1)).getTime() || t0 + 1;
  const ys = toutes.map((p) => p.y).concat(zero ? [0] : []);
  const grad = graduations(Math.min(...ys), Math.max(...ys));
  const yMin = grad[0], yMax = grad.at(-1);
  const X = (d) => G + ((new Date(d).getTime() - t0) / Math.max(t1 - t0, 1)) * (W - G - D);
  const Y = (v) => Hh + (1 - (v - yMin) / (yMax - yMin || 1)) * (H - Hh - B);

  const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': titre, class: 'graphe-svg' });
  for (const v of grad) {
    svg.append(s('line', { x1: G, x2: W - D, y1: Y(v), y2: Y(v), class: v === 0 && zero ? 'axe-zero' : 'grille' }),
      s('text', { x: G - 6, y: Y(v) + 4, class: 'graduation', 'text-anchor': 'end' }, format(v).replace(' €', '')));
  }
  svg.append(s('text', { x: G, y: H - 6, class: 'graduation' }, dateCourte(dates[0])),
    s('text', { x: W - D, y: H - 6, class: 'graduation', 'text-anchor': 'end' }, dateCourte(dates.at(-1))));

  const etiquettes = [];
  for (const serie of series) {
    if (!serie.points.length) continue;
    const d = serie.points.map((p, i) => `${i ? 'L' : 'M'}${X(p.date).toFixed(1)},${Y(p.y).toFixed(1)}`).join(' ');
    svg.append(s('path', { d, class: `trait ${serie.classe}${serie.pointille ? ' pointille' : ''}` }));
    const fin = serie.points.at(-1);
    svg.append(s('circle', { cx: X(fin.date), cy: Y(fin.y), r: 4, class: `point ${serie.classe}` }));
    etiquettes.push({ y: Y(fin.y), x: X(fin.date) + 8, texte: format(fin.y), nom: serie.nom });
  }
  // étiquettes au bout des courbes, écartées si elles se chevauchent
  etiquettes.sort((a, b) => a.y - b.y);
  for (let i = 1; i < etiquettes.length; i++) etiquettes[i].y = Math.max(etiquettes[i].y, etiquettes[i - 1].y + 26);
  for (const e of etiquettes) {
    svg.append(s('text', { x: e.x, y: e.y - 2, class: 'etiquette-valeur' }, e.texte),
      s('text', { x: e.x, y: e.y + 11, class: 'etiquette-nom' }, e.nom));
  }

  // Survol / toucher : ligne verticale + infobulle
  const repere = s('line', { y1: Hh, y2: H - B, class: 'repere', visibility: 'hidden' });
  const zone = s('rect', { x: G, y: 0, width: W - G - D, height: H, class: 'zone-survol' });
  svg.append(repere, zone);
  const bulle = el('div', { class: 'bulle', hidden: true, role: 'status' });
  const montrer = (e) => {
    const r = svg.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * W;
    const d = dates.reduce((m, j) => (Math.abs(X(j) - x) < Math.abs(X(m) - x) ? j : m), dates[0]);
    repere.setAttribute('x1', X(d)); repere.setAttribute('x2', X(d)); repere.setAttribute('visibility', 'visible');
    const lignes = series.map((serie) => {
      const p = [...serie.points].reverse().find((q) => q.date <= d);
      return p ? el('span', { class: 'bulle-ligne' }, el('i', { class: `pastille ${serie.classe}` }), `${serie.nom} : `, el('b', {}, format(p.y))) : null;
    });
    bulle.replaceChildren(el('span', { class: 'bulle-date' }, dateCourte(d)), ...lignes);
    bulle.hidden = false;
    const gauche = (X(d) / W) * r.width;
    bulle.style.left = `${Math.min(Math.max(gauche, 70), r.width - 70)}px`;
  };
  zone.addEventListener('pointermove', montrer);
  zone.addEventListener('pointerdown', montrer);
  zone.addEventListener('pointerleave', () => { bulle.hidden = true; repere.setAttribute('visibility', 'hidden'); });

  const legende = series.length > 1 ? el('div', { class: 'legende' }, series.map((x) =>
    el('span', {}, el('i', { class: `pastille ${x.classe}${x.pointille ? ' pointille' : ''}` }), x.nom))) : null;

  racine.append(legende || '', el('div', { class: 'graphe-cadre' }, svg, bulle), tableau(series, format));
  return racine;
}

/** Le tableau des données, replié : lisible sans les couleurs. */
function tableau(series, format) {
  const dates = [...new Set(series.flatMap((x) => x.points.map((p) => p.date)))].sort();
  return el('details', { class: 'donnees' }, el('summary', {}, 'Voir les données'),
    el('table', {},
      el('thead', {}, el('tr', {}, el('th', {}, 'Date'), series.map((x) => el('th', {}, x.nom)))),
      el('tbody', {}, dates.map((d) => el('tr', {}, el('td', {}, dateCourte(d)),
        series.map((x) => { const p = x.points.find((q) => q.date === d); return el('td', {}, p ? format(p.y) : '—'); }))))));
}

/** Barres horizontales, une seule couleur (une grandeur par catégorie). */
export function barres(items, { unite = '', titre }) {
  const max = Math.max(1, ...items.map((x) => x.n));
  return el('figure', { class: 'barres', role: 'img', 'aria-label': `${titre} : ${items.map((x) => `${x.nom} ${x.n}`).join(', ')}` },
    items.map((x) => el('div', { class: 'barre-ligne', title: `${x.nom} : ${x.n}${unite}` },
      el('span', { class: 'barre-nom' }, x.nom),
      el('span', { class: 'barre-piste' }, el('span', { class: `barre${x.n ? '' : ' vide'}`, style: null, dataset: { largeur: String(Math.round((x.n / max) * 100)) } })),
      el('span', { class: 'barre-valeur' }, `${x.n}${unite}`))));
}

/** Calendrier de lecture : une case par jour, plus foncée quand tu lis plus. */
export function calendrierCases(cases, titre) {
  const max = Math.max(1, ...cases.map((c) => c.n));
  const niveau = (n) => (n === 0 ? 0 : Math.min(4, Math.ceil((n / max) * 4)));
  const semaines = Math.max(...cases.map((c) => c.semaine)) + 1;
  const grille = el('div', { class: 'calendrier', role: 'img', 'aria-label': titre, dataset: { semaines: String(semaines) } },
    cases.map((c) => el('span', {
      class: `jour-case n${niveau(c.n)}`, title: `${dateCourte(c.jour)} : ${c.n} actu${c.n > 1 ? 's' : ''} lue${c.n > 1 ? 's' : ''}`,
      dataset: { col: String(c.semaine + 1), lig: String(c.jourSemaine + 1) },
    })));
  return el('figure', { class: 'graphe' }, grille,
    el('div', { class: 'legende-sequence' }, 'Moins', [0, 1, 2, 3, 4].map((n) => el('span', { class: `jour-case n${n}` })), 'Plus'));
}

/** Applique les largeurs et positions calculées (les styles en ligne passent par JS, pas par le HTML). */
export function finaliser(racine) {
  for (const b of racine.querySelectorAll('.barre[data-largeur]')) b.style.width = `${b.dataset.largeur}%`;
  for (const c of racine.querySelectorAll('.jour-case[data-col]')) {
    c.style.gridColumn = c.dataset.col;
    c.style.gridRow = c.dataset.lig;
  }
  for (const g of racine.querySelectorAll('.calendrier[data-semaines]')) g.style.gridTemplateColumns = `repeat(${g.dataset.semaines}, 1fr)`;
}
