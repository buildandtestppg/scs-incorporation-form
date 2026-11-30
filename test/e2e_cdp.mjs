// End-to-end test: drive the headless Chrome on :9333 through the form → mock Apps Script.
// Usage: node test/e2e_cdp.mjs [http://127.0.0.1:8765/]   (test/mock_endpoint.py must be running)
import fs from 'node:fs';
import path from 'node:path';

const URL_ = process.argv[2] || 'http://127.0.0.1:8765/';
const HERE = path.dirname(new URL(import.meta.url).pathname);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const targets = await (await fetch('http://127.0.0.1:9333/json')).json();
const page = targets.find(t => t.type === 'page' && t.url === 'about:blank') || targets.find(t => t.type === 'page');
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
let seq = 0; const pending = new Map();
ws.onmessage = ev => { const m = JSON.parse(ev.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } };
const send = (method, params = {}) => new Promise(res => { const id = ++seq; pending.set(id, res); ws.send(JSON.stringify({ id, method, params })); });
const evaluate = async expression => {
  const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (r.result.exceptionDetails) throw new Error('JS: ' + JSON.stringify(r.result.exceptionDetails.exception?.description || r.result.exceptionDetails.text));
  return r.result.result.value;
};
const shot = async name => {
  const r = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(HERE, name), Buffer.from(r.result.data, 'base64'));
};

await send('Page.enable');
await send('Network.enable');
await send('Network.setCacheDisabled', { cacheDisabled: true });
await send('Emulation.setDeviceMetricsOverride', { width: 1100, height: 1400, deviceScaleFactor: 1, mobile: false });
await send('Page.navigate', { url: URL_ + (URL_.includes('?') ? '&' : '?') + 'e2e=' + Date.now() });
for (let i = 0; i < 20; i++) { await sleep(250); if (await evaluate('!!(window.SCS && document.getElementById("send-overlay"))')) break; }
console.log('configured:', await evaluate('SCS.configured'), '| endpoint:', await evaluate('SCS.endpoint'));

// 1. fill the form the way a client would
await evaluate(`(() => {
  const set = (id, v) => { const e = document.getElementById(id); e.value = v; e.dispatchEvent(new Event('input', {bubbles:true})); };
  set('f85-0', 'Test Pte. Ltd.'); document.getElementById('f86').value = 'No';
  set('f87', 'Private Limited Company'); set('f92', 'Holding company for the group\\nSecond line');
  set('f102', 'Signatory One'); document.getElementById('add-signatory').click();
  const ex = document.querySelector('#extra-signatories textarea'); ex.value = 'Signatory Two';
  set('f104', '田中 太郎'); set('f109', '+81-90-1234-5678');
  document.getElementById('add-director').click();
  document.querySelector('#director-list .director-entry:nth-child(2) textarea').value = 'Suzuki Hanako';
  set('f1', 'Tanaka Holdings KK'); set('f14', 'Director A, Director B'); set('f16', 'USD 100,000');
  document.getElementById('f121').value = 'Yes'; document.getElementById('f121').dispatchEvent(new Event('change'));
  set('detail121', 'Director 1 is a former MP');
  location.hash = '#cdd-arrangement';
})()`);
await sleep(500);
const rows = await evaluate(`(() => {
  const row = document.querySelector('#cdd-dates tbody tr');
  if (row) { const s = row.querySelector('select'), d = row.querySelector('input'); s.value = 'SCS office'; s.dispatchEvent(new Event('change')); d.value = '2026-12-05'; d.dispatchEvent(new Event('input')); }
  return document.querySelectorAll('#cdd-dates tbody tr').length;
})()`);
const col = await evaluate('SCS.collect()');
const n = col.sections.reduce((a, s) => a + s.fields.length, 0);
console.log('collect: groups', col.sections.length, '| fields', n, '| cdd rows', col.cdd.length, '(table rows', rows + ')');
for (const s of col.sections) console.log('  -', s.title.slice(0, 40), '|', s.group, '|', s.fields.map(f => f.label.slice(0, 34) + ' => ' + f.value.slice(0, 20).replace(/\n/g, '⏎')).slice(0, 4));

// 2. snapshot
const snap = await evaluate(`SCS.buildSnapshot({name:'Taro Test', email:'taro@example.jp'})`);
console.log('snapshot: len', snap.length, '| doctype', snap.startsWith('<!doctype html>'), '| input value attr', snap.includes('value="Test Pte. Ltd."'),
  '| textarea value', snap.includes('田中 太郎</textarea>'), '| banner', snap.includes('snapshot-banner'), '| overlay removed', !snap.includes('id="send-overlay"'),
  '| select selected kept', /selected=""\s*>Corporate shareholder|selected="">Corporate shareholder/.test(snap) || snap.includes('<option selected>Corporate shareholder'));
fs.writeFileSync(path.join(HERE, 'snapshot_sample.html'), snap);

// 3. open dialog, attach a file, send
await evaluate(`(() => { SCS.open(); document.getElementById('send-name').value = 'Taro Test'; document.getElementById('send-email').value = 'taro@example.jp';
  document.getElementById('send-message').value = 'First test & <check>';
  const dt = new DataTransfer(); dt.items.add(new File(['hello from test'], 'note.txt', {type:'text/plain'})); document.getElementById('send-files').files = dt.files;
  return document.getElementById('send-summary').textContent; })()`).then(s => console.log('summary:', s));
await shot('e2e-dialog.png');
await evaluate(`document.getElementById('send-submit').click(); 'clicked'`);
let status = '';
for (let i = 0; i < 60; i++) { await sleep(500); status = await evaluate(`document.getElementById('send-status').textContent`); if (/^[✓✗]/.test(status)) break; }
console.log('STATUS:', status);
await shot('e2e-sent.png');
const last = await evaluate(`fetch('/_last').then(r => r.text())`).then(JSON.parse);
console.log('payload: company =', JSON.stringify(last.company), '| sender =', JSON.stringify(last.sender), '| files =', last.files.map(f => [f.name, f.type, f.dataUrl.length]),
  '| snapshot len', last.snapshotHtml.length, '| cdd =', JSON.stringify(last.cdd), '| sections', last.sections.length, '| id', last.id.slice(0, 8));
const ok = status.startsWith('✓') && last.company === 'Test Pte. Ltd.' && last.files.length === 1 && last.cdd.length === 1 && last.snapshotHtml.includes('田中 太郎') && n >= 12;
console.log(ok ? 'E2E_OK' : 'E2E_FAIL');
ws.close();
process.exit(ok ? 0 : 1);
