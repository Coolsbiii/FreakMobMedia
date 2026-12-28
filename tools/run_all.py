"""Nightly catalog run: studio catalog -> free-host sources -> matched scenes -> data/.

Writes data/catalog.json, data/sources.json, data/scenes.json and data/status.json.
status.json is the run's own report (counts, per-host notes, errors) so a failed
run can be read back from the repo without opening the Actions log.
"""
import datetime
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import catalog          # noqa: E402
import match            # noqa: E402
import util             # noqa: E402
from hosts import scrape_all  # noqa: E402

DATA_DIR = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "data")
SAMPLE_KEYS = ("host", "title", "dur", "embed", "page")


def main():
    started = _now()
    scenes_in, catalog_notes = catalog.scrape()
    sources, host_notes = scrape_all()
    scenes = match.build(scenes_in, sources)
    models = _models(scenes)
    status = {
        "generated": started,
        "catalog": catalog_notes,
        "hosts": host_notes,
        "sources": len(sources),
        "scenes": len(scenes),
        "models": len(models),
        "sample_sources": [_trim(src) for src in sources[:12]],
    }
    _write("catalog.json", scenes_in)
    _write("sources.json", sources)
    _write("scenes.json", _payload(started, scenes, models))
    _write("status.json", status)
    print(json.dumps({k: status[k] for k in ("generated", "catalog", "hosts", "sources", "scenes")},
                     indent=2))


def _payload(generated, scenes, models):
    return {"generated": generated, "count": len(scenes), "scenes": scenes, "models": models}


def _models(scenes):
    """Every model that stars in a listed scene, with a count, most scenes first."""
    counts, names = {}, {}
    for scene in scenes:
        for slug, name in zip(scene["models"], scene["modelNames"]):
            counts[slug] = counts.get(slug, 0) + 1
            names.setdefault(slug, name)
    rows = [{"slug": slug, "name": names.get(slug, slug.replace("-", " ").title()),
             "count": count} for slug, count in counts.items()]
    rows.sort(key=lambda row: (-row["count"], row["name"]))
    return rows


def _trim(src):
    return {key: src.get(key, "") for key in SAMPLE_KEYS}


def _write(name, payload):
    os.makedirs(DATA_DIR, exist_ok=True)
    path = os.path.join(DATA_DIR, name)
    with open(path, "w", encoding="utf-8") as handle:
        json.dump(payload, handle, ensure_ascii=False, separators=(",", ":"))
    return path


def _now():
    return datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


if __name__ == "__main__":
    main()
