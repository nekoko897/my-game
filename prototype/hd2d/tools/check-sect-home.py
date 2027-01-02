"""執行 python tools/check-sect-home.py qingyun，需 Pillow。
同目錄的 <宗門>-objects.json 每項為一件物件所佔的 [欄,列] 清單，從零起算。
"""
import json
import math
import sys
import re
from itertools import combinations
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

tools = Path(__file__).resolve().parent
name = sys.argv[1] if len(sys.argv) > 1 else 'qingyun'
if not re.fullmatch('[a-z0-9_-]+', name):
    sys.exit('宗門代號錯誤')
art = tools.parent / 'art'
root = art / 'sect-home'
out = art / 'concept/sect-home'
out.mkdir(parents=True, exist_ok=True)


def check(ok, msg):
    if not ok:
        sys.exit(msg)


def read(path):
    return json.loads(path.read_text(encoding='utf-8-sig'))


data = read(root / f'{name}.json')
rows = data['rows']
check(len(rows) == 40 and all(re.fullmatch('[.BOo~]{56}', row) for row in rows), '格數或符號錯誤')
base = Image.open(root / f'{name}.webp')
occ = Image.open(root / f'{name}-occ.webp')
for im in (base, occ):
    check(im.format == 'WEBP' and im.size == (1792, 1280), '圖片格式或尺寸錯誤')
check('A' in occ.getbands(), '缺少透明通道')
alpha = occ.getchannel('A')
owner = {}
for i, group in enumerate(read(tools / f'{name}-objects.json')):
    for x, y in group:
        check((x, y) not in owner, f'遮擋重複 {x},{y}')
        owner[x, y] = i
walk = set()
roof = set()
draw = ImageDraw.Draw(base, 'RGBA')
colors = {'B': (224, 42, 44, 68), '~': (0, 112, 255, 100), '.': (27, 248, 136, 42),
          'O': (185, 65, 255, 108), 'o': (185, 65, 255, 108)}
for y, row in enumerate(rows):
    for x, c in enumerate(row):
        u, v = x * 32, y * 32
        if c in '.Oo':
            walk.add((x, y))
        if c in 'Oo':
            roof.add((x, y))
        visible = alpha.crop((u, v, u+32, v+32)).getbbox()
        check(bool(visible) == (c in 'Oo'), f'剪影與格子不符 {x},{y}')
        draw.rectangle((u, v, u+31, v+31), colors[c], (255, 255, 255, 85))
check(roof == set(owner), '物件清單與遮擋格不符')
for x, y in roof:
    check(owner.get((x, y+1), owner[x, y]) == owner[x, y], f'上下物件相連 {x},{y}')

labels = dict(spawn='出生點', exit='出口', elder='長老', lib='藏經閣', hall='演武堂',
              vault='聚寶閣', ward='護山大陣')
font = ImageFont.truetype(sys.argv[2] if len(sys.argv)>2 else 'msjhbd.ttc', 21)
points = {}
for key, label in labels.items():
    p = (data if key in ('spawn','exit','elder') else data['builds'])[key]
    x, y = p['x'], p['y']
    check(x % 1 == y % 1 == .5 and (int(x), int(y)) in walk, f'{label}落點錯誤')
    if key == 'exit':
        check(min(x, y, 56-x, 40-y) >= 2, '出口太靠邊')
    points[key] = int(x), int(y)
    u, v = int(x*32), int(y*32)
    draw.ellipse((u-8,v-8,u+8,v+8), '#ffde55', 'black', 2)
    draw.text((u, v-15), label, '#ffed92', font=font, anchor='mb', stroke_width=3, stroke_fill='#14182a')
for a, b in combinations(points, 2):
    check(math.dist(points[a], points[b]) >= 3, f'{labels[a]}與{labels[b]}過近')
todo = [points['spawn']]
seen = set()
while todo:
    x, y = todo.pop()
    if (x,y) in walk and (x,y) not in seen:
        seen.add((x,y))
        todo.extend([(x+1,y),(x-1,y),(x,y+1),(x,y-1)])
for k, pos in points.items():
    check(pos in seen, f'{labels[k]}無法到達')
check(seen == walk, f'孤島 {walk-seen}')
target = out / f'{name}-overlay.jpg'
for q in range(91, 29, -2):
    base.save(target, quality=q, optimize=True)
    if target.stat().st_size < 500000:
        break
else:
    sys.exit('疊圖超過大小限制')
print(f'通過，共 {len(walk)} 格可達，{len(roof)} 格遮擋，疊圖 {target.stat().st_size} 位元組')

