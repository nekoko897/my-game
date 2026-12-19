"""從定稿站姿製作四方向圖集。"""
from pathlib import Path
import numpy as np
from PIL import Image

ART = Path(__file__).resolve().parents[1] / "art"


def reduce_poses(source, bounds, height):
    rgba = np.array(Image.open(ART / source).convert("RGBA"))
    mask = rgba[:, :, 3] >= 128
    pixels = Image.fromarray(rgba[mask, :3].reshape(-1, 1, 3))
    indexed = pixels.quantize(28, dither=Image.Dither.NONE)
    palette = [0, 0, 0] + indexed.getpalette()[:84]
    grid = np.zeros(mask.shape, np.uint8)
    grid[mask] = np.asarray(indexed).ravel() + 1
    poses = []
    for left, right, top, bottom in bounds:
        w = round((right-left+1)*height/(bottom-top+1))
        xs = np.linspace(left, right+1, w+1).round().astype(int)
        ys = np.linspace(top, bottom+1, height+1).round().astype(int)
        pose = np.zeros((height, w), np.uint8)
        for y in range(height):
            for x in range(w):
                block = grid[ys[y]:ys[y+1], xs[x]:xs[x+1]]
                solid = block[block > 0]
                if solid.size*2 >= block.size:
                    pose[y, x] = np.bincount(solid).argmax()
        poses.append(pose)
    return poses, palette


MALE_BOUNDS = [(207,526,20,876), (762,997,20,876), (1244,1565,20,876)]

# 圖案字母對應共用色盤，空格清除像素，句點保留底圖。
INK = " ABCDEFGHIJKLMNOPQRSTUVWXYZab"


def stamp(a, x, y, pattern):
    for j, row in enumerate(pattern.split("/")):
        for i, c in enumerate(row):
            if c != ".":
                a[y+j, x+i] = INK.index(c)


def clean_male(poses):
    result = []
    for d, pose in enumerate(poses):
        a = np.zeros((67, 48), np.uint8)
        x = 24 - pose.shape[1]//2
        a[:, x:x+pose.shape[1]] = pose
        for group in ("HIJLM", "BC", "PQ", "VZW", "ba", "UTSXY"):
            a[np.isin(a, [INK.index(c) for c in group])] = INK.index(group[0])
        a[:64][a[:64] == 11] = 15
        if d != 1:
            a[:8] = 0
            stamp(a, 19, 0, "   UUUUU/   UEEEU/   UEEEU/   UEEEU/ VVUEEEUVV" +
                  "/VVUEEREEUUUUUUU/VVUEEREEUEEEEEU/ VVVVVVVVUUUUGU")
            stamp(a, 30, 8, "UGU/UGU/UGU/UGU/UUU")
            for k in (15, 28):
                stamp(a,k,54,"HHBBHH/HBHHBH"+"/BBHBBB/HHHHHH")
            if d == 0:
                stamp(a,18,13,"VPPFFFFFFFPPV"+
                      "/VPbbFFFFFbbPV"+
                      "/VPFFFFFFFFFPV/FFAbFFFFAbFFF/FFbbFFFFbbFFF/FFbbFFFFbbFFF/VbFFFbbFFFFbV/VVbFFFFFFFbVV/VVVbbbbbbbVVV")
                stamp(a,21,23,"RAAFAAR"+"/ARAAARA"+"/AARARAA"+"/AAARAAA"+"/AARAAAA/ARAAAAA/RAAAAAA/AAAKAAA/AAKAAAA")
                stamp(a,21,32,"UUUUUUU/RRRRRRR/RNNNNNR/RRRRRRR/UUUUUUU")
                stamp(a,22,37,"RAAARR/"*16+"UAAAUU")
            else:
                stamp(a,17,33,"RRR.......RRR/RNR.......RNR/RRR.......RRR/UUU.......UUU")
                stamp(a,23,41,"VPV/VPV/VPV/HVH/HVH")
        else:
            stamp(a,16,13,"VbFFPP/VbFbbP/VbFFFF/ bFAbF/ bFbbF/ bFbbF/ bFFFF/  bFFF/   bbb")
            stamp(a,17,33,"URRR/UNRR/URRR/UUUU")
            stamp(a,16,37," URUB/"*9+"URRUB")
            stamp(a,20,54,"HHBBHHH/HBHHBHH/BBHBBBB/HHHHHHH")
            a[47:54,18] = 2
            stamp(a,29,8,"UGU/UGU/UGU/UGU/UUU")
            a[49:54,17:20] = 2
        if d == 0:
            a[15:20,17] = 22
            a[15:20,31] = 22
        for y in range(7,14):
            left,right = np.flatnonzero(a[y])[[0,-1]]
            a[y,left:right][a[y,left:right] == 0] = 22
        a[64:] = 0
        result.append(a)
    return result





def male_frame(base, d, f):
    side = d == 1
    stride = (1, 0, -1, 0, 0, 0)[f]
    lag = (0, 1, 0, -1, 0, 0)[f]
    lift = abs(lag)
    breath = int(f == 5)
    a = base.copy()
    # 先補出袖子底下的袍身，再沿原本的摺線移動。
    if side:
        for y in range(26,46):
            a[y,21:27] = 8
            a[y,27:29] = 22
        for y in range(22,46):
            start = 28 if y < 36 else 27
            a[y,start+lag:36+lag] = base[y,start:36]
            if lag > 0:
                a[y,start] = 22
        stamp(a,16+lag,36,"..G../.UUU./UGGGU/UGEGU/UGGGU/.UUU./.UGU./.UGU./.UGU./.UUU.")
        dx = 2*stride
        for y in range(26,45):
            l = 22 if y < 31 else 21
            r = 26 if y < 32 else 27 if y < 38 else 29
            if y >= 42:
                l, r = 20, 25
            a[y,l+dx:r+dx] = base[y,l:r]
        stamp(a,20+dx,41,"UUUUU/bFFFb/bFFFb/HbbbH")

    else:
        for sign in (-1,1):
            for y in range(27,45):
                length = 5 if y < 32 else 6 if y < 39 else 7
                for i in range(6,14):
                    a[y,24+sign*i] = 8 if i <= length else 0
            for y in range(25,31):
                for i in range(5, 8 + (y >= 28)):
                    a[y,24+sign*i] = 8
            dy = sign*stride*(1 if d == 0 else -1)
            for y in range(27,45):
                for i in range(6,13):
                    v = base[y,24+sign*i]
                    if v and (y < 42 or i >= 8):
                        a[y+dy,24+sign*i] = v
            stamp(a,24+sign*8-1,42+dy,"FFF/FFF/bbb")
        if d == 0:
            stamp(a,24+lag,35,"..G../..G../.UUU./UGGGU/UGEGU/UGGGU/.UUU./.UGU./.UGU./.UGU./.UUU.")
        else:
            for y in range(34,46):
                row = a[y].copy()
                hair = np.where(np.isin(row[19:30], [15,16,22,28]))[0]+19
                a[y,hair] = 8
                a[y,hair+lag] = row[hair]
    # 下襬從膝下漸次展開，交會時收回。
    for y in range(49,64):
        if side and stride:
            n = 1 + (y >= 55) + (y >= 60)
            a[y] = base[y,np.clip(np.arange(48)+np.sign(23-np.arange(48))*n,0,47)]
        elif not side:
            a[y] = np.roll(a[y],stride)
    for y in range(24,59):
        l,r = np.flatnonzero(a[y])[[0,-1]]
        a[y,l:r][a[y,l:r] == 0] = 8
        if y in (22,24,25,26,27,28,45,46,47,48,49):
            for i in (l,r):
                if not a[y-1,i] and not a[y+1,i]:
                    a[y,i] = 0
    out = np.zeros((72,48),np.uint8)
    if side:
        for rear in (True,False):
            offset = (1 if rear else -1)*stride*5
            shoe = "..bbbbbb/.bPPPPPb/bPPPPPPb/bbbbbbbb"
            if rear:
                shoe = shoe.replace("P","V")
            stamp(out,19+offset,68-(lift if rear else 0),shoe)
    else:
        for sign in (-1,1):
            up = 2 if sign*stride > 0 else 0
            stamp(out,22+sign*3,68-up,".bbb./bPPPb/bPPPb/bbbbb")
    for y in range(64):
        if breath and y == 46:
            continue
        j = y+5-lift+breath*(y < 46)
        solid = a[y] > 0
        out[j,solid] = a[y,solid]
    # 把暴露在輪廓上的亮色收成單像素深線。
    padded = np.pad(out>0,1)
    edge = (out>0) & ~(padded[:-2,1:-1] & padded[2:,1:-1] &
                       padded[1:-1,:-2] & padded[1:-1,2:])
    out[edge & (out < 19)] = 21
    return out


def clusters(a):
    points = set(zip(*np.nonzero(a)))
    sizes = []
    while points:
        todo = [points.pop()]
        size = 0
        while todo:
            y,x = todo.pop()
            size += 1
            for p in ((y-1,x),(y+1,x),(y,x-1),(y,x+1)):
                if p in points:
                    points.remove(p)
                    todo.append(p)
        sizes.append(size)
    return sizes


def eyes_match(rows, top, left, right):
    for f, dy in enumerate((0,-1,0,-1,0,1)):
        y = top + dy
        # 高光方向沿用原稿，比對眼形時將高光併入眼色。
        eyes = rows[0,f,y:y+3].copy()
        for x in (left,right):
            eye = eyes[:,x:x+2]
            if (eye[0,:,:3].min(1) > 200).sum() != 1:
                return False
            eye[0,eye[0,:,:3].min(1) > 200] = eye[1,0]
            if not (eye[:,:,:3] < 90).all():
                return False
        if not np.array_equal(eyes[:,left:left+2],eyes[:,right:right+2][:,::-1]):
            return False
    return True


def sleeves_connected(masks, female):
    for row in (0, 3):
        for f, offset in enumerate((0,-1,0,-1,0,1)):
            start = (30 if female else 29) + offset
            end = (47 if female else 47 + offset) - int(f in (0,2)) - int(female and offset < 0)
            for line in masks[row,f,start:end]:
                xs = np.flatnonzero(line)
                if not xs.size or xs[-1]-xs[0]+1 != xs.size:
                    return False
    return True


def verify(im, eyes, key):
    rgba = np.array(im)
    rows = rgba.reshape(4,72,6,48,4).transpose(0,2,1,3,4)
    masks = rows[...,3] > 0
    checks = {
        "肩袖連續": sleeves_connected(masks,key == "f"),
        "雙眼對稱": eyes_match(rows,*eyes),
        "尺寸": im.size == (288,288),
        "透明度": set(np.unique(rgba[...,3])) == {0,255},
        "色數": len(im.getcolors(300000)) <= 32,
        "內容及邊界": masks.any((2,3)).all() and not masks[:,:,:,[0,-1]].any(),
        "腳底": masks[:,:,71].any(2).all(),
        "翻轉": np.array_equal(rows[2],rows[1,:, :,::-1]),
        "走路": all(len({f.tobytes() for f in row[:4]}) == 4 for row in rows),
        "連通": all(sum(n>3 for n in clusters(m)) == 1 for row in masks for m in row),
    }
    for key, ok in checks.items():
        print(key, "通過" if ok else "失敗")
    if not all(checks.values()):
        raise SystemExit(1)



def clean_female(poses):
    result = []
    for d, pose in enumerate(poses):
        a = np.zeros((62,48),np.uint8)
        x = 24 - pose.shape[1]//2
        a[:,x:x+pose.shape[1]] = pose
        for group in ("ABC","IJ","MN","RSTUY","ZabX"):
            a[np.isin(a,[INK.index(c) for c in group])] = INK.index(group[0])
        if d == 1:
            stamp(a,14,9,"aOZGGZ/ZaZGGZ/ZZZGGGZ/ ZZGAbGZ/  ZGbbGZ/ ZGGbbGZ/ ZGGGGGZ/  ZGGGGZ/   ZGGGZ/    ZZZZ")
            stamp(a,25,0," ZZZZ /ZMMMMZ/ZMLLMZ/ZMMMMZ/.ZPPZ.")
            stamp(a,29,4,"RRRRR/HHHHR/RRRRR/...R./..RHR/..RHR/..RHR/..RHR/..RRR")
        else:
            # 以左半邊為準，髮髻和玉簪沿中線鏡射。
            # 以中線鏡射髮髻、瀏海與眉眼。
            a[:32] = 0
            stamp(a,16,0,"  ZZZ    / ZMMMZ   / ZMLLMZZZ/ ZMMMZPMM/  ZPZMMMP")
            stamp(a,13,4,"RRRRR/RHHHHH/RRRRR/ R")
            if d == 0:
                stamp(a,16,5,"   MLLMMZ/  ZMLMZMM/ ZMLMZGGZ/ZMMMZGGGG/ZMMZGGGGG/"
                      "ZMPZGPPPG/ZPZGGGGGG/ZZGGGAbGG/ZZGGGbbGG/ZZGGGbbGG/"
                      " ZPZGGGGG/ ZMMZGGGC/ ZMMZZGGG/ ZMMZQZZZ/  ZMZQQQG")
                stamp(a,20,20,"IAAZGZAAI/IIAAZAAII/IIIAAAIII/IIIIAAFII/IIIAAFIII/IIAAFIIII/IAAFIIIII")
            else:
                stamp(a,16,5,"   PZMMMM/  ZZPMMMM/ ZMPEZMMM/ZMPEEZPMM/ZPEEZZPMM/"
                      "ZEEZMPPMM/ZZEEZMPMM/"+" ZEEZMPMM/"*8)
            a[:8][a[:8] == INK.index("L")] = INK.index("N")
            a[:20,25:37] = a[:20,12:24][:,::-1]
            if d == 0:
                stamp(a,23,16,"CCG")
            stamp(a,18,27,"RRRRRRRRRRRRR/RTTTTTTTTTTTR/RSSSSSSSSSSSR/RTTTTTTTTTTTR/RRRRRRRRRRRRR")
        result.append(a)
    return result


def female_frame(base,d,f):
    side = d == 1
    step = (1,0,-1,0,0,0)[f]
    lag = (0,1,0,-1,0,0)[f]
    lift = abs(lag)
    a = base.copy()
    a[32:] = 0
    # 長裙由腰向外展開，摺線和連續波紋一起移動。
    for y in range(32,59):
        w = 6 + (y-32)//5 - 2*max(0,y-55)
        if side:
            w -= 1
            w += abs(step)*int(y >= 48)
        mid = 24 + step*(y >= 52)
        stamp(a,mid-w,y,"R"+"A"*(2*w-1)+"R")
        if y < 51:
            for i in (-4,0,4):
                stamp(a,mid+i,y,"F")
        if 51 <= y <= 55:
            for i in range(1-w,w):
                peak = 51 + (0,0,1,2,2,1,0)[i%7]
                if peak <= y <= peak+1 or y == 54:
                    stamp(a,mid+i,y,"I")
    if side:
        a[22:32,27:] = 0
        a[22:32,24:28] = INK.index("I")
        a[32:38,26:28] = INK.index("A")
        for y in range(22,41):
            a[y,27+lag:36+lag] = base[y,27:36]
        stamp(a,15,12," ZGAbG/ ZGbbG/ ZGbbG/ ZGGGG")
        a[17:22,26:31] = INK.index("P")
        stamp(a,27+lag,17,"ZEEZ/ZEEZ/ZEEZ/ZEEZ/ZZZZ")
        stamp(a,18,27,"RRRRR/RTTTT/RSSSS/RTTTT/RRRRR")
    else:
        # 肩線固定，袖子向下展寬，袖口與手一起升降。
        for sign in (-1,1):
            dy = sign*step*(1 if d == 0 else -1)
            for y in range(20,37+dy):
                outer = min(12,8+(y-20)//3) - (y == 36+dy)
                band = y-30-dy
                cloth = ("RIIAAAII","RAIIIAI","RAAIAIAA","RIIIIIII","RAAAAAAA","RAAAAAAA","RRRRRRRR")
                line = "RIIIIIII" if band < 0 else cloth[band].ljust(8,"I")
                for r in range(5,outer+1):
                    c = "R" if r == outer or y == 20 else line[r-5]
                    a[y,24+sign*r] = INK.index(c)
            stamp(a,22+9*sign,37+dy,"QGGGQ/QGGGQ/.QQQ.")
            x = 13 if sign < 0 else 33
            stamp(a,x,8,"RHR")
            stamp(a,x+lag,9,"RHR/RHR/RHR/RRR")
            for y in range(20,28):
                r = 5
                x = 24+sign*r + lag*(y >= 25)
                stamp(a,x-1,y,"ZMZ" if y < 27 else ".Z.")
        if d == 2:
            for y in range(20,44):
                w = min(5,(44-y)//2)
                stamp(a,24-w+lag*(y>=26),y,"Z"+"M"*(2*w-1)+"Z" if w else "Z")
            for x in (17,28):
                stamp(a,x,20,"ZEEZ/"*3+"ZEEZ")
                stamp(a,x+lag,24,"ZEEZ/ZZZZ")
    sleeve = ("..RIIIR../.RIIIIIR./.RIIIIIR./RIIIIIIIR/RIIIIIIIR/"
              "RIIAAAIIR/RIAIIIAIR/RAAIAIAAR/RIIIIIIIR/RAAAAAAAR/"
              ".RRRRRRR./..QGGGQ../..QGGGQ../...QQQ...")
    if side:
        stamp(a,20+2*step,26,sleeve)
    if d != 2:
        stamp(a,(15 if side else 25)+lag,29,"..H../..R../.RRR./RHHHR/RHAHR/RHHHR/.RRR./.RHR./.RHR./.RHR./.RHR./.RRR.")
    # 補肩線與髮下的空隙，收齊裙襬外框。
    for y in range(23,36):
        l,r = np.flatnonzero(a[y])[[0,-1]]
        a[y,l:r][a[y,l:r] == 0] = INK.index("I")
    for y in range(48,59):
        edge = (a[y] > 0) & ((a[y+1] == 0) | (a[y-1] == 0))
        a[y,edge] = INK.index("R")
    # 腰間少取一列，讓呼吸時裙子保持著地。
    out = np.zeros((72,48),np.uint8)
    for sign in (-1,1):
        if side:
            shoe = "..ZZZZZZ/.ZMMMMMZ/ZMMMMMMZ/ZZZZZZZZ"
            stamp(out,19+sign*step*5,68-lift*(sign < 0),shoe.replace("M","P") if sign < 0 else shoe)
        else:
            stamp(out,21+4*sign,68-2*(sign*step>0),".ZZZZ./ZMMMMZ/ZMMMMZ/ZZZZZZ")
    for y in range(59):
        if f == 5 and y == 30:
            continue
        line = a[y]
        out[y+10-lift+int(f == 5 and y < 30),line>0] = line[line>0]
    return out


CONFIG = {
    "m": (67, MALE_BOUNDS, clean_male, male_frame, (21,20,26)),
    "f": (62, [(230,521,111,842),(762,1012,111,842),(1251,1544,111,842)],
          clean_female, female_frame, (22,21,26)),
}


def build(key):
    height, bounds, clean, frame, eyes = CONFIG[key]
    poses, palette = reduce_poses(f"concept/hero-{key}-game.png", bounds, height)
    if key == "f":
        for c, rgb in {"N":(126,88,111),"C":(157,86,73),"H":(160,213,163),"E":(210,233,218),
                       "S":(46,107,96),"T":(25,73,70)}.items():
            i = INK.index(c)*3
            palette[i:i+3] = rgb
    rows = [np.hstack([frame(a,d,f) for f in range(6)])
            for d,a in enumerate(clean(poses))]
    rows.insert(2,rows[1].reshape(72,6,48)[:,:,::-1].reshape(72,288))
    sheet = Image.fromarray(np.vstack(rows))
    sheet.putpalette(palette)
    sheet.info["transparency"] = 0
    im = sheet.convert("RGBA")
    im.save(ART / f"hero-{key}.png")
    verify(im,eyes,key)


if __name__ == "__main__":
    import argparse
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("hero", nargs="?", choices=CONFIG, help="指定角色")
    hero = parser.parse_args().hero
    for key in ([hero] if hero else CONFIG):
        build(key)
