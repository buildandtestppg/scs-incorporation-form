#!/usr/bin/env python3
"""Inspect a generated PDF: page count, embedded fonts, render pages to PNG. Usage: python test/render_pdf.py file.pdf [outprefix]"""
import sys
import pypdf, pypdfium2 as pdfium

path = sys.argv[1] if len(sys.argv) > 1 else "test/generated.pdf"
prefix = sys.argv[2] if len(sys.argv) > 2 else "test/gen-p"
r = pypdf.PdfReader(path)
fonts = sorted({str(f.get_object().get("/BaseFont")) for p in r.pages for f in p["/Resources"].get("/Font", {}).values()})
print("PDF pages:", len(r.pages), "| fonts:", fonts)
pdf = pdfium.PdfDocument(path)
for i in range(len(pdf)):
    pdf[i].render(scale=1.6).to_pil().save(f"{prefix}{i + 1}.png")
print("RENDERED", len(pdf), "pages ->", prefix + "N.png")
