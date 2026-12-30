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
        moving = halfway(a[i-1],a[(i+1)%16]) if i%2 else im
        sleeve = a[i-1] if i in (5,13) else im
        outer = (fade((v-145)/9)*fade((u-24)/9))[:,:,None]
        moving = sleeve*(1-outer)+moving*outer
        moving = sample(moving,x,y-shift*fade((163-v)/28))
        if i in (3,11):
            # 使用下一格承重靴，依腳步位置平移
            side = 1 if i==3 else -1
            toe = (fade((v-179)/7)*fade(((x/z-72)*side+6+14*fade((v-191)/8))/5))[:,:,None]
            im = im*(1-toe)+sample(a[i+1],x+side*z*2,y)*toe
        foot = fade((v-164)/9)[:,:,None]
        data = (base*(1-mask)+moving*mask)*(1-foot)+im*foot
        data = data.clip(0,255).round().astype('uint8')
        result = np.array(Image.frombytes('RGBa',raw[0].size,data.tobytes()).convert('RGBA'))
        result[cloth(result),:3] += 1
        yield Image.fromarray(result)


def build():
    stand = [render(k,196/703) for k in cuts('stand',3,1)]
    labels = ['正面','朝左','背面','朝左走路','雲逸']
    for im,label in zip(stand,labels):
        record(im,label)
    down = [k for pair in zip(cuts('walk-down-key',4,2),cuts('walk-down-mid',4,2)) for k in pair]
    scales = [.381,.390,.384,.393,.384,.393,.388,.394,.387,.393,.383,.389,.384,.400,.387,.395]
    heights = [195,197,196,198,196,198,197,198,197,197,196,197,196,198,196,198]
    def sequence(z):
        return list(stabilize([render(k,s,z,h) for k,s,h in zip(down,scales,heights)],z))
    frames,large = sequence(1),sequence(4/3)
    data = np.stack([np.array(im.convert('RGBa'),dtype='f')[:,:,:3] for im in frames])
    for step in (1,2):
        diff = abs(data-np.roll(data,-step,axis=0)).mean((1,2,3))
        lines.append(f'144×216 預乘 RGB 平均絕對差，跨 {step} 格含循環 {diff.mean():.3f}，逐格 {diff.astype(float).round(2).tolist()}')

    nums = list(map(str,range(1,17)))
    lines.append('正面')
    for im,label in zip(frames,nums):
        record(im,label)
    check('down',large,nums,4)

    for w,seq,name in [(144,frames,'walk-down-game.webp'),(192,large,'walk-down.png')]:
        sheet = Image.new('RGBA',(16*w,w*3//2))
        for i,im in enumerate(seq):
            sheet.paste(im,(i*w,0))
        sheet.save(D/name,lossless=True)
    for z,suffix in [(1,''),(3,'-3x')]:
        seq = []
        for i,im in enumerate(frames if z==1 else large):
            pair = Image.new('RGB',(288*z,216*z),'#5c7464')
            male = hero.crop((144*i,0,144*i+144,216))
            male = resize(male,(144*z,216*z))
            im = resize(im,(144*z,216*z))
            pair.paste(male,(0,0),male)
            pair.paste(im,(144*z,0),im)
            seq.append(pair)
        seq[0].save(D/f'compare-down{suffix}.webp',save_all=True,append_images=seq[1:],duration=31,loop=0,lossless=True)
    lines.append('背面')
    up = [render(k,197/k.height) for k in cuts('walk-up-key',4,2)]
    for im,label in zip(up,nums[::2]):
        record(im,label)
    up = [render(k,197/k.height,2) for k in cuts('walk-up-key',4,2)]
    stand = [render(k,196/703,2) for k in cuts('stand',3,1)]
    check('up-keys',up[:4]+[stand[2]]+up[4:]+[stand[2]],nums[:8:2]+['背面']+nums[8::2]+['背面'],5)


if __name__ == '__main__':
    report = D/'fb-prompts.txt'
    marker = '第二卡內建 image_gen'
    lines = [marker, """precise-object-edit。參考圖是正面走路奇數格，請手繪下一瞬間偶數格。完全保留兩排四欄八人原位置、全身比例、精細清晰線條、睜眼臉、珠穗與腰玉固定畫面右、髮寬裙寬、透明底無字無投影。每個人只讓四肢移向下一人姿勢約一半。以下左右都指畫面。上排第一人右靴前踏鞋底略收，左手前。第二人右靴在前平踩地面完全看不見鞋底，左靴小而靠後，左手稍前。第三人右靴支撐左靴提起往前帶，右手稍前。第四人左靴大步前踏鞋底可見即將落地，右手前。下排換腳換手，第一人左靴前踏鞋底略收右手前，第二人左靴在前平踩地面完全看不見鞋底，右靴小而靠後，右手稍前。第三人左靴支撐右靴提起往前帶，左手稍前。第四人右靴大步前踏鞋底可見即將落地，左手前。所有人最低靴底同高。
stylized-concept。只畫參考圖最右一位的完全背面，朝遠方走的八格遊戲動畫，兩排各四個全身等高等大人物，透明背景無字無地面無影。忠實保持Q版大頭比例、雙髻髮簪珠穗只在畫面左，長波浪紫髮輕擺但寬度一致、青綠雲紋衣背米色滾邊白褶裙、短黑靴。絕對無臉無玉墜無衣襟。左右全部指觀眾看到的位置。上排第一人畫面右靴在近處低且大露鞋底，左靴在遠處高且小，左手往鏡頭擺右手藏身前；第二人仍是右靴露底但抬高一點，左靴踩地承重，左手稍近；第三人左靴踩地，右靴抬高露底經過，雙手垂下；第四人右靴向遠處踏出較高較小，左靴在近處低且大露鞋跟，右手向鏡頭擺。下排一定交換左右：第一人左靴在近處低且大露鞋底，右靴在遠處高且小，右手往鏡頭擺左手藏身前；第二人左靴露底抬高一點，右靴承重，右手稍近；第三人右靴踩地，左靴抬高露底經過，雙手垂下；第四人左靴向遠處踏出較高較小，右靴在近處低且大露鞋跟，左手向鏡頭擺。
正面重畫，採用此版
precise-object-edit。原圖兩排四欄透明精細遊戲人物表。絕對維持原有每一人每一隻手腳的左右位置與前後關係！只輕微調整成下一瞬間，手臂稍微收回，第三欄雙手略微開始擺動。第二欄的前靴改成完全踩平不見鞋底（上排第二人畫面右腳平踩較低，下排第二人畫面左腳平踩較低）。第三欄抬起的腳稍微伸向觀眾。第一與第四欄靴子角度略收。頭髮臉睜眼五官衣裙寬度身高畫風位置原封不動。無字無陰影。""",'格號 頭頂 靴底下界 頭寬 腰帶中線 裙寬 髮寬 衣料平均RGB']
    build()
    lines.append("背面重畫，內建 image_gen，第七張。stylized-concept。透明背景精細遊戲動作圖集，兩排四欄共八人，無文字無陰影。只複製參考圖最右背面人物八次，完全正背面朝遠方小步走。嚴格照抄站姿尺寸比例與細節，雙髻珠穗只在畫面左，無臉無玉墜無衣襟。長紫髮尖到雲紋，外袍加長蓋到靴筒中段，白裙下緣在身高90%，只露極短黑靴，絕無長腿。手臂緊貼身側前後微擺，手背自然垂直指尖併攏朝地，禁止手掌朝外或側舉，前擺手藏身前。以下左右均為畫面。上排第一左靴遠高小右靴近低露底，左手後擺可見右手隱藏。第二左靴承重右靴離地左手稍後。第三左靴支撐右靴提起經過雙手身側。第四右靴向遠方前伸左靴近右手後擺。下排第一右靴遠高小左靴近低露底，右手後擺左手藏。第二右靴承重左靴離地右手稍後。第三右靴支撐左靴提起經過雙手身側。第四左靴向遠方前伸右靴近左手後擺。")
    print(*lines[2:],sep='\n')
    report.write_text(report.read_text('utf8').split(marker)[0]+'\n'.join(lines)+'\n','utf8')
