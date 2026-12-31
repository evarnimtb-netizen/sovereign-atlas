#!/usr/bin/env bash
# Offline KTX2 / Basis Universal UASTC encoder for Meridian 1667 PBR textures.
#
# Prerequisite: KTX-Software CLI (`toktx`), e.g.:
#   macOS: brew install ktx-software  (or download from KhronosGroup/KTX-Software releases)
#
# Usage:
#   ./scripts/encode-ktx2.sh [input_dir=public/textures] [output_dir=public/textures/ktx2]
#
# Encodes 1024-2048px albedo textures as UASTC + Zstandard supercompression (sRGB)
# with full mipmap chains, achieving ~4-6x lower GPU VRAM than RGBA8 on desktop/mobile.

set -euo pipefail

IN_DIR="${1:-public/textures}"
OUT_DIR="${2:-public/textures/ktx2}"

if ! command -v toktx >/dev/null 2>&1; then
  echo "error: 'toktx' not found on PATH." >&2
  echo "Install KTX-Software (https://github.com/KhronosGroup/KTX-Software/releases) and re-run." >&2
  exit 1
fi

mkdir -p "$OUT_DIR"

for src in "$IN_DIR"/*.webp "$IN_DIR"/*.jpg "$IN_DIR"/*.png; do
  [ -e "$src" ] || continue
  name="$(basename "${src%.*}")"
  dst="$OUT_DIR/${name}.ktx2"
  echo "Encoding $src -> $dst (UASTC level 3, mipmaps, Zstd)..."
  toktx \
    --t2 \
    --encode uastc \
    --uastc_quality 3 \
    --zcmp 18 \
    --genmipmap \
    --assign_oetf srgb \
    --target_type RGBA \
    "$dst" "$src"
done

echo "Done. Encoded KTX2 files written to $OUT_DIR"
ls -lh "$OUT_DIR"/*.ktx2 2>/dev/null || true
