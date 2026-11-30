# Page centrale

Ma page d'accueil perso, installable comme une appli (PWA) sur téléphone et PC :

- **Actus** (Tech / BTS SIO, Investissement, Sport) résumées en 3 points par une IA, avec un lexique ;
- **Raccourcis** vers mes sites habituels ;
- **Checklist finances** du mois, remise à zéro le 1er, et dates clés.

👉 **Installation, vérification et dépannage : [GUIDE.md](GUIDE.md)**

## Organisation

| Dossier | Rôle |
|---|---|
| `serveur/` | Programme Python (bibliothèque standard uniquement) lancé toutes les heures : flux RSS → condensés IA → `actus.json` |
| `web/` | La page (HTML, CSS, JavaScript sans outil de build) |
| `installation/` | Installeur, vérification, tâche planifiée systemd, réglage Nginx |
| `docs/` | Spec et plan d'implémentation |

Rien de personnel dans ce dépôt : la clé de l'IA reste sur le serveur, les réglages perso restent dans le navigateur.

## Tests (développement)

```bash
cd serveur && python3 -m unittest discover -s tests    # programme des condensés
cd web && node --test tests/*.test.js                  # logique de la page
cd web && node tests/e2e.cjs                           # navigateur (Playwright)
bash installation/tests/test_installer.sh              # installeur
```
