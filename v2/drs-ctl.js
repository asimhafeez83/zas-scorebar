// DRS buttons, shared by the scorer and the DRS remote page.
(function (root) {
  function Ctl(ch, box) {
    this.cams = {}; this.info = ""; this.shift = 0; this.box = box; var self = this;
    this.net = new DrsNet(ch, { onCtl: function (o) { if (o.type === "camstat") { o.at = Date.now(); var p = self.cams[o.end]; if (p && p.clip !== o.clip) self.shift = 0; self.cams[o.end] = o; self.draw(); } if (o.type === "drsinfo") { self.info = o.text; self.draw(); } }, onStatus: function () { self.draw(); } });
    setTimeout(function () { self.net.ctl({ type: "who" }); }, 2000); setInterval(function () { self.draw(); }, 3000);
  }
  Ctl.prototype.list = function () { var c = this.cams; return Object.keys(c).sort().filter(function (k) { return Date.now() - c[k].at < 16000; }).map(function (k) { return c[k]; }); };
  Ctl.prototype.play = function (end, by) { this.shift = by ? this.shift + by : this.shift; this.end = end; this.info = "DRS sent…"; this.net.ctl({ type: "drs", act: "play", end: end, shift: this.shift, hand: this.hand || "R", orig: this.orig || "" }); this.draw(); };
  Ctl.prototype.stop = function () { this.info = "Stopped"; this.net.ctl({ type: "drs", act: "stop" }); this.draw(); };
  Ctl.prototype.draw = function () {
    var b = typeof this.box === "function" ? this.box() : this.box; if (!b) return; var L = this.list(), self = this, h = "";
    if (!L.length) h = '<div class="muted">The pitch camera is not connected. Open the pitch camera page and start its camera.</div>';
    if (L.length) {
      var tg = function (k, v, t) { return '<button data-k="' + k + '" data-v="' + v + '"' + ((self[k] || (k === "hand" ? "R" : "")) === v ? ' style="outline:3px solid #e8b83c"' : "") + '>' + t + '</button>'; };
      h += '<div class="muted">Batter</div><div class="row">' + tg("hand", "R", "Right hand") + tg("hand", "L", "Left hand") + '</div><div class="muted">Umpire gave</div><div class="row">' + tg("orig", "OUT", "OUT") + tg("orig", "NOT OUT", "NOT OUT") + '</div>';
    }
    L.forEach(function (c) {
      h += '<button class="drsgo" data-e="' + c.end + '" data-s="0">▶ DRS: play last ball' + (L.length > 1 ? " · END " + c.end : "") + '</button><div class="muted">' + (c.ball ? "Ball " + String(c.ball).replace(/[<>&]/g, "") + " in memory" : "No ball kept yet") + " · " + c.fps + " fps · " + (c.cal ? "stumps marked" : "stumps NOT marked") + " · " + (c.ov ? "overlay linked" + (c.via ? " (" + c.via + ")" : "") : "overlay NOT linked") + '</div>' +
        '<div class="row"><button data-e="' + c.end + '" data-s="-1">◀ 1 s earlier</button><button data-e="' + c.end + '" data-s="1">1 s later ▶</button></div>';
    });
    h += '<div class="row"><button data-x="1">■ Stop replay</button></div><div class="muted">' + this.info + (this.shift ? " · shifted " + this.shift + " s" : "") + "</div>";
    if (h === this.html && b.firstChild) return; this.html = h; b.innerHTML = h;
    [].forEach.call(b.querySelectorAll("button"), function (x) { x.onclick = function () { if (x.dataset.k) { self[x.dataset.k] = self[x.dataset.k] === x.dataset.v && x.dataset.k === "orig" ? "" : x.dataset.v; self.draw(); } else if (x.dataset.x) self.stop(); else self.play(x.dataset.e, +x.dataset.s); }; });
  };
  root.DrsCtl = Ctl;
})(this);
