"""Catalog run: FreakMob Media's own catalogue -> free full-length hosts -> data/.

Writes:
  data/scenes.txt  one line per playable source: `SRC|id|MM:SS|Title`
                   (the format server.js builds the site's catalogue from)
  data/models.txt  performer names, most scenes first (one per line)
  data/status.json the run's own report: counts, per-host notes, errors
  data/sources.json every raw host entry, for debugging a bad match

A scene only reaches scenes.txt when the studio's own runtime is 30 minutes or
longer and at least one free host carries it — Olivia's rule is full length only.
"""
import datetime
import json
import os
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import catalog          # noqa: E402
import match            # noqa: E402
import util             # noqa: E402
from hosts import scrape_all  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA_DIR = os.path.join(ROOT, "data")

# host name (as the scraper labels it) -> server.js SOURCES key + how to pull the
# host's own id out of its page/embed URL. These depend on each host's URL scheme.
HOST_SOURCES = {
    "porntrex.com": ("pt", lambda page, embed: _grab(r"/video/(\d+)/", page)),
    "fpo.xxx": ("fpo", lambda page, embed: _grab(r"/video/(\d+)/", page)),
    "baddiesonly.tv": ("bd", lambda page, embed: _grab(r"/videos/(\d+)/", page)),
    "whoreshub.com": ("wh", lambda page, embed: _grab(r"/videos/(\d+)/", page)),
    "pornozmo.com": ("pz", lambda page, embed: _grab(r"/embed/(\d+)", embed) or _grab(r"/(\d+)", embed)),
    "topvid.tv": ("tv", lambda page, embed: page.rstrip("/").rsplit("/", 1)[-1]),
    "hooporn.com": ("hp", lambda page, embed: page.rstrip("/").rsplit("/", 1)[-1]),
    "ehporn.com": ("eh", lambda page, embed: page.rstrip("/").rsplit("/", 1)[-1]),
    "pornmedium.com": ("pm", lambda page, embed: page.rstrip("/").rsplit("/", 1)[-1]),
}
MAX_SCENES = 1200
# A compilation is a clip reel, not a scene — Olivia's rule is scenes only.
COMPILATION_RE = re.compile(
    r"compilation|compilations|\bbest of\b|\bvol\.?\s*\d|\bvolume\s*\d|\b\d+\s*hours?\b|"
    r"\bcollection\b|anthology|mega ?pack|\bscenes? pack\b", re.I)


def main():
    generated = _now()
    catalog_rows, catalog_notes = catalog.scrape()
    sources, host_notes = scrape_all()
    _fill_model_names(catalog_rows, sources)
    catalog_rows = [row for row in catalog_rows if not COMPILATION_RE.search(row.get("title", ""))]
    scenes = match.build(catalog_rows, sources)
    scenes = [scene for scene in scenes if not COMPILATION_RE.search(scene["title"])]
    lines, models = _scene_lines(scenes), _model_lines(scenes)
    _write_text("scenes.txt", "\n".join(lines) + "\n")
    _write_text("models.txt", "\n".join(models) + "\n")
    _write("sources.json", sources)
    status = {
        "generated": generated,
        "catalog": catalog_notes,
        "hosts": host_notes,
        "raw_sources": len(sources),
        "matched_scenes": len(scenes),
        "scene_lines": len(lines),
        "models": len(models),
        "no_server_source": _unmapped(sources),
        "sample_lines": lines[:10],
    }
    _write("status.json", status)
    print(json.dumps(status, indent=2))


def _fill_model_names(catalog_rows, sources):
    """Host cards print 'Performer - Title'; use that to give every model slug a
    properly-cased name (the studio's model index is client-rendered)."""
    names = {}
    for src in sources:
        lead = (src.get("title") or "").split(" - ")[0].strip()
        if 2 <= len(lead) <= 40 and " " in lead:
            names.setdefault(util.slugify(lead), lead)
    for row in catalog_rows:
        row["modelNames"] = [
            names.get(slug) or (name if name and name != slug else slug.replace("-", " ").title())
            for slug, name in zip(row.get("models", []), row.get("modelNames", []) or row.get("models", []))
        ]


def _scene_lines(scenes):
    """`SRC|id|MM:SS|Title` per playable source, capped, deduped by source+id."""
    out, seen = [], set()
    for scene in scenes[:MAX_SCENES]:
        for src in scene["sources"]:
            mapped = HOST_SOURCES.get(src["host"])
            if not mapped:
                continue
            key, get_id = mapped
            vid = get_id(src.get("page", ""), src.get("embed", ""))
            if not vid or (key, vid) in seen:
                continue
            seen.add((key, vid))
            out.append(f"{key}|{vid}|{util.duration_text(scene['dur'])}|{_flat(scene['title'])}")
    return out


def _model_lines(scenes):
    """Performer names ordered by how many listed scenes they star in."""
    counts = {}
    for scene in scenes:
        for name in scene.get("modelNames", []):
            name = (name or "").strip()
            if name and name.lower() != "freakmob":
                counts[name] = counts.get(name, 0) + 1
    return [f"{name}|{count}" for name, count in sorted(counts.items(), key=lambda kv: (-kv[1], kv[0]))]


def _unmapped(sources):
    """How many raw host entries have no server.js source type yet (kept visible)."""
    return sum(1 for src in sources if src.get("host") not in HOST_SOURCES)


def _flat(text):
    return re.sub(r"\s+", " ", re.sub(r"[|\r\n]+", " ", text or "")).strip()


def _grab(pattern, text):
    found = re.search(pattern, text or "")
    return found.group(1) if found else ""


def _write(name, payload):
    os.makedirs(DATA_DIR, exist_ok=True)
    with open(os.path.join(DATA_DIR, name), "w", encoding="utf-8") as handle:
        json.dump(payload, handle, ensure_ascii=False, separators=(",", ":"))


def _write_text(name, text):
    os.makedirs(DATA_DIR, exist_ok=True)
    with open(os.path.join(DATA_DIR, name), "w", encoding="utf-8") as handle:
        handle.write(text)


def _now():
    return datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


if __name__ == "__main__":
    main()
