/**
 * SCS Global Professionals — Incorporation Information Request: receiving endpoint.
 *
 * Receives the completed form (JSON) from the hosted page and emails it to RECEIVER:
 *   • the email body lists every completed item grouped by section (readable on a phone),
 *   • attached: a standalone HTML copy of the completed form (open in a browser → Print / Save as PDF)
 *     plus any files the client attached.
 * Reply-To is the client's address, so SCS can answer directly.
 *
 * One-time deploy (in the Google account that should send the mail):
 *   Deploy ▸ New deployment ▸ ⚙ Web app ▸ Execute as: Me ▸ Who has access: Anyone ▸ Deploy ▸ Authorize.
 *   Copy the Web app URL (…/exec) into site/config.js → endpoint.  Test: open the URL in a browser → {"ok":true,…}.
 */
const RECEIVER = 'blueyanx_bubble@hotmail.com';   // where completed forms land
const CC = '';                                     // optional, comma-separated
const SUBJECT_PREFIX = 'Incorporation Information Request';
const MAX_BYTES = 20 * 1024 * 1024;                // whole payload
const MAX_ATTACHMENT_BYTES = 18 * 1024 * 1024;     // decoded client files in total (Gmail limit 25 MB)
const ALLOWED_EXT = ['pdf', 'jpg', 'jpeg', 'png', 'heic', 'gif', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'txt', 'csv', 'zip'];

// ------------------------------------------------------------------ HTTP
function key_(id) { return 'scs:' + String(id || '').slice(0, 64); }
function jsonp(e, obj) {
  const cb = /^[A-Za-z_$][\w$]{0,40}$/.test(e && e.parameter && e.parameter.callback || '') ? e.parameter.callback : '__scs';
  return ContentService.createTextOutput(cb + '(' + JSON.stringify(obj) + ');').setMimeType(ContentService.MimeType.JAVASCRIPT);
}
function doGet(e) {
  const action = String((e && e.parameter && e.parameter.action) || 'ping');
  if (action === 'status') {
    const raw = CacheService.getScriptCache().get(key_(e.parameter.id));
    return jsonp(e, raw ? JSON.parse(raw) : { received: false });
  }
  return jsonp(e, { ok: true, receiver: RECEIVER });
}
function doPost(e) {
  let id = '';
  try {
    const body = e.postData && e.postData.contents;
    if (!body) throw new Error('empty body');
    if (e.postData.length > MAX_BYTES) throw new Error('payload too large');
    const p = JSON.parse(body);
    id = p.id;
    const cache = CacheService.getScriptCache();
    if (p.hp) { cache.put(key_(id), JSON.stringify({ received: true, ok: true }), 600); return jsonp(e, { ok: true }); }   // honeypot: pretend success
    const out = deliver_(p);
    cache.put(key_(id), JSON.stringify(out), 600);
    return jsonp(e, out);
  } catch (err) {
    const msg = String(err && err.message || err);
    try { CacheService.getScriptCache().put(key_(id), JSON.stringify({ received: true, ok: false, error: msg }), 600); } catch (ignore) {}
    return jsonp(e, { received: true, ok: false, error: msg });
  }
}

// ------------------------------------------------------------------ mail
function esc_(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch])); }
function safeName_(s, fallback) {
  const base = String(s || '').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80);
  return base || fallback;
}
function deliver_(p) {
  const sender = p.sender || {};
  const email = String(sender.email || '').trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) throw new Error('invalid sender email');
  if (!Array.isArray(p.sections)) throw new Error('invalid payload');
  const company = String(p.company || '').slice(0, 120);
  const name = String(sender.name || '').slice(0, 120);
  const when = String(p.sentAt || '').slice(0, 16).replace('T', ' ');
  const subject = SUBJECT_PREFIX + (company ? ' — ' + company : '') + (name ? ' — ' + name : '') + (when ? ' — ' + when : '');

  let rows = '';
  p.sections.forEach(sec => {
    if (!Array.isArray(sec.fields)) return;
    rows += '<h3 style="margin:18px 0 6px;font-size:14px;color:#173b4c">' + esc_(sec.title) + (sec.group ? ' › ' + esc_(sec.group) : '') + '</h3>' +
      '<table cellpadding="6" cellspacing="0" style="border-collapse:collapse;width:100%;font-size:13px">';
    sec.fields.forEach(f => {
      rows += '<tr><td style="border-top:1px solid #ddd;width:38%;vertical-align:top;color:#333">' + esc_(f.label) + '</td>' +
        '<td style="border-top:1px solid #ddd;white-space:pre-wrap">' + esc_(f.value) + '</td></tr>';
    });
    rows += '</table>';
  });
  if (Array.isArray(p.cdd) && p.cdd.length) {
    rows += '<h3 style="margin:18px 0 6px;font-size:14px;color:#173b4c">CDD Arrangement</h3><table cellpadding="6" cellspacing="0" style="border-collapse:collapse;width:100%;font-size:13px">' +
      '<tr style="background:#f3f7f9"><td style="border:1px solid #ddd">Name</td><td style="border:1px solid #ddd">Role</td><td style="border:1px solid #ddd">Meeting type</td><td style="border:1px solid #ddd">Proposed date</td></tr>' +
      p.cdd.map(r => '<tr><td style="border:1px solid #ddd">' + esc_(r.name) + '</td><td style="border:1px solid #ddd">' + esc_(r.role) + '</td><td style="border:1px solid #ddd">' + esc_(r.meeting) + '</td><td style="border:1px solid #ddd">' + esc_(r.date) + '</td></tr>').join('') +
      '</table>';
  }
  const html = '<div style="font-family:Arial,Helvetica,sans-serif;max-width:800px">' +
    '<h2 style="margin:0 0 4px">' + esc_(subject) + '</h2>' +
    '<p style="color:#555;margin:0 0 10px">Sent by <b>' + esc_(name) + '</b> &lt;<a href="mailto:' + esc_(email) + '">' + esc_(email) + '</a>&gt;' +
    (sender.message ? '<br>Message: ' + esc_(sender.message) : '') + '</p>' +
    '<p style="color:#888;font-size:12px">Attached: a copy of the completed form (HTML — open it in a browser and use Print / Save as PDF)' +
    (p.files && p.files.length ? ' and ' + p.files.length + ' file(s) the client attached' : '') + '.</p>' + rows + '</div>';

  const attachments = [];
  const pdfB64 = String(p.pdf || '').split(',')[1] || '';
  if (pdfB64) attachments.push(Utilities.newBlob(Utilities.base64Decode(pdfB64), 'application/pdf', safeName_(company, 'form') + ' — completed form.pdf'));
  else if (p.snapshotHtml) attachments.push(Utilities.newBlob(String(p.snapshotHtml), 'text/html', safeName_(company, 'form') + ' — completed form.html'));
  let total = 0;
  (Array.isArray(p.files) ? p.files : []).forEach(f => {
    const fname = safeName_(String(f.name || '').split(/[\\/]/).pop(), 'file');
    const ext = (fname.split('.').pop() || '').toLowerCase();
    if (ALLOWED_EXT.indexOf(ext) < 0) throw new Error('unsupported file type: .' + ext);
    const b64 = String(f.dataUrl || '').split(',')[1] || '';
    const bytes = Utilities.base64Decode(b64);
    total += bytes.length;
    if (total > MAX_ATTACHMENT_BYTES) throw new Error('attachments too large');
    attachments.push(Utilities.newBlob(bytes, String(f.type || 'application/octet-stream'), fname));
  });

  MailApp.sendEmail({
    to: RECEIVER,
    cc: CC || undefined,
    replyTo: email,
    subject: subject,
    htmlBody: html,
    name: 'SCS Incorporation Form',
    attachments: attachments
  });
  return { received: true, ok: true, to: RECEIVER, attachments: attachments.length };
}
