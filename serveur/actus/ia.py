"""Écriture des condensés par l'IA (Gemini par défaut, Claude en option)."""
from __future__ import annotations

import json
import re
import urllib.error
import urllib.request
from typing import Callable

from .config import ConfigInvalide, Reglages
from .flux import Article

MAX_TEXTE = 8000
THEMES = ("reseau", "systeme", "cybersecurite", "cloud", "developpement", "donnees", "finance", "sport", "autre")

CONSIGNE = """Tu écris des condensés d'actualité pour Romain, étudiant en BTS SIO option SISR \
(réseaux, systèmes, cybersécurité) qui débute en bourse (actions, ETF, PEA).

Réponds UNIQUEMENT avec un objet JSON de cette forme :
{"accroche": "…", "importance": "normale" | "importante" | "urgente", "theme": "…",
 "points": ["…", "…", "…"], "bts": true ou false, "lien_bts": "…" ou null,
 "lexique": [{"mot": "…", "definition": "…"}]}

Règles :
- "accroche" : UNE phrase de 15 mots au maximum, affichée sous le titre, qui donne envie de lire \
en disant ce qui est intéressant pour Romain. Concrète et vraie : pas de mystère artificiel, \
pas de « vous ne croirez jamais », pas de point d'exclamation, rien qui ne soit dans l'article.
- "importance" : sois exigeant, la plupart des actus sont "normale".
  "urgente" seulement s'il faut AGIR vite : faille activement exploitée ou correctif à appliquer \
immédiatement sur un logiciel répandu en entreprise ; changement qui touche l'argent d'un particulier \
à très court terme (frais bancaires, taux du livret A, fiscalité du PEA, faillite ou incident d'une banque en ligne).
  "importante" si c'est à connaître sans urgence : décision de la BCE ou de la Fed, forte chute ou \
hausse des marchés, vulnérabilité critique sans exploitation connue, nouveauté majeure du programme \
SISR (réseau, système, cybersécurité, cloud), nouvelle règle pour l'épargne.
  "normale" pour tout le reste, et pour le sport sauf événement exceptionnel.
- "theme" : le domaine principal parmi reseau, systeme, cybersecurite, cloud, developpement, donnees, \
finance, sport, autre (sans accent, en minuscules).
- "points" contient exactement 3 phrases, dans cet ordre :
  1. Ce qui s'est passé.  2. Pourquoi c'est important.  3. Ce que ça change pour Romain.
  Chaque phrase fait 25 mots au maximum. Mots simples, tutoiement, pas de jargon sans explication.
- "bts" vaut true seulement si l'actu touche le programme du BTS SIO SISR : réseaux, systèmes, \
cybersécurité, virtualisation, cloud, sauvegarde, identité et annuaire, RGPD, supervision.
- "lien_bts" : si bts vaut true, une phrase qui dit quelle partie du programme est concernée. Sinon null.
- "lexique" : de 0 à 5 mots techniques QUI APPARAISSENT dans tes 3 points, recopiés à l'identique, \
chacun avec une définition simple de 20 mots au maximum.
- N'invente rien : si l'article est trop court, reste prudent et général."""

SCHEMA_GEMINI = {
    "type": "OBJECT",
    "properties": {
        "accroche": {"type": "STRING"},
        "importance": {"type": "STRING", "enum": ["normale", "importante", "urgente"]},
        "theme": {"type": "STRING", "enum": list(THEMES)},
        "points": {"type": "ARRAY", "items": {"type": "STRING"}},
        "bts": {"type": "BOOLEAN"},
        "lien_bts": {"type": "STRING", "nullable": True},
        "lexique": {"type": "ARRAY", "items": {
            "type": "OBJECT",
            "properties": {"mot": {"type": "STRING"}, "definition": {"type": "STRING"}},
            "required": ["mot", "definition"]}},
    },
    "required": ["points", "bts", "lexique"],
}


class QuotaAtteint(Exception):
    """L'IA refuse : quota gratuit épuisé (HTTP 429) ou plus de crédit."""


class ReponseInvalide(Exception):
    """L'IA a répondu à côté (JSON cassé, mauvais format) : compte comme un essai raté."""


class ErreurTemporaire(ReponseInvalide):
    """Réseau coupé, IA surchargée, clé ou modèle refusés : on arrête le passage SANS compter d'essai."""

    def __init__(self, message: str, code: int | None = None):
        super().__init__(message)
        self.code = code


def poster_json(url: str, entetes: dict, corps: dict, timeout: int = 60) -> dict:
    req = urllib.request.Request(url, data=json.dumps(corps).encode(), method="POST",
                                 headers={"Content-Type": "application/json", **entetes})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return json.loads(r.read())
    except urllib.error.HTTPError as e:
        detail = e.read()[:300].decode("utf-8", "replace")
        if e.code == 429 or (e.code in (400, 402, 403) and re.search(r"credit|billing|quota", detail, re.I)):
            raise QuotaAtteint(f"HTTP {e.code}") from None
        if e.code >= 500 or e.code in (401, 403, 404, 408):
            raise ErreurTemporaire(f"HTTP {e.code} : {detail}", e.code) from None
        raise ReponseInvalide(f"HTTP {e.code} : {detail}") from None
    except json.JSONDecodeError as e:
        raise ReponseInvalide(f"réponse illisible : {e}") from None
    except (urllib.error.URLError, TimeoutError, OSError) as e:
        raise ErreurTemporaire(f"appel impossible : {e}") from None


def valider_condense(data) -> dict:
    if not isinstance(data, dict):
        raise ReponseInvalide("la réponse n'est pas un objet JSON")
    points = data.get("points")
    if not (isinstance(points, list) and len(points) == 3
            and all(isinstance(p, str) and p.strip() for p in points)):
        raise ReponseInvalide("il faut exactement 3 points")
    bts = data.get("bts")
    if not isinstance(bts, bool):
        raise ReponseInvalide("bts doit valoir true ou false")
    lien = data.get("lien_bts")
    lien = lien.strip() if isinstance(lien, str) and lien.strip() else None
    lexique = data.get("lexique", [])
    if not isinstance(lexique, list) or len(lexique) > 5:
        raise ReponseInvalide("lexique : 5 mots au maximum")
    propre = []
    for e in lexique:
        if not (isinstance(e, dict) and isinstance(e.get("mot"), str) and e["mot"].strip()
                and isinstance(e.get("definition"), str) and e["definition"].strip()):
            raise ReponseInvalide("lexique : chaque mot a besoin d'une définition")
        propre.append({"mot": e["mot"].strip(), "definition": e["definition"].strip()})
    accroche = data.get("accroche")
    accroche = accroche.strip()[:200] if isinstance(accroche, str) and accroche.strip() else None
    importance = data.get("importance") if data.get("importance") in ("normale", "importante", "urgente") else "normale"
    theme = data.get("theme") if data.get("theme") in THEMES else "autre"
    return {"accroche": accroche, "importance": importance, "theme": theme, "points": [p.strip() for p in points], "bts": bts,
            "lien_bts": lien if bts else None, "lexique": propre}


def _json_dans(texte: str):
    texte = re.sub(r"^\s*```(?:json)?\s*|\s*```\s*$", "", texte.strip())
    try:
        return json.loads(texte)
    except json.JSONDecodeError:
        raise ReponseInvalide("la réponse n'est pas du JSON") from None


def _demande(article: Article, texte: str) -> str:
    return (f"Source : {article.source}\nTitre : {article.titre}\n\n"
            f"Article :\n{(texte or article.extrait)[:MAX_TEXTE]}")


def creer_appel(reglages: Reglages, cle: str, envoyer: Callable = poster_json) -> Callable[[str, str, dict], object]:
    """Renvoie appeler(consigne, demande, schema_gemini) -> objet JSON de la réponse."""
    if reglages.fournisseur == "gemini":
        url = (f"https://generativelanguage.googleapis.com/v1beta/models/"
               f"{reglages.modele}:generateContent")

        def appeler(consigne: str, demande: str, schema: dict):
            corps = {"systemInstruction": {"parts": [{"text": consigne}]},
                     "contents": [{"role": "user", "parts": [{"text": demande}]}],
                     "generationConfig": {"responseMimeType": "application/json",
                                          "responseSchema": schema, "temperature": 0.3}}
            rep = envoyer(url, {"x-goog-api-key": cle}, corps)
            try:
                brut = rep["candidates"][0]["content"]["parts"][0]["text"]
            except (KeyError, IndexError, TypeError):
                raise ReponseInvalide("réponse Gemini vide (contenu peut-être bloqué)") from None
            return _json_dans(brut)
        return appeler

    if reglages.fournisseur == "claude":
        def appeler(consigne: str, demande: str, schema: dict):
            corps = {"model": reglages.modele, "max_tokens": 900, "system": consigne,
                     "messages": [{"role": "user", "content": demande}]}
            rep = envoyer("https://api.anthropic.com/v1/messages",
                          {"x-api-key": cle, "anthropic-version": "2023-06-01"}, corps)
            try:
                brut = "".join(b["text"] for b in rep["content"] if b.get("type") == "text")
            except (KeyError, TypeError):
                raise ReponseInvalide("réponse Claude vide") from None
            return _json_dans(brut)
        return appeler

    raise ConfigInvalide(f"fournisseur inconnu : {reglages.fournisseur}")


def creer_resumeur(reglages: Reglages, cle: str,
                   envoyer: Callable = poster_json) -> Callable[[Article, str], dict]:
    appeler = creer_appel(reglages, cle, envoyer)
    return lambda article, texte: valider_condense(appeler(CONSIGNE, _demande(article, texte), SCHEMA_GEMINI))
