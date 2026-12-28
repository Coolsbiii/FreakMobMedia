"""Generic tube-listing helpers: anchor harvest with its card window, and a pager.

Every tube site on the list is the same shape under the paint: a listing of
<a href="/video/..."> cards, a duration printed inside the card, pages behind
a ?page=N or /N/ URL. The card window runs from an anchor's end to the next
anchor — that is where the duration lives. If a host changes its markup the
duration comes back 0 and the matcher falls back to the studio runtime.
"""
import re
import time

import net
import util

# Tried in order; the first one that yields a new page becomes the pager.
PAGE_TEMPLATES = ("{base}?page={n}", "{base}&page={n}", "{base}/{n}/", "{base}/page/{n}/")
MAX_PAGES = 15
SLEEP_S = 0.15
WINDOW_CHARS = 1200
PAIR_RE = re.compile(r"(\d{1,2}:\d{2}(?::\d{2})?)\s*/\s*(\d{1,2}:\d{2}(?::\d{2})?)")


def cards(html, href_re):
    """[(url, window)] — window is the card body up to the next anchor, capped."""
    hits = list(href_re.finditer(html))
    out = []
    for i, hit in enumerate(hits):
        end = hits[i + 1].start() if i + 1 < len(hits) else len(html)
        out.append((hit.group(1), html[hit.end(): min(end, hit.end() + WINDOW_CHARS)]))
    return out


def duration_of(window):
    """Seconds from the card. A preview/total pair ('0:26 / 42:41') yields the total."""
    pairs = PAIR_RE.findall(window or "")
    if pairs:
        return util.parse_duration(pairs[-1][1])
    return util.parse_duration(window or "")


def crawl(base, href_re, max_pages=MAX_PAGES):
    """[(url, duration_s)] over every listing page of one host listing."""
    seen = {}
    html = net.fetch(base)
    _collect(html, href_re, seen)
    for template in PAGE_TEMPLATES:
        grew = False
        for n in range(2, max_pages + 1):
            url = template.format(base=base.rstrip("/"), n=n)
            try:
                page = net.fetch(url)
            except Exception:  # noqa: BLE001 - a pager that 404s just ends the walk
                break
            time.sleep(SLEEP_S)
            if not _collect(page, href_re, seen):
                break
            grew = True
        if grew:
            break
    return list(seen.items())


def _collect(html, href_re, seen):
    fresh = 0
    for url, window in cards(html, href_re):
        dur = duration_of(window)
        if url not in seen:
            seen[url] = dur
            fresh += 1
        elif dur and not seen[url]:
            seen[url] = dur
    return fresh
