"""pornapes.com — the biggest FreakMobMedia list (150+). Each post plays through a
filehost mirror (Streamtape, Mixdrop, Doodstream…); the first mirror iframe is the player."""
import re
import time

import net
import util
from hosts import listing

SITE = "https://pornapes.com"
BASE = SITE + "/producers/freak-mob-media"
POST_RE = re.compile(r'href="(https://pornapes\.com/post/[a-f0-9-]+/[^"]+)"')
IFRAME_RE = re.compile(r'<iframe[^>]+src="([^"]+)"')
MIN_RE = re.compile(r"(\d{1,3})\s*min", re.I)
MIRROR_HOSTS = ("streamtape", "mixdrop", "doodstream", "dood.", "filemoon", "voe",
                "streamwish", "d000d", "luluvdo", "vidoza", "ok.ru", "vk.com")
MAX_LIST_PAGES = 12
PAGE_SLEEP_S = 0.15


def scrape():
    minutes_by_url = _post_urls()
    rows = util.pool_map_safe(lambda url: _post(url, minutes_by_url[url]),
                              list(minutes_by_url), workers=5)
    return [row for row in rows if isinstance(row, dict) and row.get("embed")]


def _post_urls():
    """{post url: runtime seconds from the producer card ('65 min')}; 0 when unread."""
    out = {}
    html = net.fetch(BASE)
    _collect(html, out)
    for template in listing.PAGE_TEMPLATES:
        grew = False
        for n in range(2, MAX_LIST_PAGES + 1):
            url = template.format(base=BASE.rstrip("/"), n=n)
            try:
                page = net.fetch(url)
            except Exception:  # noqa: BLE001 - a pager that 404s ends the walk
                break
            time.sleep(PAGE_SLEEP_S)
            fresh = _collect(page, out)
            if not fresh:
                break
            grew = True
        if grew:
            break
    return out


def _collect(html, out):
    fresh = 0
    for url, window in listing.cards(html, POST_RE):
        if url in out:
            continue
        minutes = MIN_RE.search(window)
        out[url] = int(minutes.group(1)) * 60 if minutes else 0
        fresh += 1
    return fresh


def _post(url, dur):
    """Source entry for one post; the first filehost mirror iframe is the player."""
    try:
        html = net.fetch(url)
    except Exception:  # noqa: BLE001 - one dead post is not a dead run
        return {"error": "fetch", "item": url}
    for src in IFRAME_RE.findall(html):
        if any(host in src for host in MIRROR_HOSTS):
            return _entry(url, dur, src)
    return _entry(url, dur, "")


def _entry(url, dur, embed):
    return {
        "host": "pornapes.com",
        "title": _slug_text(url),
        "dur": dur,
        "page": url,
        "embed": embed,
        "direct": bool(embed),
    }


def _slug_text(url):
    tail = url.rstrip("/").rsplit("/", 1)[-1]
    tail = re.sub(r"-\d{2}\.\d{2}\.\d{4}$", "", tail)
    return tail.replace("-", " ").replace("_", " ")
