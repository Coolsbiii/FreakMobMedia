"""whoreshub.com — FreakMob search; same kt_player family as baddiesonly (/embed/<id>/)."""
import re

from hosts import listing

SITE = "https://www.whoreshub.com"
BASE = SITE + "/search/freakmob/"
VIDEO_RE = re.compile(r'href="(https://www\.whoreshub\.com/videos/(\d+)/[^"]+)"')


def scrape():
    return [entry(url, dur) for url, dur in listing.crawl(BASE, VIDEO_RE)]


def entry(url, dur):
    vid = re.search(r"/videos/(\d+)/", url).group(1)
    slug = url.rstrip("/").rsplit("/", 1)[-1]
    return {
        "host": "whoreshub.com",
        "title": slug.replace("-", " "),
        "dur": dur,
        "page": url,
        "embed": f"{SITE}/embed/{vid}/",
        "direct": True,
    }
