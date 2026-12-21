// Teleprompter: full-screen scroller for the script's TEXTO, with mirror modes for beam-splitter glass.
import { esc } from './util.js';

const KEY = 'rds-tp';
const DEF = { rot: 0, second: true, speed: 3, size: 64, width: 82, mirrorH: true, mirrorV: false, labels: true, line: true, countdown: true, hideParen: false, align: 'left', upper: false };
const load = () => { try { return { ...DEF, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch { return { ...DEF }; } };
const keep = o => { try { localStorage.setItem(KEY, JSON.stringify(o)); } catch {} };

const ICON = {
  play: '<svg viewBox="0 0 24 24"><path d="M7 4l13 8-13 8z" fill="currentColor" stroke="none"/></svg>',
  pause: '<svg viewBox="0 0 24 24"><path d="M7 4h4v16H7zM14 4h4v16h-4z" fill="currentColor" stroke="none"/></svg>',
  x: '<svg viewBox="0 0 24 24"><path d="M5 5l14 14M19 5L5 19"/></svg>',
  prev: '<svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg>',
  next: '<svg viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg>',
  restart: '<svg viewBox="0 0 24 24"><path d="M4 12a8 8 0 1 0 2.4-5.7M4 4v5h5"/></svg>',
  full: '<svg viewBox="0 0 24 24"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg>',
  gear: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1"/></svg>',
};

const CSS = `
.tp{position:fixed;inset:0;z-index:9999;background:#000;color:#fff;overflow:hidden;font-family:var(--f-body,system-ui,sans-serif);user-select:none;-webkit-user-select:none;touch-action:none}
.tp svg{width:22px;height:22px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
.tp-stage{position:absolute;left:50%;top:50%;overflow:hidden}
.tp-flip{position:absolute;inset:0}
.tp-text{position:absolute;left:0;right:0;top:0;margin:0 auto;will-change:transform;line-height:1.38;font-weight:500;letter-spacing:.005em;white-space:pre-wrap;overflow-wrap:break-word}
.tp-blk{margin:0 0 1.1em}
.tp-lbl{display:block;font-family:var(--f-mono,monospace);font-size:max(13px,.3em);letter-spacing:.12em;color:#F5C04A;margin:0 0 .5em;font-weight:600}
.tp-end{color:#777;font-size:.4em;text-align:center;padding:1em 0}
.tp-line{position:absolute;left:0;right:0;height:0;border-top:2px solid rgba(255,75,81,.75);pointer-events:none}
.tp-line::before,.tp-line::after{content:"";position:absolute;top:-9px;border:8px solid transparent}
.tp-line::before{left:0;border-left:12px solid #FF4B51}
.tp-line::after{right:0;border-right:12px solid #FF4B51}
.tp-shade{position:absolute;left:0;right:0;pointer-events:none}
.tp-cd{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;font-size:30vmin;font-weight:700;color:#FF4B51;pointer-events:none}
.tp-bar{position:absolute;left:0;right:0;bottom:0;padding:10px 12px calc(10px + env(safe-area-inset-bottom));background:linear-gradient(transparent,rgba(0,0,0,.85) 30%);display:flex;flex-wrap:wrap;gap:8px;align-items:center;justify-content:center;transition:opacity .3s}
.tp-top{position:absolute;left:0;right:0;top:0;padding:calc(8px + env(safe-area-inset-top)) 12px 18px;background:linear-gradient(rgba(0,0,0,.85) 60%,transparent);display:flex;gap:10px;align-items:center;transition:opacity .3s;font-size:14px}
.tp.playing.idle .tp-bar,.tp.playing.idle .tp-top{opacity:0;pointer-events:none}
.tp.idle{cursor:none}
.tp button{font:inherit;color:#fff;background:#222;border:1px solid #444;border-radius:8px;min-height:44px;min-width:44px;padding:0 12px;display:inline-flex;align-items:center;justify-content:center;gap:6px;cursor:pointer}
.tp button:hover{background:#333}
.tp button.on{background:#2D5FA8;border-color:#7FA8E8}
.tp button.big{background:#D3242C;border-color:#FF4B51;min-width:64px}
.tp .grp{display:inline-flex;align-items:center;gap:4px;background:#111;border:1px solid #333;border-radius:10px;padding:3px 6px}
.tp .grp b{font-family:var(--f-mono,monospace);font-weight:500;font-size:13px;min-width:46px;text-align:center;color:#ddd}
.tp .grp small{font-size:11px;color:#999;letter-spacing:.06em;text-transform:uppercase;padding:0 2px}
.tp select{font:inherit;background:#222;color:#fff;border:1px solid #444;border-radius:8px;min-height:44px;padding:0 8px;max-width:46vw}
.tp-title{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:#bbb}
.tp-panel{position:absolute;right:12px;bottom:84px;background:#151515;border:1px solid #444;border-radius:12px;padding:12px;display:grid;gap:8px;width:min(380px,calc(100vw - 24px));max-height:calc(100vh - 160px);overflow:auto;font-size:14px}
.tp-panel label{display:flex;align-items:center;gap:10px;min-height:36px;cursor:pointer}
.tp-panel input[type=checkbox]{width:20px;height:20px;accent-color:#2D5FA8}
.tp-panel input[type=range]{flex:1;accent-color:#FF4B51}
.tp-panel .h{font-size:11px;letter-spacing:.1em;color:#999;text-transform:uppercase;margin-top:4px}
.tp-help{color:#888;font-size:12px;line-height:1.5}
@media (max-width:640px){.tp .grp small{display:none}.tp button{padding:0 9px}}
`;

function cleanText(t, o) {
  let s = String(t || '');
  if (o.hideParen) s = s.replace(/\s*\([^)]*\)/g, '').replace(/\s*\[[^\]]*\]/g, '');
  s = s.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  return o.upper ? s.toLocaleUpperCase('pt-BR') : s;
}

/**
 * blocks: [{ label, text }]; opts: { title, start }
 */
export function openPrompter(blocks, { title = '', start = 0, onState = null, onClose = null, external = false } = {}) {
  if (!document.getElementById('tp-css')) { const st = document.createElement('style'); st.id = 'tp-css'; st.textContent = CSS; document.head.appendChild(st); }
  const o = load();
  const root = document.createElement('div'); root.className = 'tp'; root.setAttribute('role', 'dialog'); root.setAttribute('aria-label', 'Teleprompter');
  root.innerHTML = `<div class="tp-stage"><div class="tp-flip"><div class="tp-text"></div></div><div class="tp-shade tp-s1"></div><div class="tp-line"></div></div>
    <div class="tp-top"><span class="tp-title">${esc(title)}</span><select class="tp-jump" aria-label="Ir para a cena"></select><button data-k="full" title="Tela cheia" aria-label="Tela cheia">${ICON.full}</button><button data-k="close" title="Fechar (Esc)" aria-label="Fechar">${ICON.x}</button></div>
    <div class="tp-bar">
      <button data-k="restart" title="Voltar ao início" aria-label="Voltar ao início">${ICON.restart}</button>
      <button data-k="prev" title="Cena anterior" aria-label="Cena anterior">${ICON.prev}</button>
      <button data-k="play" class="big" aria-label="Iniciar">${ICON.play}</button>
      <button data-k="next" title="Próxima cena" aria-label="Próxima cena">${ICON.next}</button>
      <span class="grp"><small>Velocidade</small><button data-k="slow" aria-label="Mais devagar">−</button><b class="v-speed"></b><button data-k="fast" aria-label="Mais rápido">+</button></span>
      <span class="grp"><small>Fonte</small><button data-k="small" aria-label="Fonte menor">A−</button><b class="v-size"></b><button data-k="large" aria-label="Fonte maior">A+</button></span>
      <button data-k="mirrorH" title="Espelhar na horizontal (para o vidro do teleprompter)">Espelhar ⇋</button>
      <button data-k="rotate" title="Girar a tela 90° (TV na vertical ou de lado)">Girar ⟳<b class="v-rot" style="font-weight:500;font-size:12px;color:#bbb"></b></button>
      <button data-k="opts" aria-label="Mais opções" title="Mais opções">${ICON.gear}</button>
    </div>`;
  document.body.appendChild(root);
  const $ = s => root.querySelector(s);
  const stage = $('.tp-stage'), flip = $('.tp-flip'), text = $('.tp-text'), line = $('.tp-line'), shade = $('.tp-s1'), jump = $('.tp-jump');
  let items = [];
  let y = 0, playing = false, last = 0, raf = 0, idleT = 0, cdT = 0, panel = null, blkEls = [], wake = null;

  const build = () => {
    items = blocks.map(b => ({ ...b, t: cleanText(b.text, o) })).filter(b => b.t);
    text.innerHTML = items.length ? items.map((b, i) => `<div class="tp-blk" data-i="${i}">${o.labels && b.label ? `<span class="tp-lbl">${esc(b.label)}</span>` : ''}${esc(b.t)}</div>`).join('') + '<div class="tp-end">— FIM —</div>'
      : '<div class="tp-end" style="font-size:.5em">Nenhum texto nos blocos TEXTO deste roteiro.</div>';
    blkEls = [...text.querySelectorAll('.tp-blk')];
    jump.innerHTML = items.map((b, i) => `<option value="${i}">${esc(b.label || `Bloco ${i + 1}`)}</option>`).join('');
    jump.style.display = items.length > 1 ? '' : 'none';
    layout();
  };
  const lineY = () => stage.clientHeight * 0.3; // reading line at 30% from the top
  const fitStage = () => {
    const W = root.clientWidth, H = root.clientHeight, side = o.rot % 180 !== 0;
    stage.style.width = (side ? H : W) + 'px'; stage.style.height = (side ? W : H) + 'px';
    stage.style.transform = `translate(-50%,-50%) rotate(${o.rot}deg)`;
  };
  const layout = () => {
    fitStage();
    text.style.fontSize = Math.round(o.size * Math.min(1, Math.max(0.45, stage.clientWidth / 1280))) + 'px';
    text.style.width = o.width + '%'; text.style.textAlign = o.align;
    text.style.paddingTop = lineY() + 'px'; text.style.paddingBottom = stage.clientHeight + 'px';
    flip.style.transform = `scale(${o.mirrorH ? -1 : 1}, ${o.mirrorV ? -1 : 1})`;
    // with vertical mirror the reading line flips too
    const ly = o.mirrorV ? stage.clientHeight - lineY() : lineY();
    line.style.top = ly + 'px'; line.style.display = o.line ? '' : 'none';
    shade.style.cssText = o.line ? (o.mirrorV ? `top:${ly + 1}px;bottom:0;background:rgba(0,0,0,.45)` : `top:0;height:${ly - 1}px;background:rgba(0,0,0,.45)`) : 'display:none';
    $('.v-speed').textContent = o.speed.toFixed(1).replace('.', ',');
    $('.v-size').textContent = o.size; $('.v-rot').textContent = o.rot ? ` ${o.rot}°` : ''; $('[data-k="rotate"]').classList.toggle('on', !!o.rot);
    $('[data-k="mirrorH"]').classList.toggle('on', o.mirrorH);
    clamp(); paint();
  };
  const maxY = () => Math.max(0, text.scrollHeight - stage.clientHeight - lineY() + stage.clientHeight * 0.25);
  const clamp = () => { y = Math.max(0, Math.min(y, maxY())); };
  const paint = () => {
    text.style.transform = `translateY(${-y}px)`;
    let cur = 0; for (let i = 0; i < blkEls.length; i++) if (blkTop(blkEls[i]) <= y + lineY() + 4) cur = i;
    if (blkEls.length && jump.value !== String(cur)) jump.value = String(cur);
    emit();
  };
  let emitT = 0;
  const emit = () => { if (!onState || emitT) return; emitT = setTimeout(() => { emitT = 0; onState(state()); }, 120); };
  const state = () => ({ cur: curBlock(), n: blkEls.length, labels: items.map(b => b.label), key: items[curBlock()]?.key ?? null, playing, speed: o.speed, size: o.size, mirrorH: o.mirrorH, pct: maxY() ? y / maxY() : 0, rot: o.rot, full: !!document.fullscreenElement });
  const pxPerSec = () => o.speed * parseFloat(text.style.fontSize) * 0.24; // speed 3 ≈ normal speech (~150 words/min)
  const tick = ts => {
    if (!playing) return;
    const dt = last ? Math.min(0.1, (ts - last) / 1000) : 0; last = ts;
    y += pxPerSec() * dt;
    if (y >= maxY()) { y = maxY(); paint(); setPlay(false); return; }
    paint(); raf = requestAnimationFrame(tick);
  };
  const setPlay = on => {
    clearInterval(cdT); $('.tp-cd')?.remove();
    if (on && o.countdown && !playing) {
      let n = 3; const cd = document.createElement('div'); cd.className = 'tp-cd'; cd.textContent = n; stage.appendChild(cd);
      playing = true; root.classList.add('playing'); updPlay();
      cdT = setInterval(() => { n--; if (n > 0) cd.textContent = n; else { clearInterval(cdT); cd.remove(); if (playing) { last = 0; raf = requestAnimationFrame(tick); } } }, 700);
      poke(); return;
    }
    playing = on; root.classList.toggle('playing', on); updPlay();
    cancelAnimationFrame(raf); if (on) { if (y >= maxY()) y = 0; last = 0; raf = requestAnimationFrame(tick); }
    poke();
  };
  const updPlay = () => { emit(); const b = $('[data-k="play"]'); b.innerHTML = playing ? ICON.pause : ICON.play; b.setAttribute('aria-label', playing ? 'Pausar' : 'Iniciar'); };
  const poke = () => { root.classList.remove('idle'); clearTimeout(idleT); if (playing) idleT = setTimeout(() => !panel && root.classList.add('idle'), 2500); };
  const blkTop = el => { const l = el.querySelector('.tp-lbl'); return el.offsetTop + (l ? l.offsetHeight + parseFloat(getComputedStyle(l).marginBottom) : 0) - parseFloat(text.style.fontSize) * 0.15; };
  const goBlock = i => { const el = blkEls[Math.max(0, Math.min(blkEls.length - 1, i))]; if (!el) return; y = blkTop(el) - lineY(); clamp(); paint(); };
  const curBlock = () => +jump.value || 0;
  const set = (k, v) => { o[k] = v; keep(o); layout(); emit(); };
  const setRebuild = (k, v) => { const i = curBlock(); o[k] = v; keep(o); build(); goBlock(i); };

  const togglePanel = () => {
    if (panel) { panel.remove(); panel = null; return; }
    panel = document.createElement('div'); panel.className = 'tp-panel';
    const ck = (k, l) => `<label><input type="checkbox" data-o="${k}" ${o[k] ? 'checked' : ''}>${l}</label>`;
    panel.innerHTML = `<div class="h">Espelho</div>${ck('mirrorH', 'Espelhar na horizontal')}${ck('mirrorV', 'Inverter na vertical')}
      <div class="h">Monitor</div>${ck('second', 'Abrir no segundo monitor, quando conectado')}<div class="h">Leitura</div>${ck('line', 'Linha de leitura')}${ck('labels', 'Mostrar número das cenas')}${ck('countdown', 'Contagem 3-2-1 ao iniciar')}${ck('hideParen', 'Ocultar indicações entre ( ) e [ ]')}${ck('upper', 'Tudo em maiúsculas')}
      <label>Alinhar <button data-al="left" class="${o.align === 'left' ? 'on' : ''}">Esquerda</button><button data-al="center" class="${o.align === 'center' ? 'on' : ''}">Centro</button></label>
      <label>Margens <input type="range" min="50" max="100" step="2" value="${o.width}" data-o="width"></label>
      <div class="tp-help">Teclado ou controle Bluetooth: Espaço inicia/pausa · ↑ ↓ velocidade · ← → ou PageUp/PageDown troca de cena · + − fonte · M espelha · R gira · Esc fecha. Arraste a tela para ajustar a posição.</div>`;
    root.appendChild(panel);
    panel.addEventListener('change', e => { const k = e.target.dataset.o; if (!k) return; if (e.target.type === 'checkbox') (['labels', 'hideParen', 'upper'].includes(k) ? setRebuild : set)(k, e.target.checked); });
    panel.addEventListener('input', e => { if (e.target.dataset.o === 'width') set('width', +e.target.value); });
    panel.addEventListener('click', e => { const al = e.target.closest('[data-al]'); if (al) { set('align', al.dataset.al); panel.querySelectorAll('[data-al]').forEach(b => b.classList.toggle('on', b === al)); } });
  };

  const act = k => {
    switch (k) {
      case 'play': setPlay(!playing); break;
      case 'close': close(); break;
      case 'restart': y = 0; paint(); break;
      case 'prev': { const c = curBlock(); const el = blkEls[c]; goBlock(el && y > blkTop(el) - lineY() + 10 ? c : c - 1); break; }
      case 'next': goBlock(curBlock() + 1); break;
      case 'slow': set('speed', Math.max(0.5, Math.round((o.speed - 0.5) * 10) / 10)); break;
      case 'fast': set('speed', Math.min(15, Math.round((o.speed + 0.5) * 10) / 10)); break;
      case 'small': { const i = curBlock(), fs = parseFloat(text.style.fontSize), r = blkEls[i] ? (y - blkTop(blkEls[i])) / fs : 0; set('size', Math.max(24, o.size - 6)); y = (blkEls[i] ? blkTop(blkEls[i]) : 0) + r * parseFloat(text.style.fontSize); clamp(); paint(); break; }
      case 'large': { const i = curBlock(), fs = parseFloat(text.style.fontSize), r = blkEls[i] ? (y - blkTop(blkEls[i])) / fs : 0; set('size', Math.min(180, o.size + 6)); y = (blkEls[i] ? blkTop(blkEls[i]) : 0) + r * parseFloat(text.style.fontSize); clamp(); paint(); break; }
      case 'mirrorH': set('mirrorH', !o.mirrorH); if (panel) { panel.remove(); panel = null; togglePanel(); } break;
      case 'opts': togglePanel(); break;
      case 'rotate': { const i = curBlock(); set('rot', (o.rot + 90) % 360); goBlock(i); break; }
      case 'full': if (document.fullscreenElement) document.exitFullscreen?.(); else root.requestFullscreen?.().catch(() => {}); break;
    }
  };
  root.addEventListener('click', e => { const b = e.target.closest('button[data-k]'); poke(); if (b) { e.stopPropagation(); act(b.dataset.k); } });
  jump.addEventListener('change', () => goBlock(+jump.value));

  // drag to scroll (works while playing too); a tap without drag toggles play
  let drag = null;
  stage.addEventListener('pointerdown', e => { if (external && !document.fullscreenElement && root.requestFullscreen) { root.requestFullscreen().catch(() => {}); return; } if (panel) { panel.remove(); panel = null; return; } drag = { x0: e.clientX, y0: e.clientY, start: y, moved: false }; stage.setPointerCapture(e.pointerId); poke(); });
  stage.addEventListener('pointermove', e => { if (!drag) return; const dx = e.clientX - drag.x0, dy = e.clientY - drag.y0; const d = [dy, -dx, -dy, dx][o.rot / 90]; if (Math.abs(d) > 6) drag.moved = true; if (drag.moved) { y = drag.start - d * (o.mirrorV ? -1 : 1); clamp(); paint(); } });
  stage.addEventListener('pointerup', () => { if (drag && !drag.moved) setPlay(!playing); drag = null; });
  stage.addEventListener('wheel', e => { e.preventDefault(); y += e.deltaY * (o.mirrorV ? -1 : 1); clamp(); paint(); poke(); }, { passive: false });
  root.addEventListener('pointermove', poke);

  const onKey = e => {
    if (e.target.closest?.('select, input')) return;
    const k = e.key; let h = true;
    if (k === ' ' || k === 'Enter') act('play');
    else if (k === 'ArrowUp') act('fast'); else if (k === 'ArrowDown') act('slow');
    else if (k === 'ArrowRight' || k === 'PageDown') act('next'); else if (k === 'ArrowLeft' || k === 'PageUp') act('prev');
    else if (k === '+' || k === '=') act('large'); else if (k === '-' || k === '_') act('small');
    else if (k === 'm' || k === 'M') act('mirrorH'); else if (k === 'r' || k === 'R') act('rotate'); else if (k === 'Home') act('restart');
    else if (k === 'Escape') { if (panel) { panel.remove(); panel = null; } else if (!document.fullscreenElement) close(); else h = false; }
    else h = false;
    if (h) { e.preventDefault(); e.stopPropagation(); poke(); }
  };
  document.addEventListener('keydown', onKey, true);
  const onResize = () => { const i = curBlock(); layout(); goBlock(i); };
  window.addEventListener('resize', onResize);
  const lock = async () => { try { wake = await navigator.wakeLock?.request('screen'); } catch {} };
  const onVis = () => { if (document.visibilityState === 'visible') lock(); else if (playing) setPlay(false); };
  document.addEventListener('visibilitychange', onVis); lock();
  const prevOverflow = document.body.style.overflow; document.body.style.overflow = 'hidden';

  function close() {
    playing = false; cancelAnimationFrame(raf); clearInterval(cdT); clearTimeout(idleT);
    document.removeEventListener('keydown', onKey, true); window.removeEventListener('resize', onResize); document.removeEventListener('visibilitychange', onVis);
    try { wake?.release(); } catch {}
    if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
    document.body.style.overflow = prevOverflow; root.remove();
    onClose?.();
  }
  document.addEventListener('fullscreenchange', emit);
  build(); goBlock(start); poke();
  // new text while open (edits from the other machine): keep the reader where they were
  const update = nb => {
    const i = curBlock(), key = items[i]?.key, el = blkEls[i], off = el ? y - blkTop(el) : 0;
    blocks = nb; build();
    let j = key != null ? items.findIndex(b => b.key === key) : -1; if (j < 0) j = Math.min(i, items.length - 1);
    const ne = blkEls[j]; if (ne) { y = blkTop(ne) + off; clamp(); paint(); }
  };
  const jumpKey = key => { const j = items.findIndex(b => b.key === key); if (j >= 0) goBlock(j); return j >= 0; };
  return { close, act, jump: i => goBlock(i), jumpKey, update, state, isPlaying: () => playing };
}
export const tpPrefs = load;
