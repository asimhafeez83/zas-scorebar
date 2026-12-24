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
  // wait until the phone knows all its addresses (max 3 s), so offer and answer travel as ONE message each: nothing can arrive out of order
  function gathered(pc) {
    return new Promise(function (r) {
      if (pc.iceGatheringState === "complete") return r();
      var t = setTimeout(r, 3000);
      pc.addEventListener("icegatheringstatechange", function () { if (pc.iceGatheringState === "complete") { clearTimeout(t); r(); } });
    });
  }
  function desc(pc) { return { type: pc.localDescription.type, sdp: pc.localDescription.sdp }; }

  // ---------- umpire phone side ----------
  function CamPeers(net, onChange) {
    this.net = net; this.me = "cam_" + id(); this.peers = {}; this.onChange = onChange || function () {}; var self = this;
    setInterval(function () { if (!self.open()) self.hello(); }, 8000);
  }
  CamPeers.prototype.hello = function () { this.net.ctl({ type: "camhello", from: this.me }); };
  CamPeers.prototype.onCtl = function (o) {
    if (o.type === "hello" && o.role === "ov") {
      var p = this.peers[o.pid], age = p ? Date.now() - p.t : 0;
      if (p && p.state === "connecting" && age < 15000) return;
      if (p && p.state === "open" && (age < 12000 || (o.have || []).indexOf(this.me) >= 0)) return;   // overlay confirms it has us
      this.connect(o.pid);
    } else if (o.type === "answer" && o.to === this.me) {
      var q = this.peers[o.from];
      if (q && q.cid === o.cid && q.pc.signalingState === "have-local-offer") q.pc.setRemoteDescription(o.sdp).catch(function () {});
    }
  };
  CamPeers.prototype.connect = function (pid) {
    var self = this, old = this.peers[pid]; if (old) { try { old.pc.close(); } catch (e) {} }
    var pc = new RTCPeerConnection({ iceServers: ICE }), dc = pc.createDataChannel("drs", { ordered: true });
    var p = this.peers[pid] = { pc: pc, dc: dc, cid: id(), state: "connecting", t: Date.now() };
    dc.binaryType = "arraybuffer"; dc.bufferedAmountLowThreshold = 256 * 1024;
    dc.onopen = function () { p.state = "open"; p.t = Date.now(); self.onChange(); setTimeout(function () { route(pc).then(function (r) { p.route = r; self.onChange(); }); }, 1200); };
    dc.onclose = function () { p.state = "closed"; self.onChange(); };
    pc.onconnectionstatechange = function () { if (pc.connectionState === "failed" || pc.connectionState === "closed") { p.state = "closed"; self.onChange(); } };
    pc.createOffer().then(function (of) { return pc.setLocalDescription(of); }).then(function () { return gathered(pc); })
      .then(function () { self.net.ctl({ type: "offer", to: pid, from: self.me, cid: p.cid, sdp: desc(pc) }); })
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

  // ---------- overlay side: one link per umpire phone (one at each end) ----------
  function OvPeer(net, onMsg, onState) {
    this.net = net; this.pid = "ov_" + id(); this.onMsg = onMsg; this.onState = onState || function () {}; this.pcs = {}; this.parts = {};
    var self = this, n = 0; setInterval(function () { n++; if (!self.have().length || n % 3 === 0) self.hello(); }, 6000);
  }
  OvPeer.prototype.have = function () { var p = this.pcs; return Object.keys(p).filter(function (k) { return p[k].open; }); };
  OvPeer.prototype.hello = function () { this.net.ctl({ type: "hello", role: "ov", pid: this.pid, have: this.have() }); };
  OvPeer.prototype.onCtl = function (o) {
    var self = this;
    if (o.type === "camhello") return this.hello();
    if (o.type !== "offer" || o.to !== this.pid) return;
    var old = this.pcs[o.from]; if (old) { try { old.pc.close(); } catch (e) {} }
    var pc = new RTCPeerConnection({ iceServers: ICE }), e = this.pcs[o.from] = { pc: pc, open: false };
    var say = function (s) { self.onState(self.have().length ? "open" : s); }; say("connecting");
    pc.onconnectionstatechange = function () { if (self.pcs[o.from] === e && (pc.connectionState === "failed" || pc.connectionState === "closed")) { e.open = false; say("failed"); } };
    pc.ondatachannel = function (ev) {
      var dc = ev.channel; dc.binaryType = "arraybuffer"; var up = function () { e.open = true; say("open"); };
      dc.onopen = up; if (dc.readyState === "open") up();
      dc.onclose = function () { e.open = false; say("closed"); };
      dc.onmessage = function (m) { self.part(new Uint8Array(m.data)); };
    };
    pc.setRemoteDescription(o.sdp).then(function () { return pc.createAnswer(); }).then(function (a) { return pc.setLocalDescription(a); }).then(function () { return gathered(pc); })
      .then(function () { self.net.ctl({ type: "answer", to: o.from, from: self.pid, cid: o.cid, sdp: desc(pc) }); })
      .catch(function (x) { say("failed"); });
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
