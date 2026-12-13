# Makes the pictures that shared links use: public/score/0.png to 100.png, none.png for a pair without a score, and
# invite.png for somebody's own link, where the score isn't known yet.
# They are made once and committed, so the site never draws a picture for a visitor and no visitor's text can get on one.
#   pip install pillow, have the Inter font installed, then: python tools/score-pictures.py <folder with Inter-*.ttf>
import sys
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

W, H, X = 1200, 630, 2  # drawn twice as big, then shrunk, for smooth edges
BG, INK, DIM, A, B, ACCENT = (11, 21, 18), (232, 239, 233), (143, 168, 156), (47, 158, 119), (217, 164, 65), (60, 207, 149)
OUT = Path(__file__).parent.parent / "public" / "score"
font = lambda weight, size: ImageFont.truetype(str(Path(sys.argv[1]) / f"Inter-{weight}.ttf"), size * X)
BIG, SMALL, CORNER = font("ExtraBold", 230), font("SemiBold", 36), font("SemiBold", 28)


def picture(name):
    score, text = {"none": (0, "?"), "invite": (50, "?%")}.get(name) or (name, f"{name}%")
    im = Image.new("RGB", (W * X, H * X), BG)
    d = ImageDraw.Draw(im, "RGBA")
    # The circles of the site: apart at 0%, one on top of the other at 100%.
    r, cy, apart = 205, 300, (1 - score / 100) * 2 * 205
    for cx, colour, alpha in ((W / 2 - apart / 2, A, 128), (W / 2 + apart / 2, B, 102)):
        disc = Image.new("RGBA", im.size, (0, 0, 0, 0))
        ImageDraw.Draw(disc).ellipse([(cx - r) * X, (cy - r) * X, (cx + r) * X, (cy + r) * X], fill=(*colour, alpha), outline=(*colour, 255), width=3 * X)
        im.paste(Image.alpha_composite(im.convert("RGBA"), disc).convert("RGB"))
    d = ImageDraw.Draw(im)
    d.text((W / 2 * X, 285 * X), text, font=BIG, fill=INK, anchor="mm")
    d.text((W / 2 * X, 415 * X), "film taste match", font=SMALL, fill=INK, anchor="mm")
    # X writes the link's title over the bottom left corner, so the bottom stays empty.
    d.text((56 * X, 60 * X), "SPLITSCREEN", font=CORNER, fill=DIM, anchor="lm")
    d.text(((W - 56) * X, 60 * X), "Who matches you?", font=CORNER, fill=ACCENT, anchor="rm")
    return im.reduce(X).quantize(48, dither=Image.Dither.NONE)  # about 14 kB each


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    for name in ["none", "invite", *range(101)]:
        picture(name).save(OUT / f"{name}.png", optimize=True)
    files = list(OUT.glob("*.png"))
    print(len(files), "pictures,", sum(f.stat().st_size for f in files) // 1024, "kB")
