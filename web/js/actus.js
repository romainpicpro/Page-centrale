// Fil d'actus : onglets, lu / pas lu, favoris, et condensé dans la feuille.

import { el, $, vider, afficherToast } from './dom.js';
import { lire, ecrire } from './memoire.js';
import { ilYA, heure } from './temps.js';
import { ouvrir, fermer } from './feuille.js';
import { niveau, sujetTrouve, analyserSujets } from './importance.js';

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
let sujets = lire('sujets', []);
let essentiel = lire('essentiel', false);

const SUGGESTIONS = ['Ubuntu', 'Nginx', 'Tailscale', 'Proxmox', 'Fortinet', 'Windows Server', 'Active Directory',
  'Cisco', 'BoursoBank', 'PEA', 'ETF', 'Livret A', 'BCE'];

const sauverLus = () => ecrire('lus', [...lus].slice(-3000));
let bandeauInvest = () => null;
export const definirBandeauInvest = (fn) => { bandeauInvest = fn; };
export const lesActus = () => actus;
const sauverFavoris = () => ecrire('favoris', favoris);

function liste() {
  const l = onglet === 'fav'
    ? Object.values(favoris).sort((a, b) => (a.date < b.date ? 1 : -1))
    : actus.filter((a) => a.onglet === onglet);
  return essentiel && onglet !== 'fav' ? l.filter((a) => niveau(a, sujets) !== 'normale') : l;
}

const urgentesNonLues = (id) => actus.filter((a) => a.onglet === id && !lus.has(a.id) && niveau(a, sujets) === 'urgente').length;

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
    }, el('span', { class: 'long' }, nom), el('span', { class: 'court', 'aria-hidden': 'true' }, court),
    id !== 'fav' && urgentesNonLues(id) ? el('span', { class: 'tab-alerte', 'aria-label': 'actu urgente non lue' }) : null)));
  requestAnimationFrame(placerIndicateur);
}

// ── Fil ──
const IMAGE_LOCALE = /^img\/[A-Za-z0-9_-]+\.(jpg|png|webp|gif)$/;
const LOGO_LOCAL = /^logos\/[a-z0-9.-]+\.(png|ico|jpg|webp|gif)$/;
const aUneImage = (a) => !!a.image && IMAGE_LOCALE.test(a.image);

/** Petit logo du site (servi par le serveur), ou rien. */
function logoSource(a, classe = 'logo-source') {
  if (!a.logo || !LOGO_LOCAL.test(a.logo)) return null;
  const img = el('img', { class: classe, src: `data/${a.logo}`, alt: '', loading: 'lazy', decoding: 'async' });
  img.addEventListener('error', () => img.remove(), { once: true });
  return img;
}

function initiales(source) {
  return String(source).replace(/[^\p{L}\p{N} ]/gu, ' ').split(/\s+/).filter(Boolean)
    .slice(0, 2).map((m) => m[0].toUpperCase()).join('');
}

/** L'image de l'actu (servie par le serveur), ou un visuel coloré de secours. */
function visuel(a, classe) {
  const secours = () => el('span', { class: `visuel secours onglet-${a.onglet} ${classe}`, 'aria-hidden': 'true' },
    logoSource(a, 'logo-grand') || el('span', { class: 'visuel-initiales' }, initiales(a.source)));
  if (!aUneImage(a)) return secours();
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

function badges(a) {
  const n = niveau(a, sujets);
  const sujet = sujetTrouve(a, sujets);
  return [
    n === 'urgente' ? el('span', { class: 'niveau niveau-urgente' }, 'Urgent') : null,
    n === 'importante' && !sujet ? el('span', { class: 'niveau niveau-importante' }, 'Important') : null,
    sujet ? el('span', { class: 'niveau pour-toi', title: `Parle de « ${sujet} »` }, `Pour toi · ${sujet}`) : null,
  ];
}

function meta(a, lu) {
  return el('span', { class: 'article-meta' },
    lu ? null : el('span', { class: 'unread-dot', 'aria-label': 'Pas encore lu' }),
    el('span', { class: 'article-source' }, logoSource(a), a.source),
    el('span', {}, ilYA(a.date)),
    a.condense?.bts ? el('span', { class: 'bts-tag' }, 'BTS SIO') : null);
}

function carteUne(a) {
  const lu = lus.has(a.id);
  return el('article', { class: `une niveau-${niveau(a, sujets)}${lu ? ' read' : ''}`, dataset: { id: a.id } },
    el('button', { class: 'article-main une-main', type: 'button', onclick: () => ouvrirActu(a) },
      visuel(a, 'visuel-une'),
      el('span', { class: 'une-texte' },
        el('span', { class: 'une-etiquettes' },
          el('span', { class: 'une-etiquette' }, 'À la une'), badges(a)),
        el('span', { class: 'article-title une-titre' }, a.titre),
        accroche(a) ? el('span', { class: 'accroche' }, accroche(a)) : null,
        meta(a, lu))),
    boutonFavori(a, 'sur-image'));
}

function ligne(a) {
  const lu = lus.has(a.id);
  const texte = accroche(a);
  const photo = aUneImage(a);
  return el('article', { class: `article-row niveau-${niveau(a, sujets)}${lu ? ' read' : ''}${photo ? '' : ' sans-photo'}`, dataset: { id: a.id } },
    el('button', { class: 'article-main', type: 'button', onclick: () => ouvrirActu(a) },
      el('span', { class: 'article-texte' },
        badges(a).some(Boolean) ? el('span', { class: 'badges' }, badges(a)) : null,
        meta(a, lu),
        el('span', { class: 'article-title' }, a.titre),
        texte ? el('span', { class: 'accroche' }, texte) : null),
      photo ? visuel(a, 'visuel-vignette') : null),
    boutonFavori(a, photo ? 'sur-vignette' : 'en-ligne'));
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
  // À la une : une urgente non lue, sinon une importante non lue avec image,
  // sinon l'actu la plus récente qui a une image (parmi les 6 premières), sinon la première
  const recentes = l.slice(0, 15);
  const une = recentes.find((a) => !lus.has(a.id) && niveau(a, sujets) === 'urgente')
    || recentes.find((a) => !lus.has(a.id) && aUneImage(a) && niveau(a, sujets) === 'importante')
    || l.slice(0, 8).find(aUneImage) || l[0];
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
  if (essentiel) {
    return el('div', { class: 'vide' }, el('p', { class: 'vide-titre' }, 'Rien d’important pour le moment'),
      el('p', {}, 'Touche « Essentiel » pour revoir toutes les actus.'));
  }
  return el('div', { class: 'vide' }, el('p', { class: 'vide-titre' }, 'Rien de neuf ici pour le moment'));
}

function rendreOutils() {
  const b = $('#filtre-essentiel');
  b.setAttribute('aria-pressed', String(essentiel));
  $('#mes-sujets').textContent = sujets.length ? `Mes sujets (${sujets.length})` : 'Mes sujets';
}

function editerSujets() {
  ouvrir((zone) => {
    const champ = el('textarea', { id: 'f-sujets', rows: '3', autocomplete: 'off', autofocus: true,
      placeholder: 'Ubuntu, Nginx, PEA…' });
    champ.value = sujets.join(', ');
    const ajouter = (mot) => {
      const l = analyserSujets(champ.value);
      if (!l.some((x) => x.toLowerCase() === mot.toLowerCase())) l.push(mot);
      champ.value = l.join(', ');
    };
    vider(zone, el('form', {
      class: 'formulaire',
      onsubmit: (e) => {
        e.preventDefault();
        sujets = analyserSujets(champ.value);
        ecrire('sujets', sujets);
        fermer();
        rendreOnglets(); rendreFil();
        afficherToast(sujets.length ? `${sujets.length} sujet(s) suivi(s)` : 'Plus aucun sujet suivi');
      },
    },
    el('h2', { class: 'drawer-title' }, 'Mes sujets'),
    el('p', { class: 'aide' }, 'Les actus qui en parlent sont marquées « Pour toi » et comptent comme importantes. Sépare les mots par des virgules.'),
    el('label', { for: 'f-sujets' }, 'Mots suivis'), champ,
    el('p', { class: 'section-label' }, 'Idées'),
    el('div', { class: 'lexicon-chips' }, SUGGESTIONS.map((m) => el('button', { type: 'button', class: 'chip', onclick: () => ajouter(m) }, `+ ${m}`))),
    el('button', { class: 'primary-link', type: 'submit' }, 'Enregistrer')));
  }, 'Mes sujets');
}

export function rendreFil() {
  rendreOutils();
  const l = liste();
  vider($('#feed'), onglet === 'invest' ? bandeauInvest() : null, l.length ? filAvecUne(l) : etatVide());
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
  rendreOnglets(); rendreFil();
  afficherToast('Tout marqué comme lu', () => { lus = avant; sauverLus(); rendreOnglets(); rendreFil(); });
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

function noterLecture(a) {
  const lectures = lire('lectures', []);
  if (lectures.some((l) => l.id === a.id)) return;
  const d = new Date();
  const jour = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  lectures.push({ id: a.id, jour, onglet: a.onglet, theme: a.condense?.theme ?? null, bts: !!a.condense?.bts, importance: niveau(a, sujets) });
  ecrire('lectures', lectures.slice(-5000));
  dispatchEvent(new Event('pc:lecture'));
}

function noterMot(entree) {
  const mots = lire('mots', {});
  if (mots[entree.mot]) return;
  const d = new Date();
  mots[entree.mot] = { definition: entree.definition, jour: d.toISOString().slice(0, 10) };
  ecrire('mots', mots);
  dispatchEvent(new Event('pc:lecture'));
}

export function ouvrirActu(a) {
  lus.add(a.id);
  sauverLus();
  noterLecture(a);
  rendreOnglets();
  rendreFil();
  ouvrir((zone) => {
    const c = a.condense;
    const def = el('div', { class: 'lexicon-def', 'aria-live': 'polite' });
    let puces = [];
    const montrer = (entree) => {
      noterMot(entree);
      vider(def, el('strong', {}, `${entree.mot} : `), entree.definition);
      def.classList.add('visible');
      puces.forEach((p) => p.classList.toggle('active', p.textContent === entree.mot));
    };
    puces = (c?.lexique ?? []).map((e) => el('button', { class: 'chip', type: 'button', onclick: () => montrer(e) }, e.mot));

    vider(zone,
      aUneImage(a) ? visuel(a, 'visuel-feuille') : null,
      el('p', { class: 'drawer-meta' }, logoSource(a), `${a.source} · ${ilYA(a.date)}`,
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
  rendreOnglets();
  rendreFil();
}

export function monterActus() {
  $('#mark-all-read').addEventListener('click', toutLire);
  $('#filtre-essentiel').addEventListener('click', () => {
    essentiel = !essentiel; ecrire('essentiel', essentiel); rendreFil();
  });
  $('#mes-sujets').addEventListener('click', editerSujets);
  addEventListener('pc:marches', () => { if (onglet === 'invest') rendreFil(); });
  addEventListener('pc:donnees', () => { favoris = lire('favoris', {}); sujets = lire('sujets', []); rendreOnglets(); });
  rendreOnglets();
  addEventListener('resize', placerIndicateur);
  rendreFil();
  chargerActus();
}
