// Teleprompter app. Works on its own (scripts in .docx/.pdf or pasted text, kept on this computer)
// and, when paired with the Relatório de Set, receives the project's texts live and sends text adjustments back.
import { TpLink, newCode } from '../site/js/tplink.js';
import { parseDocx } from '../site/js/docx.js';
import { parsePdf } from '../site/js/pdfscript.js';
import { esc, toast, uid } from '../site/js/util.js';
import { tpPrefs } from '../site/js/teleprompter.js';
import { qrSvg, scanQR } from '../site/js/qr.js';
import { present, presenter } from './present.js';

const LS = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { toast('Sem espaço para salvar neste navegador.'); } },
};
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const S = {
  scripts: LS.get('tp-scripts', []),
  live: LS.get('tp-live', null),
  outbox: LS.get('tp-outbox', {}),
  code: LS.get('tp-code', '') || newCode(),
  follow: LS.get('tp-follow', true),
  view: 'home', src: null, status: 'off', detail: '', hi: null, confirmDel: null,
  pending: new Map(), autoOpened: false,
};
LS.set('tp-code', S.code);
const saveScripts = () => LS.set('tp-scripts', S.scripts);
const kOf = t => `${t.v}|${t.c}|${t.s || ''}`;

/* ---------- link with the Relatório ---------- */
// two ways in: the 6-digit code (needs internet once) or QR codes (no internet at all)
const onMessage = m => { if (m.type === 'project') onProject(m.proj); else if (m.type === 'follow') onFollow(m.t); };
const link = new TpLink('host', { onStatus: (st, d) => linkStatus('code', st, d), onMessage });
const qlink = new TpLink('host', { onStatus: (st, d) => linkStatus('qr', st, d), onMessage });
const out = () => (qlink.connected ? qlink : link);
function linkStatus(via, st, detail) {
  const was = S.status;
  if (via === 'qr') {
    if (st === 'connected') { link.stop(true); S.via = 'qr'; }
    else if (st === 'off' && S.via === 'qr') { S.via = null; toast(detail || 'Conexão por QR code perdida.', 6000); link.start(S.code); return; }
    else return; // QR pairing in progress: the sheet shows its own steps
  } else { if (qlink.connected) return; S.via = st === 'connected' ? 'code' : null; }
  S.status = st; S.detail = detail === 'qr' ? '' : detail;
  if (st === 'connected') { out().send({ type: 'hello', from: 'tp' }); flushOutbox(); if (was !== 'connected') toast('Conectado ao Relatório de Set.'); if ($('#qrSheet')) closeSheet(); }
  paintStatus();
}

function onProject(proj) {
  const now = Date.now();
  for (const [k, p] of S.pending) { if (now - p.at < 4000) setLiveText(proj, p.t, p.idx, p.text); else S.pending.delete(k); }
  for (const m of Object.values(S.outbox)) setLiveText(proj, m.t, m.idx, m.text);
  const first = !S.live || S.live.id !== proj.id;
  S.live = proj; LS.set('tp-live', proj);
  if (S.src?.kind === 'live' && !srcExists(S.src)) { S.src = null; S.view = 'home'; }
  if (presenter.isOpen() && S.src?.kind === 'live') presenter.update(promptBlocks(S.src));
  if (first) S.autoOpened = false;
  if (S.view === 'edit' && S.src?.kind === 'live') patchEditor(); else renderSoon();
}
function onFollow(t) {
  if (!t || !S.live) return;
  const key = kOf(t); S.hi = key;
  if (!S.follow) return;
  // nothing open yet: go straight to the video of that scene
  if (S.view === 'home' && !presenter.isOpen()) { S.src = { kind: 'live', sel: 'v:' + t.v }; S.view = 'edit'; render(); }
  else if (S.src?.kind === 'live' && !blocksOf(S.src).some(b => b.key === key) && !presenter.isOpen()) { S.src = { kind: 'live', sel: 'v:' + t.v }; render(); }
  if (presenter.isOpen() && !presenter.isPlaying()) presenter.jumpKey(key);
  $$('.blk.hi').forEach(x => x.classList.remove('hi'));
  const el = $(`.blk[data-key="${CSS.escape(key)}"]`);
  if (el) { el.classList.add('hi'); if (!document.activeElement?.closest?.('.blk')) el.scrollIntoView({ block: 'center', behavior: 'smooth' }); }
}
function setLiveText(proj, t, idx, text) {
  const v = proj?.videos.find(x => x.id === t.v); const c = v?.cenas.find(x => x.id === t.c); if (!c) return;
  if (t.s) { const u = c.subs.find(x => x.id === t.s); if (u) u.texto = text; }
  else if (idx < 0) c.texto = text; else if (idx < c.comps.length) c.comps[idx] = text;
}
const sendT = new Map();
function queueEdit(t, idx, text) {
  const k = kOf(t) + '#' + idx;
  S.pending.set(k, { t, idx, text, at: Date.now() });
  clearTimeout(sendT.get(k));
  sendT.set(k, setTimeout(() => {
    const msg = { type: 'edit', t, idx, text };
    if (!out().send(msg)) { S.outbox[k] = msg; LS.set('tp-outbox', S.outbox); paintStatus(); }
    else { delete S.outbox[k]; LS.set('tp-outbox', S.outbox); }
  }, 350));
}
function flushOutbox() {
  const all = Object.entries(S.outbox); if (!all.length) return;
  for (const [k, m] of all) if (out().send(m)) delete S.outbox[k];
  LS.set('tp-outbox', S.outbox); toast(`${all.length} ajuste${all.length > 1 ? 's enviados' : ' enviado'} ao Relatório.`);
}

/* ---------- sources → blocks ---------- */
function srcExists(src) {
  if (src.kind === 'local') return S.scripts.some(s => s.id === src.id);
  const [k, id] = src.sel.split(':'); return !!S.live && (k === 'v' ? S.live.videos.some(v => v.id === id) : S.live.dias.some(d => d.id === id));
}
function liveUnit(t, withCode) {
  const v = S.live.videos.find(x => x.id === t.v); const c = v?.cenas.find(x => x.id === t.c); if (!c) return null;
  const pre = withCode ? v.code + ' · ' : '';
  if (t.s) { const u = c.subs.find(x => x.id === t.s); return u ? { key: kOf(t), t, label: `${pre}CENA ${u.numero}`, parts: [{ idx: -1, text: u.texto }] } : null; }
  return { key: kOf(t), t, label: `${pre}CENA ${c.numero}`, parts: [{ idx: -1, text: c.texto }, ...c.comps.map((x, i) => ({ idx: i, text: x, comp: true }))] };
}
function blocksOf(src) {
  if (!src) return [];
  if (src.kind === 'local') { const s = S.scripts.find(x => x.id === src.id); return s ? s.blocks.map(b => ({ key: b.id, label: b.label, parts: [{ idx: -1, text: b.text }] })) : []; }
  if (!S.live) return [];
  const [k, id] = src.sel.split(':');
  let ts = [];
  if (k === 'v') { const v = S.live.videos.find(x => x.id === id); if (v) ts = v.cenas.flatMap(c => [{ v: v.id, c: c.id, s: null }, ...c.subs.map(u => ({ v: v.id, c: c.id, s: u.id }))]); }
  else { const d = S.live.dias.find(x => x.id === id); if (d) ts = d.plano; }
  const multi = new Set(ts.map(t => t.v)).size > 1;
  return ts.map(t => liveUnit(t, multi)).filter(Boolean);
}
const promptBlocks = src => blocksOf(src).map(b => ({ key: b.key, label: b.label, text: b.parts.map(p => p.text || '').filter(x => x.trim()).join('\n\n') }));
function srcTitle(src) {
  if (!src) return '';
  if (src.kind === 'local') return S.scripts.find(x => x.id === src.id)?.nome || 'Roteiro';
  const [k, id] = src.sel.split(':');
  if (k === 'v') { const v = S.live?.videos.find(x => x.id === id); return v ? `${v.code} · ${v.nome}` : ''; }
  return 'Plano do dia · ' + (S.live?.dias.find(x => x.id === id)?.label || '');
}

/* ---------- views ---------- */
const app = () => $('#app');
function render() { if (S.view === 'edit' && S.src && srcExists(S.src)) renderEdit(); else { S.view = 'home'; renderHome(); } }
let pendingRender = false;
function renderSoon() {
  const ae = document.activeElement;
  if (ae && /^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName) && ae.closest('#app')) { pendingRender = true; paintStatus(); return; }
  pendingRender = false; render();
}
document.addEventListener('focusout', () => setTimeout(() => { if (pendingRender) renderSoon(); }, 300));

function statusHtml() {
  const out = Object.keys(S.outbox).length;
  if (S.status === 'connected') return `<div class="lk ok"><div><span class="d"></span><b>Conectado ao Relatório de Set</b>${S.live ? ` · ${esc(S.live.nome)}` : ''}</div></div>`;
  return `<div class="lk ${S.status === 'connecting' ? 'busy' : ''}"><div><span class="d"></span><b>${S.status === 'connecting' ? 'Conectando…' : 'Aguardando o Relatório de Set'}</b></div>${S.detail ? `<div class="muted" style="font-size:13px">${esc(S.detail)}</div>` : ''}${out ? `<div class="muted" style="font-size:13px">${out} ajuste${out > 1 ? 's' : ''} de texto aguardando a conexão para ir ao Relatório.</div>` : ''}</div>`;
}
function paintStatus() {
  $$('[data-status]').forEach(el => { el.innerHTML = statusHtml(); });
  $$('[data-codebox]').forEach(el => { el.hidden = S.status === 'connected'; });
  if (S.view === 'home' && !pendingRender && !document.activeElement?.closest?.('#app input, #app textarea')) renderHome();
}

function renderHome() {
  $('#crumb').textContent = '';
  $('#topacts').innerHTML = '';
  const prefs = tpPrefs();
  const live = S.live;
  const liveList = live ? [
    ...live.videos.map(v => ({ sel: 'v:' + v.id, eyebrow: v.code, t: v.nome, s: `${v.cenas.length} cenas` })),
    ...live.dias.map(d => ({ sel: 'd:' + d.id, eyebrow: 'Plano do dia', t: d.label, s: `${d.plano.length} cenas na ordem do plano` })),
  ] : [];
  app().innerHTML = `<section class="stack">
    <div class="hero"><div><div class="eyebrow">Teleprompter</div><h1>Roteiros</h1></div></div>
    <div class="card stack">
      <div class="row" style="align-items:flex-start"><div style="flex:1" data-status>${statusHtml()}</div></div>
      <div data-codebox ${S.status === 'connected' ? 'hidden' : ''}>
        <div class="eyebrow">Código para conectar</div>
        <div class="code mono">${esc(S.code.slice(0, 3))} ${esc(S.code.slice(3))}</div>
        <p class="muted" style="margin:4px 0 10px">No Relatório de Set, abra o projeto, toque em <b>Ativar Teleprompter</b> e digite este código. Os dois aparelhos precisam de internet só para se encontrar (o hotspot do celular serve). Depois, os textos passam direto pela rede.</p>
        <div class="row"><button class="btn sm" data-act="new-code">Gerar outro código</button><button class="btn sm primary" data-act="qr">Sem internet? Conectar por QR code</button></div>
      </div>
      ${live ? `<div class="eyebrow" style="margin-top:6px">${S.status === 'connected' ? 'Do Relatório de Set' : 'Último projeto recebido (sem conexão)'} · ${esc(live.nome)}</div>
        <div class="card-list">${liveList.map(x => `<button class="pcard" data-act="open-live" data-sel="${esc(x.sel)}"><span class="eyebrow">${esc(x.eyebrow)}</span><span class="t" style="font-size:18px">${esc(x.t)}</span><span class="s">${esc(x.s)}</span></button>`).join('') || '<div class="muted">O projeto ainda não tem roteiros.</div>'}</div>` : ''}
      <label class="ck"><input type="checkbox" data-act="follow" ${S.follow ? 'checked' : ''}> Seguir a cena aberta no Relatório (quando o texto estiver parado)</label>
    </div>
    <div class="card stack">
      <div class="row"><div class="eyebrow" style="flex:1">Roteiros neste computador</div>
        <label class="btn sm">Abrir .docx / .pdf<input type="file" accept=".docx,.pdf,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document" multiple hidden data-act="file"></label>
        <button class="btn sm" data-act="paste">Colar texto</button></div>
      ${S.scripts.length ? `<div class="card-list">${[...S.scripts].sort((a, b) => (b.atualizadoEm || '').localeCompare(a.atualizadoEm || '')).map(s => `<div class="srow">${S.confirmDel === s.id ? `<div class="confirm">Excluir "${esc(s.nome)}" deste computador? <button class="btn sm danger" data-act="del-yes" data-id="${s.id}">Excluir</button><button class="btn sm" data-act="del-no">Cancelar</button></div>` : ''}
        <button class="pcard" data-act="open-local" data-id="${s.id}"><span class="eyebrow">${s.blocks.length} bloco${s.blocks.length === 1 ? '' : 's'}</span><span class="t" style="font-size:18px">${esc(s.nome)}</span></button>
        <button class="iconbtn sdel" data-act="del" data-id="${s.id}" aria-label="Excluir roteiro" title="Excluir roteiro">✕</button></div>`).join('')}</div>`
        : `<div class="muted">Nenhum roteiro salvo aqui. Abra um .docx ou .pdf de agência ou cole um texto. Funciona sem o Relatório de Set.</div>`}
    </div>
    <div class="card stack"><div class="eyebrow">Tela</div>
      <label class="ck"><input type="checkbox" data-act="second" ${prefs.second ? 'checked' : ''}> Abrir no segundo monitor quando houver um conectado (Chrome ou Edge)</label>
      <div class="muted" style="font-size:13px">Espelho, girar, fonte e velocidade ficam nos controles do teleprompter e são lembrados neste computador.</div></div>
  </section>`;
}

function renderEdit() {
  const src = S.src, blocks = blocksOf(src), isLive = src.kind === 'live';
  $('#crumb').textContent = srcTitle(src);
  $('#topacts').innerHTML = `<button class="btn sm" data-act="home">← Roteiros</button><button class="btn sm primary" data-act="present">▶ Apresentar</button>`;
  app().innerHTML = `<section class="stack">
    <div class="hero"><div><div class="eyebrow">${isLive ? 'Do Relatório de Set · os ajustes voltam para lá' : 'Roteiro neste computador'}</div><h1 style="font-size:28px">${esc(srcTitle(src))}</h1></div>
      <button class="btn primary" data-act="present">▶ Apresentar</button></div>
    ${isLive ? `<div data-status>${statusHtml()}</div>` : `<div class="field"><label for="snome">Nome</label><input class="inp" id="snome" data-act="rename" value="${esc(S.scripts.find(x => x.id === src.id)?.nome || '')}"></div>`}
    <div class="stack" id="blks">${blocks.map(b => blkHtml(b, isLive)).join('') || '<div class="empty">Nenhum bloco de texto.</div>'}</div>
    ${isLive ? '' : `<div><button class="btn" data-act="add-blk">+ Bloco</button></div>`}
  </section>`;
  $$('#blks textarea').forEach(grow);
  if (S.hi) $(`.blk[data-key="${CSS.escape(S.hi)}"]`)?.classList.add('hi');
}
function blkHtml(b, isLive) {
  return `<div class="blk card" data-key="${esc(b.key)}">
    <div class="row">${isLive ? `<span class="lbl mono">${esc(b.label)}</span>` : `<input class="inp lbl-inp mono" data-act="label" value="${esc(b.label)}" aria-label="Nome do bloco">`}<span class="spacer"></span>
      <button class="btn sm" data-act="present-here" title="Apresentar a partir deste bloco">▶ Daqui</button>${isLive ? '' : `<button class="iconbtn" data-act="del-blk" aria-label="Excluir bloco" title="Excluir bloco">✕</button>`}</div>
    ${b.parts.map(p => `${p.comp ? '<div class="muted" style="font-size:12px;margin-top:4px">continuação</div>' : ''}<textarea class="inp tx" rows="2" data-idx="${p.idx}" placeholder="Texto…">${esc(p.text || '')}</textarea>`).join('')}
  </div>`;
}
function patchEditor() {
  // new data from the Relatório while the editor is open: refresh without touching the field being typed in
  const blocks = blocksOf(S.src), keys = blocks.map(b => b.key).join('|');
  const have = $$('#blks .blk').map(el => el.dataset.key).join('|');
  const ae = document.activeElement;
  if (keys !== have || !$('#blks')) { if (ae?.closest?.('#blks')) { pendingRender = true; return; } return renderEdit(); }
  for (const b of blocks) {
    const el = $(`.blk[data-key="${CSS.escape(b.key)}"]`);
    const tas = el ? [...el.querySelectorAll('textarea')] : [];
    if (tas.length !== b.parts.length) { if (!ae?.closest?.('#blks')) return renderEdit(); continue; }
    b.parts.forEach((p, i) => { if (tas[i] !== ae && tas[i].value !== (p.text || '')) { tas[i].value = p.text || ''; grow(tas[i]); } });
  }
  paintStatus();
}
function grow(ta) { ta.style.height = 'auto'; ta.style.height = Math.max(64, ta.scrollHeight + 2) + 'px'; }

/* ---------- presenting ---------- */
async function startPresent(fromKey) {
  const blocks = promptBlocks(S.src);
  if (!blocks.length) return toast('Nenhum texto para apresentar.');
  const key = fromKey || (S.follow && S.hi) || null;
  const start = Math.max(0, key ? blocks.findIndex(b => b.key === key) : 0);
  await present(blocks, { title: srcTitle(S.src), start });
}
const presentSoon = (() => { let t = 0; return () => { clearTimeout(t); t = setTimeout(() => { if (presenter.isOpen()) presenter.update(promptBlocks(S.src)); }, 250); }; })();

/* ---------- import ---------- */
async function importFiles(files) {
  for (const f of files) {
    try {
      const isPdf = /\.pdf$/i.test(f.name) || f.type === 'application/pdf';
      if (!isPdf && !/\.docx$/i.test(f.name)) throw new Error('Use .docx (Word) ou .pdf.');
      const v = isPdf ? await parsePdf(f) : await parseDocx(f);
      const blocks = v.cenas.map(c => ({ id: uid(), label: `CENA ${c.numero}`, text: [c.textoTxt || '', ...(c.complementos || []).map(x => x.textoTxt || '')].filter(x => x.trim()).join('\n\n') }));
      const nome = [v.cab.codigo, [v.cab.cliente, v.cab.titulo].filter(Boolean).join(' — ')].filter(Boolean).join(' · ') || f.name.replace(/\.[^.]+$/, '');
      const s = { id: uid(), nome, origem: f.name, blocks, atualizadoEm: new Date().toISOString() };
      S.scripts.push(s); saveScripts(); S.src = { kind: 'local', id: s.id }; S.view = 'edit';
      toast(`${nome}: ${blocks.length} blocos.`);
    } catch (e) { toast(`${f.name}: ${e.message || e}`, 6000); }
  }
  render();
}
function splitPasted(txt) {
  const lines = String(txt).replace(/\r/g, '').split('\n');
  const out = []; let cur = null;
  for (const ln of lines) {
    const m = ln.match(/^\s*(CENA\s*\d+(?:[.,]\d+)?[A-Z]?)\s*[:.\-–—]?\s*(.*)$/i);
    if (m) { cur = { id: uid(), label: m[1].toUpperCase().replace(/\s+/, ' '), text: m[2] || '' }; out.push(cur); }
    else { if (!cur) { cur = { id: uid(), label: 'TEXTO', text: '' }; out.push(cur); } cur.text += (cur.text ? '\n' : '') + ln; }
  }
  return out.map(b => ({ ...b, text: b.text.trim() })).filter(b => b.text || out.length === 1);
}
/* ---------- QR pairing (no internet): offer here → phone reads it → phone shows the answer → webcam reads it ---------- */
let qrStop = null;
async function openQrSheet() {
  openSheet(`<div id="qrSheet" class="stack"><h3>Conectar por QR code</h3>
    <div class="qrgrid"><div class="stack"><div class="eyebrow">1 · No Relatório de Set</div><p class="muted" style="margin:0">No celular, abra o projeto → <b>Ativar Teleprompter</b> → <b>Ler QR code</b>, e aponte para este código.</p><div class="qrbox" id="qrOffer"><span class="muted">Gerando…</span></div></div>
    <div class="stack"><div class="eyebrow">2 · Resposta do celular</div><p class="muted" style="margin:0">O celular vai mostrar outro QR code. Mostre-o para a <b>webcam</b> deste computador.</p><video id="qrCam" class="qrcam" playsinline muted></video><div class="muted" id="qrMsg" style="font-size:13px"></div></div></div>
    <details><summary class="muted">Sem câmera? Trocar por texto</summary><div class="stack" style="margin-top:8px"><label class="muted" for="qrOfferTxt">Texto deste computador (envie para o celular):</label><textarea class="inp mono" id="qrOfferTxt" rows="3" readonly></textarea><label class="muted" for="qrAnsTxt">Cole a resposta do celular:</label><textarea class="inp mono" id="qrAnsTxt" rows="3"></textarea><div><button class="btn sm" data-act="qr-paste">Conectar com o texto</button></div></div></details>
    <div><button class="btn" data-act="sheet-close">Cancelar</button></div></div>`);
  try {
    const offer = await qlink.makeOffer();
    if (!$('#qrSheet')) return;
    $('#qrOffer').innerHTML = qrSvg(offer); $('#qrOfferTxt').value = offer;
    try { qrStop = await scanQR($('#qrCam'), txt => { if (!/^TP1\|a\|/.test(txt)) return false; acceptQr(txt); return true; }, { facing: 'user' }); const m = $('#qrMsg'); if (m && !m.textContent) m.textContent = 'Câmera ligada, procurando o QR code…'; }
    catch (e) { $('#qrMsg').textContent = e.message + ' Use a troca por texto abaixo.'; }
  } catch (e) { $('#qrOffer').innerHTML = `<span class="muted">${esc(e.message || String(e))}</span>`; }
}
async function acceptQr(txt) {
  try { $('#qrMsg') && ($('#qrMsg').textContent = 'Resposta lida. Conectando…'); await qlink.acceptAnswer(txt); setTimeout(() => { if (!qlink.connected && $('#qrMsg')) $('#qrMsg').textContent = 'Não conectou. Os dois estão na mesma rede (Wi-Fi ou hotspot)? Feche e tente de novo.'; }, 8000); }
  catch (e) { toast(e.message, 6000); }
}
function openSheet(html) { $('#sheetRoot').innerHTML = `<div class="scrim" data-scrim="1"><div class="sheet" role="dialog">${html}</div></div>`; }
const closeSheet = () => { if (qrStop) { qrStop(); qrStop = null; } if ($('#qrSheet') && !qlink.connected) qlink.stop(true); $('#sheetRoot').innerHTML = ''; };

/* ---------- events ---------- */
document.addEventListener('click', async e => {
  if (e.target.matches?.('[data-scrim]')) return closeSheet();
  const b = e.target.closest('[data-act]'); if (!b || b.tagName === 'INPUT' && b.type !== 'button') return;
  const k = b.dataset.act;
  if (k === 'home') { S.view = 'home'; render(); }
  else if (k === 'open-live') { S.src = { kind: 'live', sel: b.dataset.sel }; S.view = 'edit'; render(); }
  else if (k === 'open-local') { S.src = { kind: 'local', id: b.dataset.id }; S.view = 'edit'; render(); }
  else if (k === 'present') startPresent();
  else if (k === 'present-here') startPresent(b.closest('.blk').dataset.key);
  else if (k === 'new-code') { S.code = newCode(); LS.set('tp-code', S.code); link.start(S.code); renderHome(); }
  else if (k === 'del') { S.confirmDel = b.dataset.id; renderHome(); }
  else if (k === 'del-no') { S.confirmDel = null; renderHome(); }
  else if (k === 'del-yes') { S.scripts = S.scripts.filter(x => x.id !== b.dataset.id); saveScripts(); S.confirmDel = null; renderHome(); toast('Roteiro excluído deste computador.'); }
  else if (k === 'paste') { openSheet(`<h3>Colar texto</h3><div class="field"><label for="pnome">Nome</label><input class="inp" id="pnome" placeholder="Ex.: Institucional – fala do CEO"></div><div class="field"><label for="ptxt">Texto</label><textarea class="inp" id="ptxt" rows="10" placeholder="Cole aqui. Linhas começando com &quot;CENA 1&quot;, &quot;CENA 2&quot;… viram blocos separados."></textarea></div><div class="row"><button class="btn primary" data-act="paste-ok">Criar roteiro</button><button class="btn" data-act="sheet-close">Cancelar</button></div>`); setTimeout(() => $('#ptxt')?.focus(), 50); }
  else if (k === 'paste-ok') { const txt = $('#ptxt').value; if (!txt.trim()) return toast('Cole um texto primeiro.'); const s = { id: uid(), nome: $('#pnome').value.trim() || 'Texto colado', origem: 'colado', blocks: splitPasted(txt), atualizadoEm: new Date().toISOString() }; S.scripts.push(s); saveScripts(); closeSheet(); S.src = { kind: 'local', id: s.id }; S.view = 'edit'; render(); }
  else if (k === 'sheet-close') closeSheet();
  else if (k === 'qr') openQrSheet();
  else if (k === 'qr-paste') { const t = $('#qrAnsTxt').value.trim(); if (t) acceptQr(t); }
  else if (k === 'add-blk') { const s = S.scripts.find(x => x.id === S.src.id); s.blocks.push({ id: uid(), label: `BLOCO ${s.blocks.length + 1}`, text: '' }); touchScript(s); renderEdit(); $$('#blks textarea').at(-1)?.focus(); }
  else if (k === 'del-blk') { const s = S.scripts.find(x => x.id === S.src.id); s.blocks = s.blocks.filter(x => x.id !== b.closest('.blk').dataset.key); touchScript(s); renderEdit(); presentSoon(); }
});
document.addEventListener('change', e => {
  const k = e.target.dataset.act;
  if (k === 'file') { importFiles([...e.target.files]); e.target.value = ''; }
  else if (k === 'follow') { S.follow = e.target.checked; LS.set('tp-follow', S.follow); }
  else if (k === 'second') { const o = tpPrefs(); o.second = e.target.checked; LS.set('rds-tp', o); }
});
document.addEventListener('input', e => {
  const el = e.target;
  if (el.matches('textarea.tx')) {
    grow(el);
    const key = el.closest('.blk').dataset.key, idx = +el.dataset.idx;
    if (S.src.kind === 'local') { const s = S.scripts.find(x => x.id === S.src.id); const blk = s?.blocks.find(x => x.id === key); if (blk) { blk.text = el.value; touchScript(s); } }
    else { const b = blocksOf(S.src).find(x => x.key === key); if (b) { setLiveText(S.live, b.t, idx, el.value); LS.set('tp-live', S.live); queueEdit(b.t, idx, el.value); } }
    presentSoon();
  } else if (el.dataset.act === 'label') { const s = S.scripts.find(x => x.id === S.src.id); const blk = s?.blocks.find(x => x.id === el.closest('.blk').dataset.key); if (blk) { blk.label = el.value; touchScript(s); presentSoon(); } }
  else if (el.dataset.act === 'rename') { const s = S.scripts.find(x => x.id === S.src.id); if (s) { s.nome = el.value; touchScript(s); $('#crumb').textContent = s.nome; } }
});
let saveT = 0;
function touchScript(s) { s.atualizadoEm = new Date().toISOString(); clearTimeout(saveT); saveT = setTimeout(saveScripts, 300); }
addEventListener('pagehide', saveScripts);

export function startApp() {
  render();
  link.start(S.code);
}
