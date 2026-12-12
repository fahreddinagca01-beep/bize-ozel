/* Posta: iki taraf birbirine not ve mektup yazar. Mesajlar kalp kanalından (kalp.js) şifreli gider.
   Ücretsiz sunucu mesajı ~12 saat tutar ve 4 KB'tan uzun mesajı kabul etmez; bu yüzden metin parçalara bölünür
   ve karşı taraf "ulaştı" diyene kadar uygulama her açılışta yeniden gönderir. Okununca "okundu" bilgisi döner.
   Zaman kapsülü: "kapsul" türündeki mektup karşı telefona hemen ulaşır ama açılış anına (1 Ocak 2027 00:00) kadar kilitli kalır. */
(function () {
  "use strict";
  // PART: emojili metin de şifrelenince sunucunun 4 KB sınırının altında kalsın (aşan mesaj ek dosyaya dönüşüp okunamıyordu)
  var B = window.BZ, K = window.KALP, PART = 600, KEEP = 200, RETRY = 15 * 60000, REACK = 3 * 3600000, DAY = 86400000;
  var KAPSUL_AC = new Date(2027, 0, 1).getTime();
  var ZARF = ["Özlediğinde aç", "Canın sıkıldığında aç", "Uyumadan önce aç", "Güne başlarken aç", "Gülümsemek istediğinde aç"];

  var st = B.state;
  if (!st.posta) st.posta = { giden: [], gelen: [], parca: {} };
  var P = st.posta, tur = st.postaTur || "not";

  function find(list, id) { for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i]; return null; }
  function box() { return B.app.querySelector("#posta"); }
  function locked(g) { return g.tur === "kapsul" && Date.now() < (g.ac || KAPSUL_AC); }
  function unread() { return P.gelen.filter(function (x) { return !x.okundu && !locked(x); }).length; }
  function kalan(ac) {
    var ms = Math.max(0, ac - Date.now()), g = Math.floor(ms / DAY), s = Math.floor(ms % DAY / 3600000);
    return g ? g + " gün " + s + " saat" : s ? s + " saat " + Math.floor(ms % 3600000 / 60000) + " dakika" : Math.max(1, Math.ceil(ms / 60000)) + " dakika";
  }
  function turAd(t) { return t === "mektup" ? "mektup" : t === "kapsul" ? "zaman kapsülü" : "not"; }
  function gunAd(ac) { return new Date(ac).toLocaleDateString("tr-TR", { day: "numeric", month: "long", year: "numeric" }); }
  function when(t) {
    var d = new Date(t), now = new Date(), y = new Date(now.getTime() - 86400000);
    var hm = d.toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit" });
    if (d.toDateString() === now.toDateString()) return "Bugün " + hm;
    if (d.toDateString() === y.toDateString()) return "Dün " + hm;
    return d.toLocaleDateString("tr-TR", { day: "numeric", month: "long" }) + " " + hm;
  }

  // ---------- Gönderme ----------
  function sendItem(it) {
    it.dn = Date.now(); B.save();
    var parts = [], s = it.metin;
    for (var i = 0; i < s.length; i += PART) parts.push(s.slice(i, i + PART));
    if (!parts.length) parts.push("");
    return Promise.all(parts.map(function (c, j) {
      var o = { k: K.me(), tip: "posta", id: it.id, j: j, n: parts.length, c: c };
      if (j === 0) { o.tur = it.tur; o.baslik = it.baslik || ""; o.t = it.t; if (it.ac) o.ac = it.ac; }
      return K.send(o);
    }));
  }
  // Ulaşmayanlar 15 dakikada bir, 14 güne kadar yeniden gönderilir (her öne gelişte değil; günlük mesaj sınırı)
  function resend() {
    if (!K.ok() || navigator.onLine === false) return;
    P.giden.forEach(function (it) {
      if (!it.ulasti && Date.now() - it.t < 14 * DAY && Date.now() - (it.dn || 0) > RETRY) sendItem(it).catch(function () {});
    });
  }
  // Karşı tarafın "ulaştı" bilgisi kaybolmuş olabilir: son 3 günde gelenlerin onayı 3 saatte bir tekrar gider
  function reack() {
    if (Date.now() - (P.reack || 0) < REACK) return;
    var ids = P.gelen.filter(function (g) { return Date.now() - g.t < 3 * DAY; }).slice(0, 40).map(function (g) { return g.id; });
    if (!ids.length) return;
    P.reack = Date.now(); B.save();
    ids.forEach(function (id) { ackIds[id] = 1; });
    ack(ids[0]);
  }
  setInterval(function () { if (document.visibilityState === "visible") resend(); }, 60000);
  // Onaylar 1,5 sn toplanıp tek mesajla gider
  var ackIds = {}, ackTimer = null;
  function ack(id) {
    ackIds[id] = 1; clearTimeout(ackTimer);
    ackTimer = setTimeout(function () {
      var ids = Object.keys(ackIds); ackIds = {};
      var ok = ids.filter(function (x) { var g = find(P.gelen, x); return g && g.okundu; });
      K.send({ k: K.me(), tip: "posta-ack", ids: ids, okundu: ok }).catch(function () {});
    }, 1500);
  }

  // ---------- Alma ----------
  K.on("posta", function (d, m) {
    if (!d.id || !(d.n >= 1 && d.n <= 10) || !(d.j >= 0 && d.j < d.n)) return;
    if (find(P.gelen, d.id)) { ack(d.id); return; }
    var pc = P.parca[d.id] || (P.parca[d.id] = { n: d.n, c: {}, at: Date.now() });
    pc.c[d.j] = String(d.c || "").slice(0, PART + 50);
    if (d.j === 0) { pc.tur = d.tur === "mektup" || d.tur === "kapsul" ? d.tur : "not"; pc.ac = d.tur === "kapsul" ? (+d.ac || KAPSUL_AC) : 0; pc.baslik = String(d.baslik || "").slice(0, 60); pc.t = +d.t || m.time * 1000; pc.k = d.k; }
    // Eski yarım parçaları temizle
    Object.keys(P.parca).forEach(function (x) { if (Date.now() - P.parca[x].at > 7 * 86400000) delete P.parca[x]; });
    if (Object.keys(pc.c).length < pc.n || pc.tur === undefined) { B.save(); return; }
    var metin = ""; for (var j = 0; j < pc.n; j++) metin += pc.c[j];
    var yeni = { id: d.id, tur: pc.tur, baslik: pc.baslik, metin: metin, t: pc.t, k: pc.k };
    if (pc.ac) yeni.ac = pc.ac;
    P.gelen.unshift(yeni);
    P.gelen.sort(function (a, b) { return b.t - a.t; });
    if (P.gelen.length > KEEP) P.gelen.length = KEEP;
    delete P.parca[d.id]; B.save(); ack(d.id);
    paint(); badge();
    if (m.time * 1000 > Date.now() - 90000) {
      K.toast(pc.tur === "kapsul" ? "⏳ " + K.name(K.other()) + " sana bir zaman kapsülü bıraktı" : "💌 " + K.name(K.other()) + " sana bir " + turAd(pc.tur) + " yazdı");
      try { if (navigator.vibrate) navigator.vibrate([40, 60, 40]); } catch (x) {}
    }
  }, function () { resend(); reack(); });

  K.on("posta-ack", function (d, m) {
    var ids = Array.isArray(d.ids) ? d.ids : [], ok = Array.isArray(d.okundu) ? d.okundu : [], yeniOkundu = null;
    P.giden.forEach(function (it) {
      if (ids.indexOf(it.id) >= 0) it.ulasti = 1;
      if (ok.indexOf(it.id) >= 0 && !it.okundu) { it.okundu = 1; it.ulasti = 1; yeniOkundu = it; }
    });
    B.save(); paint();
    if (yeniOkundu && m.time * 1000 > Date.now() - 90000) K.toast("💗 " + K.name(K.other()) + " " + (yeniOkundu.tur === "mektup" ? "mektubunu" : yeniOkundu.tur === "kapsul" ? "zaman kapsülünü" : "notunu") + " okudu");
  });

  // ---------- Okuma ----------
  function open(id) {
    var g = find(P.gelen, id); if (!g) return;
    if (locked(g)) { K.toast("⏳ " + gunAd(g.ac || KAPSUL_AC) + " gece yarısı açılacak"); return; }
    var ilk = !g.okundu;
    if (!g.okundu) { g.okundu = 1; B.save(); ack(id); }
    if (g.tur === "kapsul") {
      B.reader({ baslik: g.baslik || "2027", metin: g.metin, imza: K.name(K.other()) }, "Zaman kapsülü · " + when(g.t) + " yazıldı");
      if (ilk) [0, 400, 900, 1500].forEach(function (ms) { setTimeout(function () { var p = B.app.querySelector(".paper"); if (p) B.hearts(p); }, ms); });
      return;
    }
    B.reader({ baslik: g.tur === "mektup" ? g.baslik : "", metin: g.metin, imza: K.name(K.other()) }, (g.tur === "mektup" ? "Mektup" : "Not") + " · " + when(g.t));
  }
  function openMine(id) {
    var g = find(P.giden, id); if (!g) return;
    B.reader({ baslik: g.tur !== "not" ? g.baslik : "", metin: g.metin, imza: K.name(K.me()) }, "Gönderdiğin " + turAd(g.tur) + " · " + when(g.t));
  }

  // ---------- Ekran ----------
  // Türkçe ek: ek("Faho", "gen") -> Faho'nun, ek("Hayatım", "dat") -> Hayatım'a
  function ek(ad, tip) {
    var v = (ad.toLocaleLowerCase("tr").match(/[aeıioöuü](?=[^aeıioöuü]*$)/) || ["a"])[0], son = /[aeıioöuü]$/i.test(ad), on = "eiöü".indexOf(v) >= 0;
    if (tip === "dat") return ad + "'" + (son ? "y" : "") + (on ? "e" : "a");
    return ad + "'" + (son ? "n" : "") + ({ a: "ın", "ı": "ın", e: "in", i: "in", o: "un", u: "un", "ö": "ün", "ü": "ün" })[v];
  }
  function kapsulAcik() { return Date.now() < KAPSUL_AC; }
  // Zaman kapsülü kartı: gelen kilitli kapsüller ve benim gönderdiğim kapsül
  function kapsulHtml() {
    var gelen = P.gelen.filter(locked), giden = P.giden.filter(function (g) { return g.tur === "kapsul" && Date.now() < (g.ac || KAPSUL_AC); });
    if (!gelen.length && !giden.length) return "";
    var o = K.name(K.other());
    var h = '<div class="kapsul fade"><div class="kp-sky" aria-hidden="true"></div><div class="kp-head"><span class="kp-ico">⏳</span><div><small>Zaman kapsülü</small>' +
      '<b>' + gunAd(KAPSUL_AC) + ' gece yarısı açılır</b></div></div><div class="kp-count"><b>' + kalan(KAPSUL_AC) + '</b><small>kaldı</small></div>';
    gelen.forEach(function (g) {
      h += '<button class="kp-item" data-in="' + B.esc(g.id) + '"><span class="kp-lock">🔒</span><span><b>' + B.esc(o) + ' sana bir kapsül bıraktı</b><small>' + when(g.t) + ' yazdı · şimdilik mühürlü</small></span></button>';
    });
    giden.forEach(function (g) {
      h += '<button class="kp-item mine" data-out="' + B.esc(g.id) + '"><span class="kp-lock">✉️</span><span><b>Senin kapsülün ' + B.esc(ek(o, "dat")) + '</b><small>' +
        (g.ulasti ? "Ulaştı ✓ · " : "Yolda · ") + 'yılbaşında açılacak</small></span></button>';
    });
    return h + '</div>';
  }
  // Yazma kartı yalnız gerektiğinde yeniden çizilir; yazarken gelen mesaj yazıyı bozmaz
  function paint(force) {
    var el = box(); if (!el) return;
    if (!el.querySelector("#pWrite")) el.innerHTML = '<div id="pKapsul"></div><div id="pWrite"></div><div id="pList"></div>';
    var wr = el.querySelector("#pWrite"), li = el.querySelector("#pList");
    if (st.postaTur && st.postaTur !== tur) { tur = st.postaTur; force = true; } // ana ekrandaki "Kapsül bırak" düğmesi
    if (tur === "kapsul" && !kapsulAcik()) tur = "not";
    var o = K.name(K.other()), mek = tur === "mektup", kap = tur === "kapsul", uzun = mek || kap;
    var h = '<div class="card write fade' + (kap ? " w-kap" : "") + '"><h2>' + B.esc(o) + ' için yaz ✍️</h2>' +
      '<div class="seg' + (kapsulAcik() ? " three" : "") + '"><button data-tur="not" class="' + (!uzun ? "on" : "") + '">📝 Not</button><button data-tur="mektup" class="' + (mek ? "on" : "") + '">💌 Mektup</button>' +
      (kapsulAcik() ? '<button data-tur="kapsul" class="' + (kap ? "on" : "") + '">⏳ Kapsül</button>' : "") + '</div>';
    if (kap) h += '<p class="kp-hint">Bu mektup ' + B.esc(ek(o, "gen")) + ' telefonuna şimdi ulaşır ama <b>' + gunAd(KAPSUL_AC) + ' gece yarısına</b> kadar mühürlü kalır. 2027\'ye bir mektup bırak ✨</p>';
    if (mek) {
      h += '<input id="pZarf" maxlength="60" placeholder="Zarfın üstüne ne yazalım? (ör. Özlediğinde aç)" value="' + B.esc(st.postaZarf || "") + '">' +
        '<div class="zarf-chips">' + ZARF.map(function (z) { return '<button data-zarf="' + B.esc(z) + '">' + B.esc(z) + '</button>'; }).join("") + '</div>';
    }
    h += '<textarea id="pMetin" rows="' + (uzun ? 7 : 3) + '" maxlength="' + (uzun ? 3000 : 500) + '" placeholder="' + (kap ? "Sevgili " + B.esc(o) + ", bunu 2027'de okuyorsun…" : mek ? "Sevgili " + B.esc(o) + "…" : "Aklından geçeni yaz…") + '">' +
      B.esc(st.postaTaslak || "") + '</textarea><button class="btn" id="pGonder">' + (kap ? "Kapsülü mühürle ⏳" : mek ? "Mektubu gönder 💌" : "Notu gönder 📝") + '</button></div>';

    var l = "";
    // Gelenler (kilitli kapsüller ayrı kartta)
    var acik = P.gelen.filter(function (g) { return !locked(g); });
    l += '<div class="sec">' + B.esc(o) + ' yazdı</div>';
    if (!acik.length) l += '<div class="card center fade"><p class="muted">Henüz bir şey gelmedi. Gelince burada ve ana ekranda görünecek 🌸</p></div>';
    else l += '<div class="inbox fade">' + acik.slice(0, 30).map(function (g) {
      var ico = g.tur === "kapsul" ? "⏳" : g.tur === "mektup" ? (g.okundu ? "📨" : "💌") : "📝";
      var title = g.tur !== "not" ? (g.baslik || "Mektup") : g.metin.slice(0, 60) + (g.metin.length > 60 ? "…" : "");
      return '<button class="mail' + (g.okundu ? "" : " new") + '" data-in="' + B.esc(g.id) + '"><span class="m-ico">' + ico + '</span><span class="m-body"><b>' +
        B.esc(title) + '</b><small>' + (g.tur === "kapsul" ? "Zaman kapsülü" : g.tur === "mektup" ? "Mektup" : "Not") + ' · ' + when(g.t) + '</small></span>' + (g.okundu ? "" : '<span class="m-dot">Yeni</span>') + '</button>';
    }).join("") + '</div>';

    // Gönderilenler
    if (P.giden.length) {
      l += '<details class="sent"><summary>Gönderdiklerin (' + P.giden.length + ')</summary>' + P.giden.slice(0, 30).map(function (g) {
        var s = g.okundu ? '<span class="m-st ok">Okudu 💗</span>' : g.ulasti ? '<span class="m-st">Ulaştı ✓</span>' :
          Date.now() - g.t > 3600000 ? '<span class="m-st wait">Açınca ulaşacak ⏳</span>' : '<span class="m-st wait">Gönderiliyor…</span>';
        var title = g.tur !== "not" ? (g.baslik || "Mektup") : g.metin.slice(0, 50) + (g.metin.length > 50 ? "…" : "");
        return '<button class="mail" data-out="' + B.esc(g.id) + '"><span class="m-ico">' + (g.tur === "kapsul" ? "⏳" : g.tur === "mektup" ? "💌" : "📝") + '</span><span class="m-body"><b>' +
          B.esc(title) + '</b><small>' + when(g.t) + '</small></span>' + s + '</button>';
      }).join("") + '</details>';
    }
    var wasOpen = li.querySelector("details.sent") && li.querySelector("details.sent").open;
    li.innerHTML = l;
    if (wasOpen) li.querySelector("details.sent").open = true;
    var kp = el.querySelector("#pKapsul"); kp.innerHTML = kapsulHtml();
    el.querySelectorAll("#pList [data-in], #pKapsul [data-in]").forEach(function (b) { b.onclick = function () { open(b.dataset.in); }; });
    el.querySelectorAll("#pList [data-out], #pKapsul [data-out]").forEach(function (b) { b.onclick = function () { openMine(b.dataset.out); }; });
    if (wr.firstChild && !force) return;
    wr.innerHTML = h;

    el.querySelectorAll("[data-tur]").forEach(function (b) {
      b.onclick = function () { tur = st.postaTur = b.dataset.tur; B.save(); paint(true); };
    });
    el.querySelectorAll("[data-zarf]").forEach(function (b) {
      b.onclick = function () { var z = el.querySelector("#pZarf"); z.value = st.postaZarf = b.dataset.zarf; B.save(); };
    });
    var ta = el.querySelector("#pMetin"), zf = el.querySelector("#pZarf");
    ta.oninput = function () { st.postaTaslak = ta.value; B.save(); };
    if (zf) zf.oninput = function () { st.postaZarf = zf.value; B.save(); };
    el.querySelector("#pGonder").onclick = function () {
      var v = ta.value.trim();
      if (!v) { ta.focus(); return; }
      var it = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 7), tur: kap ? "kapsul" : mek ? "mektup" : "not", metin: v, t: Date.now() };
      if (mek) it.baslik = (zf.value.trim() || "Sana bir mektup").slice(0, 60);
      if (kap) { it.baslik = "2027'de aç"; it.ac = KAPSUL_AC; }
      P.giden.unshift(it); if (P.giden.length > KEEP) P.giden.length = KEEP;
      delete st.postaTaslak; delete st.postaZarf; B.save();
      paint(true); B.hearts(el.querySelector(kap ? ".kapsul" : ".write") || el);
      if (window.BUGUN) BUGUN.aktif();
      sendItem(it).then(function () {
        K.toast(kap ? "⏳ Kapsülün mühürlendi, yılbaşında açılacak" : mek ? "💌 Mektubun yola çıktı" : "📝 Notun gönderildi");
        K.notify(kap ? "Sana bir zaman kapsülü bıraktı ⏳" : mek ? "Sana bir mektup yazdı 💌" : "Sana bir not yazdı 📝");
      }).catch(function () { K.toast("İnternet gelince gönderilecek 🌸"); });
    };
  }

  // Ana ekranda okunmamış mektup kartı, kilitli kapsül hatırlatması ve sekme rozeti
  function paintHome() {
    var el = B.app.querySelector("#postaHome"); if (!el) return;
    var n = unread(), g = P.gelen.filter(function (x) { return !x.okundu && !locked(x); })[0], kl = P.gelen.filter(locked);
    if (!n && !kl.length) { el.innerHTML = ""; return; }
    if (!n) {
      el.innerHTML = '<button class="card new-mail kp-home fade" id="pAc"><span class="nm-ico">⏳</span><span><small>' + B.esc(K.name(K.other())) + ' sana bir zaman kapsülü bıraktı</small><b>' +
        kalan(KAPSUL_AC) + ' sonra açılacak</b></span><span class="nm-go">🔒</span></button>';
      el.querySelector("#pAc").onclick = function () { B.showTab("letters"); };
      return;
    }
    var baslik = g.tur === "kapsul" ? "Zaman kapsülün açıldı! 🎉" : g.tur === "mektup" ? (g.baslik || "Bir mektup") : "Yeni bir not";
    el.innerHTML = '<button class="card new-mail fade" id="pAc"><span class="nm-ico">' + (g.tur === "kapsul" ? "⏳" : "💌") + '</span><span><small>' + B.esc(K.name(K.other())) + ' sana yazdı</small><b>' +
      (n > 1 ? n + " okunmamış mesajın var" : B.esc(baslik)) + '</b></span><span class="nm-go">Aç</span></button>';
    el.querySelector("#pAc").onclick = function () { if (n > 1) B.showTab("letters"); else open(g.id); };
  }
  function badge() {
    var b = B.app.querySelector('[data-tab="letters"]'); if (!b) return;
    b.classList.toggle("dot", unread() > 0);
    paintHome();
  }

  window.POSTA = { paint: paint, paintHome: paintHome, badge: badge, unread: unread };
})();
