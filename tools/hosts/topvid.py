"""topvid.tv — FreakMob Media network page; the watch page wraps the hooporn player."""
import re

import net
from hosts import listing

SITE = "https://topvid.tv"
BASE = SITE + "/network/freak-mob-media"
WATCH_RE = re.compile(r'href="(https://topvid\.tv/freak-mob-media-[a-z0-9-]+)"')
IFRAME_RE = re.compile(r'<iframe[^>]+src="([^"]+)"')


def scrape():
    html = None
    last = None
    for base in (BASE, BASE + "/"):
        try:
            html = net.fetch(base)
            break
        except Exception as err:  # noqa: BLE001 - try the slashed form before giving up
            last = err
    if html is None:
        raise RuntimeError(str(last))
    out = []
    for url, dur in _walk(html):
        embed, title = _watch_page(url)
        out.append({
            "host": "topvid.tv",
            "title": title or _slug_text(url),
            "dur": dur,
            "page": url,
            "embed": embed or url,
            "direct": bool(embed),
        })
    if not out:
        raise RuntimeError(f"0 cards; len={len(html)} matches={len(WATCH_RE.findall(html))} "
                           f"head={html[:180]!r}")
    return out


def _walk(html):
    """[(watch url, duration)] over the network page and its pager."""
    from hosts import listing
    seen = {}
    listing._collect(html, WATCH_RE, seen)
    for template in listing.PAGE_TEMPLATES:
        grew = False
        for n in range(2, listing.MAX_PAGES + 1):
            try:
                page = net.fetch(template.format(base=BASE.rstrip("/"), n=n))
            except Exception:  # noqa: BLE001 - a pager that 404s ends the walk
                break
            if not listing._collect(page, WATCH_RE, seen):
                break
            grew = True
        if grew:
            break
    return list(seen.items())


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
