// DRS replay layer on the overlay. Lives inside .stage, under the score bar. If anything here fails the score bar carries on.
(function () {
  var st = document.querySelector(".stage"), el = document.createElement("div"); el.id = "drs";
  el.innerHTML = '<canvas width="1280" height="720"></canvas><div class="dh"><b>DRS REVIEW</b><span>TEST</span></div><div class="dp"></div><div class="dl"><i></i></div><div class="dv"></div>';
  st.insertBefore(el, st.firstChild);
  var css = document.createElement("style");
  css.textContent = '#drs{position:absolute;inset:0;opacity:0;transition:opacity .35s;pointer-events:none}#drs.on{opacity:1}#drs canvas{position:absolute;inset:0;width:100%;height:100%;display:none}#drs.play canvas{display:block}' +
    '#drs .dh{position:absolute;left:3%;top:5%;display:flex;border-radius:calc(var(--u)*.6);overflow:hidden;font-weight:900;font-size:calc(var(--u)*2.2);letter-spacing:.04em}#drs .dh b{background:#e8b83c;color:#0d1016;padding:calc(var(--u)*.6) calc(var(--u)*1.4)}#drs .dh span{background:#0d1016;color:#fff;padding:calc(var(--u)*.6) calc(var(--u)*1.1)}' +
    '#drs .dp{position:absolute;right:3%;top:5%;background:#0d1016;color:#fff;font-weight:800;font-size:calc(var(--u)*1.7);padding:calc(var(--u)*.7) calc(var(--u)*1.3);border-radius:calc(var(--u)*.6)}#drs .dl{position:absolute;left:3%;top:calc(5% + var(--u)*4.4);width:calc(var(--u)*24);height:calc(var(--u)*.5);background:#0d1016;border-radius:9px;overflow:hidden}#drs .dl i{display:block;height:100%;width:0;background:#e8b83c}#drs.play .dl{display:none}';
  css.textContent += '#drs .dv{position:absolute;right:3%;top:calc(5% + var(--u)*4.6);width:calc(var(--u)*29);box-sizing:border-box;font-weight:800;font-size:calc(var(--u)*1.7);color:#fff}#drs .dv div{box-sizing:border-box;width:100%;display:flex;justify-content:space-between;align-items:center;background:#0d1016f2;padding:calc(var(--u)*.55) calc(var(--u)*.7) calc(var(--u)*.55) calc(var(--u)*1.2);margin-bottom:calc(var(--u)*.25);border-radius:calc(var(--u)*.5);opacity:0;transform:translateX(30%);transition:all .3s}#drs .dv div.s{opacity:1;transform:none}#drs .dv b{padding:calc(var(--u)*.35) calc(var(--u)*1);border-radius:calc(var(--u)*.4);font-weight:900;white-space:nowrap}#drs .dv .big{font-size:calc(var(--u)*2.05)}#drs .dv small{display:block;background:#0d1016f2;padding:calc(var(--u)*.4) calc(var(--u)*1.2);border-radius:calc(var(--u)*.5);font-size:calc(var(--u)*1.15);font-weight:700;opacity:.92}';
  document.head.appendChild(css);
  var cv = el.querySelector("canvas"), cx = cv.getContext("2d"), dv = el.querySelector(".dv"), dp = el.querySelector(".dp"), bar = el.querySelector(".dl i"), packs = {}, cur = null, run = 0, hideT = null;
  function show(t) { clearTimeout(hideT); dp.textContent = t; el.classList.add("on"); }
  function hide() { run++; clearTimeout(hideT); el.classList.remove("on"); dv.innerHTML = ""; setTimeout(function () { if (!el.classList.contains("on")) el.classList.remove("play"); }, 400); }
  function bmp(b) { var bl = new Blob([b], { type: "image/jpeg" }); return new Promise(function (r) { var u = URL.createObjectURL(bl), im = new Image(); im.onload = function () { URL.revokeObjectURL(u); r(im); }; im.onerror = function () { r(null); }; im.src = u; }); }
  function poly(a) { cx.beginPath(); a.forEach(function (p, i) { i ? cx.lineTo(p[0] * 1280, p[1] * 720) : cx.moveTo(p[0] * 1280, p[1] * 720); }); cx.closePath(); }
  function draw(im, L, a) {
    if (im) cx.drawImage(im, 0, 0, 1280, 720); if (!L || !a) return;
    cx.globalAlpha = a; poly(L.strip); cx.fillStyle = "rgba(232,184,60,.30)"; cx.fill(); cx.strokeStyle = "#e8b83c"; cx.lineWidth = 3; cx.stroke(); poly(L.st); cx.strokeStyle = "#fff"; cx.stroke(); cx.globalAlpha = 1;
  }
  function phase(list, speed, L, my) {
    return new Promise(function (res) {
      if (!list.length) return res(); var t0 = null, dur = list[list.length - 1].t / speed;
      (function tick(now) { if (my !== run) return res(); if (now === undefined) return requestAnimationFrame(tick); if (t0 === null) t0 = now;
        var e = now - t0, k = 0; while (k < list.length - 1 && list[k + 1].t / speed <= e) k++;
        draw(list[k].im, L, L ? Math.min(1, e / 600) : 0); if (e < dur + 60) requestAnimationFrame(tick); else res(); })();
    });
  }
  // ---------- ball path, drawn over the slow motion ----------
  function pt(p) { return [p[0] * 1280, p[1] * 720]; }
  function tube(P, a, z, col, dash) {
    if (z - a < 1) return; cx.save(); cx.lineCap = "round"; cx.lineJoin = "round"; if (dash) cx.setLineDash([3, 15]);
    [[11, "rgba(0,0,0,.35)"], [8, col], [3, "rgba(255,255,255,.45)"]].forEach(function (s, i) { if (dash && i === 2) return; cx.lineWidth = s[0]; cx.strokeStyle = s[1]; cx.beginPath(); for (var k = a; k <= z; k++) { var q = pt(P[k]); k === a ? cx.moveTo(q[0], q[1]) : cx.lineTo(q[0], q[1]); } cx.stroke(); }); cx.restore();
  }
  function ring(p, col, r) { var q = pt(p); cx.lineWidth = 5; cx.strokeStyle = "rgba(0,0,0,.4)"; cx.beginPath(); cx.ellipse(q[0], q[1], r + 1, r * 0.62 + 1, 0, 0, 7); cx.stroke(); cx.lineWidth = 3.5; cx.strokeStyle = col; cx.beginPath(); cx.ellipse(q[0], q[1], r, r * 0.62, 0, 0, 7); cx.stroke(); }
  function ball(p) { var q = pt(p), g = cx.createRadialGradient(q[0] - 3, q[1] - 3, 1, q[0], q[1], 9); g.addColorStop(0, "#ff9d9d"); g.addColorStop(0.5, "#d81e2c"); g.addColorStop(1, "#7d0a14"); cx.fillStyle = g; cx.beginPath(); cx.arc(q[0], q[1], 9, 0, 7); cx.fill(); }
  function paint(im, L, K, t, ext, flash) {
    draw(im, L, 1); var P = K.path, last = K.n - 1, f = Math.max(0, Math.min(1, (t - K.t0) / (K.t1 - K.t0))), k = Math.round(f * last); if (t < K.t0) return;
    var bi = K.tb === null ? -1 : Math.round((K.tb - K.t0) / (K.t1 - K.t0) * last), far = ext ? last + Math.round((P.length - 1 - last) * ext) : k;
    if (flash) { var hit = K.w === "HITTING" ? "rgba(230,30,45," : K.w === "MISSING" ? null : "rgba(240,150,20,"; if (hit && L) { poly(L.st); cx.fillStyle = hit + (0.35 + 0.3 * flash) + ")"; cx.fill(); } }
    if (ext) tube(P, last, far, "#ff8f98", true); tube(P, 0, k, "#d81e2c"); if (bi >= 0 && k >= bi) ring(P[bi], "#2fe07a", 15); if (k >= last) ring(P[last], "#4aa8ff", 13); ball(P[ext ? far : k]);
  }
  var COL = { "IN LINE": "#1b9e4b", "HITTING": "#d02433", "MISSING": "#4a5164", "FULL TOSS": "#4a5164", "UMPIRE'S CALL": "#e08a12", "OUTSIDE LEG": "#4a5164", "OUTSIDE OFF": "#4a5164", "OUT": "#d02433", "NOT OUT": "#1b9e4b" };
  function panel(K) {
    var row = function (a, v, big) { return '<div' + (big ? ' class="big"' : "") + '><span>' + a + '</span><b style="background:' + (COL[v] || "#4a5164") + '">' + v + '</b></div>'; }, call = K.v === "UMPIRE'S CALL", fin = call ? (K.orig || K.v) : K.v;
    return row("PITCHING", K.p) + row("IMPACT", K.i) + row("WICKETS", K.w) + (K.orig ? row("UMPIRE GAVE", K.orig) : "") + row(call && K.orig ? "STAYS" : "TRACKING", fin, 1) + '<div><span>BALL SPEED</span><b style="background:#2c3240">≈ ' + K.k + ' KM/H</b></div><div class="n"><span style="font-size:.7em">TEST · SINGLE-CAMERA ESTIMATE</span></div>';
  }
  function tracked(z, L, K, my) {
    return new Promise(function (res) {
      var t0 = null, sp = 0.28, end = z[z.length - 1].t, imp = Math.min(end, K.t1), rows = null, shown = 0, m = 0; dv.innerHTML = panel(K); rows = dv.children;
      (function tick(now) {
        if (my !== run) return res(); if (now === undefined) return requestAnimationFrame(tick); if (t0 === null) t0 = now;
        var e = now - t0, t = Math.min(imp, e * sp), k = 0; while (k < z.length - 1 && z[k + 1].t <= t) k++;
        var after = e - imp / sp, ext = after > 500 ? Math.min(1, (after - 500) / 900) : 0, fl = after > 1400 ? 0.5 + 0.5 * Math.sin(after / 130) : 0;
        paint(z[k].im, L, K, t, ext, fl); if (after > 0) dp.textContent = "BALL TRACKING";
        var want = after < 700 ? 0 : 1 + Math.floor((after - 700) / 750); while (shown < want && shown < rows.length) rows[shown++].classList.add("s");
        if (after < 700 + rows.length * 750 + 4200) requestAnimationFrame(tick); else res();
      })();
    });
  }
  function wait(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function play(p) {
    var my = ++run, w = p.f.filter(function (x) { return x && x.im && x.p === "w"; }), z = p.f.filter(function (x) { return x && x.im && x.p === "z"; }), L = p.lines || {}, K = p.trk;
    if (p.one && z.length) {                                     // the same pictures serve normal speed and slow motion
      w = z; var a = p.one[0], c = p.one[1]; z = w.filter(function (x) { return x.t >= a && x.t <= c; }).map(function (x) { return { t: x.t - a, im: x.im }; }); if (!z.length) z = w;
      else if (K) { K = Object.assign({}, K); K.t0 -= a; K.t1 -= a; if (K.tb !== null) K.tb -= a; }
    }
    if (!w.length && !z.length) return hide();
    var ok = function () { return my === run; };
    show("LAST BALL"); el.classList.add("play");
    dv.innerHTML = "";
    phase(w, 1, null, my).then(function () { if (ok()) { dp.textContent = "SLOW MOTION"; return K && z.length ? tracked(z, L.z, K, my) : phase(z, 0.3, L.z, my).then(function () { return ok() ? wait(1800) : 0; }); } })
      .then(function () { if (ok()) hide(); });
  }
  function onMsg(h, b) {
    if (h.k === "stop") return hide();
    if (h.k === "again") { if (packs[h.id]) play(packs[h.id]); return; }
    if (h.k === "begin") { packs = {}; cur = packs[h.id] = { id: h.id, n: h.n, got: 0, f: [], lines: h.lines, trk: h.trk, one: h.one, jobs: [] }; run++; dv.innerHTML = ""; el.classList.remove("play"); bar.style.width = "0"; show("LOADING LAST BALL"); hideT = setTimeout(hide, 45000); return; }
    var p = packs[h.id]; if (!p) return;
    if (h.k === "f") p.jobs.push(bmp(b).then(function (im) { p.f[h.i] = { p: h.p, t: h.t, im: im }; p.got++; bar.style.width = (100 * p.got / p.n) + "%"; }));
    if (h.k === "end") Promise.all(p.jobs).then(function () { if (packs[h.id] === p) play(p); });
  }
  window.DRSOV = { msg: onMsg, play: play, hide: hide, show: show };
  var Q = new URLSearchParams(location.search);
  if (Q.has("demo") || Q.has("test") || !window.RTCPeerConnection) { if (Q.has("rtc")) show(window.RTCPeerConnection ? "" : "THIS APP BLOCKS THE DIRECT LINK"); return; }
  var peer, net = new DrsNet(Q.get("ch") || window.ZAS.channel, { onCtl: function (o) {
    if (o.type === "drs" && o.act === "play" && !el.classList.contains("on")) { bar.style.width = "0"; show("LOADING LAST BALL"); hideT = setTimeout(hide, 20000); }
    if (o.type === "drs" && o.act === "stop") hide(); peer.onCtl(o); }, onStatus: function () {} });
  peer = new DrsOvPeer(net, onMsg, function (s) { if (Q.has("rtc")) show("DIRECT LINK: " + s.toUpperCase()); });
  setTimeout(function () { peer.hello(); }, 1500); if (Q.has("rtc")) show("WAITING FOR THE PITCH CAMERA");
})();
