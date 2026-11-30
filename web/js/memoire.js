// Tout ce qui est perso reste dans le navigateur (localStorage), sous des clés « pc.… ».
// Si le stockage est indisponible ou abîmé, la page marche quand même avec les valeurs par défaut.

const PREFIXE = 'pc.';
const memoireSecours = new Map();

function stockage() {
  try {
    const s = globalThis.localStorage;
    if (!s) return null;
    s.getItem('pc.test');
    return s;
  } catch {
    return null;
  }
}

export function lire(cle, defaut) {
  const s = stockage();
  try {
    const brut = s ? s.getItem(PREFIXE + cle) : memoireSecours.get(cle);
    if (brut == null) return defaut;
    const v = JSON.parse(brut);
    return v ?? defaut;
  } catch {
    return defaut;
  }
}

export function ecrire(cle, valeur) {
  const brut = JSON.stringify(valeur);
  const s = stockage();
  try {
    if (s) s.setItem(PREFIXE + cle, brut);
    else memoireSecours.set(cle, brut);
  } catch {
    memoireSecours.set(cle, brut);
  }
}

// ── Sauvegarde : exporter / importer ──

export function exporter() {
  return JSON.stringify({
    version: 1,
    exporte_le: new Date().toISOString(),
    raccourcis: lire('raccourcis', []),
    finances: lire('finances', { mois: '', taches: [], dates: [] }), // le mois est exporté avec les cases cochées
    favoris: lire('favoris', {}),
    sujets: lire('sujets', []),
    pea: lire('pea', null),
    paris: lire('paris', null),
    mots: lire('mots', {}),
    lectures: lire('lectures', []),
  }, null, 2);
}

function estListeObjets(x, champs) {
  return Array.isArray(x) && x.every((o) => o && typeof o === 'object'
    && typeof o.id === 'string' && champs.every((c) => typeof o[c] === 'string'));
}

/** Ajoute ce qui manque ; pour un même élément, la version importée gagne (renommage, nouvelle date…). */
function fusionnerListes(actuelle, nouvelle) {
  const parId = new Map(nouvelle.map((o) => [o.id, o]));
  const fusion = actuelle.map((o) => {
    const n = parId.get(o.id);
    if (!n) return o;
    const m = { ...o, ...n };
    // On ne perd ni une case cochée ce mois-ci, ni le compteur d'utilisation
    if ('faite' in o) m.faite = !!(o.faite || n.faite);
    if ('utilisations' in o) m.utilisations = Math.max(o.utilisations || 0, n.utilisations || 0);
    return m;
  });
  const ids = new Set(actuelle.map((o) => o.id));
  return [...fusion, ...nouvelle.filter((o) => !ids.has(o.id))];
}

function urlSure(u) {
  try {
    const x = new URL(String(u));
    return ['http:', 'https:'].includes(x.protocol) ? x.href : null;
  } catch {
    return null;
  }
}

function moisLocal(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function favorisValides(fav) {
  const ok = {};
  for (const [id, a] of Object.entries(fav)) {
    if (a && typeof a === 'object' && a.id === id && typeof a.titre === 'string' && urlSure(a.lien)) ok[id] = a;
  }
  return ok;
}

/** mode "remplacer" ou "fusionner". Ne touche à rien si le fichier n'est pas valide. */
export function importer(texte, mode = 'fusionner') {
  let d;
  try {
    d = JSON.parse(texte);
  } catch {
    return { ok: false, message: "Ce fichier n'est pas une sauvegarde de la page centrale." };
  }
  if (!d || d.version !== 1) {
    return { ok: false, message: "Ce fichier n'est pas une sauvegarde de la page centrale." };
  }
  const r = d.raccourcis ?? [];
  const f = d.finances ?? { taches: [], dates: [] };
  const fav = d.favoris ?? {};
  if (!estListeObjets(r, ['nom', 'url', 'groupe'])
      || !estListeObjets(f.taches ?? [], ['texte'])
      || !estListeObjets(f.dates ?? [], ['texte', 'date'])
      || typeof fav !== 'object' || Array.isArray(fav)) {
    return { ok: false, message: 'Le fichier est abîmé : rien n’a été changé.' };
  }
  // Les cases cochées d'un autre mois ne comptent pas pour ce mois-ci
  const memeMois = f.mois === moisLocal();
  const taches = (f.taches ?? []).map((t) => ({ id: t.id, texte: t.texte, faite: memeMois && !!t.faite }));
  const raccourcis = r.filter((x) => urlSure(x.url)).map((x, i) => ({
    id: x.id, nom: x.nom, url: urlSure(x.url), groupe: x.groupe,
    utilisations: Number(x.utilisations) || 0, ordre: Number.isFinite(x.ordre) ? x.ordre : i,
  }));
  const favoris = favorisValides(fav);
  const sujets = Array.isArray(d.sujets) ? d.sujets.filter((x) => typeof x === 'string' && x.trim() && x.length <= 40).slice(0, 40) : [];
  const finActuelles = lire('finances', { mois: '', taches: [], dates: [] });
  if (mode === 'remplacer') {
    ecrire('raccourcis', raccourcis);
    ecrire('finances', { mois: finActuelles.mois || moisLocal(), taches, dates: f.dates ?? [] });
    ecrire('favoris', favoris);
    ecrire('sujets', sujets);
  } else {
    ecrire('raccourcis', fusionnerListes(lire('raccourcis', []), raccourcis));
    ecrire('finances', {
      mois: finActuelles.mois || moisLocal(),
      taches: fusionnerListes(finActuelles.taches, taches),
      dates: fusionnerListes(finActuelles.dates, f.dates ?? []),
    });
    ecrire('favoris', { ...favoris, ...lire('favoris', {}) });
    const actuels = lire('sujets', []);
    ecrire('sujets', [...actuels, ...sujets.filter((x) => !actuels.some((y) => y.toLowerCase() === x.toLowerCase()))]);
  }
  // PEA, paris, lexique, lectures : l'import les reprend s'ils sont présents et bien formés
  const liste = (x, champs) => Array.isArray(x) && x.every((o) => o && typeof o.id === 'string' && typeof o.date === 'string'
    && champs.every((c) => Number.isFinite(Number(o[c]))));
  if (d.pea && typeof d.pea === 'object' && liste(d.pea.versements ?? [], ['montant']) && liste(d.pea.valeurs ?? [], ['valeur'])) {
    const actuel = lire('pea', null);
    if (mode === 'remplacer' || !actuel) ecrire('pea', d.pea);
    else ecrire('pea', { ouverture: actuel.ouverture || d.pea.ouverture || null,
      versements: fusionnerListes(actuel.versements ?? [], d.pea.versements ?? []),
      valeurs: fusionnerListes(actuel.valeurs ?? [], d.pea.valeurs ?? []) });
  }
  if (d.paris && typeof d.paris === 'object' && liste(d.paris.paris ?? [], ['mise', 'cote'])) {
    const actuel = lire('paris', null);
    if (mode === 'remplacer' || !actuel) ecrire('paris', d.paris);
    else ecrire('paris', { limiteMois: actuel.limiteMois ?? d.paris.limiteMois ?? null, paris: fusionnerListes(actuel.paris ?? [], d.paris.paris ?? []) });
  }
  if (d.mots && typeof d.mots === 'object' && !Array.isArray(d.mots)) ecrire('mots', { ...d.mots, ...lire('mots', {}) });
  if (Array.isArray(d.lectures)) {
    const ids = new Set(lire('lectures', []).map((l) => l.id));
    ecrire('lectures', [...lire('lectures', []), ...d.lectures.filter((l) => l && typeof l.id === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(l.jour) && !ids.has(l.id))].slice(-5000));
  }
  const n = raccourcis.length + taches.length + (f.dates ?? []).length;
  return { ok: true, message: `Réglages importés (${n} éléments).` };
}

export function nouvelId() {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
}
