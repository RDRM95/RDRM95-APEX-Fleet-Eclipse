"""Create a small offline player ZIP from the standalone HTML."""
from pathlib import Path
from hashlib import sha256
from zipfile import ZipFile, ZIP_DEFLATED
import re
import json

root = Path(__file__).resolve().parent.parent
version = json.loads((root/'package.json').read_text())['version']
player = 'APEX Fleet - Eclipse.html'
input_file = root/'dist-standalone'/player
html = input_file.read_bytes()
match = re.search(rb'name="eclipse-source" content="([^"]+)"', html)
assert match and b'-modified' not in match[1], 'Package from a clean revision'
revision = match[1].decode()
build = re.search(rb'name="apex-build" content="([0-9]+)"', html[:2048])
assert build and re.fullmatch('[0-9a-f]{12}',revision), 'Package a numbered build from a Git checkout'
channel = 'eclipse-preview' if b'name="eclipse-preview" content="true"' in html[:2048] else 'eclipse-live'
release = dict(format=1,channel=channel,build=int(build[1]),revision=revision,bytes=len(html),sha256=sha256(html).hexdigest())
name = f'APEX-Fleet-Eclipse-{version}'
out = root/'windows-build'/name
out.mkdir(parents=True,exist_ok=True)
paths = {player:html, 'release.json':(json.dumps(release,indent=2)+'\n').encode(), 'PLAY_ECLIPSE.cmd':(root/'PLAY_ECLIPSE.cmd').read_text().replace('\n','\r\n').encode(),
         'eclipse-local.mjs':(root/'scripts/eclipse-local.mjs').read_bytes(),
         'READ ME.txt':(root/'docs/ECLIPSE.txt').read_text(encoding='utf-8').replace('{revision}',revision).replace('\n','\r\n').encode('utf-8'),
         'licenses/orbital-maps.md':(root/'docs/orbital/globes.md').read_bytes()}
for dep in ['three','@fontsource/barlow','@fontsource/barlow-condensed','@fontsource/ibm-plex-mono']:
    paths['licenses/'+dep.split('/')[-1]+'.txt'] = (root/'node_modules'/dep/'LICENSE').read_bytes()
paths['SHA256SUMS.txt'] = ''.join(f'{sha256(data).hexdigest()}  {key}\n' for key,data in paths.items()).encode()
archive = out.parent/(name+'.zip')
with ZipFile(archive,'w',ZIP_DEFLATED,compresslevel=8) as z:
    for key,data in paths.items():
        dest=out/key
        dest.parent.mkdir(exist_ok=True,parents=True)
        dest.write_bytes(data)
        z.writestr(name+'/'+key,data)
with ZipFile(archive) as z:
    assert z.testzip() is None
    assert all(z.read(name+'/'+key)==data for key,data in paths.items())
print(revision,archive,archive.stat().st_size,'bytes',sha256(archive.read_bytes()).hexdigest())
