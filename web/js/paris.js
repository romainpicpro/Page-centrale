// Carnet de paris : tu notes tes paris, la page fait le bilan honnête et surveille ta limite du mois.

import { el, $, vider, afficherToast, vibrer } from './dom.js';
import { lire, ecrire, nouvelId } from './memoire.js';
import { ouvrir, fermer } from './feuille.js';
import { parisStats, gainPari, jourLocal } from './calculs.js';
import { courbes, euros, finaliser } from './graphiques.js';
import { dateCourte } from './temps.js';

const VIDE = { limiteMois: null, paris: [] };
export const lireParis = () => ({ ...VIDE, ...lire('paris', VIDE) });
const nombre = (t) => Number(String(t).replace(/\s/g, '').replace(',', '.'));
const SPORTS = ['Foot', 'Tennis', 'Autre'];
const RESULTATS = { gagne: 'Gagné', perdu: 'Perdu', rembourse: 'Remboursé' };
const changer = () => dispatchEvent(new Event('pc:donnees'));

function nouveauPari() {
  ouvrir((zone) => {
    const libelle = el('input', { id: 'f-libelle', required: true, autocomplete: 'off', autofocus: true, placeholder: 'PSG gagne contre Lyon' });
    const sport = el('select', { id: 'f-sport' }, SPORTS.map((x) => el('option', { value: x }, x)));
    const mise = el('input', { id: 'f-mise', inputmode: 'decimal', required: true, autocomplete: 'off', placeholder: '5' });
    const cote = el('input', { id: 'f-cote', inputmode: 'decimal', required: true, autocomplete: 'off', placeholder: '1,85' });
    const date = el('input', { id: 'f-date', type: 'date', value: jourLocal(new Date()) });
    const erreur = el('p', { class: 'champ-erreur', 'aria-live': 'polite' });
    vider(zone, el('form', {
      class: 'formulaire',
      onsubmit: (e) => {
        e.preventDefault();
        const m = nombre(mise.value), c = nombre(cote.value);
        if (!libelle.value.trim()) { erreur.textContent = 'Décris ton pari en quelques mots.'; return; }
        if (!(m > 0 && m < 100000)) { erreur.textContent = 'La mise doit être un montant en euros.'; return; }
        if (!(c >= 1 && c < 1000)) { erreur.textContent = 'La cote doit être un nombre comme 1,85.'; return; }
        const carnet = lireParis();
        carnet.paris.push({ id: nouvelId(), date: date.value || jourLocal(new Date()), sport: sport.value,
          libelle: libelle.value.trim(), mise: m, cote: c, resultat: 'en_cours' });
        ecrire('paris', carnet);
        fermer();
        const s = parisStats(lireParis());
        afficherToast(s.etatLimite === 'depasse' ? 'Pari noté : ta limite du mois est dépassée' : 'Pari noté');
        changer();
      },
    },
    el('h2', { class: 'drawer-title' }, 'Nouveau pari'),
    el('label', { for: 'f-libelle' }, 'Le pari'), libelle,
    el('label', { for: 'f-sport' }, 'Sport'), sport,
    el('div', { class: 'deux-champs' },
      el('div', {}, el('label', { for: 'f-mise' }, 'Mise (€)'), mise),
      el('div', {}, el('label', { for: 'f-cote' }, 'Cote'), cote)),
    el('label', { for: 'f-date' }, 'Date'), date,
    erreur,
    el('button', { class: 'primary-link', type: 'submit' }, 'Enregistrer')));
  }, 'Nouveau pari');
}

function regler(p, resultat) {
  const avant = lireParis();
  ecrire('paris', { ...avant, paris: avant.paris.map((x) => (x.id === p.id ? { ...x, resultat } : x)) });
  vibrer();
  const g = gainPari({ ...p, resultat });
  afficherToast(`${RESULTATS[resultat]} : ${euros(g, true)}`, () => { ecrire('paris', avant); changer(); });
  changer();
}

function gerer() {
  ouvrir((zone) => {
    const carnet = lireParis();
    const limite = el('input', { id: 'f-limite', inputmode: 'decimal', autocomplete: 'off', placeholder: '30', value: carnet.limiteMois ?? '' });
    const supprimer = (p) => {
      const avant = lireParis();
      ecrire('paris', { ...avant, paris: avant.paris.filter((x) => x.id !== p.id) });
      fermer();
      afficherToast('Pari supprimé', () => { ecrire('paris', avant); changer(); });
      changer();
    };
    vider(zone,
      el('form', {
        class: 'formulaire',
        onsubmit: (e) => {
          e.preventDefault();
          const v = limite.value.trim() ? nombre(limite.value) : null;
          ecrire('paris', { ...lireParis(), limiteMois: v > 0 ? v : null });
          fermer(); afficherToast(v > 0 ? `Limite : ${euros(v)} par mois` : 'Limite retirée'); changer();
        },
      },
      el('h2', { class: 'drawer-title' }, 'Mes paris'),
      el('label', { for: 'f-limite' }, 'Limite de mises par mois (€)'), limite,
      el('p', { class: 'aide' }, 'La carte passe en orange à 80 % de ta limite, en rouge au-delà. Fixe-la à ce que tu acceptes de perdre.'),
      el('button', { class: 'primary-link', type: 'submit' }, 'Enregistrer la limite')),
      carnet.paris.length ? el('ul', { class: 'liste-simple' }, [...carnet.paris].reverse().map((p) => el('li', {},
        el('span', {}, p.libelle, el('small', {}, `${dateCourte(p.date)} · ${euros(p.mise)} à ${String(p.cote).replace('.', ',')} · ${RESULTATS[p.resultat] ?? 'En cours'}`)),
        el('button', { type: 'button', class: 'mini danger', onclick: () => supprimer(p) }, 'Supprimer')))) : null);
  }, 'Mes paris');
}

export function rendreParis() {
  const zone = $('#paris');
  const carnet = lireParis();
  const st = parisStats(carnet);
  const ajouter = el('button', { type: 'button', class: 'mini', onclick: nouveauPari }, '+ Pari');
  if (!st.n) {
    vider(zone, el('div', { class: 'carte-entete' }, el('h3', {}, 'Mes paris')),
      el('p', { class: 'aide' }, 'Note tes paris pour voir ton vrai bilan (gains moins pertes), et fixe-toi une limite par mois.'),
      el('div', { class: 'carte-actions' }, ajouter,
        el('button', { type: 'button', class: 'mini', onclick: gerer }, 'Fixer une limite')));
    return;
  }
  const libelleLimite = { ok: 'Dans ta limite', attention: 'Attention, proche de ta limite', depasse: 'Limite du mois dépassée' };
  vider(zone,
    el('div', { class: 'carte-entete' }, el('h3', {}, 'Mes paris'),
      el('button', { type: 'button', class: 'text-action', onclick: gerer }, 'Modifier')),
    st.limite ? el('div', { class: `jauge limite-${st.etatLimite}` },
      el('div', { class: 'jauge-texte' }, el('span', {}, `${st.etatLimite === 'ok' ? '' : '⚠ '}${libelleLimite[st.etatLimite]}`),
        el('span', { class: 'jauge-chiffre' }, `${euros(st.misesMois)} / ${euros(st.limite)}`)),
      el('div', { class: 'jauge-piste' }, el('span', { class: 'jauge-barre', dataset: { largeur: String(Math.min(100, Math.round((st.misesMois / st.limite) * 100))) } })))
      : null,
    el('div', { class: 'tuiles' },
      el('div', { class: `tuile ${st.net > 0 ? 'hausse' : st.net < 0 ? 'baisse' : ''}` }, el('span', { class: 'tuile-nom' }, 'Bilan total'),
        el('span', { class: 'tuile-valeur' }, euros(st.net, true))),
      el('div', { class: 'tuile' }, el('span', { class: 'tuile-nom' }, 'Rendement'),
        el('span', { class: 'tuile-valeur' }, st.rendement == null ? '—' : `${st.rendement > 0 ? '+' : ''}${Math.round(st.rendement).toLocaleString('fr-FR')} %`),
        el('span', { class: 'tuile-detail' }, 'pour 100 € misés')),
      el('div', { class: 'tuile' }, el('span', { class: 'tuile-nom' }, 'Réussite'),
        el('span', { class: 'tuile-valeur' }, st.reussite == null ? '—' : `${st.reussite} %`))),
    st.cagnotte.length >= 2 ? courbes({
      titre: 'Évolution de ton bilan de paris', zero: true, hauteur: 150,
      series: [{ nom: 'Bilan', classe: 'serie-1', points: st.cagnotte.map((c) => ({ date: c.date, y: c.net })) }],
    }) : null,
    st.enCours.length ? el('div', { class: 'en-cours' }, el('p', { class: 'section-label' }, `En cours (${st.enCours.length})`),
      st.enCours.map((p) => el('div', { class: 'pari' },
        el('span', { class: 'pari-texte' }, p.libelle, el('small', {}, `${p.sport} · ${euros(p.mise)} à ${String(p.cote).replace('.', ',')} → ${euros(p.mise * p.cote)}`)),
        el('span', { class: 'pari-boutons' },
          el('button', { type: 'button', class: 'mini ok', onclick: () => regler(p, 'gagne') }, 'Gagné'),
          el('button', { type: 'button', class: 'mini danger', onclick: () => regler(p, 'perdu') }, 'Perdu'),
          el('button', { type: 'button', class: 'mini', onclick: () => regler(p, 'rembourse') }, 'Remb.'))))) : null,
    el('div', { class: 'carte-actions' }, ajouter));
  for (const b of zone.querySelectorAll('.jauge-barre[data-largeur]')) b.style.width = `${b.dataset.largeur}%`;
  finaliser(zone);
}

export function monterParis() {
  addEventListener('pc:donnees', rendreParis);
  rendreParis();
}
