// Niveau d'importance d'une actu : celui donné par l'IA (et la source), relevé par « Pour toi ».

export const NIVEAUX = ['normale', 'importante', 'urgente'];

const sansAccents = (t) => String(t ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const echapper = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Le premier de « mes sujets » dont parle l'actu (titre, accroche, condensé), ou null. */
export function sujetTrouve(a, sujets) {
  if (!sujets?.length) return null;
  const c = a.condense;
  const texte = sansAccents([a.titre, c?.accroche, ...(c?.points ?? []), a.extrait].join(' '));
  for (const sujet of sujets) {
    const s = sansAccents(sujet).trim();
    if (!s) continue;
    // mot entier : « PEA » ne doit pas correspondre à « peau »
    if (new RegExp(`(^|[^a-z0-9])${echapper(s)}([^a-z0-9]|$)`).test(texte)) return sujet.trim();
  }
  return null;
}

export function niveau(a, sujets) {
  const base = NIVEAUX.includes(a.importance) ? a.importance : 'normale';
  if (base === 'normale' && sujetTrouve(a, sujets)) return 'importante';
  return base;
}

export const estEssentiel = (a, sujets) => niveau(a, sujets) !== 'normale';

/** Nettoie une saisie « Ubuntu, nginx ,  PEA » → ["Ubuntu", "nginx", "PEA"] (sans doublons). */
export function analyserSujets(saisie) {
  const vus = new Set();
  return String(saisie).split(/[,;\n]/).map((s) => s.trim()).filter((s) => {
    const k = sansAccents(s);
    if (!s || s.length > 40 || vus.has(k)) return false;
    vus.add(k);
    return true;
  }).slice(0, 40);
}
