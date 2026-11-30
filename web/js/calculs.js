// Calculs du tableau de bord (PEA, paris, lectures). Logique pure, sans affichage.

const JOUR = 86400000;
const jourLocal = (d) => {
  const x = new Date(d);
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
};
const deJour = (j) => { const [a, m, d] = j.split('-').map(Number); return new Date(a, m - 1, d); };
const arrondi = (x) => Math.round(x * 100) / 100;

export { jourLocal };

// ── PEA ──────────────────────────────────────────────────────────

/**
 * Série mensuelle : argent versé cumulé, et dernière valeur connue du PEA.
 * pea = { versements: [{date, montant}], valeurs: [{date, valeur}] }
 */
export function peaSerie(pea) {
  const versements = [...(pea.versements ?? [])].sort((a, b) => a.date.localeCompare(b.date));
  const valeurs = [...(pea.valeurs ?? [])].sort((a, b) => a.date.localeCompare(b.date));
  const dates = [...new Set([...versements, ...valeurs].map((x) => x.date))].sort();
  let verse = 0, iv = 0, valeur = null;
  const points = [];
  for (const d of dates) {
    while (iv < versements.length && versements[iv].date <= d) verse += Number(versements[iv++].montant) || 0;
    const v = valeurs.filter((x) => x.date === d).at(-1);
    if (v) valeur = Number(v.valeur);
    points.push({ date: d, verse: arrondi(verse), valeur: valeur == null ? null : arrondi(valeur), mesure: !!v });
  }
  return points;
}

/** Les chiffres du jour : versé, valeur, gain en € et en %. */
export function peaResume(pea) {
  const s = peaSerie(pea);
  const verse = s.length ? s.at(-1).verse : 0;
  const derniere = [...s].reverse().find((p) => p.mesure); // une valeur vraiment notée ce jour-là
  if (!derniere) return { verse, valeur: null, gain: null, gainPct: null, dateValeur: null };
  // gain comparé à ce qui était versé à la date de la dernière valeur
  const gain = arrondi(derniere.valeur - derniere.verse);
  return { verse, valeur: derniere.valeur, gain, gainPct: derniere.verse ? arrondi((gain / derniere.verse) * 100) : null,
    dateValeur: derniere.date };
}

/** Les 5 ans du PEA : date, part du chemin parcourue (0 à 1), jours restants. */
export function peaCinqAns(ouverture, maintenant = new Date()) {
  if (!ouverture) return null;
  const debut = deJour(ouverture);
  const fin = new Date(debut.getFullYear() + 5, debut.getMonth(), debut.getDate());
  const total = fin - debut;
  const fait = Math.min(Math.max(deJour(jourLocal(maintenant)) - debut, 0), total);
  return { fin: jourLocal(fin), part: fait / total, joursRestants: Math.max(0, Math.round((fin - deJour(jourLocal(maintenant))) / JOUR)) };
}

// ── Paris ────────────────────────────────────────────────────────

/** Gain net d'un pari terminé (null s'il est en cours). */
export function gainPari(p) {
  const mise = Number(p.mise) || 0;
  if (p.resultat === 'gagne') return arrondi(mise * (Number(p.cote) || 0) - mise);
  if (p.resultat === 'perdu') return -mise;
  if (p.resultat === 'rembourse') return 0;
  return null;
}

/** Bilan des paris : total, rendement, réussite, cagnotte dans le temps, limite du mois. */
export function parisStats(carnet, maintenant = new Date()) {
  const paris = [...(carnet.paris ?? [])].sort((a, b) => a.date.localeCompare(b.date));
  const termines = paris.filter((p) => gainPari(p) !== null);
  const mises = arrondi(termines.reduce((s, p) => s + (Number(p.mise) || 0), 0));
  const net = arrondi(termines.reduce((s, p) => s + gainPari(p), 0));
  const decides = termines.filter((p) => p.resultat !== 'rembourse');
  let cumul = 0;
  const cagnotte = termines.map((p) => ({ date: p.date, net: (cumul = arrondi(cumul + gainPari(p))) }));
  const mois = jourLocal(maintenant).slice(0, 7);
  const duMois = paris.filter((p) => p.date.startsWith(mois));
  const misesMois = arrondi(duMois.reduce((s, p) => s + (Number(p.mise) || 0), 0));
  const limite = Number(carnet.limiteMois) || null;
  let etatLimite = null;
  if (limite) etatLimite = misesMois > limite ? 'depasse' : misesMois >= 0.8 * limite ? 'attention' : 'ok';
  const parSport = {};
  for (const p of termines) {
    const k = p.sport || 'Autre';
    parSport[k] ??= { mises: 0, net: 0, n: 0 };
    parSport[k].mises = arrondi(parSport[k].mises + (Number(p.mise) || 0));
    parSport[k].net = arrondi(parSport[k].net + gainPari(p));
    parSport[k].n += 1;
  }
  return {
    n: paris.length, enCours: paris.filter((p) => gainPari(p) === null),
    mises, net, rendement: mises ? arrondi((net / mises) * 100) : null,
    reussite: decides.length ? Math.round((decides.filter((p) => p.resultat === 'gagne').length / decides.length) * 100) : null,
    cagnotte, misesMois, netMois: arrondi(duMois.filter((p) => gainPari(p) !== null).reduce((s, p) => s + gainPari(p), 0)),
    limite, etatLimite, parSport,
  };
}

// ── Lectures ─────────────────────────────────────────────────────

export const THEMES_SISR = [
  ['reseau', 'Réseau'], ['systeme', 'Système'], ['cybersecurite', 'Cybersécurité'],
  ['cloud', 'Cloud'], ['developpement', 'Développement'], ['donnees', 'Données'],
];

/** Nombre d'actus lues par thème du programme, depuis n jours. */
export function lecturesParTheme(lectures, jours = 30, maintenant = new Date()) {
  const depuis = jourLocal(new Date(deJour(jourLocal(maintenant)) - (jours - 1) * JOUR));
  const compte = Object.fromEntries(THEMES_SISR.map(([k]) => [k, 0]));
  for (const l of lectures) if (l.jour >= depuis && l.theme in compte) compte[l.theme] += 1;
  return THEMES_SISR.map(([k, nom]) => ({ theme: k, nom, n: compte[k] }));
}

/** Calendrier : une case par jour sur n semaines (du lundi au dimanche), avec le nombre de lectures. */
export function calendrier(lectures, semaines = 12, maintenant = new Date()) {
  const parJour = {};
  for (const l of lectures) parJour[l.jour] = (parJour[l.jour] ?? 0) + 1;
  const auj = deJour(jourLocal(maintenant));
  const lundi = new Date(auj); lundi.setDate(auj.getDate() - ((auj.getDay() + 6) % 7));
  const debut = new Date(lundi); debut.setDate(lundi.getDate() - (semaines - 1) * 7);
  const cases = [];
  for (let d = new Date(debut); d <= auj; d.setDate(d.getDate() + 1)) {
    const j = jourLocal(d);
    cases.push({ jour: j, n: parJour[j] ?? 0, semaine: Math.floor((d - debut) / (7 * JOUR) + 1e-9), jourSemaine: (d.getDay() + 6) % 7 });
  }
  return cases;
}

/** Jours consécutifs avec au moins une lecture, en finissant aujourd'hui (ou hier). */
export function serieJours(lectures, maintenant = new Date()) {
  const jours = new Set(lectures.map((l) => l.jour));
  const d = deJour(jourLocal(maintenant));
  if (!jours.has(jourLocal(d))) d.setDate(d.getDate() - 1);
  let n = 0;
  while (jours.has(jourLocal(d))) { n++; d.setDate(d.getDate() - 1); }
  return n;
}

/** La semaine en cours (depuis lundi) : lectures, BTS, urgentes lues. */
export function semaine(lectures, maintenant = new Date()) {
  const auj = deJour(jourLocal(maintenant));
  const lundi = new Date(auj); lundi.setDate(auj.getDate() - ((auj.getDay() + 6) % 7));
  const depuis = jourLocal(lundi);
  const l = lectures.filter((x) => x.jour >= depuis);
  return { lues: l.length, bts: l.filter((x) => x.bts).length, urgentes: l.filter((x) => x.importance === 'urgente').length };
}
