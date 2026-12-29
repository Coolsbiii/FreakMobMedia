(function () {
  'use strict';
  var $ = function (sel, el) { return (el || document).querySelector(sel); };
  var app = $('#app');

  var ICONS = {
    clock: '<svg viewBox="0 0 24 24"><path d="M12 2a10 10 0 100 20 10 10 0 000-20zm0 2a8 8 0 110 16 8 8 0 010-16zm-1 3v6l5 3 .8-1.6-3.8-2.2V7h-2z"/></svg>',
    eye: '<svg viewBox="0 0 24 24"><path d="M12 5C7 5 3 9 2 12c1 3 5 7 10 7s9-4 10-7c-1-3-5-7-10-7zm0 2c3.7 0 6.9 2.6 8 5-1.1 2.4-4.3 5-8 5s-6.9-2.6-8-5c1.1-2.4 4.3-5 8-5zm0 1.5a3.5 3.5 0 100 7 3.5 3.5 0 000-7z"/></svg>',
    thumb: '<svg viewBox="0 0 24 24"><path d="M2 10h4v11H2V10zm6 0l4-8 1.5.8c.4.2.6.6.5 1.1L13 9h6a2 2 0 012 2.2l-1 8A2 2 0 0118 21H8V10z"/></svg>',
    play: '<svg viewBox="0 0 24 24" width="14" height="14"><path d="M8 5v14l11-7z"/></svg>'
  };

  var state = {
    all: [],
    cats: [],
    models: [],
    loaded: false,
    page: 1,
    sort: 'longest',
    query: '',
    cat: ''
  };

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function initials(name) {
    var parts = String(name || '').trim().split(/\s+/);
    var out = '';
    for (var i = 0; i < parts.length && out.length < 2; i++) out += parts[i][0];
    return out.toUpperCase();
  }

  function qs(name) {
    return new URLSearchParams(location.search).get(name) || '';
  }

  function go(url) {
    history.pushState({}, '', url);
    state.page = 1;
    render();
    window.scrollTo(0, 0);
  }

  function heading(first, second, sub) {
    return '<h2 class="sec-title"><span class="first">' + esc(first) + '</span> <span class="second">' + esc(second) + '</span></h2>' +
      (sub ? '<p class="sec-sub">' + esc(sub) + '</p>' : '');
  }

  function bgStyle(url) {
    return url ? 'background-image:url(&quot;' + esc(url) + '&quot;)' : '';
  }

  function modelLine(s) {
    return (s.models || []).map(function (m) { return m.name; }).join(', ');
  }

  function cardHTML(s) {
    return '<article class="card">' +
      '<a class="thumb-wrap" href="/videos/' + encodeURIComponent(s.slug) + '" data-link aria-label="' + esc(s.title) + '">' +
        '<div class="thumb-fallback">' + esc(s.title) + '</div>' +
        '<div style="position:absolute;inset:0;background-size:cover;background-position:center;' + bgStyle(s.thumb) + '"></div>' +
        '<span class="full-badge">FULL</span>' +
        '<span class="dur-badge">' + esc(s.durText) + '</span>' +
      '</a>' +
      '<div class="scene-info">' +
        '<div class="si-text">' +
          '<a class="si-title" href="/videos/' + encodeURIComponent(s.slug) + '" data-link title="' + esc(s.title) + '">' + esc(s.title) + '</a>' +
          '<span class="si-models">' + esc(modelLine(s) || s.studio) + '</span>' +
        '</div>' +
        '<a class="price-pill" href="/videos/' + encodeURIComponent(s.slug) + '" data-link title="Play free full length">' +
          '<span class="pp-main">' + ICONS.play + '<span>FREE</span></span>' +
          '<span class="pp-caret">▾</span>' +
        '</a>' +
      '</div>' +
    '</article>';
  }

  function gridHTML(list) {
    if (!list.length) return '<p class="note center">No scenes found.</p>';
    return '<div class="grid">' + list.map(cardHTML).join('') + '</div>';
  }

  function paginationHTML(total, page, per) {
    var pages = Math.max(1, Math.ceil(total / per));
    if (pages <= 1) return '';
    var html = '<div class="pagination">';
    html += '<button data-pg="' + Math.max(1, page - 1) + '"' + (page === 1 ? ' disabled' : '') + '>‹</button>';
    for (var p = 1; p <= pages; p++) {
      if (pages > 9 && p > 2 && p < pages - 1 && Math.abs(p - page) > 1) {
        if (p === 3) html += '<button disabled>…</button>';
        continue;
      }
      html += '<button data-pg="' + p + '"' + (p === page ? ' class="active"' : '') + '>' + p + '</button>';
    }
    html += '<button data-pg="' + Math.min(pages, page + 1) + '"' + (page === pages ? ' disabled' : '') + '>›</button>';
    html += '</div>';
    return html;
  }

  function bindPagination() {
    Array.prototype.forEach.call(app.querySelectorAll('.pagination [data-pg]'), function (btn) {
      btn.addEventListener('click', function () {
        state.page = Number(btn.getAttribute('data-pg'));
        render();
        window.scrollTo({ top: 380, behavior: 'smooth' });
      });
    });
  }

  function sortList(list) {
    var arr = list.slice();
    if (state.sort === 'az') arr.sort(function (a, b) { return a.title.localeCompare(b.title); });
    else arr.sort(function (a, b) { return b.dur - a.dur; });
    return arr;
  }

  // ---------- views ----------

  function homeView() {
    var list = state.all;
    if (!list.length) return '<div class="container section"><p class="note center">Catalogue loading…</p></div>';
    var heroIdx = list.findIndex(function (s) {
      return s.thumb && s.dur <= 5400 && !/compilation/i.test(s.title);
    });
    if (heroIdx < 0) heroIdx = 0;
    var hero = list[heroIdx];
    var rest = list.filter(function (s) { return s !== hero; });
    var main = rest[0] || hero;
    var rail = rest.slice(1, 9);

    var heroHTML =
      '<section class="hero">' +
        '<div class="hero-media" style="' + bgStyle(hero.thumb) + '">' +
          '<img class="hero-logo" src="/assets/logo.png" alt="FreakMob Media">' +
        '</div>' +
        '<button class="hero-play" data-play="' + esc(hero.slug) + '" aria-label="Play featured"><img src="/assets/play-button.png" alt="Play"></button>' +
        '<div class="hero-grad"></div>' +
        '<div class="hero-info">' +
          '<span class="hero-chip">FEATURED</span>' +
          '<h1 class="hero-title">' + esc(hero.title) + '</h1>' +
          '<div class="hero-meta">' +
            '<span>' + ICONS.clock + esc(hero.durText) + '</span>' +
            '<span>' + ICONS.eye + esc(state.all.length) + ' scenes</span>' +
            '<span>' + ICONS.thumb + '100% FREE</span>' +
          '</div>' +
          '<div class="hero-model">' +
            '<span class="avatar">' + initials(modelLine(hero) || 'FM') + '</span>' +
            '<span class="name">' + esc(modelLine(hero) || hero.studio) + '</span>' +
          '</div>' +
          '<a class="btn-access" href="/videos/' + encodeURIComponent(hero.slug) + '" data-link>GET ACCESS »</a>' +
        '</div>' +
      '</section>';

    var featuredHTML =
      '<section class="featured-scenes-section"><div class="container">' +
        '<div class="featured-grid">' +
          '<a class="featured-main" href="/videos/' + encodeURIComponent(main.slug) + '" data-link>' +
            '<div class="fm-bg" style="' + bgStyle(main.thumb) + '"></div>' +
            '<div class="fm-grad"></div>' +
            '<span class="fm-tag">Featured · ' + esc(main.durText) + '</span>' +
            '<span class="fm-play">▶</span>' +
            '<span class="fm-title">' + esc(main.title) + '</span>' +
          '</a>' +
          '<div class="featured-side">' +
            rail.map(function (s, i) {
              var n = (i + 1 < 10 ? '0' : '') + (i + 1);
              return '<a class="fs-item" href="/videos/' + encodeURIComponent(s.slug) + '" data-link>' +
                '<div class="fs-bg" style="' + bgStyle(s.thumb) + '"></div>' +
                (s.thumb ? '' : '<div class="thumb-fallback">' + esc(s.title) + '</div>') +
                '<span class="fs-num">' + n + '</span>' +
                '<svg class="fs-play" viewBox="0 0 24 24"><path d="M8 5v14l11-7z" fill="#fff"/></svg>' +
                '<span class="fs-name">' + esc(s.title) + '</span>' +
              '</a>';
            }).join('') +
          '</div>' +
        '</div>' +
      '</div></section>';

    var latest = rest.slice(0, 24);
    var latestHTML =
      '<section class="section"><div class="container">' +
        heading('Latest', 'Updates', 'NEW HIGH QUALITY FULL-LENGTH VIDEOS') +
        gridHTML(latest) +
        '<div class="center" style="margin-top:22px"><a class="btn-ghost" href="/videos" data-link>VIEW ALL VIDEOS</a></div>' +
      '</div></section>';

    var modelsHTML =
      '<section class="section"><div class="container">' +
        heading('Top', 'Models', 'THE BEST PORNSTARS') +
        '<div class="model-grid">' +
          state.models.slice(0, 10).map(modelCardHTML).join('') +
        '</div>' +
        '<div class="center" style="margin-top:22px"><a class="btn-ghost" href="/models" data-link>VIEW ALL MODELS</a></div>' +
      '</div></section>';

    var cats = state.cats.slice(0, 5);
    var catsHTML =
      '<section class="section"><div class="container">' +
        heading('Featured', 'Categories', 'BEST PICK CATEGORIES') +
        '<div class="cat-grid">' + cats.map(catCardHTML).join('') + '</div>' +
        '<div class="center" style="margin-top:22px"><a class="btn-ghost" href="/categories" data-link>VIEW ALL CATEGORIES</a></div>' +
      '</div></section>';

    var join = '<div class="container"><div class="joinbar"><span>JOIN <span class="red">FREAKMOB</span> MEDIA NOW!</span></div></div>';

    return heroHTML + featuredHTML + latestHTML + join + modelsHTML + catsHTML + join;
  }

  function modelCardHTML(m) {
    var cover = '';
    if (m.lead && state.all.length) {
      var withThumb = state.all.filter(function (s) { return s.thumb; })[0];
      if (withThumb) cover = bgStyle(withThumb.thumb);
    }
    var href = '/models/' + encodeURIComponent(m.slug);
    return '<a class="model-card" href="' + href + '" data-link>' +
      '<div class="model-img" style="' + cover + '">' +
        '<span class="count">' + esc(m.count) + '</span>' +
        (cover ? '' : '<span class="initials">' + esc(initials(m.name)) + '</span>') +
      '</div>' +
      '<div class="model-name">' + esc(m.name) + '</div>' +
    '</a>';
  }

  function catCardHTML(c, wide) {
    var own = state.all.filter(function (s) { return s.cat[0] === c.key && s.thumb; })[0];
    var any = state.all.filter(function (s) { return s.cat.indexOf(c.key) !== -1 && s.thumb; })[0];
    var firstWithThumb = own || any;
    return '<a class="cat-card" href="/categories/' + encodeURIComponent(c.key) + '" data-link>' +
      '<div class="cat-img" style="' + bgStyle(firstWithThumb ? firstWithThumb.thumb : '') + '"></div>' +
      '<div class="cat-name">' + esc(c.label) + ' <span class="count">(' + esc(c.count) + ')</span></div>' +
    '</a>';
  }

  function videosView() {
    var q = state.query;
    var cat = state.cat;
    var list = state.all.filter(function (s) {
      if (cat && s.cat.indexOf(cat) === -1) return false;
      if (q && s.title.toLowerCase().indexOf(q.toLowerCase()) === -1) return false;
      return true;
    });
    list = sortList(list);
    var per = 24;
    var page = Math.min(Math.max(1, state.page), Math.max(1, Math.ceil(list.length / per)));
    var slice = list.slice((page - 1) * per, page * per);
    var catLabel = cat ? (state.cats.filter(function (c) { return c.key === cat; })[0] || {}).label || cat : '';
    var title = catLabel ? catLabel : (q ? '“' + q + '”' : 'ALL VIDEOS');
    var titleBlock;
    if (cat || q) {
      titleBlock = '<h1 class="page-title">' + esc(title) + '</h1>';
    } else {
      titleBlock = '<h2 class="sec-title" style="text-align:left"><span class="first">All</span> <span class="second">Videos</span></h2>';
    }
    var head = '<div class="container"><div class="list-head">' +
      '<div>' + titleBlock +
      '<p class="sec-sub" style="text-align:left;margin:4px 0 0">' + list.length + ' FULL-LENGTH SCENES · 30:00+ · FREE</p></div>' +
      '<div class="sort-row"><span class="sort-label">Sort by:</span>' +
        '<button class="pill-btn' + (state.sort === 'longest' ? ' active' : '') + '" data-sort="longest">LONGEST</button>' +
        '<button class="pill-btn' + (state.sort === 'az' ? ' active' : '') + '" data-sort="az">A–Z</button>' +
      '</div>' +
    '</div></div>';
    var body = '<div class="container section" style="padding-top:6px">' +
      gridHTML(slice) +
      paginationHTML(list.length, page, per) +
      '<div class="joinbar" style="margin-top:30px"><span>JOIN <span class="red">FREAKMOB</span> MEDIA NOW!</span></div>' +
    '</div>';
    return head + body;
  }

  function bindSortButtons() {
    Array.prototype.forEach.call(app.querySelectorAll('[data-sort]'), function (btn) {
      btn.addEventListener('click', function () {
        state.sort = btn.getAttribute('data-sort');
        state.page = 1;
        render();
      });
    });
  }

  function watchView(slug) {
    var scene = state.all.filter(function (s) { return s.slug === slug; })[0];
    if (!scene) {
      return '<div class="container section"><h1 class="page-title">SCENE NOT FOUND</h1>' +
        '<p><a class="btn-ghost" href="/videos" data-link>BACK TO VIDEOS</a></p></div>';
    }
    var html = '<div class="container watch-top">' +
      '<div class="player-shell" id="player-shell" data-slug="' + esc(scene.slug) + '">' +
        '<video id="player" controls playsinline preload="metadata" poster="' + esc(scene.thumb) + '" referrerpolicy="no-referrer" data-src="/api/stream/' + encodeURIComponent(scene.slug) + '"></video>' +
        '<div class="player-loading" id="player-loading">LOADING FULL-LENGTH STREAM…</div>' +
      '</div>' +
      '<h1 class="page-title" style="margin-top:14px">' + esc(scene.title) + '</h1>' +
      '<div class="watch-meta">' +
        '<span class="wm-tag">FULL LENGTH</span>' +
        '<span class="tm-dur">' + esc(scene.durText) + '</span>' +
        '<span>100% FREE</span>' +
        '<span>SOURCE · ' + esc(scene.sourceName) + '</span>' +
      '</div>' +
      '<p class="watch-source">Streaming full scene from <a href="' + esc(scene.page) + '" target="_blank" rel="noopener">' + esc(scene.sourceName) + '</a> — if the player fails, the mirror opens automatically.</p>' +
      '<h3 class="brandline">FREAKMOB MEDIA</h3>' +
      '<h4 class="starring">STARRING</h4>' +
      '<div class="star-row">' +
        (scene.models || []).map(function (m) {
          return '<span class="avatar" style="' + bgStyle(scene.thumb) + '">' + (scene.thumb ? '' : initials(m.name)) + '</span>' +
            '<a class="star-name" href="/models/' + encodeURIComponent(m.slug) + '" data-link>' + esc(m.name) + '</a>';
        }).join('') +
      '</div>' +
      '<div class="watch-actions"><button class="btn-red-wide" id="play-btn">▶ WATCH FULL SCENE FREE</button></div>' +
      '<div class="joinbar"><span>JOIN <span class="red">FREAKMOB</span> MEDIA NOW!</span></div>' +
      '<section class="section" id="similar-section">' +
        heading('Similar', 'Videos', 'YOU MIGHT ENJOY THESE VIDEOS') +
        '<div id="similar-grid" class="grid">' + gridHTML(pickSimilar(scene)).replace(/^<div class="grid">|<\/div>$/g, '') + '</div>' +
      '</section>' +
    '</div>';
    return html;
  }

  function pickSimilar(scene) {
    var pool = state.all.filter(function (s) { return s.slug !== scene.slug; });
    var scored = pool.map(function (s) {
      var score = 0;
      s.cat.forEach(function (c) { if (scene.cat.indexOf(c) !== -1) score += 1; });
      return { s: s, score: score };
    }).sort(function (a, b) { return b.score - a.score || b.s.dur - a.s.dur; });
    return scored.slice(0, 3).map(function (x) { return x.s; });
  }

  function initPlayer() {
    var shell = $('#player-shell');
    if (!shell) return;
    var video = $('#player');
    var loading = $('#player-loading');
    var slug = shell.getAttribute('data-slug');
    var started = false;
    var watchdog = null;

    function doneLoading() { loading.classList.add('hidden'); }

    function start() {
      if (started) return;
      started = true;
      loading.classList.remove('hidden');
      video.src = video.getAttribute('data-src');
      // Some sources answer the stream route with a descriptor instead of
      // bytes; if no frame is decoded in 9 s, swap to the mirror embed.
      watchdog = setTimeout(function () {
        if (video.readyState < 2) fallback(slug);
      }, 12000);
      var p = video.play();
      if (p && p.catch) p.catch(function () {});
      var b = $('#play-btn');
      if (b) b.disabled = true;
    }

    video.addEventListener('loadeddata', function () { clearTimeout(watchdog); doneLoading(); });
    video.addEventListener('playing', function () { clearTimeout(watchdog); doneLoading(); });
    video.addEventListener('canplay', function () { clearTimeout(watchdog); doneLoading(); });
    video.addEventListener('error', function () { clearTimeout(watchdog); fallback(slug); });

    var btn = $('#play-btn');
    if (btn) btn.addEventListener('click', function () { start(); window.scrollTo({ top: 0, behavior: 'smooth' }); });
  }

  function fallback(slug) {
    var shell = $('#player-shell');
    if (!shell || shell.getAttribute('data-fallback') === '1') return;
    var pb = $('#play-btn');
    if (pb) pb.disabled = true;
    var loading = $('#player-loading');
    if (loading) loading.textContent = 'OPENING MIRROR PLAYER…';
    fetch('/api/embed/' + encodeURIComponent(slug)).then(function (r) { return r.json(); }).then(function (data) {
      if (shell.getAttribute('data-fallback') === '1') return;
      shell.setAttribute('data-fallback', '1');
      if (loading) loading.classList.add('hidden');
      if (data && data.embed) {
        var iframe = document.createElement('iframe');
        iframe.src = data.embed;
        iframe.setAttribute('allowfullscreen', '');
        iframe.setAttribute('referrerpolicy', 'no-referrer');
        iframe.setAttribute('allow', 'autoplay; fullscreen; encrypted-media');
        var vid = $('#player');
        if (vid) vid.remove();
        shell.appendChild(iframe);
      } else {
        showMirrorLink(shell, data && data.page);
      }
    }).catch(function () {
      if (shell.getAttribute('data-fallback') === '1') return;
      shell.setAttribute('data-fallback', '1');
      showMirrorLink(shell, null);
    });
  }

  function showMirrorLink(shell, page) {
    if (!shell) return;
    var vid = $('#player');
    if (vid) vid.remove();
    var msg = document.createElement('div');
    msg.className = 'player-msg';
    msg.innerHTML = 'The proxy could not reach this source right now.<br>' +
      (page ? '<a href="' + esc(page) + '" target="_blank" rel="noopener">Watch the full scene on the source site ↗</a>' : '');
    shell.appendChild(msg);
  }

  function modelsView() {
    return '<div class="container section">' +
      heading('Top', 'Models', 'THE BEST PORNSTARS') +
      '<div class="model-grid">' + state.models.map(modelCardHTML).join('') + '</div>' +
      '<div class="joinbar"><span>JOIN <span class="red">FREAKMOB</span> MEDIA NOW!</span></div>' +
    '</div>';
  }

  function modelView(slug) {
    var model = state.models.filter(function (m) { return m.slug === slug; })[0];
    if (!model) return videosView();
    var name = model.name.toLowerCase();
    var list = sortList(state.all.filter(function (s) {
      return s.title.toLowerCase().indexOf(name) !== -1 || (s.models || []).some(function (m) { return m.slug === model.slug; });
    }));
    var per = 24;
    var page = Math.min(Math.max(1, state.page), Math.max(1, Math.ceil(list.length / per)));
    var slice = list.slice((page - 1) * per, page * per);
    var portrait = (state.all.filter(function (s) { return s.thumb; })[0] || {}).thumb || '';
    return '<div class="container">' +
      '<div class="model-hero">' +
        '<div class="model-portrait" style="' + bgStyle(portrait) + '">' + (portrait ? '' : '<span class="initials">' + esc(initials(model.name)) + '</span>') + '</div>' +
        '<div>' +
          '<div class="model-eyebrow"><span class="red">FREAKMOB</span> MODEL</div>' +
          '<h1 class="model-name-h1">' + esc(model.name) + '</h1>' +
          '<p class="model-stats">' + esc(list.length) + ' FULL-LENGTH VIDEOS · 30:00+ · FREE</p>' +
          '<p class="model-bio">Every full-length FreakMob Media scene featuring ' + esc(model.name) + ' the archive can source free — complete scenes only, 30 minutes and up.</p>' +
        '</div>' +
      '</div>' +
      '<section class="section">' +
        heading('Latest', 'Videos', esc(model.name).toUpperCase() + ' SCENES') +
        gridHTML(slice) +
        paginationHTML(list.length, page, per) +
      '</section>' +
      '<div class="joinbar"><span>JOIN <span class="red">FREAKMOB</span> MEDIA NOW!</span></div>' +
    '</div>';
  }

  function categoriesView() {
    return '<div class="container section">' +
      heading('All', 'Categories', 'VIDEO GROUPS AND TAGS') +
      '<div class="cat-grid wide">' + state.cats.map(catCardHTML).join('') + '</div>' +
      '<div class="joinbar"><span>JOIN <span class="red">FREAKMOB</span> MEDIA NOW!</span></div>' +
    '</div>';
  }

  // ---------- router ----------

  function render() {
    var path = decodeURIComponent(location.pathname);
    if (!state.loaded) {
      app.innerHTML = '<div class="container section"><p class="note center" style="padding:60px 0">LOADING FULL-LENGTH CATALOGUE…</p></div>';
      return;
    }
    var html;
    state.page = state.page || 1;

    if (path === '/' || path === '') {
      html = homeView();
    } else if (path === '/videos' || path === '/videos/') {
      state.query = qs('q');
      state.cat = qs('cat');
      html = videosView();
    } else if (path.indexOf('/videos/') === 0) {
      html = watchView(path.slice('/videos/'.length));
    } else if (path === '/models' || path === '/models/') {
      html = modelsView();
    } else if (path.indexOf('/models/') === 0) {
      html = modelView(path.slice('/models/'.length));
    } else if (path === '/categories' || path === '/categories/') {
      html = categoriesView();
    } else if (path.indexOf('/categories/') === 0) {
      state.cat = path.slice('/categories/'.length);
      state.query = '';
      html = videosView();
    } else {
      html = '<div class="container section"><h1 class="page-title">404</h1><p><a class="btn-ghost" href="/" data-link>HOME</a></p></div>';
    }
    app.innerHTML = html;

    bindPagination();
    bindSortButtons();
    if (path.indexOf('/videos/') === 0 && path.indexOf('/videos') === 0) initPlayer();
    var share = $('#share-btn');
    if (share) {
      share.addEventListener('click', function () {
        if (navigator.share) navigator.share({ title: 'FreakMob Media — full length, free', url: location.href }).catch(function () {});
        if (navigator.clipboard) navigator.clipboard.writeText(location.href).catch(function () {});
      });
    }
    markActiveNav(path);
    setTitle(path);
  }

  function setTitle(path) {
    var base = 'FreakMob Media — Every Scene. Full Length. Free.';
    var title = base;
    if (path.indexOf('/videos/') === 0) {
      var slug = path.slice('/videos/'.length);
      var scene = state.all.filter(function (s) { return s.slug === slug; })[0];
      if (scene) title = scene.title + ' (' + scene.durText + ') — FreakMob Media';
    } else if (path.indexOf('/models/') === 0) {
      var m = state.models.filter(function (x) { return x.slug === path.slice('/models/'.length); })[0];
      if (m) title = m.name + ' — FreakMob Media';
    } else if (path.indexOf('/categories/') === 0) {
      title = path.slice('/categories/'.length).toUpperCase() + ' — FreakMob Media';
    } else if (path.indexOf('/videos') === 0) {
      title = 'All Videos — FreakMob Media';
    } else if (path.indexOf('/models') === 0) {
      title = 'Top Models — FreakMob Media';
    } else if (path.indexOf('/categories') === 0) {
      title = 'All Categories — FreakMob Media';
    }
    document.title = title;
  }

  function markActiveNav(path) {
    Array.prototype.forEach.call(document.querySelectorAll('.mainnav a'), function (a) {
      var href = a.getAttribute('href');
      var on = href === '/' ? path === '/' : path.indexOf(href) === 0;
      a.classList.toggle('active', on);
    });
  }

  document.addEventListener('click', function (e) {
    var a = e.target.closest ? e.target.closest('a[data-link]') : null;
    if (!a) return;
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button === 1) return;
    e.preventDefault();
    go(a.getAttribute('href'));
  });

  document.addEventListener('click', function (e) {
    var play = e.target.closest ? e.target.closest('[data-play]') : null;
    if (!play) return;
    go('/videos/' + encodeURIComponent(play.getAttribute('data-play')));
  });

  window.addEventListener('popstate', function () { state.page = 1; render(); });

  var searchForm = $('#searchbox');
  if (searchForm) {
    searchForm.addEventListener('submit', function (e) {
      e.preventDefault();
      var q = ($('#searchinput').value || '').trim();
      go('/videos' + (q ? '?q=' + encodeURIComponent(q) : ''));
    });
  }

  var promoClose = $('#promo-close');
  if (promoClose) {
    promoClose.addEventListener('click', function () {
      $('#promo').classList.add('hidden');
      document.body.classList.add('promo-off');
    });
  }

  var navToggle = $('#nav-toggle');
  if (navToggle) {
    navToggle.addEventListener('click', function () { $('#mainnav').classList.toggle('open'); });
  }

  // age gate: one tap per browser, kept in localStorage
  var gate = $('#gate');
  function initGate() {
    var ok = false;
    try { ok = localStorage.getItem('fm_age_ok') === '1'; } catch (err) { ok = false; }
    if (ok) return;
    gate.classList.remove('hidden');
    $('#gate-enter').addEventListener('click', function () {
      try { localStorage.setItem('fm_age_ok', '1'); } catch (err) {}
      gate.classList.add('hidden');
    });
  }

  function boot() {
    initGate();
    fetch('/api/scenes').then(function (r) { return r.json(); }).then(function (data) {
      state.all = data.scenes || [];
      state.cats = data.categories || [];
      state.models = data.models || [];
      state.loaded = true;
      render();
    }).catch(function (err) {
      app.innerHTML = '<div class="container section"><p class="note center">Could not load the catalogue: ' + esc(err.message) + '</p></div>';
    });
    render();
  }

  boot();
})();
