"""由遊戲比例三視圖重建造型圖集與並排預覽。"""
import sys
sys.dont_write_bytecode = True

import numpy as np
from PIL import Image
from build_hero_sheet import ART, stamp, verify

LOOKS = ART / "concept/looks"
XIAKE = bytes.fromhex("""
000000 ffffff f3eee6 e4dfe4 c7bfc9 a599a5 785263 593c50 392838
f4d9ac e5b965 b38d64 ffc9a4 e7a17d 995d52 70232e 963237 cf4944
59647d 444d66 30354d 453c49 302a37 1b1722 242438 383954 292840
211924 14131c""")
# 三視圖範圍含端點。修圖座標以置中後的頭頂為起點。
# ?????????????????????
MOXIU = bytes.fromhex("""
000000 ffffff ffead8 f2dbbf d7bdad b59897 766073 604b60 503f53
ffe798 e8ba58 af803d ffc9a4 e7a17d 995d52 580919 782e40 963849
ad4352 bd293a 841525 464053 28202f 17121e 352939 413445 302734
211924 14131c""")
DANSHI = bytes.fromhex("""
000000 ffffff fff1de f5dfc7 d1ad89 936339 724d40 593e37 412d2a
ffdb88 eeb35e cc8439 ffc9a4 e7a17d 995d52 261a1c a77537 80562b
53391f d19949 ffe5aa 584039 352529 21191c 312226 805648 644437
392624 14131c""")
HUXIAN = bytes.fromhex("""
000000 ffffff faf4f5 f2e8ed e6d7df d1bdcc b399ac 958295 705969
ffe798 e8ba58 af803d ffc9a4 e7a17d 995d52 ffceda ffabba f889a2
d55a77 a14963 79384f 463440 30232e 1d1621 e1353e e4b079 614759
29202c 14131c""")
JIANGJUN = bytes.fromhex('''
000000 ffffff fff1d9 e3cfbd bba99f 978284 735155 573b46 432e40
ffe79c f2be67 ab713d ffc9a4 e7a17d 995d52 160f17 f05643 c43c40
a42e38 872333 641d2a 503941 32232e 1d1520 312232 452d24 835131
46141e 14131c''')
# 護心鏡左上角保留一格反光。
MIRROR = "..KK../.KIIK./KIAIJK/KIJJJK/.KJJK./..KK.."
RUXIU = bytes.fromhex("""
000000 ffffff fff5dc e9ddc4 c6bca9 988e7f 74544a 634c60 483748
ffe798 e8ba58 af803d ffc9a4 e7a17d 995d52 bdd391 87ab83 6c9987
49786c 305a50 1f433e 453b48 302736 1c1822 132d2e 394044 292c32
342539 100e16""")
GUSHI = bytes.fromhex("""
000000 ffffff f6f3f4 ebe7ed dfdbe3 cbc6d1 afaabb 938a9b 756c81
ffe458 f191b4 eb397d ffc9a4 e7a17d 995d52 87e6ff 54b4e0 6472d9
704e91 574482 493963 493b4c 30263c 1d1929 382e53 68537c 423552
292339 14131c""")

CONFIG = {
    "ruxiu": {
        "m": dict(source="ruxiu-m-game.png", height=67, palette=RUXIU,
                  bounds=[(166,505,11,875),(763,1013,11,875),(1269,1607,11,875)],
                  cuff=48, hair=38, hem=52, side_eye=(19,15), eye=15,
                  patches=[(0,19,14,"WLLLLLLLLW/LLLLLLLLLL/LLLLLLLLLL/LLLLLLLLLL/LLLLLLLLLL/LLLLbbLLLL"),
                           (0,21,13,"WW..WW"), (0,13,11,"WWW/WJW/WPW/WPW/WPW/WPW/WPW/WWW"),
                           (0,32,11,"WWW/WJW/WPW/WPW/WPW/WPW/WPW/WWW")]),
        "f": dict(source="ruxiu-f-game.png", height=62, palette=RUXIU,
                  bounds=[(215,510,81,846),(741,1031,82,844),(1262,1559,83,846)],
                  cuff=44, hair=40, hem=48, side_eye=(17,15), eye=15,
                  patches=[(0,19,14,"WLLLLLLLLW/LLLLLLLLLL/LLLLLLLLLL/LLLLLLLLLL/LLLLLLLLLL/WLLLbbLLLW"),
                           (0,21,13,"WW..WW")]),
    },
    "jiangjun": {
        "m": dict(source="jiangjun-m-game.png", height=67, palette=JIANGJUN,
                  bounds=[(82,523,7,876),(727,1056,7,876),(1255,1634,7,876)],
                  cuff=44, hair=35, hem=49, side_eye=(18,15), eye=15,
                  patches=[(0,21,26,MIRROR), (0,13,25,"bA"), (0,33,25,"Ab"),
                           (0,20,13,"VVV..VVV"), (0,19,14,"LLLLLLLLLL/LLLLLLLLLL/LLLLLLLLLL/LLLLLLLLLL/LLLLbbLLLL"),
                           (1,16,14,"LLLLLL/LLLLLL/LLLLLL/LLLLLL/LLLLLL")]),
        "f": dict(source="jiangjun-f-game.png", height=62, palette=JIANGJUN,
                  bounds=[(150,551,77,845),(730,1080,77,845),(1219,1618,77,845)],
                  cuff=41, hair=35, hem=46, side_eye=(17,15), eye=15,
                  patches=[(0,21,25,MIRROR), (0,15,26,"bA"), (0,31,26,"Ab"),
                           (0,20,13,"VVV..VVV"), (0,19,14,"LLLLLLLLLL/LLLLLLLLLL/LLLLLLLLLL/LLLLLLLLLL/LLLLbbLLLL"),
                           (1,15,14,"LLLLLL/LLLLLL/LLLLLL/LLLLLL/LLLLLL")]),
    },
    "huxian": {
        "m": dict(source="huxian-m-game.png", height=67, palette=HUXIAN,
                  bounds=[(86,553,3,875),(633,1074,3,875),(1255,1644,3,875)],
                  cuff=43, hair=36, hem=53, side_eye=(21,15), eye=15,
                  patches=[(0,19,14,"LLLLLLLLLL/XLLLLLLLLX/XLLLLLLLLX/LLLLLLLLLL/LLLLbbLLLL"),
                           (1,19,14,"LLLLLL/LLLLXL/LLLLXL/LLLLLL/LLLLLL")]),
        "f": dict(source="huxian-f-game.png", height=62, palette=HUXIAN,
                  bounds=[(123,579,83,827),(637,1092,83,827),(1239,1599,83,827)],
                  cuff=39, hair=36, side_eye=(19,15), eye=15,
                  patches=[(0,19,14,"LLLLLLLLLL/XLLLLLLLLX/XLLLLLLLLX/LLLLLLLLLL/LLLLbbLLLL"),
                           (1,17,14,"LLLLLL/LLLLXL/LLLLXL/LLLLLL/LLLLLL")]),
    },
    "danshi": {
        "m": dict(source="danshi-m-game.png", height=67, palette=DANSHI,
                  bounds=[(385,665,4,719),(960,1211,4,719),(1506,1777,4,719)],
                  hem=58, cuff=39, hair=29, side_eye=(19,16), eye=16,
                  patches=[(0,19,15,"LLLLLLLLLL/LLLLLLLLLL/LLLLLLLLLL/LLLLLLLLLL/LLLLLLLLLL/LLLLaaLLLL"),
                           (1,17,15,"LLLLL/LLLLL/LLLLL/LLLLL/LLLLL")]),
        "f": dict(source="danshi-f-game.png", height=62, palette=DANSHI,
                  bounds=[(340,641,18,708),(936,1229,18,708),(1523,1822,18,708)],
                  hem=52, cuff=36, hair=30, side_eye=(19,15), eye=15,
                  patches=[(0,19,14,"LLLLLLLLLL/LLLLLLLLLL/LLLLLLLLLL/LLLLLLLLLL/LLLLLLLLLL/LLLLaaLLLL"),
                           (1,17,14,"LLLLL/LLLLL/LLLLL/LLLLL/LLLLL")]),
    },
    "moxiu": {
        "m": dict(source="moxiu-m-game.png", height=67, palette=MOXIU,
                  bounds=[(170,529,14,869),(763,1022,14,869),(1246,1606,14,869)],
                  cuff=43, hair=39, side_eye=(19,15), eye=15,
                  patches=[(0,19,13,"WWLLLLLLWW/LLLLLLLLLL/LLLLLLLLLL/LLLLLLLLLL/LLLLLLLLLL/LLLLaaLLLL/MLLLLLLLLM"),
                           (1,17,13,"LWWLL/LLLLL/LLLLL/LLLLL/LLLLL/LLLLL"),
                           (1,16,15,"WM/WM/WL/WM"), (0,26,40,"QT/TR")]),
        "f": dict(source="moxiu-f-game.png", height=62, palette=MOXIU,
                  bounds=[(164,536,80,847),(709,1046,80,847),(1229,1606,80,847)],
                  cuff=39, hair=36, side_eye=(19,15), eye=15,
                  patches=[(0,19,14,"LLLLLLLLLL/LLLLLLLLLL/LLLLLLLLLL/LLLLLLLLLL/LLLLaaLLLL"),
                           (1,17,14,"LLLLL/LLLLL/LLLLL/LLLLL/LLLLL"),
                           (1,16,15,"WM/WM/WL/WM"), (0,26,36,"QT/TR"),
                           (0,18,19,"J/C/B"), (0,29,19,"J/C/B")]),
    },
    "xiake": {
        "m": dict(source="xiake-m-game.png", height=67, palette=XIAKE,
                  bounds=[(153,543,10,875),(734,1063,17,875),(1235,1618,10,875)],
                  cuff=45, hair=41, side_eye=(17,15), eye=16,
                  patches=[(0,19,14,"LWWLLLLWWL/LLLLLLLLLL/LLLLLLLLLL/LLLLLLLLLL/LLLLLLLLLL/LLLLLLLLLL/LLLLNNLLLL"),
                           (1,16,19,"NN")]),
        "f": dict(source="xiake-f-game.png", height=62, palette=XIAKE,
                  bounds=[(182,548,66,837),(720,1060,66,837),(1218,1590,66,837)],
                  cuff=42, hair=37, side_eye=(17,16), eye=16,
                  patches=[(0,20,14,"WWLLLLWW/LLLLLLLL"), (0,23,20,"NN"),
                           (1,16,20,"NN")]),
    },
    "gushi": {
        "m": dict(source="gushi-m-game.png", height=67, palette=GUSHI,
                  bounds=[(155,493,5,873),(764,999,5,873),(1280,1617,5,873)],
                  cuff=44, hair=35, boots=True, hem=50, side_eye=(19,12), eye=12,
                  patches=[(0,19,10,".WWLLLLWW./LLLLLLLLLL/LLLLLLLLLL/LLLLLLLLLL/LLLLLLLLLL/.LLLLLLLL./..LLNNLL.."),
                           (1,19,16,"LLLLL"),
                           (0,28,17,".W..WW/WKWWQP/WJIIOW/.WIQW./..WW.."),
                           (2,14,17,"WW..W./PQWWKW/WOIIJW/.WQIW./..WW..")]),
        "f": dict(source="gushi-f-game.png", height=62, palette=GUSHI,
                  bounds=[(182,514,76,845),(723,1020,76,845),(1253,1584,76,845)],
                  cuff=41, hair=37, side_eye=(18,15), eye=15,
                  patches=[(0,19,14,".LLLLLLLL./LLLLLLLLLL/LLLLLLLLLL/LLLLLLLLLL/.LLLNNLLL."),
                           (0,29,22,".W..WW/WKWWQP/WJIIOW/.WIQW./..WW.."),
                           (2,13,22,"WW..W./PQWWKW/WOIIJW/.WQIW./..WW..")]),
    },
    "jianxian": {
        "m": dict(source="jianxian-m-game.png", height=67,
                  bounds=[(164,514,11,873),(759,1027,12,873),(1256,1598,12,873)],
                  cuff=44, hair=41, side_eye=(19,15), eye=15,
                  patches=[(0,19,12,"..LLLRLLL./.WWLLLLWW./LLLLLLLLLL/LLLLLLLLLL/LLLLLLLLLL/LLLLLLLLLL/MLLLbbLLLM/.MLLLLLLM."),
                           (0,23,11,"LRL/QRQ/LRL"),
                           (1,17,13,"LWWLL/LLLLL/LLLLL/LLLLL/LLLLL/LLLLL/LLLMW"),
                           (1,16,15,"WM/WM/WL/WM")]),
        "f": dict(source="jianxian-f-game.png", height=62,
                  bounds=[(197,530,92,844),(738,1026,94,844),(1242,1576,93,844)],
                  cuff=41, hair=39, side_eye=(18,14), eye=15,
                  patches=[(0,23,11,"LRL/QRQ/LRL"), (0,23,18,"bbL")]),
    }
}

# 空白為透明，後續依序對應原腳本的 A 至 b。
RGB = bytes.fromhex("""
000000 ffffff f6f3f4 ebe7ed dfdbe3 cbc6d1 afaabb 938a9b 756c81
ffe798 e8ba58 af803d ffc9a4 e7a17d 995d52 cad6e6 a7bace 83b4d6
299ae1 50789f 344c6b 464253 282532 1d1c27 192538 657590 354053
292f44 14131c""")


def reduce(source, bounds, height, palette=RGB):
    # 先對齊色盤，再取每格不透明區域的眾數，避免柔邊混色。
    pal = Image.new("P", (1, 1))
    pal.putpalette(palette[3:])
    im = Image.open(LOOKS / source).convert("RGBA")
    ids = im.convert("RGB").quantize(palette=pal, dither=Image.Dither.NONE)
    grid = np.where(np.asarray(im)[:,:,3] >= 128, np.asarray(ids)+1, 0)
    poses = []
    for l,r,t,b in bounds:
        width = round((r-l+1)*height/(b-t+1))
        xs = np.linspace(l,r+1,width+1).round().astype(int)
        ys = np.linspace(t,b+1,height+1).round().astype(int)
        a = np.zeros((height,48), np.uint8)
        for y in range(height):
            for x in range(width):
                block = grid[ys[y]:ys[y+1],xs[x]:xs[x+1]]
                solid = block[block>0]
                if solid.size*2 >= block.size:
                    a[y,24-width//2+x] = np.bincount(solid).argmax()
        poses.append(a)
    return poses


def frame(base, d, f, cuff, hair, hem=None, fox=False, scholar=False, xiake=False):
    step = (1,0,-1,0,0,0)[f]
    lag = (0,1,0,-1,0,0)[f]
    lift = abs(lag)
    side = d == 1
    h = len(base)
    a = base.copy()
    # 袖口隨步伐擺動，交會時髮尾延遲一格。
    if side:
        for y in range(cuff-10,cuff+1):
            a[y,20:29] = base[y,20-step:29-step]
        a[26:hair,29:] = np.roll(base[26:hair],lag,1)[:,29:]
    else:
        for sign in (-1,1):
            dy = sign*step*(1 if d == 0 else -1)
            part = slice(0,17) if sign < 0 else slice(32,48)
            a[cuff-11:cuff+2,part] = base[cuff-11-dy:cuff+2-dy,part]
        part = slice(19,30) if d == 2 else slice(17,32)
        a[28:hair,part] = np.roll(base[28:hair],lag,1)[:,part]
    for y in range(hem if side and hem else cuff+4,h-3):
        if side:
            x = np.arange(48)
            spread = abs(step)*(1+int(y>=h-12)+int(y>=h-7))
            a[y] = base[y,x+np.sign(24-x)*spread]
        else:
            a[y] = np.roll(base[y],step)
    # 補齊袖身與劍穗之間的細縫。
    if not side:
        start = (24 if h == 67 else 20) if fox else 19
        if scholar:
            # 儒巾兩側垂帶與臉頰間保留透明空隙。
            start = 21
        for line in a[start:cuff-2]:
            l,r = np.flatnonzero(line)[[0,-1]]
            line[l:r][line[l:r] == 0] = 23
    if scholar:
        # 扇面跟隨手腕，避免跨越袖口裁切線。
        if d == 0:
            stamp(a,11,cuff-5-step,"...WW.../..WBBW../.WBSSBW./WBCBBCBW/.WWWWWW.")
        if h == 62:
            # 收起裙底多餘的原鞋像素。
            a[-8:-3] = a[-9:-4].copy()
            a[-4,a[-4] > 0] = 23
    out = np.zeros((72,48), np.uint8)
    for sign in (-1,1):
        if side:
            shoe = "..bbbbbb/.bUUUUUb/bUUUUUUb/bbbbbbbb"
            stamp(out,19+sign*step*5,68-lift*(sign<0),shoe.replace("U","V") if sign<0 else shoe)
        else:
            stamp(out,21+4*sign,68-(sign*step>0),".bbbb./bUUUUb/bUUUUb/bbbbbb")
    # 狐仙少年原圖的高靴只留靴筒，鞋面沿用步行動畫。
    if fox and h == 67:
        a[-6:-3] = 0
        for sign in (-1,1):
            x = 19+sign*step*5 if side else 21+4*sign
            stamp(a,x+(2 if side else 0),h-6,"WUUUUW/WUUUUW/WUUUUW")
    if xiake:
        # 綁腿跟隨鞋子跨步，保留橫紋。
        a[-9:-3] = 0
        for sign in (-1,1):
            x = 21+sign*step*5 if side else 21+4*sign
            stamp(a,x,h-9,"WCCCCW/WDDDDW/WWWWWW/WCCCCW/WWWWWW/WCCCCW")
    for y,line in enumerate(a[:-3]):
        if f == 5 and y == cuff+2:
            continue
        j = 72-h+y-lift+int(f == 5 and y<cuff+2)
        out[j,line>0] = line[line>0]
    p = np.pad(out>0,1)
    edge = (out>0) & ~(p[:-2,1:-1]&p[2:,1:-1]&p[1:-1,:-2]&p[1:-1,2:])
    out[edge] = 23
    return out


def build(key, sex, cfg):
    palette = cfg.get("palette", RGB)
    poses = reduce(cfg["source"],cfg["bounds"],cfg["height"],palette)
    for d,x,y,pattern in cfg["patches"]:
        stamp(poses[d],x,y,pattern)
    if key in ("moxiu", "danshi"):
        # ??????????????????????
        for pose in poses:
            pose[-4,pose[-4] > 0] = 23
    if key == "danshi":
        stamp(poses[0],20,29 if sex == "m" else 26,
              "...WW.../..WIJW../.WJSSJW./WQQQQQQW/WISISISW/WQPPPPQW/.WEEEEW./..WWWW..")
    if key == "jiangjun" and sex == "m":
        # 去除原靴的鞋面，讓腳步完全沿用主角動畫。
        for pose in poses:
            pose[-4,pose[-4] > 0] = 23
        poses[1][-4] = 0
        poses[1][-4,18:24] = 23
    eye = cfg["eye"]
    stamp(poses[0],20,eye,"AbLLLLbA/bbLLLLbb/bbLLLLbb")
    x,y = cfg["side_eye"]
    stamp(poses[1],x-2,y,"WLbAL/WLbbL/WLbbL/WLLLL")
    if key in ("moxiu", "danshi"):
        # ????????
        for face in (poses[0][eye:eye+3,20:28], poses[1][y:y+3,x:x+2]):
            face[face == 28] = 15
    if key == "huxian":
        stamp(poses[1],x+2,y,"X/X")
    rows = [np.hstack([frame(a,d,f,cfg["cuff"],cfg["hair"],cfg.get("hem"),
                             key == "huxian" or cfg.get("boots", False),key == "ruxiu",key == "xiake") for f in range(6)])
            for d,a in enumerate(poses)]
    rows.insert(2,rows[1].reshape(72,6,48)[:,:,::-1].reshape(72,288))
    sheet = Image.fromarray(np.vstack(rows))
    sheet.putpalette(palette)
    sheet.info["transparency"] = 0
    im = sheet.convert("RGBA")

    verify(im,(72-cfg["height"]+eye,20,26),sex)
    im.save(ART / f"look-{key}-{sex}.png")
    return im


if __name__ == "__main__":
    keys = sys.argv[1:] or CONFIG
    for key in keys:
        preview = Image.new("RGB",(576,288),"#78aa54")
        for i,sex in enumerate("mf"):
            im = build(key,sex,CONFIG[key][sex])
            preview.paste(im,(288*i,0),im)
        preview.resize((2304,1152),Image.Resampling.NEAREST).save(LOOKS / f"{key}-preview.png")
