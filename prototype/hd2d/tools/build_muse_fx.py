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
    if name == 'ddZhen':
        draw.polygon([(138,110),(151,72),(141,54),(157,54),(186,41),(192,22),(211,43),(234,48),(246,77),(235,109),(219,129),(239,149),(233,155),(209,135),(175,147)],255)
    elif name == 'ymLun':
        draw.ellipse((31,31,269,269),255)
        draw.ellipse((58,58,242,242),0)
        for x,y in [(150,42),(150,258),(42,150),(258,150),(74,74),(226,226),(74,226),(226,74)]:
            draw.ellipse((x-17,y-17,x+17,y+17),255)
    elif name == 'jgZhang':
        for box in [(53,226,76,244),(72,170,89,191),(107,193,116,201),(171,203,180,213),(203,219,220,236),(210,157,221,170)]:
            draw.ellipse(box,255)
    solid = np.asarray(mask.resize((768,768)).filter(ImageFilter.GaussianBlur(2)))
    alpha = np.maximum(rgb.max(axis=2), solid)
    rgba = np.dstack((rgb*255/np.maximum(alpha[:,:,None],1), alpha))
    out = ART / f'fx2-big-{name}.png'
    for levels in (255,127,63,47,31,23,15):
        data = np.rint(np.rint(rgba*(levels/255))*(255/levels)).astype('uint8')
        data[data[:,:,3]==0] = 0
        Image.fromarray(data).save(out, compress_level=6)
        if out.stat().st_size < 900000:
            print(name, levels, out.stat().st_size)
            return
    raise ValueError(name)


if __name__ == '__main__':
    for folder in sys.argv[1:] or ['skillfx-1']:
        for src in (ART / 'muse-src' / folder).glob('*.png'):
            build(src)
