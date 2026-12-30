"""Index Drive content. Only explicitly recognized local exercise files are served."""

import hashlib
import json
import re
import struct
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / ".presslab"
GROUPS = {"02 Exercises": "Gym", "03 Home exercises": "Home", "04 Yoga": "Yoga"}
SLUG = re.compile(r"[a-z0-9]+(?:-[a-z0-9]+)*")
SOURCE = DATA / "source"


def validate_model(path, clips):
    with path.open("rb") as src:
        magic, version, size, n, kind = struct.unpack("<4sIIII", src.read(20))
        if (
            magic != b"glTF"
            or version != 2
            or size != path.stat().st_size
            or kind != 0x4E4F534A
            or n > 10_000_000
        ):
            raise ValueError("Invalid model header")
        g = json.loads(src.read(n))
    if any("uri" in item for k in ["buffers", "images"] for item in g.get(k, [])):
        raise ValueError("Only self-contained GLB files are accepted")
    if not clips.issubset({a["name"] for a in g["animations"]}):
        raise ValueError("Missing animation")
    if not g["meshes"] or not g["skins"]:
        raise ValueError("Missing geometry or skeleton")


def exercise(metadata, group, check):
    slug = metadata.stem
    d = json.loads(metadata.read_bytes())
    if d["id"] != slug or not d["name"] or not d["steps"] or not d["repDuration"] > 0:
        raise ValueError("Invalid metadata")
    ids = {c["id"] for c in d["clips"]}
    if "right" not in ids or any(not c["phases"] for c in d["clips"]):
        raise ValueError("Missing main clip or cues")
    base = metadata.parent
    photos = base / (slug + "-pictures.zip")
    expected = {slug + "-thumb.jpg"}
    assets = {slug + ".json": metadata}
    for who in ("man", "woman"):
        glb = base / f"{slug}-{who}.glb"
        validate_model(glb, ids)
        assets[glb.name] = glb
        usdz = glb.with_suffix(".usdz")
        if usdz.is_file():
            assets[usdz.name] = usdz
        for problem in d["problems"]:
            if not SLUG.fullmatch(problem["id"]):
                raise ValueError("Invalid comparison ID")
            for side in ("wrong", "right"):
                expected.add(f"{slug}-{who}-{problem['id']}-{side}.jpg")
    with zipfile.ZipFile(photos) as z:
        for name in expected:
            info = z.getinfo(name)
            if not 0 < info.file_size < 8_000_000:
                raise ValueError("Invalid picture")
            if check and not z.read(name).startswith(b"\xff\xd8"):
                raise ValueError("Invalid JPEG")
            assets[name] = (photos, name)
        extra = d.get("maskImage", "") + ".png"
        if extra == slug + "-muscles.png" and extra in z.namelist():
            assets[extra] = (photos, extra)
    stamp = hashlib.sha256()
    for path in [metadata, photos, *base.glob("*.glb")]:
        stat = path.stat()
        stamp.update(f"{path.name}:{stat.st_size}:{stat.st_mtime_ns}".encode())
    out = {
        k: d[k]
        for k in (
            "id",
            "name",
            "version",
            "bodyPart",
            "equipment",
            "level",
            "steps",
            "home",
            "muscles",
            "plan",
            "repDuration",
            "safety",
            "easier",
            "soreJoints",
            "problems",
            "breath",
            "breathing",
            "avoidIf",
            "props",
            "feel",
            "why",
            "sanskrit",
            "hold",
            "guide",
            "backView",
            "backLabel",
            "look",
        )
        if k in d
    }
    out.update(
        group=group,
        revision=stamp.hexdigest()[:14],
        clips=[
            {k: c[k] for k in ["id", "title", "note", "phases", "effort"] if k in c}
            for c in d["clips"]
        ],
        mask=extra if extra in assets else None,
        usdz=all(f"{slug}-{who}.usdz" in assets for who in ["man", "woman"]),
    )
    return out, assets


def build_index(source=SOURCE, check=False):
    items, media, missing = [], {}, []
    for folder, group in GROUPS.items():
        for base in sorted((source / folder).glob("*/*")):
            if not base.is_dir() or not SLUG.fullmatch(base.name):
                continue
            slug = base.name
            paths = [base] + [
                p
                for p in base.glob("v*")
                if p.is_dir() and re.fullmatch("v[0-9]+", p.name)
            ]
            paths.sort(key=lambda p: 0 if p == base else int(p.name[1:]), reverse=True)
            for version in paths:
                metadata = version / (slug + ".json")
                if not metadata.is_file():
                    continue
                try:
                    info, assets = exercise(metadata, group, check)
                except (
                    ValueError,
                    TypeError,
                    KeyError,
                    OSError,
                    zipfile.BadZipFile,
                    struct.error,
                ) as err:
                    pass
                    continue
                if slug in media:
                    raise ValueError("Duplicate exercise ID " + slug)
                items.append(info)
                media[slug] = assets
                break
            else:
                missing.append({"id": slug, "group": group})
    items.sort(key=lambda e: e["name"].casefold())
    return items, media, missing


