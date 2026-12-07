"""Build the standalone dev page: engine.js + mod/m1_util, m7_struct, m8_ui3d (injected at /*@@INCLUDE@@*/) + base64 fonts,
inlined into dev.html at /*@@ENGINE@@*/  ->  index.html  (used by tools/*.py).
Run from anywhere:  python3 build.py      (no dependencies, Python 3)
The website build (scripts/build-engine.mjs in the site root) assembles engine.js the same way into public/engines/lettered.js."""
import os, hashlib
ROOT = os.path.dirname(os.path.abspath(__file__))
rd = lambda *p: open(os.path.join(ROOT, *p), encoding='utf-8').read()
MODULES = ['m1_util', 'm7_struct', 'm8_ui3d']   # ORDER MATTERS (later modules use earlier ones)
FONTS = ['archivo', 'helvetica']

def engine():
    s = rd('engine.js').replace('/*@@INCLUDE@@*/', ''.join(rd('mod', n + '.js') + '\n' for n in MODULES))
    for k in FONTS:
        s = s.replace('__F_%s__' % k.upper(), rd('fonts', k + '.b64').strip())
    return s

if __name__ == '__main__':
    e = engine()
    page = rd('dev.html').replace('/*@@ENGINE@@*/', e)
    open(os.path.join(ROOT, 'index.html'), 'w', encoding='utf-8').write(page)
    print('index.html written,', len(page), 'chars · engine sha256', hashlib.sha256(e.encode('utf-8')).hexdigest())
