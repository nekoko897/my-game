"""從透明動作原圖整理妖獸圖集。"""
from pathlib import Path
from PIL import Image, ImageDraw

ART = Path(__file__).resolve().parents[1] / "art"
# 身體中心以原圖輪廓左緣為起點，離地與攻擊位移使用輸出像素。
BATCH3 = {
    "phoenix": {"lift": 15, "air": {1: 4, 2: 6, 5: 7, 6: 3, 9: 5}, "attack": (0, -2, -8, 0)},
    "kraken": {"attack": (0, 0, -6, 0)},
    "lizard": {"attack": (0, 0, -5, 0)},
    "lion": {"attack": (0, -2, -8, 0), "air": {10: 9}},
    "snowleopard": {"attack": (0, -4, -8, 0), "air": {9: 16, 10: 10}},
    "icebear": {"attack": (0, 0, -5, 0)},
}
BATCH4 = {
    "thunderhawk": {"lift": 14, "air": {1: 4, 2: 6, 5: 7, 6: 4, 8: 6}, "attack": (0, -4, -8, 0)},
    "thunderrhino": {"air": {6: 10}, "attack": (0, -5, -8, 0)},
    "voideye": {"lift": 16, "air": {1: 3, 2: 5, 5: 6, 6: 3}, "attack": (0, 0, -6, 0)},
    "shadow": {"lift": 13, "air": {1: 4, 2: 6, 5: 5, 6: 3}, "attack": (0, -4, -8, 0)},
    "guardian": {"attack": (0, 0, -6, 0)},
    "emperor": {"attack": (0, 0, -6, 0)},
}
BATCH5 = {
    "sandworm": {"attack": (0, 4, -8, 0)},
    "sandscorpion": {"attack": (0, 0, -6, 0)},
    "camel": {"attack": (0, 0, -6, 0)},
    "drought": {"air": {5: 10, 6: 14}, "attack": (0, 0, -6, 0)},
    "stonebeetle": {"air": {5: 4, 6: 9, 11: 6}, "attack": (0, -4, -8, 0)},
    "sandlizard": {"air": {10: 8}, "attack": (0, -2, -8, 0)},
    "vulture": {"lift": 14, "air": {1: 4, 2: 6, 5: 7, 6: 4, 8: 6}, "attack": (0, -4, -8, 0)},
    "sandfox": {"air": {5: 10, 6: 6, 9: 14, 10: 9}, "attack": (0, -4, -8, 0)},
}
BATCH6 = {
    "ox": {"attack": (0, -5, -8, 0)},
    "redfox": {"air": {5: 9, 7: 4, 9: 14, 10: 10}, "attack": (0, -4, -8, 0)},
    "goldbee": {"lift": 20, "air": {1: 4, 3: 2, 5: 7, 6: 4, 9: 5}, "attack": (0, -4, -8, 0)},
    "chicken": {"air": {8: 5, 9: 18, 10: 14}, "attack": (0, -3, -8, 0)},
    "spotsnake": {"attack": (2, -3, -7, 0)},
    "bluewolf": {"air": {5: 4, 7: 4, 9: 9, 10: 13}, "attack": (0, -3, -7, 0)},
    "antlerdeer": {"air": {5: 10, 6: 6}, "attack": (0, -4, -8, 0)},
    "rabbit": {"air": {5: 10, 6: 18, 9: 6, 10: 10}, "attack": (0, -3, -7, 0)},
}

BATCH7 = {
    "wolfking": {"air": {9: 9, 10: 14}, "attack": (0, -3, -6, 0)},
    "mandrill": {"attack": (0, 2, -7, 0)},
    "blackbear": {"attack": (0, 1, -6, 0)},
    "owl": {"lift": 16, "air": {1: 3, 2: 5, 3: 2, 5: 4, 6: 7, 7: 3, 9: 5, 10: -9}, "attack": (0, 0, -7, 0)},
    "poisonspider": {"attack": (0, -3, -7, 0), "air": {9: 12, 10: 5}},
    "treant": {"attack": (3, 0, -6, 0)},
    "forestpython": {"attack": (4, 0, -7, 0)},
    "hedgehog": {"attack": (0, -3, -7, 0)},
}

BATCH8 = {
    "armorbear": {"attack": (0, 0, -5, 0)},
    "crystalfox": {"air": {5: 8, 7: 3}, "attack": (0, 0, -6, 0)},
    "coldtoad": {"air": {5: 6, 6: 23}, "attack": (0, 0, -8, 0)},
    "snowwolf": {"air": {4: 5, 6: 15, 9: 3, 10: 18}, "attack": (0, -3, -7, 0)},
    "snowape": {"attack": (0, 0, -8, 0)},
    "icesnake": {"attack": (0, -4, -22, 0)},
    "frosthawk": {"lift": 14, "air": {1: 4, 2: 6, 5: 7, 6: 4, 8: 9}, "attack": (0, -4, -16, 0)},
    "snowdeer": {"air": {5: 10, 6: 6}, "attack": (0, -4, -8, 0)},
}

BATCH9 = {
    "thunderbeast": {"max_scale": 0.51, "attack": (0, 0, -4, 0)},
    "thunderspirit": {"lift": 22, "air": {1: 4, 2: 6, 3: 2, 5: 8, 6: 14, 7: 5}},
    "thunderspider": {"attack": (0, 0, -5, 0)},
    "stormjiao": {"lift": 16, "air": {1: 3, 2: 5, 3: 2, 5: 5, 6: 8, 7: 3, 8: 5}},
    "eel": {"lift": 20, "air": {1: 3, 2: 5, 3: 2, 5: 5, 7: 3}},
    "thunderpython": {"attack": (0, -4, -6, 0)},
    "stormwolf": {"air": {4: 7, 6: 7, 9: 10, 10: 15}, "attack": (0, -4, -6, 0)},
    "windeagle": {"lift": 16, "air": {1: 4, 2: 6, 5: 6, 6: 3, 8: 6}, "attack": (0, 0, -6, 0)},
}

BATCH10 = {
    "lavagiant": {"attack": (0, 0, -5, 0)},
    "ashwolf": {"attack": (0, -4, -8, 0), "air": {5: 6, 9: 7, 10: 13}},
    "lavaturtle": {},
    "firespirit": {"lift": 16, "air": {1: 4, 2: 2, 4: 6, 5: 13, 6: 6, 9: 4}},
    "firescorpion": {},
    "flamedemon": {"air": {5: 10, 6: 6}},
    "firecrow": {"lift": 16, "air": {1: 4, 2: 2, 5: 6, 6: 3, 8: 5, 9: -3, 10: -10}},
    "flamepython": {},
}

BATCH11 = {
    "goldwarrior": {"attack": (0, 0, -9, 0)},
    "skyfox": {"max_scale": .55, "air": {5: 7, 7: 4}},
    "cranedemon": {"lift": 16, "air": {1: 4, 2: 2, 5: 6, 6: 3, 8: 5, 9: -3, 10: -10}},
    "starbeast": {"air": {5: 6, 7: 3}},
    "puppetsoldier": {"attack": (0, -12, -15, -5)},
    "clouddragon": {"lift": 12, "air": {1: 4, 3: -3, 5: 6, 7: -3, 9: 5}},
    "thundergod": {"air": {5: 8, 7: 5}},
    "jadeqilin": {"air": {5: 5, 7: 4}},
}

MONSTERS = {
    **BATCH11,
    **BATCH10,
    **BATCH9,
    **BATCH8,
    **BATCH7,
    **BATCH6,
    **BATCH5,
    **BATCH4,
    **BATCH3,
    "tiger": {"attack": (0, -4, -5, 0), "air": {10: 10}},
    "serpent": {"lift": 9, "air": {1: 4, 2: 5, 5: 5, 6: 9}, "attack": (0, -2, -8, 0)},
    "golem": {"attack": (0, 0, -6, 0)},
    "wraith": {"lift": 17, "air": {1: 4, 2: 2, 5: 6, 6: 3, 10: 4}, "attack": (0, -4, -8, 0)},
    "skeleton": {"attack": (0, -4, -8, 0)},
    "ghoul": {"air": {5: 9, 6: 15, 9: 7}, "attack": (2, -5, -8, 0)},
    "wolf": {"lift": 0, "attack": (0, -5, -8, 0),
             "centers": (110, 109, 108, 110, 110, 112, 113, 110, 114, 118, 155, 115)},
    "bat": {"lift": 20, "attack": (0, -4, -8, 0)},
    "boar": {"attack": (0, -6, -7, 0)},
    "toad": {"air": {5: 10, 6: 23}},
    "leech": {"attack": (0, -3, -7, 0)},
    "croc": {"attack": (0, -3, -7, 0), "air": {10: 9}},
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


def pixel_data(image):
    return image.get_flattened_data() if hasattr(image, "get_flattened_data") else image.getdata()


def indexed(sheet):
    # 按透明度分組量化，完全透明固定為第零色。
    groups = [[] for _ in range(8)]
    for pos, (r, g, b, a) in enumerate(pixel_data(sheet)):
        if a:
            groups[min(7, a // 36)].append((pos, (r, g, b), a))
    data = bytearray(sheet.width * sheet.height)
    palette = bytearray(4)
    for level, group in enumerate(groups):
        if not group:
            continue
        rgb = Image.new("RGB", (len(group), 1))
        rgb.putdata([pixel for _, pixel, _ in group])
        count = 199 if level == 7 else 8
        reduced = rgb.quantize(count, dither=Image.Dither.NONE)
        colors = reduced.getpalette()
        offset = len(palette) // 4
        alpha = [[] for _ in range(count)]
        for (pos, _, a), index in zip(group, reduced.tobytes()):
            data[pos] = offset + index
            alpha[index].append(a)
        for i, values in enumerate(alpha):
            palette.extend(colors[3*i:3*i+3])
            palette.append(round(sum(values)/len(values)) if values else 0)
    result = Image.frombytes("P", sheet.size, bytes(data))
    result.putpalette(bytes(palette), "RGBA")
    return result


def largest_patch(sheet, candidate):
    # 忽略全透明底色，任一通道相差至少 32 階即計入八方向連通區。
    pixels = set()
    for pos, (src, dst) in enumerate(zip(pixel_data(sheet), pixel_data(candidate.convert("RGBA")))):
        if (src[3] or dst[3]) and any(abs(a-b) >= 32 for a, b in zip(src, dst)):
            pixels.add(divmod(pos, sheet.width))
    largest = 0
    while pixels:
        queue = [pixels.pop()]
        for y, x in queue:
            for j in range(y-1, y+2):
                for i in range(x-1, x+2):
                    if (j, i) in pixels:
                        pixels.remove((j, i))
                        queue.append((j, i))
        largest = max(largest, len(queue))
    return largest


def build(name, config):
    path = ART / "concept" / "monsters" / "src" / f"{name}.png"
    source = Image.open(path).convert("RGBA")
    if name == "wolf":
        frames = [extract(source, i) for i in range(12)]
    else:
        # 新原圖已分格，保留與身體分離的煙霧及毒泡。
        frames = []
        w, h = source.width // 4, source.height // 3
        for i in range(12):
            x, y = i % 4 * w, i // 4 * h
            cell = source.crop((x, y, x+w, y+h))
            assert cell.getbbox()
            frames.append(cell.crop(cell.getbbox()))
    foot = 132 - config.get("lift", 0)
    feet = [foot - config.get("air", {}).get(i, 0) for i in range(12)]
    centers = config.get("centers", [f.width / 2 for f in frames])
    targets = [96] * 8 + [96 + d for d in config.get("attack", (0,) * 4)]
    scale = min(min((foot-3)/f.height, (x-4)/c, (188-x)/(f.width-c))
                for f, c, x, foot in zip(frames, centers, targets, feet))
    scale = min(scale, config.get("max_scale", scale))
    sheet = Image.new("RGBA", (768, 432))
    for i, (frame, center, target) in enumerate(zip(frames, centers, targets)):
        size = tuple(round(n * scale) for n in frame.size)
        sprite = frame.resize(size, Image.Resampling.LANCZOS)
        sprite.putalpha(sprite.getchannel("A").point(lambda a: a if a >= 16 else 0))
        l, t, r, b = sprite.getbbox()
        dx, dy = round(target - center * scale), feet[i] + 1 - b
        box = (dx+l, dy+t, dx+r-1, dy+b-1)
        assert box[0] >= 4 and box[1] >= 4 and box[2] < 188 and box[3] < 140
        sheet.paste(sprite, (192*(i%4)+dx, 144*(i//4)+dy))
        print(f"{name} 第 {i+1} 格　外框 {box}　腳底 {box[3]}　視覺高度 {b-t}")
    output = ART / f"mon-{name}.png"
    result = indexed(sheet)
    if name in BATCH11 or name in BATCH10 or name in BATCH9 or name in BATCH8 or name in BATCH7 or name in BATCH6 or name in BATCH5 or name in BATCH4 or name in BATCH3 or name in {"tiger", "serpent", "golem", "wraith", "skeleton", "ghoul"}:
        patch = largest_patch(sheet, result)
        if patch >= 8:
            result = sheet
        result.save(output, optimize=True)
        with Image.open(output) as saved:
            final = largest_patch(sheet, saved)
        print(f"{name} 最大連通色差區 {patch} → {final} 像素，{output.stat().st_size} 位元組")
    else:
        result.save(output, optimize=True)


if __name__ == "__main__":
    for name, config in MONSTERS.items():
        build(name, config)
