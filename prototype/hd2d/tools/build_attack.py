"""雲逸掌擊與白虎樣品。使用 Pillow、NumPy、OpenCV。"""
from pathlib import Path
import cv2
import numpy as np
from PIL import Image, ImageOps
from build_hero_a import head

art = Path(__file__).resolve().parents[1]/'art'
src = art/'concept/attack'
atlas = Image.open(art/'hero25-m.webp').convert('RGBA')
sheet = Image.new('RGBA',(864,864))
bg = (50,64,80)
preview = Image.new('RGB',(1008,1120),bg)
movie = [Image.new('RGB',(576,216),bg) for _ in range(8)]
Y,X = np.indices((216,144),dtype=float)


def cut(name,n):
    a = np.array(Image.open(src/(name+'.png')))
    _,labels,s,_ = cv2.connectedComponentsWithStats(np.uint8(a[:,:,3]>=110))
    ids = sorted(range(1,len(s)),key=lambda k:-s[k,4])[:n]
    for k in sorted(ids,key=lambda k:(s[k,1]>400,s[k,0])):
        x,y,w,h,_ = s[k]
        part = a[y:y+h,x:x+w].copy()
        part[labels[y:y+h,x:x+w]!=k] = 0
        part[:,:,3][part[:,:,3]>160] = 255
        yield part,x


def idle(j):
    return atlas.crop((2304,216*j,2448,216*j+216))


# 原稿頭心、左右靴橫座標，末格直接銜接站姿
points = [
    [(294,242,351),(773,716,832),(1252,1207,1306),(294,248,351),(773,726,831)],
    [(284,215,365),(745,686,856),(1243,1154,1353),(280,193,400),(760,683,866)],
    [(299,232,381),(762,697,840),(1230,1136,1293),(296,200,365),(762,668,833)]
]


def pose(a,x,j,i,base):
    h,w = a.shape[:2]
    c,l,r = points[j][i]
    dx = [[1,3,0,-3,-2],[2,5,0,-5,-3],[1,-1,2,4,3]][j][i]
    dy = [[3,6,4,3,3],[3,6,4,3,3],[3,5,1,-2,0]][j][i]
    # 頭部平移，從腰帶到鞋底逐漸鎖定支撐腳
    cx = 72+dx
    top = 15+dy
    L = [[57,56,51,49,51],[46,43,32,29,32],[60]*5][j][i]
    R = [[85]*5,[92]*5,[88,91,99,103,99]][j][i]
    t = np.clip((Y-136)/59,0,1)
    scale = min(.426,(cx-4)/(c-x),(140-cx)/(x+w-c))
    u = (X-cx)/scale+c
    mix = np.clip((X-L-8)/(R-L-16),0,1)
    foot = (l+(X-L)/.426)*(1-mix)+(r+(X-R)/.426)*mix
    u = u*(1-t)+foot*t-x
    v = (Y-top)*(h-1)/(212-top)
    # 對正右靴鞋底
    if j<2:
        bottom = [[455,455,442,962,961],[460,459,445,958,959]][j][i]
        offset = [13,513+13][i>=3] if j==0 else [6,520][i>=3]
        v += t*np.clip((X-L)/(R-L),0,1)*(bottom-offset-h+([10,0][j]))
    rgb = a[:,:,:3].astype(float)
    red,g,b = rgb.transpose(2,0,1)
    m = (g-red>6)&(b-red>2)&(g>=b-5)&(g>100)
    m[:int(h*.39)] = False
    a[m,:3] = np.clip((g[:,:,None]+1.55*(rgb-g[:,:,None]))[m]*.85,0,255)
    a = cv2.GaussianBlur(np.array(Image.fromarray(a).convert('RGBa')),(5,5),.95)
    tile = cv2.remap(a,u.astype('f'),v.astype('f'),cv2.INTER_LINEAR)
    tile = np.array(Image.fromarray(tile,'RGBa').convert('RGBA'))
    tile[213:] = 0
    # 保留原圖額髮、臉與髮冠，避開出掌區域
    fixed = Image.new('RGBA',base.size)
    fixed.paste(base,(dx,dy))
    mask = Y < 91+dy
    if j==0:
        mask |= (Y<101+dy)&(abs(X-cx)<17)
        if i in (2,3,4):
            mask &= ~((X<cx-13)&(Y>86+dy))
    if j==1:
        mask |= (Y<108+dy)&(X>cx-32)&(X<cx+17)
    if j==2:
        mask &= ~((X>cx+34)&(Y>63+dy))
        mask |= (X<cx-30)&(Y<110+dy)
    px,py = X-cx,Y-dy
    if j==1:
        mask = py < np.interp(px,[-40,-30,-17,-9,4,15,30,52],
                              [86,94,105,107,103,96,93,86])
    if j==2:
        mask |= (py<107)&(abs(px)<25)
    original = np.array(fixed)
    mask &= (original[:,:,3]>0)|(py<80)
    tile[mask] = original[mask]
    _,labels,stats,_ = cv2.connectedComponentsWithStats(np.uint8(tile[:,:,3]>12))
    tile[labels!=1+stats[1:,4].argmax()] = 0
    return Image.fromarray(tile)


rows = []
for j,name in enumerate(['front','left','back']):
    base = idle([0,1,3][j])
    rows.append([pose(a,x,j,i,base) for i,(a,x) in enumerate(cut(name,6)) if i<5]+[base])
rows.insert(2,[ImageOps.mirror(f) for f in rows[1]])
for j,row in enumerate(rows):
    for i,f in enumerate([idle(j)]+row):
        print(j,i,f.getbbox(),head(f)[1])
        preview.paste(f,(144*i,216*j),f)
        movie[i].paste(f,(144*j,0),f)
        if i:
            sheet.paste(f,(144*(i-1),216*j))
    movie[7].paste(idle(j),(144*j,0),idle(j))
sheet.save(art/'hero25-m-attack.webp',lossless=True,method=6)
pet = Image.new('RGBA',(256,256))
pet.paste(Image.fromarray(next(cut('tiger',1))[0]).resize((248,168),Image.Resampling.LANCZOS),(4,84))
pet.save(art/'pet-whitetiger-attack.png')
for x,f in zip([248,504],[Image.open(art/'pet-whitetiger.png'),pet]):
    preview.paste(f,(x,864),f)
preview.save(src/'preview.png')
movie[0].save(src/'preview.gif',save_all=True,append_images=movie[1:],duration=70,loop=0)

file = art/'hero25-m-attack.webp'
check = Image.open(file)
assert check.size==(864,864) and file.stat().st_size<600000
report = ['格內座標從零起算，依序為站姿與第１至６格。頭心取原腳本額頭輪廓中線與冠頂下方５４像素，腳底取最後可見列。']
for j,d in enumerate('下左右上'):
    values = []
    for i in range(-1,6):
        f = idle(j) if i<0 else check.crop((144*i,216*j,144*i+144,216*j+216))
        l,t,r,b = f.getbbox()
        assert l>=2 and r<=142 and b==213
        values.append(f'({head(f)[1]:g},{t+54})')
    report.append(d+'　'+'、'.join(values)+'　腳底皆為 212')
for f in [Image.open(art/'pet-whitetiger.png'),pet]:
    assert f.size==(256,256) and f.getbbox()[3]==252
report.append('白虎站姿與攻擊腳底皆為 251。攻擊橫向伸展，等寬縮放後高度較低。')
report.append('正面第２格轉腰較弱，左右第５至６格回收較快，背面第４格髮尾與衣領交界仍可細修。')
(src/'量測.txt').write_text('\n'.join(report),encoding='utf8')
