// Navigate the headless Chrome on :9333 to a URL, optionally run JS, screenshot. Usage: node test/shot_url.mjs <url> <out.png> [width] [js]
import fs from 'node:fs';
const [url, out, width = '1100', js] = process.argv.slice(2);
const targets = await (await fetch('http://127.0.0.1:9333/json')).json();
const page = targets.find(t => t.type === 'page' && !t.url.startsWith('chrome://'));
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
let seq = 0; const pending = new Map();
ws.onmessage = ev => { const m = JSON.parse(ev.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } };
const send = (method, params = {}) => new Promise(res => { const id = ++seq; pending.set(id, res); ws.send(JSON.stringify({ id, method, params })); });
const evaluate = async expression => (await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })).result;
await send('Page.enable'); await send('Network.enable'); await send('Network.setCacheDisabled', { cacheDisabled: true });
await send('Emulation.setDeviceMetricsOverride', { width: +width, height: 1500, deviceScaleFactor: 1, mobile: +width < 600 });
await send('Page.navigate', { url });
await new Promise(r => setTimeout(r, 1500));
if (js) { const r = await evaluate(js); if (r.exceptionDetails) console.log('JS-EXC', r.exceptionDetails.text); await new Promise(r => setTimeout(r, 600)); }
const r = await send('Page.captureScreenshot', { format: 'png' });
fs.writeFileSync(out, Buffer.from(r.result.data, 'base64'));
console.log('SHOT', out, page.url);
ws.close();
