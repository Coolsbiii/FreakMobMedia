"""topvid.tv — FreakMob Media network page; the watch page wraps the hooporn player."""
import re

import net
from hosts import listing

SITE = "https://topvid.tv"
BASE = SITE + "/network/freak-mob-media"
WATCH_RE = re.compile(r'href="(https://topvid\.tv/freak-mob-media-[a-z0-9-]+)"')
IFRAME_RE = re.compile(r'<iframe[^>]+src="([^"]+)"')


def scrape():
    out = []
    for url, dur in listing.crawl(BASE, WATCH_RE):
        embed, title = _watch_page(url)
        out.append({
            "host": "topvid.tv",
            "title": title or _slug_text(url),
            "dur": dur,
            "page": url,
            "embed": embed or url,
            "direct": bool(embed),
        })
    return out


def _watch_page(url):
    """(player iframe src, title) from a watch page; either may be empty."""
    try:
        html = net.fetch(url)
    except Exception:  # noqa: BLE001 - one dead watch page still keeps the scene listed
        return "", ""
    found = IFRAME_RE.search(html)
    embed = found.group(1) if found else ""
    if embed and not ("hooporn" in embed or "/embed" in embed):
        embed = ""
    title = re.search(r"<h1[^>]*>(.*?)</h1>", html, re.S)
    if title:
        return embed, re.sub(r"<[^>]+>", " ", title.group(1))
    return embed, ""


def _slug_text(url):
    return url.rsplit("/", 1)[-1].replace("-", " ")
