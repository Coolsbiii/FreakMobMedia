# FreakMob Media — Mandy Muse (full-length, free)

A clone of [freakmobmedia.com](https://freakmobmedia.com) — layout, colours, type, logo and wordmark copied whole — rebuilt as a
Mandy Muse fan site. Every scene in the catalogue is **full length (30:00 or longer)** and plays free; the page count comes
from Data18's Mandy Muse filmography (225 scenes, top studio Evil Angel at 28, Kink 23, TeamSkeet 18, Bangbros 16, Brazzers 16)
and the free hosts that carry those scenes complete.

## Run

Server app (Node 22, zero dependencies):

```
node server.js        # listens on $PORT (default 8080)
docker build -t freakmob . && docker run -p 8080:8080 freakmob
```

FreeMilk: Run / Publish builds the Dockerfile.

## How it works

- `data/scenes.txt` — one line per source video: `source|id|duration|title`. Sources: `ep` Eporner, `pt` PornTrex,
  `tx` TXXX, `fpo` FPO.XXX, `bd` BaddiesOnly, `hq` HQPorner. On boot `server.js` drops anything under 30:00,
  dedupes by title (best source wins), builds slugs, categories by keyword, and the model list.
- `public/` — the FreakMob clone: red promo strip, black 70px header with logo + Oswald/Poppins/Raleway type,
  featured hero, featured-scenes slider block, 4-column card grid with the grey `$20`-style pill turned into a
  `FREE ▾` pill, black JOIN banner, top models, category tiles, perks panel (`assets/member-perks-bg.png`) and
  footer (`assets/footer-bg.png`), plus an 18+ gate.
- `assets/` — logo, round footer badge, perks/footer backgrounds and play button pulled from FreakMob Media's own CDN.
- `/api/stream/<slug>` — resolves the source page server-side (Eporner `/dload/` links, KVS `flashvars` mp4s),
  follows the tube's 302 to the signed CDN URL with the right Referer, and proxies the bytes with HTTP Range.
  If the proxy fails the player automatically swaps to the source's embed player (`/api/embed/<slug>`).

## Routes

`/` home · `/videos` all scenes (sort LONGEST / A–Z) · `/videos/<slug>` watch page with full player ·
`/models` + `/models/mandy-muse` · `/categories` + `/categories/<key>` · search box (`/videos?q=`).

## Notes

- Every card and the watch page show the runtime; nothing under 30:00 is published.
- Thumbnails hotlink from the source CDNs (Eporner / cdntrex / TXXX) with a gradient fallback tile when absent.
- Only free hosts are used (Eporner, PornTrex, TXXX, FPO.XXX, BaddiesOnly, HQPorner); Pornhub and XVideos are not used.
