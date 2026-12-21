"""PR6 / Institute: the printed label of every record in the catalogue (blender/catalog.json, written from
js/catalog.js). One label wraps three fifths of the way round a vial, so only its middle is read from the front:
the record sits there, the series to its left, the handling line to its right.

  python labels.py OUT_DIR [ATLAS.webp]     OUT_DIR/<id>.png for Cycles; the atlas (8 across, every record in catalogue order) for the page
"""
import json, os, sys
from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
W, H = 1280, 448                       # 2.86 : 1, the label's own proportion on the vial
PAPER, INK, DIM, RULE, ORANGE = (238, 240, 236), (23, 28, 31), (92, 106, 114), (150, 162, 168), (233, 133, 70)
FD = os.path.join(os.environ.get("PR6_FONTS", "/usr/share/fonts/truetype"), "")     # PR6_FONTS: a folder holding freefont/ and dejavu/ (on a Mac, the site's own fonts as .ttf)
F = lambda name, px: ImageFont.truetype(FD + name, px)
SANS, BOLD, MONO = "freefont/FreeSans.ttf", "freefont/FreeSansBold.ttf", "dejavu/DejaVuSansMono.ttf"
RUO = ["RESEARCH USE ONLY.", "NOT FOR HUMAN OR", "VETERINARY USE."]


def spaced(d, xy, text, font, fill, track=0.0):
    x, y = xy
    for ch in text:
        d.text((x, y), ch, font=font, fill=fill); x += d.textlength(ch, font=font) + track
    return x


TONES = json.load(open(os.path.join(HERE, "tones.json")))     # one colour per Series (cap, band, page swatch)


def hexrgb(h):
    return tuple(int(h[i:i + 2], 16) for i in (0, 2, 4))


def lum(c):
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]


def fit_lines(d, text, font_name, width, big, small, max_lines=2):
    """The name as large as it goes in `width`: one line if it can, else two, breaking at a space or a plus."""
    words = text.split(" ")
    for px in range(big, small - 1, -2):
        f = F(font_name, px)
        if d.textlength(text, font=f) <= width:
            return [text], f, px
    for px in range(big, small - 1, -2):
        f = F(font_name, px); best = None
        for k in range(1, len(words)):
            a, b = " ".join(words[:k]), " ".join(words[k:])
            if max(d.textlength(a, font=f), d.textlength(b, font=f)) <= width:
                best = [a, b]; break
        if best:
            return best, f, px
    return [text], F(font_name, small), small


def label(r):
    """Dec 2026 label: what tells one vial from another faces the reader. A band in the Series colour carries the
    Series number; the compound's name is the largest thing on the vial, its strength the next; PR6 steps back."""
    im = Image.new("RGB", (W, H), PAPER); d = ImageDraw.Draw(im)
    tone = hexrgb(TONES[r["c"]][0]); on_tone = INK if lum(tone) > 120 else PAPER
    x0, x1 = int(W * 0.30), int(W * 0.70)                      # what faces the reader
    # ---- left: the series, as a giant cropped numeral
    d.text((int(W * 0.035), -60), r["c"], font=F(BOLD, 300), fill=(214, 218, 214))
    spaced(d, (int(W * 0.05), 262), "SERIES " + r["c"], F(MONO, 22), DIM, 4)
    words, line, y = r["field"].upper().split(), "", 296
    for w in words + [None]:
        if w is None or d.textlength((line + " " + w).strip(), font=F(MONO, 22)) > W * 0.2:
            spaced(d, (int(W * 0.05), y), line, F(MONO, 22), INK, 1.5); y += 32; line = w or ""
        else:
            line = (line + " " + w).strip()
    # ---- the band, in the Series colour, with its number running up it
    bw = 74
    d.rectangle([x0 - 6, 0, x0 - 6 + bw, H], fill=tone)
    if lum(tone) > 220:                                        # a white band still needs its edges
        for xx in (x0 - 6, x0 - 6 + bw):
            d.line([(xx, 0), (xx, H)], fill=RULE, width=2)
    num = Image.new("RGBA", (H, bw), (0, 0, 0, 0)); dn = ImageDraw.Draw(num)
    spaced(dn, (36, 14), "SERIES " + r["c"], F(MONO, 30), on_tone, 6)
    im.paste(num.rotate(90, expand=True), (x0 - 6, 0), num.rotate(90, expand=True))
    # ---- middle: the record
    cx0 = x0 + bw + 22; cw = x1 - cx0 - 6
    lines, f, px = fit_lines(d, r["name"].upper(), BOLD, cw, 92, 46)
    y = 34 if len(lines) == 1 else 22
    for ln in lines:
        d.text((cx0, y), ln, font=f, fill=INK); y += int(px * 1.0)
    y = max(y + 14, 150)
    d.line([(cx0, y), (x1, y)], fill=INK, width=3)
    d.text((cx0, y + 14), r["size"].upper().replace(" MG", " mg"), font=F(BOLD, 64), fill=INK)
    spaced(d, (cx0 + 2, y + 98), r["id"], F(MONO, 26), INK, 3)
    spaced(d, (cx0 + 2, y + 136), (r["cls"] + " · " + r["form"]).upper(), F(MONO, 18), DIM, 1.2)
    # the wordmark, small, with the kit's one orange stroke
    wx = x1 - d.textlength("PR6", font=F(BOLD, 40)) - 30
    d.text((wx, H - 92), "PR6", font=F(BOLD, 40), fill=INK)
    d.line([(x1 - 22, H - 52), (x1 - 8, H - 84)], fill=ORANGE, width=5)
    for k in range(0, 31):
        x = cx0 + (wx - 24 - cx0) * k / 30; d.line([(x, H - 40), (x, H - (30 if k % 5 else 22))], fill=RULE, width=2)
    # ---- right: handling
    d.line([(x1 + 34, 44), (x1 + 34, H - 44)], fill=RULE, width=2)
    y = 56
    for t in RUO:
        spaced(d, (x1 + 62, y), t, F(MONO, 22), INK, 1.5); y += 32
    y += 20
    for t in ("SEALED, CRIMPED", "GLASS VIAL", "LOT ON CERTIFICATE"):
        spaced(d, (x1 + 62, y), t, F(MONO, 22), DIM, 1.5); y += 32
    spaced(d, (x1 + 62, H - 84), "FORMULARY", F(MONO, 22), DIM, 5)
    return im


if __name__ == "__main__":
    out = sys.argv[1]; os.makedirs(out, exist_ok=True)
    recs = json.load(open(os.path.join(HERE, "catalog.json")))
    ims = {}
    for r in recs:
        ims[r["id"]] = label(r); ims[r["id"]].save(os.path.join(out, r["id"] + ".png"))
    if len(sys.argv) > 2:
        # every record, in catalogue order (Series, then number), eight to a row: the cold cabinet shows them all.
        # 8 x 480 = 3840 px wide, under the 4096 px a phone's GPU can take.
        cw, ch, cols = 480, 168, 8
        order = sorted(recs, key=lambda r: (r["c"], r["i"])); rows = (len(order) + cols - 1) // cols
        atlas = Image.new("RGB", (cw * cols, ch * rows), PAPER)
        for j, r in enumerate(order):
            atlas.paste(ims[r["id"]].resize((cw, ch), Image.LANCZOS), ((j % cols) * cw, (j // cols) * ch))
        atlas.save(sys.argv[2], "WEBP", quality=88, method=6)
        print("atlas", atlas.size, os.path.getsize(sys.argv[2]) // 1024, "KB")
