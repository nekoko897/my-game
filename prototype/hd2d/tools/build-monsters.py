"""從透明動作原圖整理妖獸圖集。"""
from pathlib import Path
from PIL import Image, ImageDraw

ART = Path(__file__).resolve().parents[1] / "art"
# 身體中心以原圖輪廓左緣為起點，離地與攻擊位移使用輸出像素。
MONSTERS = {
    "wolf": {"lift": 0, "attack": (0, -5, -8, 0),
             "centers": (110, 109, 108, 110, 110, 112, 113, 110, 114, 118, 155, 115)},
    "bat": {"lift": 24},
    "boar": {}, "toad": {}, "leech": {}, "croc": {},
}


def extract(source, index):
    w, h = source.size
    x = round((index % 4 + .5) * w / 4)
    y = round((index // 4 + .5) * h / 3)
    alpha = source.getchannel("A")
    mask = alpha.point(lambda a: 255 if a >= 64 else 0)
    # 從格心附近找實心點，跨格追蹤同一輪廓。
    seeds = ((i, j) for j in range(y-h//12, y+h//12, 4)
             for i in range(x-w//16, x+w//16, 4) if mask.getpixel((i, j)))
    seed = min(seeds, key=lambda p: (p[0]-x)**2 + (p[1]-y)**2)
    ImageDraw.floodfill(mask, seed, 128)
    mask = mask.point(lambda a: 255 if a == 128 else 0)
    box = mask.getbbox()
    frame = source.crop(box)
    frame.putalpha(Image.composite(alpha.crop(box), Image.new("L", frame.size), mask.crop(box)))
    return frame


def build(name, config):
    path = ART / "concept" / "monsters" / "src" / f"{name}.png"
    if not path.exists():
        return
    source = Image.open(path).convert("RGBA")
    frames = [extract(source, i) for i in range(12)]
    foot = 132 - config.get("lift", 0)
    centers = config.get("centers", [f.width / 2 for f in frames])
    targets = [96] * 8 + [96 + d for d in config.get("attack", (0,) * 4)]
    scale = min(min((foot-3)/f.height, (x-4)/c, (188-x)/(f.width-c))
                for f, c, x in zip(frames, centers, targets))
    sheet = Image.new("RGBA", (768, 432))
    for i, (frame, center, target) in enumerate(zip(frames, centers, targets)):
        size = tuple(round(n * scale) for n in frame.size)
        sprite = frame.resize(size, Image.Resampling.LANCZOS)
        sprite.putalpha(sprite.getchannel("A").point(lambda a: a if a >= 16 else 0))
        l, t, r, b = sprite.getbbox()
        dx, dy = round(target - center * scale), foot + 1 - b
        box = (dx+l, dy+t, dx+r-1, dy+b-1)
        assert box[0] >= 4 and box[1] >= 4 and box[2] < 188 and box[3] < 140
        sheet.paste(sprite, (192*(i%4)+dx, 144*(i//4)+dy))
        print(f"{name} 第 {i+1} 格　外框 {box}　腳底 {box[3]}")
    sheet.save(ART / f"mon-{name}.png")


if __name__ == "__main__":
    for name, config in MONSTERS.items():
        build(name, config)
