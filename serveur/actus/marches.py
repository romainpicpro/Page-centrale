"""Cours de bourse et alertes : le serveur suit toute une liste de valeurs (pas seulement celles
de Romain), repère les fortes variations et fait écrire une analyse prudente par l'IA.

Sources : l'API publique de cours de Yahoo Finance (sans clé). Si elle change, seuls les cours
s'arrêtent : les actus continuent de marcher."""
from __future__ import annotations

import json
import re
import tomllib
import unicodedata
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Callable
from urllib.parse import quote
from zoneinfo import ZoneInfo

from .config import ConfigInvalide
from .ia import ReponseInvalide

PARIS = ZoneInfo("Europe/Paris")
TYPES = ("action", "etf", "indice")
SEUILS = {"action": 3.0, "etf": 2.0, "indice": 1.5}  # variation du jour (en %) qui déclenche une alerte


@dataclass(frozen=True)
class Valeur:
    nom: str
    symbole: str
    type: str
    mots: tuple[str, ...] = ()


def charger_valeurs(chemin: Path) -> list[Valeur]:
    try:
        with open(chemin, "rb") as f:
            d = tomllib.load(f)
    except FileNotFoundError:
        return []
    except tomllib.TOMLDecodeError as e:
        raise ConfigInvalide(f"Le fichier {Path(chemin).name} est mal écrit ({e}).")
    valeurs = []
    for v in d.get("valeur", []):
        if v.get("type") not in TYPES or not v.get("symbole") or not v.get("nom"):
            raise ConfigInvalide(f"Valeur « {v.get('nom', '?')} » : il faut nom, symbole et type (action, etf ou indice).")
        valeurs.append(Valeur(v["nom"], v["symbole"], v["type"], tuple(v.get("mots", []))))
    return valeurs


def url_cours(symbole: str) -> str:
    return f"https://query1.finance.yahoo.com/v8/finance/chart/{quote(symbole)}?range=3mo&interval=1d&events=div"


def _pct(a: float, b: float | None) -> float | None:
    return round((a / b - 1) * 100, 2) if b else None


def lire_cours(brut: bytes) -> dict:
    """Transforme la réponse de Yahoo en {prix, veille, variations, historique, dividende_du_jour}."""
    try:
        r = json.loads(brut)["chart"]["result"][0]
        meta = r["meta"]
        temps = r.get("timestamp") or []
        closes = r["indicators"]["quote"][0]["close"]
    except (ValueError, KeyError, IndexError, TypeError):
        raise ValueError("réponse de cours illisible") from None
    points = [(datetime.fromtimestamp(t, timezone.utc).astimezone(PARIS).date().isoformat(), c)
              for t, c in zip(temps, closes) if c is not None]
    if len(points) < 2:
        raise ValueError("pas assez de cours")
    prix = float(meta.get("regularMarketPrice") or points[-1][1])
    jour = points[-1][0]
    historique = [{"date": d, "close": round(c, 4)} for d, c in points[-30:]]
    historique[-1]["close"] = round(prix, 4)
    closes_ok = [c for _, c in points]
    dividende = None
    for ev in ((r.get("events") or {}).get("dividends") or {}).values():
        d = datetime.fromtimestamp(ev["date"], timezone.utc).astimezone(PARIS).date().isoformat()
        if d == jour:
            dividende = round(float(ev["amount"]), 4)
    return {
        "prix": round(prix, 4), "devise": meta.get("currency", "EUR"), "jour": jour,
        "variation_jour": _pct(prix, closes_ok[-2]),
        "variation_5j": _pct(prix, closes_ok[-6] if len(closes_ok) >= 6 else None),
        "variation_1m": _pct(prix, closes_ok[-22] if len(closes_ok) >= 22 else None),
        "historique": historique, "dividende_du_jour": dividende,
    }


def sans_accents(t: str) -> str:
    return "".join(c for c in unicodedata.normalize("NFKD", t.lower()) if not unicodedata.combining(c))


def articles_lies(valeur: Valeur, actus: list[dict], maintenant: datetime, jours: int = 4) -> list[dict]:
    """Les actus récentes qui parlent de cette valeur (titre, extrait ou condensé)."""
    motifs = [re.compile(rf"(^|[^a-z0-9]){re.escape(sans_accents(m))}([^a-z0-9]|$)") for m in valeur.mots if m.strip()]
    limite = maintenant - timedelta(days=jours)
    res = []
    for a in actus:
        if datetime.fromisoformat(a["date"]) < limite:
            continue
        c = a.get("condense") or {}
        texte = sans_accents(" ".join([a["titre"], a.get("extrait", ""), *(c.get("points") or [])]))
        if any(m.search(texte) for m in motifs):
            res.append(a)
    return res[:5]


CONSIGNE_ANALYSE = """Tu aides Romain, étudiant qui débute en bourse avec un PEA, à comprendre une forte \
variation d'une valeur. Tu n'es PAS conseiller en investissement : ne dis JAMAIS d'acheter, de vendre \
ou de « profiter » ; donne des éléments pour réfléchir, en mots simples, au tutoiement.

Réponds UNIQUEMENT en JSON :
{"cause": "…", "nature": "mecanique" | "ponctuelle" | "durable" | "incertaine",
 "pour": ["…"], "contre": ["…"], "a_retenir": "…", "confiance": "faible" | "moyenne" | "bonne"}

- "cause" : la raison probable en une phrase, d'après les actus fournies. Si aucune actu n'explique \
la variation, dis-le franchement (« Aucune actu trouvée pour l'expliquer »). N'invente rien.
- "nature" : "mecanique" si c'est le détachement du dividende (le cours baisse d'à peu près le montant \
du dividende : ce n'est pas une vraie baisse ni une occasion) ; "ponctuelle" si la cause semble passagère ; \
"durable" si elle touche le fond de l'entreprise ; "incertaine" sinon.
- "pour" : 1 à 3 arguments qui pourraient faire voir la baisse comme une occasion (ou la hausse comme justifiée).
- "contre" : 1 à 3 risques ou raisons d'attendre.
- "a_retenir" : un rappel utile pour un PEA à long terme (ex. : investir régulièrement plutôt que deviner \
le bon moment, ne pas mettre trop sur une seule action, une baisse d'un jour ne dit pas grand-chose).
- "confiance" : "faible" s'il y a peu d'informations."""

SCHEMA_ANALYSE = {
    "type": "OBJECT",
    "properties": {
        "cause": {"type": "STRING"},
        "nature": {"type": "STRING", "enum": ["mecanique", "ponctuelle", "durable", "incertaine"]},
        "pour": {"type": "ARRAY", "items": {"type": "STRING"}},
        "contre": {"type": "ARRAY", "items": {"type": "STRING"}},
        "a_retenir": {"type": "STRING"},
        "confiance": {"type": "STRING", "enum": ["faible", "moyenne", "bonne"]},
    },
    "required": ["cause", "nature", "pour", "contre", "a_retenir", "confiance"],
}


def valider_analyse(d) -> dict:
    if not isinstance(d, dict) or not isinstance(d.get("cause"), str) or not d["cause"].strip():
        raise ReponseInvalide("analyse sans cause")
    liste = lambda x: [s.strip()[:300] for s in (x if isinstance(x, list) else []) if isinstance(s, str) and s.strip()][:3]
    return {
        "cause": d["cause"].strip()[:400],
        "nature": d.get("nature") if d.get("nature") in ("mecanique", "ponctuelle", "durable", "incertaine") else "incertaine",
        "pour": liste(d.get("pour")), "contre": liste(d.get("contre")),
        "a_retenir": (d.get("a_retenir") or "").strip()[:400],
        "confiance": d.get("confiance") if d.get("confiance") in ("faible", "moyenne", "bonne") else "faible",
    }


def demande_analyse(v: Valeur, cours: dict, articles: list[dict]) -> str:
    lignes = [f"Valeur : {v.nom} ({v.type})",
              f"Variation du jour : {cours['variation_jour']} %",
              f"Sur 5 jours : {cours['variation_5j']} % · sur 1 mois : {cours['variation_1m']} %"]
    if cours.get("dividende_du_jour"):
        lignes.append(f"Dividende détaché aujourd'hui : {cours['dividende_du_jour']} {cours['devise']} "
                      f"par action (cours : {cours['prix']}).")
    lignes.append("\nActus récentes :" if articles else "\nAucune actu récente trouvée sur cette valeur.")
    for a in articles:
        c = a.get("condense") or {}
        lignes.append(f"- {a['source']} : {a['titre']}. {' '.join(c.get('points') or [a.get('extrait', '')])}")
    return "\n".join(lignes)


def creer_analyste(appeler: Callable) -> Callable[[Valeur, dict, list], dict]:
    return lambda v, cours, articles: valider_analyse(appeler(CONSIGNE_ANALYSE, demande_analyse(v, cours, articles), SCHEMA_ANALYSE))
