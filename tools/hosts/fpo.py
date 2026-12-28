"""fpo.xxx — FreakMob search (6 hits); kt_player embeds at /embed/<id>/."""
import re

from hosts import listing

SITE = "https://www.fpo.xxx"
BASE = SITE + "/search/freakmob/"
VIDEO_RE = re.compile(r'href="(https://www\.fpo\.xxx/video/(\d+)/[^"]+)"')


def scrape():
    return [entry(url, dur) for url, dur in listing.crawl(BASE, VIDEO_RE)]


def entry(url, dur):
    vid = re.search(r"/video/(\d+)/", url).group(1)
    slug = url.rstrip("/").rsplit("/", 1)[-1]
    return {
        "host": "fpo.xxx",
        "title": slug.replace("-", " "),
        "dur": dur,
        "page": url,
        "embed": f"{SITE}/embed/{vid}/",
        "direct": True,
    }
