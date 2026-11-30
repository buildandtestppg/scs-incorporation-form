# SCS Incorporation Information Request — hosted form that emails a PDF of the completed form

Client-facing form (bilingual JP/EN, from `Incorporation_Information_Request_6.html`) hosted on GitHub Pages:
**https://buildandtestppg.github.io/scs-incorporation-form/**

The client fills the form and presses **Send the completed form**. The page itself generates a **PDF of the completed
form** (typed text, Japanese included — no printing, no attachments needed from the client) and emails it to SCS together
with the fields as a table and any optional supporting documents the client attached (≤ 15 MB).

- `site/` — what gets published: `index.html` (built), `config.js`, `fonts/scs-jp.ttf` (font subset for the PDF), `vendor/jspdf.umd.min.js`.
- `src/` + `build_site.py` — the Send module inlined into the original HTML: `pdf.js` (PDF builder), `send.js` (collect + submit), `send.html`/`send.css` (dialog). Rebuild with `python3 build_site.py`.
- `build_font.py` — rebuilds the font subset (needs fonttools).
- `apps-script/Code.gs` — *optional* private route through your own Google account (see `SETUP.md`).
- `test/` — `mock_endpoint.py` (local stand-in for the email back-end), `e2e_cdp.mjs` (headless-Chrome end-to-end test), `render_pdf.py`, `test_code_gs.js`.

Data path: client browser → your Google account (Google Apps Script, see `SETUP.md`) → SCS inbox. No third-party form
service. (Alternative no-deploy transports — FormSubmit, Web3Forms — are built in but measured worse; see SETUP.md.)
