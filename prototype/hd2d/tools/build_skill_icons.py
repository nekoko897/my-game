"""以 Pillow 和 NumPy 重建功法圖示，裁切座標以原圖百分比表示。"""
import json
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter, ImageOps

ART = Path(__file__).resolve().parents[1] / "art"
IDS = """flame wind thunder water qyJian qyGang qyWanjian qyFeixian
xtTuna xtLei xtZhao xtSanhua ddHui ddHuo ddHuan ddZhen
jgShen jgQuan jgBu jgZhang xsYing xsKuang xsHai xsGui
wdYan wdGu wdXin wdBu ymZhua ymShi ymYu ymLun
ysYu ysHou ysBen ysLong wbBiao wbHu wbCai wbBao
gyXing gyFeng gyXi gyShi gyDian gySha gyShuang gyHong
gyHu gyLai qyYue qyCun xtWang xtXian ddWu ddXian
jgKou jgLian xsSi xsYu wdZhen wdShe ymDeng ymQiao
ysChao ysYi wbLv wbJing""".split()

# 每格依序為中心橫座標、縱座標、正方形邊長。
CROPS = [
    (46,48,63),(49,49,75),(50,48,68),(49,46,64),(48,48,76),(49,49,94),None,(44,49,72),
    (49,49,69),(54,50,76),(49,44,83),(50,49,94),(48,49,70),(48,51,73),(51,53,76),(50,49,82),
    (49,49,80),(49,49,78),(50,50,83),(50,48,84),(48,46,82),(50,49,83),(50,48,83),(49,49,84),
    (50,51,65),(49,49,79),(49,49,79),(50,42,55),(49,49,79),(50,46,75),(50,49,80),(50,49,91),
    (49,49,73),(35,44,55),(53,48,73),(63,33,56),(50,48,75),(50,49,82),(49,47,75),(50,49,83),
    (47,49,71),(47,49,71),(49,47,69),(50,50,80),(50,49,67),(49,49,72),(50,49,78),(52,50,76),
    (50,51,77),(50,49,76),(49,49,71),(48,49,69),(49,49,76),(49,48,70),(50,48,71),(49,48,71),
    (49,49,80),(49,48,80),(49,49,75),(50,48,84),(47,48,72),(63,42,50),(50,49,77),(49,49,71),
    (49,49,69),(48,48,81),(49,49,78),(47,49,71),
]
ANGLES = dict(qyFeixian=37, xtLei=-26, ddHuo=21, jgQuan=-17, wbBiao=18,
              gyXing=35, gyDian=39, gyHong=19, qyCun=-38, xtXian=32,
              ddXian=-37, wdZhen=-20, ymQiao=27, wbJing=35)
COLORS = dict(qy="59ceff", xt="af78ff", dd="ff8343", jg="ffbf52", xs="ff4259",
              wd="70e65d", ym="858bff", ys="57e6ab", wb="ffac47", gy="7cb8ed",
              flame="ff7832", wind="69ea96", thunder="819cff", water="64dbff")
Y, X = np.mgrid[:96,:96]
EDGE = np.minimum.reduce([X,Y,95-X,95-Y])
RADIUS = np.hypot(X-47.5,Y-47.5)/65


def sword_rain():
    with Image.open(ART / "fx2-qingyun-parts.png") as parts:
        sword = parts.crop((0,0,512,512)).convert("RGBA")
    layer = Image.new("RGBA",(384,384))
    for x,y,h in [(61,104,237),(321,250,244),(230,32,206),(163,199,359)]:
        blade = sword.resize((int(h*.65),h),Image.Resampling.LANCZOS)
        blade.putalpha(blade.getchannel("A").point(lambda a: max(0, 1.6*a-146)))
        blade = blade.rotate(-34,Image.Resampling.BICUBIC,expand=True)
        layer.alpha_composite(blade,(x-blade.width//2,y-blade.height//2))
    light = ImageOps.colorize(layer.getchannel("A"),"black","#6440ff","#3827bf")
    glow = np.asarray(light.filter(ImageFilter.GaussianBlur(18)),float)
    return Image.fromarray(np.minimum(255,glow*.85+np.asarray(layer.convert("RGB"))*
                           (np.asarray(layer)[:,:,3:]/255)).astype("uint8"))


def icon(key, crop, gold):
    if key == "qyWanjian":
        pic = sword_rain()
    else:
        with Image.open(ART / "muse-src/skillfx-icons" / (key+".png")) as src:
            pic = src.convert("RGB")
        if key in ANGLES:
            pic = pic.rotate(ANGLES[key],Image.Resampling.BICUBIC)
        x,y,w = crop
        box = tuple(round(v*pic.width/100) for v in (x-w/2,y-w/2,x+w/2,y+w/2))
        pic = pic.crop(box)
    pic = pic.resize((96,96),Image.Resampling.LANCZOS)
    pic = pic.filter(ImageFilter.UnsharpMask(1.2,115,3))
    ink = np.asarray(pic,float)
    ink = np.clip((ink-5)*1.13,0,255)
    hue = np.array(tuple(bytes.fromhex(COLORS[key[:2] if key[:2] in COLORS else key])))
    base = [6,7,16]+hue*(.025+.17*(1-RADIUS)+.043*Y/96)[:,:,None]
    # 濾色疊合，讓黑底透出宗門色，框內收暗。
    ink *= np.clip((EDGE-2)/7,0,1)[:,:,None]
    rgb = base+ink*(1-base/255)
    rim = np.array([255,192,73]) if gold else hue*.68+24
    corner = np.minimum(X,95-X)+np.minimum(Y,95-Y)
    border = (EDGE==1) | ((corner==8)&(EDGE>=2))
    if gold:
        border |= (EDGE==2) | ((corner==9)&(EDGE>=2))
    rgb[EDGE==0] = [10,11,21]
    rgb[border] = rim*(.72+.28*np.cos((X+Y)[border,None]*.066))
    rgb[border & (corner<13)] = rim*.87+55
    return Image.fromarray(rgb.clip(0,255).astype("uint8"))


def main():
    assert len(set(IDS)) == len(IDS) == len(CROPS) == 68
    atlas = Image.new("RGB",(768,864),(10,11,21))
    for i,key in enumerate(IDS):
        tile = icon(key,CROPS[i],4 <= i < 40 and i%4 >= 2)
        atlas.paste(tile,(96*(i%8),96*(i//8)))
    path = ART / "ui-skills3.webp"
    atlas.save(path,quality=94,method=6)
    assert path.stat().st_size <= 400000
    data = dict(cols=8,rows=9,ids=IDS)
    path.with_suffix(".json").write_text(json.dumps(data,ensure_ascii=False)+"\n",encoding="utf-8")


if __name__ == "__main__":
    main()
