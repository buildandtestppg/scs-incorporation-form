#!/usr/bin/env python3
"""Build site/fonts/scs-jp.ttf: a TrueType subset of macOS "Arial Unicode" with every glyph the
completed-form PDF can need (ASCII, Latin-1, common symbols, every character used in the form, and
all of JIS X 0208 = kanji levels 1+2, kana, JP punctuation, fullwidth forms). Loaded by the page
only when the client presses Send. Needs fonttools: PYTHONPATH=<dir with fontTools> python3 build_font.py"""
import pathlib, sys
from fontTools import subset

HERE = pathlib.Path(__file__).resolve().parent
SRC = pathlib.Path("/System/Library/Fonts/Supplemental/Arial Unicode.ttf")
OUT = HERE / "site" / "fonts" / "scs-jp.ttf"
HTML = (HERE / "site" / "index.html").read_text(encoding="utf-8")

chars = set(chr(c) for c in range(0x20, 0x7F)) | set(chr(c) for c in range(0xA0, 0x100))
chars |= set("āēīōūĀĒĪŌŪ–—‘’“”•…‰′″†‡¥€£¢₩₫₱₹₽₴±×÷≤≥≈≠∞∑√∫←↑→↓↔ℓ№℃")
chars |= set(chr(c) for c in range(0x0391, 0x03CA))            # Greek basic
chars |= set(c for c in HTML if ord(c) > 0x7F)                 # every non-ASCII char in the form text
jis = 0
for cp in range(0x3000, 0xFF00):                               # JIS X 0208 coverage test via Shift-JIS
    ch = chr(cp)
    try:
        ch.encode("shift_jis"); chars.add(ch); jis += 1
    except UnicodeEncodeError:
        pass
text = "".join(sorted(chars))
OUT.parent.mkdir(parents=True, exist_ok=True)
subset.main([str(SRC), f"--text={text}", f"--output-file={OUT}", "--no-hinting",
             "--drop-tables+=GSUB,GPOS,GDEF,DSIG", "--name-IDs=1,2,4,6", "--notdef-outline"])
print(f"FONT_OK {OUT} {OUT.stat().st_size} bytes, {len(chars)} chars ({jis} JIS X 0208)")
