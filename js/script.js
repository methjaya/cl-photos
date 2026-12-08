(function(){
  var SUPABASE_URL = 'https://xqydsvvxkxlghdselpwv.supabase.co';
  var SUPABASE_ANON_KEY = 'sb_publishable_be8IFxooMXmMyNES0tPeMw_aeoeWbno';
  var BUCKET = 'cl-photos';

  var SEED_ALBUMS = Array.isArray(window.ALBUMS) ? window.ALBUMS : [];
  var ALBUMS = [];
  var ALL = [];
  var sbClient = null;
  var currentUser = null;

  /* Safe storage + no-op lock so Supabase Auth works on file://, localhost, and live web */
  var memStore = {};
  var safeStorage = {
    getItem: function(k){
      try { return window.localStorage.getItem(k); } catch(e) { return Object.prototype.hasOwnProperty.call(memStore, k) ? memStore[k] : null; }
    },
    setItem: function(k, v){
      try { window.localStorage.setItem(k, v); } catch(e) { memStore[k] = String(v); }
    },
    removeItem: function(k){
      try { window.localStorage.removeItem(k); } catch(e) { delete memStore[k]; }
    }
  };

  function getSupabaseClient(){
    if (sbClient) return sbClient;
    if (window.supabase && typeof window.supabase.createClient === 'function') {
      try {
        sbClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
          auth: {
            storage: safeStorage,
            persistSession: true,
            autoRefreshToken: true,
            detectSessionInUrl: false,
            lock: function(_name, _acquireTimeout, fn){ return fn(); }
          }
        });
      } catch (e) {
        console.warn('Supabase init failed:', e);
      }
    }
    return sbClient;
  }
  getSupabaseClient();

  function isAdmin(){ return !!(getSupabaseClient() && currentUser); }
  function pad(n){ return (n < 10 ? '0' : '') + n; }
  function $(s){ return document.querySelector(s); }

  function formatDateParts(isoDate){
    var parts = String(isoDate).split('-');
    var months = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
    var y = parts[0] || '2026';
    var mIdx = Math.max(0, Math.min(11, (parseInt(parts[1], 10) || 1) - 1));
    var d = pad(parseInt(parts[2], 10) || 1);
    return {
      short: d + ' ' + months[mIdx],
      date: d + ' ' + months[mIdx] + ' ' + y
    };
  }

  function buildSeedMap(){
    var map = {};
    var orderKeys = [];
    SEED_ALBUMS.forEach(function(a){
      var copy = {
        key: a.key,
        short: a.short,
        date: a.date,
        title: a.title,
        list: []
      };
      (a.photos || []).forEach(function(p, k){
        var id = 'p' + pad(p[0]), ratio = p[1] / p[2], ext = p[3] || 'jpg';
        copy.list.push({
          i: k, id: id, n: p[0], w: p[1], h: p[2], album: copy, key: a.key + '/' + id,
          tall: p[2] > p[1], tall3: ratio < 0.55,
          img: 'img/' + a.key + '/' + id + '.' + ext,
          thumb: 'thumb/' + a.key + '/' + id + '.jpg',
          remote: false,
          hidden: false
        });
      });
      map[a.key] = copy;
      orderKeys.push(a.key);
    });
    return { map: map, orderKeys: orderKeys };
  }

  function rebuildData(remoteAlbums, remotePhotos){
    var seed = buildSeedMap();
    var map = seed.map;
    var orderKeys = seed.orderKeys;

    (remoteAlbums || []).forEach(function(ra){
      if (!ra || !ra.key) return;
      if (!map[ra.key]){
        map[ra.key] = {
          key: ra.key,
          short: ra.short,
          date: ra.date,
          title: ra.title,
          list: []
        };
        orderKeys.push(ra.key);
      } else {
        map[ra.key].title = ra.title || map[ra.key].title;
        map[ra.key].short = ra.short || map[ra.key].short;
        map[ra.key].date = ra.date || map[ra.key].date;
      }
    });

    (remotePhotos || []).forEach(function(rp){
      if (!rp || !rp.album_key) return;
      var alb = map[rp.album_key];
      if (!alb){
        var fmt = formatDateParts(rp.album_key);
        alb = { key: rp.album_key, short: fmt.short, date: fmt.date, title: 'Randoms', list: [] };
        map[rp.album_key] = alb;
        orderKeys.push(rp.album_key);
      }
      var id = 'p' + pad(rp.num);
      var ratio = (rp.w || 1200) / (rp.h || 800);
      alb.list.push({
        i: alb.list.length,
        id: id,
        dbId: rp.id,
        n: rp.num,
        w: rp.w || 1200,
        h: rp.h || 800,
        album: alb,
        key: rp.album_key + '/' + id + '-' + String(rp.id).slice(0, 6),
        tall: (rp.h || 800) > (rp.w || 1200),
        tall3: ratio < 0.55,
        img: rp.img_url,
        thumb: rp.thumb_url || rp.img_url,
        remote: true,
        hidden: rp.hidden === true
      });
    });

    /* Sort newest date key first so index 0 is always the Latest day */
    orderKeys.sort(function(a, b){ return String(b).localeCompare(String(a)); });
    var nextAlbums = [];
    var nextAll = [];

    orderKeys.forEach(function(k){
      var alb = map[k];
      if (!alb) return;
      alb.list.sort(function(x, y){ return x.n - y.n; });
      var hasVisible = false;
      alb.list.forEach(function(ph, idx){
        ph.i = idx;
        if (!ph.hidden){
          nextAll.push(ph);
          hasVisible = true;
        }
      });
      if (hasVisible || (isAdmin() && alb.list.length > 0)) {
        nextAlbums.push(alb);
      }
    });

    if (nextAlbums.length > 0){
      ALBUMS = nextAlbums;
      ALL = nextAll;
    }
  }

  rebuildData([], []);

  var DAYCOL = ['var(--g2)', 'var(--g4)', 'var(--g1)', 'var(--g3)'];
  function dtag(p){
    var idx = Math.max(0, ALBUMS.indexOf(p.album));
    return '<span class="dtag" style="--dc:' + DAYCOL[idx % DAYCOL.length] + '">' + p.album.short + '</span>';
  }

  var A = 0;
  var photos = ALBUMS[0] ? ALBUMS[0].list : [];
  var N = photos.length;
  var thumb = function(i){ return photos[i] ? photos[i].thumb : ''; };
  var full = function(i){ return photos[i] ? photos[i].img : ''; };

  var order = photos.map(function(p){ return p.i; });
  var view = 'mosaic', onlyFav = false, shuffled = false;

  function legacy(k){ return String(k).indexOf('/') < 0 ? '2026-11-10/' + k : String(k); }
  var favs = new Set();
  try { favs = new Set(JSON.parse(safeStorage.getItem('clr-favs2') || '[]').map(legacy)); } catch(e) {}
  function saveFavs(){ try { safeStorage.setItem('clr-favs2', JSON.stringify(Array.from(favs))); } catch(e) {} }
  function isFav(i){ return photos[i] ? favs.has(photos[i].key) : false; }
  var rots = {};
  try { var r0 = JSON.parse(safeStorage.getItem('clr-rot') || '{}') || {}; Object.keys(r0).forEach(function(k){ rots[legacy(k)] = r0[k]; }); } catch(e) {}
  function saveRots(){ try { safeStorage.setItem('clr-rot', JSON.stringify(rots)); } catch(e) {} }
  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var fine = window.matchMedia && window.matchMedia('(hover:hover) and (pointer:fine)').matches;

  var gal = $('#gallery');
  function visible(){
    return order.filter(function(i){
      var p = photos[i];
      if (!p || p.hidden) return false;
      if (onlyFav && !isFav(i)) return false;
      return true;
    });
  }
  function shuf(a){ a = a.slice(); for (var i = a.length - 1; i > 0; i--){ var j = Math.floor(Math.random() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
  function rnd(a, b){ return a + Math.random() * (b - a); }
  var heartSvg = '<svg><use href="#i-heart"/></svg>';
  var eyeOffSvg = '<svg width="14" height="14"><use href="#i-eye-off"/></svg>';
  var eyeSvg = '<svg width="14" height="14"><use href="#i-eye"/></svg>';
  var trashSvg = '<svg width="14" height="14"><use href="#i-trash"/></svg>';

  /* ---------- home screen gallery ---------- */
  function tileHTML(i, pos){
    var p = photos[i];
    var big = view === 'mosaic' && !p.tall && pos % 7 === 0;
    var cls = 'tile' + (big ? ' big' : '') + (p.tall3 ? ' tall3' : (p.tall ? ' tall' : ''));
    var src = big ? full(i) : thumb(i);
    var on = isFav(i);
    return '<figure class="' + cls + '" data-i="' + i + '" style="--d:' + Math.min(pos, 18) + '">' +
      '<div class="card" tabindex="0" role="button" aria-label="Open photo ' + p.n + '">' +
      '<img src="' + src + '" alt="Office photo ' + p.n + ' from ' + p.album.date + '" loading="lazy" draggable="false">' + dtag(p) +
      '<button class="heart" type="button" aria-label="Favorite photo ' + p.n + '" aria-pressed="' + on + '">' + heartSvg + '</button>' +
      '<span class="no">No. ' + pad(p.n) + '</span></div></figure>';
  }
  function favCount(){ var n = 0; photos.forEach(function(p, i){ if (!p.hidden && isFav(i)) n++; }); return n; }
  function visibleTotal(){ var n = 0; photos.forEach(function(p){ if (!p.hidden) n++; }); return n; }

  function render(){
    var list = visible();
    gal.className = 'gallery' + (view === 'scatter' ? ' scatter' : '');
    gal.style.height = '';
    if (!list.length){
      gal.innerHTML = '<div class="empty"><div><b>Nothing to show here</b>' + (onlyFav ? 'Tap the heart on any photo to keep it here.' : 'No visible photos in this day yet.') + '</div></div>';
      gal.style.setProperty('--row', '160px');
    } else {
      gal.innerHTML = list.map(function(i, pos){ return tileHTML(i, pos); }).join('');
    }
    var tot = visibleTotal();
    $('#count').textContent = (onlyFav ? list.length + ' of ' + tot : tot) + ' photos';
    var fn = favCount();
    $('#favN').textContent = fn ? 'Favorites ' + fn : 'Favorites';
    layout();
  }
  function layout(){
    if (view === 'scatter') return layoutScatter();
    var cs = getComputedStyle(gal);
    var cols = cs.gridTemplateColumns.split(' ').length || 4;
    var gap = parseFloat(cs.columnGap) || 12;
    var row = (gal.clientWidth - (cols - 1) * gap) / cols / 1.5;
    gal.style.setProperty('--row', Math.max(120, row) + 'px');
  }
  function layoutScatter(){
    var tiles = gal.querySelectorAll('.tile');
    if (!tiles.length){ gal.style.height = '200px'; return; }
    var W = gal.clientWidth;
    var cw = W < 600 ? Math.min(180, W * 0.46) : W < 900 ? 220 : 250;
    var tw = cw * 0.7;
    var dims = { land: [cw, (cw - 16) / 1.5 + 46], tall: [tw, (tw - 16) * 1.5 + 46], tall3: [tw, (tw - 16) * 2 + 46] };
    gal.style.setProperty('--cw', dims.land[0] + 'px'); gal.style.setProperty('--ch', dims.land[1] + 'px');
    gal.style.setProperty('--tw', tw + 'px');
    gal.style.setProperty('--th', dims.tall[1] + 'px'); gal.style.setProperty('--th3', dims.tall3[1] + 'px');
    var sizes = [], sumW = 0, sumH = 0, maxH = 0;
    tiles.forEach(function(t){
      var d = t.classList.contains('tall3') ? dims.tall3 : t.classList.contains('tall') ? dims.tall : dims.land;
      sizes.push(d); sumW += d[0]; sumH += d[1]; maxH = Math.max(maxH, d[1]);
    });
    var aw = sumW / tiles.length, ah = sumH / tiles.length;
    var cols = Math.max(2, Math.floor(W / (aw * 0.78)));
    var sx = cols > 1 ? (W - aw) / (cols - 1) : 0, sy = ah * 0.8;
    var rows = Math.ceil(tiles.length / cols);
    gal.style.height = (rows * sy + maxH * 0.5 + 30) + 'px';
    tiles.forEach(function(t, n){
      var c = n % cols, r = Math.floor(n / cols);
      var x = Math.max(0, Math.min(W - sizes[n][0], c * sx + rnd(-16, 16)));
      var y = Math.max(0, r * sy + rnd(-12, 12));
      t.style.left = x + 'px'; t.style.top = y + 'px';
      t.style.setProperty('--rot', rnd(-8, 8).toFixed(1) + 'deg');
      t.style.zIndex = n + 1;
    });
  }
  if (window.ResizeObserver) {
    new ResizeObserver(function(){ if (view !== 'scatter') layout(); }).observe(gal);
  }
  var rt; window.addEventListener('resize', function(){ clearTimeout(rt); rt = setTimeout(function(){ if (view === 'scatter') layoutScatter(); moveAll(); }, 200); });

  /* tilt */
  gal.addEventListener('pointermove', function(e){
    if (!fine || reduce || view === 'scatter') return;
    var card = e.target.closest ? e.target.closest('.card') : null;
    if (!card) return;
    var r = card.getBoundingClientRect();
    var x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
    card.style.setProperty('--ry', ((x - .5) * 10).toFixed(2) + 'deg');
    card.style.setProperty('--rx', ((.5 - y) * 8).toFixed(2) + 'deg');
    card.style.setProperty('--mx', (x * 100) + '%');
    card.style.setProperty('--my', (y * 100) + '%');
  });
  gal.addEventListener('pointerout', function(e){
    var card = e.target.closest ? e.target.closest('.card') : null;
    if (card && !card.contains(e.relatedTarget)){ card.style.setProperty('--rx', '0deg'); card.style.setProperty('--ry', '0deg'); }
  });

  /* clicks, hearts, scatter drag */
  var dragged = false;
  gal.addEventListener('click', function(e){
    var hb = e.target.closest('.heart');
    var tile = e.target.closest('.tile');
    if (!tile) return;
    var i = +tile.dataset.i;
    if (hb){ e.stopPropagation(); toggleFav(i, hb); return; }
    if (dragged){ dragged = false; return; }
    openLB(i, tile.querySelector('.card img'));
  });
  gal.addEventListener('keydown', function(e){
    if ((e.key === 'Enter' || e.key === ' ') && e.target.classList.contains('card')){
      e.preventDefault(); openLB(+e.target.parentNode.dataset.i, e.target.querySelector('img'));
    }
  });
  var drag = null;
  gal.addEventListener('pointerdown', function(e){
    if (view !== 'scatter' || e.target.closest('.heart')) return;
    var tile = e.target.closest('.tile'); if (!tile) return;
    drag = { t: tile, sx: e.clientX, sy: e.clientY, ox: tile.offsetLeft, oy: tile.offsetTop, moved: false, id: e.pointerId };
    var z = 0; gal.querySelectorAll('.tile').forEach(function(t){ z = Math.max(z, +t.style.zIndex || 0); });
    tile.style.zIndex = z + 1;
    try { tile.setPointerCapture(e.pointerId); } catch(err) {}
  });
  gal.addEventListener('pointermove', function(e){
    if (!drag || e.pointerId !== drag.id) return;
    var dx = e.clientX - drag.sx, dy = e.clientY - drag.sy;
    if (!drag.moved && Math.abs(dx) + Math.abs(dy) < 6) return;
    drag.moved = true; drag.t.classList.add('drag');
    var W = gal.clientWidth, H = gal.clientHeight;
    var x = Math.max(0, Math.min(W - drag.t.offsetWidth, drag.ox + dx));
    var y = Math.max(0, Math.min(H - drag.t.offsetHeight + 20, drag.oy + dy));
    drag.t.style.left = x + 'px'; drag.t.style.top = y + 'px';
  });
  function endDrag(){ if (!drag) return; drag.t.classList.remove('drag'); dragged = drag.moved; drag = null; if (dragged) setTimeout(function(){ dragged = false; }, 60); }
  gal.addEventListener('pointerup', endDrag); gal.addEventListener('pointercancel', endDrag);

  function toggleFav(i, srcEl){
    var on = !isFav(i);
    var fid = photos[i].key;
    if (on) favs.add(fid); else favs.delete(fid);
    saveFavs();
    var tile = gal.querySelector('.tile[data-i="' + i + '"] .heart');
    if (tile) tile.setAttribute('aria-pressed', on);
    var fn = favCount();
    $('#favN').textContent = fn ? 'Favorites ' + fn : 'Favorites';
    if (lbOpen && cur === i) $('#lbFav').setAttribute('aria-pressed', on);
    if (on && srcEl) burst(srcEl);
    if (onlyFav && !on && !lbOpen) render();
  }
  function burst(el){
    if (reduce) return;
    var r = el.getBoundingClientRect();
    for (var k = 0; k < 7; k++){
      var s = document.createElement('span');
      s.className = 'burst';
      s.innerHTML = '<svg width="16" height="16"><use href="#i-heart"/></svg>';
      s.style.left = (r.left + r.width / 2 - 8) + 'px'; s.style.top = (r.top + r.height / 2 - 8) + 'px';
      s.style.setProperty('--bx', rnd(-60, 60) + 'px'); s.style.setProperty('--by', rnd(-110, -40) + 'px');
      document.body.appendChild(s); setTimeout(function(n){ n.remove(); }.bind(null, s), 1000);
    }
  }

  /* ---------- controls & days ---------- */
  var seg = $('#seg'), segThumb = $('#segThumb');
  var daySeg = $('#daySeg'), dayThumb = null;
  function moveThumb(sg, th){
    if (!sg || !th) return;
    var b = sg.querySelector('[aria-pressed="true"]'); if (!b) return;
    th.style.width = b.offsetWidth + 'px';
    th.style.transform = 'translateX(' + (b.offsetLeft - 3) + 'px)';
  }
  function moveAll(){ moveThumb(seg, segThumb); moveThumb(daySeg, dayThumb); }
  seg.addEventListener('click', function(e){
    var b = e.target.closest('button'); if (!b) return;
    view = b.dataset.v;
    seg.querySelectorAll('button').forEach(function(x){ x.setAttribute('aria-pressed', x === b); });
    moveThumb(seg, segThumb); render();
  });

  function renderDayTabs(){
    daySeg.innerHTML = '<span class="thumb" id="dayThumb"></span>' + ALBUMS.map(function(a, k){
      return '<button type="button" data-a="' + k + '" aria-pressed="' + (k === A) + '" title="' + a.title + ' on ' + a.date + '">' + a.short + '</button>';
    }).join('');
    dayThumb = $('#dayThumb');
    requestAnimationFrame(moveAll);
  }

  function head(){
    var a = ALBUMS[A];
    if (!a) return;
    $('#albTitle').textContent = a.title;
    $('#albDate').textContent = a.date;
    $('#albTag').hidden = A !== 0;
    var h = $('#albHead'); h.classList.remove('swap'); void h.offsetWidth; h.classList.add('swap');
  }
  function setAlbum(a){
    if (!ALBUMS[a]) a = 0;
    A = a;
    photos = ALBUMS[a] ? ALBUMS[a].list : [];
    N = photos.length;
    order = photos.map(function(p){ return p.i; });
    onlyFav = false; shuffled = false;
    $('#favBtn').setAttribute('aria-pressed', 'false');
    $('#shuffle').textContent = 'Shuffle';
    daySeg.querySelectorAll('button').forEach(function(x){ x.setAttribute('aria-pressed', +x.dataset.a === a); });
    moveThumb(daySeg, dayThumb);
    head();
    render();
  }
  daySeg.addEventListener('click', function(e){
    var b = e.target.closest('button'); if (!b || +b.dataset.a === A) return;
    setAlbum(+b.dataset.a);
  });
  function openPhoto(p, origin){
    var a = ALBUMS.indexOf(p.album);
    if (a !== A) setAlbum(a);
    openLB(p.i, origin);
  }

  $('#shuffle').addEventListener('click', function(){
    order = shuf(order); shuffled = true; $('#shuffle').textContent = 'Shuffle again'; render();
  });
  $('#favBtn').addEventListener('click', function(){
    onlyFav = !onlyFav; this.setAttribute('aria-pressed', onlyFav); render();
  });
  $('#slide').addEventListener('click', function(){
    var l = visible(); if (!l.length) return; openLB(l[0], null); setPlay(true);
  });
  function surprise(){ if (ALL.length) openPhoto(ALL[Math.floor(Math.random() * ALL.length)], null); }
  $('#navSurprise').addEventListener('click', surprise);
  $('#heroSurprise').addEventListener('click', surprise);

  /* ---------- hero fan ---------- */
  var fan = $('#fan');
  var cards = [];
  function renderFan(){
    if (!ALL.length){ fan.innerHTML = ''; return; }
    var newest = ALL.filter(function(p){ return p.album === ALBUMS[0]; });
    var others = ALL.filter(function(p){ return p.album !== ALBUMS[0]; });
    var picks = shuf(shuf(newest).slice(0, Math.min(2, newest.length)).concat(shuf(others).slice(0, 3)));
    if (picks.length < 5) picks = shuf(ALL).slice(0, 5);
    var pos = [[16, -8], [6, -4], [0, 0], [6, 4], [16, 8]];
    fan.innerHTML = picks.map(function(p, k){
      var ar = Math.max(0.66, p.w / p.h);
      return '<div class="fc' + (k > 2 ? ' rt' : '') + '" data-g="' + ALL.indexOf(p) + '" tabindex="0" role="button" aria-label="Open photo ' + p.n + ' from ' + p.album.date + '" style="--ar:' + ar.toFixed(3) + ';--y:' + pos[k][0] + ';--r:' + pos[k][1] + 'deg;z-index:' + (k === 2 ? 5 : 4 - Math.abs(k - 2) + 1) + '"><img src="' + p.thumb + '" alt="Office photo ' + p.n + '" draggable="false">' + dtag(p) + '</div>';
    }).join('');
    cards = fan.querySelectorAll('.fc');
  }
  function fanOpen(c){ if (c && ALL[+c.dataset.g]) openPhoto(ALL[+c.dataset.g], c.querySelector('img')); }
  fan.addEventListener('click', function(e){ fanOpen(e.target.closest('.fc')); });
  fan.addEventListener('keydown', function(e){ if (e.key === 'Enter') fanOpen(e.target.closest('.fc')); });

  var glow = $('#glow');
  window.addEventListener('pointermove', function(e){
    if (reduce || !fine) return;
    var nx = e.clientX / innerWidth - .5, ny = e.clientY / innerHeight - .5;
    cards.forEach(function(c, k){
      var d = (k - 2);
      c.style.setProperty('--px', (nx * -26 * (1 + Math.abs(d) * .4)).toFixed(1) + 'px');
      c.style.setProperty('--py', (ny * -14 + d * d * ny * -4).toFixed(1) + 'px');
    });
    glow.style.transform = 'translate(' + e.clientX + 'px,' + e.clientY + 'px)';
  });
  glow.style.transform = 'translate(70vw,20vh)';

  /* scroll progress */
  var sb = $('#scrollbar');
  function sp(){ var h = document.documentElement.scrollHeight - innerHeight; sb.style.transform = 'scaleX(' + (h > 0 ? Math.min(1, scrollY / h) : 0) + ')'; }
  addEventListener('scroll', sp, { passive: true }); sp();

  /* ---------- lightbox ---------- */
  var lb = $('#lb'), img = $('#lbImg'), strip = $('#strip'), bar = $('#lbBar');
  var stage = $('#stage');
  var lbOpen = false, cur = 0, list = [], timer = null, playing = false, lastFocus = null;
  var DUR = 3600;

  function buildStrip(){
    strip.innerHTML = list.map(function(i, k){
      return '<button type="button" data-k="' + k + '" aria-label="Go to photo ' + photos[i].n + '"><img src="' + thumb(i) + '" alt="" draggable="false"></button>';
    }).join('');
  }
  function openLB(i, origin){
    list = visible(); if (list.indexOf(i) < 0) list = order.slice();
    lastFocus = document.activeElement;
    buildStrip();
    lbOpen = true; lb.classList.add('open'); document.body.style.overflow = 'hidden';
    show(i, 0);
    if (origin && !reduce){
      var from = origin.getBoundingClientRect();
      requestAnimationFrame(function(){
        var to = img.getBoundingClientRect();
        if (!to.width) return;
        var dx = from.left + from.width / 2 - (to.left + to.width / 2), dy = from.top + from.height / 2 - (to.top + to.height / 2);
        var s = from.width / to.width;
        img.animate([{ transform: 'translate(' + dx + 'px,' + dy + 'px) scale(' + s + ')', borderRadius: '8px' }, { transform: 'none', borderRadius: '14px' }], { duration: 480, easing: 'cubic-bezier(.2,.8,.2,1)' });
      });
    } else if (!reduce){
      img.animate([{ opacity: 0, transform: 'scale(.92)' }, { opacity: 1, transform: 'none' }], { duration: 380, easing: 'cubic-bezier(.2,.8,.2,1)' });
    }
    $('#lbClose').focus({ preventScroll: true });
  }
  function closeLB(){
    if (!lbOpen) return;
    setPlay(false);
    lbOpen = false; lb.classList.remove('open'); document.body.style.overflow = '';
    if (document.fullscreenElement) { try { document.exitFullscreen(); } catch(e) {} }
    if (onlyFav) render();
    if (lastFocus && lastFocus.focus) { try { lastFocus.focus({ preventScroll: true }); } catch(e) {} }
  }
  function show(i, dir){
    cur = i;
    var p = photos[i];
    var k = list.indexOf(i);
    img.classList.add('noanim');
    img.src = thumb(i);
    img.alt = 'Office photo ' + p.n;
    fit();
    requestAnimationFrame(function(){ requestAnimationFrame(function(){ img.classList.remove('noanim'); }); });
    var big = new Image();
    big.onload = function(){ if (cur === i) img.src = big.src; };
    big.src = full(i);
    $('#lbCount').textContent = ALBUMS[A].short + '  ' + pad(k + 1) + ' / ' + pad(list.length) + '   No. ' + pad(p.n);
    $('#lbFav').setAttribute('aria-pressed', isFav(i));
    strip.querySelectorAll('button').forEach(function(b, n){ b.setAttribute('aria-current', n === k); });
    var b = strip.children[k];
    if (b) strip.scrollTo({ left: b.offsetLeft - strip.clientWidth / 2 + b.offsetWidth / 2, behavior: reduce ? 'auto' : 'smooth' });
    if (dir && !reduce) img.animate([{ opacity: .2, transform: 'translateX(' + (dir * 60) + 'px) scale(.96)' }, { opacity: 1, transform: 'none' }], { duration: 360, easing: 'cubic-bezier(.2,.8,.2,1)' });
    if (playing) restartBar();
  }
  function fit(){
    var p = photos[cur], r = rots[p.key] || 0;
    var swap = Math.abs(Math.round(r / 90)) % 2 === 1;
    var sw = stage.clientWidth - 32, sh = stage.clientHeight;
    var vw = swap ? p.h : p.w, vh = swap ? p.w : p.h;
    var s = Math.max(.05, Math.min(sw / vw, sh / vh, 1));
    img.style.width = (p.w * s) + 'px';
    img.style.height = (p.h * s) + 'px';
    img.style.transform = 'rotate(' + r + 'deg)';
    var on = (((r % 360) + 360) % 360) !== 0;
    $('#lbRotL').classList.toggle('on', on); $('#lbRotR').classList.toggle('on', on);
  }
  function rotate(dir){
    var key = photos[cur].key;
    rots[key] = (rots[key] || 0) + dir * 90;
    fit(); saveRots();
  }
  function step(d){
    var k = (list.indexOf(cur) + d + list.length) % list.length;
    show(list[k], d);
  }
  function restartBar(){
    bar.classList.remove('run'); void bar.offsetWidth; bar.style.setProperty('--dur', DUR + 'ms'); bar.classList.add('run');
  }
  function setPlay(on){
    playing = on; clearInterval(timer);
    var b = $('#lbPlay');
    b.innerHTML = '<svg><use href="#' + (on ? 'i-pause' : 'i-play') + '"/></svg>';
    b.setAttribute('aria-label', on ? 'Pause slideshow' : 'Play slideshow');
    if (on){ restartBar(); timer = setInterval(function(){ step(1); }, DUR); }
    else bar.classList.remove('run');
  }
  $('#lbClose').addEventListener('click', closeLB);
  $('#lbPrev').addEventListener('click', function(){ step(-1); if (playing) setPlay(true); });
  $('#lbNext').addEventListener('click', function(){ step(1); if (playing) setPlay(true); });
  $('#lbPlay').addEventListener('click', function(){ setPlay(!playing); });
  $('#lbRotL').addEventListener('click', function(){ rotate(-1); });
  $('#lbRotR').addEventListener('click', function(){ rotate(1); });
  window.addEventListener('resize', function(){ if (lbOpen) fit(); });
  $('#lbFav').addEventListener('click', function(){ toggleFav(cur, this); });
  $('#lbFull').addEventListener('click', function(){
    try {
      if (document.fullscreenElement) document.exitFullscreen();
      else lb.requestFullscreen().catch(function(){});
    } catch(e) {}
  });

  strip.addEventListener('click', function(e){ var b = e.target.closest('button'); if (!b) return; var i = list[+b.dataset.k]; show(i, i > cur ? 1 : -1); });
  stage.addEventListener('click', function(e){ if (e.target === this) closeLB(); });
  var sx = 0, sy = 0, down = false;
  stage.addEventListener('pointerdown', function(e){ down = true; sx = e.clientX; sy = e.clientY; });
  stage.addEventListener('pointerup', function(e){
    if (!down) return; down = false;
    var dx = e.clientX - sx, dy = e.clientY - sy;
    if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy)){ step(dx < 0 ? 1 : -1); if (playing) setPlay(true); }
    else if (dy > 90 && Math.abs(dy) > Math.abs(dx)) closeLB();
  });
  stage.addEventListener('pointercancel', function(){ down = false; });

  /* ---------- Password-Protected Admin Modal (Upload + Hide/Unhide/Delete) ---------- */
  var upModal = $('#upModal');
  var loginForm = $('#loginForm');
  var adminWorkspace = $('#adminWorkspace');
  var uploadForm = $('#uploadForm');
  var managePane = $('#managePane');
  var tabUpload = $('#tabUpload');
  var tabManage = $('#tabManage');
  var loginErr = $('#loginErr');
  var upMsg = $('#upMsg');
  var albumMode = $('#albumMode');
  var manageAlbumSelect = $('#manageAlbumSelect');
  var manageList = $('#manageList');
  var albumDate = $('#albumDate');
  var albumTitle = $('#albumTitle');
  var fileInput = $('#fileInput');
  var dropzone = $('#dropzone');
  var previewStrip = $('#previewStrip');
  var uploadBtn = $('#uploadBtn');
  var queuedFiles = [];

  function todayISO(){
    var d = new Date();
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }

  function switchAdminTab(tab){
    var isUp = tab === 'upload';
    tabUpload.setAttribute('aria-selected', isUp);
    tabManage.setAttribute('aria-selected', !isUp);
    uploadForm.hidden = !isUp;
    managePane.hidden = isUp;
    if (!isUp) renderManageList();
  }
  tabUpload.addEventListener('click', function(){ switchAdminTab('upload'); });
  tabManage.addEventListener('click', function(){ switchAdminTab('manage'); });

  function populateAlbumSelect(){
    var prev = albumMode.value;
    albumMode.innerHTML = '<option value="new">+ Create a new day</option>' + ALBUMS.map(function(a){
      return '<option value="' + a.key + '">' + a.short + ' - ' + a.title + ' (' + a.list.length + ')</option>';
    }).join('');
    if (prev && albumMode.querySelector('option[value="' + prev + '"]')) {
      albumMode.value = prev;
    }
    toggleNewDayFields();

    var mPrev = manageAlbumSelect.value;
    manageAlbumSelect.innerHTML = ALBUMS.map(function(a){
      return '<option value="' + a.key + '">' + a.short + ' - ' + a.title + '</option>';
    }).join('');
    if (mPrev && manageAlbumSelect.querySelector('option[value="' + mPrev + '"]')) {
      manageAlbumSelect.value = mPrev;
    } else if (ALBUMS[A]) {
      manageAlbumSelect.value = ALBUMS[A].key;
    }
    if (!managePane.hidden) renderManageList();
  }

  function toggleNewDayFields(){
    var isNew = albumMode.value === 'new';
    $('#dateField').hidden = !isNew;
    $('#titleField').hidden = !isNew;
    albumDate.required = isNew;
    albumTitle.required = isNew;
    if (isNew && !albumDate.value) albumDate.value = todayISO();
  }
  albumMode.addEventListener('change', toggleNewDayFields);
  manageAlbumSelect.addEventListener('change', renderManageList);

  function storagePathFromUrl(url){
    if (!url) return null;
    var marker = '/object/public/' + BUCKET + '/';
    var idx = String(url).indexOf(marker);
    if (idx < 0) return null;
    return decodeURIComponent(String(url).slice(idx + marker.length));
  }

  function renderManageList(){
    var key = manageAlbumSelect.value;
    var alb = ALBUMS.find(function(a){ return a.key === key; });
    if (!alb){
      $('#manageStats').textContent = '';
      manageList.innerHTML = '<div class="manage-empty">No albums found.</div>';
      return;
    }
    var remoteItems = alb.list.filter(function(p){ return p.remote; });
    var hiddenCount = remoteItems.filter(function(p){ return p.hidden; }).length;
    $('#manageStats').textContent = remoteItems.length + ' uploaded photos (' + hiddenCount + ' hidden from home screen)';

    if (!remoteItems.length){
      manageList.innerHTML = '<div class="manage-empty">No uploaded database photos in this day yet.</div>';
      return;
    }

    manageList.innerHTML = remoteItems.map(function(p){
      return '<div class="manage-item' + (p.hidden ? ' is-hidden' : '') + '" data-dbid="' + p.dbId + '" data-key="' + alb.key + '">' +
        '<div class="manage-left">' +
          '<img class="manage-thumb" src="' + p.thumb + '" alt="">' +
          '<div class="manage-info">' +
            '<b>No. ' + pad(p.n) + '</b>' +
            '<span>' + (p.hidden ? 'Hidden from home screen' : 'Visible on home screen') + '</span>' +
          '</div>' +
        '</div>' +
        '<div class="manage-acts">' +
          '<button type="button" class="m-btn ' + (p.hidden ? 'unhide' : 'hide') + '" data-act="toggle">' +
            (p.hidden ? eyeSvg + ' Unhide' : eyeOffSvg + ' Hide') +
          '</button>' +
          '<button type="button" class="m-btn del" data-act="delete">' + trashSvg + ' Delete</button>' +
        '</div>' +
      '</div>';
    }).join('');
  }

  manageList.addEventListener('click', async function(e){
    var btn = e.target.closest('button[data-act]');
    var client = getSupabaseClient();
    if (!btn || !isAdmin() || !client) return;
    var row = btn.closest('.manage-item');
    var dbId = row.dataset.dbid;
    var albKey = row.dataset.key;
    var alb = ALBUMS.find(function(a){ return a.key === albKey; });
    var p = alb ? alb.list.find(function(x){ return String(x.dbId) === String(dbId); }) : null;
    if (!p) return;

    btn.disabled = true;
    try {
      if (btn.dataset.act === 'toggle'){
        var nextHidden = !p.hidden;
        var res = await client.from('photos').update({ hidden: nextHidden }).eq('id', p.dbId);
        if (res.error) throw res.error;
        await syncFromSupabase(albKey);
        populateAlbumSelect();
      } else if (btn.dataset.act === 'delete'){
        if (!confirm('Delete photo No. ' + pad(p.n) + ' permanently from the database?')){
          btn.disabled = false;
          return;
        }
        var paths = [storagePathFromUrl(p.img), storagePathFromUrl(p.thumb)].filter(Boolean);
        if (paths.length) await client.storage.from(BUCKET).remove(paths);
        var delRes = await client.from('photos').delete().eq('id', p.dbId);
        if (delRes.error) throw delRes.error;
        await syncFromSupabase(albKey);
        populateAlbumSelect();
      }
    } catch (err) {
      alert('Action failed: ' + (err.message || err));
      btn.disabled = false;
    }
  });

  function updateAuthUI(user){
    currentUser = user || null;
    var navUp = $('#navUpload');
    var badge = $('#upBadge');
    if (isAdmin()){
      navUp.classList.add('unlocked');
      navUp.innerHTML = '<svg width="15" height="15"><use href="#i-up"/></svg><span>Admin</span>';
      badge.classList.add('open');
      badge.innerHTML = '<svg width="13" height="13"><use href="#i-up"/></svg> Unlocked';
      $('#sessionUser').textContent = 'Signed in as ' + currentUser.email;
      loginForm.hidden = true;
      adminWorkspace.hidden = false;
      populateAlbumSelect();
    } else {
      navUp.classList.remove('unlocked');
      navUp.innerHTML = '<svg width="15" height="15"><use href="#i-lock"/></svg><span>Admin</span>';
      badge.classList.remove('open');
      badge.innerHTML = '<svg width="13" height="13"><use href="#i-lock"/></svg> Protected';
      loginForm.hidden = false;
      adminWorkspace.hidden = true;
    }
  }

  function openUploadModal(){
    upModal.hidden = false;
    document.body.style.overflow = 'hidden';
    loginErr.hidden = true;
    upMsg.hidden = true;
    if (!getSupabaseClient()){
      loginErr.textContent = 'Supabase library is still loading or blocked. Check your internet connection and try again.';
      loginErr.hidden = false;
    }
    if (isAdmin()){
      populateAlbumSelect();
    } else {
      setTimeout(function(){ $('#adminEmail').focus(); }, 40);
    }
  }

  function closeUploadModal(){
    upModal.hidden = true;
    if (!lbOpen) document.body.style.overflow = '';
  }

  $('#navUpload').addEventListener('click', openUploadModal);
  $('#bottomUpload').addEventListener('click', openUploadModal);
  $('#upClose').addEventListener('click', closeUploadModal);
  $('#upBackdrop').addEventListener('click', closeUploadModal);

  loginForm.addEventListener('submit', async function(e){
    e.preventDefault();
    var client = getSupabaseClient();
    if (!client){
      loginErr.textContent = 'Supabase SDK failed to load. Check internet connection and refresh.';
      loginErr.hidden = false;
      return;
    }
    loginErr.hidden = true;
    var btn = $('#loginBtn');
    btn.disabled = true;
    btn.textContent = 'Signing in...';
    try {
      var res = await client.auth.signInWithPassword({
        email: $('#adminEmail').value.trim(),
        password: $('#adminPass').value
      });
      if (res.error) throw res.error;
      $('#adminPass').value = '';
      updateAuthUI(res.data.user);
      await syncFromSupabase();
      populateAlbumSelect();
    } catch (err) {
      loginErr.textContent = err.message || 'Invalid email or password.';
      loginErr.hidden = false;
    } finally {
      btn.disabled = false;
      btn.textContent = 'Unlock Admin Panel';
    }
  });

  $('#logoutBtn').addEventListener('click', async function(){
    var client = getSupabaseClient();
    if (client) await client.auth.signOut();
    updateAuthUI(null);
    await syncFromSupabase();
  });

  function handleSelectedFiles(fileList){
    queuedFiles = Array.from(fileList || []).filter(function(f){ return f.type && f.type.startsWith('image/'); });
    previewStrip.innerHTML = '';
    if (!queuedFiles.length){
      previewStrip.hidden = true;
      uploadBtn.disabled = true;
      $('#dropTitle').textContent = 'Choose photos or drag & drop';
      return;
    }
    $('#dropTitle').textContent = queuedFiles.length + (queuedFiles.length === 1 ? ' photo selected' : ' photos selected');
    previewStrip.hidden = false;
    uploadBtn.disabled = false;
    queuedFiles.slice(0, 20).forEach(function(file){
      var url = URL.createObjectURL(file);
      var im = document.createElement('img');
      im.src = url;
      im.onload = function(){ URL.revokeObjectURL(url); };
      previewStrip.appendChild(im);
    });
  }

  fileInput.addEventListener('change', function(){ handleSelectedFiles(fileInput.files); });
  ['dragenter', 'dragover'].forEach(function(ev){
    dropzone.addEventListener(ev, function(e){ e.preventDefault(); dropzone.classList.add('over'); });
  });
  ['dragleave', 'drop'].forEach(function(ev){
    dropzone.addEventListener(ev, function(e){ e.preventDefault(); dropzone.classList.remove('over'); });
  });
  dropzone.addEventListener('drop', function(e){
    if (e.dataTransfer && e.dataTransfer.files) handleSelectedFiles(e.dataTransfer.files);
  });

  function processImageFile(file){
    return new Promise(function(resolve, reject){
      var url = URL.createObjectURL(file);
      var image = new Image();
      image.onload = function(){
        var w = image.naturalWidth || 1200;
        var h = image.naturalHeight || 800;
        var maxThumb = 600;
        var scale = Math.min(1, maxThumb / Math.max(w, h));
        var tw = Math.max(1, Math.round(w * scale));
        var th = Math.max(1, Math.round(h * scale));
        var canvas = document.createElement('canvas');
        canvas.width = tw;
        canvas.height = th;
        var ctx = canvas.getContext('2d');
        ctx.drawImage(image, 0, 0, tw, th);
        URL.revokeObjectURL(url);
        canvas.toBlob(function(thumbBlob){
          resolve({ w: w, h: h, thumbBlob: thumbBlob || file });
        }, 'image/jpeg', 0.82);
      };
      image.onerror = function(){
        URL.revokeObjectURL(url);
        reject(new Error('Could not read image ' + file.name));
      };
      image.src = url;
    });
  }

  uploadForm.addEventListener('submit', async function(e){
    e.preventDefault();
    var client = getSupabaseClient();
    if (!isAdmin() || !client || !queuedFiles.length) return;

    upMsg.hidden = true;
    uploadBtn.disabled = true;
    var prog = $('#upProg');
    var fill = $('#upProgFill');
    var txt = $('#upProgTxt');
    prog.hidden = false;
    fill.style.width = '0%';

    try {
      var targetKey = albumMode.value;
      if (targetKey === 'new'){
        targetKey = albumDate.value;
        var targetTitle = albumTitle.value.trim() || 'Randoms';
        var fmt = formatDateParts(targetKey);
        var albRes = await client.from('albums').upsert({
          key: targetKey,
          short: fmt.short,
          date: fmt.date,
          title: targetTitle
        }, { onConflict: 'key' });
        if (albRes.error) throw albRes.error;
      }

      var existingAlb = ALBUMS.find(function(a){ return a.key === targetKey; });
      var nextNum = existingAlb ? existingAlb.list.reduce(function(m, p){ return Math.max(m, p.n); }, 0) + 1 : 1;

      for (var idx = 0; idx < queuedFiles.length; idx++){
        var file = queuedFiles[idx];
        txt.textContent = 'Processing & uploading ' + (idx + 1) + ' of ' + queuedFiles.length + '...';
        var meta = await processImageFile(file);
        var ext = (file.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg';
        var stamp = Date.now() + '-' + idx;
        var fullPath = targetKey + '/full-' + stamp + '.' + ext;
        var thumbPath = targetKey + '/thumb-' + stamp + '.jpg';

        var up1 = await client.storage.from(BUCKET).upload(fullPath, file, { contentType: file.type || 'image/jpeg' });
        if (up1.error) throw up1.error;

        var up2 = await client.storage.from(BUCKET).upload(thumbPath, meta.thumbBlob, { contentType: 'image/jpeg' });
        if (up2.error) throw up2.error;

        var fullUrl = client.storage.from(BUCKET).getPublicUrl(fullPath).data.publicUrl;
        var thumbUrl = client.storage.from(BUCKET).getPublicUrl(thumbPath).data.publicUrl;

        var ins = await client.from('photos').insert({
          album_key: targetKey,
          num: nextNum + idx,
          w: meta.w,
          h: meta.h,
          img_url: fullUrl,
          thumb_url: thumbUrl,
          hidden: false
        });
        if (ins.error) throw ins.error;

        fill.style.width = Math.round(((idx + 1) / queuedFiles.length) * 100) + '%';
      }

      txt.textContent = 'Done! Uploaded ' + queuedFiles.length + ' photos.';
      upMsg.className = 'form-msg ok';
      upMsg.textContent = 'Photos uploaded and added to the gallery!';
      upMsg.hidden = false;

      queuedFiles = [];
      fileInput.value = '';
      previewStrip.innerHTML = '';
      previewStrip.hidden = true;
      $('#dropTitle').textContent = 'Choose photos or drag & drop';

      await syncFromSupabase(targetKey);
      populateAlbumSelect();
      setTimeout(function(){
        prog.hidden = true;
        closeUploadModal();
      }, 900);
    } catch (err) {
      upMsg.className = 'form-msg err';
      upMsg.textContent = err.message || 'Upload failed. Check your Supabase policies.';
      upMsg.hidden = false;
      uploadBtn.disabled = false;
    }
  });

  /* ---------- Keyboard shortcuts ---------- */
  document.addEventListener('keydown', function(e){
    if (!upModal.hidden){
      if (e.key === 'Escape') closeUploadModal();
      return;
    }
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (lbOpen){
      if (e.key === 'Escape') closeLB();
      else if (e.key === 'ArrowRight'){ step(1); if (playing) setPlay(true); }
      else if (e.key === 'ArrowLeft'){ step(-1); if (playing) setPlay(true); }
      else if (e.key === ' ' && e.target.tagName !== 'BUTTON'){ e.preventDefault(); setPlay(!playing); }
      else if (e.key === 'h' || e.key === 'H') toggleFav(cur, $('#lbFav'));
      else if (e.key === 'r') rotate(1);
      else if (e.key === 'R') rotate(-1);
      else if (e.key === 'f' || e.key === 'F') $('#lbFull').click();
      else if (e.key === 'Tab'){
        var f = Array.from(lb.querySelectorAll('button')).filter(function(b){ return !b.hidden; });
        var first = f[0], last = f[f.length - 1];
        if (e.shiftKey && document.activeElement === first){ e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last){ e.preventDefault(); first.focus(); }
      }
    } else if ((e.key === 'r' || e.key === 'R') && !/INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) surprise();
  });

  /* ---------- Initial render & Supabase sync (REST fallback + SDK, always defaults to Latest album at index 0) ---------- */
  async function fetchRestTable(table, orderQuery){
    var url = SUPABASE_URL + '/rest/v1/' + table + '?select=*&order=' + orderQuery;
    var res = await fetch(url, {
      headers: {
        'apikey': SUPABASE_ANON_KEY,
        'Authorization': 'Bearer ' + SUPABASE_ANON_KEY
      }
    });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    return res.json();
  }

  async function syncFromSupabase(selectKey){
    var client = getSupabaseClient();
    try {
      var albData = [];
      var phoData = [];

      if (client){
        var results = await Promise.all([
          client.from('albums').select('*').order('key', { ascending: false }),
          client.from('photos').select('*').order('num', { ascending: true })
        ]);
        if (results[0].error) throw results[0].error;
        if (results[1].error) throw results[1].error;
        albData = results[0].data || [];
        phoData = results[1].data || [];
      } else {
        var restResults = await Promise.all([
          fetchRestTable('albums', 'key.desc'),
          fetchRestTable('photos', 'num.asc')
        ]);
        albData = restResults[0] || [];
        phoData = restResults[1] || [];
      }

      rebuildData(albData, phoData);
      renderFan();
      var nextIndex = selectKey ? ALBUMS.findIndex(function(a){ return a.key === selectKey; }) : 0;
      A = nextIndex >= 0 ? nextIndex : 0;
      renderDayTabs();
      setAlbum(A);
    } catch (err) {
      console.warn('Supabase sync skipped:', err.message || err);
    }
  }

  renderFan();
  renderDayTabs();
  setAlbum(0);
  requestAnimationFrame(moveAll);
  window.addEventListener('load', moveAll);

  var initClient = getSupabaseClient();
  if (initClient){
    initClient.auth.getSession().then(function(res){
      updateAuthUI(res.data && res.data.session ? res.data.session.user : null);
      syncFromSupabase();
    }).catch(function(){
      syncFromSupabase();
    });
    initClient.auth.onAuthStateChange(function(_event, session){
      updateAuthUI(session ? session.user : null);
    });
  } else {
    syncFromSupabase();
  }
})();
