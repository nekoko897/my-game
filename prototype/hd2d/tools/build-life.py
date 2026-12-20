"""以 Pillow 從透明原圖重建生活職業圖集。"""
import json
from pathlib import Path
from PIL import Image

art = Path(__file__).resolve().parents[1] / "art"
source = art / "concept/life"
ids = """spiritGrass pigIron forgeCoal zhuguo blackIron fireLotus spiritSand snowLotus
coldIronOre thunderGrass thunderCopper sunGinseng moltenGold nineLeafZhi starOre""".split()
herbs = {0, 3, 5, 7, 9, 11, 13}


def build(kind, cols, rows, size, start, xs, ys):
    original = Image.open(source / (kind + ".png")).convert("RGBA")
    sheet = Image.new("RGBA", (cols * size, rows * size))
    for i, name in enumerate(ids[start:]):
        r, c = divmod(i, len(xs) - 1)
        part = original.crop((xs[c], ys[r], xs[c+1], ys[r+1]))
        if name == "nineLeafZhi":
            # 左側是原地生長的芝叢，右側是帶切面的單株。
            pair = Image.open(source / "zhi-pair.png").convert("RGBA")
            mid = pair.width // 2
            left, right = (mid, pair.width) if start else (0, mid)
            part = pair.crop((left, 0, right, pair.height))
        # 濾掉近乎透明的雜點，保留邊緣半透明與原色。
        part.putalpha(part.getchannel("A").point(lambda a: a if a >= 32 else 0))
        l, t, right, bottom = part.getbbox()
        assert min(l, t, part.width-right, part.height-bottom) > 0, (name, part.getbbox())
        part = part.crop(part.getbbox())
        if start:
            scale = 84 / max(part.size)
            w, h = round(part.width * scale), round(part.height * scale)
            y = (size-h)//2
        else:
            herb = i in herbs
            h = 90 if herb else 98
            w = min(116, round(part.width*h/part.height))
            h = max(78 if herb else 90, min(h, round(w*part.height/part.width)))
            y = size-h-5
        sprite = part.resize((w, h), Image.Resampling.BOX)
        tile = Image.new("RGBA", (size, size))
        tile.paste(sprite, ((size-w)//2, y))
        a, b, x, z = tile.getbbox()
        assert min(a, b, size-x) >= 6 and size-z >= 5
        if not start:
            assert size-z <= 8 and ((77 <= z-b <= 96) if herb else (90 <= z-b <= 108))
        sheet.paste(tile, (i%cols*size, i//cols*size))
    path = art / ("life-" + kind + ".png")
    sheet.save(path, optimize=True)
    print(path.name, path.stat().st_size)
    assert path.stat().st_size < 600000
    data = dict(cols=cols, rows=rows, size=size, ids=ids[start:])
    path.with_suffix(".json").write_text(json.dumps(data, indent=2)+"\n", encoding="utf8")


build("nodes", 8, 2, 128, 0, [0,335,654,968,1292,1619], [0,326,630,971])
build("items", 7, 1, 96, 8, [0,435,895,1320,1774], [0,445,887])
