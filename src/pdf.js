/* Completed-form PDF builder — jsPDF + the subsetted Arial Unicode TrueType font (fonts/scs-jp.ttf).
 * Both are loaded lazily on first Send. Inlined into index.html. Exposes window.SCS_PDF.build(payload, progress) → Promise<Blob>. */
(function () {
  'use strict';
  const FONT_URL = 'fonts/scs-jp.ttf', JSPDF_URL = 'vendor/jspdf.umd.min.js';
  const NO_LINE_START = new Set(Array.from('、。，．・：；）」』】〕〉》”’！？…ー'));
  let fontPromise = null, pdfPromise = null;

  function loadScript(src) {
    return new Promise((res, rej) => {
      if (window.jspdf && window.jspdf.jsPDF) return res();
      const s = document.createElement('script');
      s.src = src; s.onload = () => res(); s.onerror = () => rej(new Error('Could not load ' + src));
      document.head.appendChild(s);
    });
  }
  function toBase64(buf) {
    const bytes = new Uint8Array(buf); let bin = '';
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(bin);
  }
  function loadFont() {
    if (!fontPromise) fontPromise = fetch(FONT_URL).then(r => { if (!r.ok) throw new Error('Could not load the font'); return r.arrayBuffer(); }).then(toBase64);
    return fontPromise;
  }
  function loadJsPdf() { if (!pdfPromise) pdfPromise = loadScript(JSPDF_URL); return pdfPromise; }

  // CJK-aware wrapping on jsPDF's real metrics: Latin breaks at spaces, CJK anywhere, closing punctuation never starts a line
  function wrap(doc, text, width) {
    const out = [];
    String(text == null ? '' : text).split('\n').forEach(para => {
      let line = '';
      for (const ch of Array.from(para)) {
        const trial = line + ch;
        if (!line || doc.getTextWidth(trial) <= width || NO_LINE_START.has(ch)) { line = trial; continue; }
        const sp = line.lastIndexOf(' ');
        if (sp > line.length * 0.4 && !/[\u3000-\u9fff\uff00-\uffef]/.test(ch)) { out.push(line.slice(0, sp)); line = line.slice(sp + 1) + ch; }
        else { out.push(line); line = ch; }
      }
      out.push(line);
    });
    return out;
  }

  async function build(payload, progress) {
    progress = progress || function () {};
    progress('Loading PDF engine…'); await loadJsPdf();
    progress('Loading fonts…'); await loadFont();
    progress('Creating the PDF…'); await new Promise(r => setTimeout(r, 40));
    const doc = new window.jspdf.jsPDF({ unit: 'mm', format: 'a4', compress: true });
    doc.addFileToVFS('scs-jp.ttf', await loadFont()); doc.addFont('scs-jp.ttf', 'SCS', 'normal'); doc.setFont('SCS');

    const W = 210, H = 297, M = 14, CW = W - 2 * M, BOTTOM = H - 18, LH = 4.4;
    const C = { bar: [36, 73, 95], sub: [23, 76, 72], text: [23, 45, 60], muted: [80, 100, 112], box: [245, 248, 249], line: [200, 214, 219], accent: [116, 188, 176], white: [255, 255, 255], subbg: [229, 242, 239] };
    const fill = c => doc.setFillColor(c[0], c[1], c[2]), stroke = c => doc.setDrawColor(c[0], c[1], c[2]), color = c => doc.setTextColor(c[0], c[1], c[2]);
    const sender = payload.sender || {}, company = payload.company || '';
    const when = new Date(payload.sentAt || Date.now()).toLocaleString();
    const ref = String(payload.id || '').slice(0, 8);
    let y = 0, page = 1;
    const footer = () => {
      doc.setFontSize(7.5); color(C.muted);
      doc.text('Incorporation Information Request  ·  submitted ' + when + '  ·  ref ' + ref, M, H - 9);
      doc.text('Page ' + page + ' of {total_pages_count_string}', W - M, H - 9, { align: 'right' });
    };
    const newPage = () => { doc.addPage(); page++; y = 22; footer(); };
    const ensure = h => { if (y + h > BOTTOM) newPage(); };
    const SIZE = { title: 10.5, sub: 9, label: 8.5, value: 9 };

    // page 1 band
    fill(C.bar); doc.rect(0, 0, W, 32, 'F'); fill(C.accent); doc.rect(0, 32, W, 1.5, 'F');
    color(C.white); doc.setFontSize(17); doc.text('Incorporation Information Request', M, 14);
    doc.setFontSize(10); doc.text('Corporate shareholder / 法人株主用', M, 21);
    doc.setFontSize(8.5); doc.text('Completed form submitted by ' + (sender.name || '') + ' <' + (sender.email || '') + '>' + (company ? '   ·   ' + company : ''), M, 27.5);
    y = 42; footer();

    let lastTitle = '', barPage = -1;
    for (const sec of payload.sections) {
      doc.setFontSize(SIZE.title);
      const titleLines = wrap(doc, sec.title, CW - 6), hh = 6 + titleLines.length * 5;
      if (sec.title === lastTitle && page === barPage) ensure((sec.group ? 23 : 0) + 14);   // same section continues on this page
      else if (y + hh + 3 + (sec.group ? 23 : 0) + 14 > BOTTOM) newPage();                 // reserve bar + caption + a first row
      if (sec.title !== lastTitle || page !== barPage) {              // one bar per section, repeated after a page break
        fill(C.bar); doc.rect(M, y, CW, hh, 'F'); color(C.white);
        titleLines.forEach((l, i) => doc.text(l, M + 3, y + 6.3 + i * 5));
        y += hh + 3;
        lastTitle = sec.title; barPage = page;
      }
      if (sec.group) {
        doc.setFontSize(SIZE.sub);
        ensure(9 + 14);
        fill(C.subbg); doc.rect(M, y, CW, 7, 'F'); fill(C.sub); doc.rect(M, y, 1.5, 7, 'F');
        color(C.sub); doc.text(sec.group, M + 4, y + 4.8);
        y += 9;
      }
      for (const f of sec.fields) {
        doc.setFontSize(SIZE.label); const labels = wrap(doc, f.label, 82);
        doc.setFontSize(SIZE.value); const values = wrap(doc, f.value || '—', CW - 86 - 6);
        const rh = Math.max(labels.length, values.length) * LH + 4;
        ensure(rh + 2.5);
        doc.setFontSize(SIZE.label); color(C.text); labels.forEach((l, i) => doc.text(l, M, y + 5.7 + i * LH));
        fill(C.box); stroke(C.line); doc.setLineWidth(0.2); doc.rect(M + 86, y, CW - 86, rh, 'FD');
        doc.setFontSize(SIZE.value); color(C.text); values.forEach((l, i) => doc.text(l, M + 89, y + 5.7 + i * LH));
        y += rh + 2.2;
      }
      y += 3;
    }

    if (payload.cdd && payload.cdd.length) {
      doc.setFontSize(SIZE.title); ensure(26);
      doc.setFontSize(10.5); color(C.sub); doc.text('CDD Arrangement', M, y + 5); y += 9;
      const cols = [55, 38, 48, CW - 55 - 38 - 48], heads = ['Name', 'Role', 'Meeting type', 'Proposed date'];
      fill(C.bar); doc.rect(M, y, CW, 7, 'F'); color(C.white); doc.setFontSize(8.5);
      let x = M; heads.forEach((h, i) => { doc.text(h, x + 2, y + 4.8); x += cols[i]; });
      y += 7;
      doc.setFontSize(8.5);
      for (const r of payload.cdd) {
        const cells = [r.name, r.role, r.meeting, r.date].map((v, i) => wrap(doc, v || '—', cols[i] - 4));
        const rh = Math.max(...cells.map(c => c.length)) * LH + 3;
        ensure(rh + 1);
        stroke(C.line); doc.setLineWidth(0.2); doc.rect(M, y, CW, rh);
        x = M; doc.setFontSize(8.5); color(C.text);
        cells.forEach((lines, i) => { if (i) { doc.line(x, y, x, y + rh); } lines.forEach((l, j) => doc.text(l, x + 2, y + 4.4 + j * LH)); x += cols[i]; });
        y += rh + 1;
      }
      y += 4;
    }

    const files = (payload.files || []);
    ensure(6 * (files.length + 1) + 4);
    doc.setFontSize(8.5); color(C.muted);
    doc.text(files.length ? 'Files attached by the client:' : 'No files attached by the client.', M, y + 5); y += 6;
    doc.setFontSize(8.5); color(C.text);
    files.forEach(f => { doc.text('· ' + f.name + ' (' + Math.max(1, Math.round((f.size || 0) / 1024)) + ' KB)', M + 3, y + 5); y += 6; });

    if (payload.sender && payload.sender.message) {
      const lines = wrap(doc, payload.sender.message, CW - 6);
      ensure(lines.length * LH + 12);
      y += 2; fill(C.subbg); doc.rect(M, y, CW, lines.length * LH + 9, 'F');
      doc.setFontSize(8.5); color(C.sub); doc.text('Message to SCS', M + 3, y + 5.5);
      doc.setFontSize(9); color(C.text); lines.forEach((l, i) => doc.text(l, M + 3, y + 10 + i * LH));
      y += lines.length * LH + 12;
    }

    doc.putTotalPages('{total_pages_count_string}');
    return doc.output('blob');
  }
  window.SCS_PDF = { build, wrap };
})();
