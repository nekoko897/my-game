"""以 Pillow、NumPy、OpenCV 重建道具圖集及離線預覽。"""
import json
import re
import runpy
import struct
import zlib
from pathlib import Path

import cv2
import numpy as np
from PIL import Image, PngImagePlugin

ROOT = Path(__file__).resolve().parents[1]
ART = ROOT / 'art'
GROUPS = [
    'qi foundation hpPill bigQi huichun bigHpPill xisui ningyuan pojing kuangbao wudaoTea lingzhi zhuanggu kaiqiao ningshen zhuanyun cuiguDan tongmingDan tongshenDan tianmingDan wuxingDan commonEgg advancedEgg divineEgg',
    'spiritGrass beastHide demonCore jadeSlip thunderCrystal wolfFang batWing blackIron beastBlood tigerBone snakeGall golemCore spiritJade fireLotus soulFire iceSilk ancientCoin inkPearl starIron phoenixFeather dragonScale toadVenom crocScale',
    'boneShard ghostJade lavaCore lionMane frostCrystal thunderEssence chaosShard voidPearl ancientRelic forgeCoal pigIron steelIngot spiritSand fireCrystal iceIronEssence thunderWood skyGold divineForgeStone zhuguo spiritEgg snowLotus talismanPaper cinnabar',
    'jianxinStone qingmingPill wanjianSlip taiqingDew xuantianFruit zifuTalisman baicaoMarrow jiuzhuanPill zaohuaPill sheli bodhiSeed budongTalisman bloodSoulBead xueshaEssence huaxuePill guKing biXuePill wuduBead ghostFire samsaraFruit soulBanner beastSoul dragonBlood yushouRing',
    'cornucopia goldToad wanbaoToken commonFeed advancedFeed divineFeed dujie jinzhong beastPill stonePouch jadePouch treasureBox seedGrass seedZhuguo seedFireLotus seedSnowLotus seedTea seedLingzhi liehuoFu yushouFu julingFu xiangmoFu tianleiFu',
    'ironSword hideRobe ironCrown wolfBoots boneCharm fireBlade scaleArmor spiritCrown windBoots jadePendant thunderSword dragonArmor phoenixCrown frostBoots voidCharm chaosSword ancientArmor godCrown voidBoots chaosCharm',
    'qingshuangSword wanjianRobe taiqingCrown zifuCharm yaowangGourd danhuoRobe jingangHelm arhatCassock xuehunBlade xuehaiArmor wanduRing duwuMask zhaohunCharm guiwangBoots yushouArmor yushouWhip jinsuanPan caishenBoots cubChicken cubSheep cubSilkworm cubLizard cubTurtle',
]


def metadata(ids):
    rules = (ROOT.parents[1] / 'shared/game-rules.js').read_text('utf8')
    blocks = re.findall(r'(?:const ITEMS = |Object\.assign\(ITEMS, )\{(.*?)\n  \}', rules, re.S)
    body = '\n'.join(blocks)
    keys = re.findall(r'^    (\w+):', body, re.M)
    assert len(ids) == len(set(ids)) == len(keys) == 160 and set(ids) == set(keys)
    rows = re.findall(r"^    (\w+): \{ name: '([^']+)'.*?type: '(\w+)', rarity: '([^']+)'", body, re.M)
    data = {row[0]: row for row in rows}
    return [data[key] for key in ids]


def extract(number, count):
    source = Image.open(ART / f'concept/ui/items/src/items-{number}.png').convert('RGBA')
    assert source.width == source.height
    pixels = np.array(source)
    # 依連通區塊中心分格，保留超出格線的翅膀及分離的光芒。
    _, labels, stats, centers = cv2.connectedComponentsWithStats((pixels[:, :, 3] >= 100).astype('uint8'))
    cells = [[] for _ in range(25)]
    for k in np.flatnonzero(stats[:, 4] >= 120):
        if k:
            x, y = (centers[k] * 5 / source.width).astype(int)
            cells[5*y+x].append(k)
    assert not any(cells[count:])
    for parts in cells[:count]:
        assert parts and max(stats[parts, 4]) > 5000
        left, top = stats[parts, :2].min(axis=0)
        right, bottom = (stats[parts, :2] + stats[parts, 2:4]).max(axis=0)
        area = np.s_[top:bottom, left:right]
        crop = pixels[area].copy()
        crop[~np.isin(labels[area], parts)] = 0
        icon = Image.fromarray(crop)
        icon.thumbnail((86, 86), Image.Resampling.LANCZOS)
        icon.putalpha(icon.getchannel('A').point(lambda a: a if a >= 16 else 0))
        yield icon


def reduce_colors(sheet):
    # 用常用色增加重複度，任一通道偏差過大時保留原像素。
    rgba = np.array(sheet)
    mask = rgba[:, :, 3] > 0
    colors = rgba[mask].astype(np.float32)
    cv2.setRNGSeed(42)
    sample = colors[::12]
    _, _, palette = cv2.kmeans(sample, 768, None, (3, 15, 0.5), 1, cv2.KMEANS_PP_CENTERS)
    palette = np.rint(palette)
    _, nearest = cv2.batchDistance(colors, palette, cv2.CV_32F, normType=cv2.NORM_L2, K=1)
    reduced = palette[nearest[:, 0]]
    keep = np.max(abs(colors-reduced), axis=1) >= 24
    reduced[keep] = colors[keep]
    rgba[mask] = reduced
    rgba[~mask] = 0
    return rgba


def save_png(sheet, path):
    # 每列使用無濾波模式，讓壓縮器直接比對重複的 RGBA 色塊。
    rows = b''.join(b'\0' + row.tobytes() for row in reduce_colors(sheet))
    with path.open('wb') as out:
        out.write(b'\x89PNG\r\n\x1a\n')
        PngImagePlugin.putchunk(out, b'IHDR', struct.pack('>2I5B', *sheet.size, 8, 6, 0, 0, 0))
        PngImagePlugin.putchunk(out, b'IDAT', zlib.compress(rows, 9))
        PngImagePlugin.putchunk(out, b'IEND')


def build():
    ids = ' '.join(GROUPS).split()
    rows = metadata(ids)
    sheet = Image.new('RGBA', (1536, 960))
    i = 0
    for n, group in enumerate(GROUPS, 1):
        for icon in extract(n, len(group.split())):
            sheet.paste(icon, (96*(i%16)+(96-icon.width)//2, 96*(i//16)+(96-icon.height)//2))
            i += 1
    check = runpy.run_path(str(ROOT / 'tools/build-monsters.py'))['largest_patch']
    path = ART / 'ui-items.png'
    save_png(sheet, path)
    saved = Image.open(path).convert('RGBA')
    patch = check(sheet, saved)
    print('最大連通色差區', patch, '像素，檔案大小', path.stat().st_size)
    assert patch < 8 and path.stat().st_size <= 2000000
    for i in range(160):
        x, y = 96*(i%16), 96*(i//16)
        l, t, r, b = saved.crop((x, y, x+96, y+96)).getbbox()
        assert min(l, t, 96-r, 96-b) >= 5
    info = dict(cols=16, rows=10, size=96, ids=ids)
    path.with_suffix('.json').write_text(json.dumps(info, indent=2)+'\n', 'utf8')
    preview = ROOT / 'items-preview.html'
    html = preview.read_text('utf8')
    data = json.dumps(rows, ensure_ascii=False, indent=1)
    preview.write_text(re.sub(r'const items = .*?;', 'const items = '+data+';', html, flags=re.S), 'utf8')


if __name__ == '__main__':
    build()

