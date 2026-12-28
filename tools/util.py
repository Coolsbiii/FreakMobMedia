"""Small shared helpers: durations, slugs, title normalisation, bounded thread pool."""
import re
import unicodedata
from concurrent.futures import ThreadPoolExecutor

DURATION_RE = re.compile(r"(?<!\d)(\d{1,2}):(\d{2})(?::(\d{2}))?(?!\d)")
# Words that carry no identity between a studio title and a tube's retitle.
STOPWORDS = {
    "the", "a", "an", "and", "with", "of", "to", "in", "on", "for", "her", "his",
    "my", "me", "i", "is", "it", "that", "this", "gets", "get", "got", "by",
    "vs", "new", "really", "media", "freak", "freakmob", "freakmobmedia", "mob",
    "free", "hd", "video",
}
POOL_WORKERS = 6


def parse_duration(text):
    """'33:58' or '1:05:21' -> seconds. 0 means couldn't read, never a real runtime."""
    found = DURATION_RE.search(text or "")
    if not found:
        return 0
    a, b, c = found.groups()
    if c is not None:
        return int(a) * 3600 + int(b) * 60 + int(c)
    return int(a) * 60 + int(b)


def duration_text(seconds):
    seconds = int(seconds or 0)
    h, rest = divmod(seconds, 3600)
    m, s = divmod(rest, 60)
    return f"{h}:{m:02d}:{s:02d}" if h else f"{m}:{s:02d}"


def slugify(text):
    text = unicodedata.normalize("NFKD", text or "").encode("ascii", "ignore").decode()
    return re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")


def title_tokens(text):
    """Lowercase words with studio-brand noise removed, for title matching only."""
    text = unicodedata.normalize("NFKD", text or "").encode("ascii", "ignore").decode()
    text = text.lower().replace("\u2019", "'")
    words = re.findall(r"[a-z0-9']+", text)
    return [w for w in words if w not in STOPWORDS]


def similarity(a_tokens, b_tokens):
    """Jaccard over token sets; 0 for anything empty."""
    a, b = set(a_tokens), set(b_tokens)
    if not a or not b:
        return 0.0
    return len(a & b) / len(a | b)


def pool_map(func, items, workers=POOL_WORKERS):
    """Ordered map over outside data with a fixed ceiling — results keep input order."""
    items = list(items)
    if not items:
        return []
    with ThreadPoolExecutor(max_workers=min(workers, len(items))) as pool:
        return list(pool.map(func, items))


def pool_map_safe(func, items, workers=POOL_WORKERS):
    """pool_map that turns one item's failure into {'error': ...} instead of killing the batch."""
    def call(item):
        try:
            return func(item)
        except Exception as err:  # noqa: BLE001 - one dead page is not a dead run
            return {"error": str(err), "item": item}

    return pool_map(call, items, workers)
