// Bourse : tes lignes (gardées dans ce navigateur), les alertes de forte variation,
// et la fiche d'une valeur avec l'analyse prudente de l'IA.

import { el, $, vider, afficherToast } from './dom.js';
import { lire, ecrire, nouvelId } from './memoire.js';
import { ouvrir, fermer } from './feuille.js';
import { courbes, euros, finaliser } from './graphiques.js';
import { jourLocal } from './calculs.js';
import { dateCourte } from './temps.js';
import { lesActus, ouvrirActu, definirBandeauInvest } from './actus.js';
import { lirePea } from './pea.js';

let marches = { genere_le: null, valeurs: [] };
export const mesLignes = () => lire('lignes', []);
const parSymbole = () => Object.fromEntries(marches.valeurs.map((v) => [v.symbole, v]));
const sansAccents = (t) => String(t).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const pct = (x, d = 2) => (x == null ? '—' : `${x > 0 ? '+' : ''}${x.toLocaleString('fr-FR', { maximumFractionDigits: d })} %`);
const fleche = (x) => (x > 0 ? '▲' : x < 0 ? '▼' : '=');
const prix = (v) => (v.type === 'indice' ? v.prix.toLocaleString('fr-FR', { maximumFractionDigits: 0 }) : euros(v.prix));

/** Alertes : tes lignes (et le CAC 40) qui bougent fort aujourd'hui. */
export function alertes() {
  const mes = new Set(mesLignes().map((l) => l.symbole));
  return marches.valeurs
    .filter((v) => (mes.has(v.symbole) || v.symbole === '^FCHI') && v.variation_jour != null && Math.abs(v.variation_jour) >= v.seuil)
    .map((v) => ({ v, niveau: Math.abs(v.variation_jour) >= 2 * v.seuil ? 'urgente' : 'importante' }))
    .sort((a, b) => Math.abs(b.v.variation_jour) - Math.abs(a.v.variation_jour));
}

function ligneAlerte({ v, niveau }) {
  return el('button', { type: 'button', class: `alerte-bourse niveau-${niveau}`, onclick: () => ouvrirValeur(v) },
    el('span', { class: `niveau niveau-${niveau}` }, niveau === 'urgente' ? 'Forte variation' : 'Variation'),
    el('span', { class: 'alerte-nom' }, v.nom),
    el('span', { class: `alerte-var ${v.variation_jour < 0 ? 'baisse' : 'hausse'}` }, `${fleche(v.variation_jour)} ${pct(v.variation_jour)}`),
    el('span', { class: 'alerte-suite' }, v.analyse ? 'Voir l’analyse ›' : 'Voir ›'));
}

export function bandeauAlertes() {
  const a = alertes();
  if (!a.length) return null;
  return el('div', { class: 'bandeau-bourse', role: 'region', 'aria-label': 'Alertes bourse' },
    el('p', { class: 'section-label' }, 'Bourse aujourd’hui'), a.map(ligneAlerte));
}

const NATURES = {
  mecanique: ['Baisse mécanique (dividende)', 'Le cours baisse d’à peu près le montant du dividende versé : ce n’est ni une vraie baisse ni une occasion.'],
  ponctuelle: ['Cause plutôt passagère', ''], durable: ['Cause plutôt durable', ''], incertaine: ['Cause incertaine', ''],
};

export function ouvrirValeur(v) {
  ouvrir((zone) => {
    const a = v.analyse;
    const lies = lesActus().filter((x) => (v.articles ?? []).includes(x.id));
    const nature = a ? NATURES[a.nature] ?? NATURES.incertaine : null;
    vider(zone,
      el('p', { class: 'drawer-meta' }, `${v.type === 'etf' ? 'ETF' : v.type === 'indice' ? 'Indice' : 'Action'} · ${v.symbole}`),
      el('h2', { class: 'drawer-title' }, v.nom),
      el('div', { class: 'tuiles' },
        el('div', { class: 'tuile' }, el('span', { class: 'tuile-nom' }, 'Cours'), el('span', { class: 'tuile-valeur' }, prix(v))),
        el('div', { class: `tuile ${v.variation_jour < 0 ? 'baisse' : 'hausse'}` }, el('span', { class: 'tuile-nom' }, 'Aujourd’hui'),
          el('span', { class: 'tuile-valeur' }, `${fleche(v.variation_jour)} ${pct(v.variation_jour, 1)}`)),
        el('div', { class: 'tuile' }, el('span', { class: 'tuile-nom' }, '1 mois'), el('span', { class: 'tuile-valeur' }, pct(v.variation_1m, 1)))),
      courbes({ titre: `Cours de ${v.nom} sur 30 séances`, hauteur: 150, format: (x) => (v.type === 'indice' ? x.toLocaleString('fr-FR', { maximumFractionDigits: 0 }) : euros(x)),
        series: [{ nom: 'Cours', classe: 'serie-1', points: (v.historique ?? []).map((h) => ({ date: h.date, y: h.close })) }] }),
      v.dividende_du_jour ? el('div', { class: 'bts-box' }, el('strong', {}, 'Dividende détaché aujourd’hui'),
        el('p', {}, `${euros(v.dividende_du_jour)} par action : le cours baisse mécaniquement d’autant, sans que l’entreprise vaille moins.`)) : null,
      a ? el('section', { class: 'analyse' },
        el('p', { class: 'section-label' }, 'Pour réfléchir (analyse de l’IA)'),
        el('p', { class: 'analyse-cause' }, a.cause),
        el('span', { class: `nature nature-${a.nature}` }, nature[0]), nature[1] ? el('p', { class: 'aide' }, nature[1]) : null,
        a.pour.length ? el('div', { class: 'analyse-bloc' }, el('strong', {}, 'Ce qui peut jouer pour'), el('ul', {}, a.pour.map((x) => el('li', {}, x)))) : null,
        a.contre.length ? el('div', { class: 'analyse-bloc' }, el('strong', {}, 'Les risques'), el('ul', {}, a.contre.map((x) => el('li', {}, x)))) : null,
        a.a_retenir ? el('div', { class: 'bts-box' }, el('strong', {}, 'À retenir pour ton PEA'), el('p', {}, a.a_retenir)) : null,
        el('p', { class: 'aide' }, `Confiance de l’analyse : ${a.confiance}. Ce n’est pas un conseil en investissement : la décision t’appartient.`))
        : Math.abs(v.variation_jour ?? 0) >= v.seuil
          ? el('p', { class: 'aide' }, 'L’analyse sera écrite au prochain passage du serveur (dans l’heure).') : null,
      lies.length ? el('div', {}, el('p', { class: 'section-label' }, 'Les actus liées'),
        el('div', { class: 'liste-actus' }, lies.map((x) => el('button', { type: 'button', class: 'actu-liee', onclick: () => ouvrirActu(x) },
          el('span', {}, x.titre), el('small', {}, x.source))))) : null,
      marches.genere_le ? el('p', { class: 'aide' }, `Cours du ${new Date(marches.genere_le).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}, avec quelques minutes de retard.`) : null);
    finaliser(zone);
  }, v.nom);
}

/** Choisir ses lignes (et, si on veut, le nombre de parts). */
export function choisirLignes() {
  ouvrir((zone) => {
    let lignes = mesLignes();
    const recherche = el('input', { type: 'search', class: 'search-input', placeholder: 'Rechercher (ex : total, world)…', autocomplete: 'off', 'aria-label': 'Rechercher une valeur' });
    const liste = el('ul', { class: 'liste-simple choix-lignes' });
    const rendre = () => {
      const q = sansAccents(recherche.value.trim());
      const vals = marches.valeurs.filter((v) => v.type !== 'indice' && (!q || sansAccents(`${v.nom} ${v.symbole}`).includes(q)));
      vider(liste, vals.map((v) => {
        const l = lignes.find((x) => x.symbole === v.symbole);
        const parts = el('input', { class: 'parts', inputmode: 'decimal', placeholder: 'parts', 'aria-label': `Nombre de parts de ${v.nom}`, value: l?.parts ?? '', hidden: !l });
        parts.addEventListener('change', () => { lignes = lignes.map((x) => (x.symbole === v.symbole ? { ...x, parts: Number(String(parts.value).replace(',', '.')) || null } : x)); });
        const coche = el('input', { type: 'checkbox', checked: !!l, 'aria-label': v.nom });
        coche.addEventListener('change', () => {
          lignes = coche.checked ? [...lignes, { symbole: v.symbole, parts: null }] : lignes.filter((x) => x.symbole !== v.symbole);
          parts.hidden = !coche.checked;
        });
        return el('li', {}, el('label', { class: 'choix' }, coche, el('span', {}, v.nom, el('small', {}, `${v.type === 'etf' ? 'ETF' : 'Action'} · ${prix(v)}`))), parts);
      }));
    };
    recherche.addEventListener('input', rendre);
    rendre();
    vider(zone, el('h2', { class: 'drawer-title' }, 'Mes lignes'),
      el('p', { class: 'aide' }, 'Coche ce que tu as dans ton PEA. Le nombre de parts est facultatif : il sert à estimer la valeur de ton PEA. Ta liste reste dans ce navigateur.'),
      recherche, liste,
      el('button', { type: 'button', class: 'primary-link', onclick: () => {
        ecrire('lignes', lignes); fermer(); afficherToast(`${lignes.length} ligne(s) suivie(s)`); dispatchEvent(new Event('pc:donnees'));
      } }, 'Enregistrer'));
  }, 'Mes lignes');
}

/** Bloc « Mes lignes » dans la carte PEA. */
export function blocLignes() {
  const lignes = mesLignes();
  const index = parSymbole();
  if (!marches.valeurs.length) {
    return el('p', { class: 'aide' }, 'Les cours de bourse arriveront au prochain passage du serveur.');
  }
  if (!lignes.length) {
    return el('div', { class: 'mes-lignes' }, el('p', { class: 'aide' }, 'Indique tes lignes pour être alerté quand elles bougent fort.'),
      el('button', { type: 'button', class: 'mini', onclick: choisirLignes }, 'Choisir mes lignes'));
  }
  let estimation = 0, complete = true;
  const items = lignes.map((l) => {
    const v = index[l.symbole];
    if (!v) { complete = false; return null; }
    if (l.parts) estimation += l.parts * v.prix; else complete = false;
    const spark = (v.historique ?? []).map((h) => h.close);
    return el('button', { type: 'button', class: 'ligne-bourse', onclick: () => ouvrirValeur(v) },
      el('span', { class: 'ligne-nom' }, v.nom, el('small', {}, l.parts ? `${l.parts} part${l.parts > 1 ? 's' : ''}` : prix(v))),
      mini(spark),
      el('span', { class: `ligne-var ${v.variation_jour < 0 ? 'baisse' : v.variation_jour > 0 ? 'hausse' : ''}` },
        el('b', {}, prix(v)), `${fleche(v.variation_jour)} ${pct(v.variation_jour)}`));
  });
  const especes = lirePea();
  return el('div', { class: 'mes-lignes' },
    el('div', { class: 'carte-entete' }, el('span', { class: 'section-label' }, 'Mes lignes'),
      el('button', { type: 'button', class: 'text-action', onclick: choisirLignes }, 'Modifier')),
    items,
    complete && estimation > 0 ? el('div', { class: 'estimation' },
      el('span', {}, 'Valeur estimée des titres : ', el('b', {}, euros(Math.round(estimation * 100) / 100))),
      el('button', { type: 'button', class: 'mini', onclick: () => {
        const pea = { ...especes };
        pea.valeurs = [...(pea.valeurs ?? []), { id: nouvelId(), date: jourLocal(new Date()), valeur: Math.round(estimation * 100) / 100 }];
        ecrire('pea', pea); afficherToast('Valeur notée (ajoute tes espèces si tu en as)'); dispatchEvent(new Event('pc:donnees'));
      } }, 'Noter comme valeur du jour')) : null);
}

/** Petite courbe sans axes, de la taille d'un mot. */
function mini(valeurs) {
  if (valeurs.length < 2) return el('span', { class: 'spark' });
  const min = Math.min(...valeurs), max = Math.max(...valeurs);
  const pts = valeurs.map((y, i) => `${((i / (valeurs.length - 1)) * 60).toFixed(1)},${(18 - ((y - min) / (max - min || 1)) * 16 - 1).toFixed(1)}`).join(' ');
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 60 18'); svg.setAttribute('class', 'spark'); svg.setAttribute('aria-hidden', 'true');
  const p = document.createElementNS(NS, 'polyline');
  p.setAttribute('points', pts); p.setAttribute('class', 'spark-trait');
  svg.append(p);
  return svg;
}

export async function chargerMarches() {
  try {
    const r = await fetch('data/marches.json', { cache: 'no-cache' });
    if (!r.ok) return;
    const d = await r.json();
    if (Array.isArray(d.valeurs)) marches = { genere_le: d.genere_le, valeurs: d.valeurs.filter((v) => v && v.symbole && Number.isFinite(v.prix)) };
    dispatchEvent(new Event('pc:marches'));
  } catch { /* pas de bourse : le reste marche */ }
}

export function monterBourse() {
  definirBandeauInvest(bandeauAlertes);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) chargerMarches(); });
  chargerMarches();
}
