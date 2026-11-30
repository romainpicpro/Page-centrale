// Ressort façon Apple : réglé par « amortissement » (1 = sans rebond) et « réponse » (secondes).
// Il part toujours de la valeur affichée et de la vitesse actuelle : on peut le rattraper en vol.

export function ressort({ de, vers, vitesse = 0, reponse = 0.35, amortissement = 1, surImage, fin }) {
  const raideur = (2 * Math.PI / reponse) ** 2;
  const frottement = 4 * Math.PI * amortissement / reponse;
  let x = de, v = vitesse, avant = performance.now(), id = 0, fini = false;

  function image(t) {
    let dt = Math.min((t - avant) / 1000, 1 / 30);
    avant = t;
    // petits pas pour rester stable
    const pas = Math.ceil(dt / (1 / 240));
    dt /= pas;
    for (let i = 0; i < pas; i++) {
      const a = -raideur * (x - vers) - frottement * v;
      v += a * dt;
      x += v * dt;
    }
    if (Math.abs(x - vers) < 0.5 && Math.abs(v) < 10) {
      x = vers; v = 0; fini = true;
      surImage(x);
      fin?.();
      return;
    }
    surImage(x);
    id = requestAnimationFrame(image);
  }
  id = requestAnimationFrame(image);

  return {
    arreter() { cancelAnimationFrame(id); fini = true; },
    get valeur() { return x; },
    get vitesse() { return v; },
    get enCours() { return !fini; },
  };
}

/** Où le geste va s'arrêter, d'après sa vitesse (formule de décélération d'Apple). */
export function projeter(vitesse, deceleration = 0.998) {
  return (vitesse / 1000) * deceleration / (1 - deceleration);
}

/** Résistance progressive quand on tire au-delà d'une limite. */
export function elastique(depassement, dimension, c = 0.55) {
  return (depassement * dimension * c) / (dimension + c * Math.abs(depassement));
}
