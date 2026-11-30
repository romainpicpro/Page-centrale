"""Téléchargement et lecture des flux RSS / Atom, et du texte des articles."""
from __future__ import annotations

import hashlib
import html.entities
import re
import urllib.request
import xml.etree.ElementTree as ET
from dataclasses import dataclass
from datetime import datetime, timezone
from email.utils import parsedate_to_datetime
from html.parser import HTMLParser

from .config import Source

ATOM = "{http://www.w3.org/2005/Atom}"
CONTENT = "{http://purl.org/rss/1.0/modules/content/}encoded"
MEDIA = "{http://search.yahoo.com/mrss/}"
EXT_IMAGE = (".jpg", ".jpeg", ".png", ".webp", ".gif")
TAILLE_MAX = 2 * 1024 * 1024
USER_AGENT = "PageCentrale/1.0 (lecteur RSS personnel)"


@dataclass
class Article:
    id: str
    onglet: str
    source: str
    titre: str
    lien: str
    date: datetime
    extrait: str
    image: str = ""  # adresse de l'image d'origine (téléchargée ensuite par le serveur)


def telecharger(url: str, timeout: int = 20) -> bytes:
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT, "Accept": "*/*"})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        data = r.read(TAILLE_MAX + 1)
    if len(data) > TAILLE_MAX:
        raise ValueError("fichier trop gros (plus de 2 Mo)")
    return data


class _Texte(HTMLParser):
    """Récupère le texte. Si `seulement_p`, garde seulement les <p> hors menus/scripts."""
    IGNORES = {"script", "style", "nav", "footer", "header", "aside", "form", "noscript"}

    def __init__(self, seulement_p: bool):
        super().__init__(convert_charrefs=True)
        self.seulement_p = seulement_p
        self.ignore = 0
        self.dans_p = 0
        self.morceaux: list[str] = []
        self.paragraphes: list[str] = []

    def handle_starttag(self, tag, attrs):
        if tag in self.IGNORES:
            self.ignore += 1
        elif tag == "p":
            self.dans_p += 1

    def handle_endtag(self, tag):
        if tag in self.IGNORES and self.ignore:
            self.ignore -= 1
        elif tag == "p" and self.dans_p:
            self.dans_p -= 1
            if self.seulement_p and not self.dans_p:
                self._fin_paragraphe()

    def handle_data(self, data):
        if self.ignore:
            return
        if self.seulement_p and not self.dans_p:
            return
        self.morceaux.append(data)

    def _fin_paragraphe(self):
        t = _espaces("".join(self.morceaux))
        if t:
            self.paragraphes.append(t)
        self.morceaux = []


def _espaces(t: str) -> str:
    return re.sub(r"\s+", " ", t).strip()


def texte_brut(html: str) -> str:
    p = _Texte(seulement_p=False)
    p.feed(html)
    p.close()
    return _espaces("".join(p.morceaux))


def couper(t: str, n: int) -> str:
    if len(t) <= n:
        return t
    coupe = t[: n - 1].rsplit(" ", 1)[0]
    return coupe + "…"


def texte_article(html: bytes, max_car: int = 8000) -> str:
    p = _Texte(seulement_p=True)
    p.feed(html.decode("utf-8", errors="replace"))
    p.close()
    return "\n".join(p.paragraphes)[:max_car]


def _date(texte: str | None) -> datetime:
    if texte:
        texte = texte.strip()
        for lire in (parsedate_to_datetime, lambda s: datetime.fromisoformat(s.replace("Z", "+00:00"))):
            try:
                d = lire(texte)
                if d.tzinfo is None:
                    d = d.replace(tzinfo=timezone.utc)
                return d.astimezone(timezone.utc)
            except (TypeError, ValueError, IndexError):
                pass
    return datetime.now(timezone.utc).replace(microsecond=0)


def _txt(el, chemin) -> str:
    x = el.find(chemin)
    return (x.text or "").strip() if x is not None and x.text else ""


XML_ENTITES = {"amp", "lt", "gt", "quot", "apos"}


def _entites_html_en_numeriques(xml: bytes) -> bytes:
    """Certains flux utilisent des entités HTML (&nbsp; &eacute;…) interdites en XML : on les convertit."""
    def remplacer(m):
        nom = m.group(1).decode()
        if nom in XML_ENTITES or nom not in html.entities.name2codepoint:
            return m.group(0)
        return f"&#{html.entities.name2codepoint[nom]};".encode()
    return re.sub(rb"&([A-Za-z][A-Za-z0-9]*);", remplacer, xml)


def _url_http(u: str | None) -> str:
    u = (u or "").strip()
    return u if u.startswith(("http://", "https://")) else ""


def _image_element(el, atom: bool) -> str:
    """Cherche l'image d'un article dans le flux : enclosure, media:content, media:thumbnail."""
    if atom:
        for l in el.findall(f"{ATOM}link"):
            if l.get("rel") == "enclosure" and (l.get("type") or "").startswith("image/"):
                return _url_http(l.get("href"))
    else:
        for enc in el.findall("enclosure"):
            url = _url_http(enc.get("url"))
            if url and ((enc.get("type") or "").startswith("image/") or url.lower().split("?")[0].endswith(EXT_IMAGE)):
                return url
    for tag in ("content", "thumbnail"):
        for m in el.iter(f"{MEDIA}{tag}"):
            url = _url_http(m.get("url"))
            if url and (tag == "thumbnail" or m.get("medium") == "image"
                        or (m.get("type") or "").startswith("image/")
                        or url.lower().split("?")[0].endswith(EXT_IMAGE)):
                return url
    return ""


def _image_dans_html(fragment: str) -> str:
    m = re.search(r"""<img[^>]+src=["']([^"']+)["']""", fragment or "", re.I)
    return _url_http(m.group(1)) if m else ""


def image_page(page_html: bytes) -> str:
    """L'image de partage d'une page web (balise og:image ou twitter:image)."""
    texte = page_html[:300_000].decode("utf-8", errors="replace")
    for prop in ("og:image", "twitter:image"):
        for m in re.finditer(r"<meta\b[^>]*>", texte, re.I):
            balise = m.group(0)
            if re.search(rf"""(property|name)\s*=\s*["']{re.escape(prop)}["']""", balise, re.I):
                c = re.search(r"""content\s*=\s*["']([^"']+)["']""", balise, re.I)
                if c and _url_http(html.unescape(c.group(1))):
                    return html.unescape(c.group(1)).strip()
    return ""


def analyser_flux(xml: bytes, source: Source) -> list[Article]:
    try:
        racine = ET.fromstring(xml)
    except ET.ParseError:
        try:
            racine = ET.fromstring(_entites_html_en_numeriques(xml))
        except ET.ParseError as e:
            raise ValueError(f"flux illisible : {e}") from None
    articles = []
    if racine.tag == f"{ATOM}feed":
        for e in racine.iter(f"{ATOM}entry"):
            lien = ""
            for l in e.findall(f"{ATOM}link"):
                if l.get("rel", "alternate") == "alternate" and l.get("href"):
                    lien = l.get("href")
                    break
            resume = _txt(e, f"{ATOM}summary") or _txt(e, f"{ATOM}content")
            image = _image_element(e, atom=True) or _image_dans_html(resume)
            articles.append((_txt(e, f"{ATOM}title"), lien,
                             _txt(e, f"{ATOM}updated") or _txt(e, f"{ATOM}published"), resume, image))
    else:
        for it in racine.iter("item"):
            resume = _txt(it, "description") or _txt(it, CONTENT)
            image = (_image_element(it, atom=False) or _image_dans_html(resume)
                     or _image_dans_html(_txt(it, CONTENT)))
            articles.append((_txt(it, "title"), _txt(it, "link"), _txt(it, "pubDate"), resume, image))

    resultat = []
    for titre, lien, date, resume, image in articles:
        titre = texte_brut(titre)
        if not lien.startswith(("http://", "https://")) or not titre:
            continue
        resultat.append(Article(
            id=hashlib.sha1(lien.encode()).hexdigest(),
            onglet=source.onglet, source=source.nom, titre=titre, lien=lien,
            date=_date(date), extrait=couper(texte_brut(resume), 300), image=image))
    return resultat


class _LiensFlux(HTMLParser):
    def __init__(self):
        super().__init__()
        self.liens: list[tuple[str, str]] = []

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag == "link" and "alternate" in (a.get("rel") or "").lower() \
                and (a.get("type") or "").lower() in ("application/rss+xml", "application/atom+xml") and a.get("href"):
            self.liens.append((a.get("title") or "", a["href"]))


def trouver_flux(page_html: bytes, adresse_page: str) -> list[tuple[str, str]]:
    """Les flux RSS/Atom annoncés par une page web : [(titre, adresse complète)]."""
    from urllib.parse import urljoin
    p = _LiensFlux()
    p.feed(page_html.decode("utf-8", errors="replace"))
    vus, resultat = set(), []
    for titre, href in p.liens:
        url = urljoin(adresse_page, href)
        if url not in vus:
            vus.add(url)
            resultat.append((titre.strip(), url))
    return resultat


class _Icones(HTMLParser):
    def __init__(self):
        super().__init__()
        self.icones: list[tuple[int, str]] = []  # (priorité, href)

    def handle_starttag(self, tag, attrs):
        if tag != "link":
            return
        a = dict(attrs)
        rel = (a.get("rel") or "").lower()
        href = a.get("href")
        if not href:
            return
        if "apple-touch-icon" in rel:
            self.icones.append((0, href))       # carrée, nette (180 px) : la meilleure
        elif "icon" in rel.split():
            taille = 0
            m = re.search(r"(\d+)x\d+", a.get("sizes") or "")
            if m:
                taille = int(m.group(1))
            if (a.get("type") or "").endswith("svg") or href.lower().split("?")[0].endswith(".svg"):
                return                           # SVG ignoré : on ne garde que des images simples
            self.icones.append((1 if taille >= 64 else 2, href))


def icones_site(page_html: bytes, adresse_page: str) -> list[str]:
    """Les icônes d'un site, de la plus nette à la moins nette, puis /favicon.ico en dernier recours."""
    from urllib.parse import urljoin, urlsplit
    p = _Icones()
    p.feed(page_html[:300_000].decode("utf-8", errors="replace"))
    urls = [urljoin(adresse_page, h) for _, h in sorted(p.icones, key=lambda x: x[0])]
    u = urlsplit(adresse_page)
    urls.append(f"{u.scheme}://{u.netloc}/favicon.ico")
    vus, res = set(), []
    for x in urls:
        if x not in vus and x.startswith(("http://", "https://")):
            vus.add(x)
            res.append(x)
    return res
