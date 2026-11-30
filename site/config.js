// SCS incorporation form — runtime configuration (loaded by index.html).
// provider 'formsubmit' (default): no deployment. The completed form (generated PDF + the fields) is emailed to
//   `formsubmit` via formsubmit.co. The receiver activates the address once by clicking the link in FormSubmit's
//   activation email (sent on the first submission); after that every submission lands in the inbox.
// provider 'apps-script': private route through your own Google account — deploy apps-script/Code.gs (SETUP.md),
//   set `endpoint` to the Web app URL and provider: 'apps-script'.
window.SCS_FORM = {
  provider: 'formsubmit',
  formsubmit: 'blueyanx_bubble@hotmail.com',
  endpoint: ''
};
