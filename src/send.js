/* SCS Incorporation Information Request — "Send the completed form" module (v2).
 * On Send: collects every filled field, builds a PDF of the completed form (src/pdf.js), and emails it to SCS via
 *   provider 'formsubmit'  → FormSubmit AJAX endpoint (no deployment; receiver activates once by clicking a link), or
 *   provider 'apps-script' → a Google Apps Script web app (window.SCS_FORM.endpoint, see SETUP.md) with receipt polling.
 * Configuration lives in config.js (window.SCS_FORM). */
(function () {
  'use strict';
  const cfg = window.SCS_FORM || {};
  const PROVIDER = cfg.provider || (cfg.formsubmit ? 'formsubmit' : (cfg.endpoint ? 'apps-script' : ''));
  const FORMSUBMIT = String(cfg.formsubmit || '').trim();
  const ENDPOINT = PROVIDER === 'formsubmit'
    ? (/^https?:\/\//i.test(FORMSUBMIT) ? FORMSUBMIT : (FORMSUBMIT ? 'https://formsubmit.co/ajax/' + encodeURIComponent(FORMSUBMIT) : ''))
    : String(cfg.endpoint || '').trim();
  const MAX_FILE_BYTES = 9 * 1024 * 1024;                      // FormSubmit's total attachment limit is 10 MB
  const SKIP_HIDDEN = '#individual-shareholder-fields[hidden], #corporate-shareholder-fields[hidden], [data-controller-fields][hidden], #send-overlay';
  const $$ = (sel, root) => Array.prototype.slice.call((root || document).querySelectorAll(sel));
  const clean = s => String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
  const lines = s => String(s == null ? '' : s).split('\n').map(clean).filter(Boolean);
  const sleep = ms => new Promise(r => setTimeout(r, ms));

  // ---------------------------------------------------------------- collect the visible, filled controls
  function labelOf(c) {
    if (c.id && c.id.indexOf('detail') === 0) {
      const q = document.getElementById('f' + c.id.slice(6));
      return labelOf(q) + ' — Details';
    }
    const l = c.labels && c.labels[0];
    let t = l ? lines(l.textContent).join(' / ') : clean(c.getAttribute('aria-label') || c.name || c.id);
    const box = c.closest('.field'), head = box && box.firstElementChild;     // e.g. "Proposed Name of Entity" above the 1st/2nd/3rd choice inputs
    if (head && head.tagName === 'DIV' && !/^select$/i.test(c.tagName)) {
      const heading = head.innerHTML.replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '');
      t = lines(heading).join(' / ') + ' — ' + t;
    }
    return t;
  }
  function sectionOf(c) {
    const art = c.closest('article[data-questionnaire-panel]');
    const h = art && art.querySelector('h2');
    return h ? lines(h.textContent)[0] : 'Questionnaire';
  }
  function groupOf(c) {
    const entry = c.closest('.director-entry');
    if (entry) { const lg = entry.querySelector('legend'); if (lg) return clean(lg.textContent); }
    const m = /^f(\d+)$/.exec(c.id || '');
    if (m) {
      const n = +m[1];
      if (n >= 1 && n <= 16) return 'Corporate shareholder / 法人株主';
      if (n >= 118 && n <= 120) return 'Corporate representative / 株主代理人';
      if (n >= 55 && n <= 63) return 'Corporate controller / 法人の支配者';
      if (n >= 64 && n <= 70) return 'Individual controller / 個人の支配者';
      if (n >= 72 && n <= 79) return '① Nominator (legal entity) / ノミネーターが法人の場合';
      if (n >= 80 && n <= 84) return '② Nominator (individual) / ノミネーターが個人の場合';
    }
    if (/^individual-shareholder-/.test(c.id || '')) return 'Individual shareholder / 個人株主';
    if (c.id === 'controller-corporate-email') return 'Corporate controller / 法人の支配者';
    return '';
  }
  function collect() {
    const sections = [], byKey = new Map(), seen = new Map();
    $$('#questionnaire input, #questionnaire select, #questionnaire textarea').forEach(c => {
      if (c.type === 'file' || c.hidden || c.closest(SKIP_HIDDEN)) return;
      const raw = c.tagName === 'SELECT' && c.selectedIndex >= 0 ? c.options[c.selectedIndex].text : c.value;
      const value = String(raw || '').split('\n').map(clean).join('\n').trim();
      if (!value) return;
      const changed = c.tagName === 'SELECT'
        ? !(c.options[c.selectedIndex] && c.options[c.selectedIndex].defaultSelected)
        : c.value !== c.defaultValue;                       // user-entered (vs pre-filled / default option)
      const label = labelOf(c);
      const n = (seen.get(label) || 0) + 1; seen.set(label, n);
      const title = sectionOf(c), group = groupOf(c), k = title + '|' + group;
      if (!byKey.has(k)) { byKey.set(k, sections.length); sections.push({ title, group, fields: [] }); }
      sections[byKey.get(k)].fields.push({ label: n > 1 ? label + ' (' + n + ')' : label, value, changed });
    });
    const cdd = $$('#cdd-dates tbody tr').map(tr => {
      const cells = tr.cells, sel = tr.querySelector('select'), dt = tr.querySelector('input');
      return { name: clean(cells[0] && cells[0].textContent), role: clean(cells[1] && cells[1].textContent), meeting: sel ? sel.value : '', date: dt ? dt.value : '' };
    }).filter(r => r.meeting || r.date);
    return { sections, cdd };
  }
  function companyFrom(sections) {
    let fallback = '';
    for (const sec of sections) for (const f of sec.fields) {
      if (!f.value) continue;
      if (/^(Proposed Name of Entity|Name of Entity)/.test(f.label)) return f.value.split('\n')[0];
      if (!fallback && /^Full Name/.test(f.label)) fallback = f.value.split('\n')[0];
    }
    return fallback;
  }
  function readFile(f) {
    return new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve({ name: f.name, type: f.type || 'application/octet-stream', size: f.size, dataUrl: r.result });
      r.onerror = () => reject(new Error('Could not read ' + f.name));
      r.readAsDataURL(f);
    });
  }
  function blobToDataUrl(b) { return new Promise(res => { const r = new FileReader(); r.onload = () => res(r.result); r.readAsDataURL(b); }); }
  function buildPayload(sender, files, hp) {
    const { sections, cdd } = collect();
    const id = (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(16).slice(2);
    return {
      v: 2, id, sentAt: new Date().toISOString(),
      sender: { name: sender.name, email: sender.email, message: sender.message },
      form: 'Incorporation Information Request — Corporate shareholder',
      company: companyFrom(sections), sections, cdd, files: files || [], hp: hp || ''
    };
  }
  const safeFile = s => String(s || 'form').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60) || 'form';
  const subjectOf = p => 'Incorporation Information Request — ' + (p.company || 'Completed form') + (p.sender.name ? ' — ' + p.sender.name : '');

  // ---------------------------------------------------------------- provider: FormSubmit (AJAX, JSON reply, PDF + files attached)
  function dataUrlToBytes(dataUrl) {
    const i = dataUrl.indexOf(','), b64 = i >= 0 ? dataUrl.slice(i + 1) : dataUrl, bin = atob(b64), out = new Uint8Array(bin.length);
    for (let j = 0; j < bin.length; j++) out[j] = bin.charCodeAt(j);
    return out;
  }
  async function sendFormSubmit(payload, pdfBlob, progress) {
    const fd = new FormData();
    fd.append('_subject', subjectOf(payload)); fd.append('_template', 'table'); fd.append('_captcha', 'false');
    fd.append('_replyto', 'email'); fd.append('_honey', payload.hp || '');
    fd.append('email', payload.sender.email);
    fd.append('Submitted by', (payload.sender.name || '') + ' <' + payload.sender.email + '>');
    fd.append('Submitted at', new Date(payload.sentAt).toLocaleString());
    fd.append('Reference', payload.id.slice(0, 8) + '  ·  The completed form is attached as a PDF.');
    if (payload.sender.message) fd.append('Message', payload.sender.message);
    payload.sections.forEach(sec => {
      const prefix = '[' + sec.title.replace(/^【|】$/g, '') + (sec.group ? ' › ' + sec.group : '') + '] ';
      sec.fields.forEach(f => { if (f.value) fd.append(prefix + f.label, f.value); });
    });
    payload.cdd.forEach((r, i) => fd.append('[CDD Arrangement] row ' + (i + 1), r.name + ' — ' + r.role + ' — ' + r.meeting + ' — ' + r.date));
    fd.append('attachment', pdfBlob, safeFile(payload.company) + ' — completed form.pdf');
    payload.files.forEach(f => fd.append('attachment', new File([dataUrlToBytes(f.dataUrl)], f.name, { type: f.type })));
    progress('Sending…');
    const res = await fetch(ENDPOINT, { method: 'POST', body: fd });
    let json = null;
    try { json = await res.json(); } catch (ignore) { /* non-JSON reply */ }
    const ok = json && (json.success === true || /true|sent/i.test(String(json.success || '')));
    if (!ok) throw new Error((json && json.message) || (res.ok ? 'The email service did not confirm delivery.' : 'The email service answered HTTP ' + res.status + '.'));
    return { provider: 'formsubmit' };
  }

  // ---------------------------------------------------------------- provider: Google Apps Script (no-cors POST, JSONP receipt polling)
  function status(id) {
    return new Promise(resolve => {
      const cb = '__scsStatus' + Date.now();
      let done = false;
      const finish = v => { if (done) return; done = true; delete window[cb]; if (script.parentNode) script.remove(); resolve(v); };
      const script = document.createElement('script');
      window[cb] = finish;
      script.src = ENDPOINT + (ENDPOINT.indexOf('?') >= 0 ? '&' : '?') + 'action=status&id=' + encodeURIComponent(id) + '&callback=' + cb;
      script.onerror = () => finish(null);
      document.head.appendChild(script);
      setTimeout(() => finish(null), 12000);
    });
  }
  async function sendAppsScript(payload, pdfBlob, progress) {
    const body = Object.assign({}, payload, { pdf: await blobToDataUrl(pdfBlob) });
    await fetch(ENDPOINT, { method: 'POST', mode: 'no-cors', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(body) });
    progress('Sending…');
    const t0 = Date.now();
    while (Date.now() - t0 < 45000) {
      const st = await status(payload.id);
      if (st && st.received) { if (st.ok) return st; throw new Error(st.error || 'The server could not send the email.'); }
      await sleep(2500);
    }
    throw new Error('timeout');
  }

  // ---------------------------------------------------------------- dialog
  let overlay, el = {};
  function setStatus(kind, text) { el.status.className = 'send-status ' + (kind || ''); el.status.textContent = text || ''; }
  function summary() {
    const { sections, cdd } = collect();
    const n = sections.reduce((a, s) => a + s.fields.filter(f => f.changed).length, 0);
    if (!n && !cdd.length) return 'Nothing has been filled in yet — the form will be sent as is.';
    return n + ' completed item' + (n === 1 ? '' : 's') + ' in ' + sections.length + ' section group' + (sections.length === 1 ? '' : 's') +
      (cdd.length ? ', ' + cdd.length + ' CDD arrangement row' + (cdd.length === 1 ? '' : 's') : '') + '  ·  a PDF is created automatically.';
  }
  function open() { overlay.hidden = false; el.summary.textContent = summary(); el.name.focus(); }
  function close() { overlay.hidden = true; }
  async function submit() {
    if (!ENDPOINT || el.submit.disabled) return;
    const email = clean(el.email.value);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) { setStatus('err', 'Please enter a valid email address — SCS replies to it.'); el.email.focus(); return; }
    const files = Array.prototype.slice.call(el.files.files || []);
    const total = files.reduce((a, f) => a + f.size, 0);
    if (total > MAX_FILE_BYTES) { setStatus('err', 'Attachments total ' + (total / 1048576).toFixed(1) + ' MB — please keep them under 9 MB.'); return; }
    el.submit.disabled = true; setStatus('', 'Reading files…');
    try {
      const data = [];
      for (const f of files) data.push(await readFile(f));
      const payload = buildPayload({ name: clean(el.name.value), email, message: el.message.value.trim() }, data, el.hp.value);
      const pdfBlob = await window.SCS_PDF.build(payload, t => setStatus('', t));
      const res = PROVIDER === 'formsubmit' ? await sendFormSubmit(payload, pdfBlob, t => setStatus('', t)) : await sendAppsScript(payload, pdfBlob, t => setStatus('', t));
      setStatus('ok', '✓ Sent — reference ' + payload.id.slice(0, 8) + '. A PDF of the completed form was emailed to SCS; they will confirm receipt at ' + email + '. You can close this window.');
      el.files.value = '';
    } catch (err) {
      const msg = err && err.message;
      setStatus('err', '✗ ' + (msg === 'timeout' ? 'Could not confirm delivery — please use Print / Save as PDF and email the file instead.' : (msg || 'Sending failed.')));
    } finally { el.submit.disabled = false; }
  }
  function init() {
    overlay = document.getElementById('send-overlay'); if (!overlay) return;
    el = {
      name: document.getElementById('send-name'), email: document.getElementById('send-email'),
      message: document.getElementById('send-message'), files: document.getElementById('send-files'),
      hp: document.getElementById('send-hp'), summary: document.getElementById('send-summary'),
      status: document.getElementById('send-status'), submit: document.getElementById('send-submit'), cancel: document.getElementById('send-cancel')
    };
    if (!ENDPOINT) { el.submit.disabled = true; setStatus('warn', 'Sending is not connected yet — please use Print / Save as PDF and email the file instead.'); }
    ['send-card', 'send-form', 'send-cdd'].forEach(id => { const b = document.getElementById(id); if (b) b.addEventListener('click', ev => { ev.preventDefault(); open(); }); });
    el.cancel.addEventListener('click', close);
    overlay.addEventListener('click', ev => { if (ev.target === overlay) close(); });
    document.addEventListener('keydown', ev => { if (ev.key === 'Escape' && !overlay.hidden) close(); });
    el.submit.addEventListener('click', submit);
  }
  window.SCS = { collect, buildPayload, open, provider: PROVIDER, configured: !!ENDPOINT, endpoint: ENDPOINT };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
