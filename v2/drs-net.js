// DRS link: umpire phone (cam.html) <-> scorer <-> overlay, over the same free MQTT brokers as the score.
// Control messages are JSON on zasscore/<ch>/drs, replay frames are binary on zasscore/<ch>/drsf.
// Nothing here is retained, so an old replay can never pop up when PRISM reloads the overlay.
(function (root) {
  var BROKERS = ["wss://broker.emqx.io:8084/mqtt", "wss://broker.hivemq.com:8884/mqtt"];
  var MAX_AGE = 30000;
  function DrsNet(ch, opts) {
    opts = opts || {};
    var self = this, up = {};
    this.ch = ch; this.cs = []; this.seen = {};
    this.tc = "zasscore/" + ch + "/drs"; this.tf = "zasscore/" + ch + "/drsf";
    BROKERS.forEach(function (url, i) {
      var c = mqtt.connect(url, { clientId: "zasd_" + Math.random().toString(16).slice(2, 10), reconnectPeriod: 3000, connectTimeout: 8000, clean: true });
      c.on("connect", function () {
        up[i] = true; opts.onStatus && opts.onStatus(up);
        var subs = []; if (opts.onCtl) subs.push(self.tc); if (opts.onFrame) subs.push(self.tf);
        if (subs.length) c.subscribe(subs, { qos: 0 });
      });
      c.on("close", function () { up[i] = false; opts.onStatus && opts.onStatus(up); });
      c.on("offline", function () { up[i] = false; opts.onStatus && opts.onStatus(up); });
      c.on("error", function () {});
      c.on("message", function (t, m) {
        if (t === self.tc && opts.onCtl) {
          var o; try { o = JSON.parse(m.toString()); } catch (e) { return; }
          if (!o || !o.mid || self.seen[o.mid]) return;           // same message arrives from both brokers
          self.seen[o.mid] = 1;
          if (o.ts && Math.abs(Date.now() - o.ts) > MAX_AGE) return;   // stale
          opts.onCtl(o);
        } else if (t === self.tf && opts.onFrame) {
          var f = DrsNet.unpack(m); if (!f) return;
          var k = f.h.id + ":" + f.h.k + ":" + f.h.i; if (self.seen[k]) return; self.seen[k] = 1;
          opts.onFrame(f.h, f.b);
        }
      });
      self.cs.push(c);
    });
  }
  DrsNet.prototype.ctl = function (o) {
    o.ts = Date.now(); o.mid = o.mid || (o.type + "_" + Math.random().toString(36).slice(2, 10));
    var s = JSON.stringify(o), t = this.tc;
    this.cs.forEach(function (c) { if (c.connected) c.publish(t, s, { qos: 0, retain: false }); });
    return o;
  };
  DrsNet.prototype.frame = function (h, bytes) {
    var p = DrsNet.pack(h, bytes), t = this.tf;
    this.cs.forEach(function (c) { if (c.connected) c.publish(t, p, { qos: 1, retain: false }); });
  };
  DrsNet.prototype.connected = function () { return this.cs.some(function (c) { return c.connected; }); };
  DrsNet.pack = function (h, bytes) {
    var hj = new TextEncoder().encode(JSON.stringify(h)), out = new Uint8Array(4 + hj.length + bytes.length);
    new DataView(out.buffer).setUint32(0, hj.length); out.set(hj, 4); out.set(bytes, 4 + hj.length); return out;
  };
  DrsNet.unpack = function (m) {
    try {
      var u = m instanceof Uint8Array ? m : new Uint8Array(m), n = new DataView(u.buffer, u.byteOffset, u.byteLength).getUint32(0);
      var h = JSON.parse(new TextDecoder().decode(u.subarray(4, 4 + n)));
      return { h: h, b: u.slice(4 + n) };
    } catch (e) { return null; }
  };
  root.DrsNet = DrsNet;
})(this);
