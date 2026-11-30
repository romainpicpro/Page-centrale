import tempfile
import unittest
from pathlib import Path

from actus.config import (CleManquante, ConfigInvalide, Source, charger_reglages,
                          charger_sources, lire_cle)


def fichier(texte: str) -> Path:
    f = tempfile.NamedTemporaryFile("w", suffix=".txt", delete=False, encoding="utf-8")
    f.write(texte)
    f.close()
    return Path(f.name)


class TestConfig(unittest.TestCase):
    def test_sources_valides(self):
        p = fichier('[[source]]\nnom="A"\nonglet="tech"\nurl="https://a/rss"\n'
                    '[[source]]\nnom="B"\nonglet="sport"\nurl="https://b/rss"\n')
        self.assertEqual(charger_sources(p), [Source("A", "tech", "https://a/rss"),
                                              Source("B", "sport", "https://b/rss")])

    def test_importance_min(self):
        p = fichier('[[source]]\nnom="A"\nonglet="tech"\nurl="https://a"\nimportance_min="importante"\n')
        self.assertEqual(charger_sources(p)[0].importance_min, "importante")
        with self.assertRaises(ConfigInvalide):
            charger_sources(fichier('[[source]]\nnom="A"\nonglet="tech"\nurl="https://a"\nimportance_min="max"\n'))

    def test_onglet_inconnu_refuse(self):
        p = fichier('[[source]]\nnom="Foot Mag"\nonglet="foot"\nurl="https://a"\n')
        with self.assertRaises(ConfigInvalide) as e:
            charger_sources(p)
        self.assertIn("Foot Mag", str(e.exception))
        self.assertIn("tech, invest ou sport", str(e.exception))

    def test_toml_casse_message_clair(self):
        p = fichier('[[source]\nnom="A"')
        with self.assertRaises(ConfigInvalide):
            charger_sources(p)

    def test_cle_lue_sans_espaces(self):
        p = fichier("# commentaire\nGEMINI_API_KEY= abc \n")
        self.assertEqual(lire_cle(p, "gemini"), "abc")

    def test_cle_claude(self):
        p = fichier("GEMINI_API_KEY=x\nANTHROPIC_API_KEY=yz\n")
        self.assertEqual(lire_cle(p, "claude"), "yz")

    def test_cle_absente(self):
        with self.assertRaises(CleManquante):
            lire_cle(Path("/nexiste/pas"), "gemini")
        with self.assertRaises(CleManquante):
            lire_cle(fichier("GEMINI_API_KEY=\n"), "gemini")

    def test_reglages_par_defaut(self):
        r = charger_reglages(fichier(""))
        self.assertEqual((r.fournisseur, r.modele, r.max_par_source, r.jours_conservation, r.max_essais),
                         ("gemini", "gemini-3.5-flash-lite", 10, 14, 3))

    def test_fournisseur_inconnu(self):
        with self.assertRaises(ConfigInvalide):
            charger_reglages(fichier('fournisseur = "openai"\n'))


if __name__ == "__main__":
    unittest.main()
