// Unit test for apps-script/Code.gs with the Apps Script services mocked. Run: node test/test_code_gs.js
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const code = fs.readFileSync(path.join(__dirname, '..', 'apps-script', 'Code.gs'), 'utf8');
const sent = [], cache = new Map();
const sandbox = {
  ContentService: { MimeType: { JAVASCRIPT: 'JS' }, createTextOutput: t => ({ text: t, mime: null, setMimeType(m) { this.mime = m; return this; } }) },
  CacheService: { getScriptCache: () => ({ get: k => cache.get(k) || null, put: (k, v) => cache.set(k, v) }) },
  MailApp: { sendEmail: m => sent.push(m) },
  Utilities: {
    newBlob: (data, type, name) => ({ data, type, name }),
    base64Decode: b64 => Array.from(Buffer.from(b64, 'base64')),
  },
};
vm.createContext(sandbox);
vm.runInContext(code, sandbox);

const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
const payload = {
  v: 1, id: 'test-1', sentAt: '2026-11-30T12:00:00.000Z',
  sender: { name: 'Taro Tanaka', email: 'taro@example.jp', message: 'Hello <b>SCS</b>' },
  company: 'Tanaka Pte. Ltd.', form: 'x',
  sections: [
    { title: '【Section 1】 Proposed business entity’s information /新設法人の情報', group: '', fields: [{ label: 'Entity Type / 会社形態', value: 'Private Limited <Company>' }] },
    { title: '【Section 2】 Names and Details', group: 'Director 1', fields: [{ label: 'Full Name (including any alias) / 名前', value: '田中 太郎' }] },
  ],
  cdd: [{ name: '田中 太郎', role: 'Director', meeting: 'SCS office', date: '2026-12-05' }],
  snapshotHtml: '<!doctype html><html><body>filled</body></html>',
  files: [{ name: '../../passport.pdf', type: 'application/pdf', dataUrl: 'data:application/pdf;base64,' + png }],
  hp: '',
};
const post = { postData: { contents: JSON.stringify(payload), length: 9000, type: 'text/plain' }, parameter: {} };
const out = sandbox.doPost(post);
assert(out.mime === 'JS');
assert(out.text.startsWith('__scs({"received":true,"ok":true'), out.text);
assert.strictEqual(sent.length, 1, 'one mail');
const m = sent[0];
assert.strictEqual(m.to, 'blueyanx_bubble@hotmail.com');
assert.strictEqual(m.replyTo, 'taro@example.jp');
assert(m.subject.includes('Tanaka Pte. Ltd.') && m.subject.includes('Taro Tanaka'), m.subject);
assert(m.htmlBody.includes('田中 太郎'), 'JP value present');
assert(m.htmlBody.includes('&lt;Company&gt;'), 'value escaped');
assert(!m.htmlBody.includes('<b>SCS</b>'), 'message escaped');
assert(m.htmlBody.includes('CDD Arrangement') && m.htmlBody.includes('2026-12-05'), 'cdd table');
assert.strictEqual(m.attachments.length, 2);
assert.strictEqual(m.attachments[1].name, 'passport.pdf', 'path stripped: ' + m.attachments[1].name);
assert.strictEqual(m.attachments[0].type, 'text/html');

// receipt polling
const st = sandbox.doGet({ parameter: { action: 'status', id: 'test-1', callback: 'cb9' } });
assert.strictEqual(st.text, 'cb9({"received":true,"ok":true,"to":"blueyanx_bubble@hotmail.com","attachments":2});');
assert.strictEqual(sandbox.doGet({ parameter: { action: 'status', id: 'nope', callback: 'x' } }).text, 'x({"received":false});');
assert.strictEqual(sandbox.doGet({ parameter: { callback: 'not valid!' } }).text, '__scs({"ok":true,"receiver":"blueyanx_bubble@hotmail.com"});');

// rejections
const bad = p => JSON.parse(sandbox.doPost({ postData: { contents: JSON.stringify(p), length: 10 }, parameter: {} }).text.slice(6, -2));
assert.strictEqual(bad({ ...payload, id: 'bad1', sender: { email: 'nope' } }).ok, false);
assert.strictEqual(bad({ ...payload, id: 'bad2', files: [{ name: 'evil.exe', dataUrl: 'data:x;base64,' + png }] }).ok, false);
assert.strictEqual(bad({ ...payload, id: 'bad3', sections: 'nope' }).ok, false);
sent.length = 0;
sandbox.doPost({ postData: { contents: JSON.stringify({ ...payload, id: 'hp1', hp: 'bot' }), length: 10 }, parameter: {} });
assert.strictEqual(sent.length, 0, 'honeypot sends nothing');
assert.strictEqual(sandbox.doPost({ postData: null, parameter: {} }).text.includes('"ok":false'), true);
console.log('CODE_GS_TEST_OK mails=' + 1);
