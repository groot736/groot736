"""Make an allowlisted Pages artifact from public, pinned project revisions."""
import json
from pathlib import Path
import shutil
from concurrent.futures import ThreadPoolExecutor
import subprocess
import sys

root = Path(__file__).resolve().parent
site = root.parent / '_site'
site.mkdir(exist_ok=True)
for item in ('gallery.css','gallery.js','index.html','landscape.svg'):
    shutil.copy(root / item,site / item)
if Path('node_modules/motion/dist/motion.js').exists():
    shutil.copy('node_modules/motion/dist/motion.js',site / 'motion.js')
    shutil.copy('node_modules/motion/LICENSE.md',site / 'motion-license.txt') if Path('node_modules/motion/LICENSE.md').exists() else None
elif '--local' not in sys.argv:
    raise RuntimeError('Install Motion first')

files = {
    'seatline':['demo.js'],
    'colleges':['catalog.js'],
    'unilib':['catalog.js'],
    'pulseplay':['dusk.mp3'],
    'burstsort':['archive.mjs','analysis.mjs','worker.mjs','samples.mjs']
}

def copy_app(app):
    slug, repo, folder = app['slug'], app['repo'], app['folder']
    dest = site / slug
    dest.mkdir(exist_ok=True)
    for name in ['index.html','style.css','app.mjs' if slug=='burstsort' else 'app.js',*files.get(slug,[])]:
        rel = Path(folder)/name
        if '--local' in sys.argv:
            src = Path('..') / repo / rel
            if not src.exists():
                src = Path('../../source') / repo / rel
            shutil.copy(src,dest/name)
        else:
            url = f"https://raw.githubusercontent.com/groot736/{repo}/{app['commit']}/{rel}"
            subprocess.run(['curl','--fail','--silent','--show-error','--retry','3','--max-time','50',url,'-o',str(dest/name)],check=True)
    index = dest/'index.html'
    html = index.read_text()
    if slug=='seatline':
        html=html.replace('<script src="app.js"', '<script src="demo.js"></script>\n<script src="app.js"')
        html=html.replace('Workshop demo &nbsp; · &nbsp; Free entry','Browser demo · Seats shared across local tabs')
    if slug in ['burstsort','seatline']:
        html=html.replace('</main>', '<a class="gallery-back" href="../">← All projects</a></main>')
        with (dest/"style.css").open("a") as css:
            css.write("\n.gallery-back{display:inline-block;margin:2em 0;color:inherit}\n")
    index.write_text(html)
    print('Prepared',slug,flush=True)

with ThreadPoolExecutor(4) as executor:
    list(executor.map(copy_app,json.loads((root/'releases.json').read_text())))
