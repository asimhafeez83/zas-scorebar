/* review-core.js - single-camera LBW review maths. No dependencies. Browser: window.ReviewCore, Node: require().
   World (metres): origin = ground at the middle stump of the BOWLER's end. X = right in the picture, Y = up,
   Z = down the pitch to the batter's stumps (Z = 20.12). Camera is fixed behind the bowler's end, level (no roll). */
(function (root) {
  "use strict";
  var G = 9.81, L = 20.12, HW = 0.1143, SH = 0.711, R = 0.036;

  // Gauss-Newton with damping, numeric Jacobian
  function solve(resid, p, iters) {
    var lam = 1e-2, r = resid(p), c = dot(r, r), n = p.length, i, j, k;
    for (var it = 0; it < (iters || 300); it++) {
      var J = [];
      for (j = 0; j < n; j++) {
        var h = Math.max(1e-6, Math.abs(p[j]) * 1e-6), q = p.slice(); q[j] += h;
        var rq = resid(q); J.push(rq.map(function (v, m) { return (v - r[m]) / h; }));
      }
      var A = [], b = [];
      for (i = 0; i < n; i++) { A.push([]); b.push(-dot(J[i], r)); for (k = 0; k < n; k++) A[i].push(dot(J[i], J[k])); }
      var ok = false;
      for (var t = 0; t < 12 && !ok; t++) {
        var M = A.map(function (row, a) { var o = row.slice(); o[a] += lam * (row[a] + 1e-12); return o; });
        var d = gauss(M, b.slice()), pn = p.map(function (v, a) { return v + d[a]; }), rn = resid(pn), cn = dot(rn, rn);
        if (cn < c) { ok = true; var gain = (c - cn) / (c + 1e-15); p = pn; r = rn; c = cn; lam = Math.max(lam / 5, 1e-10); if (gain < 1e-10) return { p: p, r: r }; }
        else lam *= 5;
      }
      if (!ok) break;
    }
    return { p: p, r: r };
  }
  function dot(a, b) { var s = 0; for (var i = 0; i < a.length; i++) s += a[i] * b[i]; return s; }
  function gauss(A, b) {
    var n = b.length, i, j, k;
    for (i = 0; i < n; i++) {
      var m = i; for (j = i + 1; j < n; j++) if (Math.abs(A[j][i]) > Math.abs(A[m][i])) m = j;
      var t = A[i]; A[i] = A[m]; A[m] = t; t = b[i]; b[i] = b[m]; b[m] = t;
      for (j = i + 1; j < n; j++) { var f = A[j][i] / A[i][i]; for (k = i; k < n; k++) A[j][k] -= f * A[i][k]; b[j] -= f * b[i]; }
    }
    for (i = n - 1; i >= 0; i--) { for (j = i + 1; j < n; j++) b[i] -= A[i][j] * b[j]; b[i] /= A[i][i]; }
    return b;
  }

  // cam = {W,H,p:[f/1000, x, height, distance behind bowler's stumps, yaw, pitch-down]}
  function project(cam, X, Y, Z) {
    var p = cam.p, f = p[0] * 1000, x = X - p[1], y = Y - p[2], z = Z + p[3];
    var cy = Math.cos(p[4]), sy = Math.sin(p[4]), cp = Math.cos(p[5]), sp = Math.sin(p[5]);
    var x1 = cy * x - sy * z, z1 = sy * x + cy * z, y2 = cp * y + sp * z1, z2 = -sp * y + cp * z1;
    return [cam.W / 2 + f * x1 / z2, cam.H / 2 - f * y2 / z2, z2];
  }
  /* taps: 8 [px,py] points in this order (outer edges of the outer stumps, ground and top, no bails):
     bowler's end base-left, base-right, top-right, top-left, then the batter's end in the same order. */
  function calibrate(taps, W, H) {
    var w = [[-HW, 0, 0], [HW, 0, 0], [HW, SH, 0], [-HW, SH, 0], [-HW, 0, L], [HW, 0, L], [HW, SH, L], [-HW, SH, L]], best = null;
    [0.6, 1, 2, 4, 6].forEach(function (f0) {
      [3, 8, 20, 50].forEach(function (d0) {
        var fpx = f0 * W, mid = [(taps[4][0] + taps[5][0]) / 2, (taps[4][1] + taps[5][1]) / 2], h0 = 2.5;
        var p0 = [fpx / 1000, 0, h0, d0, -Math.atan((mid[0] - W / 2) / fpx), Math.atan(h0 / (d0 + L)) - Math.atan((mid[1] - H / 2) / fpx)];
        var s = solve(function (p) {
          var o = []; w.forEach(function (q, i) { var a = project({ W: W, H: H, p: p }, q[0], q[1], q[2]); o.push(a[0] - taps[i][0], a[1] - taps[i][1]); }); return o;
        }, p0, 200);
        var rms = Math.sqrt(dot(s.r, s.r) / 8);
        if (s.p[0] > 0 && s.p[3] > 0.3 && s.p[2] > 0.3 && isFinite(rms) && (!best || rms < best.rms)) best = { W: W, H: H, p: s.p, rms: rms };
      });
    });
    return best; // best.rms = average tap error in px. Over ~4 px: ask for the taps again.
  }

  /* marks: [{t: seconds, x: px, y: px}] ball centre, in time order.
     bounce: index in marks of the frame where it pitched, or null for a full toss.
     The LAST mark is the impact on the pad.  opts.hand: "R" or "L". opts.shot: false if no stroke was offered.
     opts.fromRelease: false if the first mark is later than the bowler's release.
     UMPIRE'S CALL is wider than on TV on purpose (opts.side, opts.height in metres): one phone is not accurate enough
     to overturn a close one. */
  function review(cam, marks, bounce, opts) {
    opts = opts || {};
    var mS = opts.side === undefined ? 0.06 : opts.side, mH = opts.height === undefined ? 0.15 : opts.height;
    var hasB = bounce !== null && bounce !== undefined, t0 = marks[0].t, tb = hasB ? marks[bounce].t - t0 : 1e9, tI = marks[marks.length - 1].t - t0;
    function pos(p, t) {
      if (t <= tb) return [p[0] + p[1] * t, p[2] + p[3] * t - G * t * t / 2, p[4] + p[5] * t];
      var q = pos(p, tb), s = t - tb; return [q[0] + p[6] * s, R + p[7] * s - G * s * s / 2, q[2] + p[8] * s];
    }
    function res(p) {
      var o = [];
      marks.forEach(function (m) { var q = pos(p, m.t - t0), a = project(cam, q[0], q[1], q[2]), s = opts.px || 3; o.push((a[0] - m.x) / s, (a[1] - m.y) / s); });
      o.push((p[5] - 24) / 10, (p[1]) / 3, (p[2] - 2) / 0.6, (p[4] - 1.5) / (opts.fromRelease === false ? 50 : 1));           // weak, sensible priors
      if (hasB) { var vb = p[3] - G * tb; o.push((pos(p, tb)[1] - R) / 0.01, (p[8] - 0.85 * p[5]) / 2.5, (p[7] + 0.55 * vb) / 1.2, (p[6] - p[1]) / 1.0); }
      return o;
    }
    var best = null;
    [16, 24, 34].forEach(function (v) {
      var p = [0, 0, 2, 0, 1.5, v]; if (hasB) p = p.concat([0, 3, v * 0.85]);
      var s = solve(res, p, 300), c = dot(s.r, s.r); if (!best || c < best.c) best = { p: s.p, c: c };
    });
    var p = best.p, imp = pos(p, tI), pit = hasB ? pos(p, tb) : null, vz = hasB ? p[8] : p[5], tS = tI + (L - imp[2]) / vz;
    // carry on from the pad to the stumps along the same path (allow a bounce on the way for a full toss / yorker)
    var end = pos(p, tS), under = end[1] < R; if (under) end[1] = R;
    var e = 0; marks.forEach(function (m) { var q = pos(p, m.t - t0), a = project(cam, q[0], q[1], q[2]); e += Math.pow(a[0] - m.x, 2) + Math.pow(a[1] - m.y, 2); });
    var leg = (opts.hand || "R") === "R" ? 1 : -1;   // from behind the bowler a right-hander's leg side is on the RIGHT
    function line(X) { var a = Math.abs(X); return a <= HW + (X * leg > 0 ? mS / 2 : 0) ? "IN LINE" : (X * leg > 0 ? "OUTSIDE LEG" : "OUTSIDE OFF"); }
    var pitching = pit ? line(pit[0]) : "FULL TOSS";
    var a = Math.abs(imp[0]), impact = a <= HW - mS / 2 ? "IN LINE" : a < HW + mS ? "UMPIRE'S CALL" : (imp[0] * leg > 0 ? "OUTSIDE LEG" : "OUTSIDE OFF");
    var ax = Math.abs(end[0]), y = end[1], wickets = (ax >= HW + R + mS || y >= SH + R + mH) ? "MISSING" : (ax > HW + R - mS || y > SH + R - mH) ? "UMPIRE'S CALL" : "HITTING";
    var verdict = pitching === "OUTSIDE LEG" || wickets === "MISSING" || impact === "OUTSIDE LEG" || (impact === "OUTSIDE OFF" && opts.shot !== false) ? "NOT OUT"
      : (impact === "UMPIRE'S CALL" || wickets === "UMPIRE'S CALL") ? "UMPIRE'S CALL" : "OUT";
    var path = []; for (var i = 0; i <= 60; i++) { var t = tS * i / 60, q = pos(p, t); path.push([+q[0].toFixed(3), +Math.max(q[1], R).toFixed(3), +q[2].toFixed(3), t <= tI ? 1 : 0]); }
    return { verdict: verdict, pitching: pitching, impact: impact, wickets: wickets, pitchAt: pit, impactAt: imp, stumpsAt: end, speedKmh: Math.round(p[5] * 3.6), fitPx: Math.sqrt(e / marks.length), path: path };
  }
  var api = { calibrate: calibrate, review: review, project: project, PITCH: L, HALF_WIDTH: HW, STUMP_HEIGHT: SH, BALL_R: R };
  if (typeof module !== "undefined") module.exports = api; else root.ReviewCore = api;
})(typeof window !== "undefined" ? window : this);
