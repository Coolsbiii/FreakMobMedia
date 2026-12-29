"""hooporn.com — FreakMob Media channel; watch pages embed vid.hooporn.com.

Cards carry relative hrefs (/watch/<hex>), the full title in the thumb's alt
and the runtime in a sibling .time div, so the parser reads those three
directly instead of the generic listing helper.
"""
import re

import net
import util

SITE = "https://hooporn.com"
BASE = SITE + "/studio/freakmobmedia"
WATCH_RE = re.compile(r'href="(/watch/[a-f0-9]+)"')
ALT_RE = re.compile(r'alt="([^"]{3,160})"')
IFRAME_RE = re.compile(r'<iframe[^>]+src="([^"]+)"')
OG_TITLE_RE = re.compile(r'property="og:title"[^>]+content="([^"]+)"')
TITLE_RE = re.compile(r"<title>(.*?)\s*[-|–]\s*Hooporn", re.I | re.S)
PAGE_TEMPLATES = ("{base}?page={n}", "{base}/{n}/", "{base}/page/{n}/")
MAX_PAGES = 12
WINDOW_CHARS = 900


def scrape():
    out, seen = [], set()
    html = net.fetch(BASE)
    _collect(html, out, seen)
    for template in PAGE_TEMPLATES:
        grew = False
        for n in range(2, MAX_PAGES + 1):
            try:
                page = net.fetch(template.format(base=BASE, n=n))
            except Exception:  # noqa: BLE001 - a pager that 404s ends the walk
                break
            if not _collect(page, out, seen):
                break
            grew = True
        if grew:
            break
    if not out:
        raise RuntimeError(f"0 cards; len={len(html)} matches={len(WATCH_RE.findall(html))}")
    return out


def _collect(html, out, seen):
    """Append source entries for every new /watch/ card on one listing page."""
    fresh = 0
    for hit in WATCH_RE.finditer(html):
        path = hit.group(1)
        if path in seen:
            continue
        seen.add(path)
        fresh += 1
        window = html[hit.end(): hit.end() + WINDOW_CHARS]
        title = _alt(window) or ""
        out.append({
            "host": "hooporn.com",
            "title": title,
            "dur": util.parse_duration(window),
            "page": SITE + path,
            "embed": "",
            "direct": False,
        })
    return fresh


def _alt(window):
    found = ALT_RE.search(window)
    return found.group(1).strip() if found else ""


def embed_for(entry):
    """The hooporn player iframe on a watch page (empty when the page won't read)."""
    try:
        html = net.fetch(entry["page"])
    except Exception:  # noqa: BLE001 - one dead watch page still leaves the scene listed
        return ""
    found = IFRAME_RE.search(html)
    if not found:
        return ""
    src = found.group(1)
    if src.startswith("//"):
        src = "https:" + src
    return src if ("hooporn" in src or "/embed" in src) else ""


def page_title(entry):
    """Title from the watch page itself when the card had none."""
    try:
        html = net.fetch(entry["page"])
    except Exception:  # noqa: BLE001
        return ""
    found = OG_TITLE_RE.search(html) or TITLE_RE.search(html)
    return re.sub(r"\s+", " ", found.group(1)).strip() if found else ""
