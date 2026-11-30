// Panneau « Mon PEA » : tu notes tes versements et, de temps en temps, la valeur du PEA.
// Aucune connexion à la banque : tout reste dans ce navigateur.

import { el, $, vider, afficherToast } from './dom.js';
import { lire, ecrire, nouvelId } from './memoire.js';
import { ouvrir, fermer } from './feuille.js';
import { peaSerie, peaResume, peaCinqAns, jourLocal } from './calculs.js';
import { courbes, euros, finaliser } from './graphiques.js';
import { dateCourte } from './temps.js';
import { blocLignes, alertes, ouvrirValeur } from './bourse.js';

const VIDE = { ouverture: null, versements: [], valeurs: [] };
export const lirePea = () => ({ ...VIDE, ...lire('pea', VIDE) });
const nombre = (t) => Number(String(t).replace(/\s/g, '').replace(',', '.'));

function formulaire(type) {
  const titres = { versement: 'Nouveau versement', valeur: 'Valeur du PEA aujourd’hui', ouverture: 'Date d’ouverture du PEA' };
  ouvrir((zone) => {
    const date = el('input', { id: 'f-date', type: 'date', required: true, value: type === 'ouverture' ? (lirePea().ouverture ?? '') : jourLocal(new Date()) });
    const montant = type === 'ouverture' ? null
      : el('input', { id: 'f-montant', inputmode: 'decimal', autocomplete: 'off', required: true, autofocus: true, placeholder: type === 'versement' ? '100' : '1 250,40' });
    const erreur = el('p', { class: 'champ-erreur', 'aria-live': 'polite' });
    vider(zone, el('form', {
      class: 'formulaire',
      onsubmit: (e) => {
        e.preventDefault();
        if (!/^\d{4}-\d{2}-\d{2}$/.test(date.value)) { erreur.textContent = 'Choisis une date.'; return; }
        const pea = lirePea();
        if (type === 'ouverture') {
          pea.ouverture = date.value;
        } else {
          const m = nombre(montant.value);
          if (!Number.isFinite(m) || m <= 0 || m > 1e7) { erreur.textContent = 'Écris un montant en euros, par exemple 100 ou 1250,40.'; return; }
          if (type === 'versement') pea.versements.push({ id: nouvelId(), date: date.value, montant: m });
          else pea.valeurs.push({ id: nouvelId(), date: date.value, valeur: m });
        }
        ecrire('pea', pea);
        fermer();
        afficherToast(type === 'versement' ? 'Versement noté' : type === 'valeur' ? 'Valeur notée' : 'Date d’ouverture notée');
        dispatchEvent(new Event('pc:donnees'));
      },
    },
    el('h2', { class: 'drawer-title' }, titres[type]),
    type === 'valeur' ? el('p', { class: 'aide' }, 'Le montant total affiché par ta banque pour ton PEA (titres + espèces).') : null,
    type === 'ouverture' ? el('p', { class: 'aide' }, 'Elle sert à calculer tes 5 ans : après, la fiscalité du PEA devient bien plus avantageuse.') : null,
    montant ? [el('label', { for: 'f-montant' }, 'Montant (€)'), montant] : null,
    el('label', { for: 'f-date' }, 'Date'), date,
    erreur,
    el('button', { class: 'primary-link', type: 'submit' }, 'Enregistrer')));
  }, titres[type]);
}

function gerer() {
  ouvrir((zone) => {
    const pea = lirePea();
    const lignes = [
      ...pea.versements.map((v) => ({ ...v, type: 'versements', texte: `Versement ${euros(v.montant)}` })),
      ...pea.valeurs.map((v) => ({ ...v, type: 'valeurs', texte: `Valeur ${euros(v.valeur)}` })),
    ].sort((a, b) => b.date.localeCompare(a.date));
    const supprimer = (l) => {
      const avant = lirePea();
      ecrire('pea', { ...avant, [l.type]: avant[l.type].filter((x) => x.id !== l.id) });
      fermer();
      afficherToast(`${l.texte} supprimé`, () => { ecrire('pea', avant); dispatchEvent(new Event('pc:donnees')); });
      dispatchEvent(new Event('pc:donnees'));
    };
    vider(zone, el('h2', { class: 'drawer-title' }, 'Mon PEA'),
      el('button', { type: 'button', class: 'bouton-secondaire', onclick: () => formulaire('ouverture') },
        pea.ouverture ? `Ouvert le ${dateCourte(pea.ouverture)} : modifier` : 'Indiquer la date d’ouverture'),
      lignes.length ? el('ul', { class: 'liste-simple' }, lignes.map((l) => el('li', {},
        el('span', {}, l.texte, el('small', {}, dateCourte(l.date))),
        el('button', { type: 'button', class: 'mini danger', onclick: () => supprimer(l) }, 'Supprimer'))))
        : el('p', { class: 'aide' }, 'Aucun versement ni valeur pour l’instant.'));
  }, 'Mon PEA');
}

export function rendrePea() {
  const zone = $('#pea');
  const pea = lirePea();
  const r = peaResume(pea);
  const vide = !pea.ouverture && !pea.versements.length && !pea.valeurs.length;
  const boutons = el('div', { class: 'carte-actions' },
    el('button', { type: 'button', class: 'mini', onclick: () => formulaire('versement') }, '+ Versement'),
    el('button', { type: 'button', class: 'mini', onclick: () => formulaire('valeur') }, '+ Valeur du jour'));

  if (vide) {
    vider(zone, el('div', { class: 'carte-entete' }, el('h3', {}, 'Mon PEA')),
      el('p', { class: 'aide' }, 'Suis ton PEA ici : tes versements et sa valeur, notés à la main. Rien n’est relié à ta banque.'),
      el('button', { type: 'button', class: 'mini plein', onclick: () => formulaire('ouverture') }, 'Commencer'));
    return;
  }
  const serie = peaSerie(pea);
  const cinq = peaCinqAns(pea.ouverture);
  const al = alertes();
  const tendance = r.gain == null ? null : r.gain > 0 ? 'hausse' : r.gain < 0 ? 'baisse' : 'stable';
  vider(zone,
    el('div', { class: 'carte-entete' }, el('h3', {}, 'Mon PEA'),
      el('button', { type: 'button', class: 'text-action', onclick: gerer }, 'Modifier')),
    al.length ? el('div', { class: 'alertes-pea' }, al.map(({ v, niveau }) => el('button', {
      type: 'button', class: `alerte-courte niveau-${niveau}`, onclick: () => ouvrirValeur(v),
    }, `${v.variation_jour < 0 ? '▼' : '▲'} ${v.nom} ${v.variation_jour > 0 ? '+' : ''}${v.variation_jour.toLocaleString('fr-FR')} % aujourd’hui`, el('span', {}, '›')))) : null,
    el('div', { class: 'tuiles' },
      el('div', { class: 'tuile' }, el('span', { class: 'tuile-nom' }, 'Versé'), el('span', { class: 'tuile-valeur' }, euros(r.verse))),
      el('div', { class: 'tuile' }, el('span', { class: 'tuile-nom' }, 'Valeur'),
        el('span', { class: 'tuile-valeur' }, r.valeur == null ? '—' : euros(r.valeur)),
        r.dateValeur ? el('span', { class: 'tuile-detail' }, `au ${dateCourte(r.dateValeur).replace(/ \d{4}$/, '')}`) : null),
      el('div', { class: `tuile ${tendance ?? ''}` }, el('span', { class: 'tuile-nom' }, 'Gain'),
        el('span', { class: 'tuile-valeur' }, r.gain == null ? '—' : euros(r.gain, true)),
        r.gainPct == null ? null : el('span', { class: 'tuile-detail' }, `${tendance === 'hausse' ? '▲' : tendance === 'baisse' ? '▼' : '='} ${r.gainPct > 0 ? '+' : ''}${r.gainPct.toLocaleString('fr-FR')} %`))),
    courbes({
      titre: 'Valeur du PEA comparée à l’argent versé',
      series: [
        { nom: 'Valeur', classe: 'serie-1', points: serie.filter((p) => p.mesure).map((p) => ({ date: p.date, y: p.valeur })) },
        { nom: 'Versé', classe: 'serie-2', pointille: true, points: serie.map((p) => ({ date: p.date, y: p.verse })) },
      ],
    }),
    cinq ? el('div', { class: 'jauge' },
      el('div', { class: 'jauge-texte' }, el('span', {}, cinq.part >= 1 ? 'Tes 5 ans sont passés : fiscalité avantageuse ✓' : 'Avantage fiscal du PEA (5 ans)'),
        el('span', { class: 'jauge-chiffre' }, cinq.part >= 1 ? '' : `J-${cinq.joursRestants.toLocaleString('fr-FR')}`)),
      el('div', { class: 'jauge-piste', role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': String(Math.round(cinq.part * 100)) },
        el('span', { class: 'jauge-barre', dataset: { largeur: String(Math.max(1, Math.round(cinq.part * 100))) } })),
      el('small', {}, `Le ${dateCourte(cinq.fin)}`))
      : el('button', { type: 'button', class: 'text-action', onclick: () => formulaire('ouverture') }, 'Indiquer la date d’ouverture pour suivre tes 5 ans'),
    blocLignes(),
    boutons);
  for (const b of zone.querySelectorAll('.jauge-barre[data-largeur]')) b.style.width = `${b.dataset.largeur}%`;
  finaliser(zone);
}

export function monterPea() {
  addEventListener('pc:donnees', rendrePea);
  addEventListener('pc:marches', rendrePea);
  rendrePea();
}
