"""Draws the installer's pictures (needs Pillow). Run from the project folder after changing something here:
python build/installer/art.py

movie-<scale>.avi  The book: it opens, turns a page for each tip, and gets a tick. Windows' own animation control
                   plays it, also while files are copied. It knows only 256 colours and RLE8, so that is written here.
bye-<scale>.avi    The same for the uninstaller: the book opens, turns pages, and closes.
*.png              The buttons at 200%. installer.nsh makes them the right size for the screen.
"""
import math, multiprocessing, os, struct
from PIL import Image, ImageChops, ImageDraw, ImageFont

OUT = os.path.dirname(os.path.abspath(__file__))
FONTS = "C:/Windows/Fonts/"
BG, INK, ORANGE, PEACH, LINE = "#0e0f11", "#ece9e2", "#d9734a", "#e8a27a", "#6b6354"

W, H = 560, 230  # at 100%
SCALES = (100, 150, 200)
FPS = 20
# installer.nsh plays these frames: keep its MOVIE_* and BYE_* numbers equal to what this script prints.
OPEN, TURN, HOLD, TICK, REST, CLOSE = 14, 12, 68, 12, 20, 18
TIPS = [
    "Select a word to see its meaning and hear how it sounds.",
    "Save a word, and it comes back for review at the right time.",
    "Press F for focus mode: only you and the page.",
    "Press Ctrl K to find a word, a page or a chapter.",
    "Ask AI to explain a figure, a sentence or a whole page.",
    "Read at night? The sun and moon button changes the colours.",
]

def mix(a, b, t):
    a, b = ([int(c[i:i + 2], 16) for i in (1, 3, 5)] for c in (a, b))
    return tuple(round(x + (y - x) * t) for x, y in zip(a, b))

def ease(t):
    return 1 - (1 - t) ** 3

def curve(*p, n=24):
    return [tuple(sum(math.comb(3, i) * (1 - t) ** (3 - i) * t ** i * p[i][k] for i in range(4)) for k in (0, 1))
            for t in (j / n for j in range(n + 1))]

# The right page of src/assets/brand.svg. The spine is x = 0; the left page is its mirror image.
PAGE = curve((0, 19), (6, 14.5), (14, 13.5), (21.5, 15)) + curve((21.5, 47), (14, 45.5), (6, 46.5), (0, 51))
ROW = curve((5, 25.2), (8.5, 23.6), (12, 23.1), (16, 23.5), n=70)

def page(d, cx, k, width, fill, rows, mark=None, grow=1.0, ink=LINE):
    """One page, `width` from 1 (flat, right) through 0 (standing up) to -1 (flat, left)."""
    lift = (1 - abs(width)) * 3  # a page that stands up comes towards you
    at = lambda x, y: (cx + x * width * k, (y - 13 + (y - 33) * lift / 33 * abs(x) / 21.5) * k)
    d.polygon([at(*p) for p in PAGE], fill=fill)
    if abs(width) < 0.12:
        return
    def stroke(dy, color, w, upto=1.0):
        pts = [at(x, y + dy) for x, y in ROW[:max(2, round(len(ROW) * upto))]]
        r = w * k / 2
        for x, y in pts:  # a row of dots: a thick line would show its joints
            d.ellipse((x - r, y - r, x + r, y + r), fill=color)
    for i in range(rows):
        if i != mark:
            stroke(i * 7, ink, 2.2)
    if mark is not None and grow > 0:
        stroke(mark * 7 + 1, ORANGE, 5, grow)

def frame(scale, left=-1.0, right=1.0, turning=None, mark=1, grow=1.0, old_mark=1, tip=None, light=0.0, tick=0.0):
    ss = 3
    k = 4 * scale / 100 * ss
    im = Image.new("RGB", (W * scale // 100 * ss, H * scale // 100 * ss), BG)
    d = ImageDraw.Draw(im)
    cx = im.width / 2
    page(d, cx, k, left, mix("#e6dbc3", BG, (1 + left) * 0.5), 3)
    page(d, cx, k, right, mix("#fbf6ea", BG, (1 - right) * 0.5), 3, mark, grow)
    if turning is not None:
        w = math.cos(turning * math.pi)
        shade = mix("#fbf6ea" if w > 0 else "#e6dbc3", "#7d6f58", (1 - abs(w)) * 0.45)
        page(d, cx, k, w, shade, 3, old_mark if w > 0 else None)
    if tick > 0:
        r, x, y = 8.5 * k * tick, cx + 21 * k, 36 * k
        d.ellipse((x - r * 1.2, y - r * 1.2, x + r * 1.2, y + r * 1.2), fill=BG)
        d.ellipse((x - r, y - r, x + r, y + r), fill=ORANGE)
        d.line([(x - r * .42, y + r * .02), (x - r * .1, y + r * .34), (x + r * .46, y - r * .32)], fill="#fff8ef", width=round(r * .2), joint="curve")
    im = im.resize((im.width // ss, im.height // ss), Image.LANCZOS)
    if tip is not None and light > 0:
        font = ImageFont.truetype(FONTS + "segoeui.ttf", round(16 * scale / 100))
        ImageDraw.Draw(im).text((im.width / 2, 200 * scale / 100), TIPS[tip], font=font, fill=mix(BG, INK, light), anchor="mm")
    return im

def movie(scale):
    """The frames, with None for "nothing changed", and the frames that must be complete (a part starts there)."""
    f, whole = [], [0]
    for i in range(OPEN):
        t = i / (OPEN - 1)
        w = max(0.03, ease(min(1, t / 0.7)))
        f.append(frame(scale, left=-w, right=w, grow=max(0, min(1, (t - 0.5) / 0.5))))
    whole.append(len(f))
    marks = [i % 3 for i in range(1, len(TIPS) + 1)]
    f.append(frame(scale, mark=marks[-1]))
    for i in range(len(TIPS)):
        old = marks[i - 1]
        for j in range(1, TURN + 1):
            t = j / TURN
            f.append(frame(scale, turning=t if t < 1 else None, mark=marks[i], old_mark=old, grow=max(0, (t - .5) * 2),
                           tip=i if t > .5 else i - 1, light=abs(1 - 2 * t) if (t > .5 or i) else 0))
        f += [None] * HOLD
    # The last tip fades out, so that the loop starts again without a jump.
    f += [frame(scale, mark=marks[-1], tip=len(TIPS) - 1, light=1 - j / 5) for j in range(1, 6)]
    whole.append(len(f))
    for i in range(TICK):
        t = i / (TICK - 1)
        f.append(frame(scale, tick=max(0, 1 + 2.7 * (t - 1) ** 3 + 1.7 * (t - 1) ** 2)))
    return f, whole

def closing(scale, t):
    """The left half swings over the right one: from an open book (t = 0) to its cover (t = 1)."""
    ss = 3
    k = 4 * scale / 100 * ss
    im = Image.new("RGB", (W * scale // 100 * ss, H * scale // 100 * ss), BG)
    d = ImageDraw.Draw(im)
    w = -math.cos(t * math.pi)
    cx = im.width / 2 - 21.5 / 2 * k * t  # what is left of the book stays in the middle
    page(d, cx, k, 1, "#fbf6ea", 3, 1)
    if w < 0:
        page(d, cx, k, w, mix("#e6dbc3", "#7d6f58", (1 - abs(w)) * 0.45), 3)
    else:
        page(d, cx, k, w, mix(ORANGE, "#6b3420", (1 - w) * 0.6), 2, ink="#fbf6ea")
    return im.resize((im.width // ss, im.height // ss), Image.LANCZOS)

def bye(scale):
    f, whole = [], [0]
    for i in range(OPEN):
        w = max(0.03, ease(min(1, i / (OPEN - 1) / 0.7)))
        f.append(frame(scale, left=-w, right=w, grow=max(0, min(1, (i / (OPEN - 1) - 0.5) / 0.5))))
    whole.append(len(f))
    # One page: every update copies the uninstaller, so it stays small.
    f += [frame(scale, turning=t if t < 1 else None, grow=max(0, (t - .5) * 2))
          for t in (j / TURN for j in range(1, TURN + 1))] + [None] * REST
    whole.append(len(f))
    f += [closing(scale, (1 - math.cos(math.pi * i / (CLOSE - 1))) / 2) for i in range(CLOSE)]
    return f, whole

def rle8(im, before):
    """One picture as RLE8, bottom row first. With `before`, only what changed."""
    w, h = im.size
    new, old = im.tobytes(), before and before.tobytes()
    out, at = bytearray(), 0
    for y in range(h):
        s = (h - 1 - y) * w
        row = new[s:s + w]
        a, b = 0, w
        if old:
            prev = old[s:s + w]
            if row == prev:
                continue
            a = next(x for x in range(w) if row[x] != prev[x])
            b = next(x for x in range(w, 0, -1) if row[x - 1] != prev[x - 1])
        while at < y:  # to the start of this row
            out += b"\0\0"
            at += 1
        for skip in range(a, 0, -255):
            out += bytes((0, 2, min(skip, 255), 0))
        x = a
        while x < b:
            n = 1
            while x + n < b and n < 255 and row[x + n] == row[x]:
                n += 1
            out += bytes((n, row[x]))
            x += n
    return bytes(out + b"\0\1")

def chunk(tag, data):
    return tag + struct.pack("<I", len(data)) + data + b"\0" * (len(data) % 2)

def save_avi(path, frames, whole):
    shown = [f for f in frames if f]
    # One palette for all of it, made from a few typical frames.
    sample = Image.new("RGB", (shown[0].width, shown[0].height * 8))
    for i in range(8):
        sample.paste(shown[i * (len(shown) - 1) // 7], (0, i * shown[0].height))
    pal = sample.quantize(255, Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE)
    colors = (pal.getpalette() + [0] * 768)[:768]
    colors[765:768] = mix(BG, BG, 0)  # the background must be exact: the window has the same colour
    pal.putpalette(colors)
    w, h = shown[0].size
    data, before = [], None
    for i, f in enumerate(frames):
        if f is None:
            data.append(b"\0\1")
            continue
        flat = ImageChops.difference(f, Image.new("RGB", f.size, BG)).convert("L").point(lambda v: 255 if v == 0 else 0)
        q = f.quantize(palette=pal, dither=Image.Dither.NONE)
        q.paste(255, mask=flat)
        data.append(rle8(q, None if i in whole else before))
        before = q
    big = max(map(len, data))
    head = struct.pack("<14I", 1000000 // FPS, big * FPS, 0, 0x10, len(data), 0, 1, big, w, h, 0, 0, 0, 0)
    strh = struct.pack("<4s4sI2H8I4h", b"vids", b"RLE ", 0, 0, 0, 0, 1, FPS, 0, len(data), big, 0xFFFFFFFF, 0, 0, 0, w, h)
    strf = struct.pack("<I2i2H6I", 40, w, h, 1, 8, 1, w * h, 0, 0, 256, 0)
    strf += b"".join(bytes((colors[i + 2], colors[i + 1], colors[i], 0)) for i in range(0, 768, 3))
    strl = chunk(b"LIST", b"strl" + chunk(b"strh", strh) + chunk(b"strf", strf))
    hdrl = chunk(b"LIST", b"hdrl" + chunk(b"avih", head) + strl)
    movi, index = b"movi", b""
    for i, x in enumerate(data):
        index += struct.pack("<4s3I", b"00dc", 0x10 if i in whole else 0, len(movi), len(x))
        movi += chunk(b"00dc", x)
    with open(path, "wb") as out:
        out.write(chunk(b"RIFF", b"AVI " + hdrl + chunk(b"LIST", movi) + chunk(b"idx1", index)))

def button(name, text, w, h, main):
    """Two pictures: normal and under the mouse. 2 px (at 100%) around it stay empty, see btn in installer.nsh."""
    for state in ("", "-hover"):
        s = 6  # drawn at 600%, saved at 200%
        im = Image.new("RGB", (w * s, h * s), BG)
        d = ImageDraw.Draw(im)
        fill = (PEACH if not state else "#f0b18c") if main else (BG if not state else "#242933")
        d.rounded_rectangle((2 * s, 2 * s, (w - 2) * s - 1, (h - 2) * s - 1), (12 if main else 9) * s, fill=fill,
                            outline=None if main else "#34383f", width=s)
        font = ImageFont.truetype(FONTS + ("seguisb.ttf" if main else "segoeui.ttf"), (16 if main else 14) * s)
        d.text((w * s / 2, h * s / 2 - s * .5), text, font=font, fill="#1a0f0a" if main else INK, anchor="mm")
        im.resize((w * 2, h * 2), Image.LANCZOS).save(f"{OUT}/{name}{state}.png", optimize=True)

def make(scale):
    frames, whole = movie(scale)
    save_avi(f"{OUT}/movie-{scale}.avi", frames, whole)
    text = f"MOVIE open 0 to {whole[1] - 1} | tips {whole[1]} to {whole[2] - 1} | tick {whole[2]} to {len(frames) - 1}"
    frames, whole = bye(scale)
    save_avi(f"{OUT}/bye-{scale}.avi", frames, whole)
    return text + f"\nBYE open 0 to {whole[1] - 1} | pages {whole[1]} to {whole[2] - 1} | close {whole[2]} to {len(frames) - 1}"

if __name__ == "__main__":
    button("install", "Install", 224, 50, True)
    button("open", "Open Vocabulary Reader", 264, 50, True)
    button("options", "Options", 104, 38, False)
    button("close", "Close", 104, 38, False)
    button("change", "Change\u2026", 104, 38, False)
    button("done", "Done", 104, 38, False)
    button("uninstall", "Uninstall", 224, 50, True)
    button("keep", "Keep it", 104, 38, False)
    with multiprocessing.Pool(len(SCALES)) as pool:
        print(pool.map(make, SCALES)[0])
