// Minimal Word (.docx) writer: paragraphs, tables, shading, hyperlinks, inline JPEG images, footer with page numbers.
// No libraries: the .docx is a ZIP (stored, not compressed) of a few XML parts.

/* ---------- ZIP (store) ---------- */
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = u8 => { let c = 0xFFFFFFFF; for (let i = 0; i < u8.length; i++) c = CRC[(c ^ u8[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
const enc = new TextEncoder();
function zip(files) {
  const parts = [], central = []; let off = 0;
  const now = new Date(); const dt = ((now.getFullYear() - 1980) << 25) | ((now.getMonth() + 1) << 21) | (now.getDate() << 16) | (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
  for (const f of files) {
    const name = enc.encode(f.name); const data = typeof f.data === 'string' ? enc.encode(f.data) : f.data; const crc = crc32(data);
    const h = new DataView(new ArrayBuffer(30));
    h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint16(8, 0, true); h.setUint32(10, dt, true);
    h.setUint32(14, crc, true); h.setUint32(18, data.length, true); h.setUint32(22, data.length, true); h.setUint16(26, name.length, true); h.setUint16(28, 0, true);
    parts.push(new Uint8Array(h.buffer), name, data);
    const c = new DataView(new ArrayBuffer(46));
    c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true); c.setUint16(10, 0, true); c.setUint32(12, dt, true);
    c.setUint32(16, crc, true); c.setUint32(20, data.length, true); c.setUint32(24, data.length, true); c.setUint16(28, name.length, true); c.setUint32(42, off, true);
    central.push(new Uint8Array(c.buffer), name);
    off += 30 + name.length + data.length;
  }
  const csize = central.reduce((a, b) => a + b.length, 0);
  const e = new DataView(new ArrayBuffer(22));
  e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, csize, true); e.setUint32(16, off, true);
  return new Blob([...parts, ...central, new Uint8Array(e.buffer)], { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
}

/* ---------- XML helpers ---------- */
const x = s => String(s ?? '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const hex = c => Array.isArray(c) ? c.map(v => v.toString(16).padStart(2, '0')).join('').toUpperCase() : String(c || '').replace('#', '').toUpperCase();
export const PAGE_W = 11906, MARGIN = 850, BODY_W = PAGE_W - 2 * MARGIN; // A4, twips

export class DocxWriter {
  constructor(footerText = '') { this.body = []; this.rels = []; this.media = []; this.footerText = footerText; this.imgId = 0; }
  rel(type, target, external) { const id = 'rId' + (this.rels.length + 10); this.rels.push({ id, type, target, external }); return id; }
  // run: {t, b, i, s (pt), color, font, u}
  run(o) {
    if (typeof o === 'string') o = { t: o };
    const pr = [o.font ? `<w:rFonts w:ascii="${x(o.font)}" w:hAnsi="${x(o.font)}" w:cs="${x(o.font)}"/>` : '', o.b ? '<w:b/>' : '', o.i ? '<w:i/>' : '', o.strike ? '<w:strike/>' : '', o.color ? `<w:color w:val="${hex(o.color)}"/>` : '', o.s ? `<w:sz w:val="${Math.round(o.s * 2)}"/><w:szCs w:val="${Math.round(o.s * 2)}"/>` : '', o.u ? '<w:u w:val="single"/>' : '', o.caps ? '<w:caps/>' : '', o.spacing ? `<w:spacing w:val="${o.spacing}"/>` : ''].join('');
    const lines = String(o.t ?? '').split('\n');
    return `<w:r>${pr ? `<w:rPr>${pr}</w:rPr>` : ''}${lines.map((l, i) => (i ? '<w:br/>' : '') + `<w:t xml:space="preserve">${x(l)}</w:t>`).join('')}</w:r>`;
  }
  link(url, o) { const id = this.rel('http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink', url, true); return `<w:hyperlink r:id="${id}" w:history="1">${this.run({ color: [45, 95, 168], u: true, ...o })}</w:hyperlink>`; }
  // runs: array of run objects / strings / raw xml {raw}
  p(runs = [], o = {}) {
    const rx = (Array.isArray(runs) ? runs : [runs]).map(r => r && r.raw ? r.raw : this.run(r)).join('');
    const ppr = [o.style ? `<w:pStyle w:val="${o.style}"/>` : '', o.keepNext ? '<w:keepNext/>' : '',
      o.border ? `<w:pBdr>${o.border.top ? `<w:top w:val="single" w:sz="${o.border.top}" w:space="4" w:color="${hex(o.border.color || [21, 23, 26])}"/>` : ''}${o.border.left ? `<w:left w:val="single" w:sz="${o.border.left}" w:space="6" w:color="${hex(o.border.color)}"/>` : ''}${o.border.bottom ? `<w:bottom w:val="single" w:sz="${o.border.bottom}" w:space="4" w:color="${hex(o.border.color || [21, 23, 26])}"/>` : ''}</w:pBdr>` : '',
      o.shade ? `<w:shd w:val="clear" w:color="auto" w:fill="${hex(o.shade)}"/>` : '',
      `<w:spacing w:before="${o.before ?? 0}" w:after="${o.after ?? 60}"${o.line ? ` w:line="${o.line}" w:lineRule="auto"` : ''}/>`,
      o.indent ? `<w:ind w:left="${o.indent}" w:right="${o.indentRight || 0}"/>` : '', o.align ? `<w:jc w:val="${o.align}"/>` : ''].join('');
    return `<w:p><w:pPr>${ppr}</w:pPr>${rx}</w:p>`;
  }
  // JPEG image, wPt × hPt; optional hyperlink
  image(bytes, wPt, hPt, linkUrl) {
    const n = ++this.imgId; const name = `media/img${n}.jpeg`; this.media.push({ name: 'word/' + name, data: bytes });
    const id = this.rel('http://schemas.openxmlformats.org/officeDocument/2006/relationships/image', name);
    const cx = Math.round(wPt * 12700), cy = Math.round(hPt * 12700);
    const hl = linkUrl ? `<a:hlinkClick xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" r:id="${this.rel('http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink', linkUrl, true)}"/>` : '';
    return { raw: `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${n}" name="Imagem ${n}">${hl}</wp:docPr><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="${n}" name="img${n}.jpeg"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${id}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>` };
  }
  // rows: [{cells:[{ps:[p xml], shade, span}], header, shade}], widths in twips
  table(widths, rows, o = {}) {
    const line = c => `w:val="single" w:sz="4" w:space="0" w:color="${hex(c)}"`;
    const borders = o.box ? `<w:tblBorders><w:top ${line(o.box)}/><w:left ${line(o.box)}/><w:bottom ${line(o.box)}/><w:right ${line(o.box)}/></w:tblBorders>` : `<w:tblBorders><w:top w:val="nil"/><w:left w:val="nil"/><w:bottom w:val="nil"/><w:right w:val="nil"/><w:insideH ${line([214, 217, 210])}/><w:insideV w:val="nil"/></w:tblBorders>`;
    const tr = rows.map(r => `<w:tr><w:trPr><w:cantSplit/>${r.header ? '<w:tblHeader/>' : ''}</w:trPr>${r.cells.map((c, i) => {
      const w = c.span ? widths.slice(i, i + c.span).reduce((a, b) => a + b, 0) : widths[i];
      const shade = c.shade || r.shade;
      const bb = r.header ? `<w:tcBorders><w:bottom w:val="single" w:sz="10" w:space="0" w:color="15171A"/></w:tcBorders>` : '';
      return `<w:tc><w:tcPr><w:tcW w:w="${w}" w:type="dxa"/>${c.span ? `<w:gridSpan w:val="${c.span}"/>` : ''}${bb}${shade ? `<w:shd w:val="clear" w:color="auto" w:fill="${hex(shade)}"/>` : ''}<w:tcMar><w:top w:w="70" w:type="dxa"/><w:bottom w:w="70" w:type="dxa"/><w:left w:w="90" w:type="dxa"/><w:right w:w="90" w:type="dxa"/></w:tcMar></w:tcPr>${(c.ps && c.ps.length ? c.ps : [this.p([''])]).join('')}</w:tc>`;
    }).join('')}</w:tr>`).join('');
    return `<w:tbl><w:tblPr><w:tblW w:w="${widths.reduce((a, b) => a + b, 0)}" w:type="dxa"/><w:tblLayout w:type="fixed"/>${borders}<w:tblCellMar><w:left w:w="0" w:type="dxa"/><w:right w:w="0" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid>${widths.map(w => `<w:gridCol w:w="${w}"/>`).join('')}</w:tblGrid>${tr}</w:tbl>`;
  }
  add(...xml) { this.body.push(...xml); return this; }
  output(title = '') {
    const NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"';
    const footerId = 'rId3';
    const doc = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document ${NS}><w:body>${this.body.join('')}<w:p/><w:sectPr><w:footerReference w:type="default" r:id="${footerId}"/><w:pgSz w:w="${PAGE_W}" w:h="16838"/><w:pgMar w:top="${MARGIN}" w:right="${MARGIN}" w:bottom="${MARGIN}" w:left="${MARGIN}" w:header="450" w:footer="450" w:gutter="0"/></w:sectPr></w:body></w:document>`;
    const footer = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:ftr ${NS}><w:p><w:pPr><w:pBdr><w:top w:val="single" w:sz="4" w:space="4" w:color="D6D9D2"/></w:pBdr><w:tabs><w:tab w:val="right" w:pos="${BODY_W}"/></w:tabs><w:spacing w:after="0"/></w:pPr><w:r><w:rPr><w:color w:val="5D636A"/><w:sz w:val="15"/></w:rPr><w:t xml:space="preserve">${x(this.footerText)}</w:t></w:r><w:r><w:rPr><w:color w:val="5D636A"/><w:sz w:val="15"/></w:rPr><w:tab/><w:t xml:space="preserve">Página </w:t></w:r><w:r><w:rPr><w:color w:val="5D636A"/><w:sz w:val="15"/></w:rPr><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:rPr><w:color w:val="5D636A"/><w:sz w:val="15"/></w:rPr><w:instrText xml:space="preserve"> PAGE </w:instrText></w:r><w:r><w:rPr><w:color w:val="5D636A"/><w:sz w:val="15"/></w:rPr><w:fldChar w:fldCharType="separate"/></w:r><w:r><w:rPr><w:color w:val="5D636A"/><w:sz w:val="15"/></w:rPr><w:t>1</w:t></w:r><w:r><w:rPr><w:color w:val="5D636A"/><w:sz w:val="15"/></w:rPr><w:fldChar w:fldCharType="end"/></w:r></w:p></w:ftr>`;
    const styles = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:eastAsia="Arial" w:cs="Arial"/><w:color w:val="15171A"/><w:sz w:val="19"/><w:szCs w:val="19"/><w:lang w:val="pt-BR"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="60" w:line="252" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>
<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>
<w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:basedOn w:val="Normal"/><w:qFormat/><w:pPr><w:spacing w:before="0" w:after="80"/></w:pPr><w:rPr><w:b/><w:sz w:val="38"/><w:szCs w:val="38"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/><w:spacing w:before="320" w:after="100"/><w:outlineLvl w:val="0"/></w:pPr><w:rPr><w:b/><w:sz w:val="28"/><w:szCs w:val="28"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="heading 2"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/><w:spacing w:before="240" w:after="80"/><w:outlineLvl w:val="1"/></w:pPr><w:rPr><w:b/><w:sz w:val="24"/><w:szCs w:val="24"/></w:rPr></w:style>
</w:styles>`;
    const rels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/><Relationship Id="${footerId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer1.xml"/>${this.rels.map(r => `<Relationship Id="${r.id}" Type="${r.type}" Target="${x(r.target)}"${r.external ? ' TargetMode="External"' : ''}/>`).join('')}</Relationships>`;
    const now = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
    const files = [
      { name: '[Content_Types].xml', data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="jpeg" ContentType="image/jpeg"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>` },
      { name: '_rels/.rels', data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>` },
      { name: 'docProps/core.xml', data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${x(title)}</dc:title><dc:creator>Relatório de Set</dc:creator><dcterms:created xsi:type="dcterms:W3CDTF">${now}</dcterms:created></cp:coreProperties>` },
      { name: 'word/document.xml', data: doc },
      { name: 'word/styles.xml', data: styles },
      { name: 'word/footer1.xml', data: footer },
      { name: 'word/_rels/document.xml.rels', data: rels },
      ...this.media
    ];
    return zip(files);
  }
}
