// Builds the teleprompter as ONE file (site/downloads/teleprompter.html) that runs by double-click in Chrome,
// with no website: all code, styles, the PDF reader and the QR reader go inside it.
// Run: node tp-src/build.mjs   (needs esbuild: npm i -g esbuild, or NODE_PATH pointing to it)
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const esbuild = require('esbuild');
const here = path.dirname(fileURLToPath(import.meta.url)), root = path.join(here, '..'), site = path.join(root, 'site');
const read = f => fs.readFileSync(f, 'utf8');
const noClose = js => js.replace(/<\/script/gi, '<\\/script');

const bundle = (await esbuild.build({ entryPoints: [path.join(here, 'entry.js')], bundle: true, format: 'iife', minify: true, write: false, target: 'chrome100', legalComments: 'inline', logLevel: 'warning', logOverride: { 'empty-import-meta': 'silent' } })).outputFiles[0].text;
const jsqr = (await esbuild.transform(read(path.join(site, 'vendor/jsqr/jsQR.js')), { minify: true, legalComments: 'inline' })).code;
const b64 = f => fs.readFileSync(path.join(site, f)).toString('base64');
const pdfjs = `window.RDS_PDFJS=(()=>{let u=null;const B=s=>{const b=atob(s),a=new Uint8Array(b.length);for(let i=0;i<b.length;i++)a[i]=b.charCodeAt(i);return URL.createObjectURL(new Blob([a],{type:'text/javascript'}))};const L=${JSON.stringify(b64('vendor/pdfjs/pdf.min.js'))},W=${JSON.stringify(b64('vendor/pdfjs/pdf.worker.min.js'))};return()=>u||(u={lib:B(L),worker:B(W)})})();`;
const css = read(path.join(site, 'app.css')) + '\n' + read(path.join(here, 'tp.css'));
const icon = 'data:image/svg+xml;base64,' + Buffer.from(read(path.join(here, 'icon.svg'))).toString('base64');
const version = new Date().toISOString().slice(0, 10);

let html = read(path.join(here, 'index.html'))
  .replace(/<link rel="manifest"[^>]*>\n?/, '')
  .replace(/<link rel="icon" href="icon.svg">/, `<link rel="icon" href="${icon}">`)
  .replace(/<link rel="stylesheet" href="..\/app.css">\n<link rel="stylesheet" href="tp.css">/, () => `<style>\n${css}\n</style>`)
  .replace(/<script type="module" src="app.js"><\/script>/, () => `<!-- pdf.js (Apache 2.0, Mozilla) · jsQR (Apache 2.0, Cosmo Wolfe) · qrcode-generator (MIT, Kazuhiko Arase) -->\n<script>${noClose(pdfjs)}</script>\n<script>${noClose(jsqr)}</script>\n<script>${noClose(bundle)}</script>`)
  .replace('<title>Teleprompter · Relatório de Set</title>', `<title>Teleprompter · Relatório de Set</title>\n<meta name="generator" content="Relatório de Set · Teleprompter ${version}">`);
if (/src="(?!data:)|href="(?!data:|https:)/.test(html.replace(/<script>[\s\S]*?<\/script>/g, ''))) throw new Error('Arquivo ainda depende de outro arquivo.');
fs.mkdirSync(path.join(site, 'downloads'), { recursive: true });
const out = path.join(site, 'downloads', 'teleprompter.html');
fs.writeFileSync(out, html);
console.log('ok', out, (html.length / 1024 / 1024).toFixed(2) + ' MB');
