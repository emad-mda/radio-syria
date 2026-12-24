// منطق مشترك بين التلفاز والأيفون (tools/build-proxy.mjs ينسخه إلى iphone-app/js): بلا واجهة.
//   RSCore.similar     أقرب محطة بديلة عند تعطّل محطة
//   RSCore.ramadan     مواقيت الإفطار والإمساك والعدّ التنازلي
//   RSCore.pod         تحويل حلقة بودكاست إلى «محطة» يفهمها المشغّل
(function () {
  'use strict';

  // ---------- محطة مشابهة ----------
  var KIND = {
    quran: /قرآن|قران|quran|تلاوة/i,
    news: /أخبار|اخبار|إخبار|news|talk/i,
    tarab: /طرب|فيروز|زمان|تراث/i,
    music: /موسيق|أغان|اغان|أجنبي|music|pop|hits/i
  };
  function kinds(s) { var t = [s.name, s.en, s.genre].join(' '); return Object.keys(KIND).filter(function (k) { return KIND[k].test(t); }); }
  // opts: bad(id) محطة معطّلة · fav(id) مفضلة · heard(id) ثواني استماع
  function similar(s, list, opts) {
    opts = opts || {};
    var mine = kinds(s), quran = mine.indexOf('quran') >= 0, best = null, top = -1;
    list.forEach(function (c) {
      if (c.id === s.id || c.pod || (opts.bad && opts.bad(c.id))) return;
      var k = kinds(c);
      if (quran !== (k.indexOf('quran') >= 0)) return;            // القرآن لا يُستبدل إلا بقرآن، والعكس
      var score = 0;
      mine.forEach(function (x) { if (k.indexOf(x) >= 0) score += 5; });
      if (s.genre && c.genre === s.genre) score += 3;
      if ((c.cat || 'syria') === (s.cat || 'syria')) score += 3;
      if (s.gov && c.gov === s.gov) score += 2;
      if (opts.fav && opts.fav(c.id)) score += 2;
      if (opts.heard) score += Math.min(2, opts.heard(c.id) / 3600);
      if (score > top) { top = score; best = c; }
    });
    return best;
  }

  // ---------- رمضان ----------
  // المغرب والفجر يُحسبان محلياً (مكتبة adhan)، فلا يُرسل الموقع إلى أي خادم
  var CITIES = [
    ['damascus', 'دمشق', 33.5138, 36.2765], ['aleppo', 'حلب', 36.2021, 37.1343], ['homs', 'حمص', 34.7324, 36.7137],
    ['hama', 'حماة', 35.1318, 36.7578], ['latakia', 'اللاذقية', 35.5317, 35.7901], ['tartus', 'طرطوس', 34.889, 35.8866],
    ['idlib', 'إدلب', 35.9306, 36.6339], ['daraa', 'درعا', 32.6189, 36.1021], ['suwayda', 'السويداء', 32.709, 36.5695],
    ['deir', 'دير الزور', 35.3359, 40.1408], ['raqqa', 'الرقة', 35.9594, 38.9981], ['hasakah', 'الحسكة', 36.5024, 40.7477],
    ['qamishli', 'القامشلي', 37.0522, 41.2316],
    ['beirut', 'بيروت', 33.8938, 35.5018], ['amman', 'عمّان', 31.9539, 35.9106], ['istanbul', 'إسطنبول', 41.0082, 28.9784],
    ['gaziantep', 'غازي عنتاب', 37.0662, 37.3833], ['makkah', 'مكة المكرمة', 21.4225, 39.8262], ['dubai', 'دبي', 25.2048, 55.2708], ['cairo', 'القاهرة', 30.0444, 31.2357],
    ['berlin', 'برلين', 52.52, 13.405], ['hamburg', 'هامبورغ', 53.5511, 9.9937], ['munich', 'ميونخ', 48.1351, 11.582],
    ['cologne', 'كولونيا', 50.9375, 6.9603], ['frankfurt', 'فرانكفورت', 50.1109, 8.6821], ['stuttgart', 'شتوتغارت', 48.7758, 9.1829],
    ['dortmund', 'دورتموند', 51.5136, 7.4653], ['essen', 'إيسن', 51.4556, 7.0116], ['leipzig', 'لايبزيغ', 51.3397, 12.3731],
    ['bremen', 'بريمن', 53.0793, 8.8017], ['hanover', 'هانوفر', 52.3759, 9.732], ['nuremberg', 'نورنبرغ', 49.4521, 11.0767],
    ['vienna', 'فيينا', 48.2082, 16.3738], ['stockholm', 'ستوكهولم', 59.3293, 18.0686], ['amsterdam', 'أمستردام', 52.3676, 4.9041], ['paris', 'باريس', 48.8566, 2.3522], ['london', 'لندن', 51.5074, -0.1278]
  ].map(function (c) { return { id: c[0], name: c[1], lat: c[2], lng: c[3] }; });
  function city(id) { return CITIES.filter(function (c) { return c.id === id; })[0]; }

  // التاريخ الهجري (أم القرى). dayShift ±1 لمن يصوم حسب رؤية مختلفة
  function hijri(d, shift) {
    try {
      var o = {}, x = new Date(d.getTime() + (shift || 0) * 864e5);
      new Intl.DateTimeFormat('en-u-ca-islamic-umalqura', { month: 'numeric', day: 'numeric' }).formatToParts(x)
        .forEach(function (p) { if (p.type === 'month') o.m = +p.value; if (p.type === 'day') o.d = +p.value; });
      return o;
    } catch (e) { return { m: 0, d: 0 }; }
  }
  function isRamadan(d, shift) { return hijri(d || new Date(), shift).m === 9; }

  var IMSAK_MIN = 10;                              // الإمساك قبل الفجر بعشر دقائق (احتياط متعارف عليه)
  function times(place, date) {
    var A = window.adhan;
    if (!A || !place) return null;
    var co = new A.Coordinates(place.lat, place.lng), p = A.CalculationMethod.MuslimWorldLeague();
    p.highLatitudeRule = A.HighLatitudeRule.recommended(co);
    var t = new A.PrayerTimes(co, date, p);
    return { imsak: new Date(t.fajr.getTime() - IMSAK_MIN * 60000), fajr: t.fajr, sunrise: t.sunrise, dhuhr: t.dhuhr, asr: t.asr, maghrib: t.maghrib, isha: t.isha };
  }
  // الموعد القادم: { k: 'iftar' | 'imsak', at: Date }
  function next(place, now) {
    now = now || new Date();
    var t = times(place, now);
    if (!t || isNaN(t.maghrib)) return null;
    if (now < t.imsak) return { k: 'imsak', at: t.imsak };
    if (now < t.maghrib) return { k: 'iftar', at: t.maghrib };
    var n = times(place, new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 12));
    return { k: 'imsak', at: n.imsak };
  }
  function p2(n) { return (n < 10 ? '0' : '') + n; }
  function left(ms) { var s = Math.max(0, Math.floor(ms / 1000)); return Math.floor(s / 3600) + ':' + p2(Math.floor(s / 60) % 60) + ':' + p2(s % 60); }
  function hm(d) { return p2(d.getHours()) + ':' + p2(d.getMinutes()); }
  var ADHAN = {
    id: 'adhan', name: 'أذان المغرب', en: 'Adhan', mono: 'أذان', cat: 'adhan', gov: '', genre: 'حان الآن موعد الإفطار', color: '#e8c36a',
    urls: ['https://cdn.aladhan.com/audio/adhans/a4.mp3', 'https://cdn.aladhan.com/audio/adhans/a1.mp3'], pod: true, once: true, codec: '', bitrate: 0
  };

  // ---------- البودكاست ----------
  // المعرّف pod:<رقم البرنامج>:<مفتاح الحلقة> يكفي ليجدها الجهاز الآخر
  function podStation(show, ep) {
    return {
      id: 'pod:' + show.id + ':' + ep.k, name: ep.t, en: show.title, mono: 'بودكاست', cat: 'pod', gov: show.title, genre: 'بودكاست', color: '#e8c36a',
      urls: [ep.u], logo: ep.i || show.image || '', codec: '', bitrate: 0, pod: true, dur: ep.d || 0, show: show.id
    };
  }
  function clock(s) { s = Math.max(0, Math.floor(s || 0)); var h = Math.floor(s / 3600); return (h ? h + ':' + p2(Math.floor(s / 60) % 60) : Math.floor(s / 60)) + ':' + p2(s % 60); }

  window.RSCore = {
    similar: similar, kinds: kinds,
    ramadan: { CITIES: CITIES, city: city, hijri: hijri, isRamadan: isRamadan, times: times, next: next, left: left, hm: hm, ADHAN: ADHAN },
    pod: { station: podStation, clock: clock }
  };
})();
