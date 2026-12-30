from pathlib import Path
import numpy as np
import cv2 as cv
from PIL import Image

D = Path(__file__).resolve().parents[1]/'art/concept/heroine-25d'
def resize(im,size):
    return im.convert('RGBa').resize(size,Image.Resampling.LANCZOS).convert('RGBA')

def cut(name,i):
    im=Image.open(D/('walk-left-'+name+'.png'))
    x,y=i%4,i//4
    a=np.array(im.crop(tuple(round(t) for t in (x*im.width/4,y*im.height/2,(x+1)*im.width/4,(y+1)*im.height/2))))
    alpha=a[:,:,3]
    _,labels,s,_=cv.connectedComponentsWithStats((alpha>65).astype('uint8'))
    keep=(s[:,4]>=5)
    keep[0]=False
    alpha[cv.dilate(keep[labels].astype('uint8'),np.ones((5,5),np.uint8))==0]=0
    alpha[alpha<24]=0
    im=Image.fromarray(a)
    return im.crop(im.getbbox())

def tone(im,ref=None,guide=False):
    a=np.array(im)
    rgb=a[:,:,:3].astype('float32')
    if ref:
        b=np.array(ref)
        for j in range(3):
            q=[1,10,25,50,75,90,99]
            rgb[:,:,j]=np.interp(rgb[:,:,j],np.percentile(rgb[:,:,j][a[:,:,3]>180],q),np.percentile(b[:,:,j][b[:,:,3]>180],q))
    a[:,:,:3]=rgb
    if not guide:
        return Image.fromarray(a)
    # 舊色階只供定位與光流計算，維持原動作

    r,g,b=cv.split(rgb)
    m=(np.indices(r.shape)[0]>im.height*.645)&(b>g-10)&(r>g-10)
    w=(m*np.clip((g-120)/55,0,1))[:,:,None]
    smooth=cv.bilateralFilter(cv.medianBlur(rgb,5),15,43,5)
    a[:,:,:3]=np.clip(rgb*(1-w)+(smooth*.72+np.array([255,252,250])*.28)*w,0,255)
    return Image.fromarray(a)

def fit(im,h):
    return resize(im,(round(im.width*h/im.height),h))

keys=[cut('attempt1' if i==6 else 'src',i) for i in range(8)]
guides=[fit(tone(k,keys[2] if i==6 else None,True),420) for i,k in enumerate(keys)]
keys=[fit(tone(k,keys[2] if i==6 else None),420) for i,k in enumerate(keys)]
from build_hero_a import flow,warp

Y,X=np.indices((450,400))
grid=np.dstack((X,Y))
def align(k):
    a=np.zeros((450,400,4),np.uint8)
    a[12:432,60:60+k.width]=np.asarray(k)
    return a

base=align(keys[0])
def register(k):
    a=align(k)
    match=cv.matchTemplate(a[:180,:,:3],base[27:152,120:235,:3],cv.TM_CCOEFF_NORMED)
    x,y=cv.minMaxLoc(match)[3]
    return warp(a,grid+[x-120,y-27])

def halfway(a,f):

    return warp(a,grid-.5*warp(f,grid-.5*f))

poses=list(map(register,keys))
motion=list(map(register,guides))
frames=[]
for i,a in enumerate(poses):
    frames.append(a)
    if i==3:
        mid=halfway(a,flow(motion[3],motion[4]))
    elif i==4:
        # 靴尖隨步幅向前，保持靴跟原形
        f=flow(motion[5],motion[4])
        d=.5*warp(f,grid-.5*f)
        t=np.clip((Y-320)/65,0,1)[:,:,None]
        boot=np.dstack((-20+24*np.clip((X-166)/40,0,1),np.clip((146-X)*.25,0,10)))
        mid=warp(poses[5],grid-d*(1-t)-boot*t)
    else:
        mid=register(fit(tone(cut('mid-src',i),guides[2]),420))
    frames.append(mid)

hero=Image.open(D.parents[1]/'hero25-m.webp').convert('RGBA')
bg='#5c7464'
check=Image.new('RGB',(9*432,2*648),bg)
small=[]
large=[]
strip=Image.new('RGBA',(192*16,288))
game=Image.new('RGBA',(144*16,216))
line=np.interp(X,[0,127,150,196,227,240,255,400],[141,141,167,169,157,122,131,131])
w=np.clip((line-Y+5)/10,0,1)[:,:,None]
ink=[32,29,34]

def render(im,z,h):
    # 依最終像素密度重建輪廓，僅保留一像素的覆蓋率過渡
    n=round(72*z)
    body=fit(im,round(h*z))
    out=Image.new('RGBA',(2*n,3*n))
    out.paste(body,(n-round(203*body.width/400),round(7*z)))
    a=np.array(out)
    alpha=a[:,:,3]/255.
    mask=np.uint8(alpha>=.45)
    dist=cv.distanceTransform(1-mask,cv.DIST_L2,cv.DIST_MASK_PRECISE)
    edge=cv.GaussianBlur(dist,(3,3),.65)
    a[:,:,:3]=np.round(ink+(a[:,:,:3]-np.float32(ink))*np.clip((alpha-.45)*2,0,1)[:,:,None])
    a[:,:,3]=np.round(255*np.clip(1.32*z+1-edge,0,1))
    return Image.fromarray(np.roll(a,round(213*z)-Image.fromarray(a).getbbox()[3],axis=0))

def cloth(a):
    r,g,b,m=cv.split(a.astype('f'))
    y=np.indices(g.shape)[0]/len(g)
    return (m>230)&(y>.42)&(y<.76)&(g>r+2)&(g>b-4)&(g>65)&(g<220)

def regions(seed, minimum):
    disk=lambda n: cv.getStructuringElement(cv.MORPH_ELLIPSE,(n,n))
    m=cv.morphologyEx(np.uint8(seed),cv.MORPH_OPEN,disk(3))
    m=cv.morphologyEx(m,cv.MORPH_CLOSE,disk(7))
    _,labels,stats,_=cv.connectedComponentsWithStats(m)
    keep=stats[:,4]>=minimum
    keep[0]=False
    m=np.uint8(keep[labels])
    holes=m.copy()
    cv.floodFill(holes,None,(0,0),1)
    return cv.GaussianBlur(np.float32(m | (1-holes)),(0,0),1.6)

def balance(a,i):
    rgb=a[:,:,:3].astype('f')
    if i==14:
        # 沿玉墜旁滾邊上下兩端的切面內插
        for y in range(236,292):
            t=(y-236)/56
            x=np.arange(195,250)
            u=x-204-21*t
            f=np.clip((9-abs(u))/3,0,1)*min(1,t*8,(1-t)*8)
            for c in range(3):
                v=rgb[:,:,c]
                patch=(1-t)*np.interp(u+204,X[0],v[236])+t*np.interp(u+225,X[0],v[292])
                v[y,x]+=f*(patch-v[y,x])
    r,g,b=cv.split(cv.GaussianBlur(rgb,(3,3),.7))
    opaque=a[:,:,3]>230
    skirt=regions(opaque&(Y>224)&(g>114)&(b>=g)&(r>=g-4)&(b>r-6),190)
    robe=regions(opaque&(Y>139)&(Y<375)&(g>r+2)&(g>b-4)&(g>53),45)
    robe*=np.clip((Y-139)/22,0,1)*np.clip((375-Y)/20,0,1)
    smooth=cv.bilateralFilter(rgb,9,29,3)
    rgb+=(smooth-rgb)*robe[:,:,None]
    clean=cv.bilateralFilter(cv.medianBlur(rgb,5),13,42,5)
    strength=skirt*(1-robe)*np.clip((g-120)/55,0,1)
    rgb+=((clean*.72+[71.4,70.56,70])-rgb)*strength[:,:,None]
    delta=np.array([137,150,142])-rgb[cloth(a)].mean(0)
    return rgb,robe[:,:,None],delta
src=Image.open(D/'walk-left-fix-src.png')
for i,l,r in [(5,0,800),(11,800,1400),(12,1400,src.width)]:
    k=src.crop((l,0,r,src.height))
    k.putalpha(k.getchannel('A').point(lambda x:x if x>=24 else 0))
    frames[i]=register(fit(k.crop(k.getbbox()),420))
    # 依相鄰格調整擺臂、髮尾及鞋底高度
    arm=np.clip((Y-175)/60,0,1)*np.clip((340-Y)/60,0,1)
    spread=np.clip((Y-160)/100,0,1)*np.clip((406-Y)/50,0,1)
    dx=spread*np.clip((X-210)*.2,-14,24)
    dx+=arm*np.clip((274-X)/65,0,1)*np.clip((X-65)/55,0,1)*(34 if i!=12 else -10)
    dy=-np.clip(1-abs(Y-363)/70,0,1)*(11 if i==5 else 10 if i==11 else 4)
    if i in (5,12):
        dy-=np.clip(1-abs(Y-355)/55,0,1)*np.interp(X,[123,165,235,265],[10,0,0,13 if i==5 else 0])
    if i==12:
        dy+=np.clip((Y-372)/42,0,1)*np.interp(X,[192,197],[-8,23])
    frames[i]=warp(frames[i],grid-np.dstack((dx,dy)))
for i,a in enumerate(frames):
    shift=[-2,1,-1,-1,4,0,-6,-5,-6,7,1,0,0,-3,-1,1][i]
    if shift:
        a=warp(a,grid-np.dstack((X*0,shift*2.12*(np.clip((X-170)/32,0,1) if i==12 else 1)*np.clip(1-abs(Y-367)/54,0,1))))
    rgb,area,delta=balance(a,i)
    a=a.copy()
    im=Image.fromarray(np.round(base*w+a*(1-w)).astype("uint8"))
    _,top,_,bottom=im.getchannel('A').point(lambda t:255 if t>=115 else 0).getbbox()
    im=im.crop((0,top,400,bottom))
    h=196+[0,0,1,1,2,2,1,1][i%8]
    best=float("inf")
    for _ in range(10):
        a[:,:,:3]=np.clip(np.rint(rgb+area*delta),0,255)
        merged=np.round(base*w+a*(1-w)).astype("uint8")
        trial=Image.fromarray(merged).crop((0,top,400,bottom))
        sample=np.asarray(render(trial,1,h))
        error=[135,148,141]-sample[cloth(sample),:3].mean(0)
        if abs(error).max()<best:
            best=abs(error).max()
            im=trial
        if best<.35:
            break
        delta+=error*1.2
    if i==9:
        # 沿原裙褶下緣在靴筒暗處羽化，保留白裙與淡紫內裡
        patch=np.array(im)
        x,y=X[top:bottom],Y[top:bottom]
        hem=np.interp(x,[164,190,196,204,212,218,223,229,235],
                        [382,381,380,378,376,376,380,381,381])
        mix=(np.clip((y-hem)/2,0,1)*(x>163)*(x<237))[...,None]
        donor=frames[10][top:bottom].copy()
        donor[x<182]=0
        patch=np.rint(patch*(1-mix)+donor*mix).astype('uint8')
        im=Image.fromarray(patch)
    if i in (9,10):
        # 從第五格取圓玉，保留袖口遮擋
        u,v=X-(187 if i==9 else 184),Y-(284 if i==9 else 283)
        jade=(u*u+v*v<=144)&(v>-.47*u-7)

        # 裁切後的座標還原
        patch=np.array(im)
        patch[jade[top:bottom],:3]=frames[4][v[jade]+265,u[jade]+189,:3]
        im=Image.fromarray(patch)
    if i in (1,12):
        patch=np.array(im)
        r,g,b,m=cv.split(patch.astype('f'))
        x,y=X[top:bottom],Y[top:bottom]
        zone=((y>213)&(y<249)&(x>153)&(x<216))|((y>=249)&(y<334)&(abs(x-192-(y-249)*.37)<21))
        mask=zone&(g>r+3)&(b>g-12)&(g<115)&(m>220)
        patch[mask,:3]=np.clip(patch[mask,:3]+[7,10,10],0,255)
        im=Image.fromarray(patch)
    internal=render(im,4/3,h)
    g=render(im,1,h)
    big=render(im,3,h)
    print(i+1,g.getbbox())
    strip.paste(internal,(192*i,0))
    game.paste(g,(144*i,0))
    male=hero.crop((144*i,216,144*i+144,432))
    for f,lst,z in [(g,small,1),(big,large,3)]:
        panel=Image.new('RGB',(288*z,216*z),bg)
        m=resize(male,f.size)
        panel.paste(m,(0,0),m)
        panel.paste(f,(144*z,0),f)
        lst.append(panel)
    check.paste(large[-1].crop((432,0,864,648)),(432*(i%8),648*(i//8)))
for j,p in enumerate([Image.open(D/'style-a.png'),hero.crop((0,216,144,432))]):
    p=fit(p.crop(p.getbbox()),590)
    check.paste(p,(3672-p.width//2,648*j+29),p)
strip.save(D/'walk-left.png')
# 保留舊圖集全透明處的隱藏色，避免編碼器跨格改色
target=D/'walk-left-game.webp'
if target.exists():
    old=np.array(Image.open(target))
    pixels=np.array(game)
    clear=(old[:,:,3]==0)&(pixels[:,:,3]==0)
    pixels[clear]=old[clear]
    game=Image.fromarray(pixels)
game.save(target,lossless=True,exact=True)
check.save(D/'check.png')
for panels,suffix in [(small,''),(large,'-3x')]:
    panels[0].save(D/f'compare-walk{suffix}.webp',save_all=True,append_images=panels[1:],duration=31,loop=0,lossless=True)

rows=[]
for i in range(16):
    g=game.crop((144*i,0,144*i+144,216))
    a=np.asarray(g)
    r,v,b,m=cv.split(a.astype('f'))
    white=(r>155)&(b>165)&(abs(r-v)<17)&(m>235)
    skirt=cv.morphologyEx(np.uint8(white),cv.MORPH_OPEN,np.ones((4,4),np.uint8))
    hem=np.where(skirt[145:198,44:102])[0].max()+144
    light=cv.cvtColor(a,cv.COLOR_RGBA2GRAY)[cloth(a)].mean()
    assert g.getbbox()[3]==213
    rows.append((light,g.getbbox()[1],hem,a[cloth(a),:3].mean(0)))

report=D/'walk-prompts.txt'
header=report.read_text(encoding='utf-8-sig').split('格號 亮度')[0]
lines=['格號 亮度 亮度差 頭頂Y 裙底Y 外袍平均RGB 下一格減本格RGB']
for i,(l,t,h,color) in enumerate(rows):
    nxt=rows[(i+1)%16]
    lines.append(f'{i+1:02} {l:.1f} {nxt[0]-l:+.1f} {t} {h} '+
                 ' '.join(f'{v:.2f}' for v in color)+'  '+
                 ' '.join(f'{v:+.2f}' for v in nxt[3]-color))
report.write_text(header+'\n'.join(lines)+'\n',encoding='utf-8')
sheet=Image.new('RGB',(3500,2875),bg)
for i,panel in enumerate(large+[check.crop((3024,0,3888,648))]):
    crop=panel.crop((482,370,832,600))
    sheet.paste(crop.resize((875,575)),(875*(i%4),575*(i//4)))
sheet.save(D/'check-hem.png')
order=Image.new('RGB',(432*6,1296),bg)
for row,seq in enumerate([range(3,8),range(9,15)]):
    for col,i in enumerate(seq):
        order.paste(large[i].crop((432,0,864,648)),(432*col,648*row))
order.save(D/'check-order.png')

# 左右各取下襬外側四分之一，避免將靴底列入量測
edges=[]
for i in range(16):
    a=np.array(game)[:,144*i:144*i+144]
    y,x=np.where(a[146:180,:,3]>200)
    l,r=x.min(),x.max()
    q=(r-l)//4
    fabric=cv.morphologyEx(np.uint8((a[:,:,3]>200)&(a[:,:,1]>112)),cv.MORPH_OPEN,np.ones((4,4),np.uint8))
    edges.append([np.where(fabric[146:194,u:v])[0].max()+146 for u,v in [(l,l+q),(r-q,r+1)]])
    edges[-1].insert(1,rows[i][2])
lines=['','內建 imagegen 第一次','橫圖透明背景，僅一列三個等高完整人物分開不接觸，無字無陰影。圖一女角是唯一造型與畫風標準，逐筆忠實維持雙髻珠穗、臉、比例、髮尾、雲紋、灰綠袍深綠內襟、圓玉下一條流蘇、白裙高度及粗深色外框。圖二僅參考三組靴子位置，禁止玉冠男性臉握拳。左向走路補間，三個都是小步，五指分明。第一人介於圖一第一二人之間，畫面右袖斜向左，手在圓玉正前方，遠手往後隱在軀幹後面，左靴踩地右靴低低抬起往前帶。第二人從圖一第三人收手，右袖斜向左手指在圓玉略左，遠手在背後幾乎遮住，左靴支撐右靴往前帶。第三人雙臂自然垂在身側如圖一第一人，雙腳交錯右靴支撐左靴剛離地。三人白裙乾淨波浪平順垂下到靴子一半、左右衣角不翻起，頭髮不要外甩。','第二次追加','重畫三個姿勢，最重要：絕對不能踢腿不能看見鞋底。第一二人腳完全照圖一最左人物的小步站姿，兩靴靠近，左邊鞋底水平貼地。第三人反過來，畫面右靴平踩地面，畫面左靴在空中，像圖二第三個。前兩人的手只略向前移到肚臍，手指斜向下。',
       '採第二張，調整擺臂、裙邊及支撐腳。第 6、12 格遠手被遮住，第 13 格右靴角度仍偏斜。最弱第 6 格轉第 7 格步幅仍快。',
       '格號 左外緣 白裙 右外緣 與前格差（左右取外側四分之一亮布最低點，含衣角）']
for i,e in enumerate(edges):
    lines.append(f'{i+1:02} '+' '.join(map(str,e))+'  '+' '.join(f'{v:+}' for v in np.subtract(e,edges[i-1])))
with report.open('a',encoding='utf8') as out:
    out.write('\n'.join(lines)+'\n')
