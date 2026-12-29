"""Join the studio catalogue with the free-host sources.

A source only counts when its title tokens agree with the catalogue scene and,
when the host prints a runtime, the two runtimes agree too — otherwise a
5-minute clip retitled the same would pass as a full scene. The site's list is
then the catalogue scenes with at least one such source and a runtime of 30
minutes or longer (Olivia's floor: every scene on the site is full length).
"""
import util

FULL_LENGTH_S = 30 * 60
TITLE_ONLY_OK = 0.62       # title alone is close enough (host printed no runtime)
TITLE_AND_DUR_OK = 0.38    # weaker title, confirmed by the runtime
DUR_TOLERANCE_S = 5


def build(catalog, sources):
    """[scene] ready for the site: catalogue fields + the sources that matched."""
    tokens = {scene["slug"]: set(util.title_tokens(scene["title"])) for scene in catalog}
    attached = {}
    for src in sources:
        scene = _best_match(src, catalog, tokens)
        if scene:
            attached.setdefault(scene["slug"], []).append(src)
    scenes = []
    for scene in catalog:
        found = _dedupe(attached.get(scene["slug"], []))
        runtime = scene["dur"] or max((s["dur"] for s in found), default=0)
        if not found or runtime < FULL_LENGTH_S:
            continue
        scenes.append(_scene(scene, runtime, found))
    scenes.sort(key=lambda item: (item["date"], item["id"]), reverse=True)
    return scenes


def _best_match(src, catalog, tokens):
    best, best_score = None, 0.0
    src_tokens = set(util.title_tokens(src.get("title", "")))
    src_lower = (src.get("title") or "").lower()
    twins = []
    for scene in catalog:
        score = _score(src_tokens, tokens[scene["slug"]])
        if _confirmed(score, src.get("dur", 0), scene.get("dur", 0)):
            if score > best_score:
                best, best_score = scene, score
        elif _dur_twin(src, scene, src_lower):
            twins.append(scene)
    if best:
        return best
    # A retitled card with no shared words still names its performer: when the
    # runtime matches to the second and the performer is on it, take the one
    # catalogue scene that fits — and only when exactly one does.
    return twins[0] if len(twins) == 1 else None


def _dur_twin(src, scene, src_lower):
    src_dur, scene_dur = src.get("dur", 0), scene.get("dur", 0)
    if not src_dur or not scene_dur or abs(src_dur - scene_dur) > 2:
        return False
    names = [name.lower() for name in scene.get("modelNames", []) if name]
    return any(name in src_lower for name in names)


def _score(a, b):
    """Jaccard, or containment (discounted) when a host retitles with extra words."""
    inter = len(a & b)
    if not inter:
        return 0.0
    jaccard = inter / len(a | b)
    contain = (inter / min(len(a), len(b))) * 0.9
    return max(jaccard, contain)


def _confirmed(score, src_dur, scene_dur):
    """True when title and runtime together identify the scene."""
    if score >= TITLE_ONLY_OK:
        return True
    dur_ok = bool(src_dur and scene_dur and abs(src_dur - scene_dur) <= DUR_TOLERANCE_S)
    if score >= TITLE_AND_DUR_OK and dur_ok:
        return True
    return dur_ok and score >= 0.25


def _dedupe(sources):
    """One entry per embed URL, preferring the one the host gave a real player for."""
    kept = {}
    for src in sources:
        key = src.get("embed") or src.get("page")
        current = kept.get(key)
        if current is None or (src.get("direct") and not current.get("direct")):
            kept[key] = src
    return sorted(kept.values(), key=lambda s: (not s.get("direct"), s.get("host", "")))


def _scene(scene, runtime, sources):
    return {
        "id": scene["slug"],
        "title": scene["title"],
        "dur": runtime,
        "date": scene.get("date", ""),
        "models": scene.get("models", []),
        "modelNames": scene.get("modelNames", []),
        "art": _art(scene, sources),
        "sources": [_source(src) for src in sources],
    }


def _art(scene, sources):
    if scene.get("art"):
        return scene["art"]
    for src in sources:
        if src.get("art"):
            return src["art"]
    return ""


def _source(src):
    return {
        "host": src.get("host", ""),
        "embed": src.get("embed", ""),
        "page": src.get("page", ""),
        "direct": bool(src.get("direct")),
        "dur": src.get("dur", 0),
    }
