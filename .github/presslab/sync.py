"""Incrementally publish approved Drive exercise packages on a disposable GitHub runner."""
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import tempfile
import time
import urllib.error
import urllib.parse
import urllib.request

import catalog
import pages

ROOT = Path(__file__).resolve().parents[2]
STATE = Path('.github/presslab/catalog-state.json')
FOLDER = 'application/vnd.google-apps.folder'
# Match only the three authorized source IDs. A similarly named shared folder is ignored.
ROOTS = {
    'e8cf32493de97662442b65d59c9503217b5c9ec0d1368a2177a87e67be26e1cb': '02 Exercises',
    '06697588c42cbf744743746fb8bdfb0ad143e084affb69d483f0c4cb36cacf19': '03 Home exercises',
    '20a15c6c86555d80b0a2625250ed1d470a5a1aa6d40b0598c270710a12145d12': '04 Yoga',
}
LIMIT = 100_000_000
SUFFIXES = ('.json', '-man.glb', '-woman.glb', '-pictures.zip')


def report(message):
    print(message, flush=True)
    if 'GITHUB_STEP_SUMMARY' in os.environ:
        with open(os.environ['GITHUB_STEP_SUMMARY'], 'a') as f:
            print(message, file=f)


def request(path, query, limit):
    url = 'https://www.googleapis.com/drive/v3/files' + path + '?' + urllib.parse.urlencode(query)
    headers = {'Authorization': 'Bearer ' + os.environ['DRIVE_TOKEN']}
    for attempt in range(5):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=headers), timeout=100) as r:
                data = r.read(limit + 1)
                if len(data) > limit:
                    raise ValueError('Unexpected response size')
                return data
        except urllib.error.HTTPError as exc:
            if exc.code not in (429, 500, 502, 503, 504) or attempt == 4:
                raise RuntimeError('Drive returned HTTP ' + str(exc.code)) from None
        except (urllib.error.URLError, TimeoutError):
            if attempt == 4:
                raise RuntimeError('Drive connection timed out') from None
        time.sleep(2 ** attempt)


def list_files(condition):
    result = []
    query = dict(q='trashed = false and (' + condition + ')', spaces='drive', pageSize=1000, corpora='user',
                 supportsAllDrives='true', includeItemsFromAllDrives='true',
                 fields='nextPageToken,incompleteSearch,files(id,name,mimeType,parents,size,md5Checksum)')
    while True:
        data = json.loads(request('', query, 12_000_000))
        if data.get('incompleteSearch'):
            raise RuntimeError('Drive returned an incomplete listing')
        result.extend(data['files'])
        if not data.get('nextPageToken'):
            return result
        query['pageToken'] = data['nextPageToken']


def listing():
    # A user's general Drive listing may omit descendants of a shared folder.
    # Discover the three known roots, then explicitly request their children.
    roots = [f for f in list_files(f"mimeType = '{FOLDER}'")
             if hashlib.sha256(f['id'].encode()).hexdigest() in ROOTS]
    result = list(roots)
    parents = [f['id'] for f in roots]
    counts = []
    for depth in range(4):  # categories, exercises, assets/versions, version assets
        children = {}
        for offset in range(0, len(parents), 20):
            batch = parents[offset:offset+20]
            if not all(re.fullmatch('[A-Za-z0-9_-]+', key) for key in batch):
                raise ValueError('Unexpected Drive folder identifier')
            condition = ' or '.join(f"'{key}' in parents" for key in batch)
            for item in list_files(condition):
                if not set(item.get('parents', ())).intersection(batch):
                    raise ValueError('Drive returned an entry without its expected parent')
                children[item['id']] = item
        result.extend(children.values())
        parents = [key for key, f in children.items() if f['mimeType'] == FOLDER
                   and (depth == 0 or (depth == 1 and catalog.SLUG.fullmatch(f['name']))
                        or (depth == 2 and re.fullmatch('v[0-9]{1,8}', f['name'])))]
        counts.append(len(children))
    report(f'Drive scan found {len(roots)} source folders and {counts} entries by depth.')
    return result


def signature(group, rank, files):
    checks = sorted((f['name'], int(f['size']), f['md5Checksum']) for f in files)
    return hashlib.sha256(pages.encode([group, rank, checks])).hexdigest()


def packages(entries):
    roots = {}
    children = defaultdict(list)
    for item in entries:
        if item['mimeType'] == FOLDER:
            name = ROOTS.get(hashlib.sha256(item['id'].encode()).hexdigest())
            if name:
                roots[name] = item['id']
        for parent in item.get('parents', []):
            children[parent].append(item)

    candidates = {}
    seen = set()
    for group, folder in roots.items():
        for category in children[folder]:
            if category['mimeType'] != FOLDER:
                continue
            for ex in children[category['id']]:
                slug = ex['name']
                if ex['mimeType'] != FOLDER or not catalog.SLUG.fullmatch(slug):
                    continue
                if slug in seen:
                    raise ValueError('Duplicate exercise ID. The live library is unchanged.')
                seen.add(slug)
                versions = [(0, ex)]
                for child in children[ex['id']]:
                    if child['mimeType'] == FOLDER and re.fullmatch('v[0-9]{1,8}', child['name']):
                        versions.append((int(child['name'][1:]), child))
                for rank, version in sorted(versions, key=lambda pair: pair[0], reverse=True):
                    names = {slug + suffix for suffix in SUFFIXES}
                    files = [f for f in children[version['id']] if f['name'] in names]
                    if len(files) != len(names) or {f['name'] for f in files} != names:
                        continue
                    if not all(0 < int(f.get('size',0)) <= LIMIT
                               and re.fullmatch('[a-f0-9]{32}', f.get('md5Checksum',''))
                               and re.fullmatch('[A-Za-z0-9_-]+', f['id']) for f in files):
                        continue
                    candidates[slug] = (group, rank, files)
                    break
    return set(roots), candidates


def download(file, dest):
    size = int(file['size'])
    data = request('/' + file['id'], {'alt': 'media', 'supportsAllDrives':'true'}, size)
    if len(data) != size or hashlib.md5(data,usedforsecurity=False).hexdigest() != file['md5Checksum']:
        raise ValueError('Drive changed during download. Retry on the next run.')
    (dest / file['name']).write_bytes(data)


def check_assets(staged, items):
    keep = set()
    for item in items:
        detail = json.loads((staged / 'media' / item['id'] / 'detail.json').read_bytes())
        if item['revision'] != detail['revision'] or detail['id'] != item['id']:
            raise ValueError('Mismatched public catalog')
        for model in detail['models'].values():
            keep.add(model['key'] + '.bin')
            keep.update(part[1] + '.bin' for part in model['parts'])
    blobs = staged / 'models'
    if not keep.issubset(p.name for p in blobs.glob('*.bin')):
        raise ValueError('Missing model parts')
    for file in blobs.glob('*.bin'):
        if file.name not in keep:
            file.unlink()
    size = sum(p.stat().st_size for folder in [blobs, staged/'media'] for p in folder.rglob('*') if p.is_file())
    if size > 965_000_000:
        raise ValueError('Publication is too large for the current hosting plan')


def sync(repo, rows, fetch=download, force=False, checkout=None):
    published = json.loads((repo/'library.json').read_bytes())
    live = {i['id']:i for i in published['items']}
    state = json.loads((repo/STATE).read_bytes())
    roots, available = packages(rows)
    if len(roots) != len(ROOTS):
        waiting = sorted(set(ROOTS.values()) - roots)
        report('**Waiting for Drive Viewer access** to ' + ', '.join(waiting) +
               '. All published exercises remain available.')
        if state.get('connected'):
            raise RuntimeError('Previously connected source folder unavailable')
        return False
    counts = {catalog.GROUPS[group]: sum(pkg[0] == group for pkg in available.values())
              for group in sorted(roots)}
    report('Complete packages in Drive: ' + ', '.join(f'{n} {g}' for g, n in counts.items()))
    if not all(counts.values()):
        raise ValueError('Missing complete exercise packages in a source group')

    old = state['packages']
    changed = {}
    for slug,(group, rank, files) in available.items():
        prev = old.get(slug,{})
        if rank < prev.get('rank',0):
            continue  # Never roll back to an older version during a partial upload.
        fingerprint = signature(group, rank, files)
        if force or slug not in live or prev.get('hash') != fingerprint or prev.get('revision') != live[slug]['revision']:
            changed[slug] = (group, rank, files, fingerprint)
    if not changed and state.get('connected'):
        report(f'All three folders connected. {len(live)} exercises live. No changes.')
        return False

    with tempfile.TemporaryDirectory() as tmpdir:
        tmp = Path(tmpdir)
        source = tmp/'source'
        jobs = []
        with ThreadPoolExecutor(max_workers=5) as pool:
            for slug,(group, rank, files, _) in changed.items():
                dest = source/group/'items'/slug
                if rank:
                    dest = dest/('v'+str(rank))
                dest.mkdir(parents=True)
                jobs.extend(pool.submit(fetch, f, dest) for f in files)
            for job in jobs:
                job.result()
        if checkout:
            checkout()
        # The checkout is disposable. Nothing is committed if any validation fails.
        if any(p.is_symlink() for folder in (repo/'models',repo/'media') for p in folder.rglob('*')):
            raise ValueError('Unexpected link in publication assets')
        updates = []
        if changed:
            out = tmp/'export'
            valid, _, _ = catalog.build_index(source, check=True)
            if valid:
                pages.export(out, source=source)
                updates = json.loads((out/'library.json').read_bytes())['items']
                for part in (out/'models').glob('*.bin'):
                    if not (repo/'models'/part.name).exists():
                        shutil.copyfile(part,repo/'models'/part.name)
                for item in updates:
                    slug = item['id']
                    dest = repo/'media'/slug
                    if dest.is_dir():
                        shutil.rmtree(dest)
                    shutil.copytree(out/'media'/slug,dest)
                    live[slug] = item
                    _, rank, _, fingerprint = changed[slug]
                    old[slug] = {'hash':fingerprint,'rank':rank,'revision':item['revision']}

        items = sorted(live.values(), key=lambda item:item['name'].casefold())
        check_assets(repo, items)
        version = pages.digest(pages.encode(items))
        if version != published['status']['version']:
            stamp = {'version':version,'updated':int(time.time())}
            (repo/'latest.json').write_bytes(pages.encode(stamp))
            (repo/'library.json').write_bytes(pages.encode({'items':items,'pending':[],'status':stamp}))
        previous = (repo/STATE).read_bytes()
        state['connected'] = True
        (repo/STATE).write_bytes(pages.encode(state))
        report(f'All three folders connected. {len(items)} exercises live, {len(updates)} packages validated. '
               f'{len(changed)-len(updates)} incomplete or invalid packages held back.')
        return previous != (repo/STATE).read_bytes() or version != published['status']['version']


if __name__ == '__main__':
    def checkout():
        subprocess.run(['git','sparse-checkout','disable'],cwd=ROOT,check=True,
                       env={k:v for k,v in os.environ.items() if k!='DRIVE_TOKEN'})
    changed = sync(ROOT,listing(),force=os.environ.get('FORCE_REBUILD')=='true',checkout=checkout)
    with open(os.environ['GITHUB_OUTPUT'],'a') as output:
        print('changed='+str(changed).lower(),file=output)
