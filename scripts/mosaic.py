"""Turn a photograph into a teletext mosaic bitmap for the 1975 ROVERTEXT edition.

A teletext mosaic character is a 2 x 3 grid of blocks ("sextants"), so a picture N cells wide
and M rows high is a 1-bit image 2N pixels wide and 3M pixels high. This script crops and
scales the photograph to that size, evens out its tones, cuts it to black and white at a
threshold (or dithers it, with --dither), and writes it as lines of
'#' (lit) and '.' (dark). src/_data/rovertext.js turns those lines into mosaic characters.

Usage:
  python3 -I scripts/mosaic.py IMAGE OUT.txt --crop X,Y,W,H --cols N --rows M [--threshold T] [--dither] [--invert]

The Bryan Douglas mosaic (src/1975/mosaics/douglas.txt) was made from the 330px Commons
thumbnail of File:Bryan_Douglas.jpg with --crop 50,10,230,210 --cols 20 --rows 14 --threshold 125.

Teletext sextants are a little wider than they are tall on a 4:3 set (about 1.17 : 1 here),
so choose a crop whose width / height is about 1.17 * (2N) / (3M).
"""

import argparse

from PIL import Image, ImageOps


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("image")
    ap.add_argument("out")
    ap.add_argument("--crop", required=True, help="X,Y,W,H in source pixels")
    ap.add_argument("--cols", type=int, required=True)
    ap.add_argument("--rows", type=int, required=True)
    ap.add_argument("--threshold", type=int, default=128)
    ap.add_argument("--dither", action="store_true")
    ap.add_argument("--invert", action="store_true")
    a = ap.parse_args()

    x, y, w, h = (int(v) for v in a.crop.split(","))
    img = Image.open(a.image).convert("L").crop((x, y, x + w, y + h))
    img = ImageOps.equalize(img)
    img = img.resize((a.cols * 2, a.rows * 3), Image.LANCZOS)
    if a.invert:
        img = ImageOps.invert(img)
    if a.dither:
        bw = img.convert("1")  # Floyd-Steinberg
    else:
        bw = img.point(lambda v: 255 if v > a.threshold else 0).convert("1")
    px = bw.load()
    lines = ["".join("#" if px[i, j] else "." for i in range(bw.width)) for j in range(bw.height)]
    with open(a.out, "w") as f:
        f.write("\n".join(lines) + "\n")


if __name__ == "__main__":
    main()
