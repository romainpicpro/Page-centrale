import unittest

from actus.doublons import est_doublon, normaliser


class TestDoublons(unittest.TestCase):
    def test_meme_actu_deux_sites(self):
        self.assertTrue(est_doublon("BCE : baisse des taux directeurs",
                                    ["La BCE baisse ses taux directeurs"]))

    def test_sujets_differents(self):
        self.assertFalse(est_doublon("La Fed maintient ses taux", ["La BCE baisse ses taux"]))

    def test_accents_et_casse(self):
        self.assertEqual(normaliser("Écart"), normaliser("ecart"))

    def test_titre_vide(self):
        self.assertFalse(est_doublon("", ["La BCE baisse ses taux"]))
        self.assertFalse(est_doublon("Le la", ["Le la"]))


if __name__ == "__main__":
    unittest.main()
