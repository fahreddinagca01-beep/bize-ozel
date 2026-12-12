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
  function paintDilek() {
    var el = B.app.querySelector("#dilek"); if (!el) return;
    var all = wishes().sort(function (a, b) { return (a.c || a.u) - (b.c || b.u); });
    var benim = all.filter(function (w) { return w.a === K.me(); }), onun = all.filter(function (w) { return w.a === K.other(); });
    var olan = all.filter(function (w) { return w.d; }).length, pct = all.length ? Math.round(olan / all.length * 100) : 0;
    var on = K.name(K.other()), emo = st.dilekEmo || "⭐";
    var h = '<div class="w27 fade"><div class="w27-sky" aria-hidden="true"></div>' +
      '<div class="w27-head"><small>' + B.esc(countdown()) + '</small><b class="script">' + YIL + '</b><span>Dileklerimiz</span>' +
      '<p>Yeni yılda birlikte gerçekleşmesini istediklerimiz</p></div>';
    if (all.length) h += '<div class="w27-bar"><i><em style="width:' + pct + '%"></em></i><small>' + olan + ' / ' + all.length + ' gerçekleşti</small></div>';
    h += '<div class="w27-cols">' +
      '<section><h3><span class="w-dot me"></span>Senin dileklerin <em>' + benim.length + '</em></h3>' +
      (benim.length ? benim.map(wishCard).join("") : '<p class="w-empty">İlk dileğini aşağıya yaz ⭐</p>') + '</section>' +
      '<section><h3><span class="w-dot"></span>' + B.esc(tyl(on)) + ' dilekleri <em>' + onun.length + '</em></h3>' +
      (onun.length ? onun.map(wishCard).join("") : '<p class="w-empty">' + B.esc(on) + ' dilek yazınca burada parlayacak ✨</p>') + '</section></div>';
    h += '<div class="w27-add"><div class="w-emos">' + EMO.map(function (e) { return '<button data-we="' + e + '" class="' + (e === emo ? "on" : "") + '">' + e + '</button>'; }).join("") + '</div>' +
      '<textarea id="wNew" rows="2" maxlength="140" placeholder="' + YIL + ' için bir dileğim…">' + B.esc(st.dilekTaslak || "") + '</textarea>' +
      '<button class="btn" id="wAdd">Dileğimi ekle ' + B.esc(emo) + '</button></div></div>';
    el.innerHTML = h;

    el.querySelectorAll("[data-we]").forEach(function (b) { b.onclick = function () { st.dilekEmo = b.dataset.we; B.save(); paintDilek(); }; });
    var ta = el.querySelector("#wNew");
    ta.oninput = function () { st.dilekTaslak = ta.value; B.save(); };
    el.querySelector("#wAdd").onclick = function () {
      var v = ta.value.trim(); if (!v) { ta.focus(); return; }
      delete st.dilekTaslak;
      change("dilek", { id: nid(), a: K.me(), x: v.slice(0, 140), e: emo, d: 0, c: Date.now() });
      B.hearts(el.querySelector(".w27-head"));
      if (Date.now() - (O.bildirim || 0) > 10 * 60000) { O.bildirim = Date.now(); B.save(); K.notify(YIL + " için bir dilek yazdı ⭐"); }
    };
    el.querySelectorAll("[data-wd]").forEach(function (b) {
      b.onclick = function () {
        var w = O.dilek[b.dataset.wd]; if (!w) return;
        var c = JSON.parse(JSON.stringify(w)); c.d = w.d ? 0 : 1; change("dilek", c);
        if (c.d) B.hearts(b);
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

  window.ORTAK = { paint: paint };
})();
