// Direct link between Relatório de Set and the Teleprompter app (WebRTC data channel).
// Pairing goes through a tiny Netlify function once (6-digit code); after that, data flows browser-to-browser
// over the local network / hotspot and keeps working if the internet drops.
// The Relatório calls its own site; the teleprompter file (opened from disk) calls the full address.
export const SIGNAL_URL = 'https://relatorio-set-mooverama.netlify.app/.netlify/functions/tp-signal';
let SIGNAL = location.protocol === 'file:' ? SIGNAL_URL : '/.netlify/functions/tp-signal';
export const setSignalUrl = u => { SIGNAL = u; };
const ICE = [{ urls: 'stun:stun.l.google.com:19302' }];
const CHUNK = 15000;

const sleep = ms => new Promise(r => setTimeout(r, ms));
async function sig(method, code, slot, body) {
  const r = await fetch(`${SIGNAL}?code=${code}&slot=${slot}`, { method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined, cache: 'no-store' });
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || `Pareamento indisponível (${r.status}).`);
  return r.json();
}
function gathered(pc, ms = 3000) {
  if (pc.iceGatheringState === 'complete') return Promise.resolve();
  return new Promise(res => { const t = setTimeout(res, ms); pc.addEventListener('icegatheringstatechange', () => { if (pc.iceGatheringState === 'complete') { clearTimeout(t); res(); } }); });
}
/* ---------- compact offer/answer for QR codes (no server): only what WebRTC needs, rebuilt into an SDP on the other side ---------- */
const b64 = hex => btoa(String.fromCharCode(...hex.split(':').map(h => parseInt(h, 16)))).replace(/=+$/, '');
const unb64 = s => [...atob(s)].map(c => c.charCodeAt(0).toString(16).toUpperCase().padStart(2, '0')).join(':');
export function packSdp(desc) {
  const sdp = desc.sdp, g = re => (sdp.match(re) || [])[1] || '';
  const fp = g(/a=fingerprint:sha-256 ([0-9A-F:]+)/i);
  const cands = [...sdp.matchAll(/a=candidate:\S+ 1 udp \d+ (\S+) (\d+) typ (host|srflx)/gi)].map(m => `${m[3] === 'host' ? 'h' : 's'},${m[1]},${m[2]}`);
  const uniq = [...new Set(cands)].slice(0, 6);
  return ['TP1', desc.type === 'offer' ? 'o' : 'a', g(/a=ice-ufrag:(\S+)/), g(/a=ice-pwd:(\S+)/), b64(fp), g(/a=setup:(\S+)/), uniq.join(';')].join('|');
}
export function unpackSdp(str) {
  const p = String(str || '').trim().split('|');
  if (p[0] !== 'TP1' || p.length < 7) throw new Error('Este QR code não é do Teleprompter.');
  const [, t, ufrag, pwd, fp, setup, cs] = p;
  const lines = ['v=0', `o=- ${Date.now()} 2 IN IP4 127.0.0.1`, 's=-', 't=0 0', 'a=group:BUNDLE 0', 'a=msid-semantic: WMS', 'm=application 9 UDP/DTLS/SCTP webrtc-datachannel', 'c=IN IP4 0.0.0.0',
    `a=ice-ufrag:${ufrag}`, `a=ice-pwd:${pwd}`, 'a=ice-options:trickle', `a=fingerprint:sha-256 ${unb64(fp)}`, `a=setup:${setup}`, 'a=mid:0', 'a=sctp-port:5000', 'a=max-message-size:262144'];
  cs.split(';').filter(Boolean).forEach((c, i) => { const [k, addr, port] = c.split(','); lines.push(`a=candidate:${i + 1} 1 udp ${k === 'h' ? 2122260223 - i : 1686052607 - i} ${addr} ${port} typ ${k === 'h' ? 'host' : 'srflx raddr 0.0.0.0 rport 0'} generation 0`); });
  lines.push('a=end-of-candidates');
  return { type: t === 'o' ? 'offer' : 'answer', sdp: lines.join('\r\n') + '\r\n' };
}
export const newCode = () => String(Math.floor(100000 + Math.random() * 900000));

/**
 * role 'host' (teleprompter: shows the code, waits) or 'guest' (Relatório: types the code, calls).
 * events: onStatus(status, detail) with status 'off'|'waiting'|'connecting'|'connected'|'error'; onMessage(msg)
 */
export class TpLink {
  constructor(role, { onStatus = () => {}, onMessage = () => {} } = {}) {
    this.role = role; this.onStatus = onStatus; this.onMessage = onMessage;
    this.pc = null; this.dc = null; this.code = ''; this.on = false; this.status = 'off'; this.parts = new Map(); this.lastSeen = 0; this.gen = 0;
  }
  set(status, detail = '') { this.status = status; this.onStatus(status, detail); }
  get connected() { return this.dc?.readyState === 'open'; }
  start(code) { this.stop(true); this.manual = false; this.code = code; this.on = true; const g = ++this.gen; (this.role === 'host' ? this.hostLoop(g) : this.guestLoop(g)); }
  stop(quiet) { 
    this.on = false; this.gen++; clearInterval(this.hb);
    try { this.dc?.close(); } catch {} try { this.pc?.close(); } catch {}
    this.dc = null; this.pc = null; if (!quiet) this.set('off');
  }
  send(msg) {
    if (!this.connected) return false;
    const s = JSON.stringify(msg);
    if (s.length <= CHUNK) this.dc.send(s);
    else { const id = Math.random().toString(36).slice(2), n = Math.ceil(s.length / CHUNK); for (let i = 0; i < n; i++) this.dc.send(JSON.stringify({ _c: id, i, n, p: s.slice(i * CHUNK, (i + 1) * CHUNK) })); }
    return true;
  }
  wire(dc, g) {
    this.dc = dc;
    const mine = () => dc === this.dc && g === this.gen;
    dc.onopen = () => { if (!mine() || dc._opened) return; dc._opened = true; this.lastSeen = Date.now(); this.set('connected'); this.hb = setInterval(() => { try { dc.send('{"_p":1}'); } catch {} if (Date.now() - this.lastSeen > 15000) dc.close(); }, 4000); };
    dc.onclose = () => { if (!mine()) return; clearInterval(this.hb); if (!this.on) return; if (this.manual) { this.on = false; this.set('off', 'Conexão perdida. Gere o QR code de novo para reconectar.'); return; } this.set(this.role === 'host' ? 'waiting' : 'connecting', 'Conexão perdida. Reconectando…'); try { this.pc?.close(); } catch {} const ng = ++this.gen; setTimeout(() => this.on && ng === this.gen && (this.role === 'host' ? this.hostLoop(ng) : this.guestLoop(ng)), 1500); };
    if (dc.readyState === 'open') setTimeout(() => dc.onopen?.(), 0); // answerer may get it already open
    dc.onmessage = e => {
      this.lastSeen = Date.now(); let m; try { m = JSON.parse(e.data); } catch { return; }
      if (m._p) return;
      if (m._c) { const a = this.parts.get(m._c) || []; a[m.i] = m.p; this.parts.set(m._c, a); if (a.filter(x => x !== undefined).length === m.n) { this.parts.delete(m._c); try { this.onMessage(JSON.parse(a.join(''))); } catch {} } return; }
      this.onMessage(m);
    };
  }
  // QR pairing, step 1 (teleprompter): make an offer to show as a QR code
  async makeOffer() {
    this.stop(true); this.on = true; this.manual = true; const g = ++this.gen;
    const pc = new RTCPeerConnection({ iceServers: [] }); this.pc = pc;
    this.wire(pc.createDataChannel('tp', { ordered: true }), g);
    await pc.setLocalDescription(await pc.createOffer()); await gathered(pc, 2500);
    this.set('waiting', 'qr'); return packSdp(pc.localDescription);
  }
  // QR pairing, step 2 (Relatório): read the offer, return the answer to show as a QR code
  async answerOffer(str) {
    const offer = unpackSdp(str); if (offer.type !== 'offer') throw new Error('Leia o QR code mostrado no teleprompter.');
    this.stop(true); this.on = true; this.manual = true; const g = ++this.gen;
    const pc = new RTCPeerConnection({ iceServers: [] }); this.pc = pc;
    pc.ondatachannel = e => this.wire(e.channel, g);
    await pc.setRemoteDescription(offer); await pc.setLocalDescription(await pc.createAnswer()); await gathered(pc, 2500);
    this.set('connecting', 'qr'); return packSdp(pc.localDescription);
  }
  // QR pairing, step 3 (teleprompter): read the answer
  async acceptAnswer(str) {
    const ans = unpackSdp(str); if (ans.type !== 'answer') throw new Error('Leia o QR code mostrado no Relatório (a resposta).');
    if (!this.pc) throw new Error('Gere o QR code de novo.');
    this.set('connecting', 'qr'); await this.pc.setRemoteDescription(ans);
  }
  // teleprompter: wait for an offer under the code, answer it
  async hostLoop(g) {
    this.set('waiting'); let handled = 0, started = Date.now(), failures = 0;
    while (this.on && g === this.gen) {
      try {
        const r = await sig('GET', this.code, 'offer'); failures = 0;
        if (g !== this.gen) return;
        if (r.data && r.at > handled && r.data.sdp) {
          handled = r.at; this.set('connecting');
          const pc = new RTCPeerConnection({ iceServers: ICE }); this.pc = pc;
          pc.ondatachannel = e => this.wire(e.channel, g);
          await pc.setRemoteDescription(r.data.sdp);
          await pc.setLocalDescription(await pc.createAnswer()); await gathered(pc);
          await sig('POST', this.code, 'answer', { nonce: r.data.nonce, sdp: pc.localDescription });
          for (let i = 0; i < 40 && g === this.gen && !this.connected; i++) await sleep(250);
          if (this.connected) { sig('DELETE', this.code, 'offer').catch(() => {}); return; }
          try { pc.close(); } catch {} this.set('waiting', 'Não conectou. Os dois aparelhos estão na mesma rede?');
        }
      } catch (e) { failures++; this.set('waiting', failures > 1 ? 'Sem internet para parear. Conecte os dois na mesma rede com internet (o hotspot do celular serve).' : ''); }
      await sleep(Date.now() - started < 10 * 60e3 ? 2500 : 8000);
    }
  }
  // Relatório: send an offer under the code, wait for the answer; retries while on
  async guestLoop(g) {
    while (this.on && g === this.gen) {
      this.set('connecting');
      try {
        const pc = new RTCPeerConnection({ iceServers: ICE }); this.pc = pc;
        this.wire(pc.createDataChannel('tp', { ordered: true }), g);
        await pc.setLocalDescription(await pc.createOffer()); await gathered(pc);
        const nonce = Math.random().toString(36).slice(2);
        await sig('POST', this.code, 'offer', { nonce, sdp: pc.localDescription });
        let ans = null;
        for (let i = 0; i < 30 && g === this.gen && !ans; i++) { await sleep(1000); const r = await sig('GET', this.code, 'answer'); if (r.data?.nonce === nonce) ans = r.data; }
        if (g !== this.gen) return;
        if (ans) {
          await pc.setRemoteDescription(ans.sdp);
          for (let i = 0; i < 40 && g === this.gen && !this.connected; i++) await sleep(250);
          if (this.connected) { sig('DELETE', this.code, 'answer').catch(() => {}); return; }
          this.set('connecting', 'O teleprompter respondeu, mas a conexão direta falhou. Os dois estão na mesma rede?');
        } else this.set('connecting', 'O teleprompter não respondeu. Confira o código e se o app TP está aberto.');
        try { pc.close(); } catch {}
      } catch (e) { if (g !== this.gen) return; this.set('connecting', e.message || 'Sem internet para parear.'); }
      await sleep(5000);
    }
  }
}
