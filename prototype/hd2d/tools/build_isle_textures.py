"""重建八島貼圖。加上 --preview 可檢查拼接及人物比例。"""
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

ART = Path(__file__).resolve().parents[1] / "art"
TOWN = ART / "town"
SRC = ART / "concept/town-src"
ITEMS = [
    ("bamboo",60,108), ("willow",108,120), ("maple",108,114), ("ginkgo",102,108),
    ("stall-blue",60,66), ("stall-red",60,66), ("cart",54,42), ("crates",42,36),
    ("barrel",24,30), ("stele",30,54), ("rock",42,30), ("lotus",48,30),
    ("hedge",72,30), ("fence",72,30), ("lantern-pole",30,84), ("finial",24,54),
]


def save(name, im, size):
    assert im.size == size
    assert im.mode == "RGB" or (im.mode == "RGBA" and
        np.unique(im.getchannel("A")).tolist() == [0, 255])
    im.save(TOWN / (name + ".png"))


def roofs():
    for part, height in [("roof",128), ("ridge",24)]:
        gold = Image.open(TOWN / (part + "-gold.png"))
        light = np.asarray(gold.convert("L"))
        for name, mid, high in [
            ("teal",(24,109,112),(168,239,207)),
            ("purple",(108,48,140),(244,186,255)),
            ("indigo",(45,38,92),(157,152,222)),
        ]:
            # 按原瓦亮度配色，留下屋脊回紋及上下金線。
            ramp = np.array([(21,12,29),mid,high])
            rgb = np.stack([np.interp(light,[0,148,255],c) for c in ramp.T], -1)
            if part == "ridge":
                keep = (light > 149) | np.isin(np.arange(height)[:,None],[0,1,19,21,22])
                rgb[keep] = np.asarray(gold)[keep]
            save(part+"-"+name, Image.fromarray(rgb.astype("uint8")), (128,height))


def walls():
    sheet = Image.open(SRC / "isle-wall.png")
    for name, left, right, w, h in [
        ("bay-white",22,495,80,132), ("door-dark",495,1040,96,132),
        ("bay-shop",1040,1516,80,132), ("tower-white",22,495,80,72),
        ("tower-red",22,495,80,72),
    ]:
        tile = sheet.crop((left,0,right,1024))
        if h == 72:
            # 矮樓層縮短下方粉牆，保留柱腳。
            tile.paste(tile.crop((0,864,tile.width,1024)),(0,650))
            tile = tile.crop((0,0,tile.width,810))
        a = np.array(tile.resize((w,h),Image.Resampling.LANCZOS).filter(
            ImageFilter.UnsharpMask(1,85,3)))
        if name in ("bay-white","tower-white"):
            plaster = (a[:,:,2] > 105) & (a[:,:,1] > 135)
            plaster[:76 if h == 132 else 53] = False
            a[plaster] = a[plaster] * [.94,.98,1.0]
        if name == "tower-red":
            mask = (a[:,:,2] > 105) & (a[:,:,1] > 135)
            mask[16:52] = False
            a[mask] = a[mask] * [.78,.22,.16]
        # 左右各取同一根柱子的一半。
        post = np.array(sheet.crop((465,0,525,1024)).resize((10,h)))
        post[:,4] = post[:,5]
        a[:,:5], a[:,-5:] = post[:,5:], post[:,:5]
        save(name, Image.fromarray(a), (w,h))


def ground():
    sheet = Image.open(SRC / "isle-ground.png")
    for name, x in [("water",0),("dirt",887)]:
        a = np.array(sheet.crop((x+3,0,x+884,887)).resize((256,256)),float)
        # 兩軸分別平攤邊界差值，往內逐漸降低修正量。
        for axis in (0,1):
            b = a.swapaxes(0,axis)
            diff = (b[-1]-b[0])/2
            for i in range(10):
                correction = diff*(1-i/10)**2
                b[i] += correction
                b[-1-i] -= correction
        a = a.clip(0,255).astype("uint8")
        assert (a[0]==a[-1]).all() and (a[:,0]==a[:,-1]).all()
        save(name,Image.fromarray(a),(256,256))


def items():
    sheet = Image.open(SRC / "isle-items.png")
    for i,(name,w,h) in enumerate(ITEMS):
        row,col = divmod(i,4)
        xs = [0,314,626,940,1254]
        ys = [0,316,622,928,1254]
        tile = sheet.crop((xs[col],ys[row],xs[col+1],ys[row+1]))
        tile.putalpha(tile.getchannel("A").point(lambda v: 255 if v>=128 else 0))
        if name == "fence":
            # 裁至兩端柱心，拼接時重疊左右透明留白與描邊。
            tile = tile.crop((26,0,286,tile.height))
        tile = tile.crop(tile.getbbox()).resize((w-4,h-3),Image.Resampling.LANCZOS)
        mask = tile.getchannel("A").point(lambda v: 255 if v>=128 else 0)
        color = tile.convert("RGB").filter(ImageFilter.UnsharpMask(1,110,2))
        box = mask.getbbox()
        mask = mask.crop(box).resize(tile.size,Image.Resampling.NEAREST)
        color = color.crop(box).resize(tile.size,Image.Resampling.NEAREST)
        out = Image.new("RGBA",(w,h),(51,32,39,0))
        out.paste(color,(2,2),mask)
        out.putalpha(out.getchannel("A").filter(ImageFilter.MaxFilter(3)))
        assert out.getbbox() == (1,1,w-1,h), name
        save(name,out,(w,h))


def preview():
    canvas = Image.new("RGB",(768,640))

    def fill(name,x,y,w,h):
        tile = Image.open(TOWN / (name+".png"))
        for dy in range(0,h,tile.height):
            for dx in range(0,w,tile.width):
                canvas.paste(tile.crop((0,0,min(w-dx,tile.width),min(h-dy,tile.height))),
                             (x+dx,y+dy))

    fill("grass",0,0,768,640)
    fill("roof-teal",0,0,416,72)
    fill("bay-white",0,72,160,132)
    fill("door-dark",160,72,96,132)
    fill("bay-white",256,72,160,132)
    fill("roof-gold",0,210,400,60)
    fill("bay-shop",0,270,400,132)
    for i, hue in enumerate(["purple","indigo","teal"]):
        x,y,w = 512-i*40,i*132,160+i*80
        fill("ridge-"+hue,x,y,w,24)
        fill("roof-"+hue,x,y+24,w,36)
        fill("tower-white" if i==2 else "tower-red",x,y+60,w,72)
    for start,end,bottom in [(0,8,530),(8,16,630)]:
        x = 5
        for name,w,h in ITEMS[start:end]:
            tile = Image.open(TOWN / (name+".png"))
            canvas.paste(tile,(x,bottom-h),tile)
            x += w+10
    fence = Image.open(TOWN/"fence.png")
    for x in (480,548,616):
        canvas.paste(fence,(x,600),fence)
    hero = Image.open(ART/"hero-m.png").convert("RGBA").crop((0,0,48,72))
    canvas.paste(hero,(670,458),hero)
    fill("water",480,540,144,52)
    fill("dirt",624,540,144,52)
    canvas.save(ART/"isle-check.png")


if __name__ == "__main__":
    roofs()
    walls()
    ground()
    items()
    if "--preview" in sys.argv:
        preview()


