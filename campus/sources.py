"""Download the same immutable, allowlisted sources used by the public gallery."""
import json
import subprocess
from pathlib import Path

Path('worker').mkdir(exist_ok=True)
for item in json.loads(Path('../showcase/releases.json').read_text()):
    slug = item['slug']
    if slug not in ('unilib', 'seatline'):
        continue
    dest = Path('src') / slug
    dest.mkdir(exist_ok=True)
    files = ['index.html','style.css','app.js']
    if slug == 'unilib':
        files.append('catalog.js')
    for name in files:
        url = f"https://raw.githubusercontent.com/groot736/{item['repo']}/{item['commit']}/{item['folder']}/{name}"
        subprocess.run(['curl','--fail','--silent','--show-error','--retry','3','--max-time','50',url,'-o',str(dest/name)],check=True)
