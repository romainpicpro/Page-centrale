// Calculs de dates, toujours en heure locale (celle du téléphone ou du PC).

const JOUR = 86400000;

function minuitLocal(d) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

/** « à l'instant », « il y a 5 min », « il y a 2 h », « hier », « il y a 3 j » */
export function ilYA(dateIso, maintenant = new Date()) {
  const d = new Date(dateIso);
  if (Number.isNaN(d.getTime())) return '';
  const min = Math.floor((maintenant - d) / 60000);
  if (min < 1) return "à l'instant";
  if (min < 60) return `il y a ${min} min`;
  if (min < 24 * 60) return `il y a ${Math.floor(min / 60)} h`;
  const jours = Math.round((minuitLocal(maintenant) - minuitLocal(d)) / JOUR);
  if (jours === 1) return 'hier';
  return `il y a ${jours} j`;
}

/** "2026-11" : sert à savoir quand remettre la checklist à zéro. */
export function moisCourant(date = new Date()) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

/** Nombre de jours de calendrier entre aujourd'hui et une date "AAAA-MM-JJ". */
export function joursRestants(dateJour, maintenant = new Date()) {
  const [a, m, j] = String(dateJour).split('-').map(Number);
  if (!a || !m || !j) return NaN;
  return Math.round((new Date(a, m - 1, j) - minuitLocal(maintenant)) / JOUR);
}

/** "J-9", "Aujourd'hui", "Passé", ou "8 mois" / "2 ans" quand c'est loin. */
export function libelleEcheance(jours) {
  if (Number.isNaN(jours)) return '';
  if (jours < 0) return 'Passé';
  if (jours === 0) return "Aujourd'hui";
  if (jours <= 99) return `J-${jours}`;
  const mois = Math.floor(jours / 30.44);
  if (mois < 24) return `${mois} mois`;
  return `${Math.floor(mois / 12)} ans`;
}

/** "23:48" */
export function heure(dateIso) {
  const d = new Date(dateIso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
}

/** "8 déc. 2026" */
export function dateCourte(dateJour) {
  const [a, m, j] = String(dateJour).split('-').map(Number);
  if (!a) return '';
  return new Date(a, m - 1, j).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' });
}
