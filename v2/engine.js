// ZAS scorer engine: replays the event log into match state. Shared by scorer and tests.
(function (root) {
  var DLS = root.ZASDLS || (typeof require !== "undefined" ? require("./dls.js") : null);
  function RES(balls, wkts, overs) { return DLS ? DLS.R(balls, wkts, overs) : 0; }
  var CREDIT = { "Bowled": 1, "Caught": 1, "LBW": 1, "Stumped": 1, "Hit wicket": 1, "Caught & bowled": 1 };

  function newInnings(bat, bowl, maxBalls, overs) {
    return { bat: bat, bowl: bowl, maxBalls: maxBalls, startR: RES(maxBalls, 0, overs), rLost: 0, runs: 0, wkts: 0, legal: 0,
      ext: { wd: 0, nb: 0, b: 0, lb: 0 }, batters: {}, order: [], bowlers: {}, bowlOrder: [],
      s: null, n: null, bowler: null, lastOverBowler: null, overBalls: [], overRuns: 0,
      fow: [], part: { runs: 0, balls: 0 }, freeHit: false, needBat: null, needBowler: true, done: false, overs: [] };
  }
  function bat(inn, name) {
    if (!inn.batters[name]) { inn.batters[name] = { r: 0, b: 0, f: 0, x: 0, out: false, how: "" }; inn.order.push(name); }
    return inn.batters[name];
  }
  function bowlr(inn, name) {
    if (!inn.bowlers[name]) { inn.bowlers[name] = { legal: 0, runs: 0, wk: 0, md: 0 }; inn.bowlOrder.push(name); }
    return inn.bowlers[name];
  }
  function ov(legal) { return Math.floor(legal / 6) + "." + (legal % 6); }

  // DLS: target and par for the side batting second (Standard Edition formula, G = average score of a full innings)
  function dlsCalc(st) {
    var cfg = st.cfg, O = cfg.overs || 20, G = cfg.dlsG || 200, i1 = st.inns[0], i2 = st.inns[1];
    if (!i2) return null;
    var S = i1.runs, R1 = i1.startR - i1.rLost, R2 = i2.startR - i2.rLost;
    function parFor(used) { return used <= R1 ? S * used / R1 : S + G * (used - R1) / 100; }
    var tgt = st.dls ? Math.floor(parFor(R2)) + 1 : S + 1;
    var left = RES(i2.maxBalls - i2.legal, i2.wkts, O), used = Math.max(0, R2 - left);
    var par = Math.floor(parFor(used));
    return { target: tgt, par: par, R1: R1, R2: R2, overs2: i2.maxBalls / 6 };
  }

  function compute(cfg, events) {
    var st = { cfg: cfg, inns: [], cur: 0, result: null, last: null, seq: events.length, dls: false, o2: null };
    if (!cfg || !cfg.batFirst) return st;
    var other = cfg.batFirst === cfg.a ? cfg.b : cfg.a, O = cfg.overs || 20;
    st.inns.push(newInnings(cfg.batFirst, other, O * 6, O));
    var maxW = (cfg.players || 11) - 1;
    function second(i1, seq) {
      var mb = st.o2 || (st.dls ? i1.maxBalls : O * 6);
      st.cur = 1; st.inns.push(newInnings(i1.bowl, i1.bat, mb, O));
      if (seq) st.last = { seq: seq, type: "INNINGS BREAK" };
    }

    events.forEach(function (e, i) {
      var inn = st.inns[st.cur];
      if (!inn) return;
      if (e.t === "endinn" || (inn.done && e.t !== "endinn")) {
        if (e.t === "endinn" && !inn.done) inn.done = true;
        if (e.t === "endinn" && st.cur === 0) second(inn);
        return;
      }
      if (e.t === "rain") {
        // overs reduced (rain / bad light) at this point of the innings; overs = new total overs for this innings
        var before = RES(inn.maxBalls - inn.legal, inn.wkts, O);
        inn.maxBalls = Math.max(inn.legal, Math.round((+e.overs || 0) * 6));
        var after = RES(inn.maxBalls - inn.legal, inn.wkts, O);
        inn.rLost += Math.max(0, before - after); st.dls = true;
        if (st.cur === 0 && e.o2) st.o2 = Math.round(e.o2 * 6);
        if (inn.legal >= inn.maxBalls) {
          inn.done = true; inn.needBat = null; inn.needBowler = false;
          if (st.cur === 0) second(inn, i + 1);
        }
        return;
      }
      if (e.t === "bat") { bat(inn, e.name); inn[e.slot] = e.name; if (inn.needBat === e.slot) inn.needBat = null; inn.part = inn.part || { runs: 0, balls: 0 }; return; }
      if (e.t === "bowl") { bowlr(inn, e.name); inn.bowler = e.name; inn.needBowler = false; return; }
      if (e.t === "swap") { var t = inn.s; inn.s = inn.n; inn.n = t; return; }
      if (e.t !== "ball") return;

      var k = e.kind, r = e.runs || 0, striker = bat(inn, inn.s), bw = bowlr(inn, inn.bowler);
      var legal = (k === "run" || k === "b" || k === "lb"), total = 0, label = "";
      var wasFree = inn.freeHit; inn.freeHit = false;
      var before = { r: striker.r, wk: bw.wk };
      if (k === "run") { striker.r += r; striker.b++; if (r === 4) striker.f++; if (r === 6) striker.x++; bw.runs += r; total = r; label = String(r); }
      if (k === "wd") { total = 1 + r; inn.ext.wd += total; bw.runs += total; label = (r ? total : "") + "wd"; }
      if (k === "nb") {
        total = 1 + r; inn.ext.nb += 1; striker.b++; bw.runs += 1;
        if (e.nbBye) { inn.ext.b += r; } else { striker.r += r; bw.runs += r; if (r === 4) striker.f++; if (r === 6) striker.x++; }
        inn.freeHit = true; label = (r ? (1 + r) : "") + "nb";
      }
      if (k === "b" || k === "lb") { total = r; inn.ext[k] += r; striker.b++; label = r + k; }
      inn.runs += total; inn.part.runs += total; if (legal || k === "nb") inn.part.balls++;
      if (legal) { inn.legal++; bw.legal++; }
      inn.overRuns += (k === "b" || k === "lb") ? 0 : total;
      if (r % 2 === 1) { var t2 = inn.s; inn.s = inn.n; inn.n = t2; }

      var ev = { seq: i + 1, type: null };
      if (k === "run" && r === 4) ev.type = "FOUR";
      if (k === "run" && r === 6) ev.type = "SIX";
      if (k === "nb" && !e.nbBye && r === 6) ev.type = "SIX";
      if (k === "nb" && !e.nbBye && r === 4) ev.type = "FOUR";

      if (e.wk) {
        var outName = e.wk.out === "n" ? (r % 2 === 1 ? inn.s : inn.n) : (r % 2 === 1 ? inn.n : inn.s);
        // e.wk.out refers to the batter's role BEFORE the runs: s = striker, n = non-striker
        var ob = bat(inn, outName);
        ob.out = true; ob.how = e.wk.how + (e.wk.fielder ? " (" + e.wk.fielder + ")" : "") + (CREDIT[e.wk.how] ? " b " + inn.bowler : "");
        if (CREDIT[e.wk.how]) bw.wk++;
        inn.wkts++; inn.fow.push({ w: inn.wkts, runs: inn.runs, ov: ov(inn.legal), name: outName });
        var slot = inn.s === outName ? "s" : "n";
        inn[slot] = null; inn.needBat = slot; inn.part = { runs: 0, balls: 0 };
        label = "W"; ev = { seq: i + 1, type: "WICKET", name: outName, how: e.wk.how };
      }
      inn.overBalls.push(label + (wasFree ? "" : ""));

      if (!e.wk && before.r < 50 && striker.r >= 50 && striker.r < 100) ev = { seq: i + 1, type: "FIFTY", name: inn.batters[inn.s] === striker ? inn.s : (inn.batters[inn.n] === striker ? inn.n : ""), r: striker.r };
      if (!e.wk && before.r < 100 && striker.r >= 100) ev = { seq: i + 1, type: "HUNDRED", r: striker.r };
      if ((ev.type === "FIFTY" || ev.type === "HUNDRED") && !ev.name) { for (var nm in inn.batters) if (inn.batters[nm] === striker) ev.name = nm; }
      if (before.wk < 5 && bw.wk >= 5) ev = { seq: i + 1, type: "FIVE WICKETS", name: inn.bowler };
      if (ev.type) st.last = ev;

      if (legal && inn.legal % 6 === 0) {
        if (inn.overRuns === 0) bw.md++;
        inn.overs.push({ bowler: inn.bowler, balls: inn.overBalls.slice(), runs: inn.overRuns });
        inn.overBalls = []; inn.overRuns = 0;
        var t3 = inn.s; inn.s = inn.n; inn.n = t3;
        if (inn.needBat === "s") inn.needBat = "n"; else if (inn.needBat === "n") inn.needBat = "s";
        inn.lastOverBowler = inn.bowler; inn.needBowler = true;
      }
      var target = st.cur === 1 ? dlsCalc(st).target : null;
      if (inn.legal >= inn.maxBalls || inn.wkts >= maxW || (target && inn.runs >= target)) {
        inn.done = true; inn.needBat = null; inn.needBowler = false;
        if (st.cur === 0) second(inn, i + 1);
      }
    });

    // result
    if (st.inns.length === 2) {
      var i1 = st.inns[0], i2 = st.inns[1], T = cfg.teams || {};
      var nm = function (k) { return (T[k] && T[k].name) || k; };
      var dc = dlsCalc(st), tg = dc.target, tag = st.dls ? " (DLS)" : "";
      st.dlsInfo = dc;
      if (i2.done) {
        var m1 = tg - 1 - i2.runs;
        if (i2.runs >= tg) st.result = nm(i2.bat) + " won by " + (maxW - i2.wkts) + " wicket" + (maxW - i2.wkts === 1 ? "" : "s") + tag;
        else if (m1 > 0) st.result = nm(i1.bat) + " won by " + m1 + " run" + (m1 === 1 ? "" : "s") + tag;
        else st.result = "Match tied" + tag;
        st.last = { seq: events.length + 1000, type: "RESULT", text: st.result };
      }
    }
    return st;
  }

  function snapshot(st, D) {
    // compact object for the overlay
    var cfg = st.cfg, inn = st.inns[st.cur];
    if (!inn) return { ok: false, title: D.tournament };
    var T = D.teams;
    var b = function (name) { if (!name) return null; var x = inn.batters[name] || { r: 0, b: 0 }; return { name: name.replace(" (c)", ""), r: x.r, b: x.b, photo: D.photos[name.replace(" (c)", "")] || "" }; };
    var bw = inn.bowler ? inn.bowlers[inn.bowler] : null;
    var snap = {
      ok: true, ts: Date.now(), seq: st.seq, title: D.tournament, match: cfg.id, overs: cfg.overs,
      bat: inn.bat, bowl: inn.bowl, runs: inn.runs, wkts: inn.wkts, ov: ov(inn.legal), legal: inn.legal,
      crr: inn.legal ? (inn.runs * 6 / inn.legal).toFixed(2) : "0.00",
      s: b(inn.s), n: b(inn.n),
      bowler: bw ? { name: inn.bowler.replace(" (c)", ""), fig: ov(bw.legal) + "-" + bw.md + "-" + bw.runs + "-" + bw.wk, photo: D.photos[inn.bowler.replace(" (c)", "")] || "" } : null,
      thisOver: inn.overBalls, part: inn.part, freeHit: inn.freeHit, innings: st.cur + 1, done: inn.done,
      last: st.last, result: st.result, toss: cfg.tossText || ""
    };
    snap.maxOv = inn.maxBalls / 6; snap.dls = !!st.dls;
    if (st.cur === 1) {
      var dc = st.dlsInfo || dlsCalc(st), tg = dc.target; snap.target = tg; snap.need = Math.max(0, tg - inn.runs); snap.ballsLeft = inn.maxBalls - inn.legal;
      snap.rrr = snap.ballsLeft > 0 ? (snap.need * 6 / snap.ballsLeft).toFixed(2) : "-";
      snap.par = dc.par; snap.parDiff = inn.runs - dc.par;
    }
    return snap;
  }

  function scorecardText(st, D) {
    var out = [], T = D.teams;
    out.push(D.tournament + " - " + st.cfg.id + ": " + T[st.cfg.a].name + " v " + T[st.cfg.b].name);
    if (st.cfg.tossText) out.push(st.cfg.tossText);
    st.inns.forEach(function (inn, i) {
      var ex = inn.ext, extras = ex.wd + ex.nb + ex.b + ex.lb;
      out.push(""); out.push(T[inn.bat].name + " " + inn.runs + "/" + inn.wkts + " (" + ov(inn.legal) + " ov)");
      if (st.dls && inn.maxBalls !== (st.cfg.overs || 20) * 6) out.push("  Overs reduced to " + ov(inn.maxBalls) + " (DLS)");
      if (i === 1 && st.dls && st.dlsInfo) out.push("  DLS target " + st.dlsInfo.target + " from " + ov(inn.maxBalls) + " overs");
      inn.order.forEach(function (n) { var x = inn.batters[n]; out.push("  " + n + " " + x.r + " (" + x.b + ") 4s " + x.f + " 6s " + x.x + " - " + (x.out ? x.how : "not out")); });
      out.push("  Extras " + extras + " (wd " + ex.wd + ", nb " + ex.nb + ", b " + ex.b + ", lb " + ex.lb + ")");
      if (inn.fow.length) out.push("  FOW: " + inn.fow.map(function (f) { return f.runs + "-" + f.w + " (" + f.name + ", " + f.ov + ")"; }).join(", "));
      out.push("  Bowling (" + T[inn.bowl].name + "):");
      inn.bowlOrder.forEach(function (n) { var x = inn.bowlers[n]; out.push("  " + n + " " + ov(x.legal) + "-" + x.md + "-" + x.runs + "-" + x.wk); });
      out.push("  Over by over:");
      inn.overs.forEach(function (o, j) { out.push("  Ov " + (j + 1) + " " + o.bowler + ": " + o.balls.join(" ") + " (" + o.runs + ")"); });
      if (inn.overBalls.length) out.push("  Ov " + (inn.overs.length + 1) + " " + inn.bowler + ": " + inn.overBalls.join(" ") + " (in progress)");
    });
    if (st.result) { out.push(""); out.push("RESULT: " + st.result); }
    return out.join("\n");
  }

  var api = { dls: dlsCalc, compute: compute, snapshot: snapshot, scorecardText: scorecardText, ov: ov };
  if (typeof module !== "undefined") module.exports = api; else root.ZASEngine = api;
})(this);
