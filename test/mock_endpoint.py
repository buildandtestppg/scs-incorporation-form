#!/usr/bin/env python3
"""Local stand-in for the Apps Script web app, for end-to-end testing the page without Google.
Serves site/ plus:  GET /exec?action=status&id=..&callback=..  → JSONP receipt;  POST /exec → store payload, remember id.
Also overrides /config.js so the page talks to this mock. Usage: python3 test/mock_endpoint.py [port]"""
import json, pathlib, sys
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from urllib.parse import urlparse, parse_qs

HERE = pathlib.Path(__file__).resolve().parent
SITE = HERE.parent / "site"
PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8765
seen = {}


class H(SimpleHTTPRequestHandler):
    def __init__(self, *a, **k):
        super().__init__(*a, directory=str(SITE), **k)

    def log_message(self, fmt, *args):
        sys.stderr.write("MOCK " + fmt % args + "\n")

    def _jsonp(self, obj):
        q = parse_qs(urlparse(self.path).query)
        cb = (q.get("callback") or ["__scs"])[0]
        body = f"{cb}({json.dumps(obj)});".encode("utf-8")
        self.send_response(200)
        self.send_header("Content-Type", "application/javascript")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        u = urlparse(self.path)
        if u.path == "/config.js":
            body = f"window.SCS_FORM = {{ endpoint: 'http://127.0.0.1:{PORT}/exec' }};".encode("utf-8")
            self.send_response(200)
            self.send_header("Content-Type", "application/javascript")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
            return
        if u.path == "/exec":
            q = parse_qs(u.query)
            if (q.get("action") or ["ping"])[0] == "status":
                self._jsonp(seen.get((q.get("id") or [""])[0], {"received": False}))
            else:
                self._jsonp({"ok": True, "receiver": "mock"})
            return
        if u.path == "/_last":
            body = pathlib.Path(HERE / "last_payload.json").read_bytes()
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
            return
        super().do_GET()

    def do_POST(self):
        n = int(self.headers.get("Content-Length") or 0)
        raw = self.rfile.read(n)
        p = json.loads(raw.decode("utf-8"))
        (HERE / "last_payload.json").write_bytes(raw)
        out = {"received": True, "ok": True, "to": "mock", "attachments": 1 + len(p.get("files", []))}
        seen[p["id"]] = out
        self._jsonp(out)


if __name__ == "__main__":
    print(f"MOCK_SERVING {SITE} on http://127.0.0.1:{PORT}/ (exec → mock Apps Script)", flush=True)
    ThreadingHTTPServer(("127.0.0.1", PORT), H).serve_forever()
