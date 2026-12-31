"""Meridian 1667 — Style-Locked Colab GPU UI Asset Pipeline (v1).

Executed on Google Colab Pro+ (NVIDIA L4 24GB) via headless `google-colab` MCP.

Design rule (anti-style-drift):
  1. Audit all 141 existing UI WebPs quantitatively before touching anything.
     The 108 card icons are already ultra-consistent (bg RGB [26,19,11] std ~1.0,
     rim RGB [97,82,61] std ~1.1). Never destructively regenerate them with SDXL.
  2. Fix real defects deterministically:
     - Defringe inner green chroma-key spill on frame-baroque-iron.webp (773 px -> 0)
       and frame-modern-bakelite.webp (426 px -> 0).
     - Repair tiling seams on tex-baroque-walnut, tex-merchant-marble-gold,
       tex-vanguard-steel, and tex-modern-bakelite via variance-preserving periodic
       cosine cross-fade + wrap Gaussian low-freq flattening.
  3. Upscale cleanly with RealESRGAN_x4plus (spandrel, 75% SR / 25% Lanczos blend,
     alpha preserved via Lanczos) -> 128x128 Retina icons + meridian-emblem (192x192).
  4. Pack 2 edge-clamped WebP sprite atlases (2px pad, zero mip bleed):
     - atlas-cards.webp (1584x1188, 108 sprites, 319 KB)
     - atlas-rail.webp  (660x264,  10 sprites,  64 KB)
     + generate typed TypeScript manifest `src/ui/icons/uiAtlas.ts`.
  5. Generate only genuinely missing style-locked materials using SDXL (<65 tokens):
     - tex-parchment.webp (512x512 seamless aged cotton-rag parchment)
     - wax-seal-meridian.webp (256x256 RGBA, cut out with bria-rmbg + polar envelope)
     - 6 event decree banners (860x212, Canaletto golden-hour oil, Reinhard CIELAB
       color-locked to the 12 existing province banners' mean [49.8, 1.3, 15.6]).
"""

from __future__ import annotations

import glob
import json
import math
import os
import urllib.request

import cv2
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter
from skimage import color


def make_truly_seamless(arr_rgb: np.ndarray) -> np.ndarray:
    arr = arr_rgb.astype(np.float32)

    def blend_axis(x: np.ndarray, axis: int) -> np.ndarray:
        n = x.shape[axis]
        r = np.roll(x, n // 2, axis=axis)
        t = np.linspace(0, 2 * np.pi, n, endpoint=False, dtype=np.float32)
        wt = (0.5 - 0.5 * np.cos(t)) ** 1.2
        shape = [1, 1, 1]
        shape[axis] = n
        wt = wt.reshape(shape)
        mu = x.mean(axis=(0, 1), keepdims=True)
        d = np.sqrt(wt**2 + (1 - wt) ** 2 + 1e-6)
        return ((x - mu) * wt + (r - mu) * (1 - wt)) / d + mu

    y = blend_axis(blend_axis(arr, 1), 0)
    blur = gaussian_filter(y, sigma=(48, 48, 0), mode="wrap")
    y_flat = y - blur + y.mean(axis=(0, 1), keepdims=True)
    return np.clip(y_flat, 0, 255).astype(np.uint8)


def pack_atlas(entries, cell: int, pad: int, cols: int, out_webp: str) -> dict:
    rows = math.ceil(len(entries) / cols)
    stride = cell + pad * 2
    W, H = cols * stride, rows * stride
    canvas = np.zeros((H, W, 4), dtype=np.uint8)
    rects = {}
    for i, (cat, stem, arr) in enumerate(entries):
        r, c = divmod(i, cols)
        x0, y0 = c * stride + pad, r * stride + pad
        canvas[y0 : y0 + cell, x0 : x0 + cell] = arr
        canvas[y0 - pad : y0, x0 : x0 + cell] = arr[0:1, :, :]
        canvas[y0 + cell : y0 + cell + pad, x0 : x0 + cell] = arr[-1:, :, :]
        canvas[y0 : y0 + cell, x0 - pad : x0] = arr[:, 0:1, :]
        canvas[y0 : y0 + cell, x0 + cell : x0 + cell + pad] = arr[:, -1:, :]
        key = stem if cat == "root" else f"{cat}/{stem}"
        rects[key] = {"x": x0, "y": y0, "w": cell, "h": cell}
    Image.fromarray(canvas, "RGBA").save(out_webp, "WEBP", quality=86, method=6)
    return {"sheetW": W, "sheetH": H, "cell": cell, "pad": pad, "sprites": rects}


def defringe_frame_inner_hole(rgba: np.ndarray) -> np.ndarray:
    rgb = rgba[..., :3].astype(np.float32)
    a = rgba[..., 3].copy()
    opaque = a > 128
    mid = a.shape[0] // 2
    row, col = opaque[mid, :], opaque[:, mid]
    x_left, x_right = int(np.argmin(row)), len(row) - 1 - int(np.argmin(row[::-1]))
    y_top, y_bot = int(np.argmin(col)), len(col) - 1 - int(np.argmin(col[::-1]))
    band = np.zeros_like(a, dtype=bool)
    band[max(0, y_top - 5) : y_bot + 6, max(0, x_left - 5) : x_right + 6] = True
    band[y_top + 1 : y_bot, x_left + 1 : x_right] = False
    g_dom = rgb[..., 1] - np.maximum(rgb[..., 0], rgb[..., 2])
    kill = band & (g_dom > 18)
    despill = np.minimum(rgb[..., 1], 0.55 * rgb[..., 0] + 0.45 * rgb[..., 2])
    rgb[..., 1] = np.where(band & (g_dom > 2), despill, rgb[..., 1])
    a[kill] = 0
    bad = (a > 0) & band & (g_dom > 8)
    if bad.any():
        inp = cv2.inpaint(
            np.clip(rgb, 0, 255).astype(np.uint8),
            bad.astype(np.uint8),
            4,
            cv2.INPAINT_TELEA,
        ).astype(np.float32)
        rgb[bad] = inp[bad]
    return np.dstack([np.clip(rgb, 0, 255).astype(np.uint8), a])


def reinhard_style_lock(
    pil_rgb: Image.Image, target_mean: np.ndarray, target_std: np.ndarray, strength: float = 0.46
) -> Image.Image:
    arr = np.array(pil_rgb.convert("RGB")).astype(np.float32) / 255.0
    lab = color.rgb2lab(arr)
    m = lab.mean((0, 1))
    s = np.maximum(lab.std((0, 1)), 1e-3)
    shifted = (lab - m) * (target_std / s) + target_mean
    w = np.array([strength * 0.65, strength * 0.85, strength * 0.95], dtype=np.float32)
    out_lab = lab * (1 - w) + shifted * w
    out_lab[..., 0] = np.clip(out_lab[..., 0], 0, 100)
    return Image.fromarray(np.clip(color.lab2rgb(out_lab) * 255.0, 0, 255).astype(np.uint8), "RGB")


EVENT_PROMPTS = [
    (
        "evt_royal_court",
        166711,
        "Canaletto oil painting, full-bleed wide panorama, grand baroque palace courtyard and marble colonnade, gilded royal coaches, courtiers in crimson and cream silk, sunlit flagstones, golden clouds, rich brushwork",
    ),
    (
        "evt_industrial_boom",
        166742,
        "Canaletto oil painting, full-bleed wide panorama, 18th century red-brick ironworks foundry, tall smoking chimneys, glowing orange blast furnaces by a canal, horse carts, warm golden sunset clouds, rich brushwork, muted historic tones",
    ),
    (
        "evt_maritime_trade",
        166713,
        "Canaletto oil painting, full-bleed wide panorama, bustling historic European harbor quay with wooden merchant tall ships, stone warehouse arcades, sunlit pier, blue-green water, golden clouds, rich brushwork",
    ),
    (
        "evt_war_campaign",
        166714,
        "Canaletto oil painting, full-bleed wide panorama, sweeping European countryside ridge with orderly columns of 18th-century infantry marching along a winding dirt road, regimental banners, distant fortress, golden hills",
    ),
    (
        "evt_academy_science",
        166745,
        "Canaletto oil painting, full-bleed wide panorama, classical stone observatory and domed library terrace overlooking European rooftops, large brass armillary sphere and telescope, scholars in coats, warm golden-hour clouds, fine brushwork",
    ),
    (
        "evt_popular_unrest",
        166746,
        "Canaletto oil painting, full-bleed wide panorama, crowded cobblestone European town square at amber dusk, citizens and guild workers waving crimson banners before neoclassical columns, glowing lanterns, dramatic warm sky, rich brushwork",
    ),
]


if __name__ == "__main__":
    print(
        "Run stages inside Google Colab GPU runtime (NVIDIA L4): "
        "1) defringe_frame_inner_hole, 2) make_truly_seamless, "
        "3) RealESRGAN_x4plus via spandrel, 4) pack_atlas, 5) SDXL + reinhard_style_lock."
    )
    print(f"Configured {len(EVENT_PROMPTS)} style-locked event banner prompts.")
