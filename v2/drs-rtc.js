// Direct phone-to-phone link for DRS replays (WebRTC data channel). Signalling goes over DrsNet (MQTT, small JSON).
// Umpire phone = "cam" (sends frames). Overlay = "ov" (receives). Both phones should be on the same hotspot.
(function (root) {
  var ICE = [{ urls: "stun:stun.l.google.com:19302" }, { urls: "stun:stun1.l.google.com:19302" }];
  if (root.ZAS && root.ZAS.ice) ICE = ICE.concat(root.ZAS.ice);
  var CHUNK = 60000;
  function id() { return Math.random().toString(36).slice(2, 10); }

  // which way the link runs: "same wifi", "mobile data" (direct over the internet) or "relay"
  function route(pc) {
    return pc.getStats().then(function (s) {
      var m = {}, best = null; s.forEach(function (x) { m[x.id] = x; });
      s.forEach(function (x) { if (x.type === "candidate-pair" && x.state === "succeeded" && (x.nominated || x.selected) && (!best || (x.bytesSent || 0) > (best.bytesSent || 0))) best = x; });
      if (!best) return ""; var a = (m[best.localCandidateId] || {}).candidateType, b = (m[best.remoteCandidateId] || {}).candidateType;
      return a === "relay" || b === "relay" ? "relay" : a === "host" && (b === "host" || b === "prflx") ? "same wifi" : "mobile data";
    }).catch(function () { return ""; });
  }
  // ---------- umpire phone side ----------
  function CamPeers(net, onChange) {
    this.net = net; this.me = "cam_" + id(); this.peers = {}; this.onChange = onChange || function () {};
  }
  CamPeers.prototype.hello = function () { this.net.ctl({ type: "camhello", from: this.me }); };
  CamPeers.prototype.onCtl = function (o) {
    var self = this;
    if (o.type === "hello" && o.role === "ov") {
      var p = this.peers[o.pid];
      if (p && p.state === "open" && !o.fresh) return;
      if (p && p.state === "connecting" && Date.now() - p.t < 15000) return;
      this.connect(o.pid);
    } else if (o.to === this.me && this.peers[o.from]) {
      var q = this.peers[o.from];
      if (o.type === "answer") q.pc.setRemoteDescription(o.sdp).catch(function () {});
      if (o.type === "ice" && o.c) q.pc.addIceCandidate(o.c).catch(function () {});
    }
  };
  CamPeers.prototype.connect = function (pid) {
    var self = this, old = this.peers[pid]; if (old) { try { old.pc.close(); } catch (e) {} }
    var pc = new RTCPeerConnection({ iceServers: ICE }), dc = pc.createDataChannel("drs", { ordered: true });
    var p = this.peers[pid] = { pc: pc, dc: dc, state: "connecting", t: Date.now() };
    dc.binaryType = "arraybuffer"; dc.bufferedAmountLowThreshold = 256 * 1024;
    dc.onopen = function () { p.state = "open"; self.onChange(); setTimeout(function () { route(pc).then(function (r) { p.route = r; self.onChange(); }); }, 1200); };
    dc.onclose = function () { p.state = "closed"; self.onChange(); };
    pc.onconnectionstatechange = function () { if (pc.connectionState === "failed" || pc.connectionState === "closed") { p.state = "closed"; self.onChange(); } };
    pc.onicecandidate = function (e) { if (e.candidate) self.net.ctl({ type: "ice", to: pid, from: self.me, c: e.candidate.toJSON() }); };
    pc.createOffer().then(function (of) { return pc.setLocalDescription(of); })
      .then(function () { self.net.ctl({ type: "offer", to: pid, from: self.me, sdp: { type: pc.localDescription.type, sdp: pc.localDescription.sdp } }); })
      .catch(function () { p.state = "closed"; });
    this.onChange();
  };
  CamPeers.prototype.open = function () { var n = 0; for (var k in this.peers) if (this.peers[k].state === "open") n++; return n; };
  CamPeers.prototype.ids = function () { var a = []; for (var k in this.peers) if (this.peers[k].state === "open") a.push(k); return a; };
  CamPeers.prototype.via = function () { for (var k in this.peers) if (this.peers[k].state === "open" && this.peers[k].route) return this.peers[k].route; return ""; };
  // send one packed message (Uint8Array) to every open overlay, in chunks, respecting the send buffer
  CamPeers.prototype.send = function (u8) {
    var list = []; for (var k in this.peers) if (this.peers[k].state === "open") list.push(this.peers[k].dc);
    return Promise.all(list.map(function (dc) { return sendChunks(dc, u8); }));
  };
  function sendChunks(dc, u8) {
    var msgId = Math.floor(Math.random() * 4294967295), n = Math.ceil(u8.length / CHUNK), i = 0;
    return new Promise(function (res) {
      function pump() {
        while (i < n) {
          if (dc.readyState !== "open") return res();
          if (dc.bufferedAmount > 1024 * 1024) { dc.onbufferedamountlow = function () { dc.onbufferedamountlow = null; pump(); }; return; }
          var part = u8.subarray(i * CHUNK, (i + 1) * CHUNK), m = new Uint8Array(12 + part.length), v = new DataView(m.buffer);
          v.setUint32(0, msgId); v.setUint32(4, i); v.setUint32(8, n); m.set(part, 12);
          try { dc.send(m); } catch (e) { return res(); }
          i++;
        }
        res();
      }
      pump();
    });
  }

  // ---------- overlay side ----------
  function OvPeer(net, onMsg, onState) {
    this.net = net; this.pid = "ov_" + id(); this.onMsg = onMsg; this.onState = onState || function () {};
    this.pc = null; this.cam = null; this.state = "idle"; this.parts = {}; this.pend = [];
    var self = this; this.fresh = true;
    setInterval(function () { if (self.state !== "open") self.hello(); }, 5000);
    setInterval(function () { if (self.state === "open") self.hello(); }, 30000);
  }
  OvPeer.prototype.hello = function () { this.net.ctl({ type: "hello", role: "ov", pid: this.pid, fresh: this.fresh }); this.fresh = false; };
  OvPeer.prototype.onCtl = function (o) {
    var self = this;
    if (o.type === "camhello") { this.fresh = true; this.hello(); return; }
    if (o.to !== this.pid) return;
    if (o.type === "offer") {
      if (this.pc) { try { this.pc.close(); } catch (e) {} }
      var pc = this.pc = new RTCPeerConnection({ iceServers: ICE }); this.cam = o.from; this.state = "connecting"; this.onState(this.state);
      pc.onicecandidate = function (e) { if (e.candidate) self.net.ctl({ type: "ice", to: self.cam, from: self.pid, c: e.candidate.toJSON() }); };
      pc.onconnectionstatechange = function () { if (pc.connectionState === "failed") { self.state = "failed"; self.onState(self.state); } };
      pc.ondatachannel = function (e) {
        var dc = e.channel; dc.binaryType = "arraybuffer";
        dc.onopen = function () { self.state = "open"; self.onState(self.state); };
        dc.onclose = function () { self.state = "closed"; self.onState(self.state); };
        dc.onmessage = function (ev) { self.part(new Uint8Array(ev.data)); };
      };
      pc.setRemoteDescription(o.sdp).then(function () {
        self.pend.forEach(function (c) { pc.addIceCandidate(c).catch(function () {}); }); self.pend = [];
        return pc.createAnswer();
      }).then(function (a) { return pc.setLocalDescription(a); })
        .then(function () { self.net.ctl({ type: "answer", to: self.cam, from: self.pid, sdp: { type: pc.localDescription.type, sdp: pc.localDescription.sdp } }); })
        .catch(function () {});
    } else if (o.type === "ice" && o.c) {
      if (this.pc && this.pc.remoteDescription) this.pc.addIceCandidate(o.c).catch(function () {}); else this.pend.push(o.c);
    }
  };
  OvPeer.prototype.part = function (m) {
    var v = new DataView(m.buffer, m.byteOffset, m.byteLength), mid = v.getUint32(0), i = v.getUint32(4), n = v.getUint32(8);
    var e = this.parts[mid] || (this.parts[mid] = { n: n, got: 0, chunks: [] });
    if (!e.chunks[i]) { e.chunks[i] = m.subarray(12); e.got++; }
    if (e.got === e.n) {
      delete this.parts[mid];
      var len = 0; e.chunks.forEach(function (c) { len += c.length; });
      var u = new Uint8Array(len), o = 0; e.chunks.forEach(function (c) { u.set(c, o); o += c.length; });
      var f = root.DrsNet.unpack(u); if (f) this.onMsg(f.h, f.b);
    }
  };

  root.DrsCamPeers = CamPeers; root.DrsOvPeer = OvPeer;
})(this);
