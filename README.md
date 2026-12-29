# FreakMob Media — every scene, full length, free

A clone of [freakmobmedia.com](https://freakmobmedia.com) — layout, colours, type, logo, wordmark and
footer copied whole — rebuilt as an archive of the studio's own catalogue. Every scene on the site is
**full length (30:00 or longer)** and plays **free** from the free host that carries it.

## Run

Server app (Node 22, zero dependencies):

```
node server.js        # listens on $PORT (default 8080)
docker build -t freakmob . && docker run -p 8080:8080 freakmob
```

FreeMilk: Run / Publish builds the Dockerfile.

## How the catalogue is built

`tools/run_all.py` runs in GitHub Actions (`.github/workflows/catalog.yml`) on push, weekly, and by
hand. It writes `data/` and commits it back:

1. **Catalog** (`tools/catalog.py`) — reads freakmobmedia.com's sitemap and every `/videos/<slug>`
   page: title, runtime, starring models, art, release date.
2. **Sources** (`tools/hosts/*.py`) — walks each free host's FreakMob listing for watch pages,
   player embeds and the runtime the host prints: topvid.tv, hooporn.com, pornozmo.com, fpo.xxx,
   porntrex.com, baddiesonly.tv, whoreshub.com, pornapes.com.
3. **Match** (`tools/match.py`) — joins the two on title tokens plus runtime (a runtime within 5 s
   confirms a weaker title), keeps only scenes whose studio runtime is at least 30 minutes, dedupes
   sources per scene.
4. Writes `data/scenes.txt` (`SRC|id|MM:SS|Title` lines that `server.js` loads), `data/models.txt`
   (performer names by scene count) and `data/status.json` (the run's own report: counts, per-host
   notes, errors).

Sources the player can serve: `pt` PornTrex, `fpo` FPO.XXX, `bd` BaddiesOnly, `pz` Pornozmo,
`wh` WhoresHub, `tv` TopVid, `hp` Hooporn, `hq` HQPorner. `pz`/`wh` are KVS tubes — `server.js`
reads the `flashvars` mp4 off the page and proxies it with Range; `tv`/`hp` wrap the hooporn player,
so their iframe is taken off the watch page.

## Server

- `/api/scenes` — catalogue (filters `?q=` and `?cat=`), categories, models.
- `/api/scene/<slug>` — one scene + similar.
- `/api/stream/<slug>` — resolves the source's direct mp4 server-side with the right Referer and
  proxies the bytes with HTTP Range.
- `/api/embed/<slug>` — the source's embed player, the automatic fallback when a stream fails.

## Site (`public/`, `assets/`)

The FreakMob clone: red promo strip, black header with the logo and Oswald/Poppins/Raleway type,
featured hero, featured-scenes rail, 4-column card grid with the grey strip turned into a `FREE`
pill, black JOIN banner, top models, category tiles, perks panel and footer, plus an 18+ gate.

Routes: `/` home · `/videos` all scenes (LONGEST / A–Z, search `?q=`) · `/videos/<slug>` watch page ·
`/models` + `/models/<slug>` · `/categories` + `/categories/<key>`.

## Notes

- Every card and watch page shows the runtime; nothing under 30:00 is published.
- Thumbnails hotlink from the studio/source CDNs with a gradient fallback tile when absent.
- Pornhub and XVideos are not used.
