"""Draws the material textures in docs/textures. Needs numpy and Pillow.

Run once by hand: python3 scripts/textures.py
Noise is shaped in the frequency domain, so every texture tiles without a seam.
"""
import pathlib
import numpy as np
from PIL import Image

OUT = pathlib.Path(__file__).parent.parent / "docs" / "textures"
rng = np.random.default_rng(1756)


def noise(h, w, scale_y, scale_x, falloff=2.0):
    """Tiling noise in -1..1. The scales are the size of a blob in pixels."""
    fy = np.fft.fftfreq(h)[:, None] * scale_y
    fx = np.fft.rfftfreq(w)[None, :] * scale_x
    shape = 1 / (1 + (fy**2 + fx**2)) ** falloff
    field = np.fft.irfft2(np.fft.rfft2(rng.standard_normal((h, w))) * shape, s=(h, w))
    field -= field.mean()
    return np.clip(field / (3 * field.std()), -1, 1)


def ramp(value, stops):
    """Maps 0..1 to a colour between hex stops."""
    at = np.array([s for s, _ in stops])
    rgb = np.array([[int(c[i:i + 2], 16) for i in (0, 2, 4)] for _, c in stops], float)
    return np.stack([np.interp(value, at, rgb[:, k]) for k in range(3)], -1)


def save(name, pixels, quality=86):
    pixels = np.clip(pixels, 0, 255).astype(np.uint8)
    Image.fromarray(pixels).save(OUT / f"{name}.webp", quality=quality, method=6)


def wood():
    h, w = 1024, 1024
    v = np.arange(h)[:, None] / h
    warp = noise(h, w, 260, 900, 2.4) * 1.5 + noise(h, w, 60, 700, 2) * 0.22
    rings = 0.5 + 0.5 * np.sin(2 * np.pi * (7 * v + warp * 1.6))
    fine = noise(h, w, 3, 260, 1.6)
    pores = np.clip(noise(h, w, 1.6, 46, 1.5) * 2.4 - 0.9, 0, 1)
    tone = 0.18 + 0.42 * rings**1.6 + 0.2 * fine + 0.16 * noise(h, w, 300, 500)
    colour = ramp(np.clip(tone, 0, 1), [(0, "2b150b"), (0.35, "4d2814"), (0.7, "74421f"), (1, "96602f")])
    colour *= (1 - 0.55 * pores)[..., None]
    save("wood", colour)
    save("wood-relief", 165 + 34 * fine + 20 * rings - 120 * pores)


def leather():
    h = w = 512
    crease = 1 - np.abs(noise(h, w, 9, 9, 2.2)) * 2.6
    grain = 1 - np.abs(noise(h, w, 4, 4, 2)) * 2.2
    relief = 150 - 60 * np.clip(crease, 0, 1) ** 3 - 34 * np.clip(grain, 0, 1) ** 2 + 26 * noise(h, w, 2, 2)
    save("leather-relief", relief)
    # Wear and sprinkling, multiplied over the dye. 200 means unchanged.
    sprinkle = np.clip(noise(h, w, 2.2, 2.2, 2) * 3 - 1.35, 0, 1)
    cloud = noise(h, w, 90, 90, 2) * 26 + noise(h, w, 22, 22, 2) * 15
    save("leather-wear", 200 + cloud - 95 * sprinkle)


def paper():
    h, w = 1360, 1024
    y, x = np.mgrid[0:h, 0:w].astype(float)
    tone = 0.78 + 0.10 * noise(h, w, 240, 240) + 0.05 * noise(h, w, 30, 30) + 0.045 * noise(h, w, 2, 7)
    tone += 0.012 * np.sin(2 * np.pi * y / 5) - 0.028 * (np.abs((x % 128) - 64) < 1.2)
    edge = np.minimum(np.minimum(x, w - x) / w, np.minimum(y, h - y) / h)
    tone -= 0.36 * np.exp(-(edge + 0.02 * noise(h, w, 120, 120)) * 20)
    colour = ramp(np.clip(tone, 0, 1), [(0, "7a5426"), (0.45, "bd9458"), (0.72, "e2cb9b"), (1, "f3e6c6")])
    for _ in range(130):  # foxing
        cy, cx, r = rng.uniform(0, h), rng.uniform(0, w), rng.exponential(4.5) + 1.2
        blot = np.exp(-(((y - cy) ** 2 + (x - cx) ** 2) / (2 * r * r)))[..., None]
        colour = colour * (1 - blot * 0.26) + np.array([146, 88, 36]) * blot * 0.26
    save("paper", colour, 84)


def marble():
    h = w = 768
    v, u = np.mgrid[0:h, 0:w].astype(float) / h
    tooth = np.abs(((u * 16 + 0.10 * np.sin(2 * np.pi * 4 * v)) % 1) - 0.5) * 2
    comb = 2.6 * tooth**1.5
    flow = 27 * v + comb + 1.1 * noise(h, w, 90, 90, 2) + 0.12 * noise(h, w, 8, 8)
    dyes = np.array([[122, 34, 30], [222, 196, 148], [38, 56, 84], [198, 140, 62], [92, 26, 28],
                     [226, 206, 166], [58, 84, 80], [168, 78, 44], [34, 44, 66]], float)
    band = flow % 9
    low = band.astype(int) % 9
    part = band - np.floor(band)
    blend = np.clip((part - 0.9) / 0.1, 0, 1)[..., None]
    colour = dyes[low] * (1 - blend) + dyes[(low + 1) % 9] * blend
    vein = np.exp(-((part - 0.5) ** 2) / 0.35)[..., None]
    colour = colour * (0.8 + 0.2 * vein) + 7 * noise(h, w, 2, 2)[..., None]
    save("marble", colour * 0.92, 82)


OUT.mkdir(parents=True, exist_ok=True)
for draw in (wood, leather, paper, marble):
    draw()
