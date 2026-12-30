"""以原稿分層合成右下走路試樣，所有座標以各格左上為原點。"""
from pathlib import Path
import json
import cv2
import numpy as np
from PIL import Image, ImageDraw

folder = Path(__file__).resolve().parents[1] / "art/concept/hero-25d/diag"
raw = np.asarray(Image.open(folder/"raw.png").convert("RGB"), dtype=np.float32)
y,x = np.indices((512,384),dtype=np.float32)

def source(i):
    rgb = raw[i//4*512:][:512,i%4*384:][:,:384].copy()
    r,g,b = rgb.transpose(2,0,1)
    key = np.clip((np.minimum(r,b)-g-23)/178,0,1)
    key[key>.83] = 1
    alpha = 1-key
    # 去除洋紅底混色，保留髮絲和靴子的冷色陰影。
    purple = np.clip((np.minimum(r,b)-g-2)/10,0,1)*np.clip((165-g)/40,0,1)
    rgb += purple[:,:,None]*(g[:,:,None].copy()+[8,0,14]-rgb)
    rgb[key>.08] = [31,24,30]
    skin = np.clip((r-g-12)/12,0,1)*np.clip((g-105)/40,0,1)
    cloth = np.clip((g-r+1)/7,0,1)*np.clip((g-70)/45,0,1)
    rgb -= skin[:,:,None]*[10,17,22]+cloth[:,:,None]*[39,35,45]
    return np.dstack((rgb*alpha[:,:,None],alpha*255))

def cut(a,points):
    mask=np.zeros(x.shape,np.float32)
    cv2.fillPoly(mask,[np.int32(points)],1)
    return a*mask[:,:,None]

def sample(a,u,v):
    return cv2.remap(a,u.astype('f'),v.astype('f'),cv2.INTER_LINEAR)

def over(a,b):
    return a+b*(1-a[:,:,3:]/255)

src=source(0)
# 後髮取自手臂前擺格，沿外袍邊緣補足被袖子遮住的區域。
hair=source(4)
edge=np.interp(y,[198,218,254,300,331,355],[174,151,150,154,143,131])
hx=np.minimum(x,edge-5+(x-edge)*.14)
back=sample(hair,hx,200+(y-200)*.85)
seam=np.interp(y,[199,212,233,254,275,315,342,374],[150,171,177,177,164,141,126,105])
body=src.copy()
region=(x<seam)&(y>=200)&(y<375)
body[region]=back[region]
body=cut(body,[(0,0),(383,0),(383,226),(242,226),(239,248),(244,291),(256,362),(320,400),(320,425),(235,425),(221,406),(207,405),(170,421),(145,422),(126,414),(0,414)])
# 近袖按肩、袖口及手指外緣描邊，回程反序使用。
paths=[
[(168,210),(181,227),(175,252),(169,266),(129,321),(113,329),(73,331),(82,301),(85,286),(109,259),(150,221)],
[(167,211),(180,228),(177,249),(143,321),(129,336),(93,335),(97,294),(126,246),(150,222)],
[(164,212),(179,232),(179,254),(169,317),(159,341),(131,342),(121,310),(133,252),(148,224)],
[(160,214),(176,227),(214,284),(218,309),(209,316),(172,319),(157,314),(150,281),(148,235)],
[(161,215),(178,228),(197,260),(220,277),(224,303),(213,313),(176,318),(161,303),(151,265),(151,228)]]
arms=[cut(source(i),p) for i,p in enumerate(paths)]
far=cut(src,[(234,221),(318,254),(320,327),(251,319),(233,289)])
boot=cut(src,[(186,418),(205,409),(224,408),(232,439),(266,475),(266,510),(193,510),(198,457)])
# 延長靴筒，讓抬腿及著地時都藏在下襬內。
boot=sample(boot,x,np.maximum(y,437))
Y,X=(np.indices((864,576),dtype='f')+.5)/4
targets=[((81,213),(63,189)),((74,209),(68,184)),((66,204),(78,188)),((59,200),(92,204)),
         ((51,196),(93,206)),((56,191),(86,202)),((70,190),(78,197)),((98,210),(71,193))]
frames,records=[],[]
cores=[]
for i,pair in enumerate(targets):
    # 支撐期保持同一高度偏移，擺動腳避開另一靴的量測線。
    pair=[(px,py+(1 if i<4 else 3)) for px,py in pair]
    bob=[1,0,-1,0][i%4]
    phase=i*np.pi/4
    v=np.interp(Y-bob,[0,14,100,123,178,216],[-25,10,198,282,423,530])
    width=np.interp(v,[0,42,167,230,330,420],[.54,.49,.49,.49,.49,.47])
    sway=np.clip((v-327)/96,0,1)
    u=192+(X-72-3*sway*np.sin(phase))/width
    left=np.clip((185-u)/95,0,1)*np.clip((v-165)/60,0,1)
    u+=left*((32+2*np.sin(phase)*np.clip((v-211)/64,0,1))*np.clip((409-v)/100,0.16,1))
    base=sample(body,u,v+5*sway*np.cos(phase))
    cores.append(np.roll(cv2.resize(base,(144,216),interpolation=cv2.INTER_AREA),-bob,axis=0))
    swing=(1-np.cos(phase))/2
    arm=sample(arms[min(i,8-i)],166+(X-59)/.49,213+(Y-bob-106)/.38)
    other=sample(far,239+(X-93)/(.37-.14*swing),226+(Y-bob-110)/(.36+.07*swing))
    legs=[]
    feet={}
    for side,(px,py) in zip('RL',pair):
        z=499+(Y-py-1)/.425
        w=227+(X-px)/.46+np.clip((437-z)/60,0,1)*(px-76)*1.25
        leg=sample(boot,w,z)
        leg[Y<156]=0
        legs.append(leg)
        feet[side]=[px,py]
    result=over(arm,over(base,over(other,over(*legs))))
    tile=cv2.resize(result,(144,216),interpolation=cv2.INTER_AREA)
    tile[:,:,:3]*=255/np.maximum(tile[:,:,3:],1)
    frames.append(np.clip(tile,0,255).round().astype('uint8'))
    records.append(dict(frame=i,ground='R' if i<4 else 'L',feet=feet,bob=bob))
sheet=np.stack(frames).astype(int)
mask=sheet[:,:,:,3]>=128
diff=(mask ^ np.roll(mask,-1,0)).sum((1,2))
stats=dict(輪廓異或面積=diff.tolist(),接點比=round(float(diff[-1]/diff[:-1].max()),3))
Image.fromarray(np.hstack(frames)).save(folder/'diag-sheet.png')
ref=Image.open(folder.parents[2]/'hero25-m.webp').convert('RGBA')
check=Image.new('RGB',(1152,432),(138,154,106))
for i,f in enumerate(frames):
    old=ref.crop((288*i,432,288*i+144,648))
    check.paste(old,(144*i,216),old)
    new=Image.fromarray(f)
    check.paste(new,(144*i,0),new)
draw=ImageDraw.Draw(check)
aligned=[]
samples=[]
for row in range(2):
    tiles=[]
    sizes=[]
    for i,rec in enumerate(records):
        a=sheet[i] if not row else np.array(ref.crop((288*i,432,288*i+144,648))).astype(int)
        tiles.append(a)
        opaque=a[:,:,3]>=128
        top,bottom=np.where(opaque)[0][[0,-1]]
        chin=top+86
        def span(lo,hi):
            return int(np.ptp(np.where(opaque[lo:hi])[1])+1)
        sizes.append([bottom-top+1,chin-top,bottom-chin,top,span(100,135),span(151,173),span(50,85)])
        for level,c in zip([top,chin,bottom],['#def5ff','#ffbf71','#ffeec9']):
            for l,h in [(0,39),(106,143)]:
                draw.line((144*i+l,216*row+level,144*i+h,216*row+level),fill=c)
        if row:
            continue
        rec['head']=[int(np.where(opaque[top])[0].mean()),int(top+56)]
        aligned.append(np.roll(a,-rec['bob'],axis=0))
        # 同一靴底上方四列，從中心向兩側找到輪廓。
        px,py=rec['feet'][rec['ground']]
        py=int(np.where(opaque[:,px])[0][-1])
        line=opaque[py-4]
        l=int(np.where(~line[:px])[0][-1]+1)
        h=int(px+np.where(~line[px:])[0][0]-1)
        rec['sole']=[(l+h)/2,py]
        rec['toe']=[h,py-4]
    a=np.stack(tiles)
    r,g,b,t=a.transpose(3,0,1,2)
    yy=np.arange(216)[None,:,None]
    skin=(r>198)&(r-g>15)&(g-b>7)&(yy>72)&(yy<102)&(t>230)
    robe=(g>90)&(g>r+2)&(g>b)&(yy>143)&(yy<174)&(t>230)
    samples.append(dict(平均尺寸=np.mean(sizes,axis=0).round(2).tolist(),
                        膚色=a[skin,:3].mean(0).round(1).tolist(),
                        袍色=a[robe,:3].mean(0).round(1).tolist()))
stats['尺寸順序']='全高、頭高、下巴至腳底、頭頂、含袖髮外緣、袍寬、頭髮外緣含垂飾'
stats['新舊']=samples
for key in ['sole','toe']:
    for start in [0,4]:
        points=np.array([rec[key] for rec in records[start:start+4]])
        points=points+np.arange(4)[:,None]*2.35*.062*72/np.sqrt(2)*[1,.6029]
        stats[key+records[start]['ground']]=round(float(np.linalg.norm(points[:,None]-points,axis=2).max()),3)
a=np.stack(aligned)
a[:,:,:,:3]=a[:,:,:,:3]*a[:,:,:,3:]//255
d=np.abs(np.roll(a,-1,0)-a)
stats['臉部差異']=int(np.any(d[:,52:101,49:103],axis=3).sum())
stats['含手袖差異']=np.any(d[:,109:138,79:92],axis=3).sum((1,2)).tolist()
core=np.stack(cores)[:,105:139,70:96]
stats['軀幹層差異']=np.any(core!=np.roll(core,-1,0),axis=3).sum((1,2)).tolist()
stats['頭部扣起伏位移']=int(np.ptp([[r['head'][0],r['head'][1]-r['bob']] for r in records],axis=0).max())
print(list(stats.values()))
print([(f['sole'],f['toe']) for f in records])
delta=np.maximum(d[:,:,:,:3],d[:,:,:,3:])
jump=np.vstack([np.hstack(group) for group in np.split(delta,2)])
Image.fromarray(np.minimum(255,jump*3).astype('uint8')).resize((1728,1296),Image.Resampling.NEAREST).save(folder/'jump.png')
check.save(folder/'check.png')
data=dict(method='扣除起伏後比較軀幹層與合成圖。靴底上四列連通段取中點及右端，以每秒2.35單位計格中心漂移。下巴依冠頂下86像素標線。',cell=[144,216],ms=62,frames=records,metrics=stats,
            generation=[dict(tool='image_gen',attempt=1,purpose='依底稿與定稿繪製八格',prompt="Use case: stylized-concept. Redraw image 1 exactly as 4 columns 2 rows of eight full body walk cycle sprites, 1536x1152, using image 2's exquisite outlined painted chibi boy, exact clothing hair face and proportions. Flat solid hot magenta background, no shadows grid or text. All facing diagonally toward viewer and right, BOTH eyes visible, hairpin tassel stays on screen RIGHT, jade pendant right, same lapel as image 2. Match EACH skeleton's gesture individually, red is near arm and leg, blue far, replace colors with costume. Top row near arm swings from stretched behind to forward across belly while near boot starts foremost then moves back under body and behind. Bottom row near arm starts forward across belly then swings back, far boot starts forward and near boot behind then passes to front. Keep alternating feet, close together at passing poses columns 2-3. Identical head and scale, complete crown and boots within each cell with margins.")])
(folder/'diag.json').write_text(json.dumps(data,ensure_ascii=False,indent=2),encoding='utf8')
