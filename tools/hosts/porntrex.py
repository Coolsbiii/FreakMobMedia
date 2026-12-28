"""porntrex.com — FreakMobMedia tag page; kt_player embeds live at /embed/<id>/."""
import re

from hosts import listing

SITE = "https://www.porntrex.com"
BASE = SITE + "/tags/freakmobmedia/"
VIDEO_RE = re.compile(r'href="(https://www\.porntrex\.com/video/(\d+)/[^"]+)"')
SLUG_RE = re.compile(r"/video/\d+/([^/?#]+)")


def scrape():
    return [entry(url, dur) for url, dur in listing.crawl(BASE, VIDEO_RE)]


def entry(url, dur):
    vid = SLUG_RE.search(url).group(1)
    slug = url.rsplit("/", 1)[-1].split("?")[0]
    return {
        "host": "porntrex.com",
        "title": _text(slug),
        "dur": dur,
        "page": url,
        "embed": f"{SITE}/embed/{vid}/",
        "direct": True,
    }


def _text(slug):
    # porntrex puts the studio name in the slug prefix ("freakmobmedia-honey-hart-...")
    return slug.replace("-", " ")
