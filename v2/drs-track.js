// Finds the ball by itself in the frames of one delivery from a camera that does not move. No AI model: moving small blobs + physics.
// Frames: [{t: ms, g: Uint8Array gray (w*h)}] of the slow-motion picture box b (full-picture pixels). Browser + Node.
(function (root) {
  "use strict";
  var RC = root.ReviewCore || (typeof require !== "undefined" ? require("./review-core.js") : null);

  // moving spots: changed against BOTH the frame before and the frame after, so only the object itself lights up, not its trail
  function spots(A, B, C, w, h, thr, rMin, rMax) {
    var n = w * h, m = new Uint8Array(n), i, x, y;
    for (i = 0; i < n; i++) { var d1 = B[i] - A[i], d2 = B[i] - C[i]; if (d1 < 0) d1 = -d1; if (d2 < 0) d2 = -d2; if ((d1 < d2 ? d1 : d2) > thr) m[i] = 1; }
    var out = [], st = new Int32Array(n);
    for (i = 0; i < n; i++) if (m[i] === 1) {
      var sp = 0, a = 0, sx = 0, sy = 0, x0 = w, x1 = 0, y0 = h, y1 = 0; st[sp++] = i; m[i] = 2;
      while (sp) {
        var k = st[--sp]; x = k % w; y = (k / w) | 0; a++; sx += x; sy += y; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
        for (var dy = -1; dy <= 1; dy++) for (var dx = -1; dx <= 1; dx++) { var X = x + dx, Y = y + dy; if (X >= 0 && Y >= 0 && X < w && Y < h && m[Y * w + X] === 1) { m[Y * w + X] = 2; st[sp++] = Y * w + X; } }
      }
      var bw = x1 - x0 + 1, bh = y1 - y0 + 1, cy = sy / a, r = rMin + (rMax - rMin) * 0.5;
      if (a < Math.max(3, rMin * rMin * 1.2) || Math.max(bw, bh) > rMax * 5 || Math.min(bw, bh) > rMax * 3.2 || a / (bw * bh) < 0.35) continue;
      out.push({ x: sx / a, y: cy, a: a, w: bw, h: bh });
    }
    return out;
  }

  // summed picture, so the look of any square is 4 reads
  function sums(g, w, h) { var S = new Uint32Array((w + 1) * (h + 1)), W = w + 1; for (var y = 0; y < h; y++) for (var x = 0, a = 0; x < w; x++) { a += g[y * w + x]; S[(y + 1) * W + x + 1] = S[y * W + x + 1] + a; } return S; }
  function box(S, w, h, x, y, q) { var x0 = Math.max(0, Math.round(x - q)), x1 = Math.min(w, Math.round(x + q) + 1), y0 = Math.max(0, Math.round(y - q)), y1 = Math.min(h, Math.round(y + q) + 1), W = w + 1; if (x1 <= x0 || y1 <= y0) return [0, 0]; return [S[y1 * W + x1] - S[y0 * W + x1] - S[y1 * W + x0] + S[y0 * W + x0], (x1 - x0) * (y1 - y0)]; }
  // how much a ball-sized spot stands out from its surroundings (negative = darker): the ball's own look
  function look(f, w, h, x, y, r) { var S = f.S || (f.S = sums(f.g, w, h)), a = box(S, w, h, x, y, r * 0.62), g = box(S, w, h, x, y, r * 1.2), o = box(S, w, h, x, y, r * 2); return a[1] && o[1] > g[1] ? { c: a[0] / a[1] - (o[0] - g[0]) / (o[1] - g[1]), v: a[0] / a[1] } : { c: 0, v: 128 }; }

  function track(frames, w, h, b, CAL, opts) {
    opts = opts || {}; var cam = CAL.cam, s = w / b.w, foc = cam.p[0] * 1000, G = 9.81;
    var rad = function (z) { return 0.036 * foc / (cam.p[3] + z); }, near = rad(2) * s, far = rad(RC.PITCH) * s, hw = 0.2286 * foc / (cam.p[3] + RC.PITCH);
    if (far < 1.3) return { ok: false, why: "the ball is too small in the picture, zoom in more" };
    // drop repeated frames (some phones and streams repeat them): one that changed far less than the frames around it
    var D = frames.map(function (fr, i) { if (!i) return 1e9; var p = frames[i - 1].g, d = 0; for (var k = 0; k < fr.g.length; k += 5) d += Math.abs(fr.g[k] - p[k]); return d; });
    var F = frames.filter(function (fr, i) { return !i || D[i] > 0.55 * Math.min(D[i - 1], i + 1 < D.length ? D[i + 1] : 1e9); });
    if (F.length < 6) return { ok: false, why: "not enough frames" };
    var px = [], py = []; [[-1.6, 0], [1.6, 0], [-1.6, 2.8], [1.6, 2.8]].forEach(function (q) { [1.2, RC.PITCH].forEach(function (z) { var a = RC.project(cam, q[0], q[1], z); px.push(a[0]); py.push(a[1]); }); });
    var X0 = Math.min.apply(0, px), X1 = Math.max.apply(0, px), Y0 = Math.min.apply(0, py), Y1 = Math.max.apply(0, py);
    var nb = function (i, dir) { var k = i + dir; while (F[k] && Math.abs(F[k].t - F[i].t) < 50) k += dir; return F[k] ? k : -1; };   // compare about 60 ms apart, any frame rate
    var C = F.map(function (fr, i) {
      var p = nb(i, -1), q = nb(i, 1); if (p < 0 || q < 0) return [];
      return spots(F[p].g, fr.g, F[q].g, w, h, opts.thr || 16, far, near).map(function (c) { var k = look(fr, w, h, c.x, c.y, (near + far) / 2); return { x: c.x / s + b.x, y: c.y / s + b.y, t: fr.t / 1000, i: i, a: c.a, c: k.c, v: k.v }; })
        .filter(function (c) { return c.x > X0 && c.x < X1 && c.y > Y0 && c.y < Y1 && Math.abs(c.c) > 9; });
    });
    // 1. from the hand to the pitch: the ball drops smoothly in the picture and keeps its look
    var list = [], close = (cam.p[3] + RC.PITCH) / (cam.p[3] + 8), near4 = close > 1.5, maxV = 60 * hw * (near4 ? Math.min(3, close / 1.3) : 1);
    // camera close behind the bowler: the ball rushes past and then slows down in the picture. Guess the next step from how the last steps shrank
    function ease(ch, t) {
      var n = ch.length; if (!near4 || n < 2) return null; var A = ch[n - 1], B = ch[n - 2], d1 = A.t - B.t, d = t - A.t, q = 0.9; if (d1 <= 0) return null;
      if (n > 2) { var D = ch[n - 3], s0 = Math.hypot(B.x - D.x, B.y - D.y) / (B.t - D.t), s1 = Math.hypot(A.x - B.x, A.y - B.y) / d1; q = s0 > 0 ? Math.max(0.6, Math.min(1.08, s1 / s0)) : 0.9; }
      var ux = (A.x - B.x) / d1, uy = (A.y - B.y) / d1; return { x: A.x + ux * d * q, y: A.y + uy * d * q, lim: Math.max(3, hw * 0.24, Math.hypot(ux, uy) * d * 0.16) };
    }
    C.forEach(function (l) { l.forEach(function (c1) {
      for (var j1 = c1.i + 1; j1 < C.length && F[j1].t - F[c1.i].t < 150; j1++) C[j1].forEach(function (c2) {
        var dt = c2.t - c1.t, vx = (c2.x - c1.x) / dt, vy = (c2.y - c1.y) / dt; if (vy < hw * 1.5 || vy > maxV || Math.abs(vx) > vy * 3) return;
        var ch = [c1, c2], last = c2.t, sg = 0;
        for (var j = j1 + 1; j < C.length && F[j].t / 1000 - last < 0.16; j++) {
          var n = ch.length, L = ch[n - 1], K = ch[Math.max(0, n - 4)], d = F[j].t / 1000 - L.t, ux = (L.x - K.x) / (L.t - K.t), uy = (L.y - K.y) / (L.t - K.t), pick = null, pc = 1e9, E = ease(ch, F[j].t / 1000);
          C[j].forEach(function (c) { var e = Math.hypot(c.x - L.x - ux * d, c.y - L.y - uy * d - 9 * hw * d * d); var g = E ? Math.hypot(c.x - E.x, c.y - E.y) : 1e9; if (E && g < E.lim && c.y > L.y - 1) e = Math.min(e, g * Math.max(3, hw * 0.3) / E.lim * 0.6); if (c.y > L.y - 1 && e < Math.max(3, hw * 0.3) && e < pc) { pc = e; pick = c; } });
          if (pick) { ch.push(pick); last = pick.t; sg += pc; }
        }
        if (ch.length >= 4 && ch[ch.length - 1].t - c1.t > 0.18) list.push({ ch: ch, sc: Math.min(0.6, ch[ch.length - 1].t - c1.t) * 20 + ch.length * 0.25 - sg / ch.length / hw * 12 });
      });
    }); });
    if (!list.length) return { ok: false, why: "ball not found", F: F.length, C: C };
    list.sort(function (a, z) { return z.sc - a.sc; }); list = distinct(list, 30);
    var o = { hand: opts.hand || "R", shot: opts.shot !== false }; if (opts.fromRelease === false) o.fromRelease = false; var best = null, lim = Math.max(2.4, hw * 0.13);
    function distinct(l, n) { var out = []; l.some(function (a) { if (!out.some(function (z) { return a.ch.filter(function (c) { return z.ch.indexOf(c) >= 0; }).length > a.ch.length * 0.6; })) out.push(a); return out.length >= n; }); return out; }
    function rev(m, bi) { try { var r = RC.review(cam, m, bi, o); return isFinite(r.fitPx) ? r : null; } catch (e) { return null; } }
    list.forEach(function (it) {
      var c = it.ch, n = c.length, mc = 0, sd = 0, ma = 0; c.forEach(function (q) { mc += q.c / n; ma += q.a / n; }); c.forEach(function (q) { sd += Math.abs(q.c - mc) / n; });
      var f = rev(c, null); it.f = f; it.sc += f ? -Math.min(6, f.fitPx / lim * 2) - (f.speedKmh < 55 || f.speedKmh > 165 ? 4 : 0) : -8;
      it.sc += Math.min(2, Math.abs(mc) / 25) - Math.min(3, sd / Math.max(12, Math.abs(mc)) * 3);
    });
    list.sort(function (a, z) { return z.sc - a.sc; });
    list.slice(0, 9).forEach(function (it) {
      for (var cut = 0; cut < 2 && it.ch.length - cut >= 4; cut++) {
        var pre = it.ch.slice(0, it.ch.length - cut), L = pre[pre.length - 1], K = pre[Math.max(0, pre.length - 3)], ux = (L.x - K.x) / (L.t - K.t), uy = (L.y - K.y) / (L.t - K.t);
        var con = 0, val = 0, q3 = pre.slice(-4); q3.forEach(function (c) { con += c.c / q3.length; val += c.v / q3.length; });
        if (Math.abs(con) < 22 || pre[0].y > RC.project(cam, 0, 1.45, 2.5)[1] || L.y - pre[0].y < hw * 2) continue;
        // seen all the way without a bounce (full toss)
        var ft = rev(pre, null); if (ft && ft.fitPx < lim && ft.impactAt[2] > 16.5 && ft.impactAt[1] > 0.12) keep(ft, pre, null, ft.fitPx / lim + 0.3 - pre.length * 0.1, pre.length, 0);
        // 2. after the bounce: the same ball going up in the picture
        var posts = [];
        for (var a = L.i + 1; a < Math.min(C.length, L.i + 8) && F[a].t / 1000 - L.t < 0.17; a++) C[a].forEach(function (p1) {
          var d = p1.t - L.t; if (p1.c * con <= 0 || Math.abs(p1.c) < Math.abs(con) * 0.3 || Math.abs(p1.x - L.x - ux * d) > hw * (0.35 + 5 * d) || p1.y > L.y + uy * d - hw * 0.12 || p1.y < L.y - 55 * hw * d) return;
          var best2 = null;
          for (var e2 = a + 1; e2 < C.length && F[e2].t - F[a].t < 110; e2++) C[e2].forEach(function (p2) {
            var dd = p2.t - p1.t, vx = (p2.x - p1.x) / dd, vy = (p2.y - p1.y) / dd; if (p2.c * con <= 0 || vy > -4 * hw || vy < -55 * hw || Math.abs(vx - ux) > 12 * hw) return;
            var ch = grow([p1, p2], con, val); if (!best2 || ch.length > best2.length) best2 = ch;
          });
          if (!best2 || best2.length < 3) {
            var alt = null; for (var kk = 0; kk <= 4; kk++) { var tb0 = L.t + d * kk / 5, mm = pre.slice(), b2 = mm.length - 1; if (kk) { mm.push({ t: tb0, x: L.x + ux * (tb0 - L.t), y: L.y + uy * (tb0 - L.t), est: 1 }); b2++; } var ra = rev(mm.concat([p1]), b2); if (ra && ra.pitchAt && ra.fitPx < lim && (!alt || ra.fitPx < alt.fitPx)) alt = ra; }
            if (alt) { var on = follow(alt, pre[0].t, p1, con, val); if (on.length > 1 && (!best2 || on.length > best2.length)) best2 = on; }
          }
          posts.push(best2 || [p1]);
        });
        posts.sort(function (x, y) { return y.length - x.length; });
        posts.slice(0, 3).forEach(function (po) {
          for (var n = po.length; n >= Math.max(1, po.length - 3); n--) {
            var pp = po.slice(0, n), g = pp[0].t - L.t;
            for (var k = 0; k <= 5; k++) {
              var tb = L.t + g * k / 6, m = pre.slice(), bi = m.length - 1; if (k) { m.push({ t: tb, x: L.x + ux * (tb - L.t), y: L.y + uy * (tb - L.t), est: 1 }); bi++; }
              // the first point can still be the bowler's hand: also try without the first one or two
              for (var h0 = 0; h0 <= 2 && m.length - h0 >= 4; h0++) {
                var mh = m.slice(h0).concat(pp), r = rev(mh, bi - h0); if (!r || !r.pitchAt || r.fitPx > lim * 1.3) continue;
                keep(r, mh, tb, r.fitPx / lim * 1.4 - (pre.length - h0) * 0.12 - n * 0.16, pre.length - h0, n);
                if (r.fitPx < lim * 0.5) break;
              }
            }
          }
        });
      }
    });
    function follow(ra, t0, p1, con, val) {
      var P = ra.path, k1 = 0; while (k1 < P.length && P[k1][3]) k1++; var step = (p1.t - t0) / Math.max(1, k1 - 0.5), out = [p1], off = [0, 0];
      var at = function (t) { var q = Math.min(P.length - 1.001, Math.max(0, (t - t0) / step)), i = Math.floor(q), f = q - i, A = P[i], B = P[i + 1]; return RC.project(cam, A[0] + (B[0] - A[0]) * f, A[1] + (B[1] - A[1]) * f, A[2] + (B[2] - A[2]) * f); };
      var e0 = at(p1.t); off = [p1.x - e0[0], p1.y - e0[1]];
      for (var j = p1.i + 1; j < F.length; j++) {
        var t = F[j].t / 1000; if ((t - t0) / step > P.length - 2) break; var e = at(t), h1 = seek(j, e[0] + off[0], e[1] + off[1], hw * 0.62, con, val, 0.6); if (!h1) break; out.push(h1); off = [h1.x - e[0], h1.y - e[1]];
      }
      return out;
    }
    function seek(j, X, Y, win, con, val, bq) {
      var p2 = nb(j, -1), p3 = nb(j, 1), rr = far * 1.03, x0 = (X - b.x) * s, y0 = (Y - b.y) * s, w0 = win * s, st = Math.max(0.7, rr * 0.3), pick = null;
      for (var yy = y0 - w0; yy <= y0 + w0; yy += st) for (var xx = x0 - w0; xx <= x0 + w0; xx += st) {
        var k = look(F[j], w, h, xx, yy, rr); if (k.c * con <= 0) continue;
        var ch2 = Math.min(p2 >= 0 ? Math.abs(look(F[p2], w, h, xx, yy, rr).v - k.v) : 99, p3 >= 0 ? Math.abs(look(F[p3], w, h, xx, yy, rr).v - k.v) : 99);
        var q = Math.min(1, Math.abs(k.c / con)) * 0.6 + Math.min(1, ch2 / Math.max(18, Math.abs(con) * 0.8)) * 0.6 - Math.abs(k.v - val) / 90 - 0.25 * Math.hypot(xx - x0, yy - y0) / w0;
        if (q > bq) { bq = q; pick = { x: xx / s + b.x, y: yy / s + b.y, t: F[j].t / 1000, i: j, c: k.c, v: k.v, look: 1, q: q }; }
      }
      return pick;
    }
    // follow on; where the ball touches the bat or pad edge and is no separate spot, look for its own look at the expected place
    function grow(ch, con, val) {
      for (var j = ch[1].i + 1, miss = 0; j < F.length && miss < 2; j++) {
        var n = ch.length, A = ch[n - 1], B = ch[Math.max(0, n - 3)], t = F[j].t / 1000, d = t - A.t, X = A.x + (A.x - B.x) / (A.t - B.t) * d, Y = A.y + (A.y - B.y) / (A.t - B.t) * d + 5 * hw * d, pick = null, pc = Math.max(3, hw * 0.24), E = ease(ch, t);
        if (Y < Y0) break;
        C[j].forEach(function (c) { var e = Math.hypot(c.x - X, c.y - Y); if (E) e = Math.min(e, Math.hypot(c.x - E.x, c.y - E.y)); if (c.c * con > 0 && c.y < A.y && e < pc) { pc = e; pick = c; } });
        if (!pick) {
          pick = seek(j, X, Y, hw * 0.22, con, val, 0.62);
        }
        if (pick) { ch.push(pick); miss = 0; } else miss++;
      }
      return ch;
    }
    function keep(r, m, tb, sc, n, po) { if (r.speedKmh < 45 || r.speedKmh > 165) return;
      // it must leave a bowler's hand: high enough, near the crease, and get there in a normal flight time
      var f0 = RC.project(cam, 0, 1.45, 2.5), T = m[m.length - 1].t - m[0].t; if (m[0].y > f0[1] || T > 1.25 || Math.abs(r.path[0][0]) > 1.7) return; if (!best || sc < best.sc) best = { sc: sc, r: r, m: m, tb: tb, n: n, po: po }; }
    if (!best) return { ok: false, why: "ball lost before the batter", F: F.length, C: C, pre: list[0].ch, list: list };
    // no verdict unless the whole flight was really seen: enough points, few gaps, tight fit, close to the batter
    var z = best.r.impactAt[2], real = best.m.filter(function (q) { return !q.est; }), i0 = real[0].i, i1 = real[real.length - 1].i, dens = real.length / (i1 - i0 + 1), why = "";
    if (best.r.fitPx > lim * 0.6 || best.sc > -0.4) why = "the points do not make one clean path (" + best.r.fitPx.toFixed(1) + " px)";
    else if (real.length < 7 || (best.tb !== null && best.po < 2)) why = "too few clear pictures of the ball";
    else if (dens < 0.55) why = "ball hidden for too long";
    else if (z < 15.5 || z > 20.7) why = "ball seen only up to " + z.toFixed(1) + " m";
    return { ok: !why, why: why, r: best.r, marks: best.m, tb: best.tb, sc: best.sc, list: list, C: C, F: F.length };
  }
  var api = { track: track, spots: spots };
  if (typeof module !== "undefined") module.exports = api; else root.DrsTrack = api;
})(typeof window !== "undefined" ? window : this);
