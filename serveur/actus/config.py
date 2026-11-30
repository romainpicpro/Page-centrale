"""Lecture des réglages, des sources et de la clé de l'IA."""
from __future__ import annotations

import tomllib
from dataclasses import dataclass
from pathlib import Path

ONGLETS = ("tech", "invest", "sport")
NIVEAUX = ("normale", "importante", "urgente")
FOURNISSEURS = {"gemini": "GEMINI_API_KEY", "claude": "ANTHROPIC_API_KEY"}


class ConfigInvalide(Exception):
    """Un fichier de réglages est faux. Le message dit quoi corriger, en français."""


class CleManquante(Exception):
    """La clé de l'IA n'est pas dans cle.env."""


@dataclass(frozen=True)
class Source:
    nom: str
    onglet: str
    url: str
    importance_min: str = "normale"  # ex. "importante" pour les alertes du CERT-FR


@dataclass(frozen=True)
class Reglages:
    fournisseur: str = "gemini"
    modele: str = "gemini-3.5-flash-lite"
    max_par_source: int = 10
    jours_conservation: int = 14
    max_essais: int = 3
    sortie: Path = Path("/var/www/html/centrale/data/actus.json")
    archive: Path = Path("/home/romain/centrale/donnees/archive.json")


def _lire_toml(chemin: Path) -> dict:
    try:
        with open(chemin, "rb") as f:
            return tomllib.load(f)
    except FileNotFoundError:
        raise ConfigInvalide(f"Fichier introuvable : {chemin}")
    except tomllib.TOMLDecodeError as e:
        raise ConfigInvalide(f"Le fichier {chemin.name} est mal écrit ({e}). "
                             "Vérifie les guillemets et les crochets autour de la ligne indiquée.")


def charger_reglages(chemin: Path) -> Reglages:
    d = _lire_toml(chemin)
    r = Reglages()
    fournisseur = d.get("fournisseur", r.fournisseur)
    if fournisseur not in FOURNISSEURS:
        raise ConfigInvalide(f"fournisseur = \"{fournisseur}\" n'existe pas : choisis gemini ou claude.")
    try:
        return Reglages(
            fournisseur=fournisseur,
            modele=str(d.get("modele", r.modele)),
            max_par_source=int(d.get("max_par_source", r.max_par_source)),
            jours_conservation=int(d.get("jours_conservation", r.jours_conservation)),
            max_essais=int(d.get("max_essais", r.max_essais)),
            sortie=Path(d.get("sortie", r.sortie)),
            archive=Path(d.get("archive", r.archive)),
        )
    except (TypeError, ValueError) as e:
        raise ConfigInvalide(f"Une valeur de {chemin.name} n'est pas un nombre : {e}")


def charger_sources(chemin: Path) -> list[Source]:
    d = _lire_toml(chemin)
    sources = []
    for i, s in enumerate(d.get("source", []), 1):
        nom = s.get("nom") or f"source n°{i}"
        if s.get("onglet") not in ONGLETS:
            raise ConfigInvalide(f"Source « {nom} » : onglet = \"{s.get('onglet')}\" n'existe pas. "
                                 "Mets tech, invest ou sport.")
        if not str(s.get("url", "")).startswith(("http://", "https://")):
            raise ConfigInvalide(f"Source « {nom} » : l'adresse doit commencer par https://")
        imp = s.get("importance_min", "normale")
        if imp not in NIVEAUX:
            raise ConfigInvalide(f"Source « {nom} » : importance_min = \"{imp}\" n'existe pas. "
                                 "Mets normale, importante ou urgente.")
        sources.append(Source(nom, s["onglet"], s["url"], imp))
    if not sources:
        raise ConfigInvalide(f"Aucune source dans {chemin.name}.")
    return sources


def lire_cle(chemin: Path, fournisseur: str) -> str:
    nom = FOURNISSEURS[fournisseur]
    try:
        lignes = Path(chemin).read_text(encoding="utf-8").splitlines()
    except FileNotFoundError:
        raise CleManquante(f"Le fichier {chemin} n'existe pas.")
    for ligne in lignes:
        if ligne.strip().startswith(nom + "="):
            cle = ligne.split("=", 1)[1].strip().strip('"').strip("'")
            if cle:
                return cle
    raise CleManquante(f"Pas de ligne {nom}=… remplie dans {chemin}.")
