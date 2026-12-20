"""將首領原圖整理為四欄三列的遊戲圖集。"""
from pathlib import Path
from statistics import median
from PIL import Image, ImageChops

ART = Path(__file__).resolve().parents[1] / "art"
BOSSES = {
    # 身體中心從每格可見外框左側量起，避開飄動的斗篷。
    "ghostking": dict(height=212, lift=6, palette=True,
                      centers=(125, 131, 133, 124, 107, 120, 129, 115,
                               123, 151, 139, 123)),
    "lavageneral": dict(height=212, lift=0, palette=True,
                        centers=(97,100,101,98, 98,105,106,102, 99,108,135,102)),
    "demonlord": dict(height=210, lift=8, palette=True,
                      lifts=(6,9,12,8, 10,13,16,13, 6,9,8,6),
                      centers=(92,97,99,94, 85,88,92,89, 92,106,155,94)),
    "icespirit": dict(height=212, lift=12, palette=True,
                      lifts=(8,13,19,13, 12,15,18,15, 9,14,12,9),
                      centers=(95,94,95,96, 89,86,88,87, 88,99,166,94)),
    "treespirit": dict(height=212, lift=0, palette=True,
                       centers=(105,106,111,104, 109,105,116,105, 102,114,146,104)),
    "tigerking": dict(height=210, lift=0, palette=True, fit_attack=True,
                      lifts=(0,0,0,0, 0,0,0,0, 0,26,8,0),
                      centers=(106,106,107,106, 115,116,120,108, 120,141,135,110)),
    "seadragon": dict(height=208, lift=12, palette=True, fit_attack=True,
                      lifts=(12,15,18,15, 12,12,12,12, 12,12,12,12),
                      centers=(110,110,111,112, 115,131,146,126, 108,116,139,111)),
    "heavengeneral": dict(height=210, lift=0, palette=True, fit_attack=True,
                          centers=(94,99,95,94, 94,93,91,91, 108,110,164,98)),
    "thunderroc": dict(height=202, lift=24, palette=True, fit_attack=True,
                       lifts=(24,24,24,24, 28,24,20,24, 24,24,10,24),
                       centers=(100,103,103,100, 103,127,99,128, 85,123,122,128)),
}


def compress(sheet):
    packed = sheet.quantize(256, method=Image.Quantize.FASTOCTREE, dither=Image.Dither.NONE)
    background = Image.new("RGBA", sheet.size, (92, 84, 104, 255))
    before = Image.alpha_composite(background, sheet)
    after = Image.alpha_composite(background, packed.convert("RGBA"))
    r, g, b, _ = ImageChops.difference(before, after).split()
    maximum = ImageChops.lighter(ImageChops.lighter(r, g), b)
    count = sum(maximum.histogram()[41:])
    print(f"壓縮後任一通道色差超過 40 的像素共 {count} 個")
    if count > 600:
        print("超過 600 個像素，改存全彩 PNG 以保留原色")
        return sheet
    return packed


def extract(source, i):
    w, h = source.width // 4, source.height // 3
    x, y = i % 4 * w, i // 4 * h
    frame = source.crop((x, y, x+w, y+h))
    alpha = frame.getchannel("A").point(lambda a: a if a >= 20 else 0)
    # 保留分離的鬼火，去掉微小雜點及從邊界伸入的鄰格殘片。
    pixels = alpha.load()
    seen = set()
    for y in range(h):
        for x in range(w):
            if not pixels[x, y] or (x, y) in seen:
                continue
            part = [(x, y)]
            seen.add((x, y))
            edge = False
            for u, v in part:
                if u in (0, w-1) or v in (0, h-1):
                    edge = True
                for p in ((u-1,v), (u+1,v), (u,v-1), (u,v+1)):
                    if (0 <= p[0] < w and 0 <= p[1] < h
                            and pixels[p] and p not in seen):
                        seen.add(p)
                        part.append(p)
            if len(part) < 10 or (edge and len(part) < w*h/20):
                for p in part:
                    pixels[p] = 0
    frame.putalpha(alpha)
    if not alpha.getbbox():
        raise ValueError(f"第 {i+1} 格空白")
    return frame.crop(alpha.getbbox())


def build(name, cfg):
    source = Image.open(ART / "concept" / "bosses" / "src" / (name+".png")).convert("RGBA")
    frames = [extract(source, i) for i in range(12)]
    feet = [236 - h for h in cfg.get("lifts", [cfg["lift"]] * 12)]
    centers = cfg.get("centers", [f.width/2 for f in frames])
    scale = cfg["height"] / median(f.height for f in frames[:4])
    sheet = Image.new("RGBA", (1280, 768))
    limits = [min((foot-4)/f.height, 155/c, 155/(f.width-c))
              for f, c, foot in zip(frames, centers, feet)]
    # 預設全套共用比例，指定的首領可逐格縮小出招動作以容納武器或躍起。
    base = min(scale, min(limits[:8] if cfg.get("fit_attack") else limits))
    for i, f in enumerate(frames):
        scale = min(base, limits[i])
        tile = f.resize((round(f.width*scale), round(f.height*scale)), Image.Resampling.LANCZOS)
        sheet.paste(tile, (320*(i%4)+160-round(centers[i]*scale),
                           256*(i//4)+feet[i]-tile.height))
    path = ART / f"boss-{name}.png"
    result = compress(sheet) if cfg["palette"] else sheet
    result.save(path, optimize=True)
    alpha = Image.open(path).convert("RGBA").getchannel("A")
    for i in range(12):
        x, y = i%4*320, i//4*256
        box = alpha.crop((x,y,x+320,y+256)).getbbox()
        if not box or min(box[:2]) < 4 or box[2] > 316 or box[3] != feet[i]:
            raise ValueError(f"第 {i+1} 格外框異常 {box}")
        print(f"{name} 第 {i+1:2} 格 外框 {box} 腳底 {box[3]}")
    print(path.name, path.stat().st_size, "位元組")


if __name__ == "__main__":
    for name, cfg in BOSSES.items():
        build(name, cfg)
