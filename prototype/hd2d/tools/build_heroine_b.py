from pathlib import Path
import cv2 as cv
import numpy as np
from PIL import Image, ImageDraw, ImageFont

D = Path(__file__).resolve().parents[1]/'art/concept/heroine-25d'
left = Image.open(D/'walk-left-game.webp').convert('RGBA')
hero = Image.open(D.parents[1]/'hero25-m.webp').convert('RGBA')
prompts = """內建 image_gen 共三次，含一次重畫，均使用透明背景。
站立（朝左前三格、縮圖 style-a）
stylized-concept。橫幅一列三格同一位仙俠女角完整自然站立三視圖。第一參考圖為核准的走路，嚴格沿用其Q版大頭短身比例、深色粗輪廓、色彩與精細手繪賽璐璐光影。第二參考只看服裝細節，身材要像第一張。由畫面左到右依序為完全正面、朝畫面左的四分之三側面（與第一圖完全相同角度）、完全背面。三人等高等頭大，髮頂和靴底精準對齊，每人居中獨立留空。手指五指清晰，雙手放鬆自然垂在兩側，雙黑靴略分開踩平。雙環髻、玉簪、綠髮帶，珠穗只有一條，正面和側面在畫面右，背面在畫面左。長髮、青綠雲紋外衫、波浪白褶裙，腰間一塊圓玉和一條流蘇。背面只見披散長髮與衣背，無臉無玉墜無衣襟。透明背景，無文字無地面無投影無分格線。
正面初稿（參考 stand-src）
stylized-concept。只取參考圖第一位正面女角，畫她正對鏡頭向觀眾走來的遊戲動畫原畫表。橫幅比例 5:4，嚴格兩排四欄共八個完整人物，各格居中不接觸，透明底無字無地面無陰影無框線。所有人完全正面直立，不扭腰不前傾。保持原圖Q版大頭比例與深粗線、髮寬、頭大小、腰帶高度、裙寬、髮頂到最低靴底距離逐格一致。雙環髻玉簪綠髮帶，唯一珠穗永遠在畫面右，腰間一塊圓玉一條流蘇也固定畫面右，青綠雲紋柔軟寬袖、白褶裙柔和波浪裙襬、黑靴。手指分明自然伸展。跨步有縱深，前靴低且大露出鞋底，後靴高且小被裙襬遮去一半。手腳交叉擺動。以下左右全指觀眾所見畫面位置。
上排從畫面左到右：
1 畫面右靴大步前踏，畫面左手前擺；
3 畫面右靴落地承重，畫面左手稍前；
5 畫面右靴支撐，畫面左靴提起經過，雙手垂在身側；
7 畫面左靴向前伸，畫面右手開始前擺。
下排必須換腳換手，從畫面左到右：
9 畫面左靴大步前踏，畫面右手前擺；
11 畫面左靴落地承重，畫面右手稍前；
13 畫面左靴支撐，畫面右靴提起經過，雙手垂在身側；
15 畫面右靴向前伸，畫面左手開始前擺。
正面定稿（參考 walk-down-key-attempt1）
precise-object-edit。修正此兩排四欄正面走路表的第二欄。保持全部八人原位、原大小、透明背景，無字。只改上排第二人和下排第二人的膝蓋以下。兩人靴子位置各自交換，手臂、臉、珠穗、腰玉完全不改。上排第二人必須畫面右靴較低、較大、平踩承重到底線，畫面左靴小而靠後，與上排第一人同腳在前。下排第二人必須畫面左靴較低較大平踩到底線，畫面右靴小而靠後，與下排第一人同腳在前。兩排第三人的承重靴稍微向下延長到底線。每排所有人的最低靴底精確對齊同一水平。保留第一三四欄原有手腳方向。"""


def cloth(a):
    r,g,b,m = cv.split(a.astype('f'))
    y = np.indices(g.shape)[0]/len(g)
    return (m>230)&(y>.42)&(y<.76)&(g>r+2)&(g>b-4)&(g>65)&(g<220)


def mean(a):
    return a[cloth(a),:3].mean(0)


target = mean(np.array(left))


def render(src, x, y, scale):
    # 以預乘透明度等比取樣，外緣用連續覆蓋率加深
    a = np.array(src.crop((x-250,y-5,x+250,y+710)).convert('RGBa'))
    a = cv.GaussianBlur(a,(5,5),.45/scale)
    a = cv.warpAffine(a,np.float32([[scale,0,72-250*scale],[0,scale,5-5*scale]]),(144,216))
    alpha = a[:,:,3:]/255.
    rgb = a[:,:,:3]/np.maximum(alpha,.001)
    edge = cv.dilate(alpha[:,:,0],np.ones((3,3),np.uint8))[:,:,None]
    ink = np.array([32,29,34])
    rgb = ink+(rgb-ink)*alpha**2
    out = np.dstack((rgb,255*edge)).clip(0,255).round().astype('uint8')
    out = np.roll(out,213-Image.fromarray(out).getbbox()[3],axis=0)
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


def build(walk):
    name = 'walk-down-key' if walk else 'stand'
    src = Image.open(D/(name+'-src.png')).convert('RGBA')
    scale = 196/532 if walk else 196/703
    centers = [187,530,872,1215]*2 if walk else [515,1076,1660]
    labels = list(map(str,range(1,16,2))) if walk else ['正面','朝左','背面','朝左走路','雲逸']
    frames = []
    for i,x in enumerate(centers):
        y = 11+562*(i//4) if walk else 10
        # 限定本格，保留原始透明背景
        box = (350*(i%4),y-11,350*(i%4+1),y+550) if walk else (0,0,*src.size)
        im = render(src.crop(box),x-box[0],y-box[1],scale)
        frames.append(im)
        a = np.array(im)
        _,top,_,bottom = im.getbbox()
        assert bottom == 213
        # 腰帶以中央深青色區上下界中點量測
        r,g,b,_ = cv.split(a.astype(float))
        belt = np.where(((g-r>4)&(g<150))[94:126,67:77].sum(1)>=4)[0]
        mid = 94+(belt[0]+belt[-1])/2 if len(belt) else '遮住'
        lines.append(f'{labels[i]} {top} {bottom} {span(a,60,68)} {mid} {span(a,149,174)} {span(a,93,134)} {mean(a).round(1)}')
    if not walk:
        frames.extend([left.crop((0,0,144,216)),hero.crop((2304,216,2448,432))])
    cols = 4 if walk else 5
    panel = Image.new('RGB',(432*cols,690*(2 if walk else 1)),'#5c7464')
    draw = ImageDraw.Draw(panel)
    font = ImageFont.truetype('msjh.ttc',30)
    for i,im in enumerate(frames):
        x,y = i%cols*432,i//cols*690
        big = im.resize((432,648),Image.Resampling.NEAREST)
        panel.paste(big,(x,y),big)
        draw.text((x+216,y+665),labels[i],font=font,anchor='mm',fill='white')
    panel.save(D/('check-down-keys.png' if walk else 'check-stand.png'))


if __name__ == '__main__':
    lines = [prompts, f'朝左衣料平均 {target.round(1)}','頭寬取眼側輪廓，裙寬含外袍，髮寬取腰際外輪廓。單位為遊戲像素。','格號 頭頂 靴底下界 頭寬 腰帶中線 裙寬 髮寬 衣料平均RGB']
    build(False)
    build(True)
    (D/'fb-prompts.txt').write_text('\n'.join(lines)+'\n',encoding='utf-8')
    print('\n'.join(lines[1:]))
