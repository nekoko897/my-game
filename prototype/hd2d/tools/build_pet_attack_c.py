"""重建第三組靈寵攻擊圖及等腳底對照圖。"""
from pathlib import Path
from PIL import Image, ImageDraw

ART = Path(__file__).resolve().parents[1] / "art"
SRC = ART / "concept" / "attack"
PETS = "roc crane vermilion frog skyfox azure qilin kunpeng baize yinglong".split()
sheet = Image.new("RGB", (1200, 1660), "#283141")
draw = ImageDraw.Draw(sheet)
for i, pet in enumerate(PETS):
    idle = Image.open(ART / f"pet-{pet}.png").convert("RGBA")
    raw = Image.open(SRC / f"{pet}.png").convert("RGBA")
    # 排除近乎透明的雜點，保留輪廓的反鋸齒。
    raw.putalpha(raw.getchannel("A").point(lambda a: a if a >= 10 else 0))
    box = raw.getbbox()
    cut = raw.crop(box)
    _, top, _, bottom = idle.getbbox()
    height = bottom - top
    scale = min(248 / cut.width, height * .8 / cut.height)
    small = cut.resize(tuple(round(v * scale) for v in cut.size), Image.Resampling.LANCZOS)
    out = Image.new("RGBA", (256, 256))
    out.paste(small, ((256-small.width)//2, 252-small.height))
    path = ART / f"pet-{pet}-attack.png"
    out.save(path, optimize=True)
    size = path.stat().st_size
    print(pet, box, raw.size, out.getbbox(), f"{small.height/height:.1%}", size)
    assert size < 120000 and out.getbbox()[3] == 252
    x, y = i % 2 * 600, i // 2 * 332
    draw.rectangle((x+2,y+2,x+597,y+329), fill="#394659")
    draw.text((x+14,y+10), pet, fill="white")
    sheet.paste(idle, (x+10,y+68), idle)
    enlarged = out.resize((320,320), Image.Resampling.LANCZOS)
    sheet.paste(enlarged, (x+272,y+5), enlarged)
sheet.save(SRC / "preview-c.png")
