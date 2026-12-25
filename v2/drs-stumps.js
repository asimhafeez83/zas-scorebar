// Finds the two sets of stumps by itself in the picture of a camera that does not move. No AI model:
// it looks for three upright bars, evenly spaced, about 3.1 times as tall as they are wide (22.86 x 71.1 cm),
// collects what it sees over several pictures (people walk in front), and accepts only a pair that fits a real pitch.
if (typeof importScripts === "function" && typeof document === "undefined") { self.window = self; importScripts("review-core.js"); }
(function (root) {
  "use strict";
  var RC = root.ReviewCore || (typeof require !== "undefined" ? require("./review-core.js") : null);
  var RATIO = 0.711 / 0.2286;

  // two views of the picture: brightness, and yellow-against-blue (yellow or wooden stumps at night). rgba = canvas data
  function planes(d, W, H, ch) {
    var n = W * H, a = new Uint8Array(n), b = new Uint8Array(n); ch = ch || 4;
    for (var i = 0, j = 0; i < n; i++, j += ch) { var r = d[j], g = d[j + 1], u = d[j + 2], v = 128 + ((r + g) >> 1) - u; a[i] = (r * 77 + g * 150 + u * 29) >> 8; b[i] = v < 0 ? 0 : v > 255 ? 255 : v; }
    return [sums(a, W, H), sums(b, W, H)];
  }
  function sums(g, W, H) { var S = new Uint32Array((W + 1) * H); for (var y = 0; y < H; y++) for (var x = 0, a = 0, o = y * (W + 1), p = y * W; x < W; x++) { a += g[p + x]; S[o + x + 1] = a; } return S; }

  // how clearly row y shows three bars of a set of width w centred on x (sg: +1 bars lighter, -1 darker). Exact, sub-pixel.
  function mean(S, o, W, a, b) { if (a < 0) a = 0; if (b > W) b = W; if (b - a < 0.2) return NaN; var i = Math.floor(a), j = Math.floor(b), A = S[o + i] + (i < W ? (S[o + i + 1] - S[o + i]) * (a - i) : 0), B = S[o + j] + (j < W ? (S[o + j + 1] - S[o + j]) * (b - j) : 0); return (B - A) / (b - a); }
  function row(S, W, y, x, w, sg) {
    var o = y * (W + 1), h = 0.07 * w, q = 0.075 * w, c = 0.417 * w;
    var b1 = mean(S, o, W, x - c - h, x - c + h) * sg, b2 = mean(S, o, W, x - h, x + h) * sg, b3 = mean(S, o, W, x + c - h, x + c + h) * sg;
    var g1 = mean(S, o, W, x - c / 2 - q, x - c / 2 + q) * sg, g2 = mean(S, o, W, x + c / 2 - q, x + c / 2 + q) * sg;
    var g0 = mean(S, o, W, x - 0.66 * w - q, x - 0.66 * w + q) * sg, g3 = mean(S, o, W, x + 0.66 * w - q, x + 0.66 * w + q) * sg;
    var m = Math.min(b1 - g1, b2 - Math.max(g1, g2), b3 - g2, b1 - g0, b3 - g3); return m === m ? m : -50;
  }
  var CAP = 34, THR = 7;
  function val(r) { return r > THR ? Math.min(r, CAP) : r > 0 ? r - THR : -THR - Math.min(12, -r); }

  // one picture -> list of likely sets {x (centre at mid height), y0 top, y1 bottom, w, k lean, s 0..1}
  function find(P, W, H, opt) {
    opt = opt || {}; var out = [], wMin = opt.wMin || Math.max(9, W * 0.0085), wMax = opt.wMax || W * 0.16;
    for (var w = wMin; w < wMax; w *= 1.09) for (var ci = 0; ci < 2; ci++) {
      var S = P[ci], h = w * RATIO, st = Math.max(1, h / 12), sx = Math.max(1, w / 16), rows = Math.floor((H - 1) / st), cols = Math.floor((W - 1.5 * w) / sx); if (rows < 13 || cols < 4) continue;
      var bw = Math.max(1, Math.round(0.14 * w)), c = Math.round(0.417 * w), hb = bw >> 1, g = Math.round(0.2085 * w), hg = Math.max(1, Math.round(0.15 * w)) >> 1, R = [new Float32Array(rows * cols), new Float32Array(rows * cols)], x0 = 0.75 * w, seeds = [[], []];
      for (var r = 0; r < rows; r++) {
        var y = Math.round(r * st), o = y * (W + 1);
        for (var q = 0; q < cols; q++) {
          var x = Math.round(x0 + q * sx), n = bw, m = 2 * hg + 1;
          var b2 = (S[o + x - hb + bw] - S[o + x - hb]) / n, g1 = (S[o + x - g + hg + 1] - S[o + x - g - hg]) / m, g2 = (S[o + x + g + hg + 1] - S[o + x + g - hg]) / m, L = b2 - (g1 > g2 ? g1 : g2), D = (g1 < g2 ? g1 : g2) - b2, k = r * cols + q;
          if (L < 5 && D < 5) { R[0][k] = L < 0 ? -THR - Math.min(12, -L) : -THR + L; R[1][k] = D < 0 ? -THR - Math.min(12, -D) : -THR + D; continue; }
          var b1 = (S[o + x - c - hb + bw] - S[o + x - c - hb]) / n, b3 = (S[o + x + c - hb + bw] - S[o + x + c - hb]) / n, e = Math.round(0.66 * w), g0 = (S[o + x - e + hg + 1] - S[o + x - e - hg]) / m, g3 = (S[o + x + e + hg + 1] - S[o + x + e - hg]) / m;
          var l = Math.min(L, b1 - g1, b3 - g2, b1 - g0, b3 - g3), d = Math.min(D, g1 - b1, g2 - b3, g0 - b1, g3 - b3);
          R[0][k] = val(l); R[1][k] = val(d);
          if (l > THR) seeds[0].push(k); if (d > THR) seeds[1].push(k);
        }
      }
      for (var sg = 0; sg < 2; sg++) {
        var M = R[sg], done = {}, sd = seeds[sg];
        for (var i = 0; i < sd.length; i++) {
          var sr = (sd[i] / cols) | 0, sc = sd[i] - sr * cols; if (sr % 3 !== 1) continue;                 // a real set crosses many rows, a third of them is enough to start from
          for (var up = 1; up <= 10; up += 3) {
            var r0 = sr - up; if (r0 < 0 || r0 + 12 > rows) continue;
            for (var ln = -2; ln <= 2; ln++) {
              var kk = ln * 0.03 * st / sx, sum = 0, good = 0; for (var t = 0; t < 12; t++) { var cc = Math.round(sc + (t - up) * kk); if (cc < 0 || cc >= cols) { sum = -99; break; } var v = M[(r0 + t) * cols + cc]; sum += v; if (v > 0) good++; }
              if (good >= 8 && sum > 60) { var xm = x0 + (sc + (5.5 - up) * kk) * sx, id = Math.round(xm / w * 5) + "_" + Math.round(r0 / 2); if (!done[id] || done[id].sum < sum) done[id] = { sum: sum, x: xm, y0: r0 * st, y1: r0 * st + h, w: w, k: ln * 0.03, c: ci, sg: sg ? -1 : 1 }; }
            }
          }
        }
        for (var z in done) out.push(done[z]);
      }
    }
    out.sort(function (a, b) { return b.sum - a.sum; }); var keep = [];
    for (i = 0; i < out.length && keep.length < (opt.max || 14); i++) { var a = out[i]; if (!keep.some(function (b) { return Math.abs(a.x - b.x) < 0.7 * Math.max(a.w, b.w) && Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0) > 0.3 * Math.min(a.y1 - a.y0, b.y1 - b.y0); })) keep.push(a); }
    return keep.map(function (a) { return refine(P, W, H, a); }).filter(Boolean);
  }

  function refine(P, W, H, a) {
    var S = P[a.c], best = null, ym = (a.y0 + a.y1) / 2;
    function score(x, w, k, y0, y1) { var s = 0, n = 0, st = Math.max(1, (y1 - y0) / 40); for (var y = y0 + 0.08 * (y1 - y0); y < y1 - 0.1 * (y1 - y0); y += st) { var Y = Math.round(y); if (Y < 0 || Y >= H) { s -= 10; n++; continue; } s += Math.min(60, Math.max(-20, row(S, W, Y, x + (y - ym) * k, w, a.sg))); n++; } return n ? s / n : -99; }
    var x = a.x, w = a.w, k = a.k, y0 = a.y0, y1 = a.y1, dx = w * 0.06, dw = w * 0.05, dk = 0.015, cur = score(x, w, k, y0, y1);
    for (var it = 0; it < 5; it++) {
      for (var moved = true, g = 0; moved && g < 12; g++) { moved = false; [[dx, 0, 0], [-dx, 0, 0], [0, dw, 0], [0, -dw, 0], [0, 0, dk], [0, 0, -dk]].forEach(function (d) { var s = score(x + d[0], w + d[1], k + d[2], y0, y1); if (s > cur + 0.01) { cur = s; x += d[0]; w += d[1]; k += d[2]; moved = true; } }); }
      if (it === 1) ends(); dx /= 2; dw /= 2; dk /= 2;
    }
    ends();
    // top and bottom: where the three bars start and stop
    function ends() {
      var h = w * RATIO, A = Math.max(0, Math.round(ym - 0.95 * h)), B = Math.min(H - 1, Math.round(ym + 0.95 * h)), V = [], y; for (y = A; y <= B; y++) V.push(row(S, W, y, x + (y - ym) * k, w, a.sg));
      var mid = V.slice(Math.max(0, Math.round(ym - A - 0.3 * h)), Math.round(ym - A + 0.3 * h)).sort(function (p, q) { return p - q; }), lim = Math.max(5, Math.min(14, (mid[mid.length >> 1] || 0) * 0.4)), C = [0], i; for (i = 0; i < V.length; i++) C.push(C[i] + (V[i] > lim ? 1 : V[i] > 3 ? 0.4 : -1.2));
      var bs = -1e9, b0 = 0, b1 = 0, lo = Math.round(h * 0.86), hi = Math.round(h * 1.16);
      for (i = 0; i + lo < C.length; i++) for (var j = i + lo; j < Math.min(C.length, i + hi + 1); j++) { var s = C[j] - C[i] - Math.abs((j - i) / h - 1) * h * 0.12; if (s > bs) { bs = s; b0 = i; b1 = j; } }
      var nx = x + ((A + b0 + A + b1) / 2 - ym) * k; y0 = A + b0; y1 = A + b1; ym = (y0 + y1) / 2; x = nx;
    }
    // stumps on a solid block or bar: go down to the ground. The block is one piece, as wide as the set, different from the ground on both sides
    var g0 = y1, miss = 0, yb = y1, lim2 = Math.min(H - 1, y1 + 0.55 * w, y0 + 3.55 * w); for (var yy = Math.round(y1) + 1; yy < lim2 && miss < Math.max(2, 0.09 * w); yy++) { var o = yy * (W + 1), xx = x + (yy - ym) * k, ins = Math.min(mean(S, o, W, xx - 0.48 * w, xx - 0.2 * w) * a.sg, mean(S, o, W, xx - 0.2 * w, xx + 0.2 * w) * a.sg, mean(S, o, W, xx + 0.2 * w, xx + 0.48 * w) * a.sg), ous = Math.max(mean(S, o, W, xx - 0.95 * w, xx - 0.68 * w) * a.sg, mean(S, o, W, xx + 0.68 * w, xx + 0.95 * w) * a.sg); if (ins - ous > 8) { yb = yy; miss = 0; } else miss++; }
    var n = 0, good = 0, sum = 0; for (var y = Math.round(y0); y < y1; y++) { var r = y < 0 || y >= H ? -9 : row(S, W, y, x + (y - ym) * k, w, a.sg); n++; if (r > 5) good++; sum += Math.max(-10, Math.min(40, r)); }
    var f = good / n; var blk = yb > g0 + 0.15 * w; if (yb > g0 + 1) { x += (yb - g0) / 2 * k; y1 = yb; }
    if (f < 0.6 || sum / n < 6 || Math.abs(k) > 0.09 || w < 8) return null;
    return { x: x, y0: y0, y1: y1, w: w, k: k, f: f, p: a.c, sg: a.sg, b: blk, c: sum / n, s: f * Math.min(1, sum / n / 20) };
  }

  // full look at one picture: small sets on the full picture, large sets on a half-size copy (fast), then sharpened on the full one
  function look(d, W, H, ch) {
    ch = ch || 4; var P = planes(d, W, H, ch); if (W < 1000) return find(P, W, H, { wMin: 8.5 });
    var w = W >> 1, h = H >> 1, e = new Uint8Array(w * h * 3); for (var y = 0, o = 0; y < h; y++) for (var x = 0; x < w; x++) { var i = (2 * y * W + 2 * x) * ch, j = i + W * ch; for (var c = 0; c < 3; c++) e[o++] = (d[i + c] + d[i + ch + c] + d[j + c] + d[j + ch + c] + 2) >> 2; }
    var A = find(P, W, H, { wMin: 8.5, wMax: 27 }), B = find(planes(e, w, h, 3), w, h, { wMin: 12, wMax: w * 0.2 }).map(function (a) { return refine(P, W, H, { x: 2 * a.x + 0.5, y0: 2 * a.y0, y1: 2 * a.y1 + 1, w: 2 * a.w, k: a.k, c: a.p, sg: a.sg }); }).filter(Boolean);
    return A.concat(B).sort(function (a, b) { return b.s * Math.min(40, b.c) - a.s * Math.min(40, a.c); }).filter(function (a, i, L) { return !L.slice(0, i).some(function (b) { return Math.abs(a.x - b.x) < 0.5 * Math.max(a.w, b.w) && Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0) > 0.5 * Math.min(a.y1 - a.y0, b.y1 - b.y0); }); });
  }

  function taps(a) { var m = (a.y0 + a.y1) / 2, b = a.x + (a.y1 - m) * a.k, t = a.x + (a.y0 - m) * a.k, h = a.w / 2; return [[b - h, a.y1], [b + h, a.y1], [t + h, a.y0], [t - h, a.y0]]; }

  // ---------- memory over several pictures ----------
  function Finder(W, H) { this.W = W; this.H = H; this.n = 0; this.G = []; }
  Finder.prototype.add = function (rgba, ch) {
    var self = this, L = look(rgba, this.W, this.H, ch); this.n++;
    L.forEach(function (a) {
      var g = null; self.G.forEach(function (b) { if (Math.abs(a.x - b.x) < 0.22 * b.w && Math.min(Math.abs(a.y1 - b.y1), Math.abs(a.y0 - b.y0)) < 0.35 * b.w && Math.abs(a.w / b.w - 1) < 0.18) g = b; });
      if (!g) self.G.push(g = { l: [] }); g.l.push(a); if (g.l.length > 25) g.l.shift();
      var bl = g.l.filter(function (q) { return q.b; }), use = bl.length >= 2 && bl.length >= 0.15 * g.l.length ? bl : g.l;   // a leg can hide the block: the pictures that show it win
      var best = use.slice().sort(function (p, q) { return q.s - p.s; }).slice(0, 9); g.best = best.slice(0, 4); ["x", "y0", "y1", "w", "k", "s"].forEach(function (k) { var v = best.map(function (q) { return q[k]; }).sort(function (p, q) { return p - q; }); g[k] = v[v.length >> 1]; });
    });
    return L;
  };
  function same(a, r, g) { var y0 = a.y1 - a.w * r; return { x: a.x + (y0 - a.y0) / 2 * a.k, y0: y0, y1: a.y1, w: a.w, k: a.k, g: g }; }   // top hidden or faint: use the other set's shape
  function shape(a) { var r = (a.y1 - a.y0) / a.w; return 1.5 * Math.max(0, 2.95 - r, r - 3.5) + (a.g ? 0.12 : 0); }   // stumps are always about 3 to 3.5 times as tall as wide
  function down(a, r, g) { var y1 = a.y0 + a.w * r; return { x: a.x + (y1 - a.y1) / 2 * a.k, y0: a.y0, y1: y1, w: a.w, k: a.k, g: g }; }                                       // bottom hidden
  // best pair that a real camera behind a real pitch can see. null if none yet; .one = only one set seen so far
  Finder.prototype.result = function () {
    var self = this, W = this.W, H = this.H, G = this.G.map(function (g) { g.v = g.s * Math.min(1, g.l.length / 3) * (0.6 + 0.4 * Math.min(1, g.l.length / self.n * 2)); return g; }).sort(function (a, b) { return b.v - a.v; }).slice(0, 12), C = [];
    G.forEach(function (n) { G.forEach(function (f) {
      var q = n.w / f.w; if (n === f || q < 1.12 || q > 8 || n.y1 <= f.y1 + 0.3 * f.w || Math.abs((n.y1 - n.y0) / n.w / ((f.y1 - f.y0) / f.w) - 1) > 0.25) return;
      if (Math.abs(n.x - f.x) < 0.8 * n.w && Math.min(n.y1, f.y1) - Math.max(n.y0, f.y0) > 0.5 * (f.y1 - f.y0)) return; /* the same set seen twice */ C.push({ near: n, far: f, v: n.v + f.v });
    }); });
    C.sort(function (a, b) { return b.v - a.v; }); var best = null;
    C.slice(0, 10).forEach(function (c) {
      if (best && c.v + 0.05 < best.sc) return;
      var rn = (c.near.y1 - c.near.y0) / c.near.w, rf = (c.far.y1 - c.far.y0) / c.far.w;
      [c.near, same(c.near, rf), down(c.near, rf), same(c.near, 3.2, 1), down(c.near, 3.2, 1)].concat(c.near.best).forEach(function (n) { [c.far, same(c.far, rn), down(c.far, rn), same(c.far, 3.2, 1), down(c.far, 3.2, 1)].concat(c.far.best).forEach(function (f) {
        var t = taps(n).concat(taps(f)), cam = RC.calibrate(t, W, H); if (!cam) return; var p = cam.p, e = cam.rms / n.w;
        if (e > 0.09 || p[2] < 0.5 || p[2] > 14 || p[3] < 1.5 || p[3] > 130 || Math.abs(p[4]) > 0.6) return;
        var sc = c.v - e * 4 - (n === c.near ? 0 : 0.03) - (f === c.far ? 0 : 0.03) - shape(n) - shape(f); if (!best || sc > best.sc) best = { sc: sc, taps: t, cam: cam, near: c.near, far: c.far, sure: Math.min(c.near.v, c.far.v), seen: Math.min(c.near.l.length, c.far.l.length) };
      }); });
    });
    if (best) return best; return G.length ? { one: G[0] } : null;
  };
  var api = { look: look, find: find, planes: planes, taps: taps, Finder: Finder };
  if (typeof module !== "undefined") module.exports = api; else root.DrsStumps = api;
  // in a worker: pictures come in, the answer so far goes back
  if (typeof importScripts === "function" && typeof document === "undefined") { var F = null; self.onmessage = function (m) { m = m.data; if (!F || m.fresh) F = new Finder(m.W, m.H); F.add(new Uint8Array(m.d), 4); var r = F.result(); postMessage({ id: m.id, n: F.n, r: r && r.cam ? { taps: r.taps, rms: r.cam.rms, sure: r.sure, seen: r.seen } : null, one: r && r.one ? { x: r.one.x, y: r.one.y1 } : null }); }; }
})(typeof window !== "undefined" ? window : this);
