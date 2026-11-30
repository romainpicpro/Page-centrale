# Guide de la page centrale

Ce guide t'accompagne pas à pas. Chaque commande se tape **sur ton serveur** (en SSH), sauf mention contraire. Après chaque commande, tu trouveras **ce que tu dois voir**.

> Adresse de la page une fois installée : **https://picardromain.fr/centrale/**

---

## 1. Créer ta clé Gemini (5 minutes, sur ton PC)

1. Va sur **https://aistudio.google.com/apikey** et connecte-toi avec ton compte Google.
2. Clique sur **« Create API key »** (Créer une clé API), puis copie la clé (elle commence par `AIza…`).
3. **N'active pas la facturation** (« billing ») sur ce projet. Sans facturation, Google ne peut rien te faire payer : quand le quota gratuit est épuisé, le programme s'arrête simplement jusqu'à l'heure suivante.

> Ton abonnement Gemini (l'appli) ne compte pas ici : la clé API est gérée à part, et elle est gratuite.
>
> Bon à savoir : avec l'offre gratuite, Google peut utiliser ce qu'on lui envoie pour améliorer ses modèles. Le programme ne lui envoie **que des articles de presse publics**, jamais tes infos perso.

Garde la clé sous la main pour l'étape 3. **Ne la colle nulle part ailleurs** (ni dans un message, ni dans un fichier sur GitHub).

---

## 2. Récupérer les fichiers sur le serveur

```bash
cd ~
git clone https://github.com/romainpicpro/page-centrale.git
cd page-centrale
```

**Tu dois voir :** `Cloning into 'page-centrale'...` puis le retour à la ligne de commande. Un dossier `page-centrale` est créé dans ton dossier perso.

---

## 3. Installer

```bash
sudo ./installation/installer.sh
```

Il te demande ton mot de passe, puis **ta clé Gemini** : colle-la (elle ne s'affiche pas, c'est normal) et appuie sur Entrée.

**Tu dois voir** une liste de lignes vertes ✔ :

```
✔ Programme copié dans /home/romain/centrale
✔ Clé enregistrée
✔ Page copiée dans /var/www/html/centrale
✔ Tâche planifiée active (toutes les heures)
✔ Nginx réglé et testé

Premier passage (ça peut prendre quelques minutes)…
Terminé : 63 nouvelles actus, 63 condensés écrits, 0 en attente de condensé.
✔ Terminé !
```

Les chiffres seront différents. Des lignes `! …` peuvent apparaître si une source ne répond pas : on la corrige à l'étape 4.

**Ce que l'installeur a fait :**
- copié le programme dans `~/centrale/` (avec ta clé dans `~/centrale/cle.env`, lisible par toi seul) ;
- copié la page dans `/var/www/html/centrale/` ;
- programmé un passage **toutes les heures** ;
- ajouté **une seule ligne** dans ta config Nginx (`include snippets/centrale.conf;`), puis fait tester la config par Nginx avant de l'appliquer. Si Nginx avait refusé, l'installeur aurait tout remis comme avant : ton site et tes autres pages ne sont pas touchés. (Une copie de ta config d'avant la toute première installation est gardée dans `default.avant-centrale`.)

---

## 4. Vérifier que tout tourne

```bash
./installation/verifier.sh
```

**Tu dois voir** des lignes `OK` et, à la fin : **`Tout est bon.`**

Puis teste les sources d'actus une par une :

```bash
python3 ~/centrale/centrale.py --tester-sources
```

**Tu dois voir** une ligne `OK  nom : N articles` par source. Si une ligne dit `PROBLÈME`, l'adresse de ce flux a changé : voir [Ajouter ou changer une source](#ajouter-ou-changer-une-source).

---

## 5. Installer l'appli

**Sur ton Galaxy S24 Ultra :**
1. Ouvre **Chrome** et va sur **https://picardromain.fr/centrale/**
2. Touche **⋮** (en haut à droite) → **« Ajouter à l'écran d'accueil »** → **« Installer »**.
3. L'icône **Centrale** apparaît sur ton écran d'accueil. Elle s'ouvre en plein écran, comme une vraie appli.

**Sur ton PC :** ouvre la même adresse dans Chrome ou Edge, puis clique sur l'icône **« Installer »** à droite de la barre d'adresse (un petit écran avec une flèche).

---

## 6. Importer tes réglages de départ

Tes raccourcis, tes tâches du mois et tes dates clés sont dans le fichier **`reglages-depart.json`** que Claude t'a donné. Ce fichier ne va **jamais** sur le serveur ni sur GitHub : il reste chez toi.

1. Mets le fichier sur ton téléphone (par exemple : envoie-le-toi par mail, ou via Google Drive).
2. Dans l'appli : **Finances** → **Importer** (ou le bouton **« Importer mes réglages de départ »**) → choisis le fichier.
3. Fais pareil sur ton PC.

**Copier du téléphone vers le PC plus tard :** **Finances** → **Exporter** sur le téléphone, puis **Importer** ce fichier sur le PC. L'import **ajoute** ce qui manque, il n'efface rien.

---

## 7. Au quotidien

- **Actus** : touche une actu pour lire son condensé. Sur le téléphone, fais glisser le condensé vers le bas (ou bouton retour) pour le fermer. Les mots soulignés en orange sont expliqués quand tu les touches. ☆ = garder en favori (même après 14 jours).
- **La pastille à côté de l'heure** est verte quand les actus sont à jour, orange si le serveur n'a rien mis à jour depuis plus de 2 h.
- **Raccourcis** : tape les premières lettres (« git » → GitHub), Entrée ouvre le premier. Sur PC, la touche **/** va directement à la recherche. **Modifier** pour ajouter, renommer, changer de groupe ou supprimer. Dans chaque groupe, ceux que tu utilises le plus remontent tout seuls.
- **Finances** : coche au fur et à mesure. Tout se décoche **automatiquement le 1er du mois**. Le chiffre orange sur « Finances » = tâches qu'il te reste.
- **Bilan** : ta semaine (actus lues, série de jours, obligations, PEA, paris), ta régularité de lecture, les thèmes du programme SISR que tu as lus ce mois-ci, et ton lexique (les mots que tu as touchés dans les condensés). Sur PC, le bouton **Fil / Bilan** en haut à droite.
- **Mon PEA** (dans Finances) : note tes versements et, une fois par mois, la valeur affichée par ta banque. La courbe compare la valeur à l'argent versé ; la jauge compte les jours jusqu'à tes 5 ans.
- **Alertes bourse** : dans Mon PEA, touche **Choisir mes lignes** et coche ce que tu possèdes (le nombre de parts est facultatif). Quand une de tes valeurs bouge fort (±3 % pour une action, ±2 % pour un ETF, ±1,5 % pour le CAC 40), une alerte s'affiche dans Mon PEA, le Bilan et l'onglet Invest. Touche-la : courbe du mois, cause probable, arguments pour et contre, et les actus liées. **Ce n'est pas un conseil en investissement.** Ta liste de lignes reste dans ton navigateur : le serveur suit tout le CAC 40 et les ETF courants, donc personne ne peut savoir ce que tu possèdes. Pour ajouter une valeur au suivi : `nano ~/centrale/marches.toml`, puis `python3 ~/centrale/centrale.py --tester-marches`.
- **Mes paris** (dans Finances) : note chaque pari, puis touche Gagné / Perdu / Remb. Fixe une **limite par mois** : la carte passe en orange à 80 %, en rouge au-delà.
- PEA, paris, lexique et lectures restent **dans ton navigateur** : pense à **Exporter** de temps en temps (ils sont inclus dans la sauvegarde).
- Une suppression ou « Tout lire » par erreur ? Touche **Annuler** dans le bandeau qui apparaît en bas (5 secondes).

---

## 8. Modifier des réglages

### Ajouter ou changer une source

```bash
nano ~/centrale/sources.toml
```

Pour trouver l'adresse du flux RSS d'un site, laisse le programme chercher :

```bash
python3 ~/centrale/centrale.py --chercher-flux https://www.site.fr
```

Il liste les flux annoncés par le site et les teste. Copie ensuite un bloc `[[source]]` en entier, change le nom, l'onglet (`tech`, `invest` ou `sport`) et colle l'adresse du flux. Enregistre avec **Ctrl+O**, Entrée, puis quitte avec **Ctrl+X**. Vérifie :

```bash
python3 ~/centrale/centrale.py --tester-sources
```

### Changer d'IA (si Google réduit son quota gratuit)

1. Dans `~/centrale/reglages.toml`, change les deux lignes `fournisseur` et `modele` (les exemples sont écrits dans le fichier).
2. Mets la clé correspondante dans `~/centrale/cle.env` (ligne `GEMINI_API_KEY=` ou `ANTHROPIC_API_KEY=`) :
   ```bash
   nano ~/centrale/cle.env
   ```
3. Vérifie : `python3 ~/centrale/centrale.py --verifier`

> Claude (Anthropic) est **payant** : fixe une limite de dépense sur console.anthropic.com avant de l'utiliser.

### Mettre à jour la page (quand Claude a fait des changements)

```bash
cd ~/page-centrale
git pull
sudo ./installation/installer.sh
```

Tes réglages, ta clé et tes actus sont gardés. Sur le téléphone, ferme complètement l'appli puis rouvre-la (deux fois si besoin) pour avoir la nouvelle version.

---

## 9. Si ça ne marche plus

Commence **toujours** par :

```bash
cd ~/page-centrale && ./installation/verifier.sh
```

Chaque ligne `PROBLÈME` dit quoi faire. Sinon, cherche ton cas :

| Ce que tu vois | Ce que tu fais |
|---|---|
| **Pastille orange**, plus de nouvelles actus | `journalctl -u centrale-actus -n 50` pour voir le dernier passage, puis relance à la main : `sudo systemctl start centrale-actus` |
| **« Condensé bientôt disponible »** partout | `python3 ~/centrale/centrale.py --verifier`. Si c'est le quota : rien à faire, ça repart tout seul. Si « le modèle n'existe pas » : voir juste en dessous. |
| `--verifier` dit **« le modèle … n'existe pas »** | Google a renommé son modèle : `python3 ~/centrale/centrale.py --lister-modeles` affiche les noms disponibles. Mets-en un dans la ligne `modele` de `~/centrale/reglages.toml`. |
| **« Pas encore d'actus »** sur la page | `python3 ~/centrale/centrale.py --une-fois` et lis les messages. |
| **Page introuvable** (erreur 404) | `sudo nginx -t` puis `sudo ./installation/installer.sh` (sans risque). |
| **Ton site principal ne marche plus** après l'installation | Retire la ligne ajoutée (rien d'autre n'est touché) : `sudo sed -i '/include snippets\/centrale.conf;/d' /etc/nginx/sites-available/default` puis `sudo nginx -t && sudo systemctl reload nginx` |
| L'installeur dit **« Je ne retrouve pas la ligne du site »** | Certbot a peut-être réécrit le fichier. Ouvre `sudo nano /etc/nginx/sites-available/default`, trouve le bloc avec `listen 443 ssl` et `server_name … picardromain.fr`, et ajoute juste en dessous de la ligne `server_name` : `    include snippets/centrale.conf;` puis `sudo nginx -t && sudo systemctl reload nginx`. |
| L'appli du téléphone **n'a pas la dernière version** | Ferme-la complètement (carré des applis récentes → glisser), rouvre-la, deux fois. |
| Tu as perdu tes raccourcis / ta checklist | Ils sont dans le navigateur de chaque appareil : **Importer** ta dernière sauvegarde (ou `reglages-depart.json`). Pense à **Exporter** de temps en temps. |

Si rien de tout ça ne marche : copie ce qu'affiche `./installation/verifier.sh` et envoie-le à Claude.

---

## 10. Si le serveur change de connexion Internet ⚠️

Avant de déplacer le serveur (déménagement, nouvelle box), vérifie :

1. **La nouvelle box permet-elle d'ouvrir les ports 80 et 443 ?** (redirection de ports vers ton serveur)
2. **As-tu une adresse IP publique à toi ?** Certaines connexions partagent une adresse entre plusieurs abonnés : dans ce cas, aucune redirection ne marche.
3. **Le port 80 sert aussi à renouveler tes certificats https.** S'ils ne peuvent plus se renouveler, **tout ton site** (pas seulement la page centrale) affichera une alerte de sécurité à leur expiration.

Si la réponse est non à 1 ou 2 : il faudra un **tunnel** (par exemple Cloudflare Tunnel), qui rend le site accessible sans ouvrir de ports et gère aussi le https. C'est une installation à faire **avec Claude dans une séance à part**. En attendant, la page reste utilisable sur le wifi de la maison.

---

## 11. Ce qui est rangé où

| Quoi | Où | Visible sur Internet ? |
|---|---|---|
| Ta clé Gemini | `~/centrale/cle.env` (lisible par toi seul) | **Non** |
| Le programme et ses réglages | `~/centrale/` | **Non** |
| La mémoire du programme | `~/centrale/donnees/archive.json` | **Non** |
| La page et les actus résumées | `/var/www/html/centrale/` | Oui (ce sont des actus publiques) |
| Tes raccourcis, ta checklist, tes favoris, ce que tu as lu | Dans le navigateur de chaque appareil | **Non** : rien de perso n'est envoyé au serveur |

**Désinstaller complètement :**
```bash
sudo systemctl disable --now centrale-actus.timer
sudo rm /etc/systemd/system/centrale-actus.{service,timer}
sudo sed -i '/include snippets\/centrale.conf;/d' /etc/nginx/sites-available/default
sudo rm /etc/nginx/snippets/centrale.conf
sudo nginx -t && sudo systemctl reload nginx
sudo rm -rf /var/www/html/centrale ~/centrale
```
