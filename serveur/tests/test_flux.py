import hashlib
import unittest
from datetime import datetime, timezone
from pathlib import Path

from actus.config import Source
from actus.flux import analyser_flux, texte_article, trouver_flux

EX = Path(__file__).parent / "exemples"
SRC = Source("Exemple", "tech", "https://exemple.fr/rss")


class TestFlux(unittest.TestCase):
    def test_rss2(self):
        a = analyser_flux((EX / "rss.xml").read_bytes(), SRC)[0]
        self.assertEqual(a.titre, "Faille critique dans FortiOS")
        self.assertEqual(a.lien, "https://exemple.fr/fortios")
        self.assertEqual(a.date, datetime(2026, 11, 29, 19, 0, tzinfo=timezone.utc))
        self.assertEqual(a.id, hashlib.sha1(b"https://exemple.fr/fortios").hexdigest())
        self.assertEqual((a.onglet, a.source), ("tech", "Exemple"))

    def test_atom(self):
        a = analyser_flux((EX / "atom.xml").read_bytes(), SRC)[0]
        self.assertEqual(a.titre, "La BCE baisse ses taux")
        self.assertEqual(a.lien, "https://exemple.fr/bce")
        self.assertEqual(a.date, datetime(2026, 11, 29, 17, 30, tzinfo=timezone.utc))
        self.assertEqual(a.extrait, "Résumé court")

    def test_balises_retirees_de_l_extrait(self):
        a = analyser_flux((EX / "rss.xml").read_bytes(), SRC)[0]
        self.assertEqual(a.extrait, "Bonjour toi")
        long = b"<rss><channel><item><title>t</title><link>https://x</link><description>" \
               + b"mot " * 200 + b"</description></item></channel></rss>"
        self.assertLessEqual(len(analyser_flux(long, SRC)[0].extrait), 300)

    def test_flux_mal_forme(self):
        with self.assertRaises(ValueError):
            analyser_flux(b"<rss><chan", SRC)

    def test_date_absente(self):
        a = analyser_flux((EX / "rss.xml").read_bytes(), SRC)[1]
        self.assertLess(abs((datetime.now(timezone.utc) - a.date).total_seconds()), 60)

    def test_article_sans_lien_ignore(self):
        x = b"<rss><channel><item><title>t</title></item></channel></rss>"
        self.assertEqual(analyser_flux(x, SRC), [])

    def test_entites_html_acceptees(self):
        x = (b"<rss><channel><item><title>CAC&nbsp;40 : l&eacute;g&egrave;re hausse &amp; plus</title>"
             b"<link>https://z.fr/1</link></item></channel></rss>")
        self.assertEqual(analyser_flux(x, SRC)[0].titre, "CAC 40 : légère hausse & plus")

    def test_trouver_flux_annonces_par_une_page(self):
        page = (b'<html><head><link rel="alternate" type="application/rss+xml" title="Actus" href="/rss/actus.xml">'
                b'<link rel="stylesheet" href="s.css"><link rel="alternate" type="application/atom+xml" '
                b'href="https://x.fr/atom"></head></html>')
        self.assertEqual(trouver_flux(page, "https://x.fr/page"),
                         [("Actus", "https://x.fr/rss/actus.xml"), ("", "https://x.fr/atom")])

    def test_texte_article_ignore_script_et_nav(self):
        t = texte_article((EX / "article.html").read_bytes())
        self.assertEqual(t, "Premier paragraphe.\nDeuxième avec lien.")


if __name__ == "__main__":
    unittest.main()
