"""ehporn.com — Freak Mob Media studio page (229 videos, one flat listing).

Titles are retitled and the runtime is on the card, so the matcher leans on
the runtime to confirm. The player is an fh.video iframe resolved at play time
by server.js (source key `eh`); the page itself needs no login.
"""
import re

import net
from hosts import listing

SITE = "https://www.ehporn.com"
BASE = SITE + "/studio/freak-mob-media"
# Cards may print absolute or site-relative hrefs; capture the path and rebuild.
VIDEO_RE = re.compile(r'href="(?:https://www\.ehporn\.com)?(/video/[a-z0-9-]+)"')
TITLE_RE = re.compile(r"<h3[^>]*>(.*?)</h3>", re.S)
TAG_RE = re.compile(r"<[^>]+>")


def scrape():
    html = net.fetch(BASE)
    out, seen = [], set()
    for path, window in listing.cards(html, VIDEO_RE):
        if path in seen:
            continue
        seen.add(path)
        out.append({
            "host": "ehporn.com",
            "title": _title(window) or _slug_text(path),
            "dur": listing.duration_of(window),
            "page": SITE + path,
            "embed": "",
            "direct": False,
        })
    if not out:
        hrefs = re.findall(r'href="([^"]*video[^"]*)"', html)[:5]
        raise RuntimeError(f"0 cards; len={len(html)} hrefs={hrefs}")
    return out


def _title(window):
    found = TITLE_RE.search(window)
    if not found:
        return ""
    return re.sub(r"\s+", " ", TAG_RE.sub(" ", found.group(1))).strip()


def _slug_text(path):
    slug = path.rstrip("/").rsplit("/", 1)[-1]
    return re.sub(r"-[a-f0-9]{8,32}$", "", slug).replace("-", " ")
