// An iPhone (or any phone) as the controller. The game registers with the PeerJS cloud broker under a 4-digit
// code; phone.html (opened from the QR code in Esc > Phone) connects straight to it over WebRTC and sends the
// steering (the phone held sideways like a wheel) and its touch pedals about 60 times a second. No game server.
// The game pings the phone every second and sends back speed and gear for its screen.

const PEERJS = 'https://unpkg.com/peerjs@1.5.4/dist/peerjs.min.js';
const QRLIB = 'https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/qrcode.js';
const PAGES = 'https://5panners.github.io/dirt-buggy/';
const CODE_KEY = 'dirtBuggy.phoneCode', USED_KEY = 'dirtBuggy.phoneUsed';
export const peerIdFor = (code) => `dirt-buggy-2026-${String(code).replace(/\D/g, '').slice(0, 6)}`;
const newCode = () => String(1000 + Math.floor(Math.random() * 9000));
export const PEER_OPTIONS = {
  debug: 1,
  config: { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun1.l.google.com:19302' }, { urls: 'stun:stun.cloudflare.com:3478' }] },
};

const scripts = {};
function loadScript(src) {
  return (scripts[src] ??= new Promise((ok, fail) => {
    const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => { delete scripts[src]; fail(new Error(`could not load ${src}`)); };
    document.head.appendChild(s);
  }));
}

export class PhoneLink {
  constructor() {
    this.code = localStorage.getItem(CODE_KEY) || newCode();
    this.status = 'Off'; this.connected = false; this.device = '';
    this.peer = null; this.conn = null; this.lastData = 0; this.idRetries = 0;
    // what the phone is doing now: steer -1..1 (right +), pedals and buttons held
    this.state = { steer: 0, throttle: 0, brake: 0, handbrake: 0, camera: false, reset: false, menu: false };
    this.onChange = null;                 // status or connection changed (the Phone tab redraws)
    this.onConnect = null;                // (connected, device) for a toast
    this.lockDeg = +(localStorage.getItem('dirtBuggy.phoneLock') || 70);   // phone rotation for full lock
    // a phone was paired before: be ready for it again straight away, so a reload doesn't need the QR code
    if (localStorage.getItem(USED_KEY)) this.start();
    setInterval(() => this._watch(), 1000);
  }

  get url() {
    const local = location.protocol === 'http:' || /^(localhost|127\.|\[::1\])/.test(location.hostname);
    // iOS only gives motion sensors to https pages, so a game running locally sends the phone to the published page
    return new URL(`phone.html#${this.code}`, local ? PAGES : location.href).href;
  }
  /** fresh within the last half second (a phone that stops sending lets go of everything) */
  get live() { return this.connected && performance.now() - this.lastData < 500; }

  setLock(deg) { this.lockDeg = deg; localStorage.setItem('dirtBuggy.phoneLock', deg); this.send({ t: 'lock', deg }); }

  _set(status) { this.status = status; this.onChange?.(); }

  async start() {
    if (this.peer && !this.peer.destroyed) return;
    this._set('Loading…');
    try { await loadScript(PEERJS); } catch { this._set('Could not load PeerJS (offline?)'); return; }
    this._host();
  }

  async qr() {
    await loadScript(QRLIB);
    const q = qrcode(0, 'M'); q.addData(this.url); q.make();       // eslint-disable-line no-undef
    // drawn on a canvas, black on white with the quiet zone, so dark-mode extensions leave it alone
    const n = q.getModuleCount(), quiet = 4, scale = 6, size = (n + quiet * 2) * scale;
    const c = document.createElement('canvas'); c.width = c.height = size;
    const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, size, size); x.fillStyle = '#000';
    for (let r = 0; r < n; r++) for (let k = 0; k < n; k++) if (q.isDark(r, k)) x.fillRect((k + quiet) * scale, (r + quiet) * scale, scale, scale);
    c.setAttribute('role', 'img'); c.setAttribute('aria-label', 'QR code for the phone controller page');
    return c;
  }

  newCode() { this.code = newCode(); this.drop(); try { this.peer?.destroy(); } catch { /* gone */ } this.peer = null; this._host(); }

  _host() {
    localStorage.setItem(CODE_KEY, this.code);
    this._set('Connecting to the broker…');
    const p = (this.peer = new window.Peer(peerIdFor(this.code), PEER_OPTIONS));
    p.on('open', () => { if (this.peer !== p) return; this.idRetries = 0; if (!this.connected) this._set('Waiting for the phone'); });
    p.on('error', (err) => {
      if (this.peer !== p) return;
      if (err.type === 'unavailable-id') {
        // after a reload the broker can hold the old registration for a few seconds: keep the code the phone knows
        if (++this.idRetries <= 8) { this._set(`Code ${this.code} still held by the broker, retrying…`); setTimeout(() => { if (this.peer === p) { p.destroy(); this.peer = null; this._host(); } }, 4000); }
        else { this.idRetries = 0; this.code = newCode(); p.destroy(); this.peer = null; this._host(); }   // really in use: another tab
        return;
      }
      if (err.type === 'peer-unavailable') return;
      const net = ['network', 'server-error', 'socket-error', 'socket-closed', 'disconnected'].includes(err.type);
      this._set(net ? 'Could not reach the connection service (offline?), retrying…' : `Connection problem (${err.type})`);
      if (net) setTimeout(() => { if (this.peer === p) { try { p.destroy(); } catch { /* gone */ } this.peer = null; this._host(); } }, 4000);
    });
    p.on('disconnected', () => { if (this.peer === p && !p.destroyed) try { p.reconnect(); } catch { /* retried by the watchdog */ } });
    p.on('connection', (c) => {
      c.on('open', () => {
        if (this.conn && this.conn !== c) try { this.conn.close(); } catch { /* gone */ }
        this.conn = c; this.connected = true; this.lastData = performance.now();
        localStorage.setItem(USED_KEY, '1');
        this.send({ t: 'lock', deg: this.lockDeg });
        this._set('Phone connected');
        this.onConnect?.(true, this.device);
      });
      c.on('data', (m) => {
        if (!m || typeof m !== 'object' || this.conn !== c) return;
        this.lastData = performance.now();
        if (m.t === 'c') {
          const s = this.state, n = (v) => (Number.isFinite(v) ? Math.max(-1, Math.min(1, v)) : 0);
          s.steer = n(m.s); s.throttle = Math.max(0, n(m.g)); s.brake = Math.max(0, n(m.b)); s.handbrake = m.h ? 1 : 0;
          s.camera = !!m.cam; s.reset = !!m.rst; s.menu = !!m.menu;
        } else if (m.t === 'lockSet' && m.deg >= 20 && m.deg <= 180) { this.lockDeg = m.deg; localStorage.setItem('dirtBuggy.phoneLock', m.deg); this.onChange?.(); }
        else if (m.t === 'hello') { this.device = /iPhone/.test(m.ua) ? 'iPhone' : /Android/.test(m.ua) ? 'Android phone' : 'phone'; this.phoneBuild = m.build; this.onChange?.(); }
      });
      c.on('close', () => { if (this.conn === c) this.drop('Phone disconnected'); });
      c.on('error', () => {});
    });
  }

  drop(status) {
    const was = this.connected;
    try { this.conn?.close(); } catch { /* gone */ }
    this.conn = null; this.connected = false;
    Object.assign(this.state, { steer: 0, throttle: 0, brake: 0, handbrake: 0, camera: false, reset: false, menu: false });
    if (status) this._set(status);
    if (was) this.onConnect?.(false, this.device);
  }

  send(m) { if (this.conn?.open) try { this.conn.send(m); } catch { /* closing */ } }

  /** speed and gear for the phone's screen, a few times a second */
  tell(kmh, gear) {
    const now = performance.now(); if (now - (this._told || 0) < 200) return; this._told = now;
    this.send({ t: 'hud', kmh: Math.round(kmh), gear });
  }

  _watch() {
    if (this.connected) {
      if (performance.now() - this.lastData > 5000) this.drop('Phone stopped sending (locked or closed?)');
      else this.send({ t: 'ping' });
    }
    if (!this.peer || this.idRetries) return;
    if (this.peer.destroyed) { this.peer = null; this._host(); }
    else if (this.peer.disconnected) try { this.peer.reconnect(); } catch { this.peer = null; this._host(); }
  }
}
