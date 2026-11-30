# Setup — one-time, ~2 minutes (in the Google account that should send the emails)

The form page is already hosted at **https://buildandtestppg.github.io/scs-incorporation-form/**.
Until step 6 is done, its **Send** button says "not connected" — the form still works for Print / Save as PDF.

1. Open **https://script.new** → a new "Untitled project" opens with a file `Code.gs`.
2. Open [`apps-script/Code.gs`](apps-script/Code.gs) in this repo → **Raw** → copy everything. Delete the sample code in the editor and paste it.
   - `RECEIVER` is already `blueyanx_bubble@hotmail.com`. Change it there if needed.
3. Click the disk icon (Save). Name the project e.g. *SCS Incorporation Form*.
4. **Deploy ▸ New deployment** → ⚙ (select type) → **Web app** →
   - Execute as: **Me**
   - Who has access: **Anyone**
   - Click **Deploy**. Google asks to authorize → *Review permissions* → pick the account → *Go to … (unsafe)* → *Allow*.
     (The script sends email on your behalf — that is all it does.)
5. Copy the **Web app URL** (`https://script.google.com/macros/s/…/exec`). Open it in a browser tab: you should see
   `__scs({"ok":true,"receiver":"blueyanx_bubble@hotmail.com"});` — that proves the endpoint is live.
6. Edit [`site/config.js`](site/config.js) → paste the URL as `endpoint` (keep the quotes) → commit. The site redeploys in ~1 minute.
7. Test: open the form, fill a few fields, **4) Send the completed form** → the email arrives at the receiver (first mail may land in Junk — mark the sender as safe).

## How it works
- The page posts the completed form (every filled field grouped by section, plus a standalone HTML copy of the filled form, plus any attached files ≤ 15 MB) to the Apps Script.
- The script emails it to `RECEIVER` with **Reply-To = the client's address**. The email body is the readable table; the attachment opens in a browser and prints to PDF.
- Data path: client browser → your Google account (Apps Script) → receiver inbox. No form service in between.
- Nothing is stored beyond a 10-minute delivery receipt (`CacheService`).

## If something breaks
- Send fails with "Could not confirm delivery": open the Web app URL (step 5). If it asks to log in, the deployment's access is not "Anyone" — redeploy (Deploy ▸ Manage deployments ✏️ ▸ Who has access).
- After editing `Code.gs`: Deploy ▸ Manage deployments ✏️ ▸ Version: *New version* ▸ Deploy (the URL stays the same).
- Daily limit: Gmail allows ~100 mails/day per account (Workspace: 1,500).
