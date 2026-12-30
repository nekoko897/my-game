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

def tone(im,ref=None):
    a=np.array(im)
    rgb=a[:,:,:3].astype('float32')
    if ref:
        b=np.array(ref)
        for j in range(3):
            q=[1,10,25,50,75,90,99]
            rgb[:,:,j]=np.interp(rgb[:,:,j],np.percentile(rgb[:,:,j][a[:,:,3]>180],q),np.percentile(b[:,:,j][b[:,:,3]>180],q))
    # 僅在淺色裙料內消除斑點，保留深色摺線
    r,g,b=cv.split(rgb)
    m=(np.indices(r.shape)[0]>im.height*.645)&(b>g-4)&(r>g-3)
    w=(m*np.clip((g-120)/55,0,1))[:,:,None]
    smooth=cv.bilateralFilter(rgb,15,38,5)
    a[:,:,:3]=np.clip(rgb*(1-w)+(smooth*.72+np.array([255,252,250])*.28)*w,0,255)
    return Image.fromarray(a)

def fit(im,h):
    return resize(im,(round(im.width*h/im.height),h))

keys=[cut('attempt1' if i==6 else 'src',i) for i in range(8)]
keys=[fit(tone(k,keys[2] if i==6 else None),420) for i,k in enumerate(keys)]
sheet=Image.new('RGBA',(1440,896))
for i,k in enumerate(keys):
    print(k.size,k.crop((0,0,k.width,110)).getbbox())
    sheet.paste(k,(360*(i%4)+180-k.width//2,448*(i//4)+14))
sheet.save(D/'walk-left-keys.png')

def align(k):
    a=np.zeros((430,400,4),np.uint8)
    a[5:425,60:60+k.width]=np.asarray(k)
    return a

base=align(keys[0])
hero=Image.open(D.parents[1]/'hero25-m.webp').convert('RGBA')
bg='#5c7464'
check=Image.new('RGB',(4*800,2*460),bg)
style=Image.open(D/'style-a.png')
small=[]
large=[]
strip=Image.new('RGBA',(192*8,288))
game=Image.new('RGBA',(144*8,216))
for i,k in enumerate(keys):
    a=align(k)
    match=cv.matchTemplate(a[:170,:,:3],base[20:145,120:235,:3],cv.TM_CCOEFF_NORMED)
    x,y=cv.minMaxLoc(match)[3]
    dx,dy=x-120,y-20
    print(i+1,dx,dy)
    # 耳背內收，讓披髮沿原本的輪廓垂下
    Y,X=np.indices(a.shape[:2])
    line=np.interp(X-dx,[0,127,150,196,227,240,255,400],[129,129,155,157,145,110,119,119])
    w=np.clip((line+5+dy-Y+6)/12,0,1)[:,:,None]
    head=cv.warpAffine(base,np.float32([[1,0,dx],[0,1,dy]]),(400,430))
    a=np.round(head*w+a*(1-w)).astype('uint8')
    # 僅在透明側補墨
    im=Image.fromarray(a)
    ink=Image.new('RGBA',im.size,'#291e30')
    ink.putalpha(Image.fromarray(cv.dilate(a[:,:,3],cv.getStructuringElement(cv.MORPH_ELLIPSE,(7,7)))))
    ink.alpha_composite(im)
    im=ink.crop((0,ink.getbbox()[1],400,ink.getbbox()[3]))
    def frame(n,bottom):
        out=Image.new('RGBA',(n*2,n*3))
        body=fit(im,round((196+[0,1,2,1,0,1,2,1][i])*n/72))
        out.paste(body,(n-round((203+dx)*body.width/400),0))
        return Image.fromarray(np.roll(np.array(out),bottom-out.getbbox()[3],axis=0))
    internal=frame(96,282)
    g=resize(internal,(144,216))
    g=Image.fromarray(np.roll(np.array(g),213-g.getbbox()[3],axis=0))
    print(g.getbbox())
    strip.paste(internal,(192*i,0))
    game.paste(g,(144*i,0))
    male=hero.crop((288*i,216,288*i+144,432))
    for f,lst,z in [(g,small,1),(frame(216,639),large,3)]:
        panel=Image.new('RGB',(288*z,216*z),bg)
        m=resize(male,f.size)
        panel.paste(m,(0,0),m)
        panel.paste(f,(144*z,0),f)
        lst.append(panel)
    for j,pic in enumerate([style,male,im]):
        p=fit(pic.crop(pic.getbbox()),420)
        check.paste(p,(800*(i%4)+[100,322,634][j]-p.width//2,460*(i//4)+20),p)
strip.save(D/'walk-left.png')
game.save(D/'walk-left-game.webp',lossless=True)
check.save(D/'check.png')
for frames,suffix in [(small,''),(large,'-3x')]:
    frames[0].save(D/f'compare-walk{suffix}.webp',save_all=True,append_images=frames[1:],duration=62,loop=0,lossless=True)


