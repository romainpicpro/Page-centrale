"""Images des actus : le serveur les télécharge et les sert lui-même.
Le téléphone ne contacte donc jamais les sites d'actus (vie privée, sécurité, hors ligne)."""
from __future__ import annotations

import os
import tempfile
from pathlib import Path
from typing import Callable

TAILLE_MAX_IMAGE = 1_500_000  # 1,5 Mo


def type_image(data: bytes) -> str | None:
    """Reconnaît le format d'après les premiers octets (on ne se fie pas à ce que dit le site)."""
    if data[:3] == b"\xff\xd8\xff":
        return "jpg"
    if data[:8] == b"\x89PNG\r\n\x1a\n":
        return "png"
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "webp"
    if data[:6] in (b"GIF87a", b"GIF89a"):
        return "gif"
    if data[:4] == b"\x00\x00\x01\x00":
        return "ico"
    return None


def enregistrer_image(url: str, ident: str, dossier: Path, telecharger: Callable,
                      taille_min: int = 500) -> str | None:
    """Télécharge l'image et renvoie son chemin public ("<dossier>/<id>.jpg"), ou None si elle ne convient pas."""
    if not url.startswith(("http://", "https://")):
        return None
    data = telecharger(url)
    ext = type_image(data)
    if not ext or len(data) > TAILLE_MAX_IMAGE or len(data) < taille_min:
        return None
    if ext == "ico" and dossier.name == "img":
        return None  # une icône n'est pas une photo d'article
    dossier.mkdir(parents=True, exist_ok=True)
    fd, tmp = tempfile.mkstemp(dir=dossier, prefix=".tmp-")
    try:
        with os.fdopen(fd, "wb") as f:
            f.write(data)
        os.chmod(tmp, 0o644)
        os.replace(tmp, dossier / f"{ident}.{ext}")
    except BaseException:
        Path(tmp).unlink(missing_ok=True)
        raise
    return f"{dossier.name}/{ident}.{ext}"


def purger_images(dossier: Path, ids_gardes: set[str]) -> int:
    """Supprime les images des actus qui ont disparu (plus de 14 jours)."""
    if not dossier.is_dir():
        return 0
    n = 0
    for f in dossier.iterdir():
        if f.is_file() and f.stem not in ids_gardes:
            f.unlink(missing_ok=True)
            n += 1
    return n
