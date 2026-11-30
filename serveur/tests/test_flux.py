import hashlib
import unittest
from datetime import datetime, timezone
from pathlib import Path

from actus.config import Source
from actus.flux import analyser_flux, icones_site, image_page, texte_article, trouver_flux
from actus.images import type_image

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

    def test_images_du_flux(self):
        x = (b'<rss xmlns:media="http://search.yahoo.com/mrss/"><channel>'
             b'<item><title>a</title><link>https://z/1</link><enclosure url="https://i/1.jpg" type="image/jpeg"/></item>'
             b'<item><title>b</title><link>https://z/2</link><media:thumbnail url="https://i/2.png"/></item>'
             b'<item><title>c</title><link>https://z/3</link><description>&lt;img src="https://i/3.webp"&gt; texte</description></item>'
             b'<item><title>d</title><link>https://z/4</link><enclosure url="https://i/4.mp3" type="audio/mpeg"/></item>'
             b'</channel></rss>')
        self.assertEqual([a.image for a in analyser_flux(x, SRC)],
                         ["https://i/1.jpg", "https://i/2.png", "https://i/3.webp", ""])
        self.assertEqual(analyser_flux(x, SRC)[2].extrait, "texte")

    def test_image_page_og(self):
        page = b'<head><meta content="https://i/og.jpg?a=1&amp;b=2" property="og:image"></head>'
        self.assertEqual(image_page(page), "https://i/og.jpg?a=1&b=2")
        self.assertEqual(image_page(b"<p>rien</p>"), "")

    def test_icones_site_meilleure_d_abord(self):
        page = (b'<link rel="icon" href="/fav-16.png" sizes="16x16"><link rel="icon" type="image/svg+xml" href="/i.svg">'
                b'<link rel="apple-touch-icon" href="https://cdn.x/apple.png"><link rel="icon" sizes="192x192" href="/i192.png">')
        self.assertEqual(icones_site(page, "https://x.fr/"),
                         ["https://cdn.x/apple.png", "https://x.fr/i192.png", "https://x.fr/fav-16.png", "https://x.fr/favicon.ico"])

    def test_type_image_par_les_octets(self):
        self.assertEqual(type_image(b"\xff\xd8\xff\xe0..."), "jpg")
        self.assertEqual(type_image(b"\x89PNG\r\n\x1a\n..."), "png")
        self.assertEqual(type_image(b"RIFF1234WEBPVP8 "), "webp")
        self.assertEqual(type_image(b"\x00\x00\x01\x00rest"), "ico")
        self.assertIsNone(type_image(b"<html><script>"))

    def test_texte_article_ignore_script_et_nav(self):
        t = texte_article((EX / "article.html").read_bytes())
        self.assertEqual(t, "Premier paragraphe.\nDeuxième avec lien.")


if __name__ == "__main__":
    unittest.main()
