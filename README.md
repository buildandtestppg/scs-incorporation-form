# SCS Incorporation Information Request — hosted form with email submission

Client-facing form (bilingual JP/EN, from `Incorporation_Information_Request_6.html`) hosted on GitHub Pages:
**https://buildandtestppg.github.io/scs-incorporation-form/**

- `site/` — what gets published: `index.html` (built), `config.js` (endpoint).
- `src/` + `build_site.py` — the "Send the completed form" module inlined into the original HTML (`python3 build_site.py`).
- `apps-script/Code.gs` — Google Apps Script receiving endpoint (emails the submission to the receiver). Deploy once — see `SETUP.md`.
- `test/mock_endpoint.py` — local stand-in for the Apps Script; `test/test_code_gs.js` — unit test of the script (Node).

Data path: client browser → your Google account (Apps Script) → receiver inbox. No third-party form service.
