"""pornozmo.com — FreakMob Media studio page (14 scenes); the player id is on the video page."""
import re

import net
from hosts import listing

SITE = "https://www.pornozmo.com"
BASE = SITE + "/studio/freak-mob-media_s1/"
LIST_RE = re.compile(r'href="(https://www\.pornozmo\.com/video/[^"]+_v\d+/?)"')
ID_RE = re.compile(r'video_id:\s*\'(\d+)\'|/embed/(\d+)/?')


def scrape():
    out = []
    for url, dur in listing.crawl(BASE, LIST_RE):
        vid, art = _video_page(url)
        slug = url.rstrip("/").rsplit("/", 1)[-1]
        slug = re.sub(r"_v\d+$", "", slug)
        out.append({
            "host": "pornozmo.com",
            "title": slug.replace("-", " "),
            "dur": dur,
            "page": url,
            "embed": f"{SITE}/embed/{vid}" if vid else url,
            "direct": bool(vid),
            "art": art,
        })
    return out


def _video_page(url):
    """(kt_player video id, poster url) from a video page; either may be empty."""
    try:
        html = net.fetch(url)
    except Exception:  # noqa: BLE001 - one dead page keeps the scene, just without a player id
        return "", ""
    found = ID_RE.search(html)
    vid = (found.group(1) or found.group(2)) if found else ""
    art = re.search(r'preview_url:\s*\'([^\']+)\'', html)
    return vid, art.group(1) if art else ""
