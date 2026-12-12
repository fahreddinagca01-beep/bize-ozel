/* Ortak listeler: "2027 dileklerimiz", "Birlikte yapacaklarımız" ve anı defteri. İki telefon aynı listeyi görür.
   Mesajlar kalp kanalından (kalp.js) şifreli gider. Her öğe son değişiklik zamanıyla birleşir (son değiştiren geçerli).
   Değişiklik anında gider; ayrıca açılışta kısa bir özet gider, karşı taraf eksik ya da eski olanı gönderir.
   Sunucu mesajı 12 saat tuttuğu için özet en az 6 saatte bir yenilenir. */
(function () {
  "use strict";
  var B = window.BZ, K = window.KALP, te = new TextEncoder();
  var MAX = { plan: 100, dilek: 80, ani: 80 }, LEN = { plan: 80, dilek: 140, ani: 600 }, LISTE = ["dilek", "plan", "ani"], OZET_ARA = 6 * 3600000, CEVAP_ARA = 2 * 60000, DAY = 86400000, YIL = 2027;
  var EMO = ["⭐", "✈️", "🏡", "💍", "🎓", "💪", "📚", "🌍", "🐶", "🎉", "💰", "🌸"];

  var st = B.state;
  if (!st.ortak) st.ortak = { plan: {}, dilek: {}, ozet: {}, degisti: {} };
  var O = st.ortak;
  O.degisti = O.degisti || {}; O.ozet = O.ozet || {}; O.ani = O.ani || {};
  var ANI_EMO = ["📸", "💗", "🌸", "🌙", "☕", "🍽️", "🎬", "🌊", "✈️", "🎉", "🌼", "🥰"];

  // Eski, yalnız bu telefonda duran planları bir kez ortak listeye taşı
  if (!O.tasindi) {
    var now = Date.now();
    (st.added || []).forEach(function (t, i) {
      var id = "e" + K.me().charAt(0) + i;
      O.plan[id] = { id: id, a: K.me(), x: String(t).slice(0, 80), d: (st.todos || {})["a" + i] ? 1 : 0, u: now, c: now + i };
    });
    Object.keys(st.todos || {}).forEach(function (k) { if (k.charAt(0) === "c" && st.todos[k]) O.plan[k] = { id: k, d: 1, u: now }; });
    O.tasindi = 1; O.degisti.plan = 1; B.save();
  }

  function nid() { return Math.floor(Date.now() / 1000).toString(36) + Math.random().toString(36).slice(2, 5); }
  function sec36(u) { return Math.floor(u / 1000).toString(36); }
  function tyl(name) {
    // Türkçe iyelik eki: Faho'nun, Hayatım'ın
    var v = (name.toLocaleLowerCase("tr").match(/[aeıioöuü](?=[^aeıioöuü]*$)/) || ["a"])[0];
    var e = { a: "ın", "ı": "ın", e: "in", i: "in", o: "un", u: "un", "ö": "ün", "ü": "ün" }[v];
    return name + "'" + (/[aeıioöuü]$/i.test(name) ? "n" : "") + e;
  }
  function clean(l, it) {
    if (!it || typeof it.id !== "string" || it.id.length > 20 || !(it.u > 0)) return null;
    var o = { id: it.id, u: +it.u, d: it.d ? 1 : 0 };
    if (it.s) o.s = 1;
    if (it.a === "faho" || it.a === "o") o.a = it.a;
    if (typeof it.x === "string") o.x = it.x.slice(0, LEN[l]);
    if (typeof it.e === "string") o.e = it.e.slice(0, 8);
    if (typeof it.b === "string") o.b = it.b.slice(0, 60);
    if (typeof it.t === "string" && /^\d{4}-\d{2}-\d{2}$/.test(it.t)) o.t = it.t;
    if (it.c > 0) o.c = +it.c;
    return o;
  }
  function put(l, it) {
    var L = O[l], old = L[it.id];
    if (old && old.u >= it.u) return false;
    L[it.id] = it; return true;
  }
  // Silinenler 30 gün sonra listeden çıkar; liste sınırı özet mesajını küçük tutar
  function trim(l) {
    var L = O[l];
    Object.keys(L).forEach(function (k) { if (L[k].s && Date.now() - L[k].u > 30 * DAY) delete L[k]; });
    var keys = Object.keys(L).sort(function (a, b) { return (L[a].s ? 0 : 1) - (L[b].s ? 0 : 1) || L[a].u - L[b].u; });
    if (keys.length > MAX[l]) keys.slice(0, keys.length - MAX[l]).forEach(function (k) { delete L[k]; });
  }

  // ---------- Gönderme ----------
  function sendItems(l, items) {
    var batch = [], size = 0, jobs = [];
    function flush() { if (batch.length) jobs.push(K.send({ k: K.me(), tip: "ortak", l: l, it: batch })); batch = []; size = 0; }
    items.forEach(function (it) {
      var n = te.encode(JSON.stringify(it)).length;
      if (size + n > 1800) flush();
      batch.push(it); size += n;
    });
    flush();
    return Promise.all(jobs);
  }
  function sendOzet(l) {
    var h = {}, L = O[l];
    Object.keys(L).forEach(function (k) { h[k] = sec36(L[k].u); });
    O.ozet[l] = Date.now(); B.save();
    return K.send({ k: K.me(), tip: "ortak-ozet", l: l, h: h }).then(function () { delete O.degisti[l]; B.save(); });
  }
  function change(l, it) {
    it.u = Date.now(); O[l][it.id] = it; trim(l); O.degisti[l] = 1; B.save();
    paint(true);
    if (window.BUGUN) BUGUN.aktif();
    sendItems(l, [it]).catch(function () {});
  }

  // ---------- Alma ----------
  K.on("ortak", function (d, m) {
    var l = d.l; if (LISTE.indexOf(l) < 0 || !Array.isArray(d.it)) return;
    var yeni = null, ch = false;
    d.it.slice(0, 60).forEach(function (x) {
      var it = clean(l, x); if (!it) return;
      var vardi = !!O[l][it.id];
      if (put(l, it)) { ch = true; if (!vardi && it.x && !it.s && it.a !== K.me()) yeni = it; }
    });
    if (!ch) return;
    trim(l); B.save(); paint();
    if (yeni && m.time * 1000 > Date.now() - 90000) {
      K.toast(l === "dilek" ? (yeni.e || "⭐") + " " + K.name(yeni.a) + " " + YIL + " için bir dilek ekledi" :
        l === "ani" ? (yeni.e || "📸") + " " + K.name(yeni.a) + " anı defterine yazdı" : "✨ " + K.name(yeni.a) + " yeni bir plan ekledi");
      var el = B.app.querySelector("#" + l); if (el) B.hearts(el);
    }
  }, function () {
    LISTE.forEach(function (l) {
      if (O.degisti[l] || Date.now() - (O.ozet[l] || 0) > OZET_ARA) sendOzet(l).catch(function () {});
    });
  });

  K.on("ortak-ozet", function (d) {
    var l = d.l; if (LISTE.indexOf(l) < 0 || !d.h || typeof d.h !== "object") return;
    var L = O[l], gonder = [], eksik = false;
    Object.keys(L).forEach(function (k) {
      var o = d.h[k] ? parseInt(d.h[k], 36) : -1;
      if (Math.floor(L[k].u / 1000) > o) gonder.push(L[k]);
    });
    Object.keys(d.h).forEach(function (k) {
      if (!L[k] || parseInt(d.h[k], 36) > Math.floor(L[k].u / 1000)) eksik = true;
    });
    if (gonder.length) sendItems(l, gonder).catch(function () {});
    // Onda olup bende olmayan ya da daha yeni olan var: kendi özetimi gönderirim, o da eksikleri yollar
    if (eksik && Date.now() - (O.ozet[l] || 0) > CEVAP_ARA) sendOzet(l).catch(function () {});
  });

  // ---------- Ekran: 2027 dileklerimiz ----------
  function wishes() { return Object.keys(O.dilek).map(function (k) { return O.dilek[k]; }).filter(function (x) { return x.x && !x.s; }); }
  function countdown() {
    var n = new Date(), t = new Date(YIL, 0, 1);
    if (n >= t) return n.getFullYear() === YIL ? YIL + "'deyiz 🎉" : "";
    var g = Math.ceil((t - n) / DAY);
    return "Yeni yıla " + g + " gün";
  }
  function wishCard(w) {
    var mine = w.a === K.me();
    return '<div class="wish' + (w.d ? " done" : "") + '"><span class="w-emo">' + B.esc(w.e || "⭐") + '</span><p>' + B.esc(w.x) + '</p>' +
      '<div class="w-act"><button data-wd="' + B.esc(w.id) + '" class="w-ok">' + (w.d ? "Gerçekleşti ✨" : "Gerçekleşti mi?") + '</button>' +
      (mine ? '<button data-wx="' + B.esc(w.id) + '" class="w-del" aria-label="Sil">✕</button>' : "") + '</div></div>';
  }

  // ---------- Yılbaşı ağacı: her dilek ağaçta bir süs ----------
  // Süs yerleri (ağaç çizimi 300×380 birimlik); sıra, az dilekte bile süsler ağaca yayılsın diye karışıktır
  var YER = [[130, 120], [170, 122], [112, 165], [150, 160], [188, 166], [95, 205], [130, 200], [170, 203], [205, 207],
    [80, 238], [118, 234], [150, 240], [184, 233], [221, 239], [64, 276], [100, 272], [135, 279], [168, 271], [203, 278], [238, 274],
    [52, 306], [90, 304], [127, 309], [163, 303], [200, 308], [242, 305]];
  var SIRA = []; for (var si = 0; si < YER.length; si++) SIRA.push(YER[(si * 7 + 11) % YER.length]);
  // Ana ekran ağacı için sabit süsler (dilek ağacında süsler dileklerden gelir)
  function susler() {
    var r = [["#ff7a86", "#c8102e", "#5e0613"], ["#fff0b8", "#e1a827", "#6e4705"], ["#bfe0ff", "#2f74c8", "#0e2f5e"], ["#ffffff", "#c9d2dc", "#5c6672"]];
    var yer = [[128, 118, 0], [172, 128, 1], [108, 170, 2], [158, 176, 0], [196, 164, 3], [92, 222, 1], [136, 228, 3], [176, 218, 0], [214, 230, 2],
      [70, 284, 0], [110, 292, 1], [150, 280, 2], [190, 290, 3], [232, 282, 1]];
    var d = r.map(function (c, i) {
      return '<radialGradient id="sg' + i + '" cx=".36" cy=".3" r=".75"><stop offset="0" stop-color="' + c[0] + '"/><stop offset=".55" stop-color="' + c[1] + '"/><stop offset="1" stop-color="' + c[2] + '"/></radialGradient>';
    }).join("");
    return "<defs>" + d + "</defs>" + yer.map(function (p) {
      return '<g><rect x="' + (p[0] - 2.5) + '" y="' + (p[1] - 11) + '" width="5" height="4" rx="1" fill="#d9b24a"/><circle cx="' + p[0] + '" cy="' + p[1] + '" r="8" fill="url(#sg' + p[2] + ')"/>' +
        '<circle cx="' + (p[0] - 2.6) + '" cy="' + (p[1] - 3) + '" r="2" fill="#fff" opacity=".85"/></g>';
    }).join("");
  }
  function agacSvg(sus) {
    var isik = "", renk = ["#ff5a5f", "#ffd54f", "#7ee0a8", "#8ec5ff", "#ff9ad5"];
    // Işık zincirleri: her katta hafif sarkan bir çizgi boyunca
    [[100, 112, 205, 140, 7], [78, 178, 226, 214, 9], [58, 246, 246, 286, 11], [40, 296, 262, 320, 12]].forEach(function (z, r) {
      for (var i = 0; i < z[4]; i++) {
        var t = i / (z[4] - 1), x = z[0] + (z[2] - z[0]) * t, y = z[1] + (z[3] - z[1]) * t + Math.sin(t * Math.PI) * 9;
        isik += '<circle class="t-l" cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" r="2.6" fill="' + renk[(i + r) % 5] + '" style="animation-delay:' + ((i * 0.37 + r * 0.2) % 1.6).toFixed(2) + 's"/>';
      }
    });
    // Bir kat: kenarları dal uçları gibi tırtıklı, alt kenarı sarkık; sağ yarı gölgede, alt kenarda kar
    function kat(ax, ay, by, hw, id) {
      var l = 150 - hw, r = 150 + hw, s = hw / 2, n = Math.max(5, Math.round((by - ay) / 16));
      // Tepeden tabana kenar noktaları; ters: tabandan tepeye
      function kenar(x2, yon, ters) {
        var p = [];
        for (var k = 1; k < n; k++) {
          var t = k / n, x = ax + (x2 - ax) * t, y = ay + (by - ay) * t;
          p.push((x + yon * 7 * t).toFixed(1) + " " + (y + 3).toFixed(1), (x - yon * 2).toFixed(1) + " " + (y - 2).toFixed(1));
        }
        if (ters) p.reverse(); else p.push(x2 + " " + by);
        return p.map(function (q) { return " L" + q; }).join("");
      }
      var altSag = " Q" + (r - s * 0.4) + " " + (by + 15) + " " + (r - s) + " " + (by + 6) + " Q" + (150 + s * 0.6) + " " + (by + 18) + " 150 " + (by + 8);
      var alt = " Q" + (l + s * 0.4) + " " + (by + 15) + " " + (l + s) + " " + (by + 6) + " Q" + (150 - s * 0.6) + " " + (by + 18) + " 150 " + (by + 8) +
        " Q" + (150 + s * 0.6) + " " + (by + 18) + " " + (r - s) + " " + (by + 6) + " Q" + (r - s * 0.4) + " " + (by + 15) + " " + r + " " + by;
      var dal = "";
      for (var d = 1; d < n; d++) {
        var u = d / n, yy = ay + (by - ay) * u, xl = ax + (l - ax) * u, xr = ax + (r - ax) * u;
        dal += '<path d="M' + (xl + 6).toFixed(1) + " " + (yy + 4).toFixed(1) + " Q" + ((xl + 150) / 2).toFixed(1) + " " + (yy + 9).toFixed(1) + " 150 " + (yy + 2).toFixed(1) +
          " Q" + ((xr + 150) / 2).toFixed(1) + " " + (yy + 9).toFixed(1) + " " + (xr - 6).toFixed(1) + " " + (yy + 4).toFixed(1) + '" stroke="#0b3a22" stroke-width="1.2" fill="none" opacity=".35"/>';
      }
      return '<path d="M' + ax + " " + ay + kenar(l, -1) + alt + kenar(r, 1, true) + ' Z" fill="url(#tg' + id + ')"/>' + dal +
        '<path d="M' + ax + " " + ay + kenar(r, 1) + altSag + ' Z" fill="#06291a" opacity=".26"/>' +
        '<path d="M' + (l + 10) + " " + (by - 1) + " Q" + (l + s) + " " + (by + 10) + " " + (150 - 4) + " " + (by + 5) + '" stroke="#fff" stroke-width="3.2" stroke-linecap="round" fill="none" opacity=".6"/>';
    }
    return '<svg class="tree-svg" viewBox="0 0 300 380" aria-hidden="true"><defs>' +
      '<linearGradient id="tg1" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#3fae6a"/><stop offset="1" stop-color="#17683c"/></linearGradient>' +
      '<linearGradient id="tg2" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#37a362"/><stop offset="1" stop-color="#155f37"/></linearGradient>' +
      '<linearGradient id="tg3" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#2f975a"/><stop offset="1" stop-color="#125532"/></linearGradient>' +
      '<linearGradient id="tg4" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#2a8c53"/><stop offset="1" stop-color="#0f4a2b"/></linearGradient>' +
      '<linearGradient id="gov" x1="0" x2="1"><stop offset="0" stop-color="#8a5532"/><stop offset="1" stop-color="#4a2814"/></linearGradient>' +
      '<radialGradient id="yld" cx=".4" cy=".35" r=".7"><stop offset="0" stop-color="#fffbe0"/><stop offset=".45" stop-color="#ffd54a"/><stop offset="1" stop-color="#d68a0c"/></radialGradient>' +
      '<filter id="parla" x="-80%" y="-80%" width="260%" height="260%"><feGaussianBlur stdDeviation="5"/></filter>' +
      '<filter id="golge" x="-20%" y="-20%" width="140%" height="160%"><feGaussianBlur stdDeviation="6"/></filter></defs>' +
      '<ellipse cx="150" cy="356" rx="128" ry="14" fill="#000" opacity=".35" filter="url(#golge)"/>' +
      '<rect x="137" y="318" width="26" height="36" rx="3" fill="url(#gov)"/>' +
      kat(150, 150, 318, 130, 4) + kat(150, 106, 252, 106, 3) + kat(150, 66, 192, 81, 2) + kat(150, 32, 134, 56, 1) + isik + (sus ? susler() : "") +
      // Hediye kutuları
      '<g><rect x="62" y="326" width="48" height="34" rx="3" fill="#c8243c"/><rect x="62" y="326" width="48" height="34" rx="3" fill="url(#gov)" opacity=".08"/>' +
      '<rect x="82" y="326" width="8" height="34" fill="#f2c45a"/><rect x="62" y="338" width="48" height="7" fill="#f2c45a"/>' +
      '<path d="M86 326 q-14 -14 -16 -2 q2 6 16 2 q14 -14 16 -2 q-2 6 -16 2" fill="#f2c45a"/></g>' +
      '<g><rect x="186" y="334" width="40" height="26" rx="3" fill="#1f6fb8"/><rect x="203" y="334" width="6" height="26" fill="#f1f4ff"/>' +
      '<rect x="186" y="343" width="40" height="6" fill="#f1f4ff"/><path d="M206 334 q-11 -11 -13 -1 q2 5 13 1 q11 -11 13 -1 q-2 5 -13 1" fill="#f1f4ff"/></g>' +
      '<g><rect x="114" y="342" width="30" height="18" rx="2.5" fill="#2e9e62"/><rect x="126" y="342" width="6" height="18" fill="#ffdf8a"/></g>' +
      // Tepedeki yıldız
      '<g class="t-star"><circle cx="150" cy="26" r="16" fill="#ffd54a" opacity=".55" filter="url(#parla)"/>' +
      '<path d="M150 6 L155.9 19.6 L170.6 21 L159.5 30.8 L162.8 45.2 L150 37.6 L137.2 45.2 L140.5 30.8 L129.4 21 L144.1 19.6 Z" fill="url(#yld)" stroke="#c07a0a" stroke-width=".8"/></g></svg>';
  }
  function paintDilek() {
    var el = B.app.querySelector("#dilek"); if (!el) return;
    var all = wishes().sort(function (a, b) { return (a.c || a.u) - (b.c || b.u); });
    var benim = all.filter(function (w) { return w.a === K.me(); }), onun = all.filter(function (w) { return w.a === K.other(); });
    var olan = all.filter(function (w) { return w.d; }).length, pct = all.length ? Math.round(olan / all.length * 100) : 0;
    var on = K.name(K.other()), emo = st.dilekEmo || "⭐", sec = O.dilek[st.dilekSec] && !O.dilek[st.dilekSec].s ? O.dilek[st.dilekSec] : null;
    var h = '<div class="w27 fade"><div class="w27-sky" aria-hidden="true"></div>' +
      '<div class="w27-head"><small>' + B.esc(countdown()) + '</small><b class="script">' + YIL + '</b><span>Dilek ağacımız</span>' +
      '<p>Her dilek ağaçta bir süs. Dokun, oku.</p></div>';
    // Ağaç ve süsler (süs rengi yazana göre sabit: onun telefonu kırmızı, Faho altın; iki telefonda aynı görünür)
    h += '<div class="tree">' + agacSvg();
    all.forEach(function (w, i) {
      var y = SIRA[i % SIRA.length], tur = Math.floor(i / SIRA.length), x = y[0] + tur * 14, yy = y[1] + tur * 10;
      h += '<button class="orn ' + (w.a === "faho" ? "gold" : "red") + (w.d ? " done" : "") + (sec && sec.id === w.id ? " sel" : "") + '" data-wo="' + B.esc(w.id) + '" style="left:' +
        (x / 3).toFixed(2) + '%;top:' + (yy / 3.8).toFixed(2) + '%;animation-delay:-' + (i * 0.7 % 4).toFixed(1) + 's" aria-label="' + B.esc(w.x) + '"><i></i></button>';
    });
    h += '</div>';
    h += '<div class="t-legend"><span><i class="lg ' + (K.me() === "faho" ? "gold" : "red") + '"></i>Senin süslerin <b>' + benim.length + '</b></span>' +
      '<span><i class="lg ' + (K.other() === "faho" ? "gold" : "red") + '"></i>' + B.esc(tyl(on)) + ' süsleri <b>' + onun.length + '</b></span></div>';
    if (all.length) h += '<div class="w27-bar"><i><em style="width:' + pct + '%"></em></i><small>' + olan + ' / ' + all.length + ' gerçekleşti</small></div>';
    // Seçilen süsün dileği
    if (sec) h += '<div class="w-sel">' + '<small>' + (sec.a === K.me() ? "Senin dileğin" : B.esc(tyl(K.name(sec.a))) + " dileği") + '</small>' + wishCard(sec) + '</div>';
    else h += '<p class="w-tip">' + (all.length ? "Bir süse dokun, dileği oku ✨" : "Ağaç süslerini bekliyor. İlk dileğini as ⭐") + '</p>';
    if (all.length) h += '<details class="w-all"><summary>Tüm dilekleri listele (' + all.length + ')</summary><div class="w27-cols">' +
      '<section><h3><span class="w-dot me"></span>Senin dileklerin <em>' + benim.length + '</em></h3>' + (benim.length ? benim.map(wishCard).join("") : '<p class="w-empty">Henüz yok</p>') + '</section>' +
      '<section><h3><span class="w-dot"></span>' + B.esc(tyl(on)) + ' dilekleri <em>' + onun.length + '</em></h3>' + (onun.length ? onun.map(wishCard).join("") : '<p class="w-empty">Henüz yok</p>') + '</section></div></details>';
    h += '<div class="w27-add"><div class="w-emos">' + EMO.map(function (e) { return '<button data-we="' + e + '" class="' + (e === emo ? "on" : "") + '">' + e + '</button>'; }).join("") + '</div>' +
      '<textarea id="wNew" rows="2" maxlength="140" placeholder="' + YIL + ' için bir dileğim…">' + B.esc(st.dilekTaslak || "") + '</textarea>' +
      '<button class="btn" id="wAdd">Dileğimi ağaca as ' + B.esc(emo) + '</button></div></div>';
    var acikListe = el.querySelector("details.w-all") && el.querySelector("details.w-all").open;
    el.innerHTML = h;
    if (acikListe && el.querySelector("details.w-all")) el.querySelector("details.w-all").open = true;

    el.querySelectorAll("[data-wo]").forEach(function (b) {
      b.onclick = function () {
        st.dilekSec = st.dilekSec === b.dataset.wo ? "" : b.dataset.wo; B.save(); paintDilek();
        var s = el.querySelector(".w-sel"); if (s) s.scrollIntoView({ behavior: "smooth", block: "nearest" });
      };
    });
    el.querySelectorAll("[data-we]").forEach(function (b) { b.onclick = function () { st.dilekEmo = b.dataset.we; B.save(); paintDilek(); }; });
    var ta = el.querySelector("#wNew");
    ta.oninput = function () { st.dilekTaslak = ta.value; B.save(); };
    el.querySelector("#wAdd").onclick = function () {
      var v = ta.value.trim(); if (!v) { ta.focus(); return; }
      delete st.dilekTaslak;
      var w = { id: nid(), a: K.me(), x: v.slice(0, 140), e: emo, d: 0, c: Date.now() };
      st.dilekSec = w.id;
      change("dilek", w);
      var o = el.querySelector('[data-wo="' + w.id + '"]'); if (o) { o.classList.add("yeni"); B.hearts(o); }
      if (Date.now() - (O.bildirim || 0) > 10 * 60000) { O.bildirim = Date.now(); B.save(); K.notify(YIL + " için ağaca bir dilek astı ⭐"); }
    };
    el.querySelectorAll("[data-wd]").forEach(function (b) {
      b.onclick = function () {
        var w = O.dilek[b.dataset.wd]; if (!w) return;
        var c = JSON.parse(JSON.stringify(w)); c.d = w.d ? 0 : 1; change("dilek", c);
        if (c.d) { var o = el.querySelector('[data-wo="' + c.id + '"]'); B.hearts(o || b); }
      };
    });
    askDelete(el, "[data-wx]", "wx", "dilek");
  }

  // Silme iki dokunuşla: önce "Sil?" görünür, 3 saniye içinde yeniden dokunulursa silinir
  function askDelete(el, sel, key, l) {
    el.querySelectorAll(sel).forEach(function (b) {
      b.onclick = function () {
        if (!b.classList.contains("ask")) { b.classList.add("ask"); b.textContent = "Sil?"; setTimeout(function () { if (b.isConnected) { b.classList.remove("ask"); b.textContent = "✕"; } }, 3000); return; }
        var w = O[l][b.dataset[key]]; if (!w) return;
        var c = JSON.parse(JSON.stringify(w)); c.s = 1; change(l, c);
      };
    });
  }

  // ---------- Ekran: birlikte yapacaklarımız ----------
  function paintPlan() {
    var el = B.app.querySelector("#plan"); if (!el) return;
    var C = B.C || {}, list = (C.yapilacaklar || []).map(function (t, i) {
      var r = O.plan["c" + i] || {}; return { id: "c" + i, x: t, d: r.d, hazir: 1 };
    });
    Object.keys(O.plan).forEach(function (k) { var p = O.plan[k]; if (p.x && !p.s) list.push(p); });
    list.sort(function (a, b) { return (a.hazir ? 0 : 1) - (b.hazir ? 0 : 1) || (a.c || a.u || 0) - (b.c || b.u || 0); });
    var h = '<div class="card fade">';
    list.forEach(function (x) {
      var mine = x.a === K.me();
      h += '<div class="todo' + (x.d ? " done" : "") + '"><button data-t="' + B.esc(x.id) + '" aria-label="İşaretle">' + (x.d ? "✓" : "") + '</button><span>' + B.esc(x.x) +
        (x.a ? '<small class="t-who">' + (mine ? "Sen ekledin" : B.esc(K.name(x.a)) + " ekledi") + '</small>' : "") + '</span>' +
        (mine ? '<button class="t-del" data-tx="' + B.esc(x.id) + '" aria-label="Sil">✕</button>' : "") + '</div>';
    });
    h += '<div class="add"><input id="new" placeholder="Bir fikir ekle…" maxlength="80"><button id="addb" aria-label="Ekle">+</button></div></div>';
    el.innerHTML = h;
    el.querySelectorAll("[data-t]").forEach(function (b) {
      b.onclick = function () {
        var id = b.dataset.t, w = O.plan[id] ? JSON.parse(JSON.stringify(O.plan[id])) : { id: id };
        w.d = w.d ? 0 : 1; change("plan", w);
      };
    });
    askDelete(el, "[data-tx]", "tx", "plan");
    var inp = el.querySelector("#new");
    function add() {
      var v = inp.value.trim(); if (!v) return;
      change("plan", { id: nid(), a: K.me(), x: v.slice(0, 80), d: 0, c: Date.now() });
    }
    el.querySelector("#addb").onclick = add;
    inp.onkeydown = function (e) { if (e.key === "Enter") add(); };
  }

  // ---------- Ekran: anı defteri ----------
  // İçerik dosyasındaki anılar (fotoğraflı, yalnız okunur) + ikimizin uygulamadan yazdığı anılar
  var AYLAR = ["Ocak", "Şubat", "Mart", "Nisan", "Mayıs", "Haziran", "Temmuz", "Ağustos", "Eylül", "Ekim", "Kasım", "Aralık"];
  function tarihAd(t) { var p = t.split("-"); return +p[2] + " " + AYLAR[+p[1] - 1] + " " + p[0]; }
  function bugunIso() { var d = new Date(); return d.getFullYear() + "-" + ("0" + (d.getMonth() + 1)).slice(-2) + "-" + ("0" + d.getDate()).slice(-2); }
  function paintAni() {
    var el = B.app.querySelector("#ani"); if (!el) return;
    var sabit = ((B.C || {}).anilar || []), ortak = Object.keys(O.ani).map(function (k) { return O.ani[k]; }).filter(function (x) { return x.x && !x.s; });
    ortak.sort(function (a, b) { return (b.t || "").localeCompare(a.t || "") || (b.c || 0) - (a.c || 0); });
    var emo = st.aniEmo || "📸", acik = !!st.aniAcik, n = sabit.length + ortak.length;
    var h = '<div class="ani-add card fade' + (acik ? " open" : "") + '"><button class="ani-toggle" id="aToggle"><span class="at-ico">✍️</span><span><b>Yeni bir anı yaz</b><small>' +
      (n ? n + " anımız var · ikimiz de görürüz" : "İlk anımızı sen yaz") + '</small></span><span class="at-plus">' + (acik ? "−" : "+") + '</span></button>';
    if (acik) {
      h += '<div class="ani-form"><div class="w-emos">' + ANI_EMO.map(function (e) { return '<button data-ae="' + e + '" class="' + (e === emo ? "on" : "") + '">' + e + '</button>'; }).join("") + '</div>' +
        '<div class="ani-row"><input id="aBaslik" maxlength="60" placeholder="Başlık (ör. İlk kahvemiz)" value="' + B.esc(st.aniBaslik || "") + '">' +
        '<input id="aTarih" type="date" max="' + bugunIso() + '" value="' + B.esc(st.aniTarih || bugunIso()) + '"></div>' +
        '<textarea id="aMetin" rows="4" maxlength="600" placeholder="O gün neler oldu? Ne hissettin?">' + B.esc(st.aniTaslak || "") + '</textarea>' +
        '<button class="btn" id="aEkle">Anıyı deftere ekle ' + B.esc(emo) + '</button></div>';
    }
    h += '</div>';
    if (!n) h += '<div class="ani-empty fade"><div class="ae-ico">📖</div><b>Anı defterimiz boş</b><p>Birlikte yaşadığımız her güzel anı buraya yazalım; ikimizin telefonunda da durur.</p></div>';
    h += '<div class="ani-list">';
    ortak.forEach(function (a) {
      var mine = a.a === K.me();
      h += '<article class="ani fade' + (mine ? " me" : "") + '"><div class="ani-dot">' + B.esc(a.e || "📸") + '</div><div class="ani-body">' +
        '<div class="ani-meta"><span class="ani-date">' + (a.t ? tarihAd(a.t) : "") + '</span><span class="ani-who">' + (mine ? "Sen yazdın" : B.esc(K.name(a.a)) + " yazdı") + '</span></div>' +
        (a.b ? '<h3>' + B.esc(a.b) + '</h3>' : "") + '<p>' + B.esc(a.x) + '</p>' +
        (mine ? '<button class="t-del" data-ax="' + B.esc(a.id) + '" aria-label="Sil">✕</button>' : "") + '</div></article>';
    });
    sabit.forEach(function (a) {
      h += '<article class="ani fade"><div class="ani-dot">🌼</div><div class="ani-body"><div class="ani-meta"><span class="ani-date">' + B.esc(a.tarih || "") + '</span></div>' +
        '<h3>' + B.esc(a.baslik || "") + '</h3><p>' + B.esc(a.metin || "") + '</p>' + (a.foto ? '<img class="note-photo" src="' + B.esc(a.foto) + '" alt="">' : "") + '</div></article>';
    });
    el.innerHTML = h + '</div>';

    el.querySelector("#aToggle").onclick = function () { st.aniAcik = !st.aniAcik; B.save(); paintAni(); if (st.aniAcik) { var b = el.querySelector("#aBaslik"); if (b) b.focus(); } };
    askDelete(el, "[data-ax]", "ax", "ani");
    if (!acik) return;
    el.querySelectorAll("[data-ae]").forEach(function (b) { b.onclick = function () { st.aniEmo = b.dataset.ae; B.save(); paintAni(); }; });
    var bs = el.querySelector("#aBaslik"), tr = el.querySelector("#aTarih"), mt = el.querySelector("#aMetin");
    bs.oninput = function () { st.aniBaslik = bs.value; B.save(); };
    tr.onchange = function () { st.aniTarih = tr.value; B.save(); };
    mt.oninput = function () { st.aniTaslak = mt.value; B.save(); };
    el.querySelector("#aEkle").onclick = function () {
      var v = mt.value.trim(); if (!v) { mt.focus(); return; }
      var t = /^\d{4}-\d{2}-\d{2}$/.test(tr.value) ? tr.value : bugunIso();
      delete st.aniTaslak; delete st.aniBaslik; delete st.aniTarih; st.aniAcik = false;
      change("ani", { id: nid(), a: K.me(), x: v.slice(0, 600), b: bs.value.trim().slice(0, 60), t: t, e: emo, d: 0, c: Date.now() });
      B.hearts(el);
      if (Date.now() - (O.bildirimAni || 0) > 10 * 60000) { O.bildirimAni = Date.now(); B.save(); K.notify("Anı defterimize yazdı 📸"); }
    };
  }

  // Yazarken gelen değişiklik yazıyı bozmasın: odak o bölümün bir giriş alanındaysa o bölüm yenilenmez
  function paint(force) {
    var a = document.activeElement;
    [["dilek", paintDilek], ["plan", paintPlan], ["ani", paintAni]].forEach(function (p) {
      var el = B.app.querySelector("#" + p[0]);
      if (el && (force || !(a && el.contains(a) && /^(INPUT|TEXTAREA)$/.test(a.tagName)))) p[1]();
    });
  }

  window.ORTAK = { paint: paint, agacSvg: agacSvg };
})();
