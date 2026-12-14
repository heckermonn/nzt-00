# Insignia maps for the Exposure print: mask.png (ink where the insignia is) and dist.png (distance from the insignia's
# edge, 16-bit, 0 at the edge, growing outward; used to burn the print away from the lines).
#   python insignia_maps.py <svg> <outdir> [size]
import sys, re, numpy as np
from PIL import Image, ImageDraw
svg, out = sys.argv[1], sys.argv[2]; N = int(sys.argv[3]) if len(sys.argv) > 3 else 1024
d = re.search(r' d="([^"]+)"', open(svg).read()).group(1)
polys, cur = [], []
for cmd, args in re.findall(r'([MLZ])([^MLZ]*)', d):
    nums = [float(x) for x in re.findall(r'-?\d*\.?\d+', args)]
    if cmd == 'M':
        if cur: polys.append(cur)
        cur = [(nums[0], nums[1])]
    elif cmd == 'L':
        cur += [(nums[i], nums[i + 1]) for i in range(0, len(nums), 2)]
    else:
        if cur: polys.append(cur); cur = []
if cur: polys.append(cur)
m = np.zeros((N, N), bool)
for p in polys:                                  # even-odd: each ring flips what it covers
    im = Image.new('1', (N, N), 0); ImageDraw.Draw(im).polygon([(x * N / 100, y * N / 100) for x, y in p], fill=1)
    m ^= np.array(im, bool)
def edt1(f):
    n = len(f); v = np.zeros(n, int); z = np.zeros(n + 1); d = np.zeros(n); k = 0; z[0], z[1] = -1e20, 1e20
    for q in range(1, n):
        s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k])
        while s <= z[k]:
            k -= 1; s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k])
        k += 1; v[k] = q; z[k] = s; z[k + 1] = 1e20
    k = 0
    for q in range(n):
        while z[k + 1] < q: k += 1
        d[q] = (q - v[k]) ** 2 + f[v[k]]
    return d
g = np.where(m, 0, 1e20).astype(float)
for x in range(N): g[:, x] = edt1(g[:, x])
for y in range(N): g[y, :] = edt1(g[y, :])
dist = np.sqrt(g) / N                              # 0 inside/at the edge, up to ~0.7 at the far corners
Image.fromarray(np.where(m, 255, 0).astype(np.uint8)).save(f'{out}/mask.png')
Image.fromarray((np.clip(dist / 0.75, 0, 1) * 65535).astype(np.uint16)).save(f'{out}/dist.png')
print('maps', N, m.mean())
