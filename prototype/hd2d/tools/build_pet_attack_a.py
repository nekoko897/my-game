"""從透明原稿切出靈寵攻擊圖，並依遊戲倍率並排檢查。"""
from pathlib import Path
from PIL import Image

ART = Path(__file__).resolve().parents[1] / "art"
SRC = ART / "concept" / "attack"
PETS = "lynx ape bear lion marten fox snowwolf python scorpion starbeast".split()


def bounds(im):
    return im.getchannel("A").point(lambda a: 255 if a >= 32 else 0).getbbox()


def build():
    sheet = Image.new("RGB", (1280, 1600), "#243142")
    for i, pet in enumerate(PETS):
        idle = Image.open(ART / f"pet-{pet}.png").convert("RGBA")
        _, top, _, bottom = bounds(idle)
        source = Image.open(SRC / f"{pet}.png").convert("RGBA")
        box = bounds(source)
        assert min(*box[:2], source.width-box[2], source.height-box[3]) > 0, pet
        sprite = source.crop(box)
        scale = min(248 / sprite.width, .8 * (bottom-top) / sprite.height)
        sprite = sprite.resize(tuple(round(n*scale) for n in sprite.size), Image.Resampling.LANCZOS)
        sprite.putalpha(sprite.getchannel("A").point(lambda a: a if a >= 8 else 0))
        sprite = sprite.crop(sprite.getbbox())
        out = Image.new("RGBA", (256, 256))
        out.paste(sprite, ((256-sprite.width)//2, 252-sprite.height))
        path = ART / f"pet-{pet}-attack.png"
        out.save(path, optimize=True)
        l, t, r, b = bounds(out)
        print(pet, box, (l,t,r,b), f"{(b-t)/(bottom-top):.1%}", path.stat().st_size)
        assert path.stat().st_size < 120000 and 0 < l < r < 256 and b == 252
        x, y = i//5*640, i%5*320
        if (i//5+i%5)%2:
            sheet.paste("#526174", (x,y,x+640,y+320))
        sheet.paste(idle, (x+32,y+63), idle)
        attack = out.resize((320,320), Image.Resampling.LANCZOS)
        sheet.paste(attack, (x+320,y), attack)
    sheet.save(SRC / "preview-a.png")


if __name__ == "__main__":
    build()
