// Reads an agency script exported as PDF (same layout as the .docx: header lines + CENA / IMAGEM / TEXTO columns).
// A PDF has no real table, so columns are found from where the lines of text start.
import { esc } from './util.js';
import { newVideo, newCena, parseCab } from './docx.js';

let libP = null;
function loadPdfJs() {
  if (window.pdfjsLib) return Promise.resolve(window.pdfjsLib);
  if (libP) return libP;
  libP = new Promise((res, rej) => {
    // the teleprompter file carries pdf.js inside itself (window.RDS_PDFJS gives blob addresses)
    const emb = window.RDS_PDFJS?.();
    const s = document.createElement('script'); s.src = emb ? emb.lib : new URL('../vendor/pdfjs/pdf.min.js', import.meta.url).href;
    s.onload = () => { window.pdfjsLib.GlobalWorkerOptions.workerSrc = emb ? emb.worker : new URL('../vendor/pdfjs/pdf.worker.min.js', import.meta.url).href; res(window.pdfjsLib); };
    s.onerror = () => { libP = null; rej(new Error('Não foi possível carregar o leitor de PDF. Abra o app com internet uma vez e tente de novo.')); };
    document.head.appendChild(s);
  });
  return libP;
}
const norm = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().trim();
const SCENE_RE = /^(?:CENA\s*)?(\d{1,3}(?:[.,]\d{1,2})?[A-Z]?)$/i;

export async function parsePdf(file) {
  const pdfjs = await loadPdfJs();
  const doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false }).promise;
  // 1. all text pieces with position (y measured from the top of the page) and weight
  const pages = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const page = await doc.getPage(n);
    const vp = page.getViewport({ scale: 1 });
    await page.getOperatorList(); // loads fonts, so we can tell bold text apart
    const tc = await page.getTextContent();
    const items = [];
    for (const it of tc.items) {
      if (!it.str) continue;
      const [a, , , d, x, y] = it.transform;
      const size = Math.abs(d) || Math.abs(a) || it.height || 10;
      let fname = ''; try { fname = page.commonObjs.get(it.fontName)?.name || ''; } catch {}
      items.push({ str: it.str, x, top: vp.height - y - size, base: vp.height - y, w: it.width, size, bold: /bold|black|heavy|semibold|demi/i.test(fname + ' ' + (tc.styles[it.fontName]?.fontFamily || '')) });
    }
    pages.push({ n, h: vp.height, w: vp.width, items });
  }
  if (!pages.some(p => p.items.some(i => i.str.trim()))) throw new Error('Este PDF não tem texto selecionável (parece digitalizado). Peça o roteiro em .docx ou em PDF exportado do Word.');

  // 2. group pieces into lines
  const lines = [];
  for (const p of pages) {
    const its = [...p.items].sort((a, b) => a.base - b.base || a.x - b.x);
    let cur = null;
    for (const it of its) {
      if (cur && Math.abs(it.base - cur.base) <= Math.max(2, it.size * 0.3)) cur.items.push(it);
      else { cur = { page: p.n, pageH: p.h, base: it.base, items: [it] }; lines.push(cur); }
    }
  }
  for (const l of lines) l.items.sort((a, b) => a.x - b.x);

  // 3. table header row (CENA / IMAGEM / TEXTO) → where the table starts
  const textOf = items => { let s = ''; let prev = null; for (const it of items) { if (prev && !/\s$/.test(s) && !/^\s/.test(it.str) && it.x - (prev.x + prev.w) > prev.size * 0.15) s += ' '; s += it.str; prev = it; } return s.replace(/\s+/g, ' ').trim(); };
  const isHeaderRow = l => { const t = norm(textOf(l.items)); return /\bCENAS?\b/.test(t) && /(IMAGEM|VIDEO)/.test(t) && /(TEXTO|AUDIO|LOCUCAO)/.test(t); };
  const firstHeader = lines.find(isHeaderRow);
  if (!firstHeader) throw new Error('Não encontrei o cabeçalho da tabela (CENA / IMAGEM / TEXTO) neste PDF.');
  const cenaItem = firstHeader.items.find(i => /^CENAS?$/.test(norm(i.str))) || firstHeader.items[0];

  // header text (above the table on the first page); the same lines repeat on every page as the page header
  const headLines = lines.filter(l => l.page === firstHeader.page && l.base < firstHeader.base).map(l => textOf(l.items)).filter(Boolean);
  const headSet = new Set(headLines.map(norm));
  const body = lines.filter(l => {
    if (l.page < firstHeader.page || (l.page === firstHeader.page && l.base <= firstHeader.base)) return false;
    if (isHeaderRow(l)) return false;
    const t = textOf(l.items);
    if (headSet.has(norm(t))) return false;
    if (l.base > l.pageH * 0.93 && /^(p[aá]gina\s*)?\d+(\s*(de|\/)\s*\d+)?$/i.test(t)) return false; // page numbers
    return true;
  });

  // 4. columns: the two most common left edges to the right of the CENA column
  const cenaRight = cenaItem.x + Math.max(cenaItem.w, 30);
  const starts = new Map();
  for (const l of body) { const it = l.items.find(i => i.x > cenaRight - 4 && i.str.trim()); if (it) { const k = Math.round(it.x / 3) * 3; starts.set(k, (starts.get(k) || 0) + 1); } }
  const top = [...starts.entries()].sort((a, b) => b[1] - a[1]);
  const left1 = top[0]?.[0]; const left2 = top.find(([x]) => Math.abs(x - left1) > 40)?.[0];
  if (left1 == null || left2 == null) throw new Error('Não consegui identificar as colunas IMAGEM e TEXTO neste PDF.');
  const imgLeft = Math.min(left1, left2), txtLeft = Math.max(left1, left2);
  const colOf = it => it.x >= txtLeft - 4 ? 'texto' : it.x >= imgLeft - 4 ? 'imagem' : 'cena';

  // 5. walk the body in reading order and fill scenes
  const v = newVideo();
  v.arquivo = file.name;
  v.cab = parseCab(headLines, file.name.replace(/\.pdf$/i, '.docx'));
  const colW = { imagem: txtLeft - imgLeft - 8, texto: (pages[0].w - 30) - txtLeft };
  let scene = null; const pre = { imagem: [], texto: [] };
  const buf = () => scene ? scene._lines : pre;
  for (const l of body) {
    const parts = { cena: [], imagem: [], texto: [] };
    for (const it of l.items) parts[colOf(it)].push(it);
    const num = textOf(parts.cena);
    const m = num.match(SCENE_RE);
    if (m) {
      scene = newCena(m[1].replace(',', '.'));
      scene._lines = { imagem: [], texto: [] };
      v.cenas.push(scene);
    }
    for (const k of ['imagem', 'texto']) if (parts[k].length) buf()[k].push({ items: parts[k], page: l.page, base: l.base, size: Math.max(...parts[k].map(i => i.size)), right: Math.max(...parts[k].map(i => i.x + i.w)) });
  }
  if (!v.cenas.length) throw new Error('A tabela foi encontrada, mas nenhuma cena numerada foi lida neste PDF.');

  // 6. lines → paragraphs (bigger gap = new paragraph; a line that ends early = line break)
  const build = (ls, k) => {
    const paras = []; let cur = null, prev = null;
    for (const ln of ls) {
      const gap = prev && prev.page === ln.page ? ln.base - prev.base : null;
      const newPara = !prev || (gap != null && gap > ln.size * 1.75);
      const html = ln.items.reduce((acc, it, i) => { const sp = i && !/\s$/.test(ln.items[i - 1].str) && !/^\s/.test(it.str) && it.x - (ln.items[i - 1].x + ln.items[i - 1].w) > it.size * 0.15 ? ' ' : ''; return acc + sp + (it.bold ? `<b>${esc(it.str)}</b>` : esc(it.str)); }, '').replace(/<\/b>(\s*)<b>/g, '$1');
      const text = textOf(ln.items);
      if (newPara) { cur = { html: [html], text: [text] }; paras.push(cur); }
      else {
        const hard = prev.right < (k === 'texto' ? txtLeft : imgLeft) + colW[k] * 0.72 || /:$/.test(prev.text);
        cur.html.push((hard ? '<br>' : ' ') + html); cur.text.push((hard ? '\n' : ' ') + text);
      }
      prev = { ...ln, text };
    }
    return { html: paras.map(p => `<p>${p.html.join('').trim()}</p>`).join(''), text: paras.map(p => p.text.join('').trim()).join('\n') };
  };
  for (const c of v.cenas) {
    const im = build(c._lines.imagem, 'imagem'), tx = build(c._lines.texto, 'texto');
    c.imagem = im.html; c.imagemTxt = im.text; c.texto = tx.html; c.textoTxt = tx.text;
    delete c._lines;
  }
  if (pre.imagem.length || pre.texto.length) { const im = build(pre.imagem, 'imagem'), tx = build(pre.texto, 'texto'); v.preambulo.push({ imagem: im.html, texto: tx.html, imagemTxt: im.text, textoTxt: tx.text }); }
  if (!v.cab.cenas) v.cab.cenas = String(v.cenas.length);
  v.origem = 'pdf';
  return v;
}
