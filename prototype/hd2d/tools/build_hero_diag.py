"""以 Pillow、NumPy 重建右下走路試樣。"""
from pathlib import Path
import json
import numpy as np
from PIL import Image, ImageFilter

folder = Path(__file__).resolve().parents[1] / "art/concept/hero-25d/diag"
raw = np.asarray(Image.open(folder/"raw.png").convert("RGB"), dtype=float)
# 原稿逐格標記鞋底，依角色右、左腳排列。第六格右鞋與左鞋重疊。
marks = [
    ((227,498),(160,463)), ((200,496),(170,457)),
    ((181,489),(217,452)), ((148,469),(247,485)),
    ((143,470),(257,493)), ((152,461),(226,494)),
    ((182,470),(208,492)), ((215,498),(172,469))]
# 底稿換算後取整，重疊處保留鞋形
targets = [
    ((81,215),(61,189)), ((74,209),(62,184)),
    ((66,204),(81,189)), ((59,202),(90,197)),
    ((51,196),(93,206)), ((56,191),(85,202)),
    ((67,189),(78,197)), ((83,204),(70,193))]
frames, records = [], []
y,x = np.indices((512,384))
for i,(pair,goal) in enumerate(zip(marks,targets)):
    rgb = raw[i//4*512:][:512,i%4*384:][:,:384].copy()
    rgb[:214] = raw[:214,:384]
    r,g,b = rgb.transpose(2,0,1)
    key = np.clip((np.minimum(r,b)-g-23)/178,0,1)
    key[key>.83] = 1
    color = np.clip(rgb-key[:,:,None]*[238,11,228],0,255)
    # 去除洋紅混色後再縮圖
    alpha = 1-key
    color = np.minimum(color,alpha[:,:,None]*255)
    # ?????????????????????
    purple = np.clip((np.minimum(r,b)-g-2)/10,0,1)*np.clip((165-g)/40,0,1)
    tone = g + np.where(y>400, -3, 8)
    neutral = (tone[:,:,None]+[8,0,7])*alpha[:,:,None]
    color += purple[:,:,None]*(neutral-color)
    color[key>.08] = alpha[key>.08,None]*[31,24,30]
    src = np.dstack((color,alpha*255))
    bob = [1,0,-1,0][i%4]
    offset = np.array([-5,13+bob])
    shift = (np.array(goal)-offset)/.4 - pair
    # 位移在袍身過渡，鞋與小腿整體平移
    a,c = sorted(range(2),key=lambda k:pair[k][0])
    blend = np.clip((x-pair[a][0])/(pair[c][0]-pair[a][0]),0,1)
    dx,dy = (shift[a]+blend[:,:,None]*(shift[c]-shift[a])).transpose(2,0,1)
    weight = np.clip((y-280)/100,0,1)
    u = np.array([np.interp(row,row+d,row) for row,d in zip(x,weight*dx)])
    v = np.array([np.interp(col,col+d,col) for col,d in zip(y.T,(weight*dy).T)]).T
    # ????????????? (192,205) ???????????????
    scale = 1.14
    row = np.arange(512)
    t = np.clip((row-205)/95,0,1)
    shared = 1-t*t*(3-2*t)
    dest = row + shared*(4+(row-205)*(scale-1))
    # ?????????????? 32 ??
    rows = np.arange(-32,512)
    vy = np.interp(rows,dest,row)
    sx = 1 + np.interp(vy,row,shared)*(scale-1)
    xx = np.rint(192+(x[0]-192)/sx[:,None]).astype(int)
    # ????????????????????????????
    brim = np.clip((42-vy)/18,0,1)
    xx = np.rint(197+(xx-197)/(1+.19*brim[:,None])).astype(int)
    yy = np.rint(vy).astype(int)[:,None]
    sy = np.rint(v[yy,xx]).astype(int)
    sx = np.rint(u[sy,xx]).astype(int)
    tile = Image.fromarray(src[sy,sx].astype('uint8'),'RGBa').resize((154,218),Image.Resampling.LANCZOS).convert('RGBA')
    frame = Image.new('RGBA',(144,216))
    frame.paste(tile,tuple(offset-[0,13]))
    # ????????????????????????
    outline = (30,23,30)
    border = Image.new('RGBA',frame.size,outline)
    border.putalpha(frame.getchannel('A').filter(ImageFilter.MaxFilter(3)).point(lambda a:a*.32))
    frame = Image.alpha_composite(border,frame)
    # 只清除腳部距半透明外緣兩像素內的亮綠殘色，保留裙布與透明度。
    pixels = np.array(frame)
    edge = np.asarray(frame.getchannel('A').filter(ImageFilter.MinFilter(5))) < 128
    red,green,blue,opacity = pixels.astype(int).transpose(2,0,1)
    fringe = edge & (opacity > 0) & (green >= np.maximum(red,blue)+25)
    fringe[:171] = False
    pixels[fringe,:3] = outline
    frames.append(pixels)
    feet = {}
    for k,side in enumerate('RL'):
        px,py = np.rint(np.array(pair[k])*.4+offset+shift[k]*.4).astype(int)
        if not (i==6 and k==0):
            py = np.where(frames[-1][:,px,3]>=128)[0][-1]
        feet[side] = [int(px),int(py)]
    records.append(dict(frame=i,ground='R' if i<4 else 'L',feet=feet,bob=bob))

sheet = np.stack(frames).astype(int)
faces = []
for f,rec in zip(sheet,records):
    h = np.where(f[:,:,3]>127)[0].min()
    rec['head'] = [int(np.where(f[h,:,3]>127)[0].mean()),int(h+56)]
    faces.append(f[h+48:h+89,52:103])
def drift(start,side):
    delta = 2.35*.062*72/np.sqrt(2)*np.array([1,.6029])
    pts = np.array([r['feet'][side] for r in records[start:start+4]])+np.arange(4)[:,None]*delta
    return round(float(np.linalg.norm(pts[:,None]-pts,axis=2).max()),3)
mask = sheet[:,:,:,3]>=128
diff = (mask ^ np.roll(mask,-1,0)).sum((1,2))
stats = dict(頭部扣起伏位移=int(np.ptp([[r['head'][0],r['head'][1]-r['bob']] for r in records],axis=0).max()),
             臉部不同像素=int(np.any(np.ptp(faces,axis=0),axis=2).sum()),
             右腳漂移=drift(0,'R'),左腳漂移=drift(4,'L'),輪廓異或面積=diff.tolist(),
             接點比=round(float(diff[-1]/diff[:-1].max()),3),
             目視項目='接縫、方向、殘色及花紋閃動需人工檢視')
print(json.dumps(stats,ensure_ascii=False))
Image.fromarray(np.hstack(frames)).save(folder/'diag-sheet.png')
data = dict(cell=[144,216],ms=62,frames=records,metrics=stats,
            method='頭部以冠頂中心下移56像素定位。鞋底橫座標由人工標點平移，縱座標取透明度過半末列，第6格右腳遮擋處用標點。',
            generation=[dict(tool='image_gen',attempt=1,purpose='依底稿與定稿繪製八格',prompt="Use case: stylized-concept. Redraw image 1 exactly as 4 columns 2 rows of eight full body walk cycle sprites, 1536x1152, using image 2's exquisite outlined painted chibi boy, exact clothing hair face and proportions. Flat solid hot magenta background, no shadows grid or text. All facing diagonally toward viewer and right, BOTH eyes visible, hairpin tassel stays on screen RIGHT, jade pendant right, same lapel as image 2. Match EACH skeleton's gesture individually, red is near arm and leg, blue far, replace colors with costume. Top row near arm swings from stretched behind to forward across belly while near boot starts foremost then moves back under body and behind. Bottom row near arm starts forward across belly then swings back, far boot starts forward and near boot behind then passes to front. Keep alternating feet, close together at passing poses columns 2-3. Identical head and scale, complete crown and boots within each cell with margins.")])
(folder/'diag.json').write_text(json.dumps(data,ensure_ascii=False,indent=2),encoding='utf8')

ref = Image.open(folder.parents[2]/'hero25-m.webp').convert('RGBA')
check = Image.new('RGB',(1152,432),(138,154,106))
for i,f in enumerate(frames):
    old = ref.crop((288*i,432,288*i+144,648))
    check.paste(old,(144*i,216),old)
    new = Image.fromarray(f)
    check.paste(new,(144*i,0),new)
check.save(folder/'check.png')
