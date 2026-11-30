// Fil d'actus : onglets, lu / pas lu, favoris, et condensé dans la feuille.

import { el, $, vider, afficherToast } from './dom.js';
import { lire, ecrire } from './memoire.js';
import { ilYA, heure } from './temps.js';
import { ouvrir } from './feuille.js';

const ONGLETS = [
  ['tech', 'Tech / BTS', 'Tech'], ['invest', 'Investissement', 'Invest'], ['sport', 'Sport', 'Sport'], ['fav', 'Favoris', 'Favoris'],
];
const ETIQUETTES = ["Ce qui s'est passé", 'Pourquoi c’est important', 'Ce que ça change pour toi'];

let actus = [];
let erreurChargement = null;
let onglet = lire('onglet', 'tech');
let lus = new Set(lire('lus', []));
let favoris = lire('favoris', {});
let dernierChargement = 0;

const sauverLus = () => ecrire('lus', [...lus].slice(-3000));
const sauverFavoris = () => ecrire('favoris', favoris);

function liste() {
  if (onglet === 'fav') return Object.values(favoris).sort((a, b) => (a.date < b.date ? 1 : -1));
  return actus.filter((a) => a.onglet === onglet);
}

// ── En-tête : heure de mise à jour ──
function afficherStatut(genereLe) {
  const t = $('#maj');
  const pastille = $('#maj-pastille');
  if (!genereLe) { t.textContent = '—'; pastille.dataset.etat = 'vieux'; return; }
  t.textContent = heure(genereLe);
  const vieux = Date.now() - new Date(genereLe) > 2 * 3600e3;
  pastille.dataset.etat = vieux ? 'vieux' : 'ok';
  $('#statut').title = vieux
    ? `Pas de mise à jour depuis ${ilYA(genereLe).replace('il y a ', '')} : le serveur a peut-être un souci`
    : 'Dernière mise à jour des actus';
}

// ── Onglets ──
function placerIndicateur() {
  const actif = $(`#onglets [data-onglet="${onglet}"]`);
  const ind = $('#onglets .indicateur');
  if (!actif || !ind) return;
  ind.style.width = `${actif.offsetWidth}px`;
  ind.style.transform = `translateX(${actif.offsetLeft}px)`;
}

function rendreOnglets() {
  const barre = $('#onglets');
  vider(barre, el('span', { class: 'indicateur', 'aria-hidden': 'true' }),
    ONGLETS.map(([id, nom, court]) => el('button', {
      class: 'tab', type: 'button', role: 'tab', dataset: { onglet: id },
      'aria-selected': String(id === onglet),
      onclick: () => { onglet = id; ecrire('onglet', id); rendreOnglets(); rendreFil(); },
    }, el('span', { class: 'long' }, nom), el('span', { class: 'court', 'aria-hidden': 'true' }, court))));
  requestAnimationFrame(placerIndicateur);
}

// ── Fil ──
const IMAGE_LOCALE = /^img\/[A-Za-z0-9_-]+\.(jpg|png|webp|gif)$/;

function initiales(source) {
  return String(source).replace(/[^\p{L}\p{N} ]/gu, ' ').split(/\s+/).filter(Boolean)
    .slice(0, 2).map((m) => m[0].toUpperCase()).join('');
}

/** L'image de l'actu (servie par le serveur), ou un visuel coloré de secours. */
function visuel(a, classe) {
  const secours = () => el('span', { class: `visuel secours onglet-${a.onglet} ${classe}`, 'aria-hidden': 'true' },
    el('span', { class: 'visuel-initiales' }, initiales(a.source)));
  if (!a.image || !IMAGE_LOCALE.test(a.image)) return secours();
  const cadre = el('span', { class: `visuel ${classe}`, 'aria-hidden': 'true' });
  const img = el('img', { src: `data/${a.image}`, alt: '', loading: 'lazy', decoding: 'async' });
  img.addEventListener('error', () => cadre.replaceWith(secours()), { once: true });
  cadre.append(img);
  return cadre;
}

const accroche = (a) => a.condense?.accroche || a.condense?.points?.[0] || a.extrait || '';

function boutonFavori(a, classe = '') {
  const fav = !!favoris[a.id];
  return el('button', {
    class: `fav-btn${fav ? ' active' : ''} ${classe}`, type: 'button',
    'aria-label': fav ? 'Retirer des favoris' : 'Mettre en favori', 'aria-pressed': String(fav),
    onclick: () => basculerFavori(a),
  }, fav ? '★' : '☆');
}

function meta(a, lu) {
  return el('span', { class: 'article-meta' },
    lu ? null : el('span', { class: 'unread-dot', 'aria-label': 'Pas encore lu' }),
    el('span', { class: 'article-source' }, a.source),
    el('span', {}, ilYA(a.date)),
    a.condense?.bts ? el('span', { class: 'bts-tag' }, 'BTS SIO') : null);
}

function carteUne(a) {
  const lu = lus.has(a.id);
  return el('article', { class: `une${lu ? ' read' : ''}`, dataset: { id: a.id } },
    el('button', { class: 'article-main une-main', type: 'button', onclick: () => ouvrirActu(a) },
      visuel(a, 'visuel-une'),
      el('span', { class: 'une-texte' },
        el('span', { class: 'une-etiquette' }, 'À la une'),
        el('span', { class: 'article-title une-titre' }, a.titre),
        accroche(a) ? el('span', { class: 'accroche' }, accroche(a)) : null,
        meta(a, lu))),
    boutonFavori(a, 'sur-image'));
}

function ligne(a) {
  const lu = lus.has(a.id);
  const texte = accroche(a);
  return el('article', { class: `article-row${lu ? ' read' : ''}`, dataset: { id: a.id } },
    el('button', { class: 'article-main', type: 'button', onclick: () => ouvrirActu(a) },
      el('span', { class: 'article-texte' },
        meta(a, lu),
        el('span', { class: 'article-title' }, a.titre),
        texte ? el('span', { class: 'accroche' }, texte) : null),
      visuel(a, 'visuel-vignette')),
    boutonFavori(a, 'sur-vignette'));
}

/** « Aujourd'hui », « Hier », « Plus tôt » (heure locale). */
function jourDe(dateIso, maintenant = new Date()) {
  const d = new Date(dateIso);
  const minuit = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const ecart = Math.round((minuit(maintenant) - minuit(d)) / 86400000);
  return ecart <= 0 ? 'Aujourd’hui' : ecart === 1 ? 'Hier' : 'Plus tôt';
}

function filAvecUne(l) {
  if (onglet === 'fav') return l.map(ligne);
  // À la une : l'actu la plus récente qui a une image (parmi les 6 premières), sinon la première
  const une = l.slice(0, 6).find((a) => a.image) || l[0];
  const reste = l.filter((a) => a !== une);
  const blocs = [carteUne(une)];
  let jourCourant = null;
  for (const a of reste) {
    const j = jourDe(a.date);
    if (j !== jourCourant) {
      jourCourant = j;
      blocs.push(el('h3', { class: 'jour' }, j));
    }
    blocs.push(ligne(a));
  }
  return blocs;
}

function etatVide() {
  if (erreurChargement && !actus.length && onglet !== 'fav') {
    return el('div', { class: 'vide' },
      el('p', { class: 'vide-titre' }, erreurChargement),
      el('p', {}, 'Le programme des condensés tourne toutes les heures. Reviens un peu plus tard.'));
  }
  if (onglet === 'fav') {
    return el('div', { class: 'vide' }, el('p', { class: 'vide-titre' }, 'Pas encore de favoris'),
      el('p', {}, 'Touche ☆ sur une actu pour la garder ici, même après 14 jours.'));
  }
  return el('div', { class: 'vide' }, el('p', { class: 'vide-titre' }, 'Rien de neuf ici pour le moment'));
}

export function rendreFil() {
  const l = liste();
  vider($('#feed'), l.length ? filAvecUne(l) : etatVide());
  $('#mark-all-read').hidden = !l.some((a) => !lus.has(a.id));
}

function basculerFavori(a) {
  if (favoris[a.id]) delete favoris[a.id];
  else favoris[a.id] = a;
  sauverFavoris();
  rendreFil();
}

function toutLire() {
  const avant = new Set(lus);
  liste().forEach((a) => lus.add(a.id));
  sauverLus();
  rendreFil();
  afficherToast('Tout marqué comme lu', () => { lus = avant; sauverLus(); rendreFil(); });
}

// ── Condensé ──
/** Découpe un point du condensé en morceaux de texte et en mots du lexique cliquables. */
function texteAvecMots(texte, lexique, montrer) {
  const morceaux = [texte];
  for (const entree of lexique) {
    const mot = entree.mot.toLowerCase();
    for (let i = 0; i < morceaux.length; i++) {
      const m = morceaux[i];
      if (typeof m !== 'string') continue;
      const pos = m.toLowerCase().indexOf(mot);
      if (pos < 0) continue;
      const bouton = el('button', { class: 'mot', type: 'button', onclick: () => montrer(entree) },
        m.slice(pos, pos + mot.length));
      morceaux.splice(i, 1, m.slice(0, pos), bouton, m.slice(pos + mot.length));
      break;
    }
  }
  return morceaux.filter((m) => m !== '');
}

export function ouvrirActu(a) {
  lus.add(a.id);
  sauverLus();
  rendreFil();
  ouvrir((zone) => {
    const c = a.condense;
    const def = el('div', { class: 'lexicon-def', 'aria-live': 'polite' });
    let puces = [];
    const montrer = (entree) => {
      vider(def, el('strong', {}, `${entree.mot} : `), entree.definition);
      def.classList.add('visible');
      puces.forEach((p) => p.classList.toggle('active', p.textContent === entree.mot));
    };
    puces = (c?.lexique ?? []).map((e) => el('button', { class: 'chip', type: 'button', onclick: () => montrer(e) }, e.mot));

    vider(zone,
      a.image && IMAGE_LOCALE.test(a.image) ? visuel(a, 'visuel-feuille') : null,
      el('p', { class: 'drawer-meta' }, `${a.source} · ${ilYA(a.date)}`,
        c?.bts ? el('span', { class: 'bts-tag' }, 'BTS SIO') : null),
      el('h2', { class: 'drawer-title' }, a.titre),
      c?.accroche ? el('p', { class: 'drawer-accroche' }, c.accroche) : null,
      c ? el('ul', { class: 'summary-list' }, c.points.map((p, i) => el('li', {},
        el('strong', {}, ETIQUETTES[i]), texteAvecMots(p, c.lexique ?? [], montrer))))
        : el('div', { class: 'attente' },
          el('p', { class: 'attente-titre' }, 'Condensé bientôt disponible'),
          a.extrait ? el('p', {}, a.extrait) : null),
      c?.lien_bts ? el('div', { class: 'bts-box' }, el('strong', {}, 'Lien avec le BTS'), el('p', {}, c.lien_bts)) : null,
      puces.length ? el('div', {}, el('p', { class: 'section-label' }, 'Lexique'),
        el('div', { class: 'lexicon-chips' }, puces), def) : null,
      el('a', { class: 'primary-link', href: a.lien, target: '_blank', rel: 'noopener noreferrer' },
        'Lire l’article complet ↗'));
  }, 'Condensé de l’actu');
}

// ── Chargement ──
export async function chargerActus({ siVieux = false } = {}) {
  if (siVieux && Date.now() - dernierChargement < 5 * 60e3) return;
  dernierChargement = Date.now();
  try {
    const r = await fetch('data/actus.json', { cache: 'no-cache' });
    if (!r.ok) throw new Error(r.status === 404 ? 'absent' : `HTTP ${r.status}`);
    const d = await r.json();
    actus = Array.isArray(d.actus) ? d.actus.filter((a) => a && a.id && a.titre && /^https?:\/\//.test(a.lien)) : [];
    erreurChargement = actus.length ? null : 'Pas encore d’actus';
    afficherStatut(d.genere_le);
    // Les favoris gardent la version la plus récente de leur actu
    for (const a of actus) if (favoris[a.id]) favoris[a.id] = a;
    sauverFavoris();
  } catch (e) {
    erreurChargement = e.message === 'absent' ? 'Pas encore d’actus' : 'Impossible de charger les actus';
    afficherStatut(null);
  }
  rendreFil();
}

export function monterActus() {
  $('#mark-all-read').addEventListener('click', toutLire);
  addEventListener('pc:donnees', () => { favoris = lire('favoris', {}); });
  rendreOnglets();
  addEventListener('resize', placerIndicateur);
  rendreFil();
  chargerActus();
}
