# Setup — one-time, ~2 minutes (in the Google account that should send the emails)

The form is live at **https://buildandtestppg.github.io/scs-incorporation-form/**. Until step 5 is done its
**Send** button says "not connected yet" (the form still works for Print / Save as PDF).

1. Open **https://script.new** → a new "Untitled project" opens with a file `Code.gs`.
2. Open [`apps-script/Code.gs`](apps-script/Code.gs) → **Raw** → copy *everything*. Select all in the editor, delete, paste.
   - `RECEIVER` is already `blueyanx_bubble@hotmail.com` (line near the top) — change it there if needed.
3. Click the disk icon (Save). Name it e.g. *SCS Incorporation Form*.
4. **Deploy ▸ New deployment** → ⚙ (select type) → **Web app** → Execute as **Me**, Who has access **Anyone** → **Deploy**.
   Google asks to authorize → *Review permissions* → pick the account → *Go to … (unsafe)* → *Allow*.
   (The script sends email on your behalf — that is all it does.)
5. Copy the **Web app URL** (`https://script.google.com/macros/s/…/exec`) and paste it into [`site/config.js`](site/config.js)
   as `endpoint` → commit (or just send the URL to Hermes). The site redeploys in ~1 minute.
6. Test: open the form, fill a few fields, **Send the completed form** → the email with the PDF arrives at the receiver
   (first mail may land in Junk — mark the sender as safe).

## What the client sees
- Client fills the form, presses **Send the completed form**, enters name + email (SCS replies to it), optionally adds
  supporting documents (≤ 9 MB). The page generates a **PDF of the completed form** (Japanese included) by itself.
- SCS receives: subject `Incorporation Information Request — <company> — <client>`, body = all completed fields as a table
  grouped by section, attachments = the PDF + the client's files. **Reply-To = the client.**
- Data path: client browser → your Google account → receiver inbox. Nothing else in between; only a 10-minute delivery
  receipt is stored (`CacheService`).

## If something breaks
- "Could not confirm delivery": open the Web app URL (step 5). If it asks to log in, the deployment's access is not
  "Anyone" — Deploy ▸ Manage deployments ✏️ ▸ Who has access.
- After editing `Code.gs`: Deploy ▸ Manage deployments ✏️ ▸ Version: *New version* ▸ Deploy (URL stays the same).
- Daily limit: ~100 mails/day on a Gmail account (Workspace: 1,500).

## Alternatives (no deployment) — measured 30 Nov 2026, kept in the page as options
- `provider: 'web3forms'` + `web3forms: '<access key>'` — access key is free (web3forms.com, emailed to you), fast (50 ms),
  but **attachments require their paid plan** → the PDF would not be attached, only the fields table.
- `provider: 'formsubmit'` + `formsubmit: '<address>'` — no account, PDF attached, but **40–95 s per send** from Singapore
  and one activation click by the receiver.

## Editing the form
Edit the wording in `../incorporation-form-pdf/source_v6.html` (the original HTML) and run `python3 build_site.py`, then
commit. To change the receiver address, edit `RECEIVER` in `apps-script/Code.gs` (redeploy) or `site/config.js`.
