"""FreakMob Media's own catalogue: sitemap -> every /videos/ page.

A scene page carries the runtime, the starring models and the og:image art;
the sitemap lastmod is the release date. MAX_SCENES caps the walk so a
corrupted sitemap cannot turn into a 50,000-request run.
"""
import re
import xml.etree.ElementTree as ET

import net
import util

SITEMAP = "https://freakmobmedia.com/sitemap.xml"
SITE = "https://freakmobmedia.com"
MAX_SCENES = 900
H1_RE = re.compile(r"<h1[^>]*>(.*?)</h1>", re.S | re.I)
TITLE_RE = re.compile(r"<title>(.*?)\s*-\s*FreakMob Media", re.S | re.I)
MODEL_RE = re.compile(
    r'href="https://freakmobmedia\.com/models/([a-z0-9-]+)"[^>]*>\s*([^<]{1,60})<')
ART_RE = re.compile(r'property="og:image"[^>]+content="([^"]+)"')
TAG_RE = re.compile(r"<[^>]+>")
SCENE_PATH = "/videos/"


def scrape():
    """(scenes, notes) — scenes is [] when the sitemap or the pages refuse to read."""
    try:
        rows = _scene_rows()
    except Exception as err:  # noqa: BLE001 - reported in notes, never crashes the run
        return [], {"error": str(err)}
    pages = util.pool_map_safe(lambda row: _scene_page(row["url"]), rows, workers=8)
    scenes, failed = [], 0
    for row, page in zip(rows, pages):
        if not isinstance(page, dict) or "error" in page:
            failed += 1
            continue
        scenes.append({**row, **page})
    notes = {"sitemap": len(rows), "parsed": len(scenes), "failed": failed}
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
    rows = _with_dates(root, rows)[:MAX_SCENES]
    return rows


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


def _scene_page(url):
    html = net.fetch(url)
    title = _first_text(H1_RE, html) or _first_text(TITLE_RE, html) or _slug_text(url)
    models, names = [], []
    for slug, name in MODEL_RE.findall(html):
        if slug in models:
            continue
        models.append(slug)
        names.append(_clean(name) or slug.replace("-", " ").title())
    art = ART_RE.search(html)
    return {
        "title": title,
        "dur": _runtime(html),
        "models": models,
        "modelNames": names,
        "art": art.group(1) if art else "",
    }


def _runtime(html):
    """Seconds from the stat row that sits right after the h1 — the first MM:SS on the page."""
    start = html.find("<h1")
    window = html[start:start + 4000] if start >= 0 else html[:4000]
    return util.parse_duration(window)


def _first_text(pattern, html):
    found = pattern.search(html)
    return _clean(found.group(1)) if found else ""


def _clean(raw):
    return re.sub(r"\s+", " ", TAG_RE.sub(" ", raw or "")).strip()


def _slug_text(url):
    return url.rstrip("/").rsplit("/", 1)[-1].replace("-", " ")
