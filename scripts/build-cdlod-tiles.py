#!/usr/bin/env python3
"""
Offline Copernicus GLO-90 -> River-Carved CDLOD Height Tile Builder for Meridian 1667.

Generates 258x258 (256 interior + 1px apron border) big-endian-free uint16 RG8 elevation
tiles covering Europe (-25..48E, 34..72N) at quadtree zoom levels z=0..4 (up to 4096x4096
effective DEM resolution!) for hosting on Cloudflare R2 / S3 / CDN via `VITE_CDLOD_TILE_URL`.

Keep generated tiles OUTSIDE git and `public/maps/` (repo budget cap is 12 MB).

Prerequisites for real Copernicus GLO-90 COG inputs:
  pip install numpy rasterio shapely

Example usage (real DEM + Natural Earth rivers):
  python3 scripts/build-cdlod-tiles.py \
    --dem ./dem/europe_glo90_mosaic.tif \
    --rivers ./data/ne_10m_rivers_europe.geojson \
    --out ./dist-cdlod \
    --max-level 4

Validation / dry-run (no GIS packages needed — uses numpy only to emit synthetic test tiles):
  python3 scripts/build-cdlod-tiles.py --synthetic --out /tmp/meridian-cdlod-test --max-level 1

Upload recipe (Cloudflare R2 via Wrangler):
  npx wrangler r2 object put meridian-dem/{z}/{x}/{y}.rg16 --file=...
  # Then build frontend with:
  VITE_CDLOD_TILE_URL="https://dem.your-domain.example/{z}/{x}/{y}.rg16" npm run build
"""

from __future__ import annotations

import argparse
import json
import math
from pathlib import Path
import sys
import numpy as np

LON_MIN, LON_MAX = -25.0, 48.0
LAT_MIN, LAT_MAX = 34.0, 72.0
TILE_INTERIOR = 256
TILE_SIZE = 258  # 256 interior + 1px seam apron
HEIGHT_MIN_M = -500.0
HEIGHT_MAX_M = 8500.0


def pack_rg8(elev_m: np.ndarray) -> np.ndarray:
    """Packs float32 metric heights into (H, W, 2) uint8 matching `src/map/cdlodTerrain.ts`."""
    norm = np.clip((elev_m - HEIGHT_MIN_M) / (HEIGHT_MAX_M - HEIGHT_MIN_M), 0.0, 1.0)
    u16 = np.rint(norm * 65535.0).astype(np.uint16)
    out = np.empty((*elev_m.shape, 2), dtype=np.uint8)
    out[..., 0] = (u16 >> 8) & 0xFF  # hi byte -> R
    out[..., 1] = u16 & 0xFF         # lo byte -> G
    return out


def carve_rivers(elev_m: np.ndarray, lon0: float, lon1: float, lat0: float, lat1: float, rivers_path: Path | None) -> np.ndarray:
    """Carves smooth V-shaped river valley beds along Natural Earth river centerlines."""
    if rivers_path is None or not rivers_path.exists():
        return elev_m
    try:
        from shapely.geometry import shape
        from shapely.ops import unary_union
    except ImportError:
        print("warning: shapely not installed; skipping river bed carving.", file=sys.stderr)
        return elev_m

    with rivers_path.open("r", encoding="utf-8") as fh:
        gj = json.load(fh)
    feats = gj.get("features", [])
    geoms = [shape(f["geometry"]) for f in feats if f.get("geometry")]
    if not geoms:
        return elev_m

    h, w = elev_m.shape
    lons = np.linspace(lon0, lon1, w, dtype=np.float32)
    lats = np.linspace(lat1, lat0, h, dtype=np.float32)
    # Approximate degree radius (~450 m valley floor + gentle 1.6 km slope walls)
    half_deg = 0.015
    for geom in geoms:
        gx0, gy0, gx1, gy1 = geom.bounds
        if gx1 + half_deg < lon0 or gx0 - half_deg > lon1 or gy1 + half_deg < lat0 or gy0 - half_deg > lat1:
            continue
        # Sample centerline segments densely for fast numpy distance carving
        lines = [geom] if geom.geom_type == "LineString" else list(getattr(geom, "geoms", []))
        for ln in lines:
            coords = np.asarray(ln.coords, dtype=np.float32)
            for i in range(len(coords) - 1):
                x0, y0 = coords[i, 0], coords[i, 1]
                x1, y1 = coords[i + 1, 0], coords[i + 1, 1]
                ix0 = max(0, int(((min(x0, x1) - half_deg) - lon0) / (lon1 - lon0) * (w - 1)))
                ix1 = min(w - 1, int(((max(x0, x1) + half_deg) - lon0) / (lon1 - lon0) * (w - 1)) + 1)
                iy0 = max(0, int((lat1 - (max(y0, y1) + half_deg)) / (lat1 - lat0) * (h - 1)))
                iy1 = min(h - 1, int((lat1 - (min(y0, y1) - half_deg)) / (lat1 - lat0) * (h - 1)) + 1)
                if ix1 <= ix0 or iy1 <= iy0:
                    continue
                gx, gy = np.meshgrid(lons[ix0:ix1 + 1], lats[iy0:iy1 + 1])
                dx, dy = x1 - x0, y1 - y0
                denom = max(dx * dx + dy * dy, 1e-12)
                t = np.clip(((gx - x0) * dx + (gy - y0) * dy) / denom, 0.0, 1.0)
                dist = np.hypot(gx - (x0 + t * dx), gy - (y0 + t * dy))
                carve = np.clip(1.0 - dist / half_deg, 0.0, 1.0) ** 2 * 38.0
                elev_m[iy0:iy1 + 1, ix0:ix1 + 1] -= carve
    return elev_m


def sample_synthetic_tile(lon0: float, lon1: float, lat0: float, lat1: float) -> np.ndarray:
    """Produces a realistic synthetic Alpine-style height tile for dry-run pipeline verification."""
    lons = np.linspace(lon0, lon1, TILE_SIZE, dtype=np.float32)
    lats = np.linspace(lat1, lat0, TILE_SIZE, dtype=np.float32)
    gx, gy = np.meshgrid(lons, lats)
    alps = 3400.0 * np.exp(-(((gx - 10.0) / 5.5) ** 2 + ((gy - 46.5) / 1.8) ** 2))
    ridges = 520.0 * np.abs(np.sin(gx * 0.9) * np.cos(gy * 1.1))
    valley = np.maximum(0.0, alps + ridges - 120.0)
    return valley.astype(np.float32)


def sample_dem_tile(ds, lon0: float, lon1: float, lat0: float, lat1: float) -> np.ndarray:
    """Reads and resamples a Copernicus GLO-90 GeoTIFF window into a 258x258 apron tile."""
    from rasterio.enums import Resampling
    from rasterio.windows import from_bounds

    win = from_bounds(lon0, lat0, lon1, lat1, ds.transform)
    arr = ds.read(
        1,
        window=win,
        out_shape=(TILE_SIZE, TILE_SIZE),
        boundless=True,
        fill_value=0.0,
        resampling=Resampling.bilinear,
    ).astype(np.float32)
    if ds.nodata is not None:
        arr = np.where(arr == ds.nodata, 0.0, arr)
    return arr


def main() -> int:
    parser = argparse.ArgumentParser(description="Build CDLOD RG8 16-bit height tiles from Copernicus GLO-90 DEM.")
    parser.add_argument("--dem", type=Path, default=None, help="Path to Copernicus GLO-90 GeoTIFF mosaic.")
    parser.add_argument("--rivers", type=Path, default=None, help="Optional Natural Earth rivers GeoJSON for valley carving.")
    parser.add_argument("--out", type=Path, required=True, help="Output directory for {z}/{x}/{y}.rg16 tiles.")
    parser.add_argument("--max-level", type=int, default=4, help="Max quadtree zoom level (0..5; 4 = 4096px effective).")
    parser.add_argument("--synthetic", action="store_true", help="Emit synthetic Alpine test tiles without rasterio.")
    args = parser.parse_args()

    if not args.synthetic and (args.dem is None or not args.dem.exists()):
        print("error: supply --dem <mosaic.tif> or pass --synthetic for dry-run verification.", file=sys.stderr)
        return 2

    ds = None
    if not args.synthetic:
        try:
            import rasterio
        except ImportError:
            print("error: rasterio is required for GeoTIFF inputs (pip install rasterio shapely).", file=sys.stderr)
            return 2
        ds = rasterio.open(args.dem)

    total_tiles = 0
    for z in range(0, args.max_level + 1):
        count = 1 << z
        lon_step = (LON_MAX - LON_MIN) / count
        lat_step = (LAT_MAX - LAT_MIN) / count
        apron_lon = lon_step / TILE_INTERIOR
        apron_lat = lat_step / TILE_INTERIOR

        for ty in range(count):
            for tx in range(count):
                lon0 = LON_MIN + tx * lon_step - apron_lon
                lon1 = LON_MIN + (tx + 1) * lon_step + apron_lon
                lat0 = LAT_MIN + ty * lat_step - apron_lat
                lat1 = LAT_MIN + (ty + 1) * lat_step + apron_lat

                if args.synthetic:
                    elev = sample_synthetic_tile(lon0, lon1, lat0, lat1)
                else:
                    elev = sample_dem_tile(ds, lon0, lon1, lat0, lat1)
                elev = carve_rivers(elev, lon0, lon1, lat0, lat1, args.rivers)
                rg8 = pack_rg8(elev)

                out_file = args.out / str(z) / str(tx) / f"{ty}.rg16"
                out_file.parent.mkdir(parents=True, exist_ok=True)
                out_file.write_bytes(rg8.tobytes())
                total_tiles += 1

    if ds is not None:
        ds.close()

    manifest = {
        "format": "rg8_u16_le_height",
        "tileInterior": TILE_INTERIOR,
        "tileSize": TILE_SIZE,
        "heightMinM": HEIGHT_MIN_M,
        "heightMaxM": HEIGHT_MAX_M,
        "bounds": {"lonMin": LON_MIN, "lonMax": LON_MAX, "latMin": LAT_MIN, "latMax": LAT_MAX},
        "maxLevel": args.max_level,
        "tileCount": total_tiles,
        "urlTemplate": "{z}/{x}/{y}.rg16",
    }
    args.out.mkdir(parents=True, exist_ok=True)
    (args.out / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
    print(f"Wrote {total_tiles} tiles ({args.out}/manifest.json)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
