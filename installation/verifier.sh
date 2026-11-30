#!/usr/bin/env bash
# Vérifie que la page centrale tourne bien.   ./installation/verifier.sh
set -uo pipefail
UTILISATEUR="${SUDO_USER:-$USER}"
DOSSIER="/home/$UTILISATEUR/centrale"
ADRESSE="https://picardromain.fr/centrale"
# On interroge Nginx directement sur le serveur (beaucoup de box ne laissent pas
# un appareil de la maison passer par l'adresse publique pour revenir chez lui)
CURL=(curl -s -o /dev/null -w '%{http_code}' --max-time 10 --resolve picardromain.fr:443:127.0.0.1)
soucis=0
ok()       { printf 'OK        %s\n' "$*"; }
probleme() { printf 'PROBLÈME  %s\n          → %s\n' "$1" "$2"; soucis=$((soucis + 1)); }

echo "── Tâche planifiée ──"
if systemctl is-active --quiet centrale-actus.timer; then
  ok "active : prochain passage $(systemctl show centrale-actus.timer -p NextElapseUSecRealtime --value)"
else
  probleme "la tâche planifiée est arrêtée" "sudo systemctl enable --now centrale-actus.timer"
fi
if [[ "$(systemctl show centrale-actus.service -p Result --value)" == "success" ]]; then
  ok "le dernier passage s'est bien terminé"
else
  probleme "le dernier passage a échoué" "journalctl -u centrale-actus -n 50"
fi

echo "── Programme ──"
python3 "$DOSSIER/centrale.py" --verifier || soucis=$((soucis + 1))

echo "── Site ──"
code=$("${CURL[@]}" "$ADRESSE/")
if [[ "$code" == 200 ]]; then ok "la page répond ($ADRESSE/)"; else probleme "la page répond $code" "sudo nginx -t puis sudo systemctl reload nginx"; fi
code=$("${CURL[@]}" "$ADRESSE/data/actus.json")
if [[ "$code" == 200 ]]; then ok "les actus sont servies"; else probleme "actus.json répond $code" "python3 $DOSSIER/centrale.py --une-fois"; fi
expose=0
for secret in cle.env ../cle.env .git/config; do
  code=$("${CURL[@]}" "$ADRESSE/$secret")
  if [[ "$code" == 200 ]]; then probleme "$secret est visible sur Internet !" "préviens Claude tout de suite"; expose=1; fi
done
(( expose )) || ok "la clé n'est pas visible sur Internet"

echo "── Certificat https ──"
if systemctl is-active --quiet certbot.timer || systemctl is-active --quiet snap.certbot.renew.timer; then
  ok "renouvellement automatique actif"
else
  probleme "le renouvellement automatique du certificat ne tourne pas" "sudo certbot renew --dry-run"
fi

echo
if (( soucis == 0 )); then echo "Tout est bon."; else echo "$soucis problème(s) à régler (voir GUIDE.md, « Si ça ne marche plus »)."; fi
exit $(( soucis > 0 ))
