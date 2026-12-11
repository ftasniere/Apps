"""Assemble index.html : interface + PDF.js (bundle IIFE) + décodeurs wasm + application."""
import base64, json, pathlib, sys
SRC = pathlib.Path(__file__).parent
OUT = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else SRC.parent / 'dist' / 'index.html'
VENDOR = SRC / 'vendor'
def js(p):
    t = (VENDOR / p).read_text(encoding='utf-8')
    assert '</script' not in t.lower(), p
    return t
wasm = {n: base64.b64encode((VENDOR / n).read_bytes()).decode() for n in ['jbig2.wasm', 'openjpeg.wasm', 'qcms_bg.wasm']}
app = ''.join((SRC / f).read_text(encoding='utf-8') for f in ['app1_core.js', 'app2_engines.js', 'app3_views.js'])
assert '</script' not in app.lower()
ver = json.loads((VENDOR / 'pdfjs-version.json').read_text())['version']
html = (SRC / 'head.html').read_text(encoding='utf-8')
html += f'\n<!-- PDF.js {ver} (Apache-2.0, Mozilla) — bundle IIFE, worker exécuté dans le thread principal -->\n<script>\n{js("pdf.worker.iife.js")}\n</script>\n<script>\n{js("pdf.iife.js")}\n</script>\n'
html += '<!-- Décodeurs WebAssembly de PDF.js (JBIG2, JPEG 2000, profils ICC), servis sans fetch() -->\n<script>\nwindow.EMBEDDED_WASM=' + json.dumps(wasm) + ';\n</script>\n'
html += '<!-- OCR optionnel : Tesseract.js local (voir lib/tesseract/LISEZMOI.md). Absent = OCR indisponible, le reste fonctionne. -->\n<script src="lib/tesseract/tesseract.min.js"></script>\n'
html += '<!-- ===================== APPLICATION ===================== -->\n<script>\n' + app + '\n</script>\n</body>\n</html>\n'
OUT.parent.mkdir(parents=True, exist_ok=True)
OUT.write_text(html, encoding='utf-8')
print(OUT, round(len(html.encode()) / 1024), 'Ko')
