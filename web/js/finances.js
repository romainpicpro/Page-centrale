// Checklist finances : tâches du mois (remises à zéro le 1er) et dates clés.

import { lire, ecrire, nouvelId, exporter, importer } from './memoire.js';
import { moisCourant, joursRestants, libelleEcheance, dateCourte } from './temps.js';

const VIDE = { mois: '', taches: [], dates: [] };

/** Si on a changé de mois (heure locale), tout est décoché ; les textes restent. */
export function appliquerRemiseAZero(etat, maintenant = new Date()) {
  const mois = moisCourant(maintenant);
  if (etat.mois === mois) return etat;
  return { ...etat, mois, taches: etat.taches.map((t) => ({ ...t, faite: false })) };
}

export async function monterFinances() {
  const { el, $, vider, afficherToast, vibrer } = await import('./dom.js');
  const { ouvrir, fermer } = await import('./feuille.js');
  let edition = false;

  const charger = () => {
    const brut = lire('finances', VIDE);
    const etat = { ...VIDE, ...brut, taches: Array.isArray(brut.taches) ? brut.taches : [],
      dates: Array.isArray(brut.dates) ? brut.dates : [] };
    const apres = appliquerRemiseAZero(etat);
    if (apres !== etat) ecrire('finances', apres);
    return apres;
  };
  const sauver = (e) => { ecrire('finances', e); rendre(); };

  function formulaire(type, existant) {
    const estDate = type === 'date';
    ouvrir((zone) => {
      const texte = el('input', { id: 'f-texte', required: true, autocomplete: 'off', value: existant?.texte ?? '', autofocus: true,
        placeholder: estDate ? 'Offre Hello bank!' : 'Plan d’épargne PEA passé' });
      const quand = estDate ? el('input', { id: 'f-date', type: 'date', required: true, value: existant?.date ?? '' }) : null;
      const erreur = el('p', { class: 'champ-erreur', 'aria-live': 'polite' });
      vider(zone, el('form', {
        class: 'formulaire',
        onsubmit: (e) => {
          e.preventDefault();
          if (!texte.value.trim()) { erreur.textContent = 'Écris quelque chose.'; return; }
          if (estDate && !/^\d{4}-\d{2}-\d{2}$/.test(quand.value)) { erreur.textContent = 'Choisis une date.'; return; }
          const etat = charger();
          const liste = estDate ? 'dates' : 'taches';
          const objet = estDate ? { texte: texte.value.trim(), date: quand.value } : { texte: texte.value.trim() };
          etat[liste] = existant
            ? etat[liste].map((x) => (x.id === existant.id ? { ...x, ...objet } : x))
            : [...etat[liste], { id: nouvelId(), ...objet, ...(estDate ? {} : { faite: false }) }];
          sauver(etat);
          fermer();
          afficherToast(existant ? 'Modifié' : (estDate ? 'Date ajoutée' : 'Tâche ajoutée'));
        },
      },
      el('h2', { class: 'drawer-title' }, existant ? 'Modifier' : (estDate ? 'Nouvelle date clé' : 'Nouvelle tâche du mois')),
      el('label', { for: 'f-texte' }, estDate ? 'Quoi' : 'Tâche'), texte,
      estDate ? [el('label', { for: 'f-date' }, 'Jusqu’au'), quand] : el('p', { class: 'aide' }, 'Elle sera décochée automatiquement chaque 1er du mois.'),
      erreur,
      el('button', { class: 'primary-link', type: 'submit' }, existant ? 'Enregistrer' : 'Ajouter')));
    }, estDate ? 'Date clé' : 'Tâche du mois');
  }

  function supprimer(type, objet) {
    const avant = charger();
    const liste = type === 'date' ? 'dates' : 'taches';
    sauver({ ...avant, [liste]: avant[liste].filter((x) => x.id !== objet.id) });
    afficherToast(`« ${objet.texte} » supprimé`, () => sauver(avant));
  }

  const actions = (type, o) => el('span', { class: 'row-actions' },
    el('button', { type: 'button', class: 'mini inv', onclick: () => formulaire(type, o) }, 'Modifier'),
    el('button', { type: 'button', class: 'mini inv danger', onclick: () => supprimer(type, o) }, 'Supprimer'));

  function rendre() {
    const etat = charger();
    const faites = etat.taches.filter((t) => t.faite).length;
    const restantes = etat.taches.length - faites;
    $('#finance-counter').textContent = etat.taches.length ? `${faites}/${etat.taches.length}` : '';
    const badge = $('#badge-finances');
    badge.textContent = restantes ? String(restantes) : '';
    badge.hidden = !restantes;
    $('#edit-finances').textContent = edition ? 'Terminé' : 'Modifier';
    $('#edit-finances').hidden = !etat.taches.length && !etat.dates.length;

    const taches = etat.taches.map((t) => edition
      ? el('li', { class: 'check-item edition' }, el('span', {}, t.texte), actions('tache', t))
      : el('li', {}, el('label', { class: `check-item${t.faite ? ' done' : ''}` },
        el('input', { type: 'checkbox', class: 'sr-only', checked: t.faite,
          onchange: (e) => {
            const e2 = charger();
            sauver({ ...e2, taches: e2.taches.map((x) => (x.id === t.id ? { ...x, faite: e.target.checked } : x)) });
            if (e.target.checked) vibrer();
          } }),
        el('span', { class: 'check-box', 'aria-hidden': 'true' }, t.faite ? '✓' : ''),
        el('span', {}, t.texte))));

    const dates = [...etat.dates]
      .map((d) => ({ ...d, n: joursRestants(d.date) }))
      .sort((a, b) => a.n - b.n)
      .map((d) => el('div', { class: `deadline-row${d.n < 0 ? ' passe' : ''}${d.n >= 0 && d.n <= 7 ? ' proche' : ''}` },
        el('span', { class: 'deadline-texte' }, d.texte, el('small', {}, dateCourte(d.date))),
        edition ? actions('date', d) : el('span', { class: 'deadline-days' }, libelleEcheance(d.n))));

    const vide = !etat.taches.length && !etat.dates.length;
    vider($('#checklist'), vide ? el('li', { class: 'finance-vide' },
      el('p', {}, 'Ta checklist est vide.'),
      el('button', { type: 'button', class: 'mini inv plein', onclick: () => $('#import-file').click() }, 'Importer mes réglages de départ'))
      : taches);
    vider($('#deadlines'), dates);
    $('#deadlines').hidden = !dates.length;
    vider($('#finance-ajouts'), edition || vide ? [
      el('button', { type: 'button', class: 'mini inv', onclick: () => formulaire('tache') }, '+ Tâche'),
      el('button', { type: 'button', class: 'mini inv', onclick: () => formulaire('date') }, '+ Date clé')] : []);
  }

  $('#edit-finances').addEventListener('click', () => { edition = !edition; rendre(); });

  // Sauvegarde
  $('#export-btn').addEventListener('click', () => {
    const lien = el('a', {
      href: URL.createObjectURL(new Blob([exporter()], { type: 'application/json' })),
      download: 'page-centrale-sauvegarde.json',
    });
    document.body.append(lien);
    lien.click();
    setTimeout(() => { URL.revokeObjectURL(lien.href); lien.remove(); }, 1000);
    afficherToast('Sauvegarde téléchargée');
  });
  $('#import-btn').addEventListener('click', () => $('#import-file').click());
  $('#import-file').addEventListener('change', async (e) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    const r = importer(await f.text(), 'fusionner');
    afficherToast(r.message);
    if (r.ok) dispatchEvent(new Event('pc:donnees'));
  });

  addEventListener('pc:donnees', rendre);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) rendre(); });
  setInterval(() => { if (lire('finances', VIDE).mois !== moisCourant()) rendre(); }, 60e3);
  rendre();
}
