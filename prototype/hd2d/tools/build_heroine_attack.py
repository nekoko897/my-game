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
fix=parts('fix')
rows={}
for j,n,z,dx in [(0,'front',.435,[1,3,0,-3,-2]),(1,'left',.445,[1,5,0,-5,-3]),(3,'back',.486,[1,-1,2,4,3])]:
    base=cell(walk,j,16)
    row=[]
    for i,b in enumerate(parts(n)):
        scale=z
        if i==1 and j!=1:b,scale=fix[j//3],.204
        if j==1 and i>=3:b,scale=parts("side")[i-3],.201
        b=b.resize(tuple(round(v*scale) for v in b.size),Image.Resampling.BICUBIC)
        a=Image.new('RGBA',(144,216))
        x=round(head(base)[0]+dx[i]-head(b)[0])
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
    return np.array([p[m&(t>220),:3].mean(0) for m in masks])
def lab(a):
    return cv2.cvtColor(np.float32(a[None]/255),cv2.COLOR_RGB2LAB)[0]
# 以顏色距離連續混合校色量，同一原圖共用參數，不依空間切區。
for group in [[(0,i) for i in (0,2,3,4)],[(3,i) for i in (0,2,3,4)],[(1,i) for i in range(3)],[(0,1),(3,1)],[(1,3),(1,4)]]:
    target=np.array([colors(rows[j][5]) for j,i in group])
    raw=np.stack([np.array(rows[j][i]) for j,i in group])
    rgb=raw[:,:,:,:3].astype(float)
    weights=np.exp(-np.sum(((rgb[:,:,:,None,:]-[[150,165,155],[66,49,66],[236,190,163]])/65)**2,axis=-1))
    weights/=weights.sum(-1,keepdims=True)+.12
    shift=np.zeros((3,3))
    best=1e6
    for step in range(10):
        arr=raw.copy()
        arr[:,:,:,:3]=np.clip(np.round(rgb+weights@shift),0,255)
        frames=[Image.fromarray(p) for p in arr]
        vals=np.array([colors(f) for f in frames])
        err=max(np.linalg.norm(lab(v)-lab(t),axis=1).max() for v,t in zip(vals,target))
        if err<best:
            best=err
            for (j,i),f in zip(group,frames):rows[j][i]=f
        shift+=.75*np.average(target-vals,axis=0,weights=[1.25,1] if len(group)==2 else None)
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
[[ (57,142),(60,116),(54,114),(44,105),(45,107),(38,146)],
 [(66,122),(98,136),(26,114),(8,103),(30,89),(92,146)],None,
 [(120,147),(94,124),(126,95),(135,71),(129,85),(110,145)]],
[[(56,141),(54,132),(49,115),(43,111),(44,116),(41,153)],
 [(84,140),(109,130),(31,123),(13,114),(19,117),(96,163)],None,
 [(98,153),(108,123),(118,102),(130,85),(126,94),(103,150)]]]
mh=[[73,75,72,69,70,72],[74,77,72,67,69,72],[70,67,72,77,75,72],[72.5,70.5,73.5,75.5,74.5,71.5]]
my=[[72,75,73,72,72,67]]*3+[[72,74,70,67,69,67]]
report=['座標從零起算。掌心由放大圖判讀，側掌、握拳、遮擋與站姿均估算。男頭心沿用量測.txt，女頭心取頂下40列外框中點與頂下54。頭寬同列排除遠端伸掌。','色差為與同性同向站立比較，衣綠、髮紫、膚色取樣平均 RGB 轉 Lab 的 ΔE76。各格列衣髮膚，距離為歐氏。','對照圖每組為女站、女攻、男攻。預覽上排原地，下排移動。']
out=Image.open(D/'heroine25-m-attack.webp').convert('RGBA')
worst=[]
def moving(j,i,k):
    a=rows[j][i].copy()
    a.paste(cell(walk,j,k).crop((0,168,144,216)),(0,168))
    return a
for j,d in enumerate('下左右上'):
    assert cell(out,j,5).tobytes()==cell(walk,j,16).tobytes()
    for p in palm:p[2]=[(143-x,y) for x,y in p[1]]
    for i,a in enumerate(rows[j]):
        l,t,r,b=a.getbbox()
        assert l>0 and t>0 and r<144 and b==213
        x,y,w=head(a)
        dh=np.linalg.norm(np.array([x,y])-head(rows[j][5])[:2]-[mh[j][i]-mh[j][5],my[j][i]-67])
        dp=np.linalg.norm(np.subtract(palm[0][j][i],palm[1][j][i]))
        report.append(f'{d}{i+1} 掌距{dp:.1f} 頭位移差{dh:.1f}')
        for u,f in enumerate([a,cell(male,j,i)]):
            if u:x,y,w=mh[j][i],my[j][i],head(f)[2]
            de=np.linalg.norm(lab(colors(f))-lab(colors(cell(male,j,5) if u else rows[j][5])),axis=1)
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
report.append('側向第4格頭偏後、4與5頭較小，第5格掌高。背面第4格掌高。換腿有裙襬截斷與褶線不連續，建議接入前調整。')
(D/'attack-measure.txt').write_text('\n'.join(report),encoding='utf8')
frames=[]
for k,i in enumerate([5,5,0,1,1,2,3,3,4,5,5,0,1,2,3,4]):
    f=Image.new('RGB',(576,432),'#777987')
    for j in range(4):
        for h,a in enumerate([rows[j][i],moving(j,i,k)]):
            f.paste(a,(144*j,216*h),a)
    frames.append(f)
frames[0].save(D/'preview-attack.webp',save_all=True,append_images=frames[1:],duration=95,loop=0,lossless=True)



