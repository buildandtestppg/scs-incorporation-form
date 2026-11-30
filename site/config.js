// SCS incorporation form — runtime configuration (loaded by index.html).
// Chosen route: Google Apps Script (your own Google account, free, attaches the generated PDF).
// 1. Deploy apps-script/Code.gs once (SETUP.md, ~2 minutes) and paste the Web app URL below.
// Until `endpoint` is set, the Send button says "not connected yet".
// Alternatives (measured 30 Nov 2026): provider 'formsubmit' + formsubmit: '<address>' — no setup, but 40–95 s per
// send; provider 'web3forms' + web3forms: '<access key>' — fast, but attachments need their paid plan.
window.SCS_FORM = {
  provider: 'apps-script',
  endpoint: ''
};
