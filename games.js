/* Bize Özel oyunları: yapboz, hafıza kartları, kalp yakalama, kalpli bloklar.
   Tek başına ya da iki telefonda birlikte (PeerJS ile doğrudan bağlantı) oynanır. */
(function () {
  "use strict";
  var B = window.BZ;
  var app = B.app;
  function esc(s) { return B.esc(s); }
  function shuffle(a) { a = a.slice(); for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
  function sl(ms, f) { return setTimeout(f, ms); }

  // ---------- Kimlik ----------
  function myName() { var C = B.C; return B.state.me === "faho" ? (C.benim_adim || "Faho") : (C.ad || "Hayatım"); }
  function askWho(next) {
    if (!B.state.me && B.state.ben) { B.state.me = B.state.ben === "faho" ? "faho" : "hayatim"; B.save(); }
    if (B.state.me) return next();
    var C = B.C;
    app.innerHTML = '<div class="lock fade">' + B.flower(80) + '<h1 class="script">Sen kimsin?</h1><p>Oyunlarda adın böyle görünecek.</p>' +
      '<button class="btn" data-me="hayatim" style="max-width:280px">🌸 ' + esc(C.ad || "Hayatım") + '</button>' +
      '<button class="btn soft" data-me="faho" style="max-width:280px">😎 ' + esc(C.benim_adim || "Faho") + '</button></div>';
    app.querySelectorAll("[data-me]").forEach(function (b) { b.onclick = function () { B.state.me = b.dataset.me; B.save(); next(); }; });
  }

  // ---------- Bağlantı ----------
  var NET = { peer: null, conn: null, host: false, other: "", onMsg: null, onOpen: null, onClose: null, queue: [] };
  function netClose() {
    try { if (NET.conn) NET.conn.close(); } catch (e) {}
    try { if (NET.peer) NET.peer.destroy(); } catch (e) {}
    NET.peer = NET.conn = null; NET.onMsg = NET.onOpen = NET.onClose = null; NET.other = ""; NET.queue = [];
  }
  function onMsg(fn) { NET.onMsg = fn; while (NET.queue.length) fn(NET.queue.shift()); }
  function send(o) { if (NET.conn && NET.conn.open) NET.conn.send(o); }
  function wire(c) {
    c.on("open", function () {
      NET.conn = c; send({ t: "hello", name: myName() });
    });
    c.on("data", function (d) {
      if (d && d.t === "hello") { NET.other = d.name; if (NET.onOpen) NET.onOpen(); return; }
      if (NET.onMsg) NET.onMsg(d); else NET.queue.push(d); // oyun ekranı hazır değilse sıraya al
    });
    c.on("close", function () { if (NET.onClose) NET.onClose(); });
  }
  var PREFIX = "bize-ozel-oda-";
  function hostRoom(game, onCode, onErr) {
    if (!window.Peer) return onErr("Bağlantı aracı yüklenemedi. İnterneti kontrol et.");
    var code = String(1000 + Math.floor(Math.random() * 9000));
    NET.host = true;
    NET.peer = new Peer(PREFIX + game + "-" + code);
    NET.peer.on("open", function () { onCode(code); });
    NET.peer.on("connection", function (c) { if (NET.conn) { c.close(); return; } wire(c); });
    NET.peer.on("error", function (e) {
      if (e.type === "unavailable-id") { netClose(); hostRoom(game, onCode, onErr); }
      else onErr("Bağlantı kurulamadı (" + e.type + "). Wi-Fi'ye geçip tekrar dene.");
    });
  }
  function joinRoom(game, code, onErr) {
    if (!window.Peer) return onErr("Bağlantı aracı yüklenemedi. İnterneti kontrol et.");
    NET.host = false;
    NET.peer = new Peer();
    NET.peer.on("open", function () { wire(NET.peer.connect(PREFIX + game + "-" + code, { reliable: true })); });
    NET.peer.on("error", function (e) {
      onErr(e.type === "peer-unavailable" ? "Bu kodla oda bulunamadı. Kodu kontrol et." : "Bağlantı kurulamadı (" + e.type + "). Wi-Fi'ye geçip tekrar dene.");
    });
  }

  // ---------- Oyun lobisi ----------
  // start(net): net=false tek kişi, net=true bağlantı kuruldu
  function lobby(game, title, icon, desc, start) {
    askWho(function () {
      netClose();
      app.innerHTML = '<button class="back" id="back" aria-label="Geri">←</button><div class="lobby fade"><div class="big-ico">' + icon + '</div>' +
        '<h1 class="page-title center">' + esc(title) + '</h1><p class="page-sub center">' + esc(desc) + '</p>' +
        '<button class="btn" id="solo">Tek başına oyna</button>' +
        '<div class="card center"><h2>Birlikte oyna</h2><button class="btn soft" id="host">Oda kur</button>' +
        '<div class="join"><input id="code" inputmode="numeric" maxlength="4" placeholder="Kod"><button class="btn" id="join">Katıl</button></div>' +
        '<p class="muted" id="netmsg">Biri oda kurar, diğeri kodu girer.</p></div></div>';
      var msg = app.querySelector("#netmsg");
      app.querySelector("#back").onclick = function () { netClose(); B.showTab("fun"); };
      app.querySelector("#solo").onclick = function () { start(false); };
      function ready() { msg.textContent = NET.other + " bağlandı! 💞"; sl(700, function () { start(true); }); }
      app.querySelector("#host").onclick = function () {
        netClose(); msg.textContent = "Oda kuruluyor…";
        NET.onOpen = ready;
        hostRoom(game, function (code) { msg.innerHTML = 'Oda kodu: <b class="room">' + code + '</b><br>Bu kodu ' + (B.state.me === "faho" ? esc(B.C.ad) : esc(B.C.benim_adim || "Faho")) + '’ya söyle.'; },
          function (e) { msg.textContent = e; });
      };
      app.querySelector("#join").onclick = function () {
        var code = app.querySelector("#code").value.trim();
        if (!/^\d{4}$/.test(code)) { msg.textContent = "4 haneli kodu gir."; return; }
        netClose(); msg.textContent = "Bağlanıyor…";
        NET.onOpen = ready;
        joinRoom(game, code, function (e) { msg.textContent = e; });
      };
    });
  }
  function header(title, extra) {
    return '<div class="g-head"><button class="back" id="gback" aria-label="Çık">✕</button><b>' + esc(title) + '</b>' + (extra || "") + '</div>';
  }
  function bindBack(cb) {
    app.querySelector("#gback").onclick = function () { if (cb) cb(); netClose(); B.showTab("fun"); };
  }
  function lostNote() { var d = document.createElement("div"); d.className = "toast"; d.textContent = "Bağlantı koptu 😢"; document.body.appendChild(d); sl(2500, function () { d.remove(); }); }

  // ---------- 1) Yapboz ----------
  function puzzle() {
    var P = (B.C.yapboz || [])[0];
    lobby("yapboz", "Yapboz", "🧩", "Parçalara dokunup yer değiştir. Birlikte oynarsanız aynı yapbozu beraber çözersiniz.", function (net) {
      var N = 3, img = P ? P.foto : null, order, sel = -1, moves = 0;
      function init(o) { order = o; draw(); }
      function solved() { return order.every(function (v, i) { return v === i; }); }
      function draw() {
        var tiles = "";
        order.forEach(function (t, pos) {
          var x = t % N, y = Math.floor(t / N);
          tiles += '<button class="tile' + (pos === sel ? " sel" : "") + (t === pos ? " ok" : "") + '" data-p="' + pos + '" style="' +
            (img ? 'background-image:url(' + img + ');background-size:' + N * 100 + '% ' + N * 100 + '%;background-position:' + (x * 100 / (N - 1)) + '% ' + (y * 100 / (N - 1)) + '%' : "") + '">' +
            (img ? "" : '<span>' + (t + 1) + '</span>') + '</button>';
        });
        app.innerHTML = header("Yapboz", net ? '<span class="vs">🤝 ' + esc(NET.other) + '</span>' : "") +
          '<div class="board" style="grid-template-columns:repeat(' + N + ',1fr)">' + tiles + '</div>' +
          '<p class="muted center">' + moves + ' hamle' + (P && P.baslik ? ' · ' + esc(P.baslik) : "") + '</p>' +
          (!net || NET.host ? '<div class="sizes"><button data-n="3" class="' + (N === 3 ? "on" : "") + '">3×3</button><button data-n="4" class="' + (N === 4 ? "on" : "") + '">4×4</button><button data-n="5" class="' + (N === 5 ? "on" : "") + '">5×5</button></div>' : "") +
          (img ? '<details class="peek"><summary>Resmin tamamına bak</summary><img src="' + img + '" alt=""></details>' : "");
        bindBack();
        app.querySelectorAll(".tile").forEach(function (b) { b.onclick = function () { tap(+b.dataset.p, true); }; });
        app.querySelectorAll("[data-n]").forEach(function (b) {
          b.onclick = function () { N = +b.dataset.n; moves = 0; sel = -1; newGame(); };
        });
        if (solved()) win();
      }
      function tap(p, mine) {
        if (sel === -1) { sel = p; draw(); return; }
        if (sel !== p) swap(sel, p, mine);
        sel = -1; draw();
      }
      function swap(a, b, mine) {
        var t = order[a]; order[a] = order[b]; order[b] = t; moves++;
        if (mine && net) send({ t: "swap", a: a, b: b });
      }
      function win() {
        var box = app.querySelector(".board");
        box.classList.add("done");
        B.hearts(box);
        var m = document.createElement("div");
        m.className = "card center fade win";
        m.innerHTML = '<div class="note-title">' + (net ? "Birlikte başardık! 💞" : "Tamamlandı! 🌸") + '</div><p class="muted">' + moves + ' hamlede bitti.</p>' +
          (!net || NET.host ? '<button class="btn" id="again">Yeniden karıştır</button>' : '<p class="muted">Yeni oyunu ' + esc(NET.other) + ' başlatabilir.</p>');
        box.after(m);
        var a = app.querySelector("#again"); if (a) a.onclick = newGame;
      }
      function newGame() {
        var o; do { o = shuffle(Array.apply(null, Array(N * N)).map(function (_, i) { return i; })); } while (o.every(function (v, i) { return v === i; }));
        moves = 0; sel = -1;
        if (net) send({ t: "init", n: N, order: o });
        init(o);
      }
      if (net) {
        onMsg(function (d) {
          if (d.t === "init") { N = d.n; moves = 0; sel = -1; init(d.order); }
          if (d.t === "swap") { swap(d.a, d.b, false); if (sel === d.a || sel === d.b) sel = -1; draw(); }
        });
        NET.onClose = lostNote;
        if (NET.host) newGame(); else app.innerHTML = header("Yapboz") + '<p class="center muted">Oyun başlıyor…</p>', bindBack();
      } else newGame();
    });
  }

  // ---------- 2) Hafıza kartları ----------
  var CARDS = [["🌼", "Nergis"], ["💗", "Kalp"], ["🫓", "Bazlama"], ["🌶️", "Adana"], ["🌸", "Çiçek"], ["💌", "Mektup"], ["☕", "Kahvaltı"], ["🎀", "Pembe"]];
  function memory() {
    lobby("hafiza", "Hafıza kartları", "🃏", "Kartları çevir, eşleri bul. Birlikte oynarsanız sırayla çevirirsiniz; çok eş bulan kazanır.", function (net) {
      var deck, open = [], done = {}, turn, score, busy = false, tries = 0;
      var names = net ? (NET.host ? [myName(), NET.other] : [NET.other, myName()]) : [myName()];
      var meIdx = net ? (NET.host ? 0 : 1) : 0;
      function init(d) { deck = d; open = []; done = {}; turn = 0; score = [0, 0]; tries = 0; busy = false; draw(); }
      function draw() {
        var head = net ? '<div class="scores">' + names.map(function (n, i) {
          return '<span class="' + (turn === i ? "on" : "") + '">' + esc(n) + ': ' + score[i] + '</span>';
        }).join("") + '</div>' : '<div class="scores"><span class="on">Deneme: ' + tries + '</span></div>';
        app.innerHTML = header("Hafıza kartları") + head +
          (net ? '<p class="muted center">' + (turn === meIdx ? "Sıra sende 💗" : "Sıra " + esc(names[turn]) + "’da") + '</p>' : "") +
          '<div class="mem">' + deck.map(function (c, i) {
            var up = open.indexOf(i) >= 0 || done[i];
            return '<button class="mcard' + (up ? " up" : "") + (done[i] ? " done" : "") + '" data-i="' + i + '"><span class="front">' + CARDS[c][0] +
              '<small>' + CARDS[c][1] + '</small></span><span class="backside">🌼</span></button>';
          }).join("") + '</div>';
        bindBack();
        app.querySelectorAll(".mcard").forEach(function (b) { b.onclick = function () { flip(+b.dataset.i, true); }; });
        if (Object.keys(done).length === deck.length) finish();
      }
      function flip(i, mine) {
        if (mine && (busy || (net && turn !== meIdx))) return;
        if (done[i] || open.indexOf(i) >= 0 || open.length === 2) return;
        if (mine && net) send({ t: "flip", i: i });
        open.push(i); draw();
        if (open.length === 2) {
          busy = true; tries++;
          var a = open[0], b = open[1];
          if (deck[a] === deck[b]) {
            sl(450, function () { done[a] = done[b] = 1; score[turn]++; open = []; busy = false; draw(); B.hearts(app.querySelector(".mem")); });
          } else {
            sl(1000, function () { open = []; busy = false; if (net) turn = 1 - turn; draw(); });
          }
        }
      }
      function finish() {
        var txt;
        if (!net) txt = tries + " denemede bitirdin! 🌸";
        else txt = score[0] === score[1] ? "Berabere! Zaten biz bir takımız 💞" : esc(names[score[0] > score[1] ? 0 : 1]) + " kazandı! 🏆";
        var m = document.createElement("div");
        m.className = "card center fade win";
        m.innerHTML = '<div class="note-title">' + txt + '</div>' + (!net || NET.host ? '<button class="btn" id="again">Yeniden oyna</button>' : '<p class="muted">Yeni oyunu ' + esc(NET.other) + ' başlatabilir.</p>');
        app.querySelector(".mem").after(m);
        B.hearts(m);
        var a = app.querySelector("#again"); if (a) a.onclick = newGame;
      }
      function newGame() {
        var d = shuffle(CARDS.map(function (_, i) { return i; }).concat(CARDS.map(function (_, i) { return i; })));
        if (net) send({ t: "init", deck: d });
        init(d);
      }
      if (net) {
        onMsg(function (d) { if (d.t === "init") init(d.deck); if (d.t === "flip") flip(d.i, false); });
        NET.onClose = lostNote;
        if (NET.host) newGame(); else { app.innerHTML = header("Hafıza kartları") + '<p class="center muted">Oyun başlıyor…</p>'; bindBack(); }
      } else newGame();
    });
  }

  // ---------- 3) Kalp yakalama ----------
  var ITEMS = [["💗", 1, 50], ["🌼", 2, 25], ["🫓", 3, 10], ["☁️", -3, 15]];
  function catcher() {
    lobby("kalp", "Kalp yakalama", "🧺", "Sepetle kalpleri, nergisleri ve bazlamaları yakala; bulutlardan kaç. 45 saniye! Birlikte oynarsanız aynı anda yarışırsınız.", function (net) {
      var other = 0, otherDone = false, raf = 0, timer = 0;
      function screen() {
        app.innerHTML = header("Kalp yakalama", '<span class="vs" id="hud"></span>') +
          '<div class="arena"><canvas id="cv"></canvas><div class="overlay" id="ov"></div></div>';
        bindBack(function () { cancelAnimationFrame(raf); clearInterval(timer); });
      }
      function countdown(then) {
        var ov = app.querySelector("#ov"), n = 3;
        ov.style.display = "grid"; ov.innerHTML = '<b>' + n + '</b>';
        var t = setInterval(function () { n--; if (n > 0) ov.innerHTML = '<b>' + n + '</b>'; else { clearInterval(t); ov.style.display = "none"; then(); } }, 800);
      }
      function play() {
        var cv = app.querySelector("#cv"), box = cv.parentNode, dpr = window.devicePixelRatio || 1;
        var W = box.clientWidth, H = box.clientHeight;
        cv.width = W * dpr; cv.height = H * dpr;
        var ctx = cv.getContext("2d"); ctx.scale(dpr, dpr);
        var bx = W / 2, score = 0, left = 45, drops = [], last = performance.now(), t0 = last, spawn = 0, flash = 0;
        var hud = app.querySelector("#hud");
        function hudTxt() { hud.innerHTML = '⏱ ' + Math.ceil(left) + ' · ' + esc(myName()) + ': <b>' + score + '</b>' + (net ? ' · ' + esc(NET.other) + ': <b>' + other + '</b>' : ""); }
        function move(e) { var r = cv.getBoundingClientRect(), t = e.touches ? e.touches[0] : e; bx = Math.max(30, Math.min(W - 30, t.clientX - r.left)); }
        cv.addEventListener("pointermove", move); cv.addEventListener("pointerdown", move);
        cv.addEventListener("touchmove", function (e) { e.preventDefault(); move(e); }, { passive: false });
        if (net) timer = setInterval(function () { send({ t: "score", s: score }); }, 700);
        function pick() { var r = Math.random() * 100, acc = 0; for (var i = 0; i < ITEMS.length; i++) { acc += ITEMS[i][2]; if (r < acc) return ITEMS[i]; } return ITEMS[0]; }
        function frame(now) {
          var dt = Math.min(0.05, (now - last) / 1000); last = now; left = 45 - (now - t0) / 1000; // süre gerçek saate göre
          spawn -= dt;
          var speed = 1 + (45 - left) / 30;
          if (spawn <= 0) { var it = pick(); drops.push({ x: 20 + Math.random() * (W - 40), y: -30, v: (110 + Math.random() * 90) * speed, it: it }); spawn = 0.55 / speed; }
          ctx.clearRect(0, 0, W, H);
          ctx.font = "30px system-ui"; ctx.textAlign = "center";
          drops = drops.filter(function (d) {
            d.y += d.v * dt;
            if (d.y > H - 62 && d.y < H - 20 && Math.abs(d.x - bx) < 40) {
              score = Math.max(0, score + d.it[1]); if (d.it[1] < 0) { flash = 0.3; try { navigator.vibrate && navigator.vibrate(60); } catch (e) {} }
              return false;
            }
            ctx.fillText(d.it[0], d.x, d.y);
            return d.y < H + 30;
          });
          if (flash > 0) { flash -= dt; ctx.fillStyle = "rgba(160,160,200,.25)"; ctx.fillRect(0, 0, W, H); }
          ctx.font = "46px system-ui"; ctx.fillText("🧺", bx, H - 18);
          hudTxt();
          if (left > 0) raf = requestAnimationFrame(frame); else end(score);
        }
        raf = requestAnimationFrame(frame);
      }
      function end(score) {
        clearInterval(timer);
        if (net) send({ t: "final", s: score });
        var best = B.state.catchBest || 0;
        if (score > best) { B.state.catchBest = score; B.save(); }
        var ov = app.querySelector("#ov");
        ov.style.display = "grid";
        function show() {
          var res = !net ? "Puanın: " + score + (score > best ? " · Yeni rekor! 🏆" : " · Rekor: " + Math.max(best, score)) :
            !otherDone ? "Puanın: " + score + "<br><small>" + esc(NET.other) + " bekleniyor…</small>" :
            score === other ? "Berabere! " + score + " - " + other + " 💞" : (score > other ? "Kazandın! 🏆 " : esc(NET.other) + " kazandı! ") + score + " - " + other;
          ov.innerHTML = '<div class="ov-card"><div class="note-title">' + res + '</div>' +
            (!net || NET.host ? '<button class="btn" id="again">Yeniden oyna</button>' : '<p class="muted">Yeni turu ' + esc(NET.other) + ' başlatabilir.</p>') + '</div>';
          var a = app.querySelector("#again"); if (a) a.onclick = round;
        }
        show();
        if (net && !otherDone) NET.onFinalShow = show;
        B.hearts(ov);
      }
      function round() {
        other = 0; otherDone = false; NET.onFinalShow = null;
        if (net && NET.host) send({ t: "start" });
        screen(); countdown(play);
      }
      if (net) {
        onMsg(function (d) {
          if (d.t === "start") { other = 0; otherDone = false; NET.onFinalShow = null; screen(); countdown(play); }
          if (d.t === "score") other = d.s;
          if (d.t === "final") { other = d.s; otherDone = true; if (NET.onFinalShow) NET.onFinalShow(); }
        });
        NET.onClose = lostNote;
        if (NET.host) round(); else { app.innerHTML = header("Kalp yakalama") + '<p class="center muted">Oyun başlıyor…</p>'; bindBack(); }
      } else round();
    });
  }

  // ---------- 4) Kalpli bloklar ----------
  // 8×8 tahta, her turda 3 parça; dolan satır ve sütun silinir. Parça kalmayınca oyun biter.
  var BL_SHAPES = [
    ["x", 2], ["xx", 4], ["x/x", 4], ["xxx", 5], ["x/x/x", 5], ["xxxx", 4], ["x/x/x/x", 4], ["xxxxx", 2], ["x/x/x/x/x", 2],
    ["xx/xx", 6], ["xxx/xxx/xxx", 2], ["xx/xx/xx", 2], ["xxx/xxx", 2],
    ["xx/x.", 3], ["xx/.x", 3], ["x./xx", 3], [".x/xx", 3],
    ["xxx/x..", 2], ["xxx/..x", 2], ["x../xxx", 2], ["..x/xxx", 2], ["x./x./xx", 2], [".x/.x/xx", 2], ["xx/x./x.", 2], ["xx/.x/.x", 2],
    ["xxx/.x.", 2], [".x./xxx", 2], ["x./xx/x.", 2], [".x/xx/.x", 2],
    ["xx./.xx", 2], [".xx/xx.", 2], ["x./xx/.x", 2], [".x/xx/x.", 2],
    ["xxx/x../x..", 1], ["xxx/..x/..x", 1], ["x../x../xxx", 1], ["..x/..x/xxx", 1]
  ].map(function (s) {
    var cells = [], rows = s[0].split("/");
    rows.forEach(function (row, r) { row.split("").forEach(function (ch, c) { if (ch === "x") cells.push([r, c]); }); });
    return { cells: cells, h: rows.length, w: rows[0].length, wt: s[1] };
  });
  // Her renk: açık ton, koyu ton (mücevher görünümü için)
  var BL_COLORS = [["#ff9cc2", "#e0457f"], ["#cfa9ff", "#8457ec"], ["#ffc98a", "#f0841c"], ["#94e6b2", "#27a862"],
    ["#99d0ff", "#3a86ee"], ["#ffa596", "#e24b45"], ["#ffe485", "#eaa900"]];
  var BL_PRAISE = ["", "", "Harika!", "Muhteşem!", "Efsane!", "İnanılmaz!"];
  function rng(seed) { return function () { seed |= 0; seed = seed + 0x6D2B79F5 | 0; var t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  function heartPath(c, x, y, s) {
    c.beginPath(); c.moveTo(x, y + s * 0.35);
    c.bezierCurveTo(x - s * 0.6, y - s * 0.1, x - s * 0.25, y - s * 0.55, x, y - s * 0.2);
    c.bezierCurveTo(x + s * 0.25, y - s * 0.55, x + s * 0.6, y - s * 0.1, x, y + s * 0.35);
  }
  function rrPath(c, x, y, w, h, rad) { c.beginPath(); c.moveTo(x + rad, y); c.arcTo(x + w, y, x + w, y + h, rad); c.arcTo(x + w, y + h, x, y + h, rad); c.arcTo(x, y + h, x, y, rad); c.arcTo(x, y, x + w, y, rad); c.closePath(); }
  // Blok görüntüsü bir kez çizilip önbellekte tutulur (her karede degrade hesaplanmaz).
  var BL_SPRITES = {};
  function sprite(ci, s, dpr) {
    var key = ci + ":" + s + ":" + dpr;
    if (BL_SPRITES[key]) return BL_SPRITES[key];
    var cv = document.createElement("canvas"), px = Math.ceil(s * dpr);
    cv.width = cv.height = px;
    var c = cv.getContext("2d"); c.scale(dpr, dpr);
    var col = BL_COLORS[ci], g = s * 0.05, r = s * 0.22, w = s - 2 * g, gr;
    rrPath(c, g, g, w, w, r);
    gr = c.createLinearGradient(0, g, 0, g + w); gr.addColorStop(0, col[0]); gr.addColorStop(1, col[1]);
    c.fillStyle = gr; c.fill();
    c.save(); rrPath(c, g, g, w, w, r); c.clip();
    // alt gölge kenarı
    c.fillStyle = "rgba(0,0,0,.16)"; c.fillRect(g, g + w * 0.86, w, w * 0.14);
    // üst parlaklık
    rrPath(c, g + w * 0.08, g + w * 0.06, w * 0.84, w * 0.42, r * 0.8);
    gr = c.createLinearGradient(0, g, 0, g + w * 0.48); gr.addColorStop(0, "rgba(255,255,255,.62)"); gr.addColorStop(1, "rgba(255,255,255,.05)");
    c.fillStyle = gr; c.fill();
    c.restore();
    // kabartma kalp
    heartPath(c, s / 2, s * 0.56, s * 0.42); c.fillStyle = "rgba(255,255,255,.30)"; c.fill();
    // parıltı noktası
    c.beginPath(); c.ellipse(g + w * 0.24, g + w * 0.2, w * 0.08, w * 0.05, -0.6, 0, 7); c.fillStyle = "rgba(255,255,255,.85)"; c.fill();
    rrPath(c, g + 0.5, g + 0.5, w - 1, w - 1, r); c.strokeStyle = "rgba(255,255,255,.35)"; c.lineWidth = 1; c.stroke();
    BL_SPRITES[key] = cv;
    return cv;
  }

  function blocks() {
    lobby("blok", "Kalpli bloklar", "💎", "Parçaları sürükleyip tahtaya yerleştir. Dolan satır ve sütunlar kalbe dönüşüp patlar. Birlikte oynarsanız aynı parçalarla yarışırsınız.", function (net) {
      var N = 8, other = 0, otherDone = false, raf = 0, timer = 0, G, started = false;
      function fresh(seed) { return { g: new Array(N * N).fill(0), t: [], s: 0, k: 0, seed: seed, over: false }; }
      function persist() { if (!net) { B.state.blok = G.over ? null : G; B.save(); } }
      function fits(sh, r, c) {
        for (var i = 0; i < sh.cells.length; i++) {
          var rr = r + sh.cells[i][0], cc = c + sh.cells[i][1];
          if (rr < 0 || cc < 0 || rr >= N || cc >= N || G.g[rr * N + cc]) return false;
        }
        return true;
      }
      function canPlace(sh) { for (var r = 0; r <= N - sh.h; r++) for (var c = 0; c <= N - sh.w; c++) if (fits(sh, r, c)) return true; return false; }
      function deal() {
        var rnd = rng(G.seed), total = BL_SHAPES.reduce(function (a, s) { return a + s.wt; }, 0);
        function one() { var x = rnd() * total, i = 0; while ((x -= BL_SHAPES[i].wt) > 0) i++; return [i, Math.floor(rnd() * BL_COLORS.length)]; }
        // Tahtaya en az bir parça sığana kadar dene; boş tahtada ilk deneme yeter.
        for (var tries = 0; tries < 25; tries++) {
          G.t = [one(), one(), one()];
          if (G.t.some(function (p) { return canPlace(BL_SHAPES[p[0]]); })) break;
        }
        G.seed = Math.floor(rnd() * 2147483647);
        dealT0 = performance.now();
      }
      // ---- Ekran ----
      var cv, ctx, W, H, cell, bx, by, tc, ty, dpr, drag = null;
      var fx = [], parts = [], pops = [], placedAt = {}, dealT0 = 0, shakeT0 = -1e9, banner = null, shown = 0, trayBg = "#fff";
      function screen() {
        app.innerHTML = header("Kalpli bloklar", net ? "" : '<button class="back" id="bnew" aria-label="Yeni oyun">↻</button>') +
          '<div class="bl-top"><div class="bl-box"><small>Puan</small><b id="bsc">0</b></div>' +
          '<div class="bl-box"><small>' + (net ? esc(NET.other) : "🏆 Rekor") + '</small><b id="bbest">0</b></div></div>' +
          '<div class="blok"><canvas id="bcv"></canvas><div class="overlay" id="ov"></div></div>';
        bindBack(function () { cancelAnimationFrame(raf); clearInterval(timer); });
        var nb = app.querySelector("#bnew");
        if (nb) nb.onclick = function () {
          if (nb.dataset.sure) { round(); return; }
          nb.dataset.sure = "1"; nb.textContent = "Emin?"; nb.classList.add("sure");
          sl(2200, function () { delete nb.dataset.sure; nb.textContent = "↻"; nb.classList.remove("sure"); });
        };
        cv = app.querySelector("#bcv"); ctx = cv.getContext("2d");
        trayBg = getComputedStyle(app).getPropertyValue("--card").trim() || "#fff";
        shown = G.s;
        size();
        cv.addEventListener("pointerdown", down); cv.addEventListener("pointermove", move);
        cv.addEventListener("pointerup", up); cv.addEventListener("pointercancel", up);
        cancelAnimationFrame(raf); raf = requestAnimationFrame(draw);
      }
      function size() {
        dpr = window.devicePixelRatio || 1;
        W = cv.parentNode.clientWidth; cell = Math.floor((W - 28) / N);
        bx = Math.round((W - cell * N) / 2); by = 14;
        tc = cell * 2.7; // tepsi yüksekliği
        ty = by + cell * N + 26; H = ty + tc + 10;
        cv.width = W * dpr; cv.height = H * dpr; cv.style.height = H + "px";
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      }
      function slotCenter(i) { return [W / 6 * (2 * i + 1), ty + tc / 2]; }
      // Tepside her parça kendi boyuna göre küçültülür.
      function trayCell(sh) { return Math.min(cell * 0.62, (W / 3 - 14) / sh.w, (tc - 16) / sh.h); }
      function pos(e) { var r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }
      // Sürüklenen parça parmağın üstünde durur ki parmak tahtayı kapatmasın.
      function dragOrigin(d) { var sh = BL_SHAPES[G.t[d.i][0]], lift = d.touch ? cell * 1.1 : cell * 0.2; return [d.x - sh.w * cell / 2, d.y - sh.h * cell - lift]; }
      function target(d) {
        var o = dragOrigin(d), sh = BL_SHAPES[G.t[d.i][0]];
        var c = Math.round((o[0] - bx) / cell), r = Math.round((o[1] - by) / cell);
        return fits(sh, r, c) ? [r, c] : null;
      }
      function down(e) {
        if (G.over || !started) return;
        var p = pos(e);
        if (p[1] < ty - 14) return;
        var i = Math.min(2, Math.max(0, Math.floor(p[0] / (W / 3))));
        if (!G.t[i]) return;
        drag = { i: i, x: p[0], y: p[1], touch: e.pointerType !== "mouse", t0: performance.now() };
        try { cv.setPointerCapture(e.pointerId); } catch (x) {}
      }
      function move(e) { if (!drag) return; var p = pos(e); drag.x = p[0]; drag.y = p[1]; }
      function up() {
        if (!drag) return;
        var d = drag, t = target(d); drag = null;
        if (t) place(d.i, t[0], t[1]);
      }
      function lines() {
        var rows = [], cols = [], r, c, full;
        for (r = 0; r < N; r++) { full = true; for (c = 0; c < N; c++) if (!G.g[r * N + c]) { full = false; break; } if (full) rows.push(r); }
        for (c = 0; c < N; c++) { full = true; for (r = 0; r < N; r++) if (!G.g[r * N + c]) { full = false; break; } if (full) cols.push(c); }
        return [rows, cols];
      }
      function burst(k, ci, now) {
        var x = bx + (k % N + 0.5) * cell, y = by + (Math.floor(k / N) + 0.5) * cell;
        for (var j = 0; j < 3; j++) {
          var a = Math.random() * 6.283, v = 60 + Math.random() * 140;
          parts.push({ x: x, y: y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 120, t0: now, life: 650 + Math.random() * 350,
            ci: ci, heart: j === 0, s: cell * (0.22 + Math.random() * 0.2), rot: Math.random() * 6 });
        }
      }
      function place(i, r, c) {
        var p = G.t[i], sh = BL_SHAPES[p[0]], now = performance.now();
        sh.cells.forEach(function (q) { var k = (r + q[0]) * N + c + q[1]; G.g[k] = p[1] + 1; placedAt[k] = now; });
        G.t[i] = null;
        var L = lines(), n = L[0].length + L[1].length, gain = sh.cells.length, clean = false;
        if (n) {
          var gone = {};
          L[0].forEach(function (rr) { for (var cc = 0; cc < N; cc++) gone[rr * N + cc] = 1; });
          L[1].forEach(function (cc) { for (var rr = 0; rr < N; rr++) gone[rr * N + cc] = 1; });
          Object.keys(gone).forEach(function (k, j) { k = +k; fx.push({ k: k, ci: G.g[k] - 1, t0: now + j * 12 }); burst(k, G.g[k] - 1, now); G.g[k] = 0; });
          L[0].forEach(function (rr) { fx.push({ row: rr, t0: now }); });
          L[1].forEach(function (cc) { fx.push({ col: cc, t0: now }); });
          G.k++;
          gain += 10 * n * (n + 1) / 2 + (G.k > 1 ? 10 * (G.k - 1) : 0);
          if (G.g.every(function (v) { return !v; })) { gain += 100; clean = true; }
          if (n >= 2) shakeT0 = now;
          var txt = clean ? "Tertemiz!" : BL_PRAISE[Math.min(n, 5)] || (G.k > 1 ? "Kombo ×" + G.k : "");
          if (txt) banner = { txt: txt, sub: G.k > 1 && txt.indexOf("Kombo") < 0 ? "Kombo ×" + G.k : "", t0: now };
          try { navigator.vibrate && navigator.vibrate(n > 1 ? [30, 40, 30] : 30); } catch (x) {}
        } else G.k = 0;
        G.s += gain;
        pops.push({ txt: "+" + gain, x: bx + (c + sh.w / 2) * cell, y: by + (r + sh.h / 2) * cell, t0: now, big: n > 0 });
        if (!G.t.some(Boolean)) deal();
        if (!G.t.some(function (q) { return q && canPlace(BL_SHAPES[q[0]]); })) G.over = true;
        persist();
        if (G.over) sl(900, end);
      }
      // ---- Çizim ----
      function ease(t) { t = Math.min(1, Math.max(0, t)); var c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); }
      function blk(x, y, s, ci, alpha, scale) {
        var sp = sprite(ci, Math.round(s), dpr), z = s * (scale || 1);
        ctx.globalAlpha = alpha == null ? 1 : alpha;
        ctx.drawImage(sp, x + (s - z) / 2, y + (s - z) / 2, z, z);
        ctx.globalAlpha = 1;
      }
      function cellGlow(x, y, a) { rrPath(ctx, x + 2, y + 2, cell - 4, cell - 4, cell * 0.2); ctx.fillStyle = "rgba(255,255,255," + a + ")"; ctx.fill(); }
      function draw(now) {
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, W, H);
        var sk = now - shakeT0 < 260 ? (1 - (now - shakeT0) / 260) * 5 : 0;
        if (sk) ctx.translate((Math.random() - 0.5) * sk, (Math.random() - 0.5) * sk);
        // tahta çerçevesi
        var fw = cell * N + 16, gr;
        ctx.save(); ctx.shadowColor = "rgba(90,20,60,.35)"; ctx.shadowBlur = 18; ctx.shadowOffsetY = 8;
        rrPath(ctx, bx - 8, by - 8, fw, fw, 20);
        gr = ctx.createLinearGradient(0, by - 8, 0, by + fw); gr.addColorStop(0, "#5a2650"); gr.addColorStop(1, "#2f1232");
        ctx.fillStyle = gr; ctx.fill(); ctx.restore();
        rrPath(ctx, bx - 7.5, by - 7.5, fw - 1, fw - 1, 19.5); ctx.strokeStyle = "rgba(255,190,220,.28)"; ctx.lineWidth = 1; ctx.stroke();
        var r, c, k;
        for (r = 0; r < N; r++) for (c = 0; c < N; c++) {
          rrPath(ctx, bx + c * cell + 2, by + r * cell + 2, cell - 4, cell - 4, cell * 0.2);
          ctx.fillStyle = (r + c) % 2 ? "rgba(255,255,255,.055)" : "rgba(255,255,255,.08)"; ctx.fill();
        }
        // önizleme: silinecek satır ve sütunlar parlar
        var hot = {}, tgt = null;
        if (drag) {
          tgt = target(drag);
          if (tgt) {
            var p = G.t[drag.i], sh = BL_SHAPES[p[0]], save = G.g.slice();
            sh.cells.forEach(function (q) { G.g[(tgt[0] + q[0]) * N + tgt[1] + q[1]] = p[1] + 1; });
            var L = lines(); G.g = save;
            L[0].forEach(function (rw) { for (var x = 0; x < N; x++) hot[rw * N + x] = 1; });
            L[1].forEach(function (cl) { for (var y = 0; y < N; y++) hot[y * N + cl] = 1; });
          }
        }
        var pulse = 0.5 + 0.5 * Math.sin(now / 110);
        for (k = 0; k < N * N; k++) {
          if (!G.g[k]) continue;
          var x0 = bx + (k % N) * cell, y0 = by + Math.floor(k / N) * cell, sc = 1;
          if (placedAt[k]) { var a = (now - placedAt[k]) / 260; if (a >= 1) delete placedAt[k]; else sc = 0.7 + 0.3 * ease(a); }
          blk(x0, y0, cell, G.g[k] - 1, 1, sc);
          if (hot[k]) cellGlow(x0, y0, 0.25 + 0.25 * pulse);
        }
        if (tgt) {
          var p2 = G.t[drag.i], sh2 = BL_SHAPES[p2[0]];
          sh2.cells.forEach(function (q) {
            var x1 = bx + (tgt[1] + q[1]) * cell, y1 = by + (tgt[0] + q[0]) * cell;
            blk(x1, y1, cell, p2[1], 0.4);
            if (hot[(tgt[0] + q[0]) * N + tgt[1] + q[1]]) cellGlow(x1, y1, 0.2 + 0.2 * pulse);
          });
        }
        // silinme: satır boyunca parlama, bloklar büyüyüp kaybolur
        fx = fx.filter(function (f) {
          var a = (now - f.t0) / 420;
          if (a < 0) { if (f.k != null) blk(bx + (f.k % N) * cell, by + Math.floor(f.k / N) * cell, cell, f.ci); return true; }
          if (a >= 1) return false;
          if (f.k == null) {
            ctx.globalAlpha = (1 - a) * 0.8; ctx.fillStyle = "#fff";
            if (f.row != null) rrPath(ctx, bx, by + f.row * cell + cell * a * 0.4, cell * N, cell * (1 - a * 0.8), cell * 0.25);
            else rrPath(ctx, bx + f.col * cell + cell * a * 0.4, by, cell * (1 - a * 0.8), cell * N, cell * 0.25);
            ctx.fill(); ctx.globalAlpha = 1; return true;
          }
          blk(bx + (f.k % N) * cell, by + Math.floor(f.k / N) * cell, cell, f.ci, 1 - a, 1 + a * 0.25);
          return true;
        });
        // parçacıklar: kalpler ve parıltılar
        parts = parts.filter(function (q) {
          var a = (now - q.t0) / q.life; if (a >= 1) return false;
          var t = (now - q.t0) / 1000, x = q.x + q.vx * t, y = q.y + q.vy * t + 380 * t * t;
          ctx.globalAlpha = 1 - a; ctx.fillStyle = BL_COLORS[q.ci][0];
          if (q.heart) { heartPath(ctx, x, y, q.s * 1.6); ctx.fill(); }
          else { ctx.save(); ctx.translate(x, y); ctx.rotate(q.rot + t * 6); ctx.fillRect(-q.s / 2, -q.s / 2, q.s, q.s); ctx.restore(); }
          ctx.globalAlpha = 1; return true;
        });
        // tepsi
        rrPath(ctx, 6, ty - 8, W - 12, tc + 6, 18); ctx.globalAlpha = 0.6; ctx.fillStyle = trayBg; ctx.fill(); ctx.globalAlpha = 1;
        ctx.strokeStyle = "rgba(240,108,148,.18)"; ctx.lineWidth = 1; ctx.stroke();
        for (var i = 0; i < 3; i++) {
          var q = G.t[i]; if (!q || (drag && drag.i === i)) continue;
          var s2 = BL_SHAPES[q[0]], ctr = slotCenter(i), ok = canPlace(s2), z2 = trayCell(s2);
          var ap = ease((now - dealT0 - i * 70) / 320);
          if (ap <= 0) continue;
          s2.cells.forEach(function (z) {
            blk(ctr[0] - s2.w * z2 / 2 + z[1] * z2, ctr[1] - s2.h * z2 / 2 + z[0] * z2 + (1 - ap) * 30, z2, q[1], ok ? Math.min(1, ap) : 0.28, Math.max(0.01, ap));
          });
        }
        if (drag) {
          var o = dragOrigin(drag), ds = BL_SHAPES[G.t[drag.i][0]], dc = G.t[drag.i][1], ga = Math.min(1, (now - drag.t0) / 120);
          ctx.save(); ctx.shadowColor = "rgba(60,10,40,.35)"; ctx.shadowBlur = 14; ctx.shadowOffsetY = 10;
          ds.cells.forEach(function (z) { blk(o[0] + z[1] * cell, o[1] + z[0] * cell, cell, dc, 1, 0.8 + 0.2 * ga); });
          ctx.restore();
        }
        // puan yazıları
        ctx.textAlign = "center"; ctx.textBaseline = "middle";
        pops = pops.filter(function (pp) {
          var a = (now - pp.t0) / 900; if (a >= 1) return false;
          ctx.globalAlpha = 1 - a * a; ctx.font = "800 " + (pp.big ? 22 : 16) + "px Nunito, system-ui, sans-serif";
          ctx.lineWidth = 4; ctx.strokeStyle = "rgba(47,18,50,.65)"; ctx.strokeText(pp.txt, pp.x, pp.y - a * 34);
          ctx.fillStyle = pp.big ? "#ffe485" : "#fff"; ctx.fillText(pp.txt, pp.x, pp.y - a * 34);
          ctx.globalAlpha = 1; return true;
        });
        // övgü yazısı
        if (banner) {
          var ba = (now - banner.t0) / 1100;
          if (ba >= 1) banner = null;
          else {
            var bs = ease(Math.min(1, ba * 4)), cx = bx + cell * N / 2, cy = by + cell * N * 0.42;
            ctx.save(); ctx.translate(cx, cy - ba * 14); ctx.scale(bs, bs); ctx.globalAlpha = ba > 0.75 ? (1 - ba) * 4 : 1;
            ctx.font = "700 " + Math.round(cell * 1.05) + "px 'Dancing Script', cursive";
            var tg = ctx.createLinearGradient(0, -cell / 2, 0, cell / 2); tg.addColorStop(0, "#fff3a6"); tg.addColorStop(1, "#ff8fb8");
            ctx.lineWidth = 6; ctx.strokeStyle = "rgba(47,18,50,.75)"; ctx.strokeText(banner.txt, 0, 0);
            ctx.fillStyle = tg; ctx.fillText(banner.txt, 0, 0);
            if (banner.sub) { ctx.font = "800 " + Math.round(cell * 0.38) + "px Nunito, system-ui, sans-serif"; ctx.lineWidth = 4; ctx.strokeText(banner.sub, 0, cell * 0.72); ctx.fillStyle = "#fff"; ctx.fillText(banner.sub, 0, cell * 0.72); }
            ctx.restore();
          }
        }
        if (G.over) { ctx.setTransform(dpr, 0, 0, dpr, 0, 0); rrPath(ctx, bx - 8, by - 8, fw, fw, 20); ctx.fillStyle = "rgba(29,17,36,.35)"; ctx.fill(); }
        hud();
        raf = requestAnimationFrame(draw);
      }
      function hud() {
        // puan sayarak yükselir
        if (shown < G.s) shown = Math.min(G.s, shown + Math.max(1, Math.ceil((G.s - shown) / 8)));
        else shown = G.s;
        var a = app.querySelector("#bsc"), b = app.querySelector("#bbest"); if (!a) return;
        var vb = net ? other : Math.max(B.state.blokBest || 0, G.s);
        if (a._v !== shown) { a.textContent = shown; a._v = shown; }
        if (b._v !== vb) { b.textContent = vb; b._v = vb; }
      }
      // ---- Bitiş ----
      function end() {
        clearInterval(timer);
        if (net) send({ t: "final", s: G.s });
        var best = B.state.blokBest || 0, score = G.s;
        if (score > best) B.state.blokBest = score;
        B.save();
        var ov = app.querySelector("#ov"); if (!ov) return;
        ov.style.display = "grid";
        function show() {
          var head, line;
          if (!net) { head = score > best ? "Yeni rekor!" : "Yer kalmadı"; line = score > best ? "Önceki rekor: " + best : "Rekor: " + Math.max(best, score); }
          else if (!otherDone) { head = "Bitti!"; line = esc(NET.other) + " bekleniyor…"; }
          else { head = score === other ? "Berabere 💞" : score > other ? "Kazandın!" : esc(NET.other) + " kazandı"; line = score + " - " + other; }
          ov.innerHTML = '<div class="ov-card bl-end"><div class="note-title">' + head + '</div><div class="bl-big">' + score + '</div><p class="muted">' + line + '</p>' +
            (!net || NET.host ? '<button class="btn" id="again">Yeniden oyna</button>' : '<p class="muted">Yeni turu ' + esc(NET.other) + ' başlatabilir.</p>') + '</div>';
          var a = app.querySelector("#again"); if (a) a.onclick = function () { round(); };
        }
        show();
        if (net && !otherDone) NET.onFinalShow = show;
        B.hearts(ov);
      }
      function round(seed) {
        other = 0; otherDone = false; NET.onFinalShow = null; fx = []; parts = []; pops = []; placedAt = {}; banner = null;
        if (seed == null) seed = Math.floor(Math.random() * 2147483647);
        if (net && NET.host) send({ t: "start", seed: seed });
        G = fresh(seed); deal(); started = true;
        screen(); persist();
        clearInterval(timer);
        if (net) timer = setInterval(function () { send({ t: "score", s: G.s }); }, 700);
      }
      if (net) {
        onMsg(function (d) {
          if (d.t === "start") round(d.seed);
          if (d.t === "score") other = d.s;
          if (d.t === "final") { other = d.s; otherDone = true; if (NET.onFinalShow) NET.onFinalShow(); }
        });
        NET.onClose = lostNote;
        if (NET.host) round(); else { app.innerHTML = header("Kalpli bloklar") + '<p class="center muted">Oyun başlıyor…</p>'; bindBack(); }
      } else if (B.state.blok && !B.state.blok.over) { G = B.state.blok; started = true; dealT0 = performance.now(); screen(); }
      else round();
    });
  }

  window.GAMES = { puzzle: puzzle, memory: memory, catcher: catcher, blocks: blocks };
})();
