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
for i,a in enumerate(frames):
    shift=[-2,1,-1,-1,4,4,-6,-5,-6,7,1,5,9,-3,-1,1][i]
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
game.save(D/'walk-left-game.webp',lossless=True)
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
lines.extend(['最弱為第 10 格前靴從跨步轉踩平仍偏快，第 11 格遠手指線較擠。逐格看圖，未實時播放。',
              '本次生圖 0 次。保留舊光流定位，白裙連通區羽化清斑，青綠布料保邊平滑並依遊戲尺寸調色，第 15 格局部修復滾邊。',
              '下襬檢查圖由左至右、由上至下為第 1 至 16 格，最後一列為定稿。'])
report.write_text(header+'\n'.join(lines)+'\n',encoding='utf-8')
sheet=Image.new('RGB',(3500,2875),bg)
for i,panel in enumerate(large+[check.crop((3024,0,3888,648))]):
    crop=panel.crop((482,370,832,600))
    sheet.paste(crop.resize((875,575)),(875*(i%4),575*(i//4)))
sheet.save(D/'check-hem.png')
