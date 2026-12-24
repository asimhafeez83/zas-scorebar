// Live link scorer <-> overlay over free public MQTT brokers (two for safety).
(function (root) {
  var BROKERS = ["wss://broker.emqx.io:8084/mqtt", "wss://broker.hivemq.com:8884/mqtt"];
  function topic(ch, sub) { return "zasscore/" + ch + "/" + (sub || "live"); }
  function Live(channel, onMsg, onStatus, sub) {
    this.ch = channel; this.sub = sub || "live"; this.clients = []; var self = this; var up = {};
    BROKERS.forEach(function (url, i) {
      var c = mqtt.connect(url, { clientId: "zas_" + Math.random().toString(16).slice(2, 10), reconnectPeriod: 3000, connectTimeout: 8000, clean: true });
      c.on("connect", function () { up[i] = true; onStatus && onStatus(up); if (onMsg) c.subscribe(topic(channel, sub), { qos: 1 }); });
      c.on("close", function () { up[i] = false; onStatus && onStatus(up); });
      c.on("offline", function () { up[i] = false; onStatus && onStatus(up); });
      c.on("error", function () {});
      if (onMsg) c.on("message", function (t, m) { try { onMsg(JSON.parse(m.toString())); } catch (e) {} });
      self.clients.push(c);
    });
  }
  Live.prototype.send = function (obj) {
    var s = JSON.stringify(obj), t = topic(this.ch, this.sub);
    this.clients.forEach(function (c) { if (c.connected) c.publish(t, s, { qos: 1, retain: true }); });
  };
  root.ZASLive = Live;
})(this);
