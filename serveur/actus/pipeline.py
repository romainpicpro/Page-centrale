"""Un passage complet : flux → nouveautés → condensés → actus.json."""
from __future__ import annotations

import time
from dataclasses import asdict, dataclass, field
from datetime import datetime, timedelta
from typing import Callable

from .config import Reglages, Source
from .doublons import est_doublon
import re
from urllib.parse import urlsplit

from .flux import Article, analyser_flux, icones_site, image_page, telecharger as telecharger_web, texte_article
from .images import enregistrer_image, purger_images
from .ia import ErreurTemporaire, QuotaAtteint, ReponseInvalide
from .stockage import charger_archive, ecrire_json_atomique, purger

CHAMPS_PUBLICS = ("id", "onglet", "source", "titre", "lien", "date", "extrait", "image", "importance", "condense")
MAX_PAGES_NOUVELLES = 40      # pages d'articles ouvertes pour trouver leur photo, par passage
MAX_LOGOS_PAR_PASSAGE = 10
JOURS_AVANT_NOUVEAU_LOGO = 30
NIVEAUX = ("normale", "importante", "urgente")


def importance(a: dict) -> str:
    ia = (a.get("condense") or {}).get("importance", "normale")
    mini = a.get("importance_min", "normale")
    return max(ia, mini, key=lambda n: NIVEAUX.index(n) if n in NIVEAUX else 0)
MAX_IMAGES_PAR_PASSAGE = 60
PAUSE_ENTRE_APPELS = 4  # secondes : reste sous la limite de 15 appels/minute de Gemini gratuit
MAX_CONDENSES_PAR_PASSAGE = 40  # ~7 min au maximum : le passage finit toujours avant la limite de 15 min


def hote(lien: str) -> str:
    try:
        return urlsplit(lien).netloc.lower()
    except ValueError:
        return ""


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
    logos: dict = archive["logos"]
    pages: dict = {}
    debut = time.monotonic()
    BUDGET_PHOTOS = 240  # secondes au maximum pour chercher les photos : le passage reste court

    def page_de(a) -> bytes:
        """La page de l'article, téléchargée une seule fois par passage."""
        if a["id"] not in pages:
            pages[a["id"]] = telecharger(a["lien"], 10)
        return pages[a["id"]]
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
            d["image_source"] = d.pop("image")  # adresse d'origine : reste privée
            d["image"] = None                   # chemin local, une fois téléchargée
            d["condense"] = None
            d["importance_min"] = source.importance_min
            actus.append(d)
            connus.add(a.id)
            recents.append(a.titre)
            ajoutes += 1
        bilan.nouvelles += ajoutes

    def enregistrer():
        actus.sort(key=lambda a: a["date"], reverse=True)
        ids = {a["id"] for a in actus}
        for k in [k for k in essais if k not in ids]:
            del essais[k]
        bilan.en_attente = sum(a["condense"] is None for a in actus)
        ecrire_json_atomique(reglages.archive, {"actus": actus, "essais": essais, "logos": logos})
        ecrire_json_atomique(reglages.sortie, {
            "genere_le": maintenant.isoformat(),
            "actus": [{**{k: a.get(k) for k in CHAMPS_PUBLICS}, "importance": importance(a),
                       "logo": (logos.get(hote(a["lien"])) or {}).get("fichier")} for a in actus]})

    dossier_images = reglages.sortie.parent / "img"

    def telecharger_images():
        faites = 0
        for a in actus:
            if faites >= MAX_IMAGES_PAR_PASSAGE:
                break
            if a.get("image") or not a.get("image_source") or a.get("image_essais", 0) >= 2:
                continue
            try:
                a["image"] = enregistrer_image(a["image_source"], a["id"], dossier_images, telecharger)
            except Exception:
                a["image"] = None
            if not a["image"]:
                a["image_essais"] = a.get("image_essais", 0) + 1
            faites += 1

    def chercher_photos(limite: int):
        """Actus sans photo dans le flux : on regarde l'image de partage de leur page (og:image)."""
        cherchees = 0
        for a in actus:
            if cherchees >= limite or time.monotonic() - debut > BUDGET_PHOTOS:
                break
            if a.get("image_source") or a.get("image_cherchee"):
                continue
            a["image_cherchee"] = True
            cherchees += 1
            try:
                a["image_source"] = image_page(page_de(a))
            except Exception:
                pass

    def telecharger_logos():
        dossier_logos = reglages.sortie.parent / "logos"
        faits = 0
        for h in sorted({hote(a["lien"]) for a in actus}):
            if faits >= MAX_LOGOS_PAR_PASSAGE:
                break
            info = logos.get(h) or {}
            recent = info.get("date") and maintenant - datetime.fromisoformat(info["date"]) < timedelta(days=JOURS_AVANT_NOUVEAU_LOGO)
            if not h or (recent and (info.get("fichier") or info.get("essais", 0) >= 3)):
                continue
            faits += 1
            fichier = None
            try:
                accueil = f"https://{h}/"
                for url in icones_site(telecharger(accueil, 10), accueil)[:4]:
                    try:
                        fichier = enregistrer_image(url, re.sub(r"[^a-z0-9.-]", "", h.lower()), dossier_logos,
                                                    telecharger, taille_min=100)
                    except Exception:
                        fichier = None
                    if fichier:
                        break
            except Exception:
                pass
            logos[h] = {"fichier": fichier or info.get("fichier"), "date": maintenant.isoformat(),
                        "essais": 0 if fichier else info.get("essais", 0) + 1}

    # Les nouvelles actus s'affichent tout de suite, avec leur photo et le logo du site
    actus.sort(key=lambda a: a["date"], reverse=True)
    chercher_photos(MAX_PAGES_NOUVELLES)
    telecharger_images()
    telecharger_logos()
    enregistrer()

    # 2. Condensés manquants (les plus récents d'abord)
    if resumeur:
        a_faire = sorted((a for a in actus if a["condense"] is None
                          and essais.get(a["id"], 0) < reglages.max_essais),
                         key=lambda a: a["date"], reverse=True)[:MAX_CONDENSES_PAR_PASSAGE]
        for i, a in enumerate(a_faire):
            if i:
                pause(PAUSE_ENTRE_APPELS)
            try:
                page = page_de(a)
                texte = texte_article(page)
                a["image_cherchee"] = True
                if not a.get("image_source"):
                    a["image_source"] = image_page(page)  # l'image de partage de l'article
            except Exception:
                texte = ""
            art = Article(a["id"], a["onglet"], a["source"], a["titre"], a["lien"],
                          datetime.fromisoformat(a["date"]), a["extrait"])
            try:
                a["condense"] = resumeur(art, texte or a["extrait"])
                essais.pop(a["id"], None)
                bilan.resumees += 1
                enregistrer()  # chaque condensé est gardé, même si le passage est interrompu
            except QuotaAtteint:
                bilan.quota_atteint = True
                break
            except ErreurTemporaire as e:
                # Internet coupé, IA indisponible, clé ou modèle refusés : on n'use pas les essais
                bilan.erreurs.append(f"IA injoignable, on réessaiera à la prochaine heure : {e}")
                break
            except ReponseInvalide as e:
                essais[a["id"]] = essais.get(a["id"], 0) + 1
                bilan.erreurs.append(f"Condensé raté pour « {a['titre'][:60]} » : {e}")

    # 3. Rattrapage : les autres actus sans photo
    chercher_photos(60)

    # 4. Images trouvées dans les pages des articles, puis enregistrement final
    telecharger_images()
    enregistrer()
    purger_images(dossier_images, {a["id"] for a in actus})
    return bilan
