"""ehporn.com — Freak Mob Media studio page (229 videos).

The studio page renders ~70 cards at a time; its random window
(?order=random&period=15m) deals a different slice per request, so a bounded
walk of windows collects the rest. Titles are retitled and the runtime sits on
the card, so the matcher leans on the runtime. The player is an fh.video iframe
resolved at play time by server.js (source key `eh`); the page needs no login.
"""
import re

import net
from hosts import listing

SITE = "https://www.ehporn.com"
BASE = SITE + "/studio/freak-mob-media"
RANDOM_URL = BASE + "?order=random&period=15m"
# Cards may print absolute or site-relative hrefs; capture the path and rebuild.
VIDEO_RE = re.compile(r'href="(?:https://www\.ehporn\.com)?(/video/[a-z0-9-]+)"')
TITLE_RE = re.compile(r"<h3[^>]*>(.*?)</h3>", re.S)
TAG_RE = re.compile(r"<[^>]+>")
RANDOM_WINDOWS = 16  # bounded: 16 windows × ~70 cards covers the 229-video studio page


def scrape():
    html = net.fetch(BASE)
    seen, out = set(), []
    _collect(html, seen, out)
    for _ in range(RANDOM_WINDOWS):
        try:
            page = net.fetch(RANDOM_URL)
        except Exception:  # noqa: BLE001 - a refused window just ends the walk
            break
        if not _collect(page, seen, out):
            break
    if not out:
        hrefs = re.findall(r'href="([^"]*video[^"]*)"', html)[:5]
        raise RuntimeError(f"0 cards; len={len(html)} hrefs={hrefs}")
    return out


def _collect(html, seen, out):
    """Append cards whose /video/ path is new; returns how many were added."""
    fresh = 0
    for path, window in listing.cards(html, VIDEO_RE):
        if path in seen:
            continue
        seen.add(path)
        fresh += 1
        out.append({
            "host": "ehporn.com",
            "title": _title(window) or _slug_text(path),
            "dur": listing.duration_of(window),
            "page": SITE + path,
            "embed": "",
            "direct": False,
        })
    return fresh


def _title(window):
    found = TITLE_RE.search(window)
    if not found:
        return ""
    return re.sub(r"\s+", " ", TAG_RE.sub(" ", found.group(1))).strip()


def _slug_text(path):
    slug = path.rstrip("/").rsplit("/", 1)[-1]
    return re.sub(r"-[a-f0-9]{8,32}$", "", slug).replace("-", " ")
