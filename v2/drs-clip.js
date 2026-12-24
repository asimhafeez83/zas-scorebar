// Rolling memory of the umpire phone: last 20 s as small JPEGs with real frame times, plus the kept "last ball".
(function (root) {
  var KEEP = 20000;
  function mk(w, h) { var c = document.createElement("canvas"); c.width = w; c.height = h; return c; }
  function Clip() { this.last = null; this.cw = mk(640, 360); this.cz = mk(960, 540); this.cm = mk(48, 27); this.mx = this.cm.getContext("2d", { willReadFrequently: true }); this.clear(); }
  Clip.prototype.clear = function () { this.wide = []; this.zoom = []; this.mot = []; this.prev = null; this.busy = 0; this.b = null; this.roi = null; this.bk = ""; };
  Clip.prototype.recrop = function () { this.zoom = []; this.mot = []; this.prev = null; this.b = null; this.roi = null; };
  Clip.prototype.seconds = function () { var a = this.wide; return a.length ? Math.round((a[a.length - 1].t - a[0].t) / 1000) : 0; };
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
    [this.wide, this.zoom, this.mot].forEach(function (a) { while (a.length && a[0].t < cut) a.shift(); });
    if (this.busy > 8) return;                                   // phone too busy: skip this frame, times stay correct
    if (t - lw > 30) {
      this.lw = t; this.cw.getContext("2d").drawImage(v, 0, 0, 640, 360); this.shot(this.wide, this.cw, t, 0.62);
      var q = this.roi || (this.roi = Clip.roi(W, H, CAL, b)), A = this.move(v, q[0], 0), B = this.move(v, q[1], 1);
      if (A.e !== null) this.mot.push({ t: t, a: A.e, b: B.e }); this.prev = [A.g, B.g];
    }
    var zw = Math.min(960, Math.round(b.w / 2) * 2), zh = Math.round(zw * 9 / 16);
    if (this.cz.width !== zw) { this.cz.width = zw; this.cz.height = zh; }
    this.cz.getContext("2d").drawImage(v, b.x, b.y, b.w, b.h, 0, 0, zw, zh); this.shot(this.zoom, this.cz, t, 0.72);
  };
  // moment of release: the bowler's burst at the crease followed 0.3-0.9 s later by movement at the batter
  Clip.find = function (mot, now) {
    var a = mot.filter(function (m) { return m.t > now - 15000; }), best = 0, hit = null; if (a.length < 60) return null;
    var avg = function (t0, t1, k) { var s = 0, n = 0; for (var i = 0; i < a.length; i++) if (a[i].t >= t0 && a[i].t <= t1) { s += a[i][k]; n++; } return n > 2 ? s / n : 0; };
    for (var i = 0; i < a.length; i += 2) { var t = a[i].t; if (t > now - 900) break; var c = avg(t - 200, t + 200, "b") * avg(t + 330, t + 930, "a"); if (c > best) { best = c; hit = t; } }
    return hit;
  };
  Clip.prototype.keep = function (now, label) {
    var f = Clip.find(this.mot, now);
    this.last = { id: "b" + Date.now().toString(36), label: label, found: f !== null, tD: f !== null ? f : now - 4500, wide: this.wide.slice(), zoom: this.zoom.slice(), pk: {}, sent: {} };
    return this.last;
  };
  Clip.prototype.build = function (last, shift, CAL) {
    if (last.pk[shift]) return Promise.resolve(last.pk[shift]);
    var tD = last.tD + shift * 1000, b = this.b || { x: 0, y: 0, w: 1, h: 1 };
    var w = last.wide.filter(function (f) { return f.t >= tD - 1900 && f.t <= tD + 1900; }), z = last.zoom.filter(function (f) { return f.t >= tD - 800 && f.t <= tD + 1000; });
    if (!w.length && !z.length) return Promise.reject(new Error("nothing recorded at that moment"));
    w.sort(function (p, q) { return p.t - q.t; }); z.sort(function (p, q) { return p.t - q.t; });
    var list = w.map(function (f) { return { p: "w", t: f.t - w[0].t, b: f.b }; }).concat(z.map(function (f) { return { p: "z", t: f.t - z[0].t, b: f.b }; }));
    return Promise.all(list.map(function (f, i) { return f.b.arrayBuffer().then(function (a) { return { i: i, p: f.p, t: Math.round(f.t), b: new Uint8Array(a) }; }); })).then(function (items) {
      var n = 0; items.forEach(function (x) { n += x.b.length; });
      var pk = { id: last.id + "_" + shift, items: items, bytes: n, lines: CAL ? { w: Clip.lines(CAL, { x: 0, y: 0, w: CAL.W, h: CAL.H }), z: Clip.lines(CAL, b) } : null };
      last.pk[shift] = pk; return pk;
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
