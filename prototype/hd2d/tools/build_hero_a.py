"""以七張透明原圖合成圖集。需要 Pillow、NumPy、OpenCV。"""
import argparse
import base64
import io
from pathlib import Path

import cv2
import numpy as np
from PIL import Image, ImageOps, ImageFilter


def read(path, count):
    src = np.array(Image.open(path).convert("RGBA"))
    _, labels, stats, _ = cv2.connectedComponentsWithStats((src[:, :, 3] >= 64).astype('uint8'))
    ids = sorted(range(1, len(stats)), key=lambda i: -stats[i, 4])[:count]
    ids.sort(key=lambda i: (stats[i, 1] > len(src)//2, stats[i, 0]))
    frames = []
    for i in ids:
        x, y, w, h, _ = stats[i]
        a = src[y:y+h, x:x+w].copy()
        a[labels[y:y+h, x:x+w] != i] = 0
        # 只加深青綠布面，保留暖白雲紋與深色腰帶
        rgb = a[:, :, :3].astype(float)
        r, g, b = rgb.transpose(2, 0, 1)
        mask = (g-r > 6) & (b-r > 2) & (g >= b-5) & (g > 100)
        mask[:int(h*.39)] = False
        a[mask, :3] = np.clip((g[:,:,None]+1.55*(rgb-g[:,:,None]))[mask]*.85, 0, 255)
        frames.append(Image.fromarray(a))
    return frames


def head(im):
    # 額頭高度逐列取最長連續輪廓，排除髮簪垂飾
    alpha = np.asarray(im)[:, :, 3]
    top = im.getbbox()[1]
    h = im.getbbox()[3]-top
    spans = []
    for row in alpha[top+round(h*.23):top+round(h*.31)]:
        pairs = np.flatnonzero(np.diff(np.r_[False, row >= 128, False])).reshape(-1, 2)
        l, r = max(pairs, key=lambda p: p[1]-p[0])
        spans.append((r-l, (l+r)/2))
    return np.median(spans, axis=0)


def fit(im, top, target=89, single=False):
    width, _ = head(im)
    scale = target/width
    w, h = round(im.width*scale), round(im.height*scale)

    if single:
        out = Image.new("RGBA",(192,288))
        scaled = im.resize((w,284-top),Image.Resampling.LANCZOS)
        out.paste(scaled,(round(96-head(scaled)[1]),top))
        return out
    im = im.resize((w,h), Image.Resampling.LANCZOS)
    cut = round(h*.55)
    out = Image.new('RGBA', (192,288))
    x = round(96-head(im)[1])
    out.paste(im.crop((0,0,w,cut)), (x,top))
    out.paste(im.crop((0,cut,w,h)).resize((w,284-top-cut),Image.Resampling.LANCZOS), (x,top+cut))
    a = np.array(out)
    a[a[:,:,3]<20] = 0
    return Image.fromarray(a)


Y,X = np.indices((288,192),dtype=np.float32)
grid = np.dstack((X,Y))


def warp(a,coords):
    return cv2.remap(a,coords.astype('f'),None,cv2.INTER_LINEAR)


def clean(a):
    a = a.copy()
    alpha = a[:,:,3]
    _,labels,stats,_ = cv2.connectedComponentsWithStats(np.uint8(alpha>=120))
    body = np.uint8(labels==1+stats[1:,4].argmax())
    edge = cv2.dilate(body,None)
    alpha[(edge==0)|(alpha<70)] = 0
    alpha[body>0] = 255
    alpha[(cv2.erode(np.uint8(alpha>0),None)>0)] = 255
    a[alpha==0]=0
    return a


def delta(a,b):
    return int((np.abs(a[210:].astype(int)-b[210:]).max(2)>20).sum())


def flow(a,b):
    def gray(im):
        return np.ascontiguousarray(cv2.cvtColor(im,cv2.COLOR_RGBA2GRAY)*(im[:,:,3]/255)+170*(1-im[:,:,3]/255),dtype='uint8')
    return cv2.GaussianBlur(cv2.DISOpticalFlow_create(2).calc(gray(a),gray(b),None),(0,0),6)


def middle(a,b,m):
    # 以雙向光流定位半程，只取單一姿勢的紋理，避免殘影
    f,g = flow(a,b),flow(b,a)
    options = []
    for base,v in ((a,f),(b,g)):
        coords = grid-v*.5
        for _ in range(3):
            coords = grid-warp(v,coords)*.5
        options.append(warp(base,coords))
    options.append(warp(m,grid+.5*(flow(a,m)+flow(b,m))))
    def score(c):
        d,e = delta(a,c),delta(b,c)
        return max(d,e)+.25*(d+e)+.15*np.mean(abs(c[135:210].astype(float)-a[135:210]))*100
    return min(options,key=score)


def animate(row,mids,idle,j,splice):
    def align(im):
        return np.roll(np.array(im),20-im.getbbox()[1],0)
    keys = list(map(align,row))
    if j == 0:
        ref = keys[0]
        corrected = warp(ref,grid+flow(keys[7],ref)*.65)
        keys[7] = np.array(splice(Image.fromarray(corrected),Image.fromarray(keys[7]),224,243))
    poses = []
    for i,a in enumerate(keys):
        poses.extend([a,middle(a,keys[(i+1)%8],align(mids[i]))])
    poses.extend([align(idle)]*2)
    result = []
    for i,a in enumerate(poses):
        t = i*np.pi/8
        dy = [0,1,1,0,-1,-2,-2,-1][i%8] if i<16 else i-16
        # 固定頭部，沿頸部最低色差路徑接合
        if i<16:
            a = np.array(splice(Image.fromarray(keys[2]),Image.fromarray(a),133,154))
        elif j<2:
            # ???????????????????????
            ratio = [1/90,4/92][j]*np.clip((180-Y)/65,0,1)
            a = warp(a,np.dstack((X+(j+ratio*(96-X))*np.clip((190-Y)/55,0,1),Y)))
        elif j==2:
            a = np.roll(a,-1,axis=1)
            a = np.array(splice(Image.fromarray(keys[2]),Image.fromarray(a),140,163))
        lag = np.sin(t-np.pi/4) if i<16 else 0
        pendant = np.clip(((X-(137 if j==0 else 141)) if j!=2 else (49-X))/6,0,1)*np.clip((Y-60)/40,0,1)*np.clip((130-Y)/15,0,1)
        dx = lag*(pendant*1.4+np.clip((Y-137)/65,0,1)*np.clip((250-Y)/35,0,1)*2)
        a = clean(a)
        bottom = np.where(a[:,:,3]>135)[0].max()
        a = clean(warp(a,np.dstack((X-dx,Y-dy+np.clip((Y-185-dy)/(98-dy),0,1)*(bottom-283+dy)))))
        a[284:]=0
        if not a[283,:,3].any():
            a[283]=a[282]
        rgb = a[:,:,:3].astype(float)
        r,g,b = rgb.transpose(2,0,1)
        teal = (Y>135)&(g-r>7)&(b-r>2)&(g>b-6)&(g>65)
        a[teal,:3]=np.clip((g[:,:,None]+1.25*(rgb-g[:,:,None]))[teal]*.88,0,255)
        cream = (Y>135)&(r>170)&(r-b>8)&(r-g<16)&(g-b<35)
        a[cream,:3]=rgb[cream]*.94
        if i<16 and i%2:
            sharp = np.asarray(Image.fromarray(a[:,:,:3]).filter(ImageFilter.UnsharpMask(1.1,48,3)))
            a[135:,:,:3] = sharp[135:]
        if j == 0 and i == 14:
            sharp = np.asarray(Image.fromarray(a[:,:,:3]).filter(ImageFilter.UnsharpMask(1,55,3)))
            inside = cv2.erode(np.uint8(a[:,:,3]==255),None,iterations=3)>0
            hem = inside & (Y>=205) & (Y<247)
            a[hem,:3] = sharp[hem]
        alpha = a[:,:,3]
        coverage = cv2.GaussianBlur(np.float32(alpha>=128),(5,5),.78)
        alpha[:] = np.clip((coverage-.29)*607,0,255)
        alpha[284:] = 0
        alpha[cv2.erode(np.uint8(alpha>0),None)>0] = 255
        a[alpha==0]=0
        result.append(Image.fromarray(a))
    return result


def build(folder, name):
    def path(suffix):
        return folder / f'{name}-{suffix}'

    idle = read(path('idle-src.png'),3)
    rows = []
    for j, key in enumerate(('front','left','back')):
        frames = read(path(key+'-src.png'),8)
        if key == 'back':
            frames = frames[4:]+frames[:4]
        row = [fit(im,t) for im,t in zip(frames,[20,21,20,19]*2)]
        # 在衣襬找色差最小的連續接線，交換半週期以配合擺臂
        def join(a,b,start=190,end=222):
            diff = np.abs(np.asarray(a,dtype=float)-np.asarray(b,dtype=float))
            cost = diff[start:end].sum(2)
            paths = []
            for col in range(1,192):
                prev = np.pad(cost[:,col-1],1,constant_values=1e8)
                options = np.stack((prev[:-2]+10,prev[1:-1],prev[2:]+10))
                paths.append(options.argmin(0)-1)
                cost[:,col] += options.min(0)
            line = [cost[:,-1].argmin()]
            for step in reversed(paths):
                line.append(line[-1]+step[line[-1]])
            mask = np.arange(288)[:,None] >= start+np.array(line[::-1])
            return Image.composite(b,a,Image.fromarray(mask))
        if key == 'front':
            row = [join(a,row[(i+4)%8]) for i,a in enumerate(row)]
        if key == 'back':
            row[3], row[7] = row[7], row[3]
        row = [im.transform(im.size, Image.Transform.AFFINE,
                            (1,0,round(head(im)[1]-96),0,1,0)) for im in row]
        # 從原圖讀取半步修正素材
        data = Image.open(path(key+'-src.png')).info.get('halfstep')
        if data:
            strip = Image.open(io.BytesIO(base64.b64decode(data)))
            boxes = {
                'front': [(395,20,790,274),(983,20,1378,274)],
                'left': [(320,10,760,267),(838,10,1278,272)],
                'back': [(390,0,778,213),(1000,0,1388,213)]
            }
            for k, box in enumerate(boxes[key]):
                l,t,r,b = box
                piece = strip.crop((l//2,t//2,r//2,(b+120)//2))
                if k and key != 'left':
                    piece = ImageOps.mirror(piece)

                w,h,x = [(120,80,36),(133,80,36),(150,74,21)][j]
                h = round(h*(b+120-t)/(b-t))+14
                patch = Image.new('RGBA',(192,288))
                patch.paste(piece.resize((w,h),Image.Resampling.LANCZOS),(x,284-h))
                a = np.array(patch)
                a[a[:,:,3]<64] = 0
                rgb = a[:,:,:3].astype(float)
                r,g,b = rgb.transpose(2,0,1)
                mask = (g-r>6)&(b-r>2)&(g>=b-5)&(g>100)
                a[mask,:3] = np.clip((g[:,:,None]+1.55*(rgb-g[:,:,None]))[mask]*.85,0,255)
                a = np.roll(a,284-Image.fromarray(a).getbbox()[3],axis=0)
                idx = 3+4*k
                lower = Image.fromarray(a)
                if k and key == "front":
                    base = ImageOps.mirror(lower)
                    yy,xx = np.indices((288,192))
                    base.paste(lower,(0,0),Image.fromarray(yy >= np.minimum(246,222+abs(xx-96))))
                    lower = base
                # 將半步衣襬對準原有滾邊，靴子維持原位
                upper = np.array(row[idx])
                v = flow(upper,a)
                patch = warp(a,grid+v*np.clip((244-Y)/23,0,1)[:,:,None])
                row[idx] = join(row[idx],Image.fromarray(patch),200,226)
        if key == 'back':
            row = [ImageOps.mirror(im) for im in row[4:]+row[:4]]
        mids = [fit(im,20,single=True) for im in read(path(key+'-mid-src.png'),8)]
        rows.append(animate(row,mids,fit(idle[j],20,[89,92,90][j]),j,join))
    rows.insert(2,[ImageOps.mirror(im) for im in rows[1]])
    sheet = Image.new('RGBA',(3456,1152))
    for y,row in enumerate(rows):
        tops = np.array([im.getbbox()[1] for im in row[:16]])
        widths, centers = np.array([head(im) for im in row]).T
        print(y, tops, max(abs(tops-np.roll(tops,1))), widths.min(), widths.max(),
              max(abs(centers[:16]-np.roll(centers[:16],1))))
        ds=[delta(np.array(row[i]),np.array(row[(i+1)%16])) for i in range(16)]
        print(ds,np.mean(ds),max(ds)/np.mean(ds),centers)
        edges = [np.asarray(im.crop((30,130,165,280)).convert("L").filter(ImageFilter.FIND_EDGES)).mean() for im in row[:16]]
        print(np.mean(edges[::2]),np.mean(edges[1::2]),widths)
        # ????????????????????
        heads = [np.asarray(im)[t:t+110,55:137] for t,im in zip(tops,row)]
        print(max(np.any(h!=heads[k-1],axis=2).sum() for k,h in enumerate(heads)))
        for x,im in enumerate(row):
            l,t,r,b = im.getbbox()
            assert l>0 and r<192 and t>0 and b==284
            alpha = np.asarray(im)[:,:,3]
            assert not np.any((alpha<255)&(cv2.erode(np.uint8(alpha>0),None)>0))
            sheet.paste(im,(192*x,288*y))
    sheet.save(path('sheet.png'))
    atlas = Image.new('RGBA',(2592,864))
    for y,row in enumerate(rows):
        for x,im in enumerate(row):
            tile = im.convert('RGBa').resize((144,216),Image.Resampling.LANCZOS).convert('RGBA')
            tile.paste((0,0,0,0),(0,213,144,216))
            l,t,r,b = tile.getbbox()
            assert min(l,t,144-r)>=2 and b==213
            atlas.paste(tile,(144*x,216*y))
    atlas.save(folder.parents[1]/'hero25-m.webp',lossless=True,quality=100,method=6)


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--folder',type=Path,default=Path(__file__).resolve().parents[1]/'art/concept/hero-25d')
    parser.add_argument('--name',default='hero-a')
    build(**vars(parser.parse_args()))
