"""Un passage complet : flux → nouveautés → condensés → actus.json."""
from __future__ import annotations

import time
from dataclasses import asdict, dataclass, field
from datetime import datetime, timedelta
from typing import Callable

from .config import Reglages, Source
from .doublons import est_doublon
from .flux import Article, analyser_flux, telecharger as telecharger_web, texte_article
from .ia import QuotaAtteint, ReponseInvalide
from .stockage import charger_archive, ecrire_json_atomique, purger

CHAMPS_PUBLICS = ("id", "onglet", "source", "titre", "lien", "date", "extrait", "condense")
PAUSE_ENTRE_APPELS = 4  # secondes : reste sous la limite de 15 appels/minute de Gemini gratuit


@dataclass
class Bilan:
    nouvelles: int = 0
    resumees: int = 0
    en_attente: int = 0
    erreurs: list[str] = field(default_factory=list)
    quota_atteint: bool = False


def executer(reglages: Reglages, sources: list[Source], resumeur: Callable | None,
             maintenant: datetime, telecharger: Callable = telecharger_web,
             pause: Callable = time.sleep) -> Bilan:
    bilan = Bilan()
    archive = charger_archive(reglages.archive)
    actus = purger(archive["actus"], maintenant, reglages.jours_conservation)
    essais: dict = archive["essais"]
    connus = {a["id"] for a in actus}
    limite = maintenant - timedelta(days=reglages.jours_conservation)

    # 1. Nouvelles actus
    for source in sources:
        try:
            articles = analyser_flux(telecharger(source.url), source)
        except Exception as e:  # une source en panne ne bloque pas les autres
            bilan.erreurs.append(f"{source.nom} ({source.url}) : {e}")
            continue
        recents = [a["titre"] for a in actus if a["onglet"] == source.onglet
                   and datetime.fromisoformat(a["date"]) >= maintenant - timedelta(hours=48)]
        candidats = sorted((a for a in articles if a.id not in connus and a.date >= limite),
                           key=lambda a: a.date, reverse=True)
        ajoutes = 0
        for a in candidats:
            if ajoutes >= reglages.max_par_source:
                break
            if est_doublon(a.titre, recents):
                continue
            d = asdict(a)
            d["date"] = a.date.isoformat()
            d["condense"] = None
            actus.append(d)
            connus.add(a.id)
            recents.append(a.titre)
            ajoutes += 1
        bilan.nouvelles += ajoutes

    # 2. Condensés manquants (les plus récents d'abord)
    if resumeur:
        a_faire = sorted((a for a in actus if a["condense"] is None
                          and essais.get(a["id"], 0) < reglages.max_essais),
                         key=lambda a: a["date"], reverse=True)
        for i, a in enumerate(a_faire):
            if i:
                pause(PAUSE_ENTRE_APPELS)
            try:
                texte = texte_article(telecharger(a["lien"]))
            except Exception:
                texte = ""
            art = Article(a["id"], a["onglet"], a["source"], a["titre"], a["lien"],
                          datetime.fromisoformat(a["date"]), a["extrait"])
            try:
                a["condense"] = resumeur(art, texte or a["extrait"])
                essais.pop(a["id"], None)
                bilan.resumees += 1
            except QuotaAtteint:
                bilan.quota_atteint = True
                break
            except ReponseInvalide as e:
                essais[a["id"]] = essais.get(a["id"], 0) + 1
                bilan.erreurs.append(f"Condensé raté pour « {a['titre'][:60]} » : {e}")

    # 3. Enregistrement
    actus.sort(key=lambda a: a["date"], reverse=True)
    ids = {a["id"] for a in actus}
    essais = {k: v for k, v in essais.items() if k in ids}
    bilan.en_attente = sum(a["condense"] is None for a in actus)
    ecrire_json_atomique(reglages.archive, {"actus": actus, "essais": essais})
    ecrire_json_atomique(reglages.sortie, {
        "genere_le": maintenant.isoformat(),
        "actus": [{k: a[k] for k in CHAMPS_PUBLICS} for a in actus]})
    return bilan
