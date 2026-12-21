// QR codes for pairing without internet: draw (qrcode-generator, MIT) and read with the camera (jsQR, Apache 2.0).
import qrcode from '../vendor/qrcode/qrcode.mjs';

export function qrSvg(text) {
  const q = qrcode(0, 'L'); q.addData(text, 'Byte'); q.make();
  const n = q.getModuleCount(), m = 2; let d = '';
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) d += `M${c + m} ${r + m}h1v1h-1z`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n + 2 * m} ${n + 2 * m}" shape-rendering="crispEdges" role="img" aria-label="QR code"><rect width="100%" height="100%" fill="#fff"/><path d="${d}" fill="#000"/></svg>`;
}

let jsqrP = null;
function loadJsQR() {
  if (window.jsQR) return Promise.resolve(window.jsQR);
  if (jsqrP) return jsqrP;
  jsqrP = new Promise((res, rej) => {
    const s = document.createElement('script'); s.src = new URL('../vendor/jsqr/jsQR.js', import.meta.url).href;
    s.onload = () => res(window.jsQR); s.onerror = () => { jsqrP = null; rej(new Error('Não foi possível carregar o leitor de QR code.')); };
    document.head.appendChild(s);
  });
  return jsqrP;
}

/** Reads QR codes from the camera into a <video>. onText(text) is called until it returns true. Returns stop(). */
export async function scanQR(video, onText, { facing = 'environment' } = {}) {
  const jsQR = await loadJsQR();
  let stream;
  try { stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: facing, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false }); }
  catch (e) { throw new Error(e?.name === 'NotAllowedError' ? 'Permita o uso da câmera para ler o QR code.' : 'Não foi possível abrir a câmera.'); }
  video.srcObject = stream; video.setAttribute('playsinline', ''); video.muted = true; await video.play().catch(() => {});
  const cv = document.createElement('canvas'), ctx = cv.getContext('2d', { willReadFrequently: true });
  let on = true, t = 0;
  const stop = () => { on = false; clearTimeout(t); stream.getTracks().forEach(x => x.stop()); video.srcObject = null; };
  const tick = () => {
    if (!on) return;
    const w = video.videoWidth, h = video.videoHeight;
    if (w && h) {
      const sc = Math.min(1, 960 / Math.max(w, h)); cv.width = Math.round(w * sc); cv.height = Math.round(h * sc);
      ctx.drawImage(video, 0, 0, cv.width, cv.height);
      const img = ctx.getImageData(0, 0, cv.width, cv.height);
      const r = jsQR(img.data, cv.width, cv.height, { inversionAttempts: 'attemptBoth' });
      if (r?.data) { let done = false; try { done = onText(r.data); } catch {} if (done) return stop(); }
    }
    t = setTimeout(tick, 120);
  };
  tick();
  return stop;
}
