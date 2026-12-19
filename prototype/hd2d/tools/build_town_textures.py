"""重建中央廣場貼圖，並在原型目錄產生檢查拼圖。"""
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / "art/concept/town-src"
OUT = ROOT / "art/town"
OUT.mkdir(exist_ok=True)
assets = {}


def save(name, im, size):
    assert im.size == size
    assets[name] = im
    im.save(OUT / (name + ".png"))


def join(a, width):
    # 在重疊區尋找累積色差最小的連續路徑，僅混合路徑附近的像素。
    left, right = a[:, -width:], a[:, :width]
    cost = np.abs(left - right).mean(2)
    cost[:, :2] = cost[:, -2:] = 1e6
    for i in range(1, len(cost)):
        prev = cost[i-1]
        cost[i] += np.minimum.reduce([prev, np.roll(prev, 1), np.roll(prev, -1)])
    path = [cost[-1].argmin()]
    for row in cost[-2::-1]:
        x = path[-1]
        path.append(x-1 + row[x-1:x+2].argmin())
    t = np.clip(.5 + (np.arange(width) - np.array(path[::-1])[:, None])/3, 0, 1)
    a[:, :width] = left + (right-left)*t[:, :, None]
    return np.roll(a[:, :-width], 48, axis=1)


def terrain():
    atlas = Image.open(SRC / "tiles.png").convert("RGB")
    for i, name in enumerate(("stone", "grass", "cliff", "marble")):
        x, y = i%2*627, i//2*627
        n = 128 if i == 3 else 256
        w = n//8
        tile = atlas.crop((x+4, y+4, x+623, y+623))
        a = np.array(tile.resize((n+w, n+w), Image.Resampling.BOX), dtype=float)
        if name == "grass":
            a[a[:, :, 2] < 105] *= [.85, 1.04, 1.15]
        if name == "cliff":
            a = .78*a + .22*a.mean(2, keepdims=True)
        for _ in range(2):
            a = join(a, w).swapaxes(0, 1)
        # 對齊最外列，包含四個角。
        for _ in range(2):
            a[0] = a[-1] = (a[0]+a[-1])/2
            a = a.swapaxes(0, 1)
        im = Image.fromarray(a.clip(0, 255).astype("uint8")).quantize(96).convert("RGB")
        a = np.array(im, dtype=float)
        for axis in (0, 1):
            edge = np.abs(a[0]-a[-1]).mean()
            inner = np.abs(np.diff(a, axis=0)).mean()
            print(name, axis, edge, round(inner, 3))
            assert edge <= 1.3*inner
            a = a.swapaxes(0, 1)
        save(name, im, (n, n))


def circle(name, source, n):
    im = source.convert("RGB").resize((n, n), Image.Resampling.LANCZOS)
    y, x = np.indices((n, n)) + .5 - n/2
    alpha = np.hypot(x, y) < n/2-1
    im.putalpha(Image.fromarray(alpha.astype("uint8")*255))
    assert im.getbbox() == (1, 1, n-1, n-1)
    save(name, im, (n, n))


def objects():
    atlas = Image.open(SRC / "props.png").convert("RGBA")
    circle("plaza", Image.open(SRC / "plaza.png").crop((13, 13, 1239, 1239)), 1024)
    circle("portal", atlas.crop((867, 851, 1229, 1207)), 384)
    for name, box, w, h in [
        ("cherry-a", (0, 0, 420, 416), 120, 132),
        ("cherry-b", (422, 0, 890, 400), 120, 132),
        ("pine", (878, 0, 1254, 414), 72, 120),
        ("bush", (0, 435, 410, 800), 48, 30),
        ("lantern", (450, 401, 780, 832), 30, 60),
        ("statue", (870, 420, 1210, 832), 48, 72),
    ]:
        im = atlas.crop(box)
        if name == "cherry-b":
            # 去除右下角相鄰松樹的枝梢。
            im.paste((0, 0, 0, 0), (440, 280, im.width, im.height))
        mask = im.getchannel("A").point(lambda v: 255 if v >= 128 else 0)
        im.putalpha(mask.filter(ImageFilter.MedianFilter(5)))
        im = im.crop(im.getbbox()).resize((w-4, h-3), Image.Resampling.NEAREST)
        im = im.crop(im.getbbox())
        result = Image.new("RGBA", (w, h))
        result.paste(im, ((w-im.width)//2, h-im.height-1))
        outline = Image.new("RGB", result.size, "#392739")
        outline.paste(result, mask=result.getchannel("A"))
        outline.putalpha(result.getchannel("A").filter(ImageFilter.MaxFilter(3)))
        l, t, r, b = outline.getbbox()
        assert min(l, t, w-r) >= 1 and abs(l+r-w) <= 1 and b == h
        assert np.unique(outline.getchannel("A")).tolist() == [0, 255]
        save(name, outline, (w, h))
    for name, box in [("cloud-a", (0, 856, 434, 1180)), ("cloud-b", (384, 838, 850, 1210))]:
        im = atlas.crop(box).resize((256, 128), Image.Resampling.NEAREST)
        y, x = np.indices((128, 256))
        fade = np.clip((1-((x-127.5)/127)**2-((y-63.5)/63)**2)*2, 0, 1)
        im.putalpha(Image.fromarray((np.array(im.getchannel("A"))*fade).astype("uint8")))
        assert len(np.unique(im.getchannel("A"))) > 100
        save(name, im, (256, 128))


def preview():
    sheet = Image.new("RGB", (1536, 2048))
    for i, name in enumerate(("stone", "grass", "cliff", "marble")):
        tile = assets[name].resize((256, 256), Image.Resampling.NEAREST)
        for y in range(3):
            for x in range(3):
                sheet.paste(tile, (768*(i%2)+256*x, 768*(i//2)+256*y))
    for y in (1536, 1792):
        for x in range(0, 1536, 256):
            sheet.paste(assets["grass"], (x, y))
    for name, x, y in [("plaza", 0, 1536), ("portal", 512, 1536),
                       ("cloud-a", 930, 1550), ("cloud-b", 1200, 1550)]:
        im = assets[name]
        if name == "plaza":
            im = im.resize((512, 512))
        sheet.paste(im, (x, y), im)
    x = 898
    for name in ("cherry-a", "cherry-b", "pine", "bush", "lantern", "statue"):
        im = assets[name]
        sheet.paste(im, (x, 1900-im.height), im)
        x += im.width+14
    hero = Image.open(ROOT / "art/hero-m.png").convert("RGBA").crop((0, 0, 48, 72))
    sheet.paste(hero, (x, 1828), hero)
    sheet.save(ROOT / "check.png")


if __name__ == "__main__":
    terrain()
    objects()
    preview()
