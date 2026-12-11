"""Assemble index.html : interface + PDF.js + décodeurs wasm + OCR Tesseract.js + application.

Tout est inline : un seul fichier, aucun fichier annexe, aucun lanceur, compatible file://.
OCR : le cœur wasm de Tesseract.js et son worker sont fusionnés dans UN SEUL script chargé par un Worker `blob:`
(un worker blob: ne peut pas faire importScripts d'un autre blob: en file://) ; le modèle français est passé en octets.
"""
import base64, json, pathlib, sys
SRC = pathlib.Path(__file__).parent
OUT = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else SRC.parent / 'dist' / 'index.html'
VENDOR = SRC / 'vendor'
TESS = VENDOR / 'tesseract'
def js(p, base=VENDOR):
    t = (base / p).read_text(encoding='utf-8')
    assert '</script' not in t.lower(), p
    return t
wasm = {n: base64.b64encode((VENDOR / n).read_bytes()).decode() for n in ['jbig2.wasm', 'openjpeg.wasm', 'qcms_bg.wasm']}
app = ''.join((SRC / f).read_text(encoding='utf-8') for f in ['app1_core.js', 'app2_engines.js', 'app2b_redact.js', 'app3_views.js'])
assert '</script' not in app.lower()
ver = json.loads((VENDOR / 'pdfjs-version.json').read_text())['version']

# --- OCR : correctif amont de tesseract.js 5.1.1 (initialize lit l.data au lieu de l.code quand la langue est fournie en octets)
worker = js('worker.min.js', TESS)
OLD, NEW = '"string"==typeof t?t:t.data})).join("+")', '"string"==typeof t?t:t.code})).join("+")'
assert worker.count(OLD) == 1, 'correctif worker.min.js : motif introuvable ou ambigu (version de tesseract.js changée ?)'
worker = worker.replace(OLD, NEW)
core = js('tesseract-core-simd-lstm.wasm.js', TESS)
fra = base64.b64encode((TESS / 'fra.traineddata.gz').read_bytes()).decode()

html = (SRC / 'head.html').read_text(encoding='utf-8')
html += f'\n<!-- PDF.js {ver} (Apache-2.0, Mozilla) — bundle IIFE, worker exécuté dans le thread principal -->\n<script>\n{js("pdf.worker.iife.js")}\n</script>\n<script>\n{js("pdf.iife.js")}\n</script>\n'
html += '<!-- Décodeurs WebAssembly de PDF.js (JBIG2, JPEG 2000, profils ICC), servis sans fetch() -->\n<script>\nwindow.EMBEDDED_WASM=' + json.dumps(wasm) + ';\n</script>\n'
html += '<!-- OCR : Tesseract.js 5.1.1 (Apache-2.0) + cœur wasm SIMD/LSTM + modèle français (best_int). Blocs texte (non exécutés) lus par l\'application. -->\n'
html += f'<script>\n{js("tesseract.min.js", TESS)}\n</script>\n'
html += f'<script type="text/plain" id="ocr-core">\n{core}\n</script>\n'
html += f'<script type="text/plain" id="ocr-worker">\n{worker}\n</script>\n'
html += f'<script type="text/plain" id="ocr-fra">{fra}</script>\n'
prenoms = (VENDOR / 'prenoms.txt').read_text(encoding='utf-8')
assert '</script' not in prenoms.lower()
html += '<!-- Dictionnaire de prénoms (src/vendor/prenoms.txt), bloc texte lu par la détection des DCP -->\n<script type="text/plain" id="dict-prenoms">\n' + prenoms + '</script>\n'
html += '<!-- ===================== APPLICATION ===================== -->\n<script>\n' + app + '\n</script>\n</body>\n</html>\n'
OUT.parent.mkdir(parents=True, exist_ok=True)
OUT.write_text(html, encoding='utf-8')
print(OUT, round(len(html.encode()) / 1024), 'Ko')
