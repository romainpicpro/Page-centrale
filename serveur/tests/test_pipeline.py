import json
import tempfile
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path

from actus.config import Reglages, Source
from actus.ia import ErreurTemporaire, QuotaAtteint, ReponseInvalide
from actus import pipeline
from actus.pipeline import executer

NOW = datetime(2026, 11, 29, 21, tzinfo=timezone.utc)
CONDENSE = {"points": ["a", "b", "c"], "bts": False, "lien_bts": None, "lexique": []}


def flux(prefixe: str, n: int, titres=None) -> bytes:
    items = ""
    for i in range(n):
        d = (NOW - timedelta(hours=i)).strftime("%a, %d %b %Y %H:%M:%S +0000")
        titre = titres[i] if titres else f"x{i:02d}{prefixe}aaa y{i:02d}{prefixe}bbb z{i:02d}{prefixe}ccc"
        items += (f"<item><title>{titre}</title><link>https://{prefixe}/{i}</link>"
                  f"<pubDate>{d}</pubDate><description>extrait {i}</description></item>")
    return f"<rss><channel>{items}</channel></rss>".encode()


class Web:
    """Faux Internet : flux par URL, pages d'articles en HTML simple."""
    def __init__(self, flux_par_url):
        self.flux = flux_par_url

    def __call__(self, url, timeout=20):
        if url in self.flux:
            v = self.flux[url]
            if isinstance(v, Exception):
                raise v
            return v
        return b"<p>texte complet</p>"


class Resumeur:
    def __init__(self, effets=None):
        self.appels, self.effets = [], list(effets or [])

    def __call__(self, article, texte):
        self.appels.append(article.id)
        e = self.effets.pop(0) if self.effets else CONDENSE
        if isinstance(e, BaseException):
            raise e
        return e


class TestPipeline(unittest.TestCase):
    def setUp(self):
        d = Path(tempfile.mkdtemp())
        self.reg = Reglages(sortie=d / "web" / "actus.json", archive=d / "donnees" / "archive.json")
        self.srcA = Source("A", "tech", "https://a/rss")
        self.srcB = Source("B", "invest", "https://b/rss")

    def lancer(self, web, resumeur, sources=None, quand=NOW):
        return executer(self.reg, sources or [self.srcA], resumeur, quand,
                        telecharger=web, pause=lambda s: None)

    def sortie(self):
        return json.loads(self.reg.sortie.read_text())

    def test_max_10_par_source(self):
        b = self.lancer(Web({"https://a/rss": flux("a", 25)}), Resumeur())
        self.assertEqual(b.nouvelles, 10)
        ids = [a["lien"] for a in self.sortie()["actus"]]
        self.assertEqual(ids, [f"https://a/{i}" for i in range(10)])

    def test_deja_resume_pas_rappele(self):
        web = Web({"https://a/rss": flux("a", 3)})
        self.lancer(web, Resumeur())
        r2 = Resumeur()
        b = self.lancer(web, r2)
        self.assertEqual((r2.appels, b.nouvelles), ([], 0))

    def test_doublon_ignore(self):
        titres = ["La BCE baisse ses taux directeurs", "BCE : baisse des taux directeurs"]
        b = self.lancer(Web({"https://a/rss": flux("a", 2, titres)}), Resumeur())
        self.assertEqual(b.nouvelles, 1)

    def test_quota_arrete_les_appels(self):
        r = Resumeur([CONDENSE, QuotaAtteint("429")])
        b = self.lancer(Web({"https://a/rss": flux("a", 5)}), r)
        self.assertEqual(len(r.appels), 2)
        self.assertTrue(b.quota_atteint)
        actus = self.sortie()["actus"]
        self.assertEqual(len(actus), 5)
        self.assertEqual(sum(a["condense"] is None for a in actus), 4)
        self.assertEqual(b.en_attente, 4)

    def test_reessai_apres_echec(self):
        web = Web({"https://a/rss": flux("a", 1)})
        for _ in range(3):
            self.lancer(web, Resumeur([ReponseInvalide("x")]))
        r = Resumeur()
        self.lancer(web, r)
        self.assertEqual(r.appels, [])  # abandonné après 3 essais
        self.assertEqual(len(self.sortie()["actus"]), 1)  # mais toujours visible

        self.setUp()
        self.lancer(web, Resumeur([ReponseInvalide("x")]))
        self.lancer(web, Resumeur())
        self.assertEqual(self.sortie()["actus"][0]["condense"], CONDENSE)

    def test_erreur_temporaire_n_use_pas_les_essais(self):
        web = Web({"https://a/rss": flux("a", 3)})
        for _ in range(5):  # 5 heures sans Internet côté IA
            r = Resumeur([ErreurTemporaire("réseau coupé")])
            b = self.lancer(web, r)
            self.assertEqual(len(r.appels), 1)  # on s'arrête au premier échec
        r = Resumeur()
        self.lancer(web, r)
        self.assertEqual(len(r.appels), 3)  # tout est rattrapé quand ça revient
        self.assertTrue(all(a["condense"] for a in self.sortie()["actus"]))

    def test_plafond_de_condenses_par_passage(self):
        sources = [Source(f"S{i}", "tech", f"https://s{i}/rss") for i in range(6)]
        web = Web({f"https://s{i}/rss": flux(f"s{i}", 10) for i in range(6)})
        r = Resumeur()
        b = self.lancer(web, r, sources)
        self.assertEqual((b.nouvelles, len(r.appels)), (60, pipeline.MAX_CONDENSES_PAR_PASSAGE))
        self.assertEqual(b.en_attente, 60 - pipeline.MAX_CONDENSES_PAR_PASSAGE)

    def test_condenses_gardes_si_passage_interrompu(self):
        class Coupure(BaseException):
            pass
        r = Resumeur([CONDENSE, CONDENSE, Coupure()])
        with self.assertRaises(Coupure):
            self.lancer(Web({"https://a/rss": flux("a", 5)}), r)
        faits = [a for a in self.sortie()["actus"] if a["condense"]]
        self.assertEqual((len(self.sortie()["actus"]), len(faits)), (5, 2))

    def test_une_source_en_panne_n_arrete_pas_les_autres(self):
        web = Web({"https://a/rss": TimeoutError("trop lent"), "https://b/rss": flux("b", 2)})
        b = self.lancer(web, Resumeur(), [self.srcA, self.srcB])
        self.assertEqual(b.nouvelles, 2)
        self.assertEqual(len(b.erreurs), 1)
        self.assertIn("A", b.erreurs[0])
        web.flux["https://a/rss"] = b"<rss><chan"
        self.assertEqual(len(self.lancer(web, Resumeur(), [self.srcA, self.srcB]).erreurs), 1)

    def test_page_article_illisible_utilise_extrait(self):
        class R(Resumeur):
            def __call__(self, article, texte):
                self.texte = texte
                return CONDENSE
        r = R()
        web = Web({"https://a/rss": flux("a", 1), "https://a/0": OSError("403")})
        self.lancer(web, r)
        self.assertEqual(r.texte, "extrait 0")

    def test_sans_resumeur_les_actus_s_affichent(self):
        b = self.lancer(Web({"https://a/rss": flux("a", 2)}), None)
        self.assertEqual((b.nouvelles, b.en_attente), (2, 2))

    def test_purge_et_trop_vieux(self):
        web = Web({"https://a/rss": flux("a", 2)})
        self.lancer(web, Resumeur())
        self.lancer(Web({"https://a/rss": b"<rss><channel></channel></rss>"}), Resumeur(),
                    quand=NOW + timedelta(days=15))
        self.assertEqual(self.sortie()["actus"], [])

    def test_sortie_triee_et_conforme(self):
        self.lancer(Web({"https://a/rss": flux("a", 3), "https://b/rss": flux("b", 3)}),
                    Resumeur(), [self.srcA, self.srcB])
        s = self.sortie()
        self.assertEqual(set(s), {"genere_le", "actus"})
        dates = [a["date"] for a in s["actus"]]
        self.assertEqual(dates, sorted(dates, reverse=True))
        self.assertEqual(set(s["actus"][0]),
                         {"id", "onglet", "source", "titre", "lien", "date", "extrait", "condense"})


if __name__ == "__main__":
    unittest.main()
