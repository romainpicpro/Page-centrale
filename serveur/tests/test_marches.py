import json
import tempfile
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path

from actus.config import Reglages, Source
from actus.ia import QuotaAtteint
from actus.marches import Valeur, articles_lies, charger_valeurs, lire_cours, url_cours, valider_analyse
from actus.pipeline import executer

ICI = Path(__file__).parent
NOW = datetime(2026, 12, 1, 16, 0, tzinfo=timezone.utc)  # mardi, séance en cours


def yahoo(closes, prix=None, dividende=None, fin=NOW):
    """Fausse réponse Yahoo : une séance par jour ouvré, finissant à la date de `fin`."""
    jours, d = [], fin
    while len(jours) < len(closes):
        if d.weekday() < 5:
            jours.append(d.replace(hour=8))
        d -= timedelta(days=1)
    jours.reverse()
    ts = [int(j.timestamp()) for j in jours]
    r = {"meta": {"regularMarketPrice": prix if prix is not None else closes[-1], "currency": "EUR"},
         "timestamp": ts, "indicators": {"quote": [{"close": closes}]}}
    if dividende:
        r["events"] = {"dividends": {str(ts[-1]): {"amount": dividende, "date": ts[-1]}}}
    return json.dumps({"chart": {"result": [r]}}).encode()


TTE = Valeur("TotalEnergies", "TTE.PA", "action", ("TotalEnergies", "Total"))
CW8 = Valeur("Amundi MSCI World", "CW8.PA", "etf", ("MSCI World",))


class TestCours(unittest.TestCase):
    def test_lire_cours_variations_et_historique(self):
        closes = [100 + i for i in range(30)]          # 100 … 129
        c = lire_cours(yahoo(closes, prix=123.84))      # chute en séance
        self.assertEqual(c["variation_jour"], -3.25)    # 123,84 / 128 - 1
        self.assertEqual(c["variation_5j"], round((123.84 / 124 - 1) * 100, 2))
        self.assertEqual(c["historique"][-1]["close"], 123.84)
        self.assertEqual(len(c["historique"]), 30)
        self.assertIsNone(c["dividende_du_jour"])

    def test_dividende_du_jour_repere(self):
        c = lire_cours(yahoo([60.0] * 10 + [58.5], dividende=1.5))
        self.assertEqual(c["dividende_du_jour"], 1.5)

    def test_reponse_illisible(self):
        for brut in (b"<html>", b'{"chart":{"result":null}}', yahoo([10.0])):
            with self.subTest(brut=brut[:20]), self.assertRaises(ValueError):
                lire_cours(brut)

    def test_url_echappe_le_symbole(self):
        self.assertIn("%5EFCHI", url_cours("^FCHI"))

    def test_liste_des_valeurs_du_depot(self):
        v = charger_valeurs(ICI.parent / "marches.toml")
        self.assertGreaterEqual(len(v), 40)
        self.assertIn("TTE.PA", [x.symbole for x in v])
        self.assertEqual(charger_valeurs(Path("/nexiste/pas")), [])

    def test_articles_lies_mot_entier(self):
        actus = [{"titre": "TotalEnergies chute après ses résultats", "date": NOW.isoformat(), "extrait": ""},
                 {"titre": "Un échec totalement inattendu", "date": NOW.isoformat(), "extrait": ""},
                 {"titre": "Total : le dividende détaché", "date": (NOW - timedelta(days=9)).isoformat(), "extrait": ""}]
        self.assertEqual([a["titre"] for a in articles_lies(TTE, actus, NOW)], ["TotalEnergies chute après ses résultats"])

    def test_valider_analyse(self):
        a = valider_analyse({"cause": " Résultats décevants ", "nature": "bizarre", "pour": ["a", "", 3, "b", "c", "d"],
                             "contre": "pas une liste", "a_retenir": "x", "confiance": "bonne"})
        self.assertEqual((a["cause"], a["nature"], a["pour"], a["contre"]), ("Résultats décevants", "incertaine", ["a", "b", "c"], []))


class TestSuiviMarches(unittest.TestCase):
    def setUp(self):
        d = Path(tempfile.mkdtemp())
        self.reg = Reglages(sortie=d / "web" / "actus.json", archive=d / "donnees" / "archive.json")
        self.cours = {url_cours("TTE.PA"): yahoo([100.0] * 25 + [100.0], prix=95.5),   # −4,5 % : alerte
                      url_cours("CW8.PA"): yahoo([500.0] * 26, prix=501.0)}             # +0,2 % : rien
        self.analyses = []

    def telecharger_cours(self, url):
        v = self.cours[url]
        if isinstance(v, Exception):
            raise v
        return v

    def analyste(self, v, cours, articles):
        self.analyses.append(v.symbole)
        return {"cause": "test", "nature": "ponctuelle", "pour": [], "contre": [], "a_retenir": "", "confiance": "faible"}

    def lancer(self, quand=NOW, analyste=None):
        web = lambda url, timeout=20: b"<rss><channel></channel></rss>"
        return executer(self.reg, [Source("A", "invest", "https://a/rss")], None, quand, telecharger=web,
                        pause=lambda s: None, valeurs=[TTE, CW8], analyste=analyste or self.analyste,
                        telecharger_cours=self.telecharger_cours)

    def marches(self):
        return json.loads((self.reg.sortie.parent / "marches.json").read_text())

    def test_alerte_et_analyse_une_fois_par_seance(self):
        self.lancer()
        m = {v["symbole"]: v for v in self.marches()["valeurs"]}
        self.assertEqual(self.analyses, ["TTE.PA"])
        self.assertEqual(m["TTE.PA"]["variation_jour"], -4.5)
        self.assertEqual(m["TTE.PA"]["analyse"]["cause"], "test")
        self.assertIsNone(m["CW8.PA"]["analyse"])
        self.assertEqual(m["TTE.PA"]["seuil"], 3.0)
        self.lancer(NOW + timedelta(minutes=20))   # trop tôt : rien n'est retéléchargé
        self.lancer(NOW + timedelta(hours=1))      # même séance : pas de 2e analyse
        self.assertEqual(self.analyses, ["TTE.PA"])

    def test_cours_en_panne_n_empeche_pas_les_actus(self):
        self.cours = {k: OSError("bloqué") for k in self.cours}
        b = self.lancer()
        self.assertTrue(any("Cours indisponibles" in e for e in b.erreurs))
        self.assertTrue(self.reg.sortie.exists())
        self.assertFalse((self.reg.sortie.parent / "marches.json").exists())

    def test_quota_atteint_pas_d_analyse_mais_cours_publies(self):
        def a(*_):
            raise QuotaAtteint("429")
        b = self.lancer(analyste=a)
        self.assertTrue(b.quota_atteint)
        self.assertIsNone({v["symbole"]: v for v in self.marches()["valeurs"]}["TTE.PA"]["analyse"])


if __name__ == "__main__":
    unittest.main()
