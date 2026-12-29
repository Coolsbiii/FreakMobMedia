"""pornmedium.com — FreakMob search page (full-length scenes, own mp4 player).

Each card links to /video/<slug>-<numeric id>; server.js (source key `pm`)
fetches that page and proxies the <video src> mp4 with the site's Referer.
"""
import re

import net
from hosts import listing

SITE = "https://pornmedium.com"
BASE = SITE + "/search/freakmob/"
VIDEO_RE = re.compile(r'href="(?:https://pornmedium\.com)?(/video/[a-z0-9-]+-\d+)"')


def scrape():
    html = net.fetch(BASE)
    seen, out = set(), []
    _collect(html, seen, out)
    for template in listing.PAGE_TEMPLATES:
        for n in range(2, 8):
            try:
                page = net.fetch(template.format(base=BASE.rstrip("/"), n=n))
            except Exception:  # noqa: BLE001 - a pager that 404s ends the walk
                break
            if not _collect(page, seen, out):
                break
    if not out:
        hrefs = re.findall(r'href="([^"]*video[^"]*)"', html)[:5]
        raise RuntimeError(f"0 cards; len={len(html)} hrefs={hrefs}")
    return out


def _collect(html, seen, out):
    """Append new cards; returns how many were added."""
    fresh = 0
    for path, window in listing.cards(html, VIDEO_RE):
        if path in seen:
            continue
        seen.add(path)
        fresh += 1
        out.append({
            "host": "pornmedium.com",
            "title": _slug_text(path),
            "dur": listing.duration_of(window),
            "page": SITE + path,
            "embed": "",
            "direct": False,
        })
    return fresh


def _slug_text(path):
    slug = path.rstrip("/").rsplit("/", 1)[-1]
    return re.sub(r"-\d+$", "", slug).replace("-", " ")
