// Shows the prompter: on the second monitor (own window, this one becomes the remote) or full screen here.
import { openPrompter, tpPrefs } from '../site/js/teleprompter.js';
import { esc, toast } from '../site/js/util.js';

const $ = s => document.querySelector(s);
const W = { win: null, pending: null, st: null, title: '', watch: 0, local: null, onEnd: null };
const send = msg => { try { W.win?.postMessage({ rdsTp: 1, ...msg }, '*'); } catch {} }; // a file opened from disk has no origin to name

/** Returns a controller: { update(blocks), jumpKey(key), isOpen(), isPlaying(), close() } */
export async function present(blocks, { title = '', start = 0, onEnd = null } = {}) {
  closeAll(); W.onEnd = onEnd;
  if (tpPrefs().second && await openOnSecondScreen(blocks, title, start)) return ctl;
  W.local = openPrompter(blocks, { title, start, onClose: () => { W.local = null; W.onEnd?.(); } });
  return ctl;
}
const ctl = {
  update(blocks) { if (W.local) W.local.update(blocks); else if (W.win) { send({ type: 'update', blocks }); if (W.pending) W.pending.blocks = blocks; } },
  jumpKey(key) { if (W.local) W.local.jumpKey(key); else if (W.win) send({ type: 'jumpKey', key }); },
  isOpen: () => !!(W.local || (W.win && !W.win.closed)),
  isPlaying: () => W.local ? W.local.isPlaying() : !!W.st?.playing,
  close: () => closeAll(),
};
export const presenter = ctl;

function closeAll() {
  try { W.local?.close(); } catch {} W.local = null;
  if (W.win && !W.win.closed) { send({ type: 'close' }); try { W.win.close(); } catch {} }
  closeRemote();
}

async function openOnSecondScreen(blocks, title, start) {
  if (window.screen.isExtended === false || !('getScreenDetails' in window)) return false;
  let sd; try { sd = await window.getScreenDetails(); } catch { toast('Para abrir no segundo monitor, permita "Gerenciar janelas" para este site (ícone ao lado do endereço).', 6000); return false; }
  const others = sd.screens.filter(x => x !== sd.currentScreen); if (!others.length) return false;
  const tgt = others.find(x => !x.isInternal) || others[0];
  const feat = `popup=1,left=${tgt.availLeft},top=${tgt.availTop},width=${tgt.availWidth},height=${tgt.availHeight}`;
  const w = window.open(location.href.split('#')[0] + '#screen', 'rds-teleprompter', feat);
  if (!w) { toast('O navegador bloqueou a janela do teleprompter. Clique de novo em Apresentar ou permita pop-ups deste site.', 6000); return true; }
  try { w.moveTo(tgt.availLeft, tgt.availTop); w.resizeTo(tgt.availWidth, tgt.availHeight); } catch {}
  W.win = w; W.title = title; W.st = null; W.pending = { type: 'open', blocks, title, start };
  send(W.pending); // a window left open from before gets the new text right away
  showRemote(tgt.label || 'segundo monitor');
  clearInterval(W.watch); W.watch = setInterval(() => { if (!W.win || W.win.closed) { closeRemote(); } }, 800);
  return true;
}
window.addEventListener('message', e => {
  if (!e.data?.rdsTp || !W.win || e.source !== W.win) return;
  const d = e.data;
  if (d.type === 'ready' && W.pending) send(W.pending);
  else if (d.type === 'state') { W.st = d.st; paintRemote(); }
  else if (d.type === 'closed') setTimeout(() => { if (!W.win || W.win.closed) closeRemote(); }, 300);
});

function showRemote(screenName) {
  $('#tpRemote')?.remove();
  const el = document.createElement('div'); el.id = 'tpRemote'; el.className = 'tpr';
  el.innerHTML = `<div class="tpr-box"><div class="row"><div><div class="eyebrow">Teleprompter no ${esc(screenName)}</div><div class="tpr-t">${esc(W.title)}</div></div><span class="spacer"></span><button class="btn sm" data-tp="here">Trazer para esta tela</button><button class="btn sm danger" data-tp="close">Fechar</button></div>
    <div class="tpr-full" hidden>Clique uma vez na tela do monitor para ficar em tela cheia.</div>
    <div class="tpr-scene"><span class="tpr-cur">—</span><div class="tpr-prog"><i></i></div></div>
    <div class="tpr-ctl"><button class="btn" data-tp="restart" aria-label="Voltar ao início">⟲</button><button class="btn" data-tp="prev">◀ Cena</button><button class="btn primary tpr-play" data-tp="play">Iniciar</button><button class="btn" data-tp="next">Cena ▶</button></div>
    <div class="tpr-ctl"><span class="tpr-grp">Velocidade <button class="btn sm" data-tp="slow">−</button><b class="tpr-speed mono"></b><button class="btn sm" data-tp="fast">+</button></span><span class="tpr-grp">Fonte <button class="btn sm" data-tp="small">A−</button><b class="tpr-size mono"></b><button class="btn sm" data-tp="large">A+</button></span><button class="btn sm tpr-mir" data-tp="mirrorH">Espelhar ⇋</button><button class="btn sm tpr-rot" data-tp="rotate">Girar ⟳</button></div>
    <div class="tpr-list"></div>
    <div class="muted" style="font-size:12.5px">Atalhos neste computador: Espaço inicia/pausa · ↑ ↓ velocidade · ← → cena · + − fonte · M espelho · R gira. Pedal ou controle Bluetooth funciona nas duas janelas. Os ajustes de texto continuam valendo enquanto o texto roda.</div></div>`;
  document.body.appendChild(el);
  el.addEventListener('click', e => {
    const b = e.target.closest('[data-tp]'); const j = e.target.closest('[data-jump]');
    if (j) return send({ type: 'jump', i: +j.dataset.jump });
    if (!b) return; const k = b.dataset.tp;
    if (k === 'close') { closeAll(); W.onEnd?.(); }
    else if (k === 'here') { const pd = W.pending, cur = W.st?.cur || 0; if (W.win && !W.win.closed) { send({ type: 'close' }); try { W.win.close(); } catch {} } closeRemote(); if (pd) W.local = openPrompter(pd.blocks, { title: pd.title, start: cur, onClose: () => { W.local = null; W.onEnd?.(); } }); }
    else send({ type: 'act', k });
  });
  paintRemote();
}
function paintRemote() {
  const el = $('#tpRemote'); if (!el) return; const st = W.st;
  if (!st) { el.querySelector('.tpr-cur').textContent = 'Abrindo a janela no monitor…'; return; }
  el.querySelector('.tpr-cur').textContent = st.labels[st.cur] ? `${st.labels[st.cur]} · ${st.cur + 1} de ${st.n}` : '—';
  el.querySelector('.tpr-prog i').style.width = Math.round(st.pct * 100) + '%';
  el.querySelector('.tpr-play').textContent = st.playing ? 'Pausar' : 'Iniciar';
  el.querySelector('.tpr-speed').textContent = st.speed.toFixed(1).replace('.', ',');
  el.querySelector('.tpr-size').textContent = st.size;
  el.querySelector('.tpr-mir').classList.toggle('primary', st.mirrorH);
  el.querySelector('.tpr-rot').textContent = 'Girar ⟳' + (st.rot ? ` ${st.rot}°` : ''); el.querySelector('.tpr-rot').classList.toggle('primary', !!st.rot);
  el.querySelector('.tpr-full').hidden = st.full;
  const list = el.querySelector('.tpr-list');
  const sig = st.labels.join('|'); if (list.dataset.sig !== sig) { list.dataset.sig = sig; list.innerHTML = st.labels.map((l, i) => `<button class="chip" data-jump="${i}">${esc(l)}</button>`).join(''); }
  [...list.children].forEach((c, i) => c.setAttribute('aria-pressed', i === st.cur ? 'true' : 'false'));
}
function closeRemote() { clearInterval(W.watch); W.win = null; W.st = null; $('#tpRemote')?.remove(); }
document.addEventListener('keydown', e => {
  if (!$('#tpRemote') || e.target.closest?.('input, textarea, select')) return;
  const m = { ' ': 'play', Enter: 'play', ArrowUp: 'fast', ArrowDown: 'slow', ArrowRight: 'next', PageDown: 'next', ArrowLeft: 'prev', PageUp: 'prev', '+': 'large', '=': 'large', '-': 'small', m: 'mirrorH', M: 'mirrorH', r: 'rotate', R: 'rotate', Home: 'restart' }[e.key];
  if (m) { e.preventDefault(); e.stopPropagation(); send({ type: 'act', k: m }); }
}, true);
