// Runs in the window on the second monitor; the main teleprompter window is the remote control.
import { openPrompter } from '../site/js/teleprompter.js';
export function startScreen() {
document.title = 'Teleprompter · tela';
document.body.innerHTML = '<div id="wait" style="display:flex;align-items:center;justify-content:center;height:100vh;background:#000;color:#888;font:16px system-ui">Aguardando o texto…</div>';
let tp = null;
const toOpener = msg => { try { window.opener?.postMessage({ rdsTp: 1, ...msg }, '*'); } catch {} };
window.addEventListener('message', e => {
  if (!e.data?.rdsTp || e.source !== window.opener) return;
  const d = e.data;
  if (d.type === 'open') {
    document.getElementById('wait')?.remove(); tp?.close();
    document.title = 'Teleprompter · ' + (d.title || '');
    tp = openPrompter(d.blocks, { title: d.title, start: d.start, external: true, onState: st => toOpener({ type: 'state', st }), onClose: () => { tp = null; toOpener({ type: 'closed' }); window.close(); } });
    toOpener({ type: 'state', st: tp.state() });
  } else if (!tp) return;
  else if (d.type === 'act') tp.act(d.k);
  else if (d.type === 'jump') tp.jump(d.i);
  else if (d.type === 'jumpKey') tp.jumpKey(d.key);
  else if (d.type === 'update') tp.update(d.blocks);
  else if (d.type === 'close') { tp.close(); window.close(); }
});
window.addEventListener('beforeunload', () => toOpener({ type: 'closed' }));
toOpener({ type: 'ready' });
}
