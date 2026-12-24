// DRS replay layer on the overlay. Lives inside .stage, under the score bar. If anything here fails the score bar carries on.
(function () {
  var st = document.querySelector(".stage"), el = document.createElement("div"); el.id = "drs";
  el.innerHTML = '<canvas width="1280" height="720"></canvas><div class="dh"><b>DRS REVIEW</b><span>TEST</span></div><div class="dp"></div><div class="dl"><i></i></div>';
  st.insertBefore(el, st.firstChild);
  var css = document.createElement("style");
  css.textContent = '#drs{position:absolute;inset:0;opacity:0;transition:opacity .35s;pointer-events:none}#drs.on{opacity:1}#drs canvas{position:absolute;inset:0;width:100%;height:100%;display:none}#drs.play canvas{display:block}' +
    '#drs .dh{position:absolute;left:3%;top:5%;display:flex;border-radius:calc(var(--u)*.6);overflow:hidden;font-weight:900;font-size:calc(var(--u)*2.2);letter-spacing:.04em}#drs .dh b{background:#e8b83c;color:#0d1016;padding:calc(var(--u)*.6) calc(var(--u)*1.4)}#drs .dh span{background:#0d1016;color:#fff;padding:calc(var(--u)*.6) calc(var(--u)*1.1)}' +
    '#drs .dp{position:absolute;right:3%;top:5%;background:#0d1016;color:#fff;font-weight:800;font-size:calc(var(--u)*1.7);padding:calc(var(--u)*.7) calc(var(--u)*1.3);border-radius:calc(var(--u)*.6)}#drs .dl{position:absolute;left:3%;top:calc(5% + var(--u)*4.4);width:calc(var(--u)*24);height:calc(var(--u)*.5);background:#0d1016;border-radius:9px;overflow:hidden}#drs .dl i{display:block;height:100%;width:0;background:#e8b83c}#drs.play .dl{display:none}';
  document.head.appendChild(css);
  var cv = el.querySelector("canvas"), cx = cv.getContext("2d"), dp = el.querySelector(".dp"), bar = el.querySelector(".dl i"), packs = {}, cur = null, run = 0, hideT = null;
  function show(t) { clearTimeout(hideT); dp.textContent = t; el.classList.add("on"); }
  function hide() { run++; clearTimeout(hideT); el.classList.remove("on"); setTimeout(function () { if (!el.classList.contains("on")) el.classList.remove("play"); }, 400); }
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
  function wait(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function play(p) {
    var my = ++run, w = p.f.filter(function (x) { return x && x.im && x.p === "w"; }), z = p.f.filter(function (x) { return x && x.im && x.p === "z"; }), L = p.lines || {};
    if (!w.length && !z.length) return hide();
    var ok = function () { return my === run; };
    show("LAST BALL"); el.classList.add("play");
    phase(w, 1, null, my).then(function () { if (ok()) { dp.textContent = "SLOW MOTION"; return phase(z, 0.3, L.z, my); } })
      .then(function () { if (ok()) return wait(1800); }).then(function () { if (ok()) hide(); });
  }
  function onMsg(h, b) {
    if (h.k === "stop") return hide();
    if (h.k === "again") { if (packs[h.id]) play(packs[h.id]); return; }
    if (h.k === "begin") { packs = {}; cur = packs[h.id] = { id: h.id, n: h.n, got: 0, f: [], lines: h.lines, jobs: [] }; run++; el.classList.remove("play"); bar.style.width = "0"; show("LOADING LAST BALL"); hideT = setTimeout(hide, 45000); return; }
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
  setTimeout(function () { peer.hello(); }, 1500); if (Q.has("rtc")) show("WAITING FOR THE UMPIRE PHONE");
})();
