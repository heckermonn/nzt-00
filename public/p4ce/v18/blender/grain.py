"""PR6 / Institute: the stone grain the page lays over every baked wall and floor (js/world.js, GRAIN).

  python grain.py ../assets/world/grain.webp

One 512 px picture that tiles in both directions, each channel averaging mid grey so a wall's baked tone is unchanged:
  R  a fine tooth with scattered pits      G  a mottle the size of a hand      B  slow clouds
"""
import sys
import numpy as np
from PIL import Image

N = 512
rs = np.random.RandomState(11)
fy, fx = np.meshgrid(np.fft.fftfreq(N) * N, np.fft.fftfreq(N) * N, indexing="ij"); f = np.hypot(fx, fy); f[0, 0] = 1


def band(lo, hi, slope):
    """Noise that tiles: white noise shaped in the frequency plane."""
    w = np.fft.fft2(rs.randn(N, N)) * (f ** -slope) * (f >= lo) * (f <= hi)
    a = np.real(np.fft.ifft2(w)); return (a - a.mean()) / a.std()


tooth = band(24, 256, 0.6)
pits = np.clip(band(40, 200, 0.2) - 1.7, 0, None); pits = pits / pits.max()           # a few small dark pits
r = 0.5 + 0.16 * tooth - 0.5 * pits
g = 0.5 + 0.2 * band(3, 40, 1.3)
b = 0.5 + 0.22 * band(1, 6, 1.6)
out = np.stack([x + (0.5 - x.mean()) for x in (r, g, b)], -1)
Image.fromarray((np.clip(out, 0, 1) * 255 + 0.5).astype(np.uint8)).save(sys.argv[1], "WEBP", quality=72, method=6)
