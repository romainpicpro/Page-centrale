#!/usr/bin/env python3
"""Programme des condensés de la page centrale.

    python3 centrale.py --une-fois         récupère les actus et écrit les condensés (lancé toutes les heures)
    python3 centrale.py --verifier         vérifie que tout est bien réglé
    python3 centrale.py --tester-sources   teste chaque flux RSS de sources.toml
    python3 centrale.py --lister-modeles   liste les modèles Gemini « flash-lite » disponibles avec ta clé
    python3 centrale.py --chercher-flux https://site.fr   trouve les flux RSS d'un site et les teste
    python3 centrale.py --tester-marches   teste la récupération des cours de bourse
"""
from __future__ import annotations

import argparse
import fcntl
import json
import sys
from datetime import datetime, timezone
from pathlib import Path

from actus.config import (CleManquante, ConfigInvalide, charger_reglages, charger_sources, lire_cle)
from actus.flux import Article, analyser_flux, telecharger, trouver_flux
from actus.ia import QuotaAtteint, ReponseInvalide, creer_appel, creer_resumeur
from actus.marches import charger_valeurs, creer_analyste, lire_cours, url_cours
from actus.pipeline import executer

ICI = Path(__file__).resolve().parent


def ok(t):
    print(f"OK        {t}", flush=True)


def probleme(t, quoi_faire=""):
    print(f"PROBLÈME  {t}" + (f"\n          → {quoi_faire}" if quoi_faire else ""), flush=True)


def une_fois() -> int:
    try:
        reglages = charger_reglages(ICI / "reglages.toml")
        sources = charger_sources(ICI / "sources.toml")
    except ConfigInvalide as e:
        probleme(str(e))
        return 1
    try:
        valeurs = charger_valeurs(ICI / "marches.toml")
    except ConfigInvalide as e:
        probleme(f"{e} La bourse est ignorée pour ce passage.")
        valeurs = []
    try:
        cle = lire_cle(ICI / "cle.env", reglages.fournisseur)
        resumeur = creer_resumeur(reglages, cle)
        analyste = creer_analyste(creer_appel(reglages, cle))
    except CleManquante as e:
        probleme(f"{e} Les actus s'affichent quand même, sans condensé.",
                 "relance : sudo ./installation/installer.sh")
        resumeur = analyste = None

    reglages.archive.parent.mkdir(parents=True, exist_ok=True)
    with open(reglages.archive.parent / ".verrou", "w") as verrou:
        try:
            fcntl.flock(verrou, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            print("Un passage est déjà en cours, rien à faire.", flush=True)
            return 0
        b = executer(reglages, sources, resumeur, datetime.now(timezone.utc).replace(microsecond=0),
                     valeurs=valeurs, analyste=analyste)

    for e in b.erreurs:
        print(f"  ! {e}", flush=True)
    print(f"Terminé : {b.nouvelles} nouvelles actus, {b.resumees} condensés écrits, "
          f"{b.en_attente} en attente de condensé.", flush=True)
    if b.quota_atteint:
        print("Quota gratuit de l'IA atteint : arrêt des condensés pour ce passage, "
              "on reprend à la prochaine heure.", flush=True)
    return 0


def tester_sources() -> int:
    try:
        sources = charger_sources(ICI / "sources.toml")
    except ConfigInvalide as e:
        probleme(str(e))
        return 1
    rate = 0
    for s in sources:
        try:
            n = len(analyser_flux(telecharger(s.url), s))
            (ok if n else probleme)(f"{s.nom} : {n} articles  ({s.url})")
            rate += not n
        except Exception as e:
            probleme(f"{s.nom} : {e}  ({s.url})", "adresse à changer dans sources.toml")
            rate += 1
    return 1 if rate else 0


def verifier() -> int:
    soucis = 0
    try:
        reglages = charger_reglages(ICI / "reglages.toml")
        ok(f"reglages.toml lu : IA = {reglages.fournisseur}, modèle = {reglages.modele}")
        n = len(charger_sources(ICI / "sources.toml"))
        ok(f"sources.toml lu : {n} sources")
    except ConfigInvalide as e:
        probleme(str(e))
        return 1

    cle_env = ICI / "cle.env"
    try:
        cle = lire_cle(cle_env, reglages.fournisseur)
        if cle_env.stat().st_mode & 0o077:
            probleme("cle.env est lisible par d'autres utilisateurs", f"chmod 600 {cle_env}")
            soucis += 1
        else:
            ok("clé de l'IA présente et protégée")
        test = Article("test", "tech", "Test", "Mise à jour de sécurité pour OpenSSH", "https://exemple.fr",
                       datetime.now(timezone.utc), "OpenSSH publie un correctif pour une faille.")
        try:
            creer_resumeur(reglages, cle)(test, test.extrait)
            ok("l'IA répond et écrit un condensé correct")
        except QuotaAtteint:
            ok("la clé marche, mais le quota gratuit est atteint pour le moment (ça repartira)")
        except ReponseInvalide as e:
            soucis += 1
            if "404" in str(e):
                probleme(f"le modèle « {reglages.modele} » est refusé par l'IA ({str(e)[:160]})",
                         "python3 ~/centrale/centrale.py --lister-modeles, puis change la ligne modele de reglages.toml")
            elif any(c in str(e) for c in ("400", "401", "403")):
                probleme(f"la clé est refusée : {e}", "recrée une clé et relance l'installeur")
            else:
                probleme(f"l'IA ne répond pas : {e}", "vérifie la connexion Internet du serveur")
    except CleManquante as e:
        probleme(str(e), "relance : sudo ./installation/installer.sh")
        soucis += 1

    sortie = reglages.sortie
    if not sortie.parent.exists():
        probleme(f"le dossier {sortie.parent} n'existe pas", "relance : sudo ./installation/installer.sh")
        soucis += 1
    else:
        try:
            genere = json.loads(sortie.read_text())["genere_le"]
            age = datetime.now(timezone.utc) - datetime.fromisoformat(genere)
            minutes = int(age.total_seconds() // 60)
            if minutes <= 120:
                ok(f"actus.json mis à jour il y a {minutes} min")
            else:
                probleme(f"actus.json n'a pas été mis à jour depuis {minutes // 60} h",
                         "regarde : journalctl -u centrale-actus -n 50")
                soucis += 1
        except (FileNotFoundError, KeyError, ValueError):
            probleme("actus.json n'existe pas encore", "lance : python3 ~/centrale/centrale.py --une-fois")
            soucis += 1
    print("\nTout est bon." if not soucis else f"\n{soucis} problème(s) à régler.", flush=True)
    return 1 if soucis else 0


def lister_modeles() -> int:
    try:
        cle = lire_cle(ICI / "cle.env", "gemini")
    except CleManquante as e:
        probleme(str(e))
        return 1
    import urllib.request
    req = urllib.request.Request("https://generativelanguage.googleapis.com/v1beta/models?pageSize=200",
                                 headers={"x-goog-api-key": cle})
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            modeles = json.loads(r.read()).get("models", [])
    except Exception as e:
        probleme(f"impossible de lister les modèles : {e}")
        return 1
    noms = sorted(m["name"].removeprefix("models/") for m in modeles
                  if "generateContent" in m.get("supportedGenerationMethods", []))
    legers = [n for n in noms if "flash-lite" in n] or noms
    print("Modèles utilisables (mets-en un dans la ligne modele de reglages.toml) :")
    for n in legers:
        print(f"  {n}")
    return 0


def chercher_flux(adresse: str) -> int:
    from actus.config import Source
    if not adresse.startswith(("http://", "https://")):
        adresse = "https://" + adresse
    try:
        page = telecharger(adresse)
    except Exception as e:
        probleme(f"impossible d'ouvrir {adresse} : {e}")
        return 1
    try:  # l'adresse est peut-être déjà un flux
        n = len(analyser_flux(page, Source("test", "tech", adresse)))
        if n:
            ok(f"c'est déjà un flux : {n} articles  ({adresse})")
            return 0
    except ValueError:
        pass
    flux = trouver_flux(page, adresse)
    if not flux:
        probleme(f"aucun flux annoncé sur {adresse}",
                 "essaie la page « RSS » du site, ou une page de rubrique (ex. /bourse/)")
        return 1
    print(f"Flux trouvés sur {adresse} :")
    for titre, url in flux:
        try:
            n = len(analyser_flux(telecharger(url), Source("test", "tech", url)))
            (ok if n else probleme)(f"{n} articles  {titre or '(sans titre)'}\n          {url}")
        except Exception as e:
            probleme(f"{titre or '(sans titre)'} : {e}\n          {url}", "pas utilisable")
    print("Copie l'adresse qui te plaît dans sources.toml.")
    return 0


def tester_marches() -> int:
    from actus.pipeline import telecharger_cours_web
    try:
        valeurs = charger_valeurs(ICI / "marches.toml")
    except ConfigInvalide as e:
        probleme(str(e))
        return 1
    if not valeurs:
        probleme("marches.toml est vide ou absent", "relance : sudo ./installation/installer.sh")
        return 1
    rates = []
    for v in valeurs:
        try:
            c = lire_cours(telecharger_cours_web(url_cours(v.symbole)))
            ok(f"{v.nom} ({v.symbole}) : {c['prix']} {c['devise']}, {c['variation_jour']:+.2f} % aujourd'hui")
        except Exception as e:
            rates.append(v.symbole)
            probleme(f"{v.nom} ({v.symbole}) : {e}", "symbole à corriger dans marches.toml (voir finance.yahoo.com)")
    print(f"\n{len(valeurs) - len(rates)}/{len(valeurs)} valeurs OK.")
    return 1 if len(rates) == len(valeurs) else 0


def main() -> int:
    p = argparse.ArgumentParser(description="Programme des condensés de la page centrale.")
    g = p.add_mutually_exclusive_group(required=True)
    g.add_argument("--une-fois", action="store_true", help="un passage complet (utilisé toutes les heures)")
    g.add_argument("--verifier", action="store_true", help="vérifie les réglages, la clé et la dernière mise à jour")
    g.add_argument("--tester-sources", action="store_true", help="teste chaque flux de sources.toml")
    g.add_argument("--lister-modeles", action="store_true", help="liste les modèles Gemini disponibles")
    g.add_argument("--chercher-flux", metavar="ADRESSE", help="trouve et teste les flux RSS d'un site")
    g.add_argument("--tester-marches", action="store_true", help="teste la récupération des cours de bourse")
    a = p.parse_args()
    if a.une_fois:
        return une_fois()
    if a.verifier:
        return verifier()
    if a.lister_modeles:
        return lister_modeles()
    if a.chercher_flux:
        return chercher_flux(a.chercher_flux)
    if a.tester_marches:
        return tester_marches()
    return tester_sources()


if __name__ == "__main__":
    sys.exit(main())
