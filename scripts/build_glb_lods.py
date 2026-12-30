"""
Generate crisp hard-surface LOD1 and LOD2 .glb files for Meridian 1667 hero kits.

Instead of naive edge-collapse decimation (which mangles boxy architecture or refuses to
simplify hard-normal disconnected primitives), we classify every node/primitive by the exact
same part buckets as `glbLoader.ts`, rank primitives by 3D bounding-box volume / structural
role (walls, roofs, domes, towers, spires, chimneys), and emit clean deduplicated uint16
indexed `.glb` files:
  - LOD1 (~18-35% tris): keeps primary walls, wings, roofs, domes, towers & spires, drops tiny trim/shutters/sills
  - LOD2 (~6-15% tris): keeps only core massing (largest wall + roof + landmark spire/dome)
"""
from __future__ import annotations

import json
import struct
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
MODELS_DIR = ROOT / "public" / "assets" / "models"
LOD_DIR = MODELS_DIR / "lod"

GLB_MAGIC = 0x46546C67
CHUNK_JSON = 0x4E4F534A
CHUNK_BIN = 0x004E4942

COMP_SIZE = {5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4}
TYPE_COUNT = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT4": 16}


def classify_part(label: str) -> str:
    s = (label or "").lower()
    if any(k in s for k in ("roof", "tile", "slate", "dome", "foliage", "crown")):
        return "roof"
    if any(k in s for k in ("gold", "gild", "spire", "finial", "lantern", "crescent")):
        return "gold"
    if any(k in s for k in ("decal", "ground", "shadow", "skirt")):
        return "decal"
    if any(k in s for k in ("plinth", "stone", "foundation", "ashlar", "chimney", "bastion")):
        return "stone"
    return "wall"


def read_glb(path: Path) -> tuple[dict, bytes]:
    b = path.read_bytes()
    jlen = struct.unpack_from("<I", b, 12)[0]
    doc = json.loads(b[20 : 20 + jlen].decode("utf-8"))
    bin_off = 20 + jlen
    blen = struct.unpack_from("<I", b, bin_off)[0]
    bin_data = b[bin_off + 8 : bin_off + 8 + blen]
    return doc, bin_data


def write_glb(path: Path, doc: dict, bin_data: bytes) -> None:
    jbytes = json.dumps(doc, separators=(",", ":")).encode("utf-8")
    jpad = (4 - (len(jbytes) % 4)) % 4
    jbytes += b" " * jpad
    bpad = (4 - (len(bin_data) % 4)) % 4
    bbytes = bin_data + (b"\x00" * bpad)
    total = 12 + 8 + len(jbytes) + 8 + len(bbytes)
    header = struct.pack("<III", GLB_MAGIC, 2, total)
    jh = struct.pack("<II", len(jbytes), CHUNK_JSON)
    bh = struct.pack("<II", len(bbytes), CHUNK_BIN)
    path.write_bytes(header + jh + jbytes + bh + bbytes)


def read_accessor_floats(doc: dict, bin_data: bytes, acc_idx: int) -> list[tuple[float, ...]]:
    acc = doc["accessors"][acc_idx]
    bv = doc["bufferViews"][acc["bufferView"]]
    ncomp = TYPE_COUNT[acc["type"]]
    csize = COMP_SIZE[acc["componentType"]]
    base = bv.get("byteOffset", 0) + acc.get("byteOffset", 0)
    stride = bv.get("byteStride") or (ncomp * csize)
    fmt = "<" + ("f" * ncomp)
    out = []
    for i in range(acc["count"]):
        off = base + i * stride
        out.append(struct.unpack_from(fmt, bin_data, off))
    return out


def read_accessor_indices(doc: dict, bin_data: bytes, acc_idx: int) -> list[int]:
    acc = doc["accessors"][acc_idx]
    bv = doc["bufferViews"][acc["bufferView"]]
    ctype = acc["componentType"]
    csize = COMP_SIZE[ctype]
    base = bv.get("byteOffset", 0) + acc.get("byteOffset", 0)
    stride = bv.get("byteStride") or csize
    fmt = {5121: "<B", 5123: "<H", 5125: "<I"}[ctype]
    return [struct.unpack_from(fmt, bin_data, base + i * stride)[0] for i in range(acc["count"])]


def build_lod_glb(src_path: Path, out_path: Path, keep_mode: str) -> tuple[int, int]:
    """
    keep_mode:
      'lod1': drop micro-trim (keep structural primitives down to ~22-35% tris, always keep top roofs/walls/spires)
      'lod2': core massing box + roof + landmark dome/spire only (target ~6-15% tris)
    """
    doc, bin_data = read_glb(src_path)
    mats = doc.get("materials", [])
    nodes = doc.get("nodes", [])
    meshes = doc.get("meshes", [])

    # Gather every primitive across all nodes with its world-space bbox volume, height, and tri count
    items = []
    for ni, node in enumerate(nodes):
        if "mesh" not in node:
            continue
        mesh = meshes[node["mesh"]]
        t = node.get("translation", [0.0, 0.0, 0.0])
        s = node.get("scale", [1.0, 1.0, 1.0])
        for pi, prim in enumerate(mesh["primitives"]):
            if prim.get("mode", 4) != 4:
                continue
            pos = read_accessor_floats(doc, bin_data, prim["attributes"]["POSITION"])
            nrm = read_accessor_floats(doc, bin_data, prim["attributes"]["NORMAL"]) if "NORMAL" in prim["attributes"] else None
            idx = read_accessor_indices(doc, bin_data, prim["indices"]) if "indices" in prim else list(range(len(pos)))
            if len(idx) < 3 or len(pos) == 0:
                continue

            xs = [p[0] * s[0] + t[0] for p in pos]
            ys = [p[1] * s[1] + t[1] for p in pos]
            zs = [p[2] * s[2] + t[2] for p in pos]
            dx = max(xs) - min(xs)
            dy = max(ys) - min(ys)
            dz = max(zs) - min(zs)
            vol = max(dx, 1e-4) * max(dy, 1e-4) * max(dz, 1e-4)
            area = dx * dy + dy * dz + dx * dz
            max_y = max(ys)

            mat_idx = prim.get("material")
            mat_name = mats[mat_idx]["name"] if (mat_idx is not None and mat_idx < len(mats)) else node.get("name", mesh.get("name", "wall"))
            part = classify_part(mat_name)
            items.append({
                "part": part,
                "mat_name": mat_name,
                "pos": [(xs[k], ys[k], zs[k]) for k in range(len(pos))],
                "nrm": nrm if nrm else None,
                "idx": idx,
                "tris": len(idx) // 3,
                "vol": vol,
                "area": area,
                "max_y": max_y,
                "height": dy,
            })

    if not items:
        return (0, 0)

    total_tris = sum(it["tris"] for it in items)
    max_vol = max(it["vol"] for it in items)
    max_area = max(it["area"] for it in items)
    top_y = max(it["max_y"] for it in items)

    if keep_mode == "lod1":
        # Keep structural volumes >= 4% of max bbox volume (or >= 10% surface area for thin roofs/spires),
        # plus guarantee at least 1 roof/gold spire silhouette element.
        kept = [
            it for it in items
            if (it["vol"] >= max_vol * 0.035)
            or (it["part"] == "roof" and it["area"] >= max_area * 0.08)
            or (it["part"] == "gold" and it["max_y"] >= top_y * 0.85)
        ]
        # Hard cap at ~32% of LOD0 tris (keep largest by score)
        target = max(48, int(total_tris * 0.32))
        if sum(it["tris"] for it in kept) > target:
            kept.sort(key=lambda it: (it["vol"] / max_vol) + (0.25 if it["part"] in ("roof", "gold") else 0.0), reverse=True)
            trimmed = []
            acc = 0
            for it in kept:
                if acc + it["tris"] <= target or len(trimmed) < 2:
                    trimmed.append(it)
                    acc += it["tris"]
            kept = trimmed
    else:
        # LOD2: ultra-lean core massing (largest wall + largest roof/dome + optional spire/tower!)
        by_part: dict[str, list[dict]] = {"wall": [], "roof": [], "stone": [], "gold": [], "decal": []}
        for it in items:
            by_part[it["part"]].append(it)
        kept = []
        for p in ("wall", "roof"):
            cands = sorted(by_part[p], key=lambda it: (it["area"], it["vol"]), reverse=True)
            kept.extend(cands[:2 if p == "roof" else 2])
        if by_part["gold"]:
            best_g = max(by_part["gold"], key=lambda it: (it["max_y"], it["area"]))
            if best_g["tris"] <= 60:
                kept.append(best_g)
        if not kept:
            kept = [max(items, key=lambda it: it["vol"])]

    # Merge kept primitives by part name into <= 4 deduplicated uint16 indexed primitives!
    grouped: dict[str, dict] = {}
    for it in kept:
        g = grouped.setdefault(it["part"], {"vmap": {}, "pos": [], "nrm": [], "idx": [], "mat_name": it["part"]})
        vmap = g["vmap"]
        remap: list[int] = []
        for vi in range(len(it["pos"])):
            px, py, pz = it["pos"][vi]
            if it["nrm"]:
                nx, ny, nz = it["nrm"][vi]
            else:
                nx, ny, nz = 0.0, 1.0, 0.0
            key = (round(px, 4), round(py, 4), round(pz, 4), round(nx, 3), round(ny, 3), round(nz, 3))
            idx_out = vmap.get(key)
            if idx_out is None:
                idx_out = len(g["pos"])
                vmap[key] = idx_out
                g["pos"].append((px, py, pz))
                g["nrm"].append((nx, ny, nz))
            remap.append(idx_out)
        for ii in range(0, len(it["idx"]) - 2, 3):
            a, b, c = remap[it["idx"][ii]], remap[it["idx"][ii + 1]], remap[it["idx"][ii + 2]]
            if a != b and b != c and a != c:
                g["idx"].extend((a, b, c))

    # Build fresh minimal glTF 2.0 binary buffer
    bin_buf = bytearray()
    buffer_views = []
    accessors = []
    materials = []
    primitives = []

    def append_bv(raw: bytes, target: int) -> int:
        while len(bin_buf) % 4 != 0:
            bin_buf.append(0)
        off = len(bin_buf)
        bin_buf.extend(raw)
        bv_idx = len(buffer_views)
        buffer_views.append({"buffer": 0, "byteOffset": off, "byteLength": len(raw), "target": target})
        return bv_idx

    out_tris = 0
    out_verts = 0
    for part_name, g in grouped.items():
        if not g["idx"] or len(g["pos"]) > 65535:
            continue
        p_raw = b"".join(struct.pack("<fff", *p) for p in g["pos"])
        n_raw = b"".join(struct.pack("<fff", *n) for n in g["nrm"])
        i_raw = b"".join(struct.pack("<H", ii) for ii in g["idx"])

        bv_p = append_bv(p_raw, 34962)
        bv_n = append_bv(n_raw, 34962)
        bv_i = append_bv(i_raw, 34963)

        xs = [p[0] for p in g["pos"]]
        ys = [p[1] for p in g["pos"]]
        zs = [p[2] for p in g["pos"]]

        acc_p = len(accessors)
        accessors.append({
            "bufferView": bv_p,
            "componentType": 5126,
            "count": len(g["pos"]),
            "type": "VEC3",
            "min": [min(xs), min(ys), min(zs)],
            "max": [max(xs), max(ys), max(zs)],
        })
        acc_n = len(accessors)
        accessors.append({
            "bufferView": bv_n,
            "componentType": 5126,
            "count": len(g["nrm"]),
            "type": "VEC3",
        })
        acc_i = len(accessors)
        accessors.append({
            "bufferView": bv_i,
            "componentType": 5123,
            "count": len(g["idx"]),
            "type": "SCALAR",
        })
        mat_idx = len(materials)
        materials.append({"name": part_name})
        primitives.append({
            "attributes": {"POSITION": acc_p, "NORMAL": acc_n},
            "indices": acc_i,
            "material": mat_idx,
            "mode": 4,
        })
        out_tris += len(g["idx"]) // 3
        out_verts += len(g["pos"])

    out_doc = {
        "asset": {"version": "2.0", "generator": "meridian-lod-builder"},
        "scene": 0,
        "scenes": [{"nodes": [0]}],
        "nodes": [{"name": src_path.stem, "mesh": 0}],
        "meshes": [{"name": src_path.stem, "primitives": primitives}],
        "materials": materials,
        "accessors": accessors,
        "bufferViews": buffer_views,
        "buffers": [{"byteLength": len(bin_buf)}],
    }
    write_glb(out_path, out_doc, bytes(bin_buf))
    return (out_tris, out_verts)


def main() -> None:
    LOD_DIR.mkdir(parents=True, exist_ok=True)
    print(f"{'Model':18s} | {'LOD0 tris/KB':>14s} | {'LOD1 tris/KB':>14s} | {'LOD2 tris/KB':>14s}")
    print("-" * 70)
    tot0 = tot1 = tot2 = 0
    for src in sorted(MODELS_DIR.glob("*.glb")):
        doc, bdata = read_glb(src)
        t0 = sum(
            (doc["accessors"][p["indices"]]["count"] if "indices" in p else doc["accessors"][p["attributes"]["POSITION"]]["count"]) // 3
            for m in doc.get("meshes", [])
            for p in m["primitives"]
        )
        t1, _ = build_lod_glb(src, LOD_DIR / f"{src.stem}_lod1.glb", "lod1")
        t2, _ = build_lod_glb(src, LOD_DIR / f"{src.stem}_lod2.glb", "lod2")
        kb0 = src.stat().st_size / 1024
        kb1 = (LOD_DIR / f"{src.stem}_lod1.glb").stat().st_size / 1024
        kb2 = (LOD_DIR / f"{src.stem}_lod2.glb").stat().st_size / 1024
        tot0 += t0; tot1 += t1; tot2 += t2
        print(f"{src.stem:18s} | {t0:5d}t {kb0:5.1f}K | {t1:5d}t {kb1:5.1f}K | {t2:5d}t {kb2:5.1f}K")
    print("-" * 70)
    print(f"{'TOTAL':18s} | {tot0:5d}t        | {tot1:5d}t ({100*tot1/tot0:.1f}%) | {tot2:5d}t ({100*tot2/tot0:.1f}%)")


if __name__ == "__main__":
    main()
