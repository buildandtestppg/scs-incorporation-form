#!/usr/bin/env python3
"""Local stand-in for the email back-end, for end-to-end testing the page without Google or FormSubmit.
Serves site/ and overrides /config.js so the page talks to this mock.
  MOCK_PROVIDER=formsubmit (default)  POST /formsubmit/ajax/<x>  multipart (fields + attachment PDF) → JSON {"success": "Email sent!"}
  MOCK_PROVIDER=apps-script            POST /exec JSON + GET /exec?action=status&id=..&callback=.. → JSONP receipt
Received parts are stored: test/last_formsubmit.json (+ test/upload_*), test/last_payload.json.
Usage: MOCK_PROVIDER=formsubmit python3 test/mock_endpoint.py [port]"""
import email, email.policy, json, os, pathlib, re, sys
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from urllib.parse import urlparse, parse_qs

HERE = pathlib.Path(__file__).resolve().parent
SITE = HERE.parent / "site"
PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8765
PROVIDER = os.environ.get("MOCK_PROVIDER", "formsubmit")
seen = {}


class H(SimpleHTTPRequestHandler):
    def __init__(self, *a, **k):
        super().__init__(*a, directory=str(SITE), **k)

    def log_message(self, fmt, *args):
        sys.stderr.write("MOCK " + fmt % args + "\n")

    def _send(self, body, ctype):
        self.send_response(200)
        self.send_header("Content-Type", ctype)
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _jsonp(self, obj):
        q = parse_qs(urlparse(self.path).query)
        cb = (q.get("callback") or ["__scs"])[0]
        self._send(f"{cb}({json.dumps(obj)});".encode("utf-8"), "application/javascript")

    def _config(self):
        if PROVIDER == "apps-script":
            js = f"window.SCS_FORM = {{ provider: 'apps-script', endpoint: 'http://127.0.0.1:{PORT}/exec' }};"
        else:
            js = f"window.SCS_FORM = {{ provider: 'formsubmit', formsubmit: 'http://127.0.0.1:{PORT}/formsubmit/ajax/test@example.com' }};"
        self._send(js.encode("utf-8"), "application/javascript")

    def do_GET(self):
        u = urlparse(self.path)
        if u.path == "/config.js":
            return self._config()
        if u.path == "/exec":
            q = parse_qs(u.query)
            if (q.get("action") or ["ping"])[0] == "status":
                return self._jsonp(seen.get((q.get("id") or [""])[0], {"received": False}))
            return self._jsonp({"ok": True, "receiver": "mock"})
        if u.path in ("/_last", "/_last_formsubmit"):
            name = "last_formsubmit.json" if u.path.endswith("formsubmit") else "last_payload.json"
            return self._send(pathlib.Path(HERE / name).read_bytes(), "application/json")
        super().do_GET()

    def _multipart(self, raw):
        ctype = self.headers.get("Content-Type", "")
        policy = email.policy.HTTP.clone(utf8=True)          # browsers send raw UTF-8 in headers and text parts
        msg = email.message_from_bytes(("Content-Type: " + ctype + "\r\nMIME-Version: 1.0\r\n\r\n").encode() + raw, policy=policy)
        fields, files = [], []
        for i, part in enumerate(msg.iter_parts()):
            name = part.get_param("name", header="content-disposition")
            fname = part.get_filename()
            data = part.get_payload(decode=True) or b""
            if fname:
                safe = re.sub(r"[^A-Za-z0-9._ -]", "_", fname)[:60]
                (HERE / f"upload_{len(files)}_{safe}").write_bytes(data)
                files.append({"field": name, "name": fname, "type": part.get_content_type(), "size": len(data), "head": data[:8].decode("latin1")})
            else:
                fields.append({"name": name, "value": data.decode("utf-8", "replace")})
        return fields, files

    def do_POST(self):
        n = int(self.headers.get("Content-Length") or 0)
        raw = self.rfile.read(n)
        u = urlparse(self.path)
        if u.path.startswith("/formsubmit/ajax/"):
            fields, files = self._multipart(raw)
            (HERE / "last_formsubmit.json").write_text(json.dumps({"fields": fields, "files": files, "to": u.path.rsplit("/", 1)[-1]}, ensure_ascii=False, indent=1), encoding="utf-8")
            return self._send(b'{"success": "Email sent!"}', "application/json")
        p = json.loads(raw.decode("utf-8"))
        (HERE / "last_payload.json").write_bytes(raw)
        out = {"received": True, "ok": True, "to": "mock", "attachments": 1 + len(p.get("files", []))}
        seen[p["id"]] = out
        self._jsonp(out)


if __name__ == "__main__":
    print(f"MOCK_SERVING {SITE} on http://127.0.0.1:{PORT}/ (provider: {PROVIDER})", flush=True)
    ThreadingHTTPServer(("127.0.0.1", PORT), H).serve_forever()
