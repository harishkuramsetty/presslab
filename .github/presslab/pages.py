"""Create a self-contained GitHub Pages library from validated exercise packages."""
import gzip
import hashlib
import json
import re
import shutil
import struct
import time
import zipfile
from pathlib import Path
from catalog import DATA, ROOT, SOURCE, build_index

def digest(data):
    return hashlib.sha256(data).hexdigest()[:24]

def encode(value):
    return json.dumps(value,ensure_ascii=False,sort_keys=True,separators=(',',':'),allow_nan=False).encode()

def packed(out, payload, previous):
    # Content-addressed chunks let different exercises share the same textures and meshes.
    key=digest(payload)
    file=out/(key+'.bin')
    if not file.exists():
        # Reuse already published chunks by digest, even if the source package was renamed.
        prior=previous/'models'/file.name if previous else None
        if prior and prior.is_file() and not prior.is_symlink():
            shutil.copyfile(prior,file)
        else:
            file.write_bytes(gzip.compress(payload,compresslevel=4,mtime=0))
    return key

def model(out, file, previous):
    data=bytearray(file.read_bytes())
    original=digest(data)
    n=struct.unpack_from('<I',data,12)[0]
    doc=json.loads(bytes(data[20:20+n]))
    parts=[]
    prev=0
    for v in sorted(doc['bufferViews'],key=lambda x:x.get('byteOffset',0)):
        start=28+n+v.get('byteOffset',0)
        size=v['byteLength']
        end=start+size
        if not (prev<=start<end<=len(data)) or v.get('buffer',0)!=0:
            raise ValueError(f'Invalid buffer in {file.name}')
        prev=end
        if size<100000: continue
        parts.append([start,packed(out,data[start:end],previous),size])
        data[start:end]=bytes(size)
    return {'key':packed(out,data,previous),'parts':parts,'hash':original}

def sanitize(ex):
    # Export only the viewer's fields, not full Drive documents, local paths, drafts or account info.
    for key in ('look','backView','backLabel','mask','revision','breathing','sanskrit_unused'):
        ex.pop(key,None)
    ex['usdz']=False
    for clip in ex['clips']:
        clip.pop('effort',None)
        clip['phases']=[{k:p.get(k) for k in ('at','title','note')} for p in clip['phases']]
    ex['problems']=[{k:p[k] for k in ('id','title','wrong','right','why','fix')} for p in ex['problems']]
    for field in ['name','level','bodyPart','id']:
        if not isinstance(ex[field],str): raise ValueError('Invalid text field')
    if re.search(rb'(?i)(?:/Users/|[\w.+-]+@[\w.-]+\.[a-z]+|https?://|-----BEGIN |access_token|client_secret)',encode(ex)):
        raise ValueError('Unexpected private data or URL in '+ex['id'])

def export(out,source=SOURCE,ui=None,previous=None):
    items,assets,_=build_index(source,check=True)
    if not items:raise ValueError('No complete exercises')
    if previous and (previous/'library.json').exists():
        old=json.loads((previous/'library.json').read_bytes())
        if {x['id'] for x in old['items']}-{x['id'] for x in items}:
            raise ValueError('Refusing to drop a published exercise')
    out.mkdir(parents=True,exist_ok=True)
    if any(out.iterdir()): raise ValueError('Use a clean output folder')
    models=out/'models';models.mkdir()
    for ex in items:
        sanitize(ex)
        slug=ex['id']
        fs=assets[slug]
        ex['models']={who:model(models,fs[slug+'-'+who+'.glb'],previous) for who in ('man','woman')}
        pics=out/'media'/slug
        pics.mkdir(parents=True)
        files=sorted(f for f in fs if f.endswith('.jpg'))
        stamp=hashlib.sha256()
        with zipfile.ZipFile(fs[files[0]][0]) as z:
            for name in files:
                img=z.read(name)
                stamp.update(img)
                (pics/name).write_bytes(img)
        ex['revision']=digest(encode(ex)+stamp.digest())
        (pics/'detail.json').write_bytes(encode(ex))
    directory=[{k:ex[k] for k in ('id','name','group','bodyPart','level','equipment','revision','plan')} for ex in items]
    version=digest(encode(directory))
    existing=previous/'latest.json' if previous else None
    stamp={'version':version,'updated':int(time.time())}
    if existing and existing.exists():
        old_stamp=json.loads(existing.read_bytes())
        if old_stamp['version']==version:stamp=old_stamp
    (out/'latest.json').write_bytes(encode(stamp))
    (out/'library.json').write_bytes(encode({'items':directory,'pending':[],'status':stamp}))
    if ui:
        for path in ui.iterdir():
            if path.is_file():shutil.copyfile(path,out/path.name)
    size=sum(p.stat().st_size for p in out.rglob('*') if p.is_file())
    print(f'{len(items)} exercises, {size/1e6:.1f} MB, revision {version}',flush=True)
    if size>970_000_000:raise ValueError('Build exceeds the Pages publishing budget')
    return stamp

