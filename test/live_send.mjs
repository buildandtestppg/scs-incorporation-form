// Live smoke test: submit one real test entry through the hosted page (goes to the real email back-end).
// Usage: node test/live_send.mjs https://buildandtestppg.github.io/scs-incorporation-form/
import fs from 'node:fs';
import path from 'node:path';
const URL_ = process.argv[2] || 'https://buildandtestppg.github.io/scs-incorporation-form/';
const SENDER = process.argv[3] || 'test@example.invalid';
const HERE = path.dirname(new URL(import.meta.url).pathname);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const targets = await (await fetch('http://127.0.0.1:9333/json')).json();
const page = targets.find(t => t.type === 'page' && !t.url.startsWith('chrome://'));
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
let seq = 0; const pending = new Map();
ws.onmessage = ev => { const m = JSON.parse(ev.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } };
const send = (method, params = {}) => new Promise(res => { const id = ++seq; pending.set(id, res); ws.send(JSON.stringify({ id, method, params })); });
const evaluate = async expression => {
  const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (r.result.exceptionDetails) throw new Error('JS: ' + (r.result.exceptionDetails.exception?.description || r.result.exceptionDetails.text));
  return r.result.result.value;
};
await send('Page.enable'); await send('Network.enable'); await send('Network.setCacheDisabled', { cacheDisabled: true });
await send('Page.navigate', { url: URL_ + '?live=' + Date.now() });
for (let i = 0; i < 30; i++) { await sleep(300); if (await evaluate('!!(window.SCS && window.SCS_PDF && document.getElementById("send-overlay"))')) break; }
console.log('live page:', await evaluate('location.host'), '| provider:', await evaluate('SCS.provider'), '| endpoint:', await evaluate('SCS.endpoint'));
await evaluate(`(() => {
  const orig = window.fetch; window.__resp = [];
  window.fetch = (...a) => orig(...a).then(async r => { try { window.__resp.push({ url: String(a[0]), status: r.status, body: (await r.clone().text()).slice(0, 300) }); } catch (e) {} return r; });
  const set = (id, v) => { const e = document.getElementById(id); e.value = v; e.dispatchEvent(new Event('input', {bubbles:true})); };
  set('f85-0', 'SCS Form Test Pte. Ltd.'); set('f87', 'Private Limited Company'); set('f91', 'test@example.com');
  SCS.open(); document.getElementById('send-name').value = 'Hermes test'; document.getElementById('send-email').value = ${JSON.stringify(SENDER)};
  document.getElementById('send-message').value = 'Test submission from the automated check — please activate the address via the link in the FormSubmit email.';
  return document.getElementById('send-summary').textContent;
})()`).then(s => console.log('summary:', s));
await evaluate(`document.getElementById('send-submit').click(); 'clicked'`);
let status = '';
for (let i = 0; i < 120; i++) { await sleep(500); status = await evaluate(`document.getElementById('send-status').textContent`); if (/^[✓✗]/.test(status)) break; }
console.log('STATUS:', status);
console.log('network:', JSON.stringify(await evaluate('window.__resp'), null, 1));
const shot = await send('Page.captureScreenshot', { format: 'png' });
fs.writeFileSync(path.join(HERE, 'live-sent.png'), Buffer.from(shot.result.data, 'base64'));
ws.close();
