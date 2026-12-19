"""重建金瓦大殿貼圖，加上 --preview 可檢視九開間比例。"""
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter, ImageEnhance

ART = Path(__file__).resolve().parents[1] / "art"
SRC = ART / "concept/town-src"
assets = {}


def save(name, im, size):
    assert im.size == size
    if im.mode != "RGBA":
        assert im.mode == "RGB" and "transparency" not in im.info
    assets[name] = im
    im.save(ART / "town" / (name + ".png"))


def cut(sheet, box, size):
    # 以寬度 512 的縮圖座標標定圖集，從原圖取樣。
    im = sheet.crop(tuple(round(x * sheet.width / 512) for x in box))
    return im.resize(size, Image.Resampling.LANCZOS).filter(ImageFilter.UnsharpMask(1, 85, 3))


def seam(a):
    # 先對齊紋樣週期，再平分邊界色差。
    a[:, 0] = a[:, -1] = (a[:, 0] + a[:, -1]) // 2


def architecture():
    trim = Image.open(SRC / "hall-f005.png")
    wall = Image.open(SRC / "hall-1e38.png")
    for name, size, box in [
        ("roof-gold", (128, 128), (6, 12, 486, 212)),
        ("ridge-gold", (128, 24), (0, 219, 512, 288)),
        ("eave", (192, 24), (0, 288, 512, 377)),
        ("platform", (192, 48), (0, 377, 512, 508)),
        ("bay-red", (80, 132), (13, 82, 158, 384)),
        ("door-red", (96, 132), (158, 82, 354, 384)),
        ("wall-side", (96, 132), (354, 82, 499, 384)),
        ("steps", (96, 48), (0, 384, 256, 512)),
    ]:
        facade = size[1] == 132
        im = cut(wall if facade or name == "steps" else trim, box, size)
        a = np.array(im, dtype=int)
        if facade:
            # 共用同一根柱子的兩半。
            pillar = np.array(cut(wall, (146, 82, 170, 384), (12, 132)))
            a[:, :6], a[:, -6:] = pillar[:, 6:], pillar[:, :6]
        seam(a)
        if name == "roof-gold":
            seam(a.transpose(1, 0, 2))
        assert np.abs(a[:, 0] - a[:, -1]).mean() < 1
        if name == "roof-gold":
            assert np.abs(a[0] - a[-1]).mean() < 1
        im = Image.fromarray(a.astype("uint8"))
        if name not in ("steps", "platform"):
            im = ImageEnhance.Color(im).enhance(.76)
            im = ImageEnhance.Contrast(im).enhance(.91)
        save(name, im, size)


def props():
    atlas = Image.open(SRC / "hall-28f4.png")
    for name, box, w, h in [
        ("beast", (0, 0, 540, 500), 24, 30),
        ("flag", (540, 0, 1080, 500), 48, 96),
        ("stone-lion", (1080, 0, 1536, 500), 40, 54),
        ("burner", (0, 500, 480, 1024), 48, 48),
        ("tree-green", (480, 500, 1040, 1024), 108, 120),
        ("tree-pine2", (1040, 500, 1536, 1024), 72, 126),
    ]:
        im = atlas.crop(box)
        im.putalpha(im.getchannel("A").point(lambda x: 255 if x >= 128 else 0))
        im = im.crop(im.getbbox()).resize((w-4, h-3), Image.Resampling.LANCZOS)
        mask = im.getchannel("A").point(lambda x: 255 if x >= 128 else 0)
        color = im.convert("RGB").filter(ImageFilter.UnsharpMask(1, 110, 2))
        if name == "stone-lion":
            color = ImageEnhance.Color(color).enhance(.35)
        result = Image.new("RGBA", (w, h), (51, 32, 39, 0))
        result.paste(color, (2, 2), mask)
        result.putalpha(result.getchannel("A").filter(ImageFilter.MaxFilter(3)))
        assert result.getbbox() == (1, 1, w-1, h)
        assert np.unique(result.getchannel("A")).tolist() == [0, 255]
        save(name, result, (w, h))


def preview():
    sheet = Image.new("RGB", (832, 504), "#cbb698")
    for name, y in [("ridge-gold", 0), ("roof-gold", 24), ("eave", 152), ("platform", 308)]:
        tile = assets[name]
        for x in range(0, 736, tile.width):
            sheet.paste(tile.crop((0, 0, min(tile.width, 736-x), tile.height)), (x, y))
    x = 0
    for i in range(9):
        tile = assets["door-red" if i == 4 else "bay-red"]
        sheet.paste(tile, (x, 176))
        x += tile.width
    hero = Image.open(ART / "hero-m.png").convert("RGBA").crop((0, 0, 48, 72))
    sheet.paste(hero, (752, 236), hero)
    x = 12
    for name in ("wall-side", "steps", "beast", "flag", "stone-lion", "burner", "tree-green", "tree-pine2"):
        tile = assets[name].convert("RGBA")
        sheet.paste(tile, (x, 494-tile.height), tile)
        x += tile.width + 24
    sheet.paste(assets["roof-gold"].crop((0, 64, 80, 128)), (744, 24))
    sheet.paste(assets["roof-gold"].crop((0, 0, 80, 64)), (744, 88))
    sheet.save(ART / "hall-preview.png")


if __name__ == "__main__":
    architecture()
    props()
    if "--preview" in sys.argv:
        preview()

