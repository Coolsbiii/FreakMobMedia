"""Host registry: each module exposes scrape() -> list of source entries.

A source entry is {host, title, dur, page, embed, direct}:
  page   — the host's own watch page
  embed  — the URL our player iframes ("" when the host gave us no player route)
  direct — True when `embed` is a real player route, False when it is the page
"""
import importlib

MODULES = ("topvid", "hooporn", "porntrex", "baddiesonly", "whoreshub",
           "pornozmo", "fpo", "pornapes", "ehporn", "pornmedium")


def scrape_all():
    """Every host, one module at a time; a dead host yields an error note, never a crash."""
    entries, notes = [], {}
    for name in MODULES:
        module = importlib.import_module(f"hosts.{name}")
        try:
            found = module.scrape()
            found = _finish(module, found)
            notes[name] = {"items": len(found), "with_embed": sum(1 for e in found if e.get("embed"))}
            entries.extend(found)
        except Exception as err:  # noqa: BLE001 - the room failing is not the bench failing
            notes[name] = {"items": 0, "error": str(err)}
    return entries, notes


def _finish(module, found):
    """Hosts that resolve their player per watch page fill in embed/title here."""
    if not hasattr(module, "embed_for"):
        return found
    for entry in found:
        embed = module.embed_for(entry)
        entry["embed"] = embed or entry["page"]
        entry["direct"] = bool(embed)
        if not entry.get("title") and hasattr(module, "page_title"):
            entry["title"] = module.page_title(entry)
    return found
