// Runs inside the teleprompter window opened on the second monitor; the app window is the remote control.
import { openPrompter } from './teleprompter.js';
let tp = null;
const toOpener = msg => { try { window.opener?.postMessage({ rdsTp: 1, ...msg }, location.origin); } catch {} };
window.addEventListener('message', e => {
  if (e.origin !== location.origin || !e.data?.rdsTp) return;
  const d = e.data;
  if (d.type === 'open') {
    document.getElementById('wait')?.remove(); tp?.close();
    document.title = 'Teleprompter · ' + (d.title || '');
    tp = openPrompter(d.blocks, { title: d.title, start: d.start, external: true, onState: st => toOpener({ type: 'state', st }), onClose: () => { tp = null; toOpener({ type: 'closed' }); window.close(); } });
    toOpener({ type: 'state', st: tp.state() });
  } else if (d.type === 'act' && tp) tp.act(d.k);
  else if (d.type === 'jump' && tp) tp.jump(d.i);
  else if (d.type === 'close') { tp?.close(); window.close(); }
});
window.addEventListener('beforeunload', () => toOpener({ type: 'closed' }));
toOpener({ type: 'ready' });
