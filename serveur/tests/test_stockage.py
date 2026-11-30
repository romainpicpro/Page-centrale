import json
import tempfile
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path
from unittest import mock

from actus.stockage import charger_archive, ecrire_json_atomique, purger


class TestStockage(unittest.TestCase):
    def setUp(self):
        self.dossier = Path(tempfile.mkdtemp())

    def test_ecriture_atomique(self):
        p = self.dossier / "sous" / "actus.json"
        ecrire_json_atomique(p, {"v": 1})
        self.assertEqual(json.loads(p.read_text()), {"v": 1})
        with mock.patch("json.dump", side_effect=OSError("disque plein")):
            with self.assertRaises(OSError):
                ecrire_json_atomique(p, {"v": 2})
        self.assertEqual(json.loads(p.read_text()), {"v": 1})
        self.assertEqual([f.name for f in p.parent.iterdir()], ["actus.json"])

    def test_archive_absente(self):
        self.assertEqual(charger_archive(self.dossier / "rien.json"), {"actus": [], "essais": {}, "logos": {}})

    def test_archive_corrompue_mise_de_cote(self):
        p = self.dossier / "archive.json"
        p.write_text("{cassé")
        self.assertEqual(charger_archive(p), {"actus": [], "essais": {}, "logos": {}})
        self.assertTrue((self.dossier / "archive.json.corrompu").exists())

    def test_purge_14_jours(self):
        now = datetime(2026, 11, 29, 12, tzinfo=timezone.utc)
        actus = [{"id": "vieux", "date": (now - timedelta(days=15)).isoformat()},
                 {"id": "limite", "date": (now - timedelta(days=13, hours=23)).isoformat()}]
        self.assertEqual([a["id"] for a in purger(actus, now, 14)], ["limite"])


if __name__ == "__main__":
    unittest.main()
