"""hooporn.com — FreakMob Media studio channel; watch pages embed vid.hooporn.com."""
import re

import net
from hosts import listing

BASE = "https://hooporn.com/studio/freakmobmedia"
WATCH_RE = re.compile(r'href="(https://hooporn\.com/watch/[a-f0-9]+)"')
IFRAME_RE = re.compile(r'<iframe[^>]+src="([^"]+)"')
TITLE_RE = re.compile(r"<title>(.*?)\s*[-|–]\s*Hooporn", re.I | re.S)


def scrape():
    out = []
    for url, dur in listing.crawl(BASE, WATCH_RE):
        embed, title = _watch_page(url)
        out.append({
            "host": "hooporn.com",
            "title": title,
            "dur": dur,
            "page": url,
            "embed": embed or url,
            "direct": bool(embed),
        })
    if not out:
        # nothing parsed: hand back what the page actually looked like, so the
        # run's status.json tells us whether it was a block page or markup drift
        html = net.fetch(BASE)
        raise RuntimeError(f"0 cards; len={len(html)} matches={len(WATCH_RE.findall(html))} "
                           f"head={html[:180]!r}")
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
    title = TITLE_RE.search(html)
    return embed, _clean(title.group(1) if title else "")


def _clean(raw):
    text = re.sub(r"<[^>]+>", " ", raw or "")
    return re.sub(r"\s+", " ", text).strip()
