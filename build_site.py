#!/usr/bin/env python3
"""Build site/index.html: the original form (source_v6.html) + the inlined send module.
Every anchor must match exactly once, so a changed source fails loudly instead of silently dropping a button."""
import pathlib, sys

HERE = pathlib.Path(__file__).resolve().parent
SRC = HERE.parent / "incorporation-form-pdf" / "source_v6.html"
SITE = HERE / "site"
css = (HERE / "src" / "send.css").read_text(encoding="utf-8")
pdfjs = (HERE / "src" / "pdf.js").read_text(encoding="utf-8")
js = (HERE / "src" / "send.js").read_text(encoding="utf-8")
dialog = (HERE / "src" / "send.html").read_text(encoding="utf-8")
html = SRC.read_text(encoding="utf-8")


def once(old, new):
    global html
    n = html.count(old)
    if n != 1:
        sys.exit(f"BUILD_FAIL anchor x{n}: {old[:70]!r}")
    html = html.replace(old, new)


once('<meta name="viewport" content="width=device-width, initial-scale=1">',
     '<meta name="viewport" content="width=device-width, initial-scale=1">'
     '<meta name="robots" content="noindex">'
     '<meta name="description" content="Incorporation Information Request (Corporate shareholder / 法人株主用) — SCS Global Professionals (S) Pte. Ltd.">')
once("</head>", f"<style>\n{css}</style>\n</head>")
once('<a href="#cdd-arrangement">3) CDD Arrangement <span aria-hidden="true">&rarr;</span></a>',
     '<a href="#cdd-arrangement">3) CDD Arrangement <span aria-hidden="true">&rarr;</span></a>\n'
     '<a href="#send" id="send-card" class="send-card">4) Send the completed form <span aria-hidden="true">&#9993;</span></a>')
once('</nav>\n<nav id="questionnaire-menu"',
     '</nav>\n<p class="send-note">Fill in the sections, then <strong>4) Send the completed form</strong>: your entries (and any attached files) '
     'are emailed to SCS Global Professionals. You can also keep a PDF copy with <em>Print / Save as PDF</em>.</p>\n'
     '<nav id="questionnaire-menu"')
once('<button type="button" id="print">',
     '<button type="button" id="send-form" class="send-btn">&#9993; Send the completed form to SCS</button>\n<button type="button" id="print">')
once('<button type="button" id="print-cdd">Print / Save CDD arrangement as PDF</button>',
     '<button type="button" id="print-cdd">Print / Save CDD arrangement as PDF</button>\n'
     '<button type="button" id="send-cdd" class="send-btn">&#9993; Send the completed form to SCS</button>')
once("</body>", f"{dialog}\n<script src=\"config.js\"></script>\n<script>\n{pdfjs}\n</script>\n<script>\n{js}</script>\n</body>")

SITE.mkdir(exist_ok=True)
(SITE / "index.html").write_text(html, encoding="utf-8")
print(f"BUILD_OK {SITE / 'index.html'} {len(html.encode('utf-8'))} bytes")
