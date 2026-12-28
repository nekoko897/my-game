"""以黑底亮度還原光效，實體遮罩座標以 300 點縮圖為準。"""
from pathlib import Path
import sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ART = Path(__file__).resolve().parents[1] / 'art'


def build(path):
    name = path.stem
    rgb = np.asarray(Image.open(path).convert('RGB').resize((768, 768), Image.Resampling.LANCZOS), dtype=np.float32)
    mask = Image.new('L', (300, 300))
    draw = ImageDraw.Draw(mask)
    small = path.parent.name in ('skillfx-3','skillfx-4')
    if name == 'wdShe':
        draw.line([(77,222),(113,234),(157,220),(166,193),(144,175),(106,153),(108,121),(135,98),(171,94)],255,25,'curve')
        draw.polygon([(146,87),(204,92),(249,97),(267,104),(261,115),(222,121),(213,137),(242,169),(227,174),(190,130),(164,117)],255)
    elif name == 'ymQiao':
        draw.line([(65,148),(100,129),(142,120),(180,124),(233,146)],255,10)
        for x,y in [(89,134),(145,121),(202,133)]:
            draw.line((x,y,x,y+34),255,5)
    elif name == 'ymDeng':
        for x,y in [(73,189),(150,91),(226,189)]:
            draw.ellipse((x-20,y-30,x+20,y+28),255)
    elif name == 'wbJing':
        draw.ellipse((49,89,146,209),255)
    elif name == 'gyShi':
        draw.ellipse((40,59,260,235),255)
        draw.ellipse((85,90,215,208),0)
    elif name == 'gyHu':
        draw.ellipse((64,165,236,220),255)
    elif name == 'gyHong':
        draw.polygon([(143,156),(180,139),(195,144),(234,135),(203,148),(181,166)],255)
    if name == 'ymShi':
        draw.polygon([(106,95),(150,68),(194,95),(180,104),(177,183),(150,205),(123,183),(119,103)],255)
    elif name == 'ymZhua':
        draw.line([(90,102),(56,158),(63,182),(107,194),(165,156),(191,134),(227,131),(246,153),(239,181),(216,205)],255,10)
    elif name == 'wbBiao':
        for x,y,r in [(68,174,11),(132,153,17),(219,132,24)]:
            draw.ellipse((x-r,y-r,x+r,y+r),255)
        for x,y,w in [(55,160,10),(104,125,16),(181,82,24)]:
            draw.line([(x,y),(x+w*1.3,y+w*1.6)],255,w)
    elif name == 'wbHu':
        for x in (58,242):
            for y in (72,228):
                d=7 if (x<150)==(y<150) else -7
                draw.line([(x+d,y-21),(x-d,y+21)],255,16)
    elif name == 'jgQuan':
        draw.ellipse((83,115,159,178),255)
    elif name == 'wdGu':
        draw.ellipse((57,61,239,231),255)
        draw.ellipse((94,94,218,203),0)
        draw.rectangle((207,124,242,151),0)
    elif name == 'ddHui':
        draw.ellipse((99,148,201,215),255)
        draw.polygon([(94,154),(207,154),(189,204),(110,204)],255)
    elif name == 'thunder':
        draw.ellipse((65,82,232,159),255)
        draw.ellipse((104,63,191,137),255)
    elif name == 'ddZhen':
        draw.polygon([(138,110),(151,72),(141,54),(157,54),(186,41),(192,22),(211,43),(234,48),(246,77),(235,109),(219,129),(239,149),(233,155),(209,135),(175,147)],255)
    elif name == 'ymLun':
        draw.ellipse((31,31,269,269),255)
        draw.ellipse((58,58,242,242),0)
        for x,y in [(150,42),(150,258),(42,150),(258,150),(74,74),(226,226),(74,226),(226,74)]:
            draw.ellipse((x-17,y-17,x+17,y+17),255)
    elif name == 'jgZhang':
        for box in [(53,226,76,244),(72,170,89,191),(107,193,116,201),(171,203,180,213),(203,219,220,236),(210,157,221,170)]:
            draw.ellipse(box,255)
    elif name == 'ddHuan':
        draw.ellipse((89,169,211,247),255)
        draw.polygon([(92,92),(109,64),(143,45),(194,42),(216,62),(184,81),(107,98)],255)
        draw.ellipse((128,18,153,43),255)
    elif name == 'qyFeixian':
        draw.polygon([(29,149),(93,141),(233,145),(261,149),(230,153),(94,158)],255)
    elif name == 'jgBu':
        draw.ellipse((83,125,216,209),255)
    elif name == 'xsHai':
        draw.polygon([(55,141),(93,89),(152,60),(209,62),(247,92),(180,85),(153,124),(167,164),(229,198),(170,238),(91,256),(139,211),(69,191)],255)
    elif name == 'xsGui':
        draw.ellipse((79,94,219,196),255)
    elif name == 'wdXin':
        draw.ellipse((96,67,206,231),255)
        draw.polygon([(106,110),(150,55),(193,106)],255)
    elif name == 'wdBu':
        draw.ellipse((85,77,214,204),255)
        for x in (81,219):
            draw.ellipse((x-29,146,x+29,215),255)
    elif name == 'ysBen':
        draw.polygon([(43,177),(90,162),(107,140),(147,135),(171,111),(192,118),(178,151),(207,134),(243,139),(268,186),(257,196),(216,170),(203,191),(142,177),(108,195),(72,183)],255)
    elif name == 'wbBao':
        draw.polygon([(86,219),(98,171),(117,120),(114,88),(151,61),(186,91),(184,122),(203,171),(214,220)],255)
    elif name == 'wbCai':
        for box in [(58,183,99,209),(75,67,112,94),(139,129,166,158),(185,27,213,54),(163,68,186,88),(143,206,165,228),(176,148,188,161),(114,109,132,128)]:
            draw.ellipse(box,255)
    solid = np.asarray(mask.resize((768,768)).filter(ImageFilter.GaussianBlur(23 if name == "thunder" else 2)))
    alpha = np.maximum(rgb.max(axis=2), solid)
    rgba = np.dstack((rgb*255/np.maximum(alpha[:,:,None],1), alpha))
    y,x = np.indices(alpha.shape)
    edge = np.minimum.reduce([x,y,767-x,767-y])
    rgba[:,:,3] *= np.clip(edge/32,0,1)**1.5
    image = Image.fromarray(np.rint(rgba).astype('uint8'))
    if small:
        image = image.resize((512,512), Image.Resampling.LANCZOS)
    save(image, ART / f'fx2-big-{name}.webp')


def save(image, out):
    a = np.asarray(image.getchannel("A"), dtype=float)
    for quality, levels in [(82,255),(82,63),(82,31),(80,15),(76,9),(82,7),(76,7),(70,7),(60,5)]:
        image = image.copy()
        image.putalpha(Image.fromarray(np.rint(np.rint(a*levels/255)*255/levels).astype('uint8')))
        image.save(out, quality=quality, method=6, alpha_quality=85)
        if out.stat().st_size < (120000 if image.width == 512 else 220000):
            print(out.name, quality, out.stat().st_size)
            return
    raise ValueError(out)


if __name__ == '__main__':
    for folder in sys.argv[1:] or ['skillfx-1']:
        for src in (ART / 'muse-src' / folder).glob('*.png'):
            if folder == 'skillfx-4' and not src.stem.startswith('gy') and src.stem not in 'xsYu wdZhen wdShe ymDeng ymQiao ysChao ysYi wbLv wbJing'.split():
                continue
            if folder == 'skillfx-3' and src.stem not in ('flame','wind','thunder','water','qyJian','qyGang','xtTuna','xtLei','ddHui','ddHuo',*'jgShen jgQuan xsYing xsKuang wdYan wdGu ymZhua ymShi ysYu ysHou wbBiao wbHu'.split()):
                continue
            if folder != 'skillfx-2' or src.stem in ('ymYu','ysBen','wbCai','wbBao','jgBu','xsHai','xsGui','wdXin','wdBu','qyFeixian','ddHuan','xtZhao','xtSanhua'):
                build(src)
