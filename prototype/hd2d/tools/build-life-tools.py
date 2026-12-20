"""以 Pillow 將內建 image_gen 原圖整理成採集圖集。

原圖提示詞
Wide 7:3 transparent RPG inventory sprite sheet, exactly 7 equal columns by 3 rows. Match reference game items: richly saturated hand painted pixel art, chunky shapes, strong dark brown outline, brilliant highlights. No text, no grid lines or shadows. Clear generous gutters. Each tool identical 45 degree diagonal shaft from bottom left grip to upper right head. Row one exactly seven herbalist hoes each with a SINGLE broad curved crescent hoe blade hanging down on right, short wooden shaft. Row two exactly seven mining pickaxes each with TWO opposing long thin pointed spikes curving across shaft. BOTH rows same seven upgrades left to right: plain gray iron, midnight black navy steel, sparkling yellow crystal sand, glacial cyan ice, violet lightning copper, ornate molten orange gold, legendary dark blue galaxy with bright gold star and starlight. Increasing ornamentation. Row three only three separate magical spherical crystal pearls filled with luminous swirling liquid: emerald green, blue purple with orbit rings, opulent golden with multiple ornate halos and sparkles. Rest blank. All silhouettes fully visible and separated.
"""
from pathlib import Path
from PIL import Image

ART = Path(__file__).resolve().parents[1] / "art"
source = Image.open(ART / "concept/life/life-tools-source.png").convert("RGBA")
atlas = Image.new("RGBA", (672, 288))

# 依原圖的透明間隙分隔，最後一把藥鋤的握柄與前一把刀刃橫向略有交疊。
rows = [
    (0, 249, [0, 289, 569, 841, 1116, 1390, 1665, 1915]),
    (249, 506, [0, 285, 565, 837, 1115, 1382, 1650, 1915]),
    (506, 821, [0, 272, 555, 865]),
]
for row, (top, bottom, edges) in enumerate(rows):
    for col, (left, right) in enumerate(zip(edges, edges[1:])):
        if row == 0 and col == 6:
            left = 1651
        item = source.crop((left, top, right, bottom))
        alpha = item.getchannel("A").point(lambda a: a if a >= 16 else 0)
        if row == 0 and col in (5, 6):
            # 沿兩件工具之間的斜向空隙分開。
            for y in range(bottom):
                split = max(1645, min(1665, 1845 - y)) - left
                if col == 5:
                    alpha.paste(0, (split, y, item.width, y + 1))
                else:
                    alpha.paste(0, (0, y, max(0, split), y + 1))
        item.putalpha(alpha)
        item = item.crop(alpha.getbbox())
        item.thumbnail((80, 80), Image.Resampling.LANCZOS)
        if row < 2:
            x, y = 9, 87 - item.height
            assert item.getpixel((16 - x, 80 - y))[3] > 128
        else:
            x, y = (96 - item.width) // 2, (96 - item.height) // 2
        atlas.alpha_composite(item, (96 * col + x, 96 * row + y))

output = ART / "life-tools.png"
atlas.save(output, optimize=True)
assert output.stat().st_size < 600_000
