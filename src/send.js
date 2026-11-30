/* SCS Incorporation Information Request — "Send the completed form" module (v1).
 * Posts the completed form (JSON + a standalone HTML snapshot + optional files) to a Google Apps Script
 * web app (window.SCS_FORM.endpoint in config.js), then polls the script for a delivery receipt (JSONP). */
(function () {
  'use strict';
  const cfg = window.SCS_FORM || {};
  const ENDPOINT = String(cfg.endpoint || '').trim();
  const MAX_FILE_BYTES = 15 * 1024 * 1024;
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
    if (head && head.tagName === 'DIV' && !/^select$/i.test(c.tagName)) t = lines(head.textContent).join(' / ') + ' — ' + t;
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

  // ---------------------------------------------------------------- standalone HTML copy of the completed form
  function buildSnapshot(sender) {
    const root = document.documentElement.cloneNode(true);
    const overlay = root.querySelector('#send-overlay'); if (overlay) overlay.remove();
    const src = $$('input, select, textarea').filter(c => !c.closest('#send-overlay'));
    const dst = $$('input, select, textarea', root);
    src.forEach((c, i) => {
      const d = dst[i]; if (!d) return;
      if (d.tagName === 'TEXTAREA') d.textContent = c.value;
      else if (d.tagName === 'SELECT') Array.prototype.forEach.call(d.options, (op, j) => {
        if (c.options[j] && c.options[j].selected) op.setAttribute('selected', ''); else op.removeAttribute('selected');
      });
      else if (d.type !== 'file' && d.type !== 'checkbox' && d.type !== 'radio') d.setAttribute('value', c.value);
    });
    $$('.print-value', root).forEach(n => n.remove());
    const body = root.querySelector('body'); body.classList.add('scs-snapshot');
    const banner = root.ownerDocument.createElement('div');
    banner.className = 'snapshot-banner';
    banner.textContent = 'Submitted copy — sent by ' + sender.name + ' <' + sender.email + '> on ' + new Date().toLocaleString() +
      '. Open “1) Questionnaire” to view the entries; Print / Save as PDF keeps a PDF copy.';
    body.insertBefore(banner, body.firstChild);
    return '<!doctype html>\n' + root.outerHTML;
  }
  function readFile(f) {
    return new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve({ name: f.name, type: f.type || 'application/octet-stream', size: f.size, dataUrl: r.result });
      r.onerror = () => reject(new Error('Could not read ' + f.name));
      r.readAsDataURL(f);
    });
  }
  async function buildPayload(sender, files, hp) {
    const { sections, cdd } = collect();
    const id = (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(16).slice(2);
    return {
      v: 1, id, sentAt: new Date().toISOString(),
      sender: { name: sender.name, email: sender.email, message: sender.message },
      form: 'Incorporation Information Request — Corporate shareholder',
      company: companyFrom(sections), sections, cdd,
      snapshotHtml: buildSnapshot(sender), files: files || [], hp: hp || ''
    };
  }

  // ---------------------------------------------------------------- transport: no-cors POST, then JSONP receipt polling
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
  async function send(payload) {
    await fetch(ENDPOINT, {
      method: 'POST', mode: 'no-cors',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(payload)
    });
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
      (cdd.length ? ', ' + cdd.length + ' CDD arrangement row' + (cdd.length === 1 ? '' : 's') : '');
  }
  function open() { overlay.hidden = false; el.summary.textContent = summary(); if (!ENDPOINT) setStatus('warn', 'Sending is not connected yet — please use Print / Save as PDF and email the file instead.'); el.name.focus(); }
  function close() { overlay.hidden = true; }
  async function submit() {
    if (!ENDPOINT || el.submit.disabled) return;
    const email = clean(el.email.value);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) { setStatus('err', 'Please enter a valid email address — we reply to it.'); el.email.focus(); return; }
    const files = Array.prototype.slice.call(el.files.files || []);
    const total = files.reduce((a, f) => a + f.size, 0);
    if (total > MAX_FILE_BYTES) { setStatus('err', 'Attachments total ' + (total / 1048576).toFixed(1) + ' MB — please keep them under 15 MB.'); return; }
    el.submit.disabled = true; setStatus('', 'Reading files…');
    try {
      const data = [];
      for (const f of files) data.push(await readFile(f));
      const payload = await buildPayload({ name: clean(el.name.value), email, message: el.message.value.trim() }, data, el.hp.value);
      setStatus('', 'Sending…');
      const res = await send(payload);
      setStatus('ok', '✓ Sent — reference ' + payload.id.slice(0, 8) + '. SCS will confirm receipt at ' + email + '. You can close this window.');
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
  window.SCS = { collect, buildPayload, buildSnapshot, open, configured: !!ENDPOINT, endpoint: ENDPOINT };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
