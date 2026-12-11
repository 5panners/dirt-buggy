// An iPhone (or any phone) as the controller. The game registers with the PeerJS cloud broker under a 4-digit
// code; phone.html (opened from the QR code in Esc > Phone) connects straight to it over WebRTC and sends the
// steering (the phone held sideways like a wheel) and its touch pedals about 60 times a second. No game server.
// The game pings the phone every second and sends back speed and gear for its screen.

import { hostBackup } from './backup.js';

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
    this.peerStatus = 'Off'; this.peerOk = false; this.backupN = 0; this.connected = false; this.device = '';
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

  /** what the Phone tab shows: PeerJS's state, unless the backup is listening when PeerJS can't */
  get status() {
    if (this.connected) return `Phone connected${this.conn?.backup ? ' (backup service)' : ''}`;
    if (this.peerOk) return 'Waiting for the phone';
    if (this.backupN) return 'Waiting for the phone (on the backup service: PeerJS is unreachable)';
    return this.peerStatus;
  }
  _set(status) { this.peerStatus = status; this.onChange?.(); }

  async start() {
    if (this.started) return;
    this.started = true;
    this._backup();
    this._set('Loading…');
    try { await loadScript(PEERJS); } catch { this._set('Could not load PeerJS (offline?)'); return; }
    this._host();
  }

  // the backup: listen for the phone's offer on public MQTT brokers too, for whenever PeerJS can't be reached
  _backup() {
    if (this.backupCode === this.code) return;
    this.backupHost?.close(); this.backupN = 0;
    this.backupCode = this.code;
    this.backupHost = hostBackup(this.code, (c) => this._adopt(c), (n) => { this.backupN = n; this.onChange?.(); });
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

  newCode() { clearTimeout(this._retryTimer); this._retryTimer = 0; this.code = newCode(); this.drop(); try { this.peer?.destroy(); } catch { /* gone */ } this.peer = null; if (window.Peer) this._host(); else this._backup(); }

  _host() {
    localStorage.setItem(CODE_KEY, this.code);
    this._backup();                                       // (the code may have changed)
    this.peerOk = false;
    this._set('Connecting to the broker…');
    const p = (this.peer = new window.Peer(peerIdFor(this.code), PEER_OPTIONS));
    p.on('open', () => { if (this.peer !== p) return; this.idRetries = 0; this.fails = 0; this.peerOk = true; this._set('Waiting for the phone'); });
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
      if (!net) { this._set(`Connection problem (${err.type})`); return; }
      this._retry(p);
    });
    // the broker link dropped after working (the phone link itself carries on): register again, gently
    p.on('disconnected', () => { if (this.peer === p && !p.destroyed) { this.peerOk = false; this._retry(p); } });
    p.on('connection', (c) => this._adopt(c));
  }

  /** a phone link from either service; it replaces the current one once it has actually opened */
  _adopt(c) {
    {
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
    }
  }

  /**
   * Try the broker again after a wait that doubles each time (4 s up to 2 min). The free PeerJS broker locks out a
   * network that reconnects too often (HTTP 429 for up to an hour), so it must never be hammered.
   */
  _retry(p) {
    if (this.peer !== p || this._retryTimer) return;
    const wait = Math.min(120, 4 * 2 ** (this.fails = (this.fails || 0) + 1) / 2);
    this._set(this.fails >= 3 ? `Can't reach the connection service: it may be limiting this network for a while. Trying again in ${Math.round(wait)} s…` : `Could not reach the connection service, trying again in ${Math.round(wait)} s…`);
    this._retryTimer = setTimeout(() => {
      this._retryTimer = 0;
      if (this.peer !== p) return;
      try { p.destroy(); } catch { /* gone */ }
      this.peer = null; this._host();
    }, wait * 1000);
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
    if (!this.peer || this.idRetries || this._retryTimer) return;
    if (this.peer.destroyed || this.peer.disconnected) this._retry(this.peer);
  }
}
