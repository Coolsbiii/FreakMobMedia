"""Host registry: each module exposes scrape() -> list of source entries.

A source entry is {host, title, dur, page, embed, direct}:
  page   — the host's own watch page
  embed  — the URL our player iframes ("" when the host gave us no player route)
  direct — True when `embed` is a real player route, False when it is the page
"""
import importlib

MODULES = ("topvid", "hooporn", "porntrex", "baddiesonly", "whoreshub",
           "pornozmo", "fpo", "pornapes")


def scrape_all():
    """Every host, one module at a time; a dead host yields an error note, never a crash."""
    entries, notes = [], {}
    for name in MODULES:
        module = importlib.import_module(f"hosts.{name}")
        try:
            found = module.scrape()
            notes[name] = {"items": len(found)}
            entries.extend(found)
        except Exception as err:  # noqa: BLE001 - the room failing is not the bench failing
            notes[name] = {"items": 0, "error": str(err)}
    return entries, notes
