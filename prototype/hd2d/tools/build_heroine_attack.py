"""以完整人物等比縮放，重建攻擊圖與離線檢查。"""
from pathlib import Path
import numpy as np
import cv2
from PIL import Image, ImageOps
D=Path(__file__).resolve().parents[1]/'art/concept/heroine-25d'
walk=Image.open(D/'heroine25-m.webp').convert('RGBA')
male=Image.open(D/'../../hero25-m-attack.webp').convert('RGBA')
def cell(a,j,i):
    return a.crop((144*i,216*j,144*i+144,216*j+216))
def parts(n):
    a=np.array(Image.open(D/f'attack-{n}-src.png').convert('RGBA'))
    _,labels,stats,_=cv2.connectedComponentsWithStats((a[:,:,3]>80).astype('uint8'))
    out=[]
    for k in sorted(range(1,len(stats)),key=lambda k:(stats[k,1]//500,stats[k,0])):
        x,y,w,h,s=stats[k]
        if s<5000:continue
        b=a[y:y+h,x:x+w].copy()
        b[labels[y:y+h,x:x+w]!=k]=0
        out.append(Image.fromarray(b))
    return out
def head(a):
    t=a.getbbox()[1]
    x=np.where(np.array(a)[t+40,:,3]>127)[0]
    if x[-1]-x[0]>95:x=x[x<x[0]+90]

    return ((x[0]+x[-1]+1)/2,t+54,len(range(x[0],x[-1]+1)))
def hair_width(a):
    # 只量頭頂下 60 列，避開背面伸掌。
    t=a.getbbox()[1]
    _,labels,stats,_=cv2.connectedComponentsWithStats((np.asarray(a)[t:t+60,:,3]>127).astype(np.uint8))
    mask=labels==(1+stats[1:,4].argmax())
    return max(int(np.ptp(np.flatnonzero(r)))+1 for r in mask if r.any())

# 原稿尺度沿袖緣補布，斜褶與髮下陰影接續原袖。
def sleeve(b):
    a=np.array(b)
    patch=a[160:220,140:210,:3]
    y,x=np.indices(patch.shape[:2])
    m=np.zeros(x.shape,np.uint8)
    cv2.fillPoly(m,[np.array([(24,33),(28,28),(33,31),(36,25),(40,23),(44,23),(52,26),(59,31),(64,37),(60,49),(56,55),(49,52),(43,45),(41,39),(31,44),(23,51)])],255)
    w=cv2.GaussianBlur(m,(5,5),.85)[...,None]/255
    light=24*np.exp(-((y-34)/7)**2)-.11*(x-46)**2-39*np.exp(-((y+.63*x-56)/2.1)**2)
    cloth=np.clip(light[...,None]+[152,164,158],38,219)
    patch[:]=patch*(1-w)+cloth*w
    return Image.fromarray(a)

rows={}
for j,n,z,dx in [(0,'front',.435,[1,3,0,-3,-2]),(1,'left',.445,[1,5,0,-3,2]),(3,'back',.486,[1,-1,2,4,3])]:
    base=cell(walk,j,16)
    row=[]
    poses=parts(n)
    order={0:[1,3,5,4,5],1:[1,2,3,3,3],3:[1,2,3,4,5]}[j]
    for i,num in enumerate(order):
        b=poses[num-1]
        if j==3 and i==1:b=sleeve(b)
        b=b.resize(tuple(round(v*z) for v in b.size),Image.Resampling.BICUBIC)
        a=Image.new('RGBA',(144,216))
        x=round(head(base)[0]+dx[i]-head(b)[0])
        if j==1 and i>=3:x=row[2].getbbox()[0]+dx[i]
        x=max(1,min(x,143-b.width))
        a.paste(b,(x,213-b.height))
        row.append(a)
    rows[j]=row+[base]
    print(n,[head(a) for a in rows[j]])
def colors(a):
    p=np.asarray(a).astype(float)
    r,g,b,t=p.transpose(2,0,1)
    y=np.indices(r.shape)[0]
    masks=[(g>r+4)&(g>b)&(g>80)&(y>90),(b>g+5)&(r>g)&(g<105)&(y<100),(r>180)&(r>g+14)&(g>b+5)]
    masks.extend([(y>165)&(r>175)&(abs(r-g)<14)&(abs(g-b)<12),
                  (y>110)&(r>190)&(r>g+5)&(r<g+26)&(g>b+6)&(g<b+26)])
    return np.array([p[m&(t>220),:3].mean(0) for m in masks])
def lab(a):
    return cv2.cvtColor(np.float32(a[None]/255),cv2.COLOR_RGB2LAB)[0]
# 以顏色距離連續混合校色量，同一原圖共用參數，不依空間切區。
for j in rows:
    group=[(j,i) for i in range(5)]
    target=np.array([colors(rows[j][5]) for j,i in group])
    raw=np.stack([np.array(rows[j][i]) for j,i in group])
    rgb=raw[:,:,:,:3].astype(float)
    weights=np.exp(-np.sum(((rgb[:,:,:,None,:]-[[150,165,155],[66,49,66],[236,183,151],[224,221,223],[238,222,205]])/np.array([65,65,38,26,26])[:,None])**2,axis=-1))
    weights/=weights.sum(-1,keepdims=True)+.12
    shift=np.zeros((5,3))
    best=1e6
    for step in range(30):
        arr=raw.copy()
        arr[:,:,:,:3]=np.clip(np.round(rgb+weights@shift),0,255)
        frames=[Image.fromarray(p) for p in arr]
        vals=np.array([colors(f) for f in frames])
        err=max(np.linalg.norm(lab(v)-lab(t),axis=1).max() for v,t in zip(vals,target))
        if err<best:
            best=err
            for (j,i),f in zip(group,frames):rows[j][i]=f
        shift+=.75*np.mean(target-vals,axis=0)
# 依玉簪下緣平移站姿綠帶，沿左側深色縫線取樣。
ribbon=rows[3][5].crop((103,34,115,49))
mask=np.array(ribbon.getchannel('A'))
mask[:,0]=0
mask[:,1]//=2
mask[-1,:5]=0
mask[-2,:4]//=2
ribbon.putalpha(Image.fromarray(mask))
for i,dx in enumerate([1,-1,2,0,4]):
    rows[3][i].alpha_composite(ribbon,(100+dx,38))
rows[2]=[ImageOps.mirror(a) for a in rows[1][:5]]+[cell(walk,2,16)]
sheet=Image.new('RGBA',(864,864))
check=Image.new('RGB',(1296,1728),'#818691')
for j in range(4):
    for i,a in enumerate(rows[j]):
        sheet.paste(a,(144*i,216*j))
        for k,b in enumerate([rows[j][-1],a,cell(male,j,i)]):
            check.paste(b,(432*(i%3)+144*k,432*j+216*(i//3)),b)
sheet.save(D/'heroine25-m-attack.webp',lossless=True,exact=True)
check.resize((3888,5184),0).save(D/'check-attack.png')


palm=[
[[ (57,142),(55,114),(47,107),(44,105),(45,107),(38,146)],
 [(66,122),(98,136),(24,113),(21,113),(26,113),(92,146)],None,
 [(120,147),(109,139),(126,95),(135,71),(129,85),(110,145)]],
[[(56,141),(54,132),(49,115),(43,111),(44,116),(41,153)],
 [(84,140),(109,130),(31,123),(13,114),(19,117),(96,163)],None,
 [(98,153),(108,123),(118,102),(130,85),(126,94),(103,150)]]]
mh=[[73,75,72,69,70,72],[74,77,72,67,69,72],[70,67,72,77,75,72],[72.5,70.5,73.5,75.5,74.5,71.5]]
my=[[72,75,73,72,72,67]]*3+[[72,74,70,67,69,67]]
report=['座標從零起算。掌心由放大圖判讀，側掌、握拳、遮擋與站姿均估算。男頭心沿用量測.txt，女頭心取頂下40列外框中點與頂下54。頭寬同列排除遠端伸掌。','色差為與同性同向站立比較，衣綠、髮紫、膚色、白裙、米邊取樣平均 RGB 轉 Lab 的 ΔE76。各格列衣髮膚裙邊，距離為歐氏。','對照圖每組為女站、女攻、男攻。預覽上排原地，下排移動。']
out=Image.open(D/'heroine25-m-attack.webp').convert('RGBA')
worst=[]
def moving(j,i,k):
    a=rows[j][i].copy()
    a.paste(cell(walk,j,k).crop((0,168,144,216)),(0,168))
    return a
for j,d in enumerate('下左右上'):
    assert cell(out,j,5).tobytes()==cell(walk,j,16).tobytes()
    widths=[head(a)[2] for a in rows[j][:5]]
    hair=[hair_width(a) for a in rows[j][:5]]
    report.append(f'{d} 前五格頭寬差{np.ptp(widths)}，頭髮最寬處（頂下60列含髮飾）{hair}，差{np.ptp(hair)}。')
    print(hair)
    assert np.ptp(widths)<=2 and np.ptp(hair)<=4
    if j==1:
        assert np.ptp([head(a)[0] for a in rows[j][2:5]])<=5
        for i,dx in [(3,-3),(4,2)]:
            shifted=Image.new('RGBA',(144,216))
            shifted.paste(cell(out,j,2),(dx,0))
            assert shifted.tobytes()==cell(out,j,i).tobytes()
    for p in palm:p[2]=[(143-x,y) for x,y in p[1]]
    for i,a in enumerate(rows[j]):
        if j==2:assert cell(out,j,i).tobytes()==ImageOps.mirror(cell(out,1,i)).tobytes()
        l,t,r,b=a.getbbox()
        assert l>0 and t>0 and r<144 and b==213
        x,y,w=head(a)
        dh=np.linalg.norm(np.array([x,y])-head(rows[j][5])[:2]-[mh[j][i]-mh[j][5],my[j][i]-67])
        dp=np.linalg.norm(np.subtract(palm[0][j][i],palm[1][j][i]))
        report.append(f'{d}{i+1} 掌距{dp:.1f} 頭位移差{dh:.1f}')
        for u,f in enumerate([a,cell(male,j,i)]):
            if u:x,y,w=mh[j][i],my[j][i],head(f)[2]
            de=np.linalg.norm(lab(colors(f))-lab(colors(cell(male,j,5) if u else rows[j][5])),axis=1)
            if not u:assert de.max()<=3
            report.append(f'{"女男"[u]} 掌{palm[u][j][i]} 頭({x:g},{y}) 寬{w} 底{f.getbbox()[3]-1} 色差{de.round(1)}')
        for k in range(16):
            m=np.array(moving(j,i,k))
            def edge(y):
                xs=np.where(m[y,:,3]>127)[0]
                return np.array([xs.min(),xs.max()])
            worst.append((int(abs(edge(167)-edge(168)).max()),j,i,k))
report.append('四向各6×16組，列出各向攻擊前五格最差三組（167至168列單側輪廓落差）。')
for j,d in enumerate('下左右上'):
    report.extend([f'{d}攻{i+1}走{k+1} 差{s}px' for s,q,i,k in sorted(worst,reverse=True) if q==j and i<5][:3])
report.append('正面用原稿姿勢1、3、5、4、5，背面依序使用。側向第4格試拉會扭曲手指與袖口，改用第3格整體左移3px，第5格相對第3格右移2px。側向伸掌幅度小，背面第2格掌較低、第4格偏高。男女掌距僅供武器定位參考。換腿仍會截斷裙襬與褶線。')
(D/'attack-measure.txt').write_text('\n'.join(report),encoding='utf8')
frames=[]
for k,i in enumerate([5,5,0,1,1,2,3,3,4,5,5,0,1,2,3,4]):
    f=Image.new('RGB',(576,432),'#777987')
    for j in range(4):
        for h,a in enumerate([rows[j][i],moving(j,i,k)]):
            f.paste(a,(144*j,216*h),a)
    frames.append(f)
frames[0].save(D/'preview-attack.webp',save_all=True,append_images=frames[1:],duration=95,loop=0,lossless=True)



