"""以 Pillow 重建透明圖集，加 --preview 產生雙底色檢查圖。"""
import json
import sys
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter

ART = Path(__file__).resolve().parents[1] / "art"
OUT = ART / "fx"
OUT.mkdir(exist_ok=True)
N = Image.Resampling.NEAREST
rows = []


def source(name):
    return Image.open(ART / "concept/fx-src" / (name + ".png")).convert("RGBA")


def save(name, sheet, w, h, cols, count=1):
    assert sheet.size == (w*cols, h*count)
    alpha = sheet.getchannel("A")
    assert set(alpha.tobytes()) == {0, 255}
    for y in range(0, sheet.height, h):
        for x in range(0, sheet.width, w):
            a,b,c,d = alpha.crop((x,y,x+w,y+h)).getbbox()
            assert a and b and c<w and d<h, (name,x,y,a,b,c,d)
    sheet.save(OUT / (name+".png"))
    print(name, sheet.size, "透明度 0/255", cols*count, "格邊界通過")


# 依原圖留白切分，指定每格最長邊。
effects = {
    "fire-hit": ([0,190,447,818,1165,1480,1760,1995,2172], [18,83,118,112,99,85,66,34]),
    "thunder-hit": ([0,227,484,810,1108,1370,1672,1950,2172], [18,125,165,135,145,106,73,37]),
    "sword-hit": ([0,172,419,770,1167,1470,1750,2010,2172], [17,86,118,114,103,81,59,34]),
    "heal": ([0,235,505,848,1149,1418,1697,1963,2172], [17,84,118,110,106,84,66,35]),
    "fire-ball": ([0,530,1060,1610,2172], [60]*4),
}
# ?????????????????????
elements = {
    "water": ("water-ice", 0, 350, (182,448,816,1170,1495,1775,2000), (1780,145,1916,245)),
    "ice": ("water-ice", 350, 724, (182,448,816,1170,1495,1775,2000), (1780,470,1916,590)),
    "wood": ("wood-earth", 0, 350, (182,435,794,1168,1485,1760,2000), (1780,100,1940,213)),
    "earth": ("wood-earth", 350, 724, (182,435,794,1168,1485,1760,2000), (1810,470,1930,587)),
    "wind": ("wind-light", 0, 350, (182,448,806,1160,1490,1760,2000), (1780,120,1920,229)),
    "light": ("wind-light", 350, 724, (182,443,796,1148,1467,1760,2000), (1820,450,1920,579)),
}
regions = {}
for element,(file,top,bottom,gaps,spark) in elements.items():
    name = element+"-hit"
    effects[name] = ([0,*gaps,2172], effects["fire-hit"][1])
    regions[name] = file,top,bottom,spark
for element,top,bottom in zip(("water","ice","wood","wind"),(0,270,500,760),(270,500,760,1024)):
    name = element+"-ball"
    effects[name] = ([0,380,760,1140,1536], [60]*4)
    regions[name] = "balls",top,bottom,None

for name,(cuts,sizes) in effects.items():
    file,top,bottom,spark = regions.get(name,(name,0,724,None))
    src = source(file)
    w,h = (64,48) if name.endswith("-ball") else (128,192 if name=="thunder-hit" else 128)
    sheet = Image.new("RGBA",(w*len(sizes),h))
    for i,size in enumerate(sizes):
        box = (cuts[i],top,cuts[i+1],bottom)
        if i==0:
            box = {"fire-hit":(1809,302,1889,386),"heal":(103,291,144,335),
                   "thunder-hit":(90,447,145,499),"sword-hit":(46,322,103,376)}.get(name,spark or box)
        tile = src.crop(box)
        if i==0 and name=="sword-hit":
            upper = tile.crop((0,0,57,30))
            tile = Image.new("RGBA",(57,60))
            tile.paste(upper)
            tile.paste(upper.transpose(Image.Transpose.FLIP_TOP_BOTTOM),(0,30))
        mask = tile.getchannel("A").point(lambda v: 255 if v>=165 else 0)
        if spark and i==0:
            # ?????????????????
            while mask.getextrema()[1]==255:
                seed = divmod(mask.tobytes().index(255),mask.width)
                ImageDraw.floodfill(mask,seed[::-1],128)
                if mask.histogram()[128]>800:
                    break
                mask = mask.point(lambda v: 0 if v==128 else v)
            mask = mask.point(lambda v: 255 if v==128 else 0)
        tile = Image.composite(tile,Image.new("RGBA",tile.size),mask)
        tile.putalpha(mask)
        x,y,r,b = mask.getbbox()
        scale = size/max(r-x,b-y)
        tw,th = round((r-x)*scale),round((b-y)*scale)
        if name in regions and h==48:
            th = min(th,44)
        tile = tile.crop((x,y,r,b)).resize((tw,th),N)
        dx,dy = (w-tw)//2,(h-th)//2
        if h==192:
            dx = 64-round(([118,362,650,955,1240,1528,1808,2060][i]-box[0]-x)*scale)
            dy = 152-round(([474,540,534,551,526,514,507,518][i]-box[1]-y)*scale)
        if name=="heal" and i>=5:
            dy -= (i-4)*8
        assert 0<dx<w-tw and 0<dy<h-th
        sheet.paste(tile,(w*i+dx,dy))
    save(name,sheet,w,h,len(sizes))
    rows.append(sheet)

# 切線以寬 800 的校稿圖為準。
new_rows = [
    ("dark-poison","dark-hit",0,120,[68,154,291,424,541,651,735]),
    ("dark-poison","poison-hit",120,240,[68,156,291,424,541,651,735]),
    ("scarlet-gold","blood-hit",0,124,[72,166,299,431,554,652,735]),
    ("scarlet-gold","blade-hit",124,240,[72,161,295,425,539,646,735]),
    ("orb-hurt","orb-hit",0,120,[72,162,296,431,542,646,735]),
    ("orb-hurt","hurt",120,240,[72,161,295,434,546,646,735]),
    ("mana-shield","mp",0,117,[76,182,307,421,533,637,720]),
    ("shield","shield",0,0,[]),
    ("boosts","buff-atk",0,120,[83,179,305,415,528,630,721]),
    ("boosts","buff",120,240,[83,179,305,415,528,630,721]),
    ("recovery","heal-self",0,135,[87,190,312,431,538,640,740]),
]
for j,kind in enumerate(("dark","poison","blood","orb")):
    new_rows.append(("spirits",kind+"-ball",[0,64,122,182][j],[64,122,182,240][j],[213,387,558]))


def isolate(tile, ball, single):
    mask = tile.getchannel("A").point(lambda v: 255 if v>=165 else 0)
    if ball:
        mask = tile.convert("L").point(lambda v: 255 if v<115 else 0)
        ImageDraw.floodfill(mask,(0,0),128)
        mask = mask.point(lambda v: 0 if v==128 else 255)
    # 去除零碎雜點，預備格只保留一顆星。
    clean = Image.new("L",mask.size)
    largest = 50
    while 255 in (data:=mask.tobytes()):
        y,x = divmod(data.index(255),mask.width)
        ImageDraw.floodfill(mask,(x,y),128)
        area = mask.histogram()[128]
        if area>largest:
            if single:
                largest = area
                clean = Image.new("L",mask.size)
            clean.paste(255,(0,0,*mask.size),mask.point(lambda v:255 if v==128 else 0))
        mask = mask.point(lambda v:0 if v==128 else v)
    tile.putalpha(clean)
    return tile.crop(clean.getbbox())


for file,name,top,bottom,gaps in new_rows:
    src = source(file)
    if name=="shield":
        # ???????????????
        sheet = Image.new("RGBA",(1024,128))
        frames = [(16,18),(68,78),(96,112),(104,96),
                  (92,108),(106,100),(64,44),(34,20)]
        for i,(tw,th) in enumerate(frames):
            x,y = i%4*src.width//4, i//4*src.height//2
            tile = src.crop((x,y,(i%4+1)*src.width//4,(i//4+1)*src.height//2))
            tile.putalpha(tile.getchannel("A").point(lambda a: 255 if a>=220 else 0))
            tile = tile.crop(tile.getbbox()).resize((tw,th),N)
            if 1<=i<=4:
                # ???????????????????
                ImageDraw.Draw(tile).ellipse((round(tw*.21),round(th*.20),
                                              round(tw*.79),round(th*.73)),
                                             fill=(0,0,0,0))
            sheet.paste(tile,(128*i+(128-tw)//2,(128-th)//2))
        save(name,sheet,128,128,8)
        rows.append(sheet)
        continue
    ball = file=="spirits"
    aura = file in ("mana-shield","boosts","recovery")
    w,h = (64,48) if ball else (128,128)
    sizes = [60]*4 if ball else effects["fire-hit"][1]
    cuts = [round(x*src.width/800) for x in [0,*gaps,800]]
    sheet = Image.new("RGBA",(w*len(sizes),h))
    for i,size in enumerate(sizes):
        k = 6 if not ball and i==0 else i
        box = (cuts[k],round(top*724/240),cuts[k+1],round(bottom*724/240))
        raw = src.crop(box)
        if file=="dark-poison" and i==1:
            raw = raw.crop((0,0,round(152*2172/800)-box[0],raw.height))
        if i==0 and file=="dark-poison":
            raw = raw.crop((46,0,126,round(raw.height*.6)))
        if i==0 and file=="boosts":
            raw = source("mana-shield").crop((1740,465,1930,665))
        tile = isolate(raw,ball,not ball and i==0)
        if name=="hurt":
            size //= 2
        scale = size/max(tile.size)
        tw,th = round(tile.width*scale),round(tile.height*scale)
        if ball:
            th = 38
        if aura and 1<=i<=5:
            tw = [0,104,120,118,112,94][i]
            th = [0,101,120,94,114,90][i]
        if aura and 1<=i<=5:
            # ???????????????????
            if name=="heal-self":
                th = [114,122,108,120,104][i-1]
            margins = {"heal-self":(36,29,27),
                       "mp":(32,30,22)}
            mx,mt,mb = margins.get(name,(33,34,24))
            xs = [0,mx,tw-mx,tw]
            ys = [0,mt,th-mb,th]
            sx = [round(tile.width*t) for t in (0,.34,.66,1)]
            sy = [round(tile.height*t) for t in (0,.35,.74,1)]
            parts = Image.new("RGBA",(tw,th))
            for u in range(3):
                for v in range(3):
                    piece = tile.crop((sx[u],sy[v],sx[u+1],sy[v+1]))
                    parts.paste(piece.resize((xs[u+1]-xs[u],ys[v+1]-ys[v]),N),(xs[u],ys[v]))
            if i<5:
                tile = parts
        tile = tile.resize((tw,th),N)
        dy = (h-th)//2
        if aura and i in (0,6,7):
            dy = max(3,16-th//2)
        if file=="boosts" and i>=6:
            dy = 104-th
        sheet.paste(tile,(i*w+(w-tw)//2,dy))
    save(name,sheet,w,h,len(sizes))
    rows.append(sheet)

colors = [
    ("ffff89","ffcc16","ff6909","692017"),
    ("ffacd9","ff3585","c0007c","530c44"),
    ("ead9ff","b18aff","7336cc","33184f"),
    ("dfff87","72f447","00af68","104536"),
    ("b2faff","46caff","245ef2","162d63"),
]
chars = "0123456789+-"
metrics = {}
src = source("digits")
demo = Image.new("RGBA",(1024,180))
for label,w,h in [("l",30,36),("s",20,24)]:
    sheet = Image.new("RGBA",(12*w,5*h))
    metrics[label] = {}
    for i,ch in enumerate(chars):
        col,row = i%4,i//4
        xs,ys = [0,332,620,928,1254],[150,513,896,1254]
        tile = src.crop((xs[col],ys[row],xs[col+1],ys[row+1]))
        gray = Image.new("L",tile.size,255)
        gray.paste(tile.convert("L"),mask=tile.getchannel("A"))
        # 從深色輪廓外側填滿背景，避免原圖白邊雜點。
        mask = gray.point(lambda v: 255 if v<78 else 0)
        ImageDraw.floodfill(mask,(0,0),125)
        mask = mask.point(lambda v: 0 if v==125 else 255)
        box = mask.getbbox()
        gw = round((w-4)*[1,.86,.96,.96,1,.95,1,.96,.98,.98,.95,.95][i])
        gh = round((h-4)*([1]*10+[.83,.39])[i])
        left,top = (w-gw)//2,(h-gh)//2
        face = gray.crop(box).resize((gw,gh),N)
        shape = Image.new("L",(w,h))
        shape.paste(mask.crop(box).resize((gw,gh),N),(left,top))
        inner = shape.filter(ImageFilter.MinFilter(3))
        rim = shape.filter(ImageFilter.MaxFilter(3))
        a,_,b,_ = rim.getbbox()
        metrics[label][ch] = dict(left=a,width=b-a)
        for j,palette in enumerate(colors):
            tile = Image.new("RGBA",(w,h))
            tile.paste("white",(0,0,w,h),rim)
            light,mid,deep,ink = [bytes.fromhex(c) for c in palette]
            for y in range(gh):
                t = y*2/(gh-1)
                lo,hi,f = (light,mid,t) if t<1 else (mid,deep,t-1)
                fill = tuple(round(u+(v-u)*f) for u,v in zip(lo,hi))
                for x in range(gw):
                    p = x+left,y+top
                    if shape.getpixel(p):
                        v = face.getpixel((x,y))
                        rgb = tuple(ink) if v<99 or not inner.getpixel(p) else (255,255,255) if v>232 else fill
                        tile.putpixel(p,(*rgb,255))
            sheet.paste(tile,(i*w,j*h))
    save("digits-"+label,sheet,w,h,12,5)
    for j in range(5):
        x = 8 if label=="l" else 535
        for ch in "1234567890 +58 -306":
            if ch==" ":
                x += 14
                continue
            m = metrics[label][ch]
            start = chars.index(ch)*w+m["left"]
            demo.alpha_composite(sheet.crop((start,j*h,start+m["width"],j*h+h)),(x,j*36+(36-h)//2))
            x += m["width"]-1
(OUT/"digits.json").write_text(json.dumps(metrics,indent=2),encoding="utf8")
rows.append(demo)

if "--preview" in sys.argv:
    hero = Image.open(ART/"hero-m.png").convert("RGBA").crop((0,0,48,72))
    wolf = Image.open(ART.parents[2]/"img/monsters/wolf.png").convert("RGBA")
    canvas = Image.new("RGB",(1120,2*sum(max(72,r.height) for r in rows)))
    y = 0
    for row in rows:
        height = max(72,row.height)
        for bg in ("#80b65c","#192239"):
            canvas.paste(bg,(0,y,1120,y+height))
            for obj,x in [(hero,0),(wolf,48),(row,96)]:
                canvas.paste(obj,(x,y+height-obj.height),obj)
            y += height
    canvas.resize((2240,y*2),N).save(OUT/"preview.png")



