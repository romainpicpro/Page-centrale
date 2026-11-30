#!/usr/bin/env bash
# Teste l'installeur dans un faux système de fichiers.   bash installation/tests/test_installer.sh
set -euo pipefail
ICI="$(cd "$(dirname "$0")" && pwd)"
R="$(mktemp -d)"
trap 'rm -rf "$R"' EXIT
echec() { echo "ÉCHEC : $*"; exit 1; }

mkdir -p "$R/etc/nginx/sites-available"
cp "$ICI/nginx-default-releve.conf" "$R/etc/nginx/sites-available/default"
export RACINE="$R" UTILISATEUR=romain SANS_SYSTEME=1 CLE="ma-cle-test"

bash "$ICI/../installer.sh" </dev/null >/dev/null

C="$R/etc/nginx/sites-available/default"
[[ $(grep -c 'include snippets/centrale.conf;' "$C") == 1 ]] || echec "include absent ou en double"
# l'include est dans le bloc 443, juste après la ligne Certbot
grep -A1 'server_name www.picardromain.fr picardromain.fr; # managed by Certbot' "$C" | grep -q 'include snippets/centrale.conf;' || echec "include mal placé"
[[ -f "$C.avant-centrale" ]] || echec "pas de sauvegarde Nginx"
[[ $(stat -c %a "$R/home/romain/centrale/cle.env") == 600 ]] || echec "cle.env pas en 600"
grep -q '^GEMINI_API_KEY=ma-cle-test$' "$R/home/romain/centrale/cle.env" || echec "clé mal écrite"
[[ -f "$R/var/www/html/centrale/index.html" && -d "$R/var/www/html/centrale/data" ]] || echec "page absente"
grep -q "romain" "$R/etc/systemd/system/centrale-actus.service" || echec "service mal généré"
grep -q "@" "$R/etc/systemd/system/centrale-actus.service" && echec "service : @…@ non remplacé"
grep -q "centrale-v1" "$R/var/www/html/centrale/sw.js" && echec "version du sw.js non changée"

# Rien du programme ni de la clé sous /var/www, pas de tests publiés
find "$R/var/www" \( -name 'cle.env*' -o -name '*.py' -o -name 'tests' -o -name '*.toml' \) | grep -q . && echec "fichier privé publié"

# 2e passage : rien ne change, rien n'est écrasé
echo 'GEMINI_API_KEY=cle-perso' > "$R/home/romain/centrale/cle.env"
echo '# perso' >> "$R/home/romain/centrale/sources.toml"
echo '{"actus":[]}' > "$R/var/www/html/centrale/data/actus.json"
mkdir -p "$R/home/romain/centrale/donnees" && echo '{}' > "$R/home/romain/centrale/donnees/archive.json"
CLE="" bash "$ICI/../installer.sh" </dev/null >/dev/null
[[ $(grep -c 'include snippets/centrale.conf;' "$C") == 1 ]] || echec "include ajouté deux fois"
grep -q 'cle-perso' "$R/home/romain/centrale/cle.env" || echec "clé écrasée"
grep -q '# perso' "$R/home/romain/centrale/sources.toml" || echec "sources.toml écrasé"
[[ -f "$R/home/romain/centrale/sources.toml.nouveau" ]] || echec "pas de sources.toml.nouveau"
[[ -f "$R/var/www/html/centrale/data/actus.json" ]] || echec "actus.json effacé"
[[ -f "$R/home/romain/centrale/donnees/archive.json" ]] || echec "archive effacée"

# Ancre introuvable : arrêt sans rien casser
cp "$ICI/nginx-default-releve.conf" "$C"
sed -i 's/# managed by Certbot$//' "$C"
sed -i '/include snippets/d' "$C"
if bash "$ICI/../installer.sh" </dev/null >/dev/null 2>&1; then echec "aurait dû s'arrêter"; fi
grep -q 'include snippets' "$C" && echec "Nginx modifié malgré l'erreur"

# Refus si l'utilisateur est root
cp "$ICI/nginx-default-releve.conf" "$C"
if UTILISATEUR=root bash "$ICI/../installer.sh" </dev/null >/dev/null 2>&1; then echec "aurait dû refuser root"; fi
[[ -d "$R/home/root" ]] && echec "installé dans /home/root"

# La mise à jour remplace le snippet (et la sauvegarde d'origine n'est pas écrasée)
echo "# ancien" > "$R/etc/nginx/snippets/centrale.conf"
bash "$ICI/../installer.sh" </dev/null >/dev/null
grep -q "# ancien" "$R/etc/nginx/snippets/centrale.conf" && echec "snippet non mis à jour"

echo "installeur : tous les tests réussis"
