'use strict';
// FreakMob Media clone — Mandy Muse free full-length site.
// Node stdlib only: serves the static site, the scene catalogue built from
// data/scenes.txt, and /api/stream which resolves each source's player URL
// server-side (tokens/referers) and proxies the bytes with Range support.

const http = require('node:http');
const dns = require('node:dns');
const fs = require('node:fs');
const path = require('node:path');
const { Readable } = require('node:stream');

// Cloud Run resolves AAAA first; Eporner's CDN hangs on IPv6 from Google
// egress, so prefer IPv4 for every upstream fetch.
dns.setDefaultResultOrder('ipv4first');

const PORT = Number(process.env.PORT) || 8080; // Cloud Run / FreeMilk inject $PORT
const HOST = '0.0.0.0';
const ROOT = __dirname;
const PUBLIC_DIR = path.join(ROOT, 'public');
const ASSETS_DIR = path.join(ROOT, 'assets');
// Two catalogues share the site: the Mandy Muse list (mandy-scenes.txt, led by
// Mandy) and the FreakMob studio catalogue the catalog workflow rewrites on
// every push (scenes.txt). Both are merged into one catalogue at boot.
const CATALOGUE_FILES = [
  { file: path.join(ROOT, 'data', 'mandy-scenes.txt'), lead: 'Mandy Muse' },
  { file: path.join(ROOT, 'data', 'scenes.txt'), lead: '' },
];
const EPFIDS_TXT = path.join(ROOT, 'data', 'epfids.txt');

// Eporner thumbnail + download file ids, scraped from the listing cards.
// Optional: without it Eporner cards fall back to the gradient title tile.
function loadEpFids() {
  const map = new Map();
  try {
    const raw = fs.readFileSync(EPFIDS_TXT, 'utf8');
    for (const line of raw.split(/\r?\n/).slice(0, 2000)) {
      const [vid, fid] = line.split('|');
      if (vid && fid && /^\d+$/.test(fid.trim())) map.set(vid.trim(), fid.trim());
    }
  } catch (err) {
    console.warn('[fids] epfids.txt not present:', err.message);
  }
  return map;
}
const EP_FIDS = loadEpFids();

// Only scenes at or above this length are published: Olivia's rule is
// full-length only, 30:00 minimum.
const MIN_SECONDS = 1800;
const MAX_UPSTREAM_BYTES = 256 * 1024; // watch pages are ~100-200 KB; cap protects memory
const FETCH_TIMEOUT_MS = 8000;
const RESOLVE_TTL_MS = 5 * 60 * 1000;
const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

// Where each source lives. referer is what the tube checks; page/embed are the
// human URLs. Kept in one block because these depend on the hosts' URL schemes.
const SOURCES = {
  ep: {
    key: 'ep', name: 'Eporner', rank: 0, referer: 'https://www.eporner.com/',
    page: (id) => `https://www.eporner.com/video-${id}/`,
    embed: (id) => `https://www.eporner.com/embed/${id}/`,
    thumb: (id, fid) =>
      fid ? `https://static-eu-cdn.eporner.com/thumbs/static4/${fid[0]}/${fid.slice(0, 2)}/${fid.slice(0, 3)}/${fid}/15_360.jpg` : '',
  },
  pt: {
    key: 'pt', name: 'PornTrex', rank: 1, referer: 'https://www.porntrex.com/',
    page: (id, slug) => `https://www.porntrex.com/video/${id}/${slug || id}/`,
    embed: (id) => `https://www.porntrex.com/embed/${id}`,
    thumb: (id) => `https://ptx.cdntrex.com/contents/videos_screenshots/${Math.floor(id / 1000) * 1000}/${id}/300x168/1.jpg`,
  },
  tx: {
    key: 'tx', name: 'TXXX', rank: 2, referer: 'https://txxx.com/',
    page: (id, slug) => `https://txxx.com/videos/${id}/${slug || 'v'}/`,
    embed: (id) => `https://txxx.com/embed/${id}/`,
    thumb: (id) => `https://tn.txxx.tube/contents/videos_screenshots/${Math.floor(id / 1000) * 1000}/${id}/preview.jpg`,
  },
  fpo: {
    key: 'fpo', name: 'FPO.XXX', rank: 3, referer: 'https://www.fpo.xxx/',
    page: (id, slug) => `https://www.fpo.xxx/video/${id}/${slug || 'v'}/`,
    embed: (id) => `https://www.fpo.xxx/embed/${id}`,
    thumb: (id) => `https://www.fpo.xxx/contents/videos_screenshots/${Math.floor(id / 1000) * 1000}/${id}/preview.jpg`,
  },
  bd: {
    key: 'bd', name: 'BaddiesOnly', rank: 4, referer: 'https://baddiesonly.tv/',
    page: (id, slug) => `https://baddiesonly.tv/videos/${id}/${slug || 'v'}/`,
    embed: (id) => `https://baddiesonly.tv/embed/${id}`,
    thumb: (id) => `https://baddiesonly.tv/contents/videos_screenshots/${Math.floor(id / 1000) * 1000}/${id}/preview.jpg`,
  },
  hq: {
    key: 'hq', name: 'HQPorner', rank: 5, referer: 'https://hqporner.com/',
    page: (id) => `https://hqporner.com/hdporn/${id}.html`,
    embed: null, // resolved at play time to the mydaddy.cc player hash
    thumb: () => '',
  },
  // The FreakMob catalogue's own free hosts. pz/wh are KVS tubes (flashvars mp4);
  // tv/hp wrap the hooporn player, so their embed comes off the watch page.
  pz: {
    key: 'pz', name: 'Pornozmo', rank: 6, referer: 'https://www.pornozmo.com/',
    page: (id) => `https://www.pornozmo.com/embed/${id}`,
    embed: (id) => `https://www.pornozmo.com/embed/${id}`,
    thumb: (id) => `https://www.pornozmo.com/images/thumb/${id}.webp`,
  },
  wh: {
    key: 'wh', name: 'WhoresHub', rank: 7, referer: 'https://www.whoreshub.com/',
    page: (id) => `https://www.whoreshub.com/videos/${id}/`,
    embed: (id) => `https://www.whoreshub.com/embed/${id}/`,
    thumb: (id) => `https://www.whoreshub.com/contents/videos_screenshots/${Math.floor(id / 1000) * 1000}/${id}/300x169/1.jpg`,
  },
  tv: {
    key: 'tv', name: 'TopVid', rank: 8, referer: 'https://topvid.tv/',
    page: (id) => `https://topvid.tv/${id}`,
    embed: () => null, // the watch page's hooporn iframe is resolved at play time
    thumb: () => '',
  },
  hp: {
    key: 'hp', name: 'Hooporn', rank: 9, referer: 'https://hooporn.com/',
    page: (id) => `https://hooporn.com/watch/${id}`,
    embed: () => null,
    thumb: () => '',
  },
  // FreakMob back-catalogue hosts found for the studio archive: EHPorn plays
  // through an fh.video iframe, PornMedium serves its own mp4.
  eh: {
    key: 'eh', name: 'EHPorn', rank: 10, referer: 'https://www.ehporn.com/',
    page: (id) => `https://www.ehporn.com/video/${id}`,
    embed: () => null, // iframe read off the page at play time
    thumb: () => '',
  },
  pm: {
    key: 'pm', name: 'PornMedium', rank: 11, referer: 'https://pornmedium.com/',
    page: (id) => `https://pornmedium.com/video/${id}`,
    embed: () => null,
    thumb: () => '',
  },
};

// Keyword rules for the cloned category grid. Order matters only for display.
const CATEGORY_RULES = [
  ['anal', /anal|gape|sodom|butt ?fuck|ass ?fuck|analized/i],
  ['pawg', /pawg|big ass|big-ass|booty|phat|thick|culona|culo|ass\b|ass-|ass€/i],
  ['interracial', /bbc|black|interracial|dredd|negro|mandingo|monster meat/i],
  ['threesome', /threesome|threeway|3some|\bdp\b|double penetration|two black|2 black|2 cocks|2 bbc|swapping|fmm/i],
  ['creampie', /creampie|cream pie|cum inside|creamed/i],
  ['lesbian', /lesbian|lesbos|strap|sativa|eat each other|girls love|girl girl/i],
  ['freakmob', /freakmob|freakmobmedia|fraekmob|fmm|freak mob/i],
  ['vr', /\bvr\b|virtual reality/i],
  ['onlyfans', /onlyfans/i],
  ['milf', /milf|mature|stepmom|step-?mom|stepsis|step-?sis/i],
  ['pov', /\bpov\b/i],
  ['squirt', /squirt/i],
  ['feet', /feet|foot/i],
  ['compilation', /compilation|vol\.|\b\d+ hours\b/i],
];

const CATEGORY_LABELS = {
  anal: 'ANAL', pawg: 'PAWGS', interracial: 'INTERRACIAL', threesome: 'THREESOME',
  creampie: 'CREAMPIES', lesbian: 'LESBIAN', freakmob: 'FREAKMOB', vr: 'VR',
  onlyfans: 'ONLYFANS', milf: 'MILFS', pov: 'POV', squirt: 'SQUIRT', feet: 'FEET',
  compilation: 'COMPILATIONS',
};

// Performer names come from the catalog build (data/models.txt, one name per
// line) so the model grid follows the studio's own credits instead of a list
// baked in here.
function loadModelNames() {
  try {
    return fs
      .readFileSync(path.join(ROOT, 'data', 'models.txt'), 'utf8')
      .split(/\r?\n/)
      .slice(0, 500)
      .map((line) => line.split('|')[0].trim())
      .filter(Boolean);
  } catch {
    return [];
  }
}

const BUILTIN_MODELS = [
  'Mandy Muse', 'Payton Preslee', 'Tommy King', 'Jenna Sativa', 'Dee Williams',
  'Brandi Bae', 'Queen Rogue', 'Dredd', 'Mi Ha Doan', 'Frecklemonade',
  'Candice Dare', 'Dahlia Sky', 'Jessie Volt', 'Adira Allure', 'Zoey Monroe',
  'Jack Rippher', 'CurlyRican', 'Valentina Jewels', 'Prince Yahshua', 'Molly Jane',
  'Kendra Sinclaire', 'Layla Price', 'Mike Adriano', 'Vince Karter', 'Scott Nails',
];
const loadedModels = loadModelNames();
const MODELS_KNOWN = loadedModels.length ? loadedModels : BUILTIN_MODELS;

function parseDuration(text) {
  const parts = String(text).trim().split(':').map(Number);
  if (parts.some((n) => !Number.isFinite(n))) return 0;
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  return 0;
}

function slugify(text) {
  return String(text)
    .normalize('NFKD')
    .replace(/[^\x20-\x7e]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80) || 'scene';
}

// Display title: cut the trailing " - Mandy Muse" and tidy separators.
function cleanTitle(raw) {
  let t = String(raw).replace(/\s+/g, ' ').trim();
  t = t.replace(/\s*[-–—]\s*mandy muse\s*$/i, '').trim();
  t = t.replace(/^[\[\(]?(?:4k|hd|hq4k)[\]\)]?\s*[-–]?\s*/i, '');
  t = t.replace(/^mandy muse\s*[-–]\s*/i, '');
  t = t.replace(/[_]+/g, ' ').trim();
  if (!t) t = String(raw).trim();
  return t.replace(/\b\w/g, (c) => c.toUpperCase()).replace(/\bBbc\b/g, 'BBC').replace(/\bDp\b/g, 'DP').replace(/\bPov\b/g, 'POV').replace(/\bVr\b/g, 'VR').replace(/\b4k\b/gi, '4K');
}

// Olivia's rule: no compilations, no multi-scene DVDs/volumes/best-ofs in the
// catalogue — a scene is one scene. Anything that reads like a bundled release
// is dropped at the boundary.
const COMPILATION_RE = /compilation|\bcomp\b|best of|\bvol\.?\s*\d|\bvolume\b|collection|full movie|\bmovie\b|\bhours?\b|anthology|mashup|\bmix\b|#\s*\d+|scene\s*\d|tales\s*\d|\bcast\b|\bseries\b|\bpart\s*\d/i;

// Words that carry no identity between two titles of the same performer.
const TITLE_STOP = new Set([
  'mandy', 'muse', 'the', 'and', 'with', 'for', 'her', 'his', 'she', 'him', 'xxx',
  'hd', '4k', 'uhd', '1080p', '720p', 'video', 'porn', 'that', 'this', 'from', 'into',
  'her', 'hot', 'new', 'full', 'scene', 'mp4', 'com',
]);

function titleTokens(title) {
  return new Set(
    String(title).toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 2 && !TITLE_STOP.has(w))
  );
}

// Jaccard overlap on title tokens: catches the same scene reworded by another
// host ("One Tasty Booty in HD" vs "One Tasty Booty 4K").
function tokenOverlap(a, b) {
  if (!a.size || !b.size) return 0;
  let inter = 0;
  for (const t of a) if (b.has(t)) inter += 1;
  return inter / (a.size + b.size - inter);
}

function normalizeKey(title) {
  return String(title)
    .toLowerCase()
    .replace(/\b(4k|uhd|hd|1080p|720p|480p|60fps|remastered|digitally|full|movie|xxx|scene)\b/g, '')
    .replace(/[^a-z0-9]+/g, '');
}

function buildCatalogue() {
  const candidates = [];
  let loaded = 0;
  for (const { file, lead } of CATALOGUE_FILES) {
    let raw;
    try {
      raw = fs.readFileSync(file, 'utf8');
    } catch (err) {
      console.warn(`[catalogue] ${path.basename(file)} missing: ${err.message}`);
      continue;
    }
    loaded += 1;
    _readCatalogue(raw, lead, candidates);
  }
  if (!loaded) return { scenes: [], bySlug: new Map(), categories: [], models: [] };
  // Best-ranked source first, longest cut first inside a rank: the keeper of a
  // duplicate pair is always the better copy.
  candidates.sort((a, b) => a._rank - b._rank || b.dur - a.dur);
  const kept = [];
  for (const cand of candidates) {
    const dup = kept.some(
      (k) =>
        k._key === cand._key ||
        (Math.abs(k.dur - cand.dur) <= 3 && tokenOverlap(k._tokens, cand._tokens) >= 0.55)
    );
    if (!dup) kept.push(cand);
  }
  const scenes = _finishCatalogue(kept);
  return scenes;
}

function _readCatalogue(raw, lead, candidates) {
  for (const line of raw.split(/\r?\n/).slice(0, 5000)) {
    if (!line.trim() || line.startsWith('#')) continue;
    const parts = line.split('|');
    const [src, id, durText] = parts;
    const source = SOURCES[src];
    // PornTrex rows carry their canonical slug as a 4th field:
    // `pt|id|MM:SS|slug|Title`
    let slugHint = '';
    let titleRaw;
    if (parts.length >= 5 && src === 'pt') {
      slugHint = parts[3].trim();
      titleRaw = parts.slice(4).join('|').trim();
    } else {
      titleRaw = parts.slice(3).join('|').trim();
    }
    if (!source || src === 'hq' || !id || !durText || !titleRaw) continue;
    if (COMPILATION_RE.test(titleRaw)) continue; // no compilations
    const dur = parseDuration(durText);
    if (dur < MIN_SECONDS) continue; // full length only
    const fid = source.key === 'ep' ? (EP_FIDS.get(id) || '') : '';
    const title = cleanTitle(titleRaw);
    const key = normalizeKey(title);
    if (!key) continue;
    const cats = [];
    for (const [name, re] of CATEGORY_RULES) if (re.test(titleRaw)) cats.push(name);
    if (!cats.includes('freakmob')) cats.push('freakmob'); // lead catalogue is the studio's star
    const lowerTitle = titleRaw.toLowerCase();
    const pageSlug = slugHint || slugify(titleRaw);
    candidates.push({
      id,
      src: source.key,
      sourceName: source.name,
      _rank: source.rank,
      _key: key,
      _tokens: titleTokens(title),
      title,
      dur,
      cat: cats,
      studio: 'FreakMob Media',
      models: (lead ? [{ slug: slugify(lead), name: lead }] : []).concat(
        MODELS_KNOWN.filter((name) => name !== lead && lowerTitle.includes(name.toLowerCase()))
          .map((name) => ({ slug: slugify(name), name }))
      ),
      pageSlug,
      thumb: source.thumb(id, fid),
      page: source.page(id, pageSlug),
      embed: source.embed ? source.embed(id) : null,
    });
  }
}

function _finishCatalogue(kept) {
  const scenes = kept.slice();
  scenes.sort((a, b) => b.dur - a.dur);
  const bySlug = new Map();
  const used = new Set();
  for (const s of scenes) {
    let slug = slugify(s.title);
    if (used.has(slug)) slug = `${slug}-${s.id}`;
    if (used.has(slug)) slug = `${slug}-${s.src}`;
    used.add(slug);
    s.slug = slug;
    s.url = `/videos/${slug}`;
    s.durText = formatDur(s.dur);
    if (!s.models.length) s.models = [{ slug: 'freakmob', name: 'FreakMob Media' }];
    delete s._rank;
    delete s._key;
    delete s._tokens;
    bySlug.set(slug, s);
  }
  const counts = new Map();
  for (const s of scenes) for (const c of s.cat) counts.set(c, (counts.get(c) || 0) + 1);
  const categories = [...counts.entries()]
    .map(([key, count]) => ({ key, label: CATEGORY_LABELS[key] || key.toUpperCase(), count }))
    .sort((a, b) => b.count - a.count);
  const modelCounts = new Map();
  for (const s of scenes) {
    for (const model of s.models) {
      if (model.slug === 'freakmob') continue; // the studio tag is not a performer
      modelCounts.set(model.name, (modelCounts.get(model.name) || 0) + 1);
    }
  }
  const models = [...modelCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 40)
    .map(([name, count]) => ({ slug: slugify(name), name, count, lead: name === 'Mandy Muse' }));
  return { scenes, bySlug, categories, models };
}

function formatDur(sec) {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  const mm = String(m).padStart(2, '0');
  const ss = String(s).padStart(2, '0');
  return h ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

const catalogue = buildCatalogue();
console.log(`[catalogue] ${catalogue.scenes.length} full-length scenes loaded`);

function json(res, status, body) {
  const text = JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(text),
    'Cache-Control': 'no-store',
  });
  res.end(text);
}

function baseHeaders(referer) {
  return {
    'User-Agent': UA,
    Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
    'Accept-Language': 'en-US,en;q=0.9',
    Referer: referer,
    Origin: new URL(referer).origin,
  };
}

async function fetchText(url, referer) {
  const r = await fetch(url, {
    headers: baseHeaders(referer),
    redirect: 'follow',
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!r.ok) throw new Error(`upstream ${r.status} for ${url}`);
  const reader = r.body.getReader();
  const chunks = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > MAX_UPSTREAM_BYTES) {
      await reader.cancel();
      break; // watch pages are well under the cap; stop rather than buffer forever
    }
    chunks.push(Buffer.from(value));
  }
  return Buffer.concat(chunks).toString('utf8');
}

function isVideoUrl(u) {
  return /^https?:\/\//i.test(u) || u.startsWith('//');
}

function absolutise(u) {
  if (u.startsWith('//')) return `https:${u}`;
  return u;
}

// Pull the best progressive mp4 URL out of a watch page.
function extractKvsVideo(html) {
  const grab = (name) => {
    const re = new RegExp(`${name}\\s*:\\s*'([^']+)'`);
    const m = html.match(re);
    return m ? absolutise(m[1]) : null;
  };
  for (const name of ['video_alt_url3', 'video_alt_url2', 'video_alt_url', 'video_url']) {
    const u = grab(name);
    if (u && isVideoUrl(u)) return u;
  }
  return null;
}

function extractEpornerDload(html, id) {
  const re = /(https?:\/\/[^"'\s]*|\/dload\/)[^"'\s]*\/dload\/[A-Za-z0-9]+\/(\d+)\/(\d+)-(\d+)p\.mp4/g;
  const found = new Map();
  // simpler: match all /dload/ links and keep h264 per quality
  const linkRe = /(?:https?:\/\/(?:www\.)?eporner\.com)?(\/dload\/[A-Za-z0-9]+\/\d+\/\d+-\d+p)(-av1)?\.mp4/g;
  let m;
  while ((m = linkRe.exec(html))) {
    if (m[2]) continue; // skip av1 variant
    const q = Number(m[1].match(/\/(\d+)\/(\d+)-(\d+)p$/)[3]);
    if (!found.has(q)) found.set(q, `https://www.eporner.com${m[1]}.mp4`);
  }
  if (!found.size) {
    // JSON-LD fallback: /dload/{vid}/{q}/{fid}-{q}p.mp4 shape
    return null;
  }
  for (const q of [1080, 720, 480, 360, 240]) {
    if (found.has(q)) return found.get(q);
  }
  return [...found.values()][0] || null;
}

const resolveCache = new Map(); // slug -> { url, embed, at }

async function resolveScene(scene) {
  const cached = resolveCache.get(scene.slug);
  if (cached && Date.now() - cached.at < RESOLVE_TTL_MS) return cached;
  const source = SOURCES[scene.src];
  let url = null;
  let embed = scene.embed;
  try {
    if (scene.src === 'hq') {
      const html = await fetchText(source.page(scene.id, scene.pageSlug || slugify(scene.title)), source.referer);
      const m = html.match(/mydaddy\.cc\/video\/([a-f0-9]+)/i);
      if (m) embed = `https://mydaddy.cc/video/${m[1]}/`;
    } else if (scene.src === 'tv' || scene.src === 'hp') {
      // wrap-the-player hosts: the hooporn iframe on the watch page is the player
      const html = await fetchText(source.page(scene.id, scene.pageSlug || slugify(scene.title)), source.referer);
      const m = html.match(/<iframe[^>]+src="([^"]+)"/i);
      if (m) embed = absolutise(m[1]);
    } else if (scene.src === 'eh') {
      // EHPorn embeds FapHouse's fh.video player
      const html = await fetchText(source.page(scene.id, scene.pageSlug || slugify(scene.title)), source.referer);
      const m = html.match(/<iframe[^>]+src="([^"]*fh\.video\/embed[^"]*)"/i);
      if (m) embed = absolutise(m[1]);
    } else if (scene.src === 'pm') {
      // PornMedium serves its own mp4 straight off the watch page
      const html = await fetchText(source.page(scene.id, scene.pageSlug || slugify(scene.title)), source.referer);
      const m = html.match(/<video[^>]+src="([^"]+)"/i);
      if (m) url = absolutise(m[1]);
    } else {
      const html = await fetchText(source.page(scene.id, scene.pageSlug || slugify(scene.title)), source.referer);
      url = scene.src === 'ep' ? extractEpornerDload(html, scene.id) : extractKvsVideo(html);
      if (!url && scene.src !== 'ep' && scene.embed) {
        // KVS watch pages sometimes serve the site shell to non-browser
        // clients; the embed page carries the same flashvars and is lighter.
        try {
          const embedHtml = await fetchText(scene.embed, source.referer);
          url = extractKvsVideo(embedHtml);
        } catch (err2) {
          console.error(`[resolve-embed] ${scene.slug}: ${err2.message}`);
        }
      }
    }
  } catch (err) {
    console.error(`[resolve] ${scene.slug} (${scene.src}): ${err.message}`);
  }
  const entry = { url, embed, at: Date.now() };
  if (url || embed) resolveCache.set(scene.slug, entry);
  return entry;
}

// Follow the tube's redirect chain by hand so the Referer survives to the CDN.
async function followSigned(url, referer, range) {
  const headers = { 'User-Agent': UA, Referer: referer, Accept: '*/*' };
  if (range) headers.Range = range;
  let current = url;
  for (let hop = 0; hop < 4; hop++) {
    let r;
    try {
      r = await fetch(current, { headers, redirect: 'manual', signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
    } catch (err) {
      // Same-origin proxy form: if referer is set, retry once with a simple GET (some hops need it).
      r = await fetch(current, { headers, redirect: 'follow', signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
      return r;
    }
    if (r.status >= 300 && r.status < 400) {
      const loc = r.headers.get('location');
      if (!loc) return r;
      current = new URL(loc, current).href;
      continue;
    }
    return r;
  }
  return fetch(current, { headers, redirect: 'follow', signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
}

// Read-only probe used to debug a source from the phone: tells us exactly which
// step fails (page fetch, URL extraction, CDN hop) without shell access.
async function diagnose(scene) {
  const source = SOURCES[scene.src];
  const out = { slug: scene.slug, src: scene.src, page: source.page(scene.id, scene.pageSlug || slugify(scene.title)) };
  try {
    const t0 = Date.now();
    const r = await fetch(source.page(scene.id, scene.pageSlug || slugify(scene.title)), {
      headers: baseHeaders(source.referer),
      redirect: 'follow',
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    const html = await r.text();
    out.pageStatus = r.status;
    out.pageLen = html.length;
    out.pageMs = Date.now() - t0;
    out.hasFlash = /video_url|video_alt_url/.test(html);
    out.hasDload = /\/dload\//.test(html);
    out.title = (html.match(/<title[^>]*>([^<]*)<\/title>/i) || [])[1] || '';
    let url = null;
    if (scene.src === 'ep') url = extractEpornerDload(html, scene.id);
    else if (scene.src !== 'hq') url = extractKvsVideo(html);
    if (!url && scene.src !== 'ep' && scene.embed) {
      try {
        const eh = await fetch(source.embed(scene.id), { headers: baseHeaders(source.referer), redirect: 'follow', signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
        const eth = await eh.text();
        out.embedStatus = eh.status;
        out.embedLen = eth.length;
        url = extractKvsVideo(eth);
      } catch (err2) {
        out.embedError = err2 && err2.message ? err2.message : String(err2);
      }
    }
    out.extracted = url;
    if (url) {
      const trace = [];
      let cur = url;
      let last = null;
      for (let hop = 0; hop < 4; hop++) {
        const t1 = Date.now();
        const r2 = await fetch(cur, {
          headers: { 'User-Agent': UA, Referer: source.referer, Accept: '*/*', Range: 'bytes=0-1' },
          redirect: 'manual',
          signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
        });
        trace.push({
          hop, status: r2.status, ms: Date.now() - t1,
          location: r2.headers.get('location'),
          type: r2.headers.get('content-type'),
          range: r2.headers.get('content-range'),
          len: r2.headers.get('content-length'),
        });
        last = r2;
        if (r2.status >= 300 && r2.status < 400) {
          const loc = r2.headers.get('location');
          r2.body && r2.body.cancel().catch(() => {});
          if (!loc) break;
          cur = new URL(loc, cur).href;
          continue;
        }
        r2.body && r2.body.cancel().catch(() => {});
        break;
      }
      out.trace = trace;
      out.finalOk = !!(last && last.ok);
      // Open-ended range probe: this is the request a <video> makes.
      const t2 = Date.now();
      try {
        const r3 = await fetch(out.trace.length && trace[trace.length - 1].location ? new URL(trace[trace.length - 1].location, url).href : url, {
          headers: { 'User-Agent': UA, Referer: source.referer, Accept: '*/*', Range: 'bytes=0-' },
          redirect: 'follow',
          signal: AbortSignal.timeout(8000),
        });
        out.openRange = { status: r3.status, ms: Date.now() - t2, type: r3.headers.get('content-type'), range: r3.headers.get('content-range') };
        r3.body && r3.body.cancel().catch(() => {});
      } catch (err) {
        out.openRange = { error: err && err.message ? err.message : String(err), ms: Date.now() - t2 };
      }
    }
  } catch (err) {
    out.error = err && err.message ? err.message : String(err);
  }
  return out;
}

async function handleStream(req, res, scene, urlObj) {
  // A plain GET with no Range still gets bytes=0- so the CDN always answers
  // with a 206 range response (the no-Range path on some CDNs is flaky).
  const range = req.headers.range || 'bytes=0-';
  const entry = await resolveScene(scene);
  if (!entry.url) {
    return json(res, 200, {
      ok: false,
      slug: scene.slug,
      embed: entry.embed || null,
      page: scene.page,
      message: 'No direct stream; use the embedded player or source page.',
    });
  }
  let upstream;
  try {
    upstream = await followSigned(entry.url, SOURCES[scene.src].referer, range);
  } catch (err) {
    console.error(`[stream] ${scene.slug}: ${err.message}`);
    return json(res, 502, { ok: false, slug: scene.slug, embed: entry.embed || null, page: scene.page, error: err.message });
  }
  if (!upstream.ok || !upstream.body) {
    // Stale signed URL: drop it and surface the embed fallback.
    resolveCache.delete(scene.slug);
    return json(res, 502, { ok: false, slug: scene.slug, embed: entry.embed || null, page: scene.page, error: `upstream ${upstream.status}` });
  }
  // Some CDNs send two content-types joined ("video/mp4, application/octet-stream");
  // iOS video rejects that, so keep only the first one.
  const rawType = (upstream.headers.get('content-type') || 'video/mp4').split(',')[0].trim();
  const headers = {
    'Content-Type': rawType === 'application/octet-stream' ? 'video/mp4' : rawType,
    'Accept-Ranges': 'bytes',
    'Cache-Control': 'no-store',
  };
  const cr = upstream.headers.get('content-range');
  const cl = upstream.headers.get('content-length');
  if (cr) headers['Content-Range'] = cr;
  if (cl) headers['Content-Length'] = cl;
  res.writeHead(upstream.status === 206 ? 206 : upstream.status === 200 ? 200 : upstream.status, headers);
  if (req.method === 'HEAD') {
    upstream.body.cancel().catch(() => {});
    return res.end();
  }
  const nodeStream = Readable.fromWeb(upstream.body);
  nodeStream.on('error', () => res.destroy());
  res.on('close', () => nodeStream.destroy());
  nodeStream.pipe(res);
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};

function serveFile(res, baseDir, relPath) {
  const safe = path.normalize(relPath).replace(/^(\.\.[/\\])+/, '');
  const file = path.join(baseDir, safe);
  if (!file.startsWith(baseDir)) return false;
  let stat;
  try {
    stat = fs.statSync(file);
  } catch {
    return false;
  }
  if (!stat.isFile()) return false;
  const ext = path.extname(file).toLowerCase();
  res.writeHead(200, {
    'Content-Type': MIME[ext] || 'application/octet-stream',
    'Content-Length': stat.size,
    'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=3600',
  });
  fs.createReadStream(file).pipe(res);
  return true;
}

function sceneListView(s) {
  return {
    slug: s.slug, title: s.title, dur: s.dur, durText: s.durText,
    src: s.src, sourceName: s.sourceName, cat: s.cat, studio: s.studio,
    models: s.models, thumb: s.thumb, page: s.page, url: s.url,
  };
}

const server = http.createServer(async (req, res) => {
  try {
    await route(req, res);
  } catch (err) {
    console.error(`[http] ${req.method} ${req.url}: ${err && err.stack ? err.stack : err}`);
    if (!res.headersSent) json(res, 500, { error: 'server error' });
    else res.end();
  }
});

async function route(req, res) {
  const urlObj = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const pathname = decodeURIComponent(urlObj.pathname);

  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return json(res, 405, { error: 'method not allowed' });
  }

  if (pathname === '/api/scenes') {
    const q = (urlObj.searchParams.get('q') || '').toLowerCase().trim();
    const cat = urlObj.searchParams.get('cat') || '';
    let list = catalogue.scenes;
    if (cat) list = list.filter((s) => s.cat.includes(cat));
    if (q) list = list.filter((s) => s.title.toLowerCase().includes(q));
    return json(res, 200, {
      count: list.length,
      total: catalogue.scenes.length,
      categories: catalogue.categories,
      models: catalogue.models,
      scenes: list.map(sceneListView),
    });
  }

  const apiScene = pathname.match(/^\/api\/(scene|stream|embed|diag)\/([a-z0-9-]+)$/);
  if (apiScene) {
    const [, kind, slug] = apiScene;
    const scene = catalogue.bySlug.get(slug);
    if (!scene) return json(res, 404, { error: 'scene not found' });
    if (kind === 'diag') return json(res, 200, await diagnose(scene));
    if (kind === 'scene') {
      const similar = catalogue.scenes
        .filter((s) => s.slug !== scene.slug && s.cat.some((c) => scene.cat.includes(c)))
        .slice(0, 6)
        .map(sceneListView);
      return json(res, 200, { scene: { ...sceneListView(scene), embed: scene.embed }, similar });
    }
    if (kind === 'embed') {
      const entry = await resolveScene(scene);
      return json(res, 200, { embed: entry.embed || scene.embed || null, page: scene.page });
    }
    return handleStream(req, res, scene, urlObj);
  }

  if (pathname.startsWith('/assets/')) {
    if (serveFile(res, ASSETS_DIR, pathname.slice('/assets/'.length))) return;
    return json(res, 404, { error: 'not found' });
  }

  // Everything else is the SPA shell (client-side routes: /, /videos, /videos/:slug, ...).
  if (pathname !== '/' && serveFile(res, PUBLIC_DIR, pathname.slice(1))) return;
  if (serveFile(res, PUBLIC_DIR, 'index.html')) return;
  json(res, 404, { error: 'not built' });
}

server.listen(PORT, HOST, () => {
  console.log(`[freakmob] listening on ${HOST}:${PORT}`);
});

process.on('SIGTERM', () => {
  // Ordered teardown: stop accepting, then exit once sockets drain.
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 5000).unref();
});
