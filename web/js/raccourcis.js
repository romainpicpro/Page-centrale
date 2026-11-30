// Lanceur de raccourcis : recherche, tri par usage, ajout / modification / suppression.

import { lire, ecrire, nouvelId } from './memoire.js';

export const GROUPES = ['École', 'Travail', 'Argent', 'Perso'];

export const sansAccents = (t) => String(t).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

/** Le nom commence par le texte, puis un de ses mots, puis il le contient. */
export function filtrer(raccourcis, texte) {
  const q = sansAccents(texte);
  if (!q) return trier(raccourcis);
  const debut = [], mot = [], dedans = [];
  for (const r of trier(raccourcis)) {
    const n = sansAccents(r.nom);
    if (n.startsWith(q)) debut.push(r);
    else if (n.split(/[\s\-'’.]+/).some((m) => m.startsWith(q))) mot.push(r);
    else if (n.includes(q)) dedans.push(r);
  }
  return [...debut, ...mot, ...dedans];
}

/** Par groupe (École, Travail, Argent, Perso), puis les plus utilisés, puis l'ordre d'ajout. */
export function trier(raccourcis) {
  const g = (r) => { const i = GROUPES.indexOf(r.groupe); return i < 0 ? 99 : i; };
  return [...raccourcis].sort((a, b) => g(a) - g(b)
    || (b.utilisations || 0) - (a.utilisations || 0) || (a.ordre || 0) - (b.ordre || 0));
}

/** Complète « boursobank.com » en https://…, refuse javascript:, data:, etc. */
export function normaliserUrl(saisie) {
  let t = String(saisie || '').trim();
  if (!t) return null;
  if (!/^[a-z][a-z0-9+.-]*:/i.test(t)) t = `https://${t}`;
  try {
    const u = new URL(t);
    if (!['http:', 'https:'].includes(u.protocol) || !u.hostname) return null;
    return u.href;
  } catch {
    return null;
  }
}

// ── Affichage (navigateur uniquement) ──
let modeEdition = false;

export async function monterRaccourcis() {
  const { el, $, vider, afficherToast } = await import('./dom.js');
  const { ouvrir, fermer } = await import('./feuille.js');
  const recherche = $('#shortcut-search');
  const grille = $('#shortcuts');
  const charger = () => lire('raccourcis', []);
  const sauver = (l) => ecrire('raccourcis', l);

  function utiliser(r) {
    sauver(charger().map((x) => (x.id === r.id ? { ...x, utilisations: (x.utilisations || 0) + 1 } : x)));
  }

  function formulaire(existant) {
    ouvrir((zone) => {
      const nom = el('input', { id: 'f-nom', name: 'nom', required: true, autocomplete: 'off', value: existant?.nom ?? '', autofocus: true });
      const url = el('input', { id: 'f-url', name: 'url', inputmode: 'url', autocomplete: 'off', placeholder: 'boursobank.com', value: existant?.url ?? '' });
      const groupe = el('select', { id: 'f-groupe', name: 'groupe' },
        GROUPES.map((g) => el('option', { value: g, selected: g === (existant?.groupe ?? 'Perso') }, g)));
      const erreur = el('p', { class: 'champ-erreur', 'aria-live': 'polite' });
      const form = el('form', {
        class: 'formulaire',
        onsubmit: (e) => {
          e.preventDefault();
          const adresse = normaliserUrl(url.value);
          if (!nom.value.trim()) { erreur.textContent = 'Donne un nom au raccourci.'; nom.focus(); return; }
          if (!adresse) { erreur.textContent = 'Cette adresse ne marche pas. Exemple : boursobank.com'; url.focus(); return; }
          const l = charger();
          if (existant) {
            sauver(l.map((x) => (x.id === existant.id ? { ...x, nom: nom.value.trim(), url: adresse, groupe: groupe.value } : x)));
            afficherToast('Raccourci modifié');
          } else {
            sauver([...l, { id: nouvelId(), nom: nom.value.trim(), url: adresse, groupe: groupe.value,
              utilisations: 0, ordre: l.length }]);
            afficherToast('Raccourci ajouté');
          }
          fermer();
          rendre();
        },
      },
      el('h2', { class: 'drawer-title' }, existant ? 'Modifier le raccourci' : 'Nouveau raccourci'),
      el('label', { for: 'f-nom' }, 'Nom'), nom,
      el('label', { for: 'f-url' }, 'Adresse'), url,
      el('label', { for: 'f-groupe' }, 'Groupe'), groupe,
      erreur,
      el('button', { class: 'primary-link', type: 'submit' }, existant ? 'Enregistrer' : 'Ajouter'));
      vider(zone, form);
    }, existant ? 'Modifier le raccourci' : 'Nouveau raccourci');
  }

  function supprimer(r) {
    const avant = charger();
    sauver(avant.filter((x) => x.id !== r.id));
    rendre();
    afficherToast(`« ${r.nom} » supprimé`, () => { sauver(avant); rendre(); });
  }

  function tuile(r) {
    if (modeEdition) {
      return el('div', { class: 'shortcut-tile edition' },
        el('span', { class: 'shortcut-name' }, r.nom),
        el('span', { class: 'shortcut-group' }, r.groupe),
        el('span', { class: 'tile-actions' },
          el('button', { type: 'button', class: 'mini', onclick: () => formulaire(r), 'aria-label': `Modifier ${r.nom}` }, 'Modifier'),
          el('button', { type: 'button', class: 'mini danger', onclick: () => supprimer(r), 'aria-label': `Supprimer ${r.nom}` }, 'Supprimer')));
    }
    return el('a', { class: 'shortcut-tile', href: r.url, target: '_blank', rel: 'noopener noreferrer',
      onclick: () => utiliser(r) },
    el('span', { class: 'shortcut-name' }, r.nom), el('span', { class: 'shortcut-group' }, r.groupe));
  }

  function rendre() {
    const tous = charger();
    const l = filtrer(tous, recherche.value);
    const ajouter = el('button', { type: 'button', class: 'shortcut-tile ajouter', onclick: () => formulaire(null) },
      el('span', { class: 'shortcut-name' }, '+ Ajouter'), el('span', { class: 'shortcut-group' }, 'un raccourci'));
    let contenu;
    if (!tous.length) contenu = [ajouter];
    else if (!l.length) contenu = [el('p', { class: 'vide-court' }, `Aucun raccourci pour « ${recherche.value.trim()} »`)];
    else contenu = [...l.map(tuile), modeEdition || !recherche.value ? ajouter : null];
    vider(grille, contenu);
    const bouton = $('#edit-shortcuts');
    bouton.textContent = modeEdition ? 'Terminé' : 'Modifier';
    bouton.hidden = !tous.length;
  }

  recherche.addEventListener('input', rendre);
  recherche.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    const premier = filtrer(charger(), recherche.value)[0];
    if (premier && recherche.value.trim()) {
      utiliser(premier);
      window.open(premier.url, '_blank', 'noopener');
      recherche.value = '';
      rendre();
    }
  });
  addEventListener('keydown', (e) => {
    if (e.key === '/' && !e.target.closest('input, textarea, select') && !document.querySelector('#feuille:not([hidden])')) {
      e.preventDefault();
      recherche.focus();
    }
  });
  $('#edit-shortcuts').addEventListener('click', () => { modeEdition = !modeEdition; rendre(); });
  addEventListener('pc:donnees', rendre);
  rendre();
}
