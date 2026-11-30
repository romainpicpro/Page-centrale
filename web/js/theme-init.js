// Applique le thème avant l'affichage, pour éviter un flash blanc le soir.
try {
  var c = JSON.parse(localStorage.getItem('pc.theme'));
  var s = c ? c === 'sombre' : matchMedia('(prefers-color-scheme: dark)').matches;
  document.documentElement.dataset.theme = s ? 'dark' : 'light';
} catch (e) { /* stockage indisponible : thème clair */ }
