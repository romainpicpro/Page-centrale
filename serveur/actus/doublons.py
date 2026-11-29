"""Repère deux titres qui parlent de la même actu."""
from __future__ import annotations

import re
import unicodedata

MOTS_VIDES = set("""les des une pour par sur dans avec son ses leur leurs aux est sont qui que quoi
cette ces plus moins pas tout tous mais car donc nos vos notre votre elle ils elles nous vous
apres avant entre face fait faire etre avoir""".split())


def _racine(mot: str) -> str:
    # « baisse » / « baisser », « taux » / « taux » : on garde les 5 premières lettres
    return mot[:5]


def normaliser(titre: str) -> set[str]:
    t = unicodedata.normalize("NFKD", titre.lower())
    t = "".join(c for c in t if not unicodedata.combining(c))
    mots = re.findall(r"[a-z0-9]+", t)
    return {_racine(m) for m in mots if len(m) > 2 and m not in MOTS_VIDES}


def est_doublon(titre: str, titres_recents: list[str], seuil: float = 0.6) -> bool:
    a = normaliser(titre)
    if not a:
        return False
    for autre in titres_recents:
        b = normaliser(autre)
        if b and len(a & b) / len(a | b) >= seuil:
            return True
    return False
