// Offline copy of the Teleprompter app (network first, cache as fallback).
const VERSION = 'tp-1.0.0';
const CORE = ['./', './index.html', './app.js', './present.js', './screen.html', './screen.js', './tp.css', './icon.svg', './manifest.webmanifest',
  '../app.css', '../js/teleprompter.js', '../js/tplink.js', '../js/docx.js', '../js/pdfscript.js', '../js/util.js',
  '../vendor/pdfjs/pdf.min.js', '../vendor/pdfjs/pdf.worker.min.js'];
self.addEventListener('install', e => { e.waitUntil(caches.open(VERSION).then(c => c.addAll(CORE)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('tp-') && k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.startsWith('/.netlify/')) return;
  e.respondWith(fetch(e.request).then(r => { if (r.ok) { const c = r.clone(); caches.open(VERSION).then(ca => ca.put(e.request, c)); } return r; }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});
