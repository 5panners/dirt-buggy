// The backup way for the phone to find the game, used when the PeerJS broker can't be reached (it locks out a network
// that reconnects too often). The game listens on two free public MQTT brokers; the phone posts a WebRTC offer to the
// game's code there, the game posts its answer back, and from then on the phone and the game talk directly over a
// WebRTC data channel, exactly as with PeerJS. The brokers only carry those two messages.
// Both games' connections look like PeerJS DataConnections (on open / data / close, send, close, open), so the rest of
// the code doesn't care which way they met.

const MQTT = 'https://unpkg.com/mqtt@5.10.1/dist/mqtt.min.js';
export const BROKERS = ['wss://broker.emqx.io:8084/mqtt', 'wss://broker.hivemq.com:8884/mqtt'];
const ICE = { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun1.l.google.com:19302' }, { urls: 'stun:stun.cloudflare.com:3478' }] };
const topic = (code, rest) => `dirt-buggy-2026/${String(code).replace(/\D/g, '').slice(0, 6)}/${rest}`;

let mqttLoad = null;
function loadMqtt() {
  if (window.mqtt) return Promise.resolve(window.mqtt);
  return (mqttLoad ??= new Promise((ok, fail) => {
    const s = document.createElement('script'); s.src = MQTT;
    s.onload = () => ok(window.mqtt); s.onerror = () => { mqttLoad = null; fail(new Error('could not load the MQTT library')); };
    document.head.appendChild(s);
  }));
}

/** one broker connection; resolves once connected, rejects after `ms` */
async function brokerClient(url, ms = 6000) {
  const mqtt = await loadMqtt();
  return new Promise((ok, fail) => {
    const c = mqtt.connect(url, { clientId: `db-${Math.random().toString(36).slice(2, 12)}`, clean: true, connectTimeout: ms, reconnectPeriod: 0, keepalive: 30 });
    const t = setTimeout(() => { c.end(true); fail(new Error(`${url} timed out`)); }, ms);
    c.once('connect', () => { clearTimeout(t); ok(c); });
    c.once('error', (e) => { clearTimeout(t); c.end(true); fail(e); });
  });
}

/** all of the offer or answer, once ICE gathering has finished (or after 2.5 s with what it has) */
function gathered(pc) {
  return new Promise((ok) => {
    if (pc.iceGatheringState === 'complete') { ok(); return; }
    const t = setTimeout(ok, 2500);
    pc.addEventListener('icegatheringstatechange', () => { if (pc.iceGatheringState === 'complete') { clearTimeout(t); ok(); } });
  });
}

/** a WebRTC data channel dressed as a PeerJS DataConnection (JSON messages) */
class ChannelConn {
  constructor(pc, dc) {
    this.pc = pc; this.dc = dc; this.h = {}; this.backup = true;
    dc.onopen = () => this._emit('open');
    dc.onmessage = (e) => { let m; try { m = JSON.parse(e.data); } catch { return; } this._emit('data', m); };
    dc.onclose = () => this._emit('close');
    dc.onerror = () => this._emit('error', new Error('data channel error'));
    pc.addEventListener('iceconnectionstatechange', () => { this._emit('iceStateChanged', pc.iceConnectionState); if (pc.iceConnectionState === 'failed' || pc.iceConnectionState === 'closed') this._emit('close'); });
  }
  get open() { return this.dc.readyState === 'open'; }
  get peerConnection() { return this.pc; }
  on(ev, fn) { (this.h[ev] ||= []).push(fn); if (ev === 'open' && this.open && !this._opened) setTimeout(() => this._emit('open')); return this; }
  _emit(ev, ...a) {
    if (ev === 'open' || ev === 'close') { if (this[`_${ev}ed`]) return; this[`_${ev}ed`] = true; }   // each happens once
    (this.h[ev] || []).forEach((f) => f(...a));
  }
  send(m) { if (this.open) this.dc.send(JSON.stringify(m)); }
  close() { try { this.dc.close(); } catch { /* gone */ } try { this.pc.close(); } catch { /* gone */ } this._emit('close'); }
}

/**
 * The game: listen for phones on every broker that answers. onConnection(conn) gets each new phone link (before it
 * opens); onStatus(n) says how many brokers are listening. Returns { close() }.
 */
export function hostBackup(code, onConnection, onStatus) {
  const clients = [];
  let closed = false;
  const seen = new Set();
  const listen = async (url) => {
    let c;
    try { c = await brokerClient(url); } catch { if (!closed) setTimeout(() => listen(url), 30000); return; }
    if (closed) { c.end(true); return; }
    clients.push(c); onStatus?.(clients.length);
    c.subscribe(topic(code, 'offer'));
    c.on('message', async (_t, buf) => {
      let m; try { m = JSON.parse(buf.toString()); } catch { return; }
      if (!m?.sid || !m.sdp || seen.has(m.sid)) return;      // the phone posts on both brokers: answer it once
      seen.add(m.sid);
      const pc = new RTCPeerConnection(ICE);
      pc.ondatachannel = (e) => onConnection(new ChannelConn(pc, e.channel));
      try {
        await pc.setRemoteDescription({ type: 'offer', sdp: m.sdp });
        await pc.setLocalDescription(await pc.createAnswer());
        await gathered(pc);
        const answer = JSON.stringify({ sdp: pc.localDescription.sdp });
        for (const k of clients) if (k.connected) k.publish(topic(code, `answer/${m.sid}`), answer);
      } catch { pc.close(); }
    });
    c.on('close', () => {                                      // dropped: come back in a while
      const i = clients.indexOf(c); if (i >= 0) clients.splice(i, 1);
      onStatus?.(clients.length);
      if (!closed) setTimeout(() => listen(url), 15000);
    });
  };
  BROKERS.forEach(listen);
  return { close() { closed = true; for (const c of clients) c.end(true); clients.length = 0; } };
}

/** The phone: reach the game with this code through the brokers. Resolves with a connection once its offer is answered. */
export async function joinBackup(code, ms = 15000) {
  const sid = Math.random().toString(36).slice(2, 12);
  const settled = await Promise.allSettled(BROKERS.map((u) => brokerClient(u)));
  const clients = settled.filter((r) => r.status === 'fulfilled').map((r) => r.value);
  if (!clients.length) throw new Error('Could not reach the backup connection service either.');
  const done = () => clients.forEach((c) => c.end(true));
  const pc = new RTCPeerConnection(ICE);
  const dc = pc.createDataChannel('c', { ordered: false, maxRetransmits: 0 });
  const conn = new ChannelConn(pc, dc);
  try {
    const answered = new Promise((ok, fail) => {
      const t = setTimeout(() => fail(new Error(`No game answered on code ${code}. Check the code (Esc > Phone in the game).`)), ms);
      for (const c of clients) {
        c.subscribe(topic(code, `answer/${sid}`));
        c.on('message', (_t, buf) => { try { const m = JSON.parse(buf.toString()); if (m?.sdp) { clearTimeout(t); ok(m.sdp); } } catch { /* not ours */ } });
      }
    });
    await pc.setLocalDescription(await pc.createOffer());
    await gathered(pc);
    const offer = JSON.stringify({ sid, sdp: pc.localDescription.sdp });
    for (const c of clients) c.publish(topic(code, 'offer'), offer);
    await pc.setRemoteDescription({ type: 'answer', sdp: await answered });
    return conn;
  } catch (err) { conn.close(); throw err; }
  finally { setTimeout(done, 1000); }
}
