"""baddiesonly.tv — FreakMob playlist and search; kt_player embeds at /embed/<id>/."""
import re

from hosts import listing

SITE = "https://baddiesonly.tv"
BASES = (
    SITE + "/playlists/7976/freakmob2/",
    SITE + "/search/freakmob/",
    SITE + "/search/Freakmobmedia/",
)
VIDEO_RE = re.compile(r'href="(https://baddiesonly\.tv/videos/(\d+)/[^"]+)"')


def scrape():
    seen = {}
    for base in BASES:
        try:
            for url, dur in listing.crawl(base, VIDEO_RE):
                seen.setdefault(url, dur)
        except Exception:  # noqa: BLE001 - one dead search still leaves the other two
            continue
    return [entry(url, dur) for url, dur in seen.items()]


def entry(url, dur):
    vid = re.search(r"/videos/(\d+)/", url).group(1)
    slug = url.rstrip("/").rsplit("/", 1)[-1]
    return {
        "host": "baddiesonly.tv",
        "title": slug.replace("-", " "),
        "dur": dur,
        "page": url,
        "embed": f"{SITE}/embed/{vid}/",
        "direct": True,
    }
