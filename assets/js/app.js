/* FreakMob Media archive — hash-routed zero-build app over data/scenes.json.
   Every scene carries the studio's runtime and one or more free full-length
   players (host embed URLs); nothing renders a scene below 30 minutes because
   the catalog build drops it. No dependencies, no build step. */
(() => {
  'use strict';

  const PAGE = 24;
  const FULL_LENGTH_S = 30 * 60;
  const CATEGORY_WORDS = [
    ['creampie', /cream/i], ['threesome', /threesome|two big dicks|two dicks|\bvs\b|3some/i],
    ['big ass', /butt|booty|\bass\b|pawg|cheeks/i], ['feet', /feet|foot/i],
    ['blowjob', /suck|toppy|top\b|throat|swallow/i], ['tryouts', /tryout/i],
    ['milf', /milf|mommy|mami|gilf/i], ['latina', /latina|latino|latinas|colombian|morelli|maya lynn/i],
    ['anal', /anal/i], ['interracial', /bbc|black/i],
  ];

  const state = { scenes: [], models: [], byId: new Map(), modelsBySlug: new Map() };

  /* ---------- boot ---------- */
  async function boot() {
    bindChrome();
    showGateOnce();
    try {
      const res = await fetch('data/scenes.json', { cache: 'no-cache' });
      if (!res.ok) throw new Error('data/scenes.json missing (' + res.status + ')');
      const data = await res.json();
      state.scenes = data.scenes || [];
      state.models = data.models || [];
      state.scenes.forEach((s) => { state.byId.set(s.id, s); s.tags = tagsOf(s); });
      state.models.forEach((m) => state.modelsBySlug.set(m.slug, m));
    } catch (err) {
      document.getElementById('app').innerHTML =
        '<p class="empty">The catalog has not been built yet — run the catalog workflow, then reload.<br>' + esc(err.message) + '</p>';
      return;
    }
    window.addEventListener('hashchange', render);
    render();
  }

  function bindChrome() {
    document.getElementById('burger').addEventListener('click', () => {
      document.getElementById('nav').classList.toggle('open');
    });
    document.getElementById('promoClose').addEventListener('click', () => {
      document.getElementById('promo').hidden = true;
    });
    document.getElementById('searchForm').addEventListener('submit', (ev) => {
      ev.preventDefault();
      const q = document.getElementById('searchInput').value.trim();
      if (q) location.hash = '#/search/' + encodeURIComponent(q);
    });
  }

  function showGateOnce() {
    const gate = document.getElementById('gate');
    if (localStorage.getItem('fm_age') === 'ok') return;
    gate.hidden = false;
    document.getElementById('gateEnter').addEventListener('click', () => {
      localStorage.setItem('fm_age', 'ok');
      gate.hidden = true;
    });
  }

  /* ---------- routing ---------- */
  function render() {
    const parts = (location.hash.replace(/^#\/?/, '') || '').split('/').filter(Boolean);
    const app = document.getElementById('app');
    window.scrollTo(0, 0);
    const route = parts[0] || '';
    if (route === '') return app.replaceChildren(homeView());
    if (route === 'videos') return app.replaceChildren(videosView(parseInt(parts[1] || '1', 10)));
    if (route === 'v') return app.replaceChildren(sceneView(parts[1]));
    if (route === 'models') return app.replaceChildren(modelsView());
    if (route === 'm') return app.replaceChildren(modelView(parts[1]));
    if (route === 'categories') return app.replaceChildren(categoriesView());
    if (route === 'c') return app.replaceChildren(categoryView(decodeURIComponent(parts[1] || '')));
    if (route === 'tryouts') return app.replaceChildren(categoryView('tryouts'));
    if (route === 'search') return app.replaceChildren(searchView(decodeURIComponent(parts[1] || '')));
    return app.replaceChildren(homeView());
  }

  /* ---------- views ---------- */
  function homeView() {
    const frag = document.createDocumentFragment();
    const latest = state.scenes.slice().sort(byDate);
    if (!latest.length) {
      frag.appendChild(node('<p class="empty">No full-length scenes matched yet.</p>'));
      return frag;
    }
    frag.appendChild(hero(latest[0], latest.slice(0, 8)));
    frag.appendChild(section('LATEST', 'UPDATES', 'NEW HIGH QUALITY VIDEOS', grid(latest.slice(0, 16))));
    frag.appendChild(viewAll('videos'));
    frag.appendChild(section('TOP', 'MODELS', 'THE BEST PORNSTARS', modelGrid(state.models.slice(0, 10))));
    frag.appendChild(viewAll('models'));
    frag.appendChild(section('FEATURED', 'CATEGORIES', 'BEST PICK CATEGORIES', categoryTiles()));
    frag.appendChild(viewAll('categories'));
    return frag;
  }

  function hero(main, featured) {
    const wrap = node('<section class="hero"></section>');
    wrap.appendChild(node(
      `<a class="hero-media thumb" href="#/v/${esc(main.id)}" style="${artStyle(main)}" aria-label="${esc(main.title)}"></a>`));
    wrap.appendChild(node(
      `<div class="hero-copy">
        <div class="kicker">FEATURED</div>
        <h1>${esc(main.title)}</h1>
        <div class="hero-stats"><span>${fmtDur(main.dur)}</span><span>${main.sources.length} free source${main.sources.length > 1 ? 's' : ''}</span><span>FULL LENGTH</span></div>
        <div class="hero-actions"><a class="btn-red" href="#/v/${esc(main.id)}">PLAY FULL SCENE</a></div>
      </div>`));
    const list = node('<div class="featured-list"></div>');
    featured.forEach((scene, i) => {
      list.appendChild(node(
        `<a href="#/v/${esc(scene.id)}"><span>${String(i + 1).padStart(2, '0')}</span>${esc(scene.title)}</a>`));
    });
    wrap.appendChild(list);
    return wrap;
  }

  function videosView(pageNumber) {
    const frag = document.createDocumentFragment();
    frag.appendChild(band('ALL', 'VIDEOS', 'HIGH QUALITY VIDEOS'));
    const controls = node('<div class="controls"></div>');
    controls.appendChild(node('<span>SORT BY:</span>'));
    const sorts = [['DATE', byDate], ['LONGEST', (a, b) => b.dur - a.dur], ['A–Z', (a, b) => a.title.localeCompare(b.title)]];
    const sortKey = sessionStorage.getItem('fm_sort') || 'DATE';
    const sorted = state.scenes.slice().sort(sorts.find((s) => s[0] === sortKey)[1]);
    sorts.forEach(([label]) => {
      const btn = node(`<button class="pill${label === sortKey ? ' on' : ''}">${label}</button>`);
      btn.addEventListener('click', () => { sessionStorage.setItem('fm_sort', label); render(); });
      controls.appendChild(btn);
    });
    frag.appendChild(controls);
    frag.appendChild(paginate(sorted, pageNumber, grid));
    return frag;
  }

  function sceneView(id) {
    const scene = state.byId.get(id);
    if (!scene) return node('<p class="empty">Scene not found.</p>');
    bumpViews(id);
    const frag = document.createDocumentFragment();
    const direct = scene.sources.filter((s) => s.direct);
    const active = direct[0] || scene.sources[0];
    const wrap = node('<div class="scene"></div>');
    wrap.appendChild(node(`<div class="kicker">FREAKMOB MEDIA</div>`));
    const player = node('<div class="player"></div>');
    const frame = document.createElement('iframe');
    frame.src = active.embed;
    frame.allowFullscreen = true;
    frame.setAttribute('allow', 'autoplay; fullscreen; encrypted-media');
    frame.setAttribute('referrerpolicy', 'origin');
    frame.loading = 'lazy';
    player.appendChild(frame);
    wrap.appendChild(player);
    wrap.appendChild(node(`<h1>${esc(scene.title)}</h1>`));
    wrap.appendChild(node(
      `<div class="stats"><span>${fmtDur(scene.dur)}</span><span>${viewsOf(id)} VIEWS</span><span>100% RATINGS</span><span>FULL LENGTH</span></div>`));
    wrap.appendChild(starring(scene));
    wrap.appendChild(services(scene, active, direct));
    wrap.appendChild(node('<div class="watch"><a class="btn-red" target="_blank" rel="noopener" href="'
      + esc(active.page) + '">OPEN ON ' + esc(active.host.toUpperCase()) + '</a></div>'));
    wrap.appendChild(tagsRow(scene));
    wrap.appendChild(similarSection(scene));
    frag.appendChild(wrap);
    return frag;
  }

  function services(scene, active, direct) {
    const box = node(`<div class="sources"><h3>PLAY FULL SCENE — FREE SOURCES</h3></div>`);
    if (!direct.length) {
      box.appendChild(node('<p class="note">This host has no embed route; the player above loads its page. If it stays blank, use the button under it.</p>'));
    }
    const row = node('<div class="source-btns"></div>');
    const list = direct.length ? direct : scene.sources;
    list.forEach((src) => {
      const btn = node(`<button class="${src === active ? 'on' : ''}">${esc(src.host)}${src.dur ? ' · ' + fmtDur(src.dur) : ''}</button>`);
      btn.addEventListener('click', () => {
        const player = document.querySelector('.player');
        if (!player) return;
        player.replaceChildren();
        const frame = document.createElement('iframe');
        frame.src = src.embed;
        frame.allowFullscreen = true;
        frame.setAttribute('allow', 'autoplay; fullscreen; encrypted-media');
        frame.setAttribute('referrerpolicy', 'origin');
        player.appendChild(frame);
        row.querySelectorAll('button').forEach((b) => b.classList.remove('on'));
        btn.classList.add('on');
        const open = document.querySelector('.watch a');
        if (open) { open.href = src.page; open.textContent = 'OPEN ON ' + src.host.toUpperCase(); }
      });
      row.appendChild(btn);
    });
    box.appendChild(row);
    return box;
  }

  function starring(scene) {
    const box = node('<div class="starring"><h3>STARRING</h3></div>');
    scene.models.forEach((slug, i) => {
      const name = scene.modelNames[i] || slug.replace(/-/g, ' ');
      box.appendChild(node(
        `<a class="person" href="#/m/${esc(slug)}"><span class="dot">${esc(initials(name))}</span>${esc(name)}</a>`));
    });
    return box;
  }

  function tagsRow(scene) {
    const box = node('<div class="tags"></div>');
    scene.tags.forEach((tag) => box.appendChild(node(`<a class="tag" href="#/c/${encodeURIComponent(tag)}">${esc(tag)}</a>`)));
    return box;
  }

  function similarSection(scene) {
    const box = node('<section></section>');
    box.appendChild(band('SIMILAR', 'VIDEOS', 'YOU MIGHT ENJOY THESE VIDEOS'));
    const picks = state.scenes.filter((other) => other.id !== scene.id
      && (other.models.some((m) => scene.models.includes(m)) || other.tags.some((t) => scene.tags.includes(t)))).slice(0, 8);
    box.appendChild(grid(picks.length ? picks : state.scenes.slice(0, 8)));
    return box;
  }

  function modelsView() {
    const frag = document.createDocumentFragment();
    frag.appendChild(band('TOP', 'MODELS', 'THE BEST PORNSTARS'));
    const alpha = node('<div class="alpha"></div>');
    const letters = ['ALL', ...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('')];
    let chosen = sessionStorage.getItem('fm_alpha') || 'ALL';
    letters.forEach((letter) => {
      const btn = node(`<button class="${letter === chosen ? 'on' : ''}">${letter}</button>`);
      btn.addEventListener('click', () => { sessionStorage.setItem('fm_alpha', letter); render(); });
      alpha.appendChild(btn);
    });
    frag.appendChild(alpha);
    const list = state.models.filter((m) => chosen === 'ALL' || m.name.toUpperCase().startsWith(chosen));
    const wrap = node('<div class="grid"></div>');
    list.forEach((m) => wrap.appendChild(modelCard(m)));
    frag.appendChild(list.length ? wrap : node('<p class="empty">No models for that letter.</p>'));
    return frag;
  }

  function modelView(slug) {
    const model = state.modelsBySlug.get(slug);
    const name = model ? model.name : (slug || '').replace(/-/g, ' ');
    const frag = document.createDocumentFragment();
    frag.appendChild(band(esc(name.split(' ')[0] || ''), esc(name.split(' ').slice(1).join(' ') || 'videos'), 'ALL FULL-LENGTH SCENES'));
    const list = state.scenes.filter((s) => s.models.includes(slug));
    frag.appendChild(list.length ? grid(list) : node('<p class="empty">No listed scenes for this model.</p>'));
    return frag;
  }

  function categoriesView() {
    const frag = document.createDocumentFragment();
    frag.appendChild(band('ALL', 'CATEGORIES', 'VIDEO GROUPS AND TAGS'));
    frag.appendChild(categoryTiles());
    return frag;
  }

  function categoryView(tag) {
    const frag = document.createDocumentFragment();
    frag.appendChild(band(esc(tag.toUpperCase()), '', 'FULL-LENGTH SCENES'));
    const list = state.scenes.filter((s) => s.tags.includes(tag));
    frag.appendChild(list.length ? grid(list) : node('<p class="empty">Nothing in this category yet.</p>'));
    return frag;
  }

  function searchView(query) {
    const frag = document.createDocumentFragment();
    const words = normalise(query).split(' ').filter(Boolean);
    const hits = state.scenes.filter((s) => {
      const hay = normalise(s.title + ' ' + s.modelNames.join(' '));
      return words.every((w) => hay.includes(w));
    });
    frag.appendChild(band('SEARCH', '', esc(query)));
    frag.appendChild(hits.length ? grid(hits) : node('<p class="empty">No full-length scenes match.</p>'));
    return frag;
  }

  /* ---------- building blocks ---------- */
  function grid(scenes) {
    const wrap = node('<div class="grid"></div>');
    scenes.forEach((scene) => wrap.appendChild(card(scene)));
    return wrap;
  }

  function card(scene) {
    const names = scene.modelNames.join(', ');
    return node(
      `<article class="card">
        <a class="thumb${scene.art ? '' : ' noart'}" href="#/v/${esc(scene.id)}" style="${artStyle(scene)}">
          <span class="full">FULL LENGTH</span><span class="dur">${fmtDur(scene.dur)}</span><span class="wm">FREAKMOB MEDIA</span>
        </a>
        <div class="meta">
          <a class="title" href="#/v/${esc(scene.id)}">${esc(scene.title)}</a>
          <div class="models">${esc(names)}</div>
        </div>
      </article>`);
  }

  function modelGrid(models) {
    const wrap = node('<div class="grid"></div>');
    models.forEach((m) => wrap.appendChild(modelCard(m)));
    return wrap;
  }

  function modelCard(model) {
    return node(
      `<a class="model-card" href="#/m/${esc(model.slug)}">
        <div class="pic">${esc(initials(model.name))}</div>
        <div class="name">${esc(model.name)}</div>
        <div class="count">${model.count} SCENE${model.count === 1 ? '' : 'S'}</div>
      </a>`);
  }

  function categoryTiles() {
    const counts = new Map();
    state.scenes.forEach((s) => s.tags.forEach((t) => counts.set(t, (counts.get(t) || 0) + 1)));
    const wrap = node('<div class="cat-grid"></div>');
    [...counts.entries()].sort((a, b) => b[1] - a[1]).forEach(([tag, count]) => {
      wrap.appendChild(node(
        `<a class="cat-tile" href="#/c/${encodeURIComponent(tag)}">${esc(tag.toUpperCase())}<small>(${count})</small></a>`));
    });
    return wrap;
  }

  function band(first, second, sub) {
    return node(
      `<div class="band" style="margin-top:0"><h2>${first} <span class="red">${second}</span></h2>${sub ? `<p>${sub}</p>` : ''}</div>`);
  }

  function section(first, second, sub, body) {
    const wrap = node('<section></section>');
    wrap.appendChild(band(first, second, sub));
    wrap.appendChild(body);
    return wrap;
  }

  function viewAll(target) {
    const label = target === 'categories' ? 'VIEW ALL CATEGORIES' : target === 'models' ? 'VIEW ALL MODELS' : 'VIEW ALL VIDEOS';
    return node(`<p style="text-align:center"><a class="btn-red" href="#/${target}">${label}</a></p>`);
  }

  function paginate(list, pageNumber, renderFn) {
    const frag = document.createDocumentFragment();
    const pages = Math.max(1, Math.ceil(list.length / PAGE));
    const current = Math.min(Math.max(1, pageNumber || 1), pages);
    frag.appendChild(renderFn(list.slice((current - 1) * PAGE, current * PAGE)));
    if (pages === 1) return frag;
    const pager = node('<nav class="pager"></nav>');
    for (let p = 1; p <= pages; p += 1) {
      const btn = node(`<button class="${p === current ? 'on' : ''}">${p}</button>`);
      btn.addEventListener('click', () => { location.hash = '#/videos/' + p; });
      pager.appendChild(btn);
    }
    frag.appendChild(pager);
    return frag;
  }

  /* ---------- small helpers ---------- */
  function tagsOf(scene) {
    const hay = scene.title + ' ' + scene.modelNames.join(' ');
    const tags = CATEGORY_WORDS.filter(([, re]) => re.test(hay)).map(([tag]) => tag);
    return tags.length ? tags : ['interracial'];
  }

  function byDate(a, b) { return (b.date || '').localeCompare(a.date || ''); }

  function artStyle(scene) {
    if (!scene.art) return '';
    return `background-image:url('${esc(scene.art)}')`;
  }

  function fmtDur(seconds) {
    const total = Math.max(0, Math.floor(seconds || 0));
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    return h ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${m}:${String(s).padStart(2, '0')}`;
  }

  function normalise(text) {
    return (text || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
  }

  function initials(name) {
    return (name || '?').split(/\s+/).slice(0, 2).map((part) => part[0] || '').join('').toUpperCase();
  }

  function viewsOf(id) {
    const views = readViews();
    return (views[id] || 0) + 1200 + hashInt(id);
  }

  function bumpViews(id) {
    const views = readViews();
    views[id] = (views[id] || 0) + 1;
    localStorage.setItem('fm_views', JSON.stringify(views));
  }

  function readViews() {
    try { return JSON.parse(localStorage.getItem('fm_views')) || {}; } catch (err) { return {}; }
  }

  function hashInt(text) {
    let n = 0;
    for (let i = 0; i < text.length; i += 1) n = (n * 31 + text.charCodeAt(i)) % 9973;
    return n;
  }

  function esc(text) {
    return String(text == null ? '' : text).replace(/[&<>"']/g, (ch) => (
      { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  }

  function node(html) {
    const tpl = document.createElement('template');
    tpl.innerHTML = html.trim();
    return tpl.content.firstElementChild;
  }

  boot();
})();
