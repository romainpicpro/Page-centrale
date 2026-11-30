#!/usr/bin/env bash
# ─────────────────────────────────────────────────────────────
#  Installation / mise à jour de la page centrale.
#  À lancer depuis le dossier page-centrale :   sudo ./installation/installer.sh
#  On peut le relancer sans risque : il ne touche ni à ta clé,
#  ni à tes sources, ni aux actus déjà récupérées.
# ─────────────────────────────────────────────────────────────
set -euo pipefail

# Réglages (modifiables seulement pour les tests)
RACINE="${RACINE:-}"                     # préfixe de tous les chemins (vide = le vrai système)
UTILISATEUR="${UTILISATEUR:-${SUDO_USER:-romain}}"
SANS_SYSTEME="${SANS_SYSTEME:-0}"        # 1 = ne pas appeler systemctl / nginx / chown (tests)

DEPOT="$(cd "$(dirname "$0")/.." && pwd)"
DOSSIER="/home/$UTILISATEUR/centrale"
WEB="/var/www/html/centrale"
SITE_NGINX="/etc/nginx/sites-available/default"
ANCRE='server_name www.picardromain.fr picardromain.fr; # managed by Certbot'
INCLUDE='    include snippets/centrale.conf;'

vert() { printf '\033[32m✔ %s\033[0m\n' "$*"; }
info() { printf '  %s\n' "$*"; }
stop() { printf '\033[31m✘ %s\033[0m\n' "$*" >&2; exit 1; }

if [[ "$SANS_SYSTEME" != 1 && $EUID -ne 0 ]]; then
  stop "Lance-moi avec sudo :  sudo ./installation/installer.sh"
fi
if [[ "$UTILISATEUR" == root ]]; then
  stop "Lance-moi depuis ton compte avec sudo (pas en étant connecté en root) : sudo ./installation/installer.sh"
fi
if [[ "$SANS_SYSTEME" != 1 ]] && ! id "$UTILISATEUR" >/dev/null 2>&1; then
  stop "L'utilisateur $UTILISATEUR n'existe pas."
fi
proprio() { [[ "$SANS_SYSTEME" == 1 ]] || chown -R "$UTILISATEUR:$UTILISATEUR" "$@"; }

echo "Installation de la page centrale pour $UTILISATEUR"
echo

# ── 1. Le programme des condensés ──
mkdir -p "$RACINE$DOSSIER/donnees"
rm -rf "$RACINE$DOSSIER/actus"
cp -r "$DEPOT/serveur/actus" "$RACINE$DOSSIER/actus"
cp "$DEPOT/serveur/centrale.py" "$DEPOT/serveur/cle.env.exemple" "$RACINE$DOSSIER/"
find "$RACINE$DOSSIER/actus" -name '__pycache__' -prune -exec rm -rf {} +
for f in reglages.toml sources.toml marches.toml; do
  if [[ ! -f "$RACINE$DOSSIER/$f" ]]; then
    cp "$DEPOT/serveur/$f" "$RACINE$DOSSIER/$f"
  elif ! cmp -s "$DEPOT/serveur/$f" "$RACINE$DOSSIER/$f"; then
    cp "$DEPOT/serveur/$f" "$RACINE$DOSSIER/$f.nouveau"
    info "$f gardé tel quel (tu l'as peut-être modifié). La version d'origine est dans $f.nouveau"
  fi
done
proprio "$RACINE$DOSSIER"
vert "Programme copié dans $DOSSIER"

# ── 2. La clé de l'IA ──
CLE_ENV="$RACINE$DOSSIER/cle.env"
if [[ ! -s "$CLE_ENV" ]] || ! grep -Eq '^(GEMINI|ANTHROPIC)_API_KEY=.+' "$CLE_ENV"; then
  CLE="${CLE:-}"
  if [[ -z "$CLE" && -t 0 ]]; then
    echo
    echo "Colle ta clé Gemini (elle ne s'affiche pas, c'est normal), puis Entrée."
    echo "Laisse vide pour la mettre plus tard."
    read -rs CLE
    echo
  fi
  ( umask 077; printf 'GEMINI_API_KEY=%s\nANTHROPIC_API_KEY=\n' "${CLE// /}" > "$CLE_ENV" )
  if [[ -n "$CLE" ]]; then vert "Clé enregistrée"; else info "Pas de clé pour l'instant : les actus s'afficheront sans condensé."; fi
else
  vert "Clé déjà présente (non modifiée)"
fi
chmod 600 "$CLE_ENV"
proprio "$CLE_ENV"

# ── 3. La page ──
mkdir -p "$RACINE$WEB/data"
for f in index.html style.css manifest.json sw.js; do cp "$DEPOT/web/$f" "$RACINE$WEB/"; done
rm -rf "$RACINE$WEB/js" "$RACINE$WEB/icones"
cp -r "$DEPOT/web/js" "$DEPOT/web/icones" "$RACINE$WEB/"
# Nouvelle version du mode hors ligne à chaque installation : le téléphone prend la mise à jour
VERSION="centrale-$(date +%Y%m%d%H%M%S)"
sed -i "s/^const VERSION = '.*';/const VERSION = '$VERSION';/" "$RACINE$WEB/sw.js"
proprio "$RACINE$WEB"
vert "Page copiée dans $WEB"

# ── 4. La tâche planifiée (toutes les heures) ──
mkdir -p "$RACINE/etc/systemd/system"
for f in centrale-actus.service centrale-actus.timer; do
  sed -e "s#@UTILISATEUR@#$UTILISATEUR#g" -e "s#@DOSSIER@#$DOSSIER#g" -e "s#@WEB@#$WEB#g" \
    "$DEPOT/installation/$f" > "$RACINE/etc/systemd/system/$f"
done
if [[ "$SANS_SYSTEME" != 1 ]]; then
  systemctl daemon-reload
  systemctl enable --now centrale-actus.timer >/dev/null
fi
vert "Tâche planifiée active (toutes les heures)"

# ── 5. Nginx ──
# Toute modification est testée (nginx -t) ; si Nginx refuse, on remet exactement ce qu'il y avait.
SNIPPET="$RACINE/etc/nginx/snippets/centrale.conf"
CONF="$RACINE$SITE_NGINX"
mkdir -p "$RACINE/etc/nginx/snippets"
ANCIEN_SNIPPET=""
[[ -f "$SNIPPET" ]] && ANCIEN_SNIPPET="$(mktemp)" && cp "$SNIPPET" "$ANCIEN_SNIPPET"
CONF_AVANT="$(mktemp)"
cp "$CONF" "$CONF_AVANT"

if ! grep -qF 'include snippets/centrale.conf;' "$CONF"; then
  n=$(grep -cF "$ANCRE" "$CONF" || true)
  if [[ "$n" != 1 ]]; then
    rm -f "$CONF_AVANT" "$ANCIEN_SNIPPET"
    stop "Je ne retrouve pas la ligne du site picardromain.fr dans $SITE_NGINX ($n fois au lieu d'une).
  Rien n'a été changé dans Nginx. Regarde la partie « Si ça ne marche plus » du GUIDE."
  fi
  [[ -f "$CONF.avant-centrale" ]] || cp "$CONF" "$CONF.avant-centrale"
  awk -v ancre="$ANCRE" -v ajout="$INCLUDE" '{ print } index($0, ancre) { print ajout }' "$CONF_AVANT" > "$CONF"
fi
cp "$DEPOT/installation/nginx-centrale.conf" "$SNIPPET"

if [[ "$SANS_SYSTEME" != 1 ]]; then
  if nginx -t 2>/tmp/centrale-nginx.log; then
    systemctl reload-or-restart nginx   # le démarre aussi s'il était arrêté
  else
    cp "$CONF_AVANT" "$CONF"
    if [[ -n "$ANCIEN_SNIPPET" ]]; then cp "$ANCIEN_SNIPPET" "$SNIPPET"; else rm -f "$SNIPPET"; fi
    cat /tmp/centrale-nginx.log >&2
    rm -f "$CONF_AVANT" "$ANCIEN_SNIPPET"
    stop "Nginx a refusé le réglage : j'ai tout remis comme avant, ton site n'est pas touché."
  fi
fi
rm -f "$CONF_AVANT" "$ANCIEN_SNIPPET"
vert "Nginx réglé et testé"

# ── 6. Premier passage ──
if [[ "$SANS_SYSTEME" != 1 ]]; then
  echo
  echo "Premier passage (ça peut prendre quelques minutes)…"
  sudo -u "$UTILISATEUR" /usr/bin/python3 "$DOSSIER/centrale.py" --une-fois || true
fi

echo
vert "Terminé !"
echo "  Page :          https://picardromain.fr/centrale/"
echo "  Vérification :  ./installation/verifier.sh"
