"""pornmedium.com — FreakMob search page (24 full-length scenes, own mp4 player).

Each card links to /video/<slug>-<numeric id>; server.js (source key `pm`)
fetches that page and proxies the <video src> mp4 with the site's Referer.
"""
import re

import net
from hosts import listing

BASE = "https://pornmedium.com/search/freakmob/"
VIDEO_RE = re.compile(r'href="(https://pornmedium\.com/video/[a-z0-9-]+-\d+)"')


def scrape():
    out = []
    for url, dur in listing.crawl(BASE, VIDEO_RE):
        out.append({
            "host": "pornmedium.com",
            "title": _slug_text(url),
            "dur": dur,
            "page": url,
            "embed": "",
            "direct": False,
        })
    if not out:
        raise RuntimeError("0 cards on the PornMedium FreakMob search page")
    return out


def _slug_text(url):
    slug = url.rstrip("/").rsplit("/", 1)[-1]
    return re.sub(r"-\d+$", "", slug).replace("-", " ")
