// Tests dans un vrai navigateur (développement uniquement) : node tests/e2e.cjs
const { chromium, devices } = require('playwright');
const http = require('http');
const fs = require('fs');
const path = require('path');
const assert = require('assert/strict');

const RACINE = path.resolve(__dirname, '..');
let actusJson = fs.readFileSync(path.join(__dirname, 'exemples/actus.json'));
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png' };

const serveur = http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/^\/centrale\/?/, '/');
  if (p.startsWith('/data/logos/')) {
    const f = path.join(__dirname, 'exemples/logos', path.basename(p));
    if (!fs.existsSync(f)) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'Content-Type': 'image/png' }); return fs.createReadStream(f).pipe(res);
  }
  if (p.startsWith('/data/img/')) {
    const f = path.join(__dirname, 'exemples/img', path.basename(p));
    if (!fs.existsSync(f)) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'Content-Type': 'image/jpeg' }); return fs.createReadStream(f).pipe(res);
  }
  if (p === '/data/marches.json') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(fs.readFileSync(path.join(__dirname, 'exemples/marches.json')));
  }
  if (p === '/data/actus.json') {
    if (!actusJson) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'Content-Type': 'application/json' }); return res.end(actusJson);
  }
  if (p.endsWith('/')) p += 'index.html';
  const f = path.join(RACINE, p);
  if (!f.startsWith(RACINE) || !fs.existsSync(f)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
});

const tests = [];
const cas = (nom, fn) => tests.push([nom, fn]);

cas('image_cassee_visuel_de_secours et image_externe_ignoree', async (p, recharger) => {
  const d = JSON.parse(actusJson);
  d.actus.find((a) => a.id === 'x2').image = 'img/inexistante.jpg';
  d.actus.find((a) => a.id === 'x3').image = 'https://pisteur.example/x.jpg';
  actusJson = Buffer.from(JSON.stringify(d));
  await recharger();
  await p.waitForTimeout(500);
  assert.equal(await p.locator('#feed [data-id="x2"] .visuel.secours').count(), 1);
  assert.equal(await p.locator('#feed [data-id="x3"] .visuel').count(), 0);  // pas de vignette sans vraie photo
  assert.equal(await p.locator('#feed img[src^="http"]').count(), 0);
});

cas('niveaux : urgent, important, pour toi, filtre essentiel', async (p) => {
  await p.waitForSelector('#feed .une');
  assert.equal(await p.getAttribute('#feed [data-id="x1"]', 'class').then((c) => c.includes('niveau-urgente')), true);
  assert.equal(await p.locator('.tab[data-onglet="tech"] .tab-alerte').count(), 1);
  // Mes sujets : Proxmox → « Pour toi »
  await p.click('#mes-sujets');
  await p.fill('#f-sujets', 'Proxmox');
  await p.click('.formulaire button[type=submit]');
  await p.waitForTimeout(700);
  assert.match(await p.textContent('#feed [data-id="x2"] .badges'), /Pour toi · Proxmox/);
  // Essentiel : seules l'urgente et la « pour toi » restent
  await p.click('#filtre-essentiel');
  assert.deepEqual(await p.locator('#feed [data-id]').evaluateAll((n) => n.map((x) => x.dataset.id)), ['x1', 'x2']);
  // lire l'urgente enlève le point rouge de l'onglet
  await p.click('#feed [data-id="x1"] .article-main');
  await p.waitForTimeout(600);
  await p.goBack(); await p.waitForTimeout(800);
  assert.equal(await p.locator('.tab[data-onglet="tech"] .tab-alerte').count(), 0);
});

cas('logo_de_la_source_affiche', async (p) => {
  await p.waitForSelector('#feed [data-id="x2"]');
  assert.equal(await p.getAttribute('#feed [data-id="x2"] .logo-source', 'src'), 'data/logos/itc.png');
  assert.equal(await p.locator('#feed [data-id="x4"].sans-photo').count(), 1);
});

cas('PEA : versement + valeur → gain juste', async (p) => {
  await p.click('#mobile-nav [data-target="finances"]');
  await p.click('#pea >> text=Commencer');
  await p.fill('#f-date', '2026-08-27');
  await p.click('.formulaire button[type=submit]'); await p.waitForTimeout(700);
  await p.click('#pea >> text=+ Versement');
  await p.fill('#f-montant', '200'); await p.fill('#f-date', '2026-09-01');
  await p.click('.formulaire button[type=submit]'); await p.waitForTimeout(700);
  await p.click('#pea >> text=+ Valeur du jour');
  await p.fill('#f-montant', 'abc');
  await p.click('.formulaire button[type=submit]');
  assert.match(await p.textContent('.champ-erreur'), /montant/);
  await p.fill('#f-montant', '212,50'); await p.fill('#f-date', '2026-09-30');
  await p.click('.formulaire button[type=submit]'); await p.waitForTimeout(700);
  const t = await p.textContent('#pea .tuiles');
  assert.match(t, /200 €/); assert.match(t, /212,5 €/); assert.match(t, /\+12,5 €/); assert.match(t, /6,25 %/);
  assert.match(await p.textContent('#pea .jauge'), /27 août 2031/);
});

cas('paris : pari, limite, réglé gagné', async (p) => {
  await p.click('#mobile-nav [data-target="finances"]');
  await p.click('#paris >> text=Fixer une limite');
  await p.fill('#f-limite', '10');
  await p.click('.formulaire button[type=submit]'); await p.waitForTimeout(700);
  await p.click('#paris >> text=+ Pari');
  await p.fill('#f-libelle', 'PSG gagne'); await p.fill('#f-mise', '12'); await p.fill('#f-cote', '1,5');
  await p.click('.formulaire button[type=submit]'); await p.waitForTimeout(700);
  assert.match(await p.textContent('#paris .jauge'), /Limite du mois dépassée/);
  await p.click('#paris .pari >> text=Gagné');
  assert.match(await p.textContent('#paris .tuiles'), /\+6 €/);
  assert.match(await p.textContent('#paris .tuiles'), /100 %/);
});

cas('bilan : la lecture et le mot touché apparaissent', async (p) => {
  await p.click('#feed [data-id="x1"] .article-main'); await p.waitForTimeout(600);
  await p.click('.mot >> text=RCE');
  await p.goBack(); await p.waitForTimeout(800);
  await p.click('#mobile-nav [data-target="bilan"]');
  assert.match(await p.textContent('#bilan-contenu'), /Actus lues\s*1/);
  assert.match(await p.textContent('#bilan-contenu'), /RCE/);
  assert.equal(await p.locator('#bilan-contenu .jour-case.n4').count() >= 1, true);
});

cas('bourse : mes lignes, alertes, analyse, dividende, estimation', async (p) => {
  await p.click('#mobile-nav [data-target="finances"]');
  await p.click('#pea >> text=Commencer');
  await p.fill('#f-date', '2026-08-27');
  await p.click('.formulaire button[type=submit]'); await p.waitForTimeout(700);
  // sans lignes : seule l'alerte du CAC 40 (indice suivi pour tout le monde)
  await p.click('#pea >> text=Choisir mes lignes');
  await p.fill('.feuille .search-input', 'total');
  await p.check('input[aria-label="TotalEnergies"]');
  await p.fill('input[aria-label="Nombre de parts de TotalEnergies"]', '10');
  await p.press('input[aria-label="Nombre de parts de TotalEnergies"]', 'Tab');
  await p.fill('.feuille .search-input', 'sanofi');
  await p.check('input[aria-label="Sanofi"]');
  await p.click('.feuille >> text=Enregistrer'); await p.waitForTimeout(800);
  const alertes = await p.locator('#pea .alerte-courte').allTextContents();
  assert.equal(alertes.length, 3);                       // Total, Sanofi, CAC 40
  assert.match(alertes[0], /TotalEnergies -4,51 %/);
  // pas toutes les parts indiquées → pas d'estimation trompeuse
  assert.equal(await p.locator('#pea .estimation').count(), 0);
  // fiche Total : analyse prudente + avertissement + actu liée
  await p.click('#pea .ligne-bourse >> text=TotalEnergies'); await p.waitForTimeout(700);
  const fiche = await p.textContent('#feuille');
  assert.match(fiche, /OPEP/); assert.match(fiche, /Cause plutôt passagère/);
  assert.match(fiche, /pas un conseil en investissement/);
  assert.doesNotMatch(fiche, /achète|vends/i);
  await p.goBack(); await p.waitForTimeout(800);
  // fiche Sanofi : baisse mécanique due au dividende
  await p.click('#pea .ligne-bourse >> text=Sanofi'); await p.waitForTimeout(700);
  assert.match(await p.textContent('#feuille'), /Baisse mécanique/);
  await p.goBack(); await p.waitForTimeout(800);
  // l'onglet Invest affiche le bandeau
  await p.click('#mobile-nav [data-target="actus"]');
  await p.click('.tab[data-onglet="invest"]');
  assert.equal(await p.locator('#feed .bandeau-bourse .alerte-bourse').count(), 3);
  // la liste des lignes n'est jamais envoyée au serveur : elle reste dans le navigateur
  assert.ok(await p.evaluate(() => localStorage.getItem('pc.lignes').includes('TTE.PA')));
});

cas('titre_malveillant_affiche_en_texte', async (p) => {
  await p.waitForSelector('.article-row');
  assert.notEqual(await p.title(), 'PIRATE');
  assert.equal(await p.locator('#feed [data-id="x4"] img:not(.logo-source)').count(), 0);
  assert.match(await p.textContent('#feed [data-id="x4"] .article-title'), /<img src=x onerror=/);
});

cas('onglets_filtrent et badge_bts_affiche', async (p) => {
  await p.waitForSelector('.article-row');
  assert.equal(await p.locator('#feed [data-id]').count(), 4);
  assert.equal(await p.locator('#feed .une').count(), 1);
  assert.ok(await p.locator('#feed [data-id="x1"] .bts-tag').isVisible());
  await p.click('.tab[data-onglet="invest"]');
  assert.equal(await p.locator('#feed [data-id]').count(), 2);
});

cas('ouvrir_marque_lu, lexique, retour_ferme_la_feuille', async (p) => {
  await p.click('#feed [data-id="x1"] .article-main');
  await p.waitForTimeout(600);
  assert.equal(await p.locator('.summary-list li').count(), 3);
  assert.equal(await p.getAttribute('.primary-link', 'rel'), 'noopener noreferrer');
  await p.click('.chip >> text=RCE');
  assert.match(await p.textContent('.lexicon-def'), /pirate/);
  await p.goBack();
  await p.waitForTimeout(900);
  assert.equal(await p.isVisible('#feuille'), false);
  assert.equal(await p.locator('#feed [data-id="x1"] .unread-dot').count(), 0);
});

cas('glisser_vers_le_bas_ferme, petit_glissement_revient', async (p) => {
  await p.click('#feed [data-id="x1"] .article-main');
  await p.waitForTimeout(700);
  const b = await p.locator('.feuille-tete').boundingBox();
  const x = b.x + 60, y = b.y + 20;
  // petit glissement lent : la feuille revient
  await p.mouse.move(x, y); await p.mouse.down();
  for (let i = 1; i <= 10; i++) { await p.mouse.move(x, y + i * 4); await p.waitForTimeout(30); }
  await p.waitForTimeout(150); await p.mouse.up(); await p.waitForTimeout(800);
  assert.equal(await p.isVisible('#feuille'), true);
  assert.match(await p.evaluate(() => document.querySelector('#feuille').style.transform), /translateY\(0px\)/);
  // lancer rapide vers le bas : elle se ferme
  await p.mouse.move(x, y); await p.mouse.down();
  for (let i = 1; i <= 5; i++) { await p.mouse.move(x, y + i * 30); await p.waitForTimeout(16); }
  await p.mouse.up(); await p.waitForTimeout(900);
  assert.equal(await p.isVisible('#feuille'), false);
  assert.equal(await p.evaluate(() => history.state?.feuille ?? null), null);
});

cas('rattraper_la_feuille_pendant_qu_elle_se_ferme_ne_bloque_pas', async (p) => {
  await p.click('#feed [data-id="x1"] .article-main');
  await p.waitForTimeout(700);
  const b = await p.locator('.feuille-tete').boundingBox();
  await p.click('.feuille-fermer');
  await p.waitForTimeout(120);
  const b2 = await p.locator('.feuille-tete').boundingBox();
  await p.mouse.move(b.x + 60, b2.y + 40); await p.mouse.down(); await p.waitForTimeout(50); await p.mouse.up();
  await p.waitForTimeout(1000);
  const etat = await p.evaluate(() => ({ cache: document.querySelector('#feuille').hidden, inerte: document.querySelector('.app').inert }));
  if (!etat.cache) { await p.click('.feuille-fermer'); await p.waitForTimeout(1000); }
  assert.equal(await p.evaluate(() => document.querySelector('#feuille').hidden), true);
  assert.equal(await p.evaluate(() => document.querySelector('.app').inert), false);
});

cas('condense_null_message', async (p) => {
  await p.click('#feed [data-id="x3"] .article-main');
  await p.waitForTimeout(500);
  assert.match(await p.textContent('#feuille'), /Condensé bientôt disponible/);
});

cas('favori_survit_a_la_purge', async (p, recharger) => {
  await p.click('#feed [data-id="x2"] .fav-btn');
  const d = JSON.parse(actusJson); d.actus = d.actus.filter((a) => a.id !== 'x2');
  actusJson = Buffer.from(JSON.stringify(d));
  await recharger();
  await p.click('.tab[data-onglet="fav"]');
  assert.equal(await p.locator('#feed [data-id="x2"]').count(), 1);
});

cas('sans_actus_message_clair', async (p, recharger) => {
  actusJson = null;
  await recharger();
  assert.match(await p.textContent('#feed'), /Pas encore d’actus/);
});

cas('raccourci : ajouter, chercher, url_javascript_refusee, supprimer puis annuler', async (p) => {
  await p.click('#mobile-nav [data-target="raccourcis"]');
  await p.click('.shortcut-tile.ajouter');
  await p.fill('#f-nom', 'Piège');
  await p.fill('#f-url', 'javascript:alert(1)');
  await p.click('.formulaire button[type=submit]');
  assert.match(await p.textContent('.champ-erreur'), /ne marche pas/);
  await p.fill('#f-nom', 'Boulanger');
  await p.fill('#f-url', 'boulanger.com');
  await p.selectOption('#f-groupe', 'Argent');
  await p.click('.formulaire button[type=submit]');
  await p.waitForTimeout(700);
  assert.equal(await p.getAttribute('a.shortcut-tile', 'href'), 'https://boulanger.com/');
  await p.fill('#shortcut-search', 'bou');
  assert.equal(await p.locator('a.shortcut-tile').count(), 1);
  await p.fill('#shortcut-search', '');
  await p.click('#edit-shortcuts');
  await p.click('.mini.danger');
  assert.equal(await p.locator('.shortcut-tile.edition').count(), 0);
  await p.click('.toast-annuler');
  assert.equal(await p.locator('.shortcut-tile.edition').count(), 1);
});

cas('tâche : ajouter, cocher, compteur et badge', async (p) => {
  await p.click('#mobile-nav [data-target="finances"]');
  await p.click('#finance-ajouts >> text=+ Tâche');
  await p.fill('#f-texte', 'Plan PEA passé');
  await p.click('.formulaire button[type=submit]');
  await p.waitForTimeout(700);
  assert.equal(await p.textContent('#badge-finances'), '1');
  await p.click('.check-item');
  assert.equal(await p.textContent('#finance-counter'), '1/1');
  assert.equal(await p.isVisible('#badge-finances'), false);
});

cas('remise_a_zero_quand_on_revient_sur_l_appli', async (p) => {
  await p.evaluate(() => localStorage.setItem('pc.finances', JSON.stringify(
    { mois: '2000-01', taches: [{ id: 't', texte: 'PEA', faite: true }], dates: [] })));
  await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  assert.equal(await p.textContent('#finance-counter'), '0/1');
});

cas('import_reglages_depart', async (p) => {
  await p.click('#mobile-nav [data-target="finances"]');
  const f = path.join(__dirname, 'exemples/reglages-exemple.json');
  await p.setInputFiles('#import-file', f);
  await p.waitForTimeout(300);
  assert.match(await p.textContent('#toast'), /importés/);
  assert.equal(await p.locator('.deadline-row').count(), 1);
});

(async () => {
  await new Promise((r) => serveur.listen(0, r));
  const url = `http://localhost:${serveur.address().port}/centrale/`;
  const navigateur = await chromium.launch();
  const original = actusJson;
  let echecs = 0;
  for (const [nom, fn] of tests) {
    actusJson = original;
    const ctx = await navigateur.newContext({ ...devices['Galaxy S24'], serviceWorkers: 'block' });
    const p = await ctx.newPage();
    const erreurs = [];
    p.on('pageerror', (e) => erreurs.push(e.message));
    await p.goto(url);
    await p.waitForSelector('#feed > *');
    try {
      await fn(p, async () => { await p.reload(); await p.waitForSelector('#feed > *'); });
      assert.deepEqual(erreurs, []);
      console.log(`ok      ${nom}`);
    } catch (e) {
      echecs++;
      console.log(`ÉCHEC   ${nom}\n        ${e.message.split('\n').slice(0, 6).join(' | ')}`);
    }
    await ctx.close();
  }
  await navigateur.close();
  serveur.close();
  console.log(echecs ? `\n${echecs} échec(s)` : `\n${tests.length} tests réussis`);
  process.exit(echecs ? 1 : 0);
})();
