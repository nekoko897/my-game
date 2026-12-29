from pathlib import Path
from PIL import Image

art = Path(__file__).resolve().parents[1] / "art"
src = art / "concept/attack"
pets = "rabbit hedgehog boar deer rhino tortoise sparrow owl bee".split()
preview = Image.new("RGB", (1740, 816), "#333949")
for i, pet in enumerate(pets):
    stand = Image.open(art / f"pet-{pet}.png").convert("RGBA")
    raw = Image.open(src / f"{pet}.png").convert("RGBA")
    # 以實色邊界量測，保留抗鋸齒半透明像素
    def bounds(im):
        return im.getchannel("A").point(lambda a: 255 if a >= 32 else 0).getbbox()
    _, top, _, bottom = bounds(stand)
    height = bottom - top
    body = raw.crop(bounds(raw))
    body.thumbnail((248, round(height * .8)), Image.Resampling.LANCZOS)
    body.putalpha(body.getchannel("A").point(lambda a: a if a >= 5 else 0))
    out = Image.new("RGBA", (256, 256))
    out.paste(body, ((256-body.width)//2, 252-body.height))
    path = art / f"pet-{pet}-attack.png"
    out.save(path, optimize=True)
    x, y = i%3*580, i//3*272
    preview.paste(stand, (x,y+8), stand)
    large = out.resize((320,320), Image.Resampling.LANCZOS)
    preview.paste(large, (x+256,y-55), large)
    l,t,r,b = bounds(out)
    print(pet, height, (l,t,r,b), f"{(b-t)/height:.1%}", path.stat().st_size)
    assert path.stat().st_size < 120000 and l and r < 256 and b == 252
preview.save(src / "preview-b.png")
