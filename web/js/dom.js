// Petit outil pour créer des éléments. Le texte est toujours inséré comme TEXTE
// (jamais comme HTML) : un titre d'actu piégé ne peut rien exécuter.

export function el(tag, attrs = {}, ...enfants) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === 'class') n.className = v;
    else if (k === 'dataset') Object.assign(n.dataset, v);
    else if (k.startsWith('on') && typeof v === 'function') n.addEventListener(k.slice(2), v);
    else n.setAttribute(k, v === true ? '' : String(v));
  }
  for (const e of enfants.flat(Infinity)) {
    if (e == null || e === false) continue;
    n.append(e instanceof Node ? e : String(e));
  }
  return n;
}

export const $ = (sel, racine = document) => racine.querySelector(sel);

export function vider(n, ...enfants) {
  n.replaceChildren();
  for (const e of enfants.flat(Infinity)) if (e != null && e !== false) n.append(e);
}

export const mouvementReduit = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
export const surTelephone = () => matchMedia('(max-width: 860px)').matches;

export function vibrer() {
  try { navigator.vibrate?.(8); } catch { /* pas grave */ }
}

// ── Toast « … · Annuler » ──
let minuteur;
export function afficherToast(texte, annuler) {
  const t = $('#toast');
  const bouton = annuler && el('button', {
    class: 'toast-annuler', type: 'button',
    onclick: () => { clearTimeout(minuteur); t.classList.remove('show'); annuler(); },
  }, 'Annuler');
  vider(t, el('span', {}, texte), bouton);
  t.classList.add('show');
  clearTimeout(minuteur);
  minuteur = setTimeout(() => t.classList.remove('show'), annuler ? 5000 : 2600);
}
