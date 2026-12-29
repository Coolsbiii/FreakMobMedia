"""FreakMob Media's own catalogue: sitemap -> every /videos/ page, plus the model index.

A scene page carries the runtime and the starring model slugs (the names come
from the /models index, which prints name + scene count per performer); the
sitemap lastmod is the release date. MAX_SCENES caps the walk so a corrupted
sitemap cannot turn into a 50,000-request run.
"""
import html as html_mod
import re
import xml.etree.ElementTree as ET

import net
import util

SITEMAP = "https://freakmobmedia.com/sitemap.xml"
MODELS_INDEX = "https://freakmobmedia.com/models"
SITE = "https://freakmobmedia.com"
MAX_SCENES = 900
MAX_MODEL_PAGES = 10
H1_RE = re.compile(r"<h1[^>]*>(.*?)</h1>", re.S | re.I)
TITLE_RE = re.compile(r"<title>(.*?)\s*-\s*FreakMob Media", re.S | re.I)
MODEL_LINK_RE = re.compile(r'href="(?:https://freakmobmedia\.com)?/models/([a-z0-9-]+)"')
MODEL_CARD_RE = re.compile(
    r'href="(?:https://freakmobmedia\.com)?/models/([a-z0-9-]+)"[^>]*>(.{0,600}?)</a>', re.S)
ART_RE = re.compile(r'property="og:image"[^>]+content="([^"]+)"')
TAG_RE = re.compile(r"<[^>]+>")
SCENE_PATH = "/videos/"
MODEL_STOP = {"freakmob"}


def scrape():
    """(scenes, notes) — scenes is [] when the sitemap or the pages refuse to read."""
    try:
        rows = _scene_rows()
        names = _model_names()
    except Exception as err:  # noqa: BLE001 - reported in notes, never crashes the run
        return [], {"error": str(err)}
    pages = util.pool_map_safe(lambda row: _scene_page(row["url"]), rows, workers=8)
    scenes, failed = [], 0
    for row, page in zip(rows, pages):
        if not isinstance(page, dict) or "error" in page:
            failed += 1
            continue
        page["models"], page["modelNames"] = _named(page["models"], names)
        scenes.append({**row, **page})
    notes = {"sitemap": len(rows), "parsed": len(scenes), "failed": failed,
             "model_names": len(names)}
    return scenes, notes


def _scene_rows():
    """[{url, slug, date}] from the sitemap, newest first, capped."""
    xml = net.fetch(SITEMAP)
    root = ET.fromstring(xml)
    rows = []
    for node in root.iter():
        if not node.tag.endswith("loc") or node.text is None:
            continue
        url = node.text.strip()
        if SCENE_PATH not in url or url.rstrip("/").endswith("/videos"):
            continue
        rows.append({"url": url, "slug": url.rstrip("/").rsplit("/", 1)[-1]})
    return _with_dates(root, rows)[:MAX_SCENES]


def _with_dates(root, rows):
    """Bolt the sitemap lastmod onto each row as its release date (YYYY-MM-DD)."""
    dates = {}
    for node in root.iter():
        if not node.tag.endswith("url"):
            continue
        loc = node.find("{*}loc")
        mod = node.find("{*}lastmod")
        if loc is not None and mod is not None and loc.text:
            dates[loc.text.strip()] = (mod.text or "")[:10]
    for row in rows:
        row["date"] = dates.get(row["url"], "")
    return rows


def _model_names():
    """{slug: display name} from the /models index pages (bounded)."""
    names = {}
    for page in range(1, MAX_MODEL_PAGES + 1):
        url = f"{MODELS_INDEX}?page={page}"
        try:
            markup = net.fetch(url)
        except Exception:  # noqa: BLE001 - a page past the end just ends the walk
            break
        fresh = 0
        for slug, inner in MODEL_CARD_RE.findall(markup):
            if slug in names or slug in MODEL_STOP:
                continue
            name = _card_name(inner)
            if name:
                names[slug] = name
                fresh += 1
        if not fresh:
            break
    return names


def _card_name(inner):
    """The performer's name out of a model card ('2 Honey Hart Honey Hart' -> 'Honey Hart')."""
    text = _clean(inner)
    text = re.sub(r"^[\d\s]+", "", text)
    if not text:
        return ""
    words = text.split()
    half = len(words) // 2
    if half and words[:half] == words[half:half * 2]:
        return " ".join(words[:half])
    return " ".join(words[:6])


def _named(slugs, names):
    """Fill display names for the model slugs a scene page links to."""
    kept, labels = [], []
    for slug in slugs:
        if slug in MODEL_STOP or slug in kept:
            continue
        kept.append(slug)
        labels.append(names.get(slug) or slug.replace("-", " ").title())
    return kept, labels


def _scene_page(url):
    markup = net.fetch(url)
    title = _first_text(H1_RE, markup) or _first_text(TITLE_RE, markup) or _slug_text(url)
    slugs = [slug for slug in MODEL_LINK_RE.findall(markup)
             if slug not in MODEL_STOP]
    art = ART_RE.search(markup)
    return {
        "title": title,
        "dur": _runtime(markup),
        "models": slugs,
        "art": art.group(1) if art else "",
    }


def _runtime(markup):
    """Seconds from the stat row that sits right after the h1 — the first MM:SS on the page."""
    start = markup.find("<h1")
    window = markup[start:start + 4000] if start >= 0 else markup[:4000]
    return util.parse_duration(window)


def _first_text(pattern, markup):
    found = pattern.search(markup)
    return _clean(found.group(1)) if found else ""


def _clean(raw):
    return re.sub(r"\s+", " ", TAG_RE.sub(" ", html_mod.unescape(raw or ""))).strip()


def _slug_text(url):
    return html_mod.unescape(url.rstrip("/").rsplit("/", 1)[-1].replace("-", " "))
