"""從定稿站姿製作四方向圖集。"""
from pathlib import Path
import numpy as np
from PIL import Image

ART = Path(__file__).resolve().parents[1] / "art"


def reduce_poses(source, bounds):
    rgba = np.array(Image.open(ART / source).convert("RGBA"))
    mask = rgba[:, :, 3] >= 128
    pixels = Image.fromarray(rgba[mask, :3].reshape(-1, 1, 3))
    indexed = pixels.quantize(28, dither=Image.Dither.NONE)
    palette = [0, 0, 0] + indexed.getpalette()[:84]
    grid = np.zeros(mask.shape, np.uint8)
    grid[mask] = np.asarray(indexed).ravel() + 1
    poses = []
    for left, right, top, bottom in bounds:
        w = round((right-left+1)*67/(bottom-top+1))
        xs = np.linspace(left, right+1, w+1).round().astype(int)
        ys = np.linspace(top, bottom+1, 68).round().astype(int)
        pose = np.zeros((67, w), np.uint8)
        for y in range(67):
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
            stamp(a, 19, 0, "   UUUUU/   UEGEU/   UEREU/   UEREU/ VVUEGEUVV" +
                  "/VVUEEREEUUUUUUU/VVUEEEEEUEEEEEU/ VVVVVVVVUUUUGU")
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
            stamp(a,16,13,"VbFFPP/VbFbbP/VbFFFF/ bFAbF/ bFbbF/bFFbbF/ bFFFF/  bFFF/   bbb")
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


MALE = ("concept/hero-m-game.png", MALE_BOUNDS, clean_male, "hero-m.png")


def frame(base, d, f):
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


def verify(im):
    rgba = np.array(im)
    rows = rgba.reshape(4,72,6,48,4).transpose(0,2,1,3,4)
    masks = rows[...,3] > 0
    checks = {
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


def build(config):
    source, bounds, clean, output = config
    poses, palette = reduce_poses(source, bounds)
    rows = [np.hstack([frame(a,d,f) for f in range(6)])
            for d,a in enumerate(clean(poses))]
    rows.insert(2,rows[1].reshape(72,6,48)[:,:,::-1].reshape(72,288))
    sheet = Image.fromarray(np.vstack(rows))
    sheet.putpalette(palette)
    sheet.info["transparency"] = 0
    im = sheet.convert("RGBA")
    im.save(ART / output)
    verify(im)


if __name__ == "__main__":
    build(MALE)
