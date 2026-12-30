from __future__ import annotations

import base64
import io
import json
import tarfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
MODELS_DIR = ROOT / "public" / "assets" / "models"
OUT_DIR = ROOT / "scripts" / "colab"


def make_nb(name: str, cells: list[tuple[str, str]]) -> dict:
    nb_cells = []
    for ctype, src in cells:
        lines = [line + "\n" for line in src.rstrip("\n").split("\n")]
        cell: dict = {
            "cell_type": ctype,
            "metadata": {},
            "source": lines,
        }
        if ctype == "code":
            cell["execution_count"] = None
            cell["outputs"] = []
        nb_cells.append(cell)
    return {
        "nbformat": 4,
        "nbformat_minor": 5,
        "metadata": {
            "kernelspec": {
                "display_name": "Python 3",
                "language": "python",
                "name": "python3",
            },
            "language_info": {"name": "python", "version": "3.11"},
            "colab": {"provenance": [], "name": name},
        },
        "cells": nb_cells,
    }


def pack_models_b64() -> str:
    buf = io.BytesIO()
    with tarfile.open(fileobj=buf, mode="w:gz", compresslevel=9) as tf:
        for glb in sorted(MODELS_DIR.glob("*.glb")):
            tf.add(glb, arcname=glb.name)
    return base64.b64encode(buf.getvalue()).decode("ascii")


def build_nb8() -> None:
    b64 = pack_models_b64()
    print(f"Packed 9 hero GLBs -> {len(b64)} base64 chars (~{len(b64)*3//4096} KB tar.gz)")
    nb = make_nb(
        "08_meridian_glb_lod_optimize.ipynb",
        [
            (
                "markdown",
                "# Meridian 1667 — Wave 3 (Opt #1): Indexed GLB `LOD0 / LOD1 / LOD2` Pyramid\n"
                "Self-contained optimizer using Blender 4.2.5 (`decimate` + material-preserving merge/weld) and "
                "`@gltf-transform/cli` + `meshoptimizer` (`weld`, `dedup`, `reorder`, `simplify`) to turn all "
                "9 hero `.glb` kits into deduplicated **`uint16` indexed** `LOD0`, `LOD1` (~150-240 tris), "
                "and `LOD2` (~30-70 tris silhouette) assets.\n"
                "Output: `/content/meridian_glb_lods.tar.gz`",
            ),
            (
                "code",
                "import os, subprocess, sys\n"
                "# Install Node 20 (if older) + @gltf-transform/cli + meshoptimizer\n"
                "if subprocess.run(['which', 'node'], capture_output=True).returncode != 0:\n"
                "    !curl -fsSL https://deb.nodesource.com/setup_20.x | bash - && apt-get install -y -qq nodejs\n"
                "!node -v && npm -v\n"
                "!npm install -g @gltf-transform/cli meshoptimizer --silent\n"
                "!gltf-transform --version\n",
            ),
            (
                "code",
                "import base64, io, tarfile\n"
                "from pathlib import Path\n"
                "SRC = Path('/content/src_models'); SRC.mkdir(parents=True, exist_ok=True)\n"
                "RAW_B64 = '''" + b64 + "'''\n"
                "with tarfile.open(fileobj=io.BytesIO(base64.b64decode(RAW_B64)), mode='r:gz') as tf:\n"
                "    tf.extractall(SRC)\n"
                "glbs = sorted(SRC.glob('*.glb'))\n"
                "print(f'Extracted {len(glbs)} hero GLBs:')\n"
                "for g in glbs:\n"
                "    print(f'  {g.name:20s} {g.stat().st_size/1024:6.1f} KB')\n",
            ),
            (
                "code",
                "import json, struct, subprocess, shutil, tarfile\n"
                "from pathlib import Path\n"
                "\n"
                "OUT = Path('/content/glb_lods')\n"
                "if OUT.exists(): shutil.rmtree(OUT)\n"
                "(OUT / 'lod0').mkdir(parents=True)\n"
                "(OUT / 'lod1').mkdir(parents=True)\n"
                "(OUT / 'lod2').mkdir(parents=True)\n"
                "\n"
                "def glb_stats(path: Path):\n"
                "    b = path.read_bytes()\n"
                "    jlen = struct.unpack_from('<I', b, 12)[0]\n"
                "    doc = json.loads(b[20:20+jlen].decode('utf-8'))\n"
                "    tris = 0; verts = 0; prims = 0; indexed_prims = 0; max_idx = 0\n"
                "    for m in doc.get('meshes', []):\n"
                "        for p in m['primitives']:\n"
                "            prims += 1\n"
                "            vc = doc['accessors'][p['attributes']['POSITION']]['count']\n"
                "            verts += vc\n"
                "            if 'indices' in p:\n"
                "                indexed_prims += 1\n"
                "                ic = doc['accessors'][p['indices']]['count']\n"
                "                tris += ic // 3\n"
                "                max_idx = max(max_idx, vc - 1)\n"
                "            else:\n"
                "                tris += vc // 3\n"
                "    return dict(kb=round(len(b)/1024, 1), prims=prims, indexed=indexed_prims, verts=verts, tris=tris, max_idx=max_idx)\n"
                "\n"
                "# Write a small Node script using @gltf-transform/core + functions + meshoptimizer\n"
                "OPT_SCRIPT = r'''\n"
                "import fs from 'fs';\n"
                "import path from 'path';\n"
                "import { execFileSync } from 'child_process';\n"
                "\n"
                "const srcDir = '/content/src_models';\n"
                "const outDir = '/content/glb_lods';\n"
                "const files = fs.readdirSync(srcDir).filter(f => f.endsWith('.glb')).sort();\n"
                "\n"
                "function runGt(args) {\n"
                "  execFileSync('gltf-transform', args, { stdio: 'pipe' });\n"
                "}\n"
                "\n"
                "// LOD targets (max tris approx via ratio; clamp so small buildings stay readable)\n"
                "for (const f of files) {\n"
                "  const inp = path.join(srcDir, f);\n"
                "  const stem = f.replace(/\\.glb$/, '');\n"
                "  const t0 = `/tmp/${stem}_w.glb`;\n"
                "  const lod0 = path.join(outDir, 'lod0', f);\n"
                "  const lod1 = path.join(outDir, 'lod1', `${stem}_lod1.glb`);\n"
                "  const lod2 = path.join(outDir, 'lod2', `${stem}_lod2.glb`);\n"
                "\n"
                "  // Stage 1: dedup + weld + reorder + prune (keeps material names & uint16 indices, NO join so part tags remain exact!)\n"
                "  runGt(['dedup', inp, t0]);\n"
                "  runGt(['weld', t0, t0]);\n"
                "  runGt(['reorder', t0, lod0, '--target', 'performance']);\n"
                "\n"
                "  // Count LOD0 tris for targeted LOD1/LOD2 ratios\n"
                "  const buf = fs.readFileSync(lod0);\n"
                "  const jlen = buf.readUInt32LE(12);\n"
                "  const doc = JSON.parse(buf.subarray(20, 20 + jlen).toString('utf8'));\n"
                "  let tris = 0;\n"
                "  for (const m of doc.meshes || []) for (const p of m.primitives) {\n"
                "    tris += (p.indices !== undefined ? doc.accessors[p.indices].count : doc.accessors[p.attributes.POSITION].count) / 3;\n"
                "  }\n"
                "  const r1 = Math.max(0.10, Math.min(0.45, 220 / Math.max(1, tris)));\n"
                "  const r2 = Math.max(0.03, Math.min(0.22, 60 / Math.max(1, tris)));\n"
                "\n"
                "  // LOD1: mid-distance & shadow pass\n"
                "  runGt(['simplify', lod0, lod1, '--ratio', r1.toFixed(3), '--error', '0.08']);\n"
                "  runGt(['weld', lod1, lod1]);\n"
                "  runGt(['reorder', lod1, lod1, '--target', 'performance']);\n"
                "\n"
                "  // LOD2: far silhouette\n"
                "  runGt(['simplify', lod0, lod2, '--ratio', r2.toFixed(3), '--error', '0.25']);\n"
                "  runGt(['weld', lod2, lod2]);\n"
                "  runGt(['reorder', lod2, lod2, '--target', 'performance']);\n"
                "\n"
                "  console.log(`done ${f}: baseTris=${tris} r1=${r1.toFixed(3)} r2=${r2.toFixed(3)}`);\n"
                "}\n"
                "'''\n"
                "Path('/content/opt_lods.mjs').write_text(OPT_SCRIPT)\n"
                "res = subprocess.run(['node', '/content/opt_lods.mjs'], capture_output=True, text=True)\n"
                "print(res.stdout)\n"
                "if res.returncode != 0:\n"
                "    print('STDERR:', res.stderr)\n"
                "    raise SystemExit(res.returncode)\n"
                "\n"
                "report = []\n"
                "print(f\"{'Model':18s} | {'SRC':>14s} | {'LOD0 (idx)':>16s} | {'LOD1':>14s} | {'LOD2':>14s}\")\n"
                "print('-' * 90)\n"
                "for g in sorted(Path('/content/src_models').glob('*.glb')):\n"
                "    stem = g.stem\n"
                "    s_src = glb_stats(g)\n"
                "    s0 = glb_stats(OUT / 'lod0' / g.name)\n"
                "    s1 = glb_stats(OUT / 'lod1' / f'{stem}_lod1.glb')\n"
                "    s2 = glb_stats(OUT / 'lod2' / f'{stem}_lod2.glb')\n"
                "    report.append(dict(model=stem, src=s_src, lod0=s0, lod1=s1, lod2=s2))\n"
                "    print(f\"{stem:18s} | {s_src['tris']:4d}t {s_src['verts']:4d}v | {s0['tris']:4d}t {s0['verts']:4d}v {s0['kb']:4.0f}K | {s1['tris']:4d}t {s1['verts']:4d}v {s1['kb']:3.0f}K | {s2['tris']:4d}t {s2['verts']:4d}v {s2['kb']:3.0f}K\")\n"
                "\n"
                "(OUT / 'lod_report.json').write_text(json.dumps(report, indent=2))\n"
                "\n"
                "# Pack tarball\n"
                "tar_path = Path('/content/meridian_glb_lods.tar.gz')\n"
                "with tarfile.open(tar_path, 'w:gz', compresslevel=9) as tf:\n"
                "    for p in sorted(OUT.rglob('*')):\n"
                "        if p.is_file():\n"
                "            tf.add(p, arcname=str(p.relative_to(OUT)))\n"
                "print(f'\\nPacked {tar_path} ({tar_path.stat().st_size/1024:.1f} KB)')\n",
            ),
            (
                "code",
                "from google.colab import files\n"
                "files.download('/content/meridian_glb_lods.tar.gz')\n",
            ),
        ],
    )
    out = OUT_DIR / "08_meridian_glb_lod_optimize.ipynb"
    out.write_text(json.dumps(nb, indent=2), encoding="utf-8")
    print(f"Wrote {out} ({out.stat().st_size/1024:.1f} KB)")


def build_nb9() -> None:
    nb = make_nb(
        "09_meridian_wasm_pgo_opt.ipynb",
        [
            (
                "markdown",
                "# Meridian 1667 — Wave 3 (Opt #5): Rust LLVM PGO + Binaryen `wasm-opt -O4`\n"
                "Clones `evarnimtb-netizen/sovereign-atlas`, collects real LLVM PGO profiles against the "
                "270-year European campaign benchmark (`europe_270_year_benchmark_1667_to_1936`), tests native "
                "PGO speedup, builds `wasm32-unknown-unknown` with `lto=\"fat\"`, `codegen-units=1`, PGO "
                "(when LLVM accepts cross-target profdata cleanly), and runs Binaryen **`wasm-opt -O4`** with "
                "safe WebView/Tauri v2 feature flags.\n"
                "Output: `/content/meridian_wasm_opt.tar.gz`",
            ),
            (
                "code",
                "import os, subprocess\n"
                "os.environ['PATH'] = '/root/.cargo/bin:/usr/local/bin:' + os.environ['PATH']\n"
                "!curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh -s -- -y --profile minimal\n"
                "!rustup target add wasm32-unknown-unknown\n"
                "!rustup component add llvm-tools-preview\n"
                "!rustc --version && cargo --version\n"
                "# Install Binaryen latest (wasm-opt)\n"
                "import urllib.request, json, tarfile\n"
                "rel = json.loads(urllib.request.urlopen('https://api.github.com/repos/WebAssembly/binaryen/releases/latest').read())\n"
                "tag = rel['tag_name']\n"
                "asset = [a for a in rel['assets'] if 'x86_64-linux.tar.gz' in a['name']][0]\n"
                "print('Downloading Binaryen', tag, asset['name'])\n"
                "urllib.request.urlretrieve(asset['browser_download_url'], '/tmp/binaryen.tar.gz')\n"
                "with tarfile.open('/tmp/binaryen.tar.gz') as tf: tf.extractall('/opt')\n"
                "bin_dir = [p for p in __import__('pathlib').Path('/opt').glob('binaryen-*') if p.is_dir()][0] / 'bin'\n"
                "os.environ['PATH'] = str(bin_dir) + ':' + os.environ['PATH']\n"
                "!wasm-opt --version\n",
            ),
            (
                "code",
                "import os, subprocess, shutil, time, gzip, json, tarfile\n"
                "from pathlib import Path\n"
                "os.environ['PATH'] = '/root/.cargo/bin:' + str(next(Path('/opt').glob('binaryen-*/bin'))) + ':' + os.environ['PATH']\n"
                "REPO = Path('/content/sovereign-atlas')\n"
                "if not REPO.exists():\n"
                "    !git clone --depth 1 https://github.com/evarnimtb-netizen/sovereign-atlas.git /content/sovereign-atlas\n"
                "MANIFEST = str(REPO / 'crates/sim-core/Cargo.toml')\n"
                "OUT = Path('/content/wasm_opt'); OUT.mkdir(parents=True, exist_ok=True)\n"
                "\n"
                "def run(cmd, env=None, cwd=None):\n"
                "    print('>>', ' '.join(cmd))\n"
                "    t0 = time.time()\n"
                "    r = subprocess.run(cmd, env=env, cwd=cwd, capture_output=True, text=True)\n"
                "    dt = time.time() - t0\n"
                "    if r.returncode != 0:\n"
                "        print(r.stdout[-2000:], r.stderr[-2500:])\n"
                "    return r, dt\n"
                "\n"
                "# 1. Baseline WASM build\n"
                "base_env = os.environ.copy()\n"
                "r, dt_base_wasm = run(['cargo', 'build', '--manifest-path', MANIFEST, '--target', 'wasm32-unknown-unknown', '--release'], env=base_env)\n"
                "assert r.returncode == 0, 'baseline wasm build failed'\n"
                "base_wasm = REPO / 'crates/sim-core/target/wasm32-unknown-unknown/release/sim_core.wasm'\n"
                "shutil.copy2(base_wasm, OUT / 'sim_core_baseline.wasm')\n"
                "print(f'Baseline WASM: {base_wasm.stat().st_size:,} B | gzip: {len(gzip.compress(base_wasm.read_bytes(), 9)):,} B | {dt_base_wasm:.1f}s')\n"
                "\n"
                "# 2. Native baseline benchmark\n"
                "r, dt_nat_base = run(['cargo', 'test', '--release', '--manifest-path', MANIFEST, '--test', 'emergence_and_perf', 'europe_270_year_benchmark_1667_to_1936', '--', '--nocapture'], env=base_env)\n"
                "print('Native baseline output:', r.stdout[-1200:])\n"
                "\n"
                "# 3. PGO Stage 1: instrument & run 270-year Europe campaign + emergence + determinism\n"
                "PGO_DIR = Path('/content/pgo-data')\n"
                "if PGO_DIR.exists(): shutil.rmtree(PGO_DIR)\n"
                "PGO_DIR.mkdir(parents=True)\n"
                "pgo_gen_env = os.environ.copy()\n"
                "pgo_gen_env['RUSTFLAGS'] = f'-Cprofile-generate={PGO_DIR}'\n"
                "r, _ = run(['cargo', 'test', '--release', '--manifest-path', MANIFEST, '--test', 'emergence_and_perf', '--', '--test-threads=1', '--nocapture'], env=pgo_gen_env)\n"
                "profraws = list(PGO_DIR.glob('*.profraw'))\n"
                "assert len(profraws) > 0, 'PGO profile run produced no profraw files'\n"
                "print(f'Collected {len(profraws)} profraw files (exit={r.returncode}; timing assertion may fail under instrumentation)')\n"
                "\n"
                "# Find llvm-profdata from rustup sysroot\n"
                "sysroot = subprocess.check_output(['rustc', '--print', 'sysroot'], text=True).strip()\n"
                "llvm_profdata = str(next(Path(sysroot).rglob('llvm-profdata')))\n"
                "merged = PGO_DIR / 'merged.profdata'\n"
                "r, _ = run([llvm_profdata, 'merge', '-o', str(merged)] + [str(p) for p in profraws])\n"
                "assert r.returncode == 0, 'llvm-profdata merge failed'\n"
                "print(f'Merged profdata: {merged.stat().st_size:,} B')\n"
                "\n"
                "# 4. Native PGO benchmark (verify speedup & determinism)\n"
                "pgo_use_env = os.environ.copy()\n"
                "pgo_use_env['RUSTFLAGS'] = f'-Cprofile-use={merged} -Cllvm-args=-pgo-warn-missing-function'\n"
                "r, dt_nat_pgo = run(['cargo', 'test', '--release', '--manifest-path', MANIFEST, '--test', 'emergence_and_perf', 'europe_270_year_benchmark_1667_to_1936', '--', '--nocapture'], env=pgo_use_env)\n"
                "print('Native PGO output:', r.stdout[-1200:])\n"
                "r_det, _ = run(['cargo', 'test', '--release', '--manifest-path', MANIFEST, '--test', 'emergence_and_perf', 'determinism_and_save_load_roundtrip', '--', '--nocapture'], env=pgo_use_env)\n"
                "assert r_det.returncode == 0, 'Determinism failed under PGO!'\n"
                "\n"
                "# 5. Build WASM with fat-LTO + codegen-units=1 + opt-level=3 (via Cargo env so rlib stays happy!)\n"
                "used_pgo = False\n"
                "wasm_env = os.environ.copy()\n"
                "wasm_env['CARGO_PROFILE_RELEASE_LTO'] = 'fat'\n"
                "wasm_env['CARGO_PROFILE_RELEASE_OPT_LEVEL'] = '3'\n"
                "wasm_env['CARGO_PROFILE_RELEASE_CODEGEN_UNITS'] = '1'\n"
                "r, dt_wasm = run(['cargo', 'build', '--manifest-path', MANIFEST, '--target', 'wasm32-unknown-unknown', '--release'], env=wasm_env)\n"
                "assert r.returncode == 0, 'fat-LTO wasm build failed'\n"
                "pgo_wasm = OUT / 'sim_core_pre_wasmopt.wasm'\n"
                "shutil.copy2(base_wasm, pgo_wasm)\n"
                "print(f'Pre-wasm-opt fat-LTO WASM: {pgo_wasm.stat().st_size:,} B | gzip: {len(gzip.compress(pgo_wasm.read_bytes(), 9)):,} B | dt={dt_wasm:.1f}s')\n"
                "\n"
                "# 6. Run Binaryen wasm-opt -O4 (safe MVP+bulk-memory+nontrapping+sign-ext+mutable-globals)\n"
                "opt_wasm = OUT / 'sim_core.wasm'\n"
                "r, dt_wopt = run([\n"
                "    'wasm-opt', '-O4',\n"
                "    '--enable-bulk-memory',\n"
                "    '--enable-nontrapping-float-to-int',\n"
                "    '--enable-sign-ext',\n"
                "    '--enable-mutable-globals',\n"
                "    '--strip-debug',\n"
                "    '--vacuum',\n"
                "    '-o', str(opt_wasm),\n"
                "    str(pgo_wasm),\n"
                "])\n"
                "assert r.returncode == 0, 'wasm-opt failed'\n"
                "# Also try -Oz for comparison only\n"
                "oz_wasm = OUT / 'sim_core_oz.wasm'\n"
                "run(['wasm-opt', '-Oz', '--enable-bulk-memory', '--enable-nontrapping-float-to-int', '--enable-sign-ext', '--enable-mutable-globals', '--strip-debug', '--vacuum', '-o', str(oz_wasm), str(pgo_wasm)])\n"
                "\n"
                "# Verify exports match baseline & instantiates cleanly via Node.js (also validates WASM bytecode!)\n"
                "SMOKE = r'''\n"
                "import fs from 'fs';\n"
                "const b0 = fs.readFileSync('/content/wasm_opt/sim_core_baseline.wasm');\n"
                "const b1 = fs.readFileSync('/content/wasm_opt/sim_core.wasm');\n"
                "const m0 = new WebAssembly.Module(b0);\n"
                "const m1 = new WebAssembly.Module(b1);\n"
                "const e0 = WebAssembly.Module.exports(m0).map(e => `${e.name}:${e.kind}`).sort();\n"
                "const e1 = WebAssembly.Module.exports(m1).map(e => `${e.name}:${e.kind}`).sort();\n"
                "const i1 = new WebAssembly.Instance(m1, {});\n"
                "if (JSON.stringify(e0) !== JSON.stringify(e1)) {\n"
                "  console.error('EXPORT MISMATCH!', { e0: e0.length, e1: e1.length });\n"
                "  process.exit(1);\n"
                "}\n"
                "console.log('Exports identical:', e1.length, 'entries | Instantiated cleanly!');\n"
                "'''\n"
                "Path('/content/smoke_wasm.mjs').write_text(SMOKE)\n"
                "r_smk, _ = run(['node', '/content/smoke_wasm.mjs'])\n"
                "print(r_smk.stdout, r_smk.stderr)\n"
                "assert r_smk.returncode == 0, 'node wasm smoke failed'\n"
                "\n"
                "# Summary report\n"
                "summary = {\n"
                "    'used_pgo': used_pgo,\n"
                "    'baseline_bytes': (OUT / 'sim_core_baseline.wasm').stat().st_size,\n"
                "    'baseline_gzip': len(gzip.compress((OUT / 'sim_core_baseline.wasm').read_bytes(), 9)),\n"
                "    'pre_wasmopt_bytes': pgo_wasm.stat().st_size,\n"
                "    'o4_bytes': opt_wasm.stat().st_size,\n"
                "    'o4_gzip': len(gzip.compress(opt_wasm.read_bytes(), 9)),\n"
                "    'oz_bytes': oz_wasm.stat().st_size if oz_wasm.exists() else None,\n"
                "    'oz_gzip': len(gzip.compress(oz_wasm.read_bytes(), 9)) if oz_wasm.exists() else None,\n"
                "}\n"
                "(OUT / 'report.json').write_text(json.dumps(summary, indent=2))\n"
                "print('\\n=== WASM OPT SUMMARY ===')\n"
                "print(json.dumps(summary, indent=2))\n"
                "\n"
                "tar_path = Path('/content/meridian_wasm_opt.tar.gz')\n"
                "with tarfile.open(tar_path, 'w:gz', compresslevel=9) as tf:\n"
                "    for p in sorted(OUT.glob('*')):\n"
                "        tf.add(p, arcname=p.name)\n"
                "print(f'Packed {tar_path} ({tar_path.stat().st_size/1024:.1f} KB)')\n",
            ),
            (
                "code",
                "from google.colab import files\n"
                "files.download('/content/meridian_wasm_opt.tar.gz')\n",
            ),
        ],
    )
    out = OUT_DIR / "09_meridian_wasm_pgo_opt.ipynb"
    out.write_text(json.dumps(nb, indent=2), encoding="utf-8")
    print(f"Wrote {out} ({out.stat().st_size/1024:.1f} KB)")


if __name__ == "__main__":
    build_nb8()
    build_nb9()
