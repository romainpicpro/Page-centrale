import json
import unittest
from datetime import datetime, timezone

from actus.config import ConfigInvalide, Reglages
from actus.flux import Article
from actus.ia import QuotaAtteint, ReponseInvalide, creer_resumeur, valider_condense

ART = Article("id1", "invest", "Les Échos", "La BCE baisse ses taux", "https://x/bce",
              datetime(2026, 11, 29, tzinfo=timezone.utc), "extrait")
BON = {"points": ["Un.", "Deux.", "Trois."], "bts": False, "lien_bts": None,
       "lexique": [{"mot": "taux directeur", "definition": "Le taux de la BCE."}]}


class FauxEnvoi:
    def __init__(self, reponse=None, erreur=None):
        self.appels, self.reponse, self.erreur = [], reponse, erreur

    def __call__(self, url, entetes, corps, timeout=60):
        self.appels.append((url, entetes, corps))
        if self.erreur:
            raise self.erreur
        return self.reponse


def rep_gemini(data):
    texte = data if isinstance(data, str) else json.dumps(data)
    return {"candidates": [{"content": {"parts": [{"text": texte}]}}]}


class TestIA(unittest.TestCase):
    def test_gemini_appel(self):
        envoi = FauxEnvoi(rep_gemini(BON))
        r = creer_resumeur(Reglages(), "CLE-SECRETE", envoi)(ART, "texte de l'article")
        url, entetes, corps = envoi.appels[0]
        self.assertEqual(url, "https://generativelanguage.googleapis.com/v1beta/models/"
                              "gemini-3.5-flash-lite:generateContent")
        self.assertEqual(entetes["x-goog-api-key"], "CLE-SECRETE")
        self.assertNotIn("CLE-SECRETE", url)
        self.assertEqual(corps["generationConfig"]["responseMimeType"], "application/json")
        self.assertIn("texte de l'article", json.dumps(corps, ensure_ascii=False))
        self.assertEqual(r["points"], ["Un.", "Deux.", "Trois."])

    def test_claude_appel(self):
        rep = {"content": [{"type": "text", "text": "```json\n" + json.dumps(BON) + "\n```"}]}
        envoi = FauxEnvoi(rep)
        reg = Reglages(fournisseur="claude", modele="claude-haiku-5-5")
        r = creer_resumeur(reg, "k", envoi)(ART, "t")
        url, entetes, corps = envoi.appels[0]
        self.assertEqual(url, "https://api.anthropic.com/v1/messages")
        self.assertEqual(entetes["x-api-key"], "k")
        self.assertEqual(entetes["anthropic-version"], "2023-06-01")
        self.assertEqual(corps["model"], "claude-haiku-5-5")
        self.assertEqual(r["lexique"][0]["mot"], "taux directeur")

    def test_texte_coupe_a_8000(self):
        envoi = FauxEnvoi(rep_gemini(BON))
        creer_resumeur(Reglages(), "k", envoi)(ART, "a" * 20000)
        self.assertLess(len(json.dumps(envoi.appels[0][2])), 12000)

    def test_condense_valide(self):
        self.assertEqual(valider_condense(BON), dict(BON, accroche=None, importance="normale", theme="autre"))
        self.assertEqual(valider_condense(dict(BON, theme="reseau"))["theme"], "reseau")
        self.assertEqual(valider_condense(dict(BON, theme="Réseau!"))["theme"], "autre")
        self.assertEqual(valider_condense(dict(BON, importance="urgente"))["importance"], "urgente")
        self.assertEqual(valider_condense(dict(BON, importance="ULTRA"))["importance"], "normale")
        r = valider_condense(dict(BON, accroche="  La BCE rend le crédit moins cher.  "))
        self.assertEqual(r["accroche"], "La BCE rend le crédit moins cher.")
        self.assertIsNone(valider_condense(dict(BON, accroche=42))["accroche"])

    def test_condense_invalide_refuse(self):
        cas = [dict(BON, points=["a", "b"]), dict(BON, points=["a", "b", "c", "d"]),
               {k: v for k, v in BON.items() if k != "points"}, dict(BON, points=["a", "", "c"]),
               dict(BON, lexique=[{"mot": "m", "definition": "d"}] * 6),
               dict(BON, lexique=[{"mot": "m"}]), dict(BON, bts="oui"), "pas un objet"]
        for c in cas:
            with self.subTest(c=c), self.assertRaises(ReponseInvalide):
                valider_condense(c)

    def test_json_casse_refuse(self):
        with self.assertRaises(ReponseInvalide):
            creer_resumeur(Reglages(), "k", FauxEnvoi(rep_gemini("{pas du json")))(ART, "t")
        with self.assertRaises(ReponseInvalide):
            creer_resumeur(Reglages(), "k", FauxEnvoi({"candidates": []}))(ART, "t")

    def test_lien_bts_vide_devient_none(self):
        self.assertIsNone(valider_condense(dict(BON, bts=True, lien_bts="  "))["lien_bts"])

    def test_quota_remonte(self):
        with self.assertRaises(QuotaAtteint):
            creer_resumeur(Reglages(), "k", FauxEnvoi(erreur=QuotaAtteint("429")))(ART, "t")

    def test_fournisseur_inconnu(self):
        with self.assertRaises(ConfigInvalide):
            creer_resumeur(Reglages(fournisseur="openai"), "k", FauxEnvoi())


if __name__ == "__main__":
    unittest.main()
