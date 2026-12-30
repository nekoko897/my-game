from pathlib import Path
import cv2 as cv
import numpy as np
from PIL import Image, ImageDraw, ImageFont

D = Path(__file__).resolve().parents[1]/'art/concept/heroine-25d'
left = Image.open(D/'walk-left-game.webp').convert('RGBA')
hero = Image.open(D.parents[1]/'hero25-m.webp').convert('RGBA')
def cloth(a):
    r,g,b,m = cv.split(a.astype('f'))
    y = np.indices(g.shape)[0]/len(g)
    return (m>230)&(y>.42)&(y<.76)&(g>r+2)&(g>b-4)&(g>65)&(g<220)


def mean(a):
    return a[cloth(a),:3].mean(0)


target = mean(np.array(left))


def resize(im,size):
    return im.convert('RGBa').resize(size,Image.Resampling.LANCZOS).convert('RGBA')

ink = np.float32([32,29,34])


def render(im,scale,z=1,height=197):
    # 僅將裙下靴子沿垂直方向平滑縮短
    h,w = im.height,im.width
    end = round(height/scale)
    if scale > .3 and h != end:
        y,x = np.indices((end,w),dtype='f')
        start = h*.835
        t = np.clip((y-start)/(end-start),0,1)
        y += (h-end)*t*t*(3-2*t)
        data = cv.remap(np.array(im.convert('RGBa')),x,y,cv.INTER_CUBIC)
        im = Image.frombytes('RGBa',(w,end),data.tobytes()).convert('RGBA')
    body = resize(im,(round(w*scale*z),round(im.height*scale*z)))
    n = round(72*z)
    out = Image.new('RGBA',(2*n,3*n))
    out.paste(body,(n-round(np.where(np.array(body)[round(40*z),:,3]>127)[0][[0,-1]].mean()+.5),round(7*z)))
    a=np.array(out)
    alpha=a[:,:,3]/255.
    mask=np.uint8(alpha>=.45)
    dist=cv.distanceTransform(1-mask,cv.DIST_L2,cv.DIST_MASK_PRECISE)
    edge=cv.GaussianBlur(dist,(3,3),.65)
    a[:,:,:3]=np.round(ink+(a[:,:,:3]-np.float32(ink))*np.clip((alpha-.45)*2,0,1)[:,:,None])
    a[:,:,3]=np.round(255*np.clip(1.32*z+1-edge,0,1))
    out = np.roll(a,round(213*z)-Image.fromarray(a).getbbox()[3],axis=0)
    r,g,b,m = cv.split(out.astype('f'))
    trim = np.clip((r-g-3)/12,0,1)*np.clip((g-140)/45,0,1)*np.clip((b-g+24)/20,0,1)
    trim[:round(80*z)] = 0
    out[:,:,:3] = (out[:,:,:3]+trim[:,:,None]*[0,6,-4]).clip(0,255)
    # 色相與亮度平滑加權，不清除任何像素
    r,g,b,m = cv.split(out.astype('f'))
    weight = (np.clip((g-r+2)/10,0,1)*np.clip((g-b+10)/12,0,1)
              *np.clip((g-45)/25,0,1)*np.clip((240-g)/24,0,1))
    base = out[:,:,:3].astype(float)
    delta = np.zeros(3)
    for _ in range(12):
        diff = target-mean(out)
        if abs(diff).max()<1:
            break
        delta += diff*.8
        out[:,:,:3] = (base+weight[:,:,None]*delta).clip(0,255).round()
    return Image.fromarray(out)


def span(a, start, end):
    cols = np.where(a[start:end,:,3].max(0)>127)[0]
    return cols[-1]-cols[0]+1


def cuts(name,cols,rows):
    src = Image.open(D/(name+'-src.png')).convert('RGBA')
    for i in range(cols*rows):
        x,y = i%cols,i//cols
        w,h = src.width/cols,src.height/rows
        part = src.crop((x*w,y*h,(x+1)*w,(y+1)*h))
        yield part.crop(part.getchannel('A').point(lambda v: 255 if v>110 else 0).getbbox())


def record(im,label):
    a = np.array(im)
    _,top,_,bottom = im.getbbox()
    assert bottom == 213
    # 腰帶以中央深青色區上下界中點量測
    r,g,b,_ = cv.split(a.astype(float))
    belt = np.where(((g-r>4)&(g<150))[94:126,67:77].sum(1)>=4)[0]
    mid = 94+(belt[0]+belt[-1])/2 if len(belt) else '遮住'
    lines.append(f'{label} {top} {bottom} {span(a,60,68)} {mid} {span(a,149,174)} {span(a,93,134)} {mean(a).round(1)}')


def check(name,frames,labels,cols):
    rows = len(frames)//cols
    panel = Image.new('RGB',(432*cols,690*rows),'#5c7464')
    draw = ImageDraw.Draw(panel)
    font = ImageFont.truetype('msjh.ttc',30)
    for i,im in enumerate(frames):
        x,y = i%cols*432,i//cols*690
        big = resize(im,(432,648))
        panel.paste(big,(x,y),big)
        draw.text((x+216,y+665),labels[i],font=font,anchor='mm',fill='white')
    panel.save(D/f'check-{name}.png')


def stabilize(raw,z):
    # 固定頭部和軀幹，袖口保留實畫，裙側沿關鍵格光流移動
    a = [np.array(im.convert('RGBa')) for im in raw]
    y,x = np.indices(a[0].shape[:2],dtype='f')
    v,u = y/z,abs(x/z-72)
    def fade(t):
        t = np.clip(t,0,1)
        return t*t*(3-2*t)
    def sample(im,xx,yy):
        return cv.remap(im,xx,yy,cv.INTER_CUBIC)
    def halfway(l,r):
        gray = [cv.cvtColor(im,cv.COLOR_RGBA2GRAY) for im in (l,r)]
        flow = cv.DISOpticalFlow_create(cv.DISOPTICAL_FLOW_PRESET_MEDIUM)
        def move(im,i):
            dx,dy = cv.split(flow.calc(gray[i],gray[1-i],None))
            return sample(im,x-dx*.5,y-dy*.5)
        return cv.addWeighted(move(l,0),.5,move(r,1),.5,0)
    arm = fade((u-16)/6)*fade((46-u)/6)*fade((v-91)/15)*fade((155-v)/7)
    skirt = fade((v-142)/14)
    mask = np.maximum(arm,skirt)[:,:,None]
    for i,im in enumerate(a):
        shift = round(z*[-1,0,0,-1,-2,-2,-2,-1][i%8])
        base = np.roll(a[14],shift,axis=0)
        moving = a[i-1] if i in (1,9,13) else halfway(a[i-1],a[(i+1)%16]) if i%2 else im
        sleeve = a[i-1] if i in (5,13) else im
        outer = (fade((v-145)/9)*fade((u-24)/9))[:,:,None]
        moving = sleeve*(1-outer)+moving*outer
        moving = sample(moving,x,y-shift*fade((163-v)/28))
        if i in (3,11):
            # 使用下一格承重靴，依腳步位置平移
            side = 1 if i==3 else -1
            toe = (fade((v-187)/2)*fade(((x/z-72)*side+6+14*fade((v-191)/8))/5))[:,:,None]
            im = im*(1-toe)+sample(a[i+1],x+side*z*2,y)*toe
        foot = fade((v-164)/9)[:,:,None]
        data = (base*(1-mask)+moving*mask)*(1-foot)+im*foot
        data = data.clip(0,255).round().astype('uint8')
        result = np.array(Image.frombytes('RGBa',raw[0].size,data.tobytes()).convert('RGBA'))
        alpha = result[:,:,3]/255.
        zone = fade((v-129)/5)*fade((160-v)/5)*fade((u-30)/6)
        result[:,:,3] = np.rint(255*(alpha+zone*(fade((alpha-.38)/.50)-alpha)))
        dark = (zone*fade((.99-alpha)/.19))[:,:,None]
        result[:,:,:3] = np.rint(result[:,:,:3]*(1-dark)+ink*dark)
        result[cloth(result),:3] += 1
        r,g,b,m = cv.split(result.astype('f'))
        hair = fade((110-g)/48)*fade((r-g)/9)*fade((155-v)/20)
        skin = fade((r-g-10)/28)*fade((r-136)/50)
        boot = fade((v-159)/6)*fade((29-u)/6)*fade((r-b-9)/16)*fade((r-g-5)/11)*fade((r-125)/28)*fade((185-v)/4)
        # 裙口右界止於靴筒外緣，避開外袍米色滾邊
        if i != 0:
            boot *= np.maximum(fade((90-x/z)/2),fade((v-172)/2))
        if i in (4,5,12,13):
            boot *= 0
        rgb = result[:,:,:3]-hair[:,:,None]*[13,9,10]+skin[:,:,None]*[6,10,5]
        result[:,:,:3] = np.clip(rgb*(1-boot[:,:,None])+boot[:,:,None]*[62,45,55],0,255)
        if i not in (4,5,12,13):
            # 去除靴口殘留的單點亮色
            mid = 79 if i in (0,1,2,3,14,15) else 61
            weight = fade((v-166)/4)*fade((187-v)/4)*fade((15-abs(x/z-mid))/4)
            smooth = cv.medianBlur(result[:,:,:3],5 if i in (1,9) else 3)
            result[:,:,:3] = np.minimum(result[:,:,:3],np.rint(smooth*weight[:,:,None]+result[:,:,:3]*(1-weight[:,:,None])))
        yield Image.fromarray(result)


def finish(seq,z):
    y,x = np.indices(np.array(seq[0]).shape[:2],dtype='f')
    for i,j,dx,scale in [(0,1,0,1.04),(8,9,-1,1.04),(2,3,2,1.07),(10,11,-4,1.10),(7,7,0,1.06),(11,11,0,1.05),(5,5,0,1.05),(13,13,0,1.05)]:
        a = np.array(seq[i].convert('RGBa'))
        center = {0:76,8:62,2:76,10:63,7:60,11:63,5:79,13:60}[i]
        xx = (x-(center+dx)*z)/scale+center*z
        yy = (y-213*z)/scale+213*z
        patch = cv.remap(np.array(seq[j].convert('RGBa')),xx,yy,cv.INTER_CUBIC)
        t = np.clip((y/z-(185 if i in (2,10,11,5,13) else 180))/5,0,1)[:,:,None]
        data = np.uint8(np.rint(a*(1-t)+patch*t))
        seq[i] = Image.frombytes('RGBa',seq[i].size,data.tobytes()).convert('RGBA')
    # 平滑髮尾、外袍與後靴的半透明外緣
    for i,im in enumerate(seq):
        a = np.array(im)
        alpha = a[:,:,3].astype('f')/255
        smooth = cv.GaussianBlur(alpha,(0,0),.87*z)
        zone = ((y/z>131)&(abs(x/z-72)>31))|((y/z>181)&(y/z<207))
        clean = np.clip((smooth-.34)*2.6,0,1)
        rim = np.clip((.98-smooth)*3,0,1)*zone
        a[:,:,:3] = np.rint(a[:,:,:3]*(1-rim[:,:,None])+ink*rim[:,:,None])
        a[:,:,3][zone] = np.rint(clean[zone]*255)
        seq[i] = Image.fromarray(a)
    return seq


def build():
    stand = [render(k,196/703) for k in cuts('stand',3,1)]
    labels = ['正面','朝左','背面','朝左走路','雲逸']

    down = [k for pair in zip(cuts('walk-down-key',4,2),cuts('walk-down-mid',4,2)) for k in pair]
    scales = [.381,.390,.384,.393,.384,.393,.388,.394,.387,.393,.383,.389,.384,.400,.387,.395]
    heights = [195,197,196,198,196,198,197,198,197,197,196,197,196,198,196,198]
    def sequence(z):
        return finish(list(stabilize([render(k,s,z,h) for k,s,h in zip(down,scales,heights)],z)),z)
    frames,large = sequence(1),sequence(4/3)
    data = np.stack([np.array(im.convert('RGBa'),dtype='f')[:,:,:3] for im in frames])
    for step in (1,2):
        diff = abs(data-np.roll(data,-step,axis=0)).mean((1,2,3))
        lines.append(f'144×216 預乘 RGB 平均絕對差，跨 {step} 格含循環 {diff.mean():.3f}，逐格 {diff.astype(float).round(2).tolist()}')

    nums = list(map(str,range(1,17)))
    lines.append('正面')
    for im,label in zip(frames,nums):
        record(im,label)
    export(frames,large,nums,'down',0)
    up = list(rear(1))
    export(up,list(rear(4/3)),nums,'up',648)
    a = np.array(frames[4])
    # 保留第五格兩側裙襬，中央用站姿垂直白褶蓋住抬起的靴口
    y,x = np.indices(a.shape[:2])
    t = (np.clip((y-155)/9,0,1)*np.clip((29-abs(x-70))/9,0,1))[:,:,None]
    center = np.roll(np.array(stand[0]),-4,axis=0)
    a = np.uint8(np.rint(a*(1-t)+center*t))
    hem = np.interp(x,[38,51,66,73,83,97,107],[183,186,187,187,186,184,181])
    a[y>=hem] = 0
    legs = np.array(stand[0])
    legs[:193] = legs[193]
    legs[y<181] = 0
    stand[0] = Image.alpha_composite(Image.fromarray(legs),Image.fromarray(a))
    check('stand',stand+[left.crop((0,0,144,216)),hero.crop((0,0,144,216))],labels,5)
    idle = []
    for k in stand:
        other = k.copy()
        other.paste(k.crop((0,0,144,169)),(0,1))
        idle.extend([k,other])
    strip(idle).save(D/'stand-game.webp',lossless=True)
    west = [left.crop((144*i,0,144*i+144,216)) for i in range(16)]+idle[2:4]
    rows = [frames+idle[:2],west,[k.transpose(Image.Transpose.FLIP_LEFT_RIGHT) for k in west],up+idle[4:]]
    atlas = Image.new('RGBA',hero.size)
    for j,row in enumerate(rows):
        atlas.paste(strip(row),(0,j*216))
        lines.append('正左右背'[j]+'面含站立')
        for i,k in enumerate(row):
            record(k,i+1)
        data = np.stack([np.array(k.convert('RGBa'),dtype='f')[:,:,:3] for k in row[:16]])
        for step in (1,2):
            diff = abs(data-np.roll(data,-step,axis=0)).mean((1,2,3))
            lines.append(f'跨 {step} 格含循環 {diff.mean():.3f}，逐格 {diff.astype(float).round(2).tolist()}')
    atlas.save(D/'heroine25-m.webp',lossless=True,exact=True)
    seq = []
    for group in zip(*rows):
        panel = Image.new('RGB',(1152,432),'#5c7464')
        im = resize(strip(group),panel.size)
        panel.paste(im,(0,0),im)
        seq.append(panel)
    seq = seq[:16]*2+seq[16:]
    seq[0].save(D/'preview-4dir.webp',save_all=True,append_images=seq[1:],duration=[31]*32+[300,300],loop=0,quality=90)


def strip(seq):
    out = Image.new('RGBA',(144*len(seq),216))
    for i,k in enumerate(seq):
        out.paste(k,(144*i,0))
    return out


def rear(z):
    base = np.array(render(list(cuts('stand',3,1))[2],196/703,z))
    y,x = np.indices(base.shape[:2],dtype='f')
    v,u = y/z,abs(x/z-75)
    for i,k in enumerate(k for pair in zip(cuts('walk-up-key',4,2),cuts('walk-up-mid',4,2)) for k in pair):
        legs = np.roll(np.array(render(k,.474,z,197)),round(2*z),axis=1)
        dy = round(z*[-1,0,0,-1,-2,-2,-2,-1][i%8])
        fixed = np.roll(base,dy,axis=0)
        hem = np.interp(x/z,[40,51,56,65,75,86,94,101,110],[187,189,189,191,192,191,189,189,186])+dy/z
        fixed[v>=hem] = 0
        # 沿兩靴輪廓向上接至裙內，保留原靴底金線
        start = round(197*z)
        edge = np.where(np.diff(np.r_[False,legs[start,:,3]>100,False]))[0]
        for l,r in edge.reshape(-1,2):
            shaft = legs[start,l:r].copy()
            shaft[:,:3] = np.minimum(shaft[:,:3],[71,52,63])
            shaft[:round(2*z),:3] = shaft[-round(2*z):,:3] = ink
            for row in range(round(182*z),start):
                t = np.clip((row/z-193)/3,0,1)
                legs[row,l:r,:3] = shaft[:,:3]*(1-t)+legs[row,l:r,:3]*t
                legs[row,l:r,3] = shaft[:,3]
        legs[:start,:edge[0]] = 0
        legs[:start,edge[1]:edge[2]] = 0
        legs[:start,edge[3]:] = 0
        legs[v<182] = 0
        # 以同側第一步的鞋邊與底紋配合抬腳高度，保留原外框
        l,r = edge[2:] if i < 8 else edge[:2]
        pad = round(1.5*z)
        if i%8 == 0:
            sole = legs[round(196*z):round(207*z),l+pad:r-pad,:3].copy()
        elif i%8 <= 5:
            top = round((194 if i%8 == 1 else 193)*z)
            bottom = np.where(legs[:,(l+r)//2,3]>128)[0][-1]-pad
            patch = cv.resize(
                sole,(r-l-2*pad,bottom-top),interpolation=cv.INTER_AREA)
            region = legs[top:bottom,l+pad:r-pad,:3]
            blend = np.clip((bottom-y[top:bottom,l+pad:r-pad])/(4*z),0,1)[:,:,None]
            region[:] = np.rint(region*(1-blend)+patch*blend)
        if i in (2,10):
            # 清除裙底兩靴間的殘點
            legs[start,edge[1]:edge[2]] = 0
            fixed[round(191*z):,edge[1]:edge[2]] = 0
        if i == 14:
            legs[round(193*z):start,edge[2]:edge[3]] = legs[start,edge[2]:edge[3]]
        yield Image.alpha_composite(Image.fromarray(legs),Image.fromarray(fixed))


def export(frames,large,nums,direction,row):
    check(direction,large,nums,4)

    for w,seq,name in [(144,frames,f'walk-{direction}-game.webp'),(192,large,f'walk-{direction}.png')]:
        sheet = Image.new('RGBA',(16*w,w*3//2))
        for i,im in enumerate(seq):
            sheet.paste(im,(i*w,0))
        sheet.save(D/name,lossless=True)
    for z,suffix in [(1,''),(3,'-3x')]:
        seq = []
        for i,im in enumerate(frames if z==1 else large):
            pair = Image.new('RGB',(288*z,216*z),'#5c7464')
            male = hero.crop((144*i,row,144*i+144,row+216))
            male = resize(male,(144*z,216*z))
            im = resize(im,(144*z,216*z))
            pair.paste(male,(0,0),male)
            pair.paste(im,(144*z,0),im)
            seq.append(pair)
        seq[0].save(D/f'compare-{direction}{suffix}.webp',save_all=True,append_images=seq[1:],duration=31,loop=0,quality=90)


if __name__ == '__main__':
    report = D/'fb-prompts.txt'
    marker = '第三卡內建 image_gen，第八張'
    lines = [marker,'以參考圖為關鍵格 1,3,5,7 / 9,11,13,15，繪製同款背面走路補間精靈圖，透明背景，橫幅兩列各四格，依序 2,4,6,8 / 10,12,14,16，每格姿勢介於相鄰關鍵格正中，16 接 1。完全維持造型、比例、大小、外袍長度、裙襬高度與筆觸，手自然下垂貼近身側不可張開。上排畫面左腳落地右靴露底提起再前伸，下排右腳落地左靴露底提起再前伸，手腳反向。純背面，全身留邊，無文字格線陰影。','格號 頭頂 靴底下界 頭寬 腰帶中線 裙寬 髮寬 衣料平均RGB']
    build()


    atlas = np.array(Image.open(D/'heroine25-m.webp'))
    assert np.array_equal(atlas[216:432,:2304],np.array(left))
    assert np.array_equal(atlas[432:648,:2304],np.array(left).reshape(216,16,144,4)[:,:,::-1].reshape(216,2304,4))
    for row in range(4):
        tops = [int(np.where(atlas[row*216:(row+1)*216,i*144:(i+1)*144,3])[0].min()) for i in range(18)]
        assert max(abs(a-b) for a in tops[:16] for b in tops[16:])<=3
    lines.append('本輪未生圖。四向走停頭頂差皆 ≤3，總表左右走路逐像素核對原圖及逐格鏡射通過。')
    for d in ('down','left'):
        a = np.array(Image.open(D/f'walk-{d}-game.webp'))
        r,g,b,m = cv.split(a.astype(float))
        head = (np.indices(g.shape)[0]<88)&(m>240)
        for name,mask in [('髮',(g<85)&(r>g+5)&(b>g+5)),('膚',(r>180)&(r>g+15))]:
            lines.append(f'{d} {name}色抽樣 RGB {a[mask&head,:3].mean(0).round(1)}')
        if d=='down':
            widths = []
            for i in range(16):
                boot = a[:,144*i:144*i+144].copy()
                if i in (5,13):
                    boot[:203] = 0
                widths.append(int(span(boot,201,213)))
            lines.append(f'前靴下段含框寬（透明度過半，y≥201，第6、14格避後靴取203起）{widths}')
    lines.append('內部版正背各16格放大2.2倍檢視。背面雙手固定，1、7、9、15的遠靴露出較短，靴筒偏直。正面3、11改取下一格承重靴，鞋底露出很少。2、10、14雲紋取單格，外袍折角仍稍軟。站立採第5格，中央抬腳處補站姿白褶與雙靴。')
    notes = lines[:3]+lines[lines.index('正面含站立'):]
    print(*notes,sep='\n')
    report.write_text(report.read_text('utf8').split(marker)[0].rstrip()+'\n\n'+'\n'.join(notes)+'\n','utf8')
