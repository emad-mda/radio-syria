// إضافات النسخة 3: وضع رمضان، البودكاست، المزامنة بين الجوالات، ألبوم شاشة التوقف. تعتمد على window.RS و window.RSCore
(function () {
  'use strict';
  var RS = window.RS, R = window.RSCore.ramadan, P = window.RSCore.pod;
  if (!RS) return;
  var S, H = RS.hooks, $ = function (id) { return document.getElementById(id); };
  var esc = RS.esc, load = RS.load, save = RS.save, PROXY = RS.PROXY;
  function on(id, ev, fn) { $(id).addEventListener(ev, fn); }
  function sw(id, v) { $(id).classList.toggle('on', !!v); $(id).setAttribute('aria-checked', !!v); }
  function api(path, opt, ms) {
    var c = new AbortController(), t = setTimeout(function () { c.abort(); }, ms || 15000);
    opt = opt || {}; opt.signal = c.signal;
    return fetch(PROXY + path, opt).then(function (r) {
      clearTimeout(t);
      return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok) { var e = new Error(j.error || 'http'); e.status = r.status; throw e; } return j; });
    }, function (e) { clearTimeout(t); throw e; });
  }

  // ========== رمضان ==========
  var RM = load('rmd', { city: 'damascus', adhan: true, push: {} });
  if (!RM.push) RM.push = {};
  function place() { return R.city(RM.city) || R.city('damascus'); }
  function rmdOn() { var s = RS.season && RS.season(); return !!(s && s.k === 'ramadan'); }
  var before = null, adhanDay = '';
  function card() {
    var c = $('rmd-card');
    if (!rmdOn()) { if (c) c.remove(); return; }
    var now = new Date(), t = R.times(place(), now), n = R.next(place(), now);
    if (!t || !n) return;
    if (!c) {
      c = document.createElement('div'); c.id = 'rmd-card'; c.className = 'rmd-card';
      c.innerHTML = '<div class="rmd-l"><span id="rmd-what"></span><b id="rmd-left"></b><button id="rmd-place"></button></div><div class="rmd-t" id="rmd-times"></div><button class="xbtn" id="rmd-quran">إذاعات القرآن</button>';
      $('home-hero').insertAdjacentElement('afterend', c);
      on('rmd-place', 'click', function () { openGroup('grp-ramadan'); });
      on('rmd-quran', 'click', function () { document.querySelector('#home-cats [data-xcat="quran"]').click(); });
    }
    $('rmd-what').textContent = n.k === 'iftar' ? 'الإفطار بعد' : 'الإمساك بعد';
    $('rmd-left').textContent = R.left(n.at - now);
    $('rmd-place').textContent = place().name;
    var key = place().id + now.toDateString();
    if ($('rmd-times').getAttribute('data-k') !== key) {
      $('rmd-times').setAttribute('data-k', key);
      $('rmd-times').innerHTML = [['الإمساك', t.imsak], ['الفجر', t.fajr], ['الظهر', t.dhuhr], ['العصر', t.asr], ['المغرب', t.maghrib], ['العشاء', t.isha]]
        .map(function (x) { return '<span>' + x[0] + '<b>' + R.hm(x[1]) + '</b></span>'; }).join('');
    }
    var late = now - t.maghrib, day = now.toDateString();
    if (RM.adhan && late >= 0 && late < 60000 && adhanDay !== day) { adhanDay = day; adhanNow(); }
  }
  // iOS يشترط لمسة لبدء الصوت: الأذان يعمل وحده إذا كان البث شغّالاً، وإلا يظهر زر تشغيل
  function adhanNow() {
    if (S.state === 'playing') { before = S.current; RS.toast('حان الآن موعد الإفطار · ' + place().name); RS.play(R.ADHAN); }
    else { before = null; RS.showRing('adhan', 'حان الآن موعد الإفطار 🌙'); }
  }
  H.season = card;
  function paintRmd() {
    var sel = $('rmd-city');
    if (!sel.options.length) sel.innerHTML = R.CITIES.map(function (c) { return '<option value="' + c.id + '">' + esc(c.name) + '</option>'; }).join('');
    sel.value = place().id;
    sw('rmd-adhan', RM.adhan); sw('rmd-push-iftar', RM.push.iftar); sw('rmd-push-imsak', RM.push.imsak);
  }
  function pushFor(k, enable) {
    var p = place(), rec = { rid: 'rmd' + k, time: '00:00', days: [], station: k === 'iftar' ? 'adhan' : '', label: k === 'iftar' ? 'حان موعد الإفطار · ' + p.name : 'السحور: الإمساك بعد 45 دقيقة · ' + p.name, pr: { lat: p.lat, lng: p.lng, k: k, off: k === 'imsak' ? -45 : 0 } };
    if (!enable) return RS.pushSub(false).then(function (s) { return s ? RS.postAlarm(s.toJSON(), rec, false) : null; });
    if (!('serviceWorker' in navigator) || !('PushManager' in window) || !window.Notification) return Promise.reject(new Error('install'));
    return Notification.requestPermission().then(function (x) { if (x !== 'granted') throw new Error('perm'); return RS.pushSub(true); })
      .then(function (s) { return RS.postAlarm(s.toJSON(), rec, true); });
  }
  function togglePush(k) {
    var v = !RM.push[k];
    pushFor(k, v).then(function () { RM.push[k] = v; save('rmd', RM); paintRmd(); RS.toast(v ? 'سيصلك إشعار كل يوم في رمضان' : 'أُلغي الإشعار'); },
      function (e) { RS.toast(e.message === 'install' ? 'ثبّت التطبيق على الشاشة الرئيسية أولاً (iOS 16.4 أو أحدث)' : e.message === 'perm' ? 'اسمح بالإشعارات من إعدادات الأيفون' : 'تعذّر حفظ الإشعار'); });
  }

  // ========== البودكاست ==========
  var subs = load('podSubs', []), pos = load('podPos', {}), eps = [], show = null, cache = {}, req = 0, posAt = 0, RATES = [1, 1.25, 1.5, 2, 0.75], rate = load('podRate', 1), dragging = false;
  function isSub(id) { return subs.some(function (x) { return x.id === id; }); }
  function cover(p) {
    var known = window.PODCASTS.filter(function (x) { return x.id === p.id; })[0];
    return p.image || (cache[p.id] && cache[p.id].image) || (known && known.image) || '';
  }
  function art(p) {
    var img = cover(p);
    return '<div class="art' + (img ? ' full' : '') + '" style="--c:#0f766e"><img alt="" loading="lazy"' + (img ? ' data-src="' + esc(img) + '"' : '') + '><span class="mono">' + esc(p.title.slice(0, 22)) + '</span></div>';
  }
  function podTile(p) { return '<div class="tile"><button class="tile-b" data-pod="' + p.id + '">' + art(p) + '<b>' + esc(p.title) + '</b><small>' + esc(p.by || '') + '</small></button></div>'; }
  function fill(html) { $('pods').innerHTML = html; RS.hydrateLogos($('pods')); }
  function note(t) { $('pod-note').textContent = t || ''; $('pod-note').classList.toggle('hidden', !t); }
  function head(p) {
    $('pod-top').classList.toggle('hidden', !p); $('pod-search').classList.toggle('hidden', !!p);
    if (!p) return;
    $('pod-h').textContent = p.title; $('pod-by').textContent = p.by || '';
    $('pod-art').innerHTML = art(p); RS.hydrateLogos($('pod-art'));
    paintSub(p.id);
  }
  function paintSub(id) { var on = isSub(id); $('pod-sub').textContent = on ? 'مشترك ✓' : 'اشتراك'; $('pod-sub').setAttribute('aria-pressed', on); }
  var SKEL = new Array(6).join('<div class="row skel"><div class="meta"><i></i><i></i></div></div>'), showsY = 0;
  function known() { return subs.concat(window.PODCASTS.filter(function (p) { return !isSub(p.id); })); }
  function renderShows() {
    show = null; req++; head(null); note('');
    var sec = function (t, l) { return l.length ? '<h2 class="sec-h">' + t + '</h2><div class="pgrid">' + l.map(podTile).join('') + '</div>' : ''; };
    var rest = window.PODCASTS.filter(function (p) { return !isSub(p.id); });
    fill(sec('اشتراكاتي', subs) + sec('سورية', rest.filter(function (p) { return p.cat === 'syria'; })) + sec('عربية', rest.filter(function (p) { return p.cat === 'arab'; })));
  }
  function fetchShow(id) {
    if (cache[id] && Date.now() - cache[id].got < 30 * 60000) return Promise.resolve(cache[id]);
    return api('/pod/' + id, null, 25000).then(function (r) { r.got = Date.now(); cache[id] = r; return r; });
  }
  function when(ms) { return ms ? new Date(ms).toLocaleDateString('ar', { day: 'numeric', month: 'long', year: 'numeric' }) : ''; }
  function renderEps() {
    fill(eps.map(function (e) {
      var p = pos[e.id], info = [p === -1 ? '✓ سمعتها' : p > 0 ? 'وصلت ' + P.clock(p) : '', when(e.at), e.dur ? P.clock(e.dur) : ''].filter(Boolean).join(' · ');
      return '<div class="row ep' + (S.current && S.current.id === e.id ? ' current' : '') + '" data-sid="' + esc(e.id) + '"><div class="meta"><div class="name">' + esc(e.name) + '</div><div class="sub">' + esc(info) + '</div></div><span class="pc">' + RS.svg('play') + '</span></div>';
    }).join(''));
  }
  function openShow(p) {
    var my = ++req, id = p.id, title = p.title;
    if (!show) showsY = $('scroll').scrollTop;
    head(p); fill(SKEL); note(''); $('scroll').scrollTop = 0; RS.enter($('page-pods'));
    show = { id: id, title: title, by: p.by || '', image: cover(p) };
    fetchShow(id).then(function (r) {
      if (my !== req) return;
      show = { id: id, title: title || r.title, by: r.by || p.by || '', image: r.image || cover(p) };
      eps = r.episodes.map(function (e) { var st = P.station({ id: id, title: show.title, image: r.image }, e); st.at = e.at; return st; });
      renderEps();
    }, function () { if (my === req) { fill('<button class="wide-btn ghost" id="pod-retry">حاول من جديد</button>'); note('تعذّر تحميل حلقات هذا البرنامج.'); $('pod-retry').addEventListener('click', function () { openShow(p); }); } });
  }
  function toggleSub(id) {
    if (isSub(id)) { subs = subs.filter(function (x) { return x.id !== id; }); RS.toast('أُلغي الاشتراك'); }
    else {
      var p = (show && show.id === id && show) || known().filter(function (x) { return x.id === id; })[0];
      if (!p || !p.title) return;
      subs.unshift({ id: id, title: p.title, by: p.by || '', image: p.image || '' }); subs = subs.slice(0, 60); RS.toast('اشتركت بـ«' + p.title + '»');
    }
    save('podSubs', subs); RS.syncAll();
  }
  var qTimer;
  function searchPods() {
    clearTimeout(qTimer);
    var q = $('pod-q').value.trim();
    if (q.length < 2) { renderShows(); return; }
    qTimer = setTimeout(function () {
      var my = ++req; note('جاري البحث…');
      api('/pod/search?q=' + encodeURIComponent(q)).then(function (r) {
        if (my !== req) return;
        results = r.results; note(r.results.length ? '' : 'لا نتائج'); fill('<div class="pgrid">' + r.results.map(podTile).join('') + '</div>');
      }, function () { if (my === req) note('تعذّر البحث. تحقق من الاتصال.'); });
    }, 450);
  }
  var results = [];
  function savePos(st, v) {
    if (!st || st.once) return;
    if (v === undefined) { v = Math.floor(RS.audio.currentTime || 0); if (v < 5) return; }
    delete pos[st.id]; pos[st.id] = v;
    var ks = Object.keys(pos); if (ks.length > 300) delete pos[ks[0]];
    save('podPos', pos);
  }
  H.station = function (id) { return id === 'adhan' ? R.ADHAN : eps.filter(function (e) { return e.id === id; })[0]; };
  H.podFav = function (s) { return isSub(s.show); };
  H.toggleSub = function (id) { if (id) toggleSub(id); };
  H.leave = function (st) { if (pos[st.id] !== -1) savePos(st); };   // لا نمحو علامة «سمعتها» عند الانتقال للتالية
  function neighbour(d) { var i = S.current ? eps.map(function (e) { return e.id; }).indexOf(S.current.id) : -1; return i < 0 ? null : eps[i + d]; }
  H.step = function (d) { var n = neighbour(d); if (n) RS.play(n); else RS.toast(d > 0 ? 'هذه آخر حلقة' : 'هذه أول حلقة'); };
  H.ended = function (st) {
    if (st.once) { var b = before; before = null; if (b) { RS.play(b); return true; } return false; }
    savePos(st, -1);
    var n = neighbour(-1);                                   // الحلقة الأحدث التالية
    if (n) { RS.play(n); return true; }
    return false;
  };
  function paintSeek() {
    var c = S.current, pod = !!(c && c.pod && !c.once);
    $('np-seek').classList.toggle('hidden', !pod);
    document.body.classList.toggle('np-pod', pod);
    if (!pod) { if (RS.audio.playbackRate !== 1) RS.audio.playbackRate = 1; return; }
    var d = RS.audio.duration > 0 && isFinite(RS.audio.duration) && !RS.isHolding() ? RS.audio.duration : c.dur, t = RS.isHolding() ? 0 : RS.audio.currentTime;
    if (S.state === 'idle' || (S.state === 'buffering' && !t)) t = Math.max(0, pos[c.id] || 0);
    if (!dragging) { $('np-range').value = d ? Math.round(t / d * 1000) : 0; $('np-cur').textContent = P.clock(t); }
    $('np-dur').textContent = d ? P.clock(d) : '';
    $('np-rate').textContent = rate + '×';
  }

  // ========== المزامنة بين الجوالات ==========
  H.extraGet = function () { return { lists: RS.lists ? RS.lists.get() : {}, rate: RS.rate ? RS.rate.get() : {}, pods: subs }; };
  H.extraSet = function (x, merge) {
    var l = x.lists || {}, r = x.rate || {}, p = Array.isArray(x.pods) ? x.pods : [];
    if (merge) {
      var ml = RS.lists.get(); Object.keys(ml).forEach(function (k) { l[k] = (l[k] || []).concat(ml[k].filter(function (i) { return (l[k] || []).indexOf(i) < 0; })); });
      var mr = RS.rate.get(); Object.keys(mr).forEach(function (k) { if (!r[k]) r[k] = mr[k]; });
      p = p.concat(subs.filter(function (s) { return !p.some(function (y) { return y.id === s.id; }); }));
    }
    RS.lists.set(l); RS.rate.set(r); subs = p; save('podSubs', subs);
    RS.renderList();
  };
  function paintSync() {
    var c = load('syncCode', ''), ok = /^\d{10}$/.test(c);
    paintGroups();
    $('sync-off').classList.toggle('hidden', ok); $('sync-on').classList.toggle('hidden', !ok);
    if (!ok) return;
    $('sync-num').textContent = c;
    if ($('sync-qr').getAttribute('data-c') === c) return;
    var draw = function () { var q = window.qrcode(0, 'M'); q.addData(location.origin + location.pathname + '?sync=' + c); q.make(); $('sync-qr').innerHTML = q.createSvgTag(5, 0); $('sync-qr').setAttribute('data-c', c); };
    if (window.qrcode) draw(); else { var s = document.createElement('script'); s.src = 'js/qrcode.js'; s.onload = draw; document.head.appendChild(s); }
  }
  function setGroup(c) { save('groupBase', null); save('syncCode', c); paintSync(); }   // بلا أساس: أول جولة تدمج
  function join(c) {
    if (!/^\d{10}$/.test(c)) { RS.toast('الرمز 10 أرقام'); return; }
    api('/sync/' + c).then(function () { setGroup(c); return RS.syncAll(); }).then(function (ok) { RS.toast(ok ? 'تمت المزامنة ✓' : 'حُفظ الرمز، وسأعيد المحاولة'); },
      function (e) { RS.toast(e.status === 404 ? 'الرمز غير معروف. تأكد منه' : e.status === 429 ? 'محاولات كثيرة. جرّب بعد 10 دقائق' : 'تعذّر الاتصال بالوسيط'); });
  }

  // ========== ألبوم شاشة التوقف ==========
  var photos = [], albBusy = false;
  function albCode() { var c = load('castCode', ''); return /^\d{10}$/.test(c) ? c : ''; }
  function renderAlb() {
    var c = albCode(); if (!c) return;
    $('alb-add').classList.toggle('hidden', !c);
    $('alb').innerHTML = c ? photos.map(function (p) { return '<div class="ph"><img alt="" loading="lazy" src="' + PROXY + '/album/' + c + '/' + p.id + '"><button data-del="' + p.id + '" aria-label="حذف الصورة">✕</button></div>'; }).join('') : '';
    if (!albBusy) $('alb-note').textContent = photos.length ? photos.length + ' من 30 صورة. لتظهر: إعدادات التلفاز ← شكل شاشة التوقف ← صورة.' : 'أضف صورك لتظهر على التلفاز وقت التوقف.';
  }
  function loadAlb() {
    var c = albCode(); renderAlb(); if (!c) return;
    api('/album/' + c).then(function (r) { photos = r.photos || []; renderAlb(); }, function (e) { $('alb-note').textContent = e.status === 404 ? 'افتح التطبيق على التلفاز مرة ليُفعَّل الرمز.' : 'تعذّر تحميل الألبوم.'; });
  }
  // 1920×1080: الأفقية تملأ الشاشة، والعمودية كاملة على خلفية مموّهة منها
  function shrink(file) {
    return new Promise(function (res, rej) {
      var u = URL.createObjectURL(file), im = new Image();
      im.onerror = function () { URL.revokeObjectURL(u); rej(new Error('decode')); };
      im.onload = function () {
        var W = 1920, HH = 1080, cv = document.createElement('canvas'), x = cv.getContext('2d'), w = im.naturalWidth, h = im.naturalHeight;
        cv.width = W; cv.height = HH;
        var cover = function (src, sw0, sh0) { var k = Math.max(W / sw0, HH / sh0); x.drawImage(src, (W - sw0 * k) / 2, (HH - sh0 * k) / 2, sw0 * k, sh0 * k); };
        if (w / h > 1.25) cover(im, w, h);
        else {
          var t = document.createElement('canvas'); t.width = 32; t.height = Math.max(1, Math.round(32 * h / w)); t.getContext('2d').drawImage(im, 0, 0, t.width, t.height);
          x.imageSmoothingQuality = 'high'; cover(t, t.width, t.height);
          x.fillStyle = 'rgba(0,0,0,.55)'; x.fillRect(0, 0, W, HH);
          var k = Math.min(W / w, HH / h); x.drawImage(im, (W - w * k) / 2, (HH - h * k) / 2, w * k, h * k);
        }
        URL.revokeObjectURL(u);
        (function enc(q) { cv.toBlob(function (b) { if (!b) rej(new Error('encode')); else if (b.size > 1400000 && q > 0.5) enc(q - 0.12); else res(b); }, 'image/jpeg', q); })(0.86);
      };
      im.src = u;
    });
  }
  function upload(files) {
    var c = albCode(), done = 0, bad = 0, full = false; files = Array.prototype.slice.call(files);
    if (!c || albBusy || !files.length) return;
    albBusy = true; $('alb-add').disabled = true;
    files.reduce(function (p, f, i) {
      return p.then(function () {
        if (full) return;
        $('alb-note').textContent = 'جاري رفع الصورة ' + (i + 1) + ' من ' + files.length + '…';
        return shrink(f).then(function (b) { return api('/album/' + c, { method: 'POST', headers: { 'content-type': 'image/jpeg' }, body: b }, 60000); })
          .then(function () { done++; }, function (e) { if (e.status === 409 || e.status === 507) full = true; else bad++; });
      });
    }, Promise.resolve()).then(function () {
      albBusy = false; $('alb-add').disabled = false; $('alb-file').value = '';
      RS.toast(full ? 'الألبوم ممتلئ (30 صورة). رُفع ' + done : bad ? 'رُفع ' + done + '، وفشل ' + bad : 'رُفعت ' + done + ' صورة ✓');
      loadAlb();
    });
  }

  // ========== عام ==========
  function count(n, one, two, few, many) { return n === 0 ? RS.T('لا يوجد') : n === 1 ? one : n === 2 ? two : n + ' ' + (n % 100 >= 3 && n % 100 <= 10 ? few : many); }
  // القيمة الحالية بجانب اسم كل مجموعة، كي تُعرف دون فتحها
  function paintGroups() {
    var x = load('x', {}), slots = load('slots', {}), pf = load('prefs', {}), city = R.city(RM.city) || R.city('damascus');
    var auto = (x.news && x.news.on) || Object.keys(slots).some(function (k) { return slots[k]; });
    var v = {
      look: RS.T(pf.theme === 'black' ? 'أسود تماماً' : 'داكن'),
      ramadan: RS.T(city.name),
      sync: RS.T(/^\d{10}$/.test(load('syncCode', '')) ? 'مفعّلة' : 'غير مفعّلة'),
      remind: count(load('reminders', []).length, 'تذكير واحد', 'تذكيران', 'تذكيرات', 'تذكيراً'),
      auto: RS.T(auto ? 'مفعّل' : 'معطّل'),
      songs: count(load('songs', []).length, 'أغنية واحدة', 'أغنيتان', 'أغانٍ', 'أغنية'),
      data: count(S.all.filter(function (s) { return !RS.deadIds[s.id]; }).length, 'محطة واحدة', 'محطتان', 'محطات', 'محطة'),
      backup: { ar: 'عربي', en: 'English', de: 'Deutsch' }[x.lang || 'ar'],
      about: '3.2'
    };
    Object.keys(v).forEach(function (k) { $('gv-' + k).textContent = v[k]; });
  }
  function openGroup(id) { $('prefs-btn').click(); $(id).open = true; setTimeout(function () { $(id).scrollIntoView({ block: 'start' }); }, 60); }

  function start() {
    S = RS.S;
    var ps = H.settings; H.settings = function () { if (ps) ps(); paintRmd(); paintSync(); paintGroups(); };
    // التغيير داخل مجموعة (أو وصول رد من الوسيط) ينعكس عند إغلاقها أو لمس أي شيء
    ['click', 'change', 'toggle'].forEach(function (e) { $('prefs-sheet').addEventListener(e, function () { setTimeout(paintGroups, 0); }, true); });
    var pp = H.player; H.player = function () { if (pp) pp(); paintSeek(); };
    // قسم واحد مفتوح في كل مرة
    Array.prototype.forEach.call(document.querySelectorAll('.grp'), function (d) {
      d.addEventListener('toggle', function () { if (d.open) Array.prototype.forEach.call(document.querySelectorAll('.grp[open]'), function (o) { if (o !== d) o.open = false; }); });
    });
    // رمضان
    on('rmd-city', 'change', function () {
      RM.city = this.value; save('rmd', RM); card();
      ['iftar', 'imsak'].forEach(function (k) { if (RM.push[k]) pushFor(k, true).catch(function () { RS.toast('تعذّر تحديث مدينة الإشعار'); }); });
    });
    on('rmd-adhan', 'click', function () { RM.adhan = !RM.adhan; save('rmd', RM); paintRmd(); });
    on('rmd-push-iftar', 'click', function () { togglePush('iftar'); });
    on('rmd-push-imsak', 'click', function () { togglePush('imsak'); });
    setInterval(card, 1000); card();
    // البودكاست
    function shows() { $('pod-q').value = ''; renderShows(); }
    var hp = H.page;
    H.page = function (page, again) { if (hp) hp(page, again); if (page === 'pods' && (again || !$('pods').firstChild)) shows(); };
    H.tv = loadAlb;
    on('pod-back', 'click', function () { shows(); $('scroll').scrollTop = showsY; RS.enter($('page-pods')); });
    on('pod-sub', 'click', function () { if (show) { toggleSub(show.id); paintSub(show.id); } });
    $('home-pods').innerHTML = known().slice(0, 10).map(podTile).join(''); RS.hydrateLogos($('home-pods'));
    on('pod-q', 'input', searchPods);
    document.addEventListener('click', function (e) {
      var r = e.target.closest('[data-pod]'); if (!r) return;
      var id = +r.getAttribute('data-pod'), p = known().concat(results).filter(function (x) { return x.id === id; })[0];
      if (!p) return;
      if (S.page !== 'pods') { RS.go('pods'); show = null; }
      openShow(p);
    });
    on('np-back', 'click', function () { RS.seekBy(-15); paintSeek(); });
    on('np-fwd', 'click', function () { RS.seekBy(30); paintSeek(); });
    on('np-rate', 'click', function () { rate = RATES[(RATES.indexOf(rate) + 1) % RATES.length]; save('podRate', rate); RS.audio.playbackRate = rate; paintSeek(); });
    on('np-range', 'input', function () { dragging = true; var d = RS.audio.duration; if (d > 0 && isFinite(d)) $('np-cur').textContent = P.clock(this.value / 1000 * d); });
    on('np-range', 'change', function () { var d = RS.audio.duration; dragging = false; if (d > 0 && isFinite(d) && !RS.isHolding()) RS.audio.currentTime = this.value / 1000 * d; paintSeek(); });
    RS.audio.addEventListener('loadedmetadata', function () {
      var c = S.current; if (!c || !c.pod || c.once || RS.isHolding()) return;
      var p = pos[c.id]; if (p > 0 && (!(RS.audio.duration > 0) || p < RS.audio.duration - 15)) RS.audio.currentTime = p;
      RS.audio.playbackRate = rate;
    });
    RS.audio.addEventListener('timeupdate', function () {
      var c = S.current; if (!c || !c.pod || S.state !== 'playing' || RS.isHolding()) return;
      paintSeek();
      if (Date.now() - posAt > 8000) { posAt = Date.now(); savePos(c); }
    });
    window.addEventListener('pagehide', function () { var c = S.current; if (c && c.pod && S.state === 'playing' && !RS.isHolding()) savePos(c); });
    // المزامنة
    on('sync-new', 'click', function () { api('/sync/new', { method: 'POST' }).then(function (r) {
      return RS.syncAll().then(function (ok) { if (ok && load('extraAt', 0) <= 1) save('extraAt', Date.now()); setGroup(r.code); return RS.syncAll(); });   // قائمتنا هي أساس المجموعة، والمنضمّ يدمجها عنده
    }).then(function () { RS.toast('الرمز جاهز ✓'); }, function () { RS.toast('تعذّر إنشاء الرمز'); }); });
    on('sync-join', 'click', function () { join($('sync-code').value.replace(/\D/g, '')); });
    on('sync-now', 'click', function () { RS.syncAll().then(function (ok) { RS.toast(ok ? 'تمت المزامنة ✓' : 'تعذّرت المزامنة'); }); });
    on('sync-leave', 'click', function () { setGroup(''); RS.toast('توقفت المزامنة على هذا الجوال'); });
    var m = /[?&]sync=(\d{10})/.exec(RS.bootSearch || location.search);
    if (m) { try { history.replaceState(null, '', location.pathname); } catch (e) { /* ignore */ } join(m[1]); }
    // الألبوم
    on('alb-add', 'click', function () { $('alb-file').click(); });
    on('alb-file', 'change', function () { upload(this.files); });
    on('alb', 'click', function (e) {
      var b = e.target.closest('[data-del]'); if (!b || !confirm('حذف هذه الصورة من الألبوم؟')) return;
      api('/album/' + albCode() + '/' + b.getAttribute('data-del') + '/delete', { method: 'POST' }).then(loadAlb, function () { RS.toast('تعذّر الحذف'); });
    });
    RS.renderPlayer();
  }
  if (RS.ready) start(); else { var prev = RS.onReady; RS.onReady = function () { if (prev) prev(); start(); }; }
})();
