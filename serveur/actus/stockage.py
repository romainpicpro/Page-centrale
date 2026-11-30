"""Fichiers du programme : archive privée et actus.json public, écrits sans risque."""
from __future__ import annotations

import json
import os
import tempfile
from datetime import datetime, timedelta
from pathlib import Path


def ecrire_json_atomique(chemin: Path, data) -> None:
    """Écrit dans un fichier temporaire puis le met à la place d'un coup :
    la page ne lit jamais un fichier à moitié écrit."""
    chemin = Path(chemin)
    chemin.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp = tempfile.mkstemp(dir=chemin.parent, prefix=".tmp-", suffix=".json")
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            json.dump(data, f, ensure_ascii=False, separators=(",", ":"))
            f.flush()
            os.fsync(f.fileno())  # vraiment écrit sur le disque, même en cas de coupure de courant
        os.chmod(tmp, 0o644)
        os.replace(tmp, chemin)
    except BaseException:
        try:
            os.unlink(tmp)
        except FileNotFoundError:
            pass
        raise


def charger_archive(chemin: Path) -> dict:
    vide = {"actus": [], "essais": {}, "logos": {}}
    try:
        data = json.loads(Path(chemin).read_text(encoding="utf-8"))
        if not isinstance(data, dict) or not isinstance(data.get("actus"), list):
            raise ValueError("format inattendu")
        data.setdefault("essais", {})
        data.setdefault("logos", {})
        return data
    except FileNotFoundError:
        return vide
    except ValueError:
        os.replace(chemin, str(chemin) + ".corrompu")
        print(f"Archive illisible, mise de côté dans {chemin}.corrompu ; on repart de zéro.", flush=True)
        return vide


def purger(actus: list[dict], maintenant: datetime, jours: int) -> list[dict]:
    limite = maintenant - timedelta(days=jours)
    return [a for a in actus if datetime.fromisoformat(a["date"]) >= limite]
