"""ehporn.com — Freak Mob Media studio page (229 videos, one flat listing).

Titles are retitled and runtime is on the card, so the matcher leans on the
runtime to confirm. The player is an fh.video iframe resolved at play time by
server.js (source key `eh`); the page itself needs no login.
"""
import re

from hosts import listing

BASE = "https://www.ehporn.com/studio/freak-mob-media"
VIDEO_RE = re.compile(r'href="(https://www\.ehporn\.com/video/[a-z0-9-]+-[a-f0-9]{8,32})"')
TITLE_RE = re.compile(r"<h3[^>]*>(.*?)</h3>", re.S)


def scrape():
    out = []
    for url, window in listing.cards(net_fetch(BASE), VIDEO_RE):
        title = _title(window) or _slug_text(url)
        out.append({
            "host": "ehporn.com",
            "title": title,
            "dur": listing.duration_of(window),
            "page": url,
            "embed": "",
            "direct": False,
        })
    if not out:
        raise RuntimeError("0 cards on the EHPorn studio page")
    return out


def net_fetch(url):
    import net
    return net.fetch(url)


def _title(window):
    found = TITLE_RE.search(window)
    return re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", found.group(1))).strip() if found else ""


def _slug_text(url):
    slug = url.rstrip("/").rsplit("/", 1)[-1]
    return re.sub(r"-[a-f0-9]{8,32}$", "", slug).replace("-", " ")
