// Rolling memory of the pitch camera, HALF PITCH version: only the batter's half is kept, cut out of the full (4K) picture. One set of pictures for normal speed and slow motion.
(function (root) {
  var KEEP = 20000;
  function mk(w, h) { var c = document.createElement("canvas"); c.width = w; c.height = h; return c; }
  function Clip() { this.last = null; this.cw = mk(480, 270); this.wx = this.cw.getContext("2d", { willReadFrequently: true }); this.cz = mk(960, 540); this.cm = mk(48, 27); this.mx = this.cm.getContext("2d", { willReadFrequently: true }); this.clear(); }
  Clip.prototype.clear = function () { this.zoom = []; this.mot = []; this.prev = null; this.busy = 0; this.b = null; this.roi = null; this.bk = ""; };
  Clip.prototype.recrop = function () { this.zoom = []; this.mot = []; this.prev = null; this.b = null; this.roi = null; };
  Clip.prototype.seconds = function () { var a = this.zoom; return a.length ? Math.round((a[a.length - 1].t - a[0].t) / 1000) : 0; };
  // part of the picture used for slow motion: from mid-pitch to the batter's stumps, 16:9
  Clip.prototype.box = function (W, H, CAL) {
    if (!CAL) { var w0 = W * 0.6, h0 = w0 * 9 / 16; return { x: (W - w0) / 2, y: Math.max(0, (H - h0) / 2), w: w0, h: Math.min(H, h0) }; }
    var P = root.ReviewCore, xs = [], ys = [];
    [[-1.7, 0, 10], [1.7, 0, 10], [-1.7, 2.1, P.PITCH], [1.7, 2.1, P.PITCH], [-1.7, 0, P.PITCH], [1.7, 0, P.PITCH]].forEach(function (q) { var a = P.project(CAL.cam, q[0], q[1], q[2]); xs.push(a[0]); ys.push(a[1]); });
    var x0 = Math.min.apply(0, xs), x1 = Math.max.apply(0, xs), y0 = Math.min.apply(0, ys), y1 = Math.max.apply(0, ys);
    y1 += (y1 - y0) * 0.24;                                      // room for the score bar under the pitch
    var w = Math.max(x1 - x0, (y1 - y0) * 16 / 9), cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    w = Math.min(w, W, H * 16 / 9); var h = w * 9 / 16;
    return { x: Math.min(W - w, Math.max(0, cx - w / 2)), y: Math.min(H - h, Math.max(0, cy - h / 2)), w: w, h: h };
  };
  // two areas watched for movement: the batter (1 m either side of his stumps) and the bowler at the crease
  Clip.roi = function (W, H, CAL, b) {
    if (!CAL) return [{ x: b.x + b.w * 0.3, y: b.y, w: b.w * 0.4, h: b.h * 0.5 }, { x: b.x, y: b.y + b.h * 0.3, w: b.w, h: H - b.y - b.h * 0.3 }];
    var P = root.ReviewCore, q = function (x, y, z) {
      var a = P.project(CAL.cam, -x, 0, z), c = P.project(CAL.cam, x, y, z), x0 = Math.max(0, a[0]), y0 = Math.max(0, c[1]);
      return { x: x0, y: y0, w: Math.min(W, c[0]) - x0, h: Math.min(H, a[1]) - y0 };
    };
    return [q(1, 1.9, P.PITCH), q(1.8, 2.6, 1.2)];
  };
  Clip.prototype.move = function (v, q, k) {
    var m = this.mx; m.drawImage(v, q.x, q.y, q.w, q.h, 0, 0, 48, 27);
    var d = m.getImageData(0, 0, 48, 27).data, g = new Uint8Array(48 * 27), p = this.prev && this.prev[k], e = 0;
    for (var i = 0, j = 0; j < g.length; i += 4, j++) { g[j] = (d[i] + 2 * d[i + 1] + d[i + 2]) >> 2; if (p) e += Math.abs(g[j] - p[j]); }
    return { g: g, e: p ? e / g.length : null };
  };
  Clip.prototype.shot = function (arr, cv, t, q) {
    var self = this, rec = { t: t, b: null }; this.busy++;
    cv.toBlob(function (b) { self.busy--; if (b) { rec.b = b; arr.push(rec); } }, "image/jpeg", q);
  };
  Clip.prototype.push = function (v, t, W, H, CAL) {
    var b = this.b || (this.b = this.box(W, H, CAL)), lw = this.lw || 0, cut = t - KEEP;
    [this.zoom, this.mot].forEach(function (a) { while (a.length && a[0].t < cut) a.shift(); });
    if (this.busy > 8) return;                                   // phone too busy: skip this frame, times stay correct
    if (t - lw > 30) {                                           // movement is watched on one small copy of the whole picture
      this.lw = t; this.wx.drawImage(v, 0, 0, 480, 270); var k = 480 / W, sc = function (r) { return { x: r.x * k, y: r.y * k, w: Math.max(2, r.w * k), h: Math.max(2, r.h * k) }; };
      var q = this.roi || (this.roi = Clip.roi(W, H, CAL, b).map(sc)), A = this.move(this.cw, q[0], 0), B = this.move(this.cw, q[1], 1);
      if (A.e !== null) this.mot.push({ t: t, a: A.e, b: B.e }); this.prev = [A.g, B.g];
    }
    var zw = Math.min(1040, Math.max(640, Math.round(b.w / 2) * 2)), zh = Math.round(zw * 9 / 16);
    if (this.cz.width !== zw) { this.cz.width = zw; this.cz.height = zh; }
    this.cz.getContext("2d").drawImage(v, b.x, b.y, b.w, b.h, 0, 0, zw, zh); this.shot(this.zoom, this.cz, t, 0.74);
  };
  // likely moments of release, best first: the bowler's burst at the crease followed 0.3-0.9 s later by movement at the batter
  Clip.moments = function (mot, now) {
    var a = mot.filter(function (m) { return m.t > now - 15000; }), sc = [], out = []; if (a.length < 60) return out;
    var avg = function (t0, t1, k) { var s = 0, n = 0; for (var i = 0; i < a.length; i++) if (a[i].t >= t0 && a[i].t <= t1) { s += a[i][k]; n++; } return n > 2 ? s / n : 0; };
    for (var i = 0; i < a.length; i += 2) { var t = a[i].t; if (t > now - 900) break; sc.push({ t: t, c: avg(t - 200, t + 200, "b") * avg(t + 330, t + 930, "a") }); }
    sc.sort(function (x, y) { return y.c - x.c; });
    sc.some(function (q) { if (!out.some(function (z) { return Math.abs(z.t - q.t) < 1000; })) out.push(q); return out.length >= 6; });
    return out;
  };
  Clip.find = function (mot, now) { var m = Clip.moments(mot, now); return m.length ? m[0].t : null; };
  Clip.prototype.keep = function (now, label) {
    var m = Clip.moments(this.mot, now), f = m.length ? m[0].t : null;
    this.last = { id: "b" + Date.now().toString(36), label: label, found: f !== null, tD: f !== null ? f : now - 4500, m: m.slice(0, 3), box: this.b, zoom: this.zoom.slice(), pk: {}, sent: {}, trk: {} };
    return this.last;
  };
  // small JPEG -> grey picture for the ball finder
  function grey(f, cv, cx, mw) {
    return new Promise(function (r) { var u = URL.createObjectURL(f.b), im = new Image(); im.onerror = function () { URL.revokeObjectURL(u); r(null); };
      im.onload = function () { var gw = mw && im.width > mw ? mw : im.width, gh = Math.round(im.height * gw / im.width); if (cv.width !== gw || cv.height !== gh) { cv.width = gw; cv.height = gh; } cx.drawImage(im, 0, 0, gw, gh); URL.revokeObjectURL(u);
        var d = cx.getImageData(0, 0, cv.width, cv.height).data, g = new Uint8Array(cv.width * cv.height); for (var i = 0, j = 0; j < g.length; i += 4, j++) g[j] = (d[i] * 77 + d[i + 1] * 150 + d[i + 2] * 29) >> 8; r({ t: f.t, g: g }); };
      im.src = u; });
  }
  // find the ball: try the likely moments, best first, stop at the first complete flight
  Clip.prototype.find = function (last, CAL, opts) {
    var key = opts.hand + (opts.shift || 0); if (last.trk[key]) return Promise.resolve(last.trk[key]);
    if (!CAL || !root.DrsTrack) return Promise.resolve({ ok: false, why: "stumps not marked" });
    var cv = mk(2, 2), cx = cv.getContext("2d", { willReadFrequently: true }), z = last.zoom.slice().sort(function (p, q) { return p.t - q.t; }), res = { ok: false, why: "no clear delivery" };
    // 4K is watched in 4K but measured on a full HD scale: same result, half the work
    var big = CAL.W > 2400, bx = last.box, CT = CAL; if (big) { var tp = CAL.taps.map(function (p) { return [p[0] / 2, p[1] / 2]; }); CT = { W: CAL.W / 2, H: CAL.H / 2, taps: tp, cam: root.ReviewCore.calibrate(tp, CAL.W / 2, CAL.H / 2) }; bx = { x: bx.x / 2, y: bx.y / 2, w: bx.w / 2, h: bx.h / 2 }; }
    var ms = opts.shift ? [{ t: last.tD + opts.shift * 1000 }] : last.m, i = 0;
    function next() {
      if (i >= ms.length) return last.trk[key] = res; var T = ms[i++].t, lt = -99, fr = z.filter(function (f) { if (f.t < T - 900 || f.t > T + 1200 || f.t - lt < 27) return false; lt = f.t; return true; });
      return Promise.all(fr.map(function (f) { return grey(f, cv, cx, big ? 760 : 0); })).then(function (g) {
        g = g.filter(Boolean); if (g.length < 12) return next(); var t0 = g[0].t; g.forEach(function (f) { f.t -= t0; });
        var R; try { R = root.DrsTrack.track(g, cv.width, cv.height, bx, CT, Object.assign({ fromRelease: Clip.seesHand(CAL, last.box) ? undefined : false }, opts)); } catch (e) { R = { ok: false, why: "" + e.message }; }
        if (R.ok) { R.t0 = t0; return last.trk[key] = R; } if (i === 1 || R.r) res = R; return next();
      });
    }
    return Promise.resolve(next());
  };
  // the phone or its picture can shift a little after the check: find the batter's stumps again in the kept pictures and move the lines with them
  Clip.prototype.settle = function (last, CAL) {
    if (last.cal) return Promise.resolve(last.cal); if (!CAL || !root.DrsStumps) return Promise.resolve(CAL);
    var S = root.DrsStumps, b = last.box, t = CAL.taps, w = (t[5][0] - t[4][0] + t[6][0] - t[7][0]) / 2, h = (t[4][1] + t[5][1] - t[6][1] - t[7][1]) / 2, cx0 = (t[4][0] + t[5][0] + t[6][0] + t[7][0]) / 4, cy0 = (t[4][1] + t[5][1] + t[6][1] + t[7][1]) / 4;
    var z = last.zoom, n = 14, pick = []; for (var i = 0; i < n; i++) { var f = z[Math.floor((i + 0.5) * z.length / n)]; if (f && pick.indexOf(f) < 0) pick.push(f); }
    var cv = mk(2, 2), cx = cv.getContext("2d", { willReadFrequently: true }), D = [];
    return pick.reduce(function (p, f) { return p.then(function () { return grab(f); }); }, Promise.resolve()).then(function () {
      last.shift = null; if (D.length >= 4) {
        var m = function (k) { var a = D.map(function (d) { return d[k]; }).sort(function (p, q) { return p - q; }); return a[a.length >> 1]; }, dx = m(0), dy = m(1), near = D.filter(function (d) { return Math.abs(d[0] - dx) < 0.12 * w && Math.abs(d[1] - dy) < 0.2 * w; }).length;
        if (near >= 4 && near >= D.length * 0.6 && Math.hypot(dx, dy) > 0.06 * w) {
          var T = t.map(function (p) { return [p[0] + dx, p[1] + dy]; }), c = root.ReviewCore.calibrate(T, CAL.W, CAL.H);
          if (c && c.rms < CAL.cam.rms + 0.03 * CAL.W / 100) { last.shift = [dx, dy]; return last.cal = { W: CAL.W, H: CAL.H, taps: T, cam: c }; }
        }
      }
      return last.cal = CAL;
    }, function () { return last.cal = CAL; });
    function grab(f) {
      return new Promise(function (r) { var u = URL.createObjectURL(f.b), im = new Image(); im.onerror = function () { URL.revokeObjectURL(u); r(); };
        im.onload = function () { URL.revokeObjectURL(u); var k = im.width / b.w, W2 = Math.round(w * k * 5.5), H2 = Math.round(h * k * 1.9), x = Math.round((cx0 - b.x) * k - W2 / 2), y = Math.round((cy0 - b.y) * k - H2 / 2); cv.width = W2; cv.height = H2; cx.drawImage(im, -x, -y);
          try { var q = S.find(S.planes(cx.getImageData(0, 0, W2, H2).data, W2, H2, 4), W2, H2, { wMin: w * k * 0.82, wMax: w * k * 1.22 }).filter(function (a) { return a.s > 0.4; }).map(function (a) { var X = (a.x + x) / k + b.x, Y1 = (a.y1 + y) / k + b.y, Y0 = (a.y0 + y) / k + b.y, d0 = Y0 - (cy0 - h / 2), d1 = Y1 - (cy0 + h / 2); return [X - cx0, Math.abs(d0) < Math.abs(d1) ? d0 : d1]; }).filter(function (d) { return Math.abs(d[0]) < 1.6 * w && Math.abs(d[1]) < 1.6 * w; }).sort(function (a, c) { return Math.hypot(a[0], a[1]) - Math.hypot(c[0], c[1]); })[0]; if (q) D.push(q); } catch (e) {}
          r(); }; im.src = u; });
    }
  };
  // can this cut-out see the ball leave the hand? If not, the first sight is somewhere down the pitch
  Clip.seesHand = function (CAL, b) { var a = root.ReviewCore.project(CAL.cam, 0, 2, 1.5); return a[1] >= b.y && a[1] <= b.y + b.h && a[0] >= b.x && a[0] <= b.x + b.w && a[2] > 0; };
  Clip.prototype.build = function (last, shift, CAL, o) {
    o = o || {}; var self = this, key = shift + (o.hand || "R") + (o.orig || "");
    if (last.pk[key]) return Promise.resolve(last.pk[key]);
    return this.settle(last, CAL).then(function (C2) { CAL = C2; return self.find(last, CAL, { hand: o.hand || "R", shift: shift }); }).then(function (R) {
      var b = last.box, tR = R.ok ? R.t0 + R.marks[0].t * 1000 : last.tD + shift * 1000, tE = R.ok ? R.t0 + R.marks[R.marks.length - 1].t * 1000 + 180 : tR + 1000;
      var lt = -99, z = last.zoom.slice().sort(function (p, q) { return p.t - q.t; }).filter(function (f) { if (f.t < tR - 900 || f.t > tR + 1500 || f.t - lt < 28) return false; lt = f.t; return true; });
      if (!z.length) throw new Error("nothing recorded at that moment");
      var one = [Math.round(tR - (R.ok ? 450 : 500) - z[0].t), Math.round(tE - z[0].t)], list = z.map(function (f) { return { p: "z", t: f.t - z[0].t, b: f.b }; });
      var trk = null;
      if (R.ok) {
        var r = R.r, n = 0; while (n < r.path.length && r.path[n][3]) n++;
        var T = (R.marks[R.marks.length - 1].t - R.marks[0].t) * 1000, off = tR - z[0].t;
        trk = { v: r.verdict, p: r.pitching, i: r.impact, w: r.wickets, k: r.speedKmh, orig: o.orig || "", t0: Math.round(off), t1: Math.round(off + T), n: n,
          tb: R.tb === null ? null : Math.round(off + (R.tb - R.marks[0].t) * 1000),
          path: r.path.map(function (q) { var a = root.ReviewCore.project(CAL.cam, q[0], q[1], q[2]); return [+((a[0] - b.x) / b.w).toFixed(4), +((a[1] - b.y) / b.h).toFixed(4)]; }) };
      }
      return Promise.all(list.map(function (f, i) { return f.b.arrayBuffer().then(function (a) { return { i: i, p: f.p, t: Math.round(f.t), b: new Uint8Array(a) }; }); })).then(function (items) {
        var n = 0; items.forEach(function (x) { n += x.b.length; });
        return last.pk[key] = { id: last.id + "_" + key.replace(/[^a-z0-9-]/gi, ""), items: items, bytes: n, trk: trk, one: one, why: R.why || "", lines: CAL ? { w: Clip.lines(CAL, { x: 0, y: 0, w: CAL.W, h: CAL.H }), z: Clip.lines(CAL, b) } : null };
      });
    });
  };
  // wicket-to-wicket strip and batter's stumps, as fractions of the given picture box
  Clip.lines = function (CAL, b) {
    var t = CAL.taps, f = function (p) { return [+((p[0] - b.x) / b.w).toFixed(4), +((p[1] - b.y) / b.h).toFixed(4)]; };
    return { strip: [t[0], t[1], t[5], t[4]].map(f), st: [t[4], t[5], t[6], t[7]].map(f) };
  };
  Clip.drawLines = function (c, CAL, lw) {
    var t = CAL.taps, poly = function (a) { c.beginPath(); a.forEach(function (p, i) { i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1]); }); c.closePath(); };
    poly([t[0], t[1], t[5], t[4]]); c.fillStyle = "rgba(232,184,60,.28)"; c.fill(); c.strokeStyle = "#e8b83c"; c.lineWidth = lw; c.stroke();
    poly([t[0], t[1], t[2], t[3]]); c.stroke(); poly([t[4], t[5], t[6], t[7]]); c.stroke();
  };
  root.DrsClip = Clip;
})(this);
