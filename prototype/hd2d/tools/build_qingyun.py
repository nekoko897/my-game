"""青雲劍宗圖集。原圖提示詞
Stylized concept art. Transparent 2:1 wide game VFX sprite sheet EXACTLY 8 columns 4 rows, 32 separate evenly spaced effects in invisible square cells, generous transparent gutters, no text or lines. Each row is eight successive frames: small spark, forming, brilliant full peak frames 3 and 4, sustained, breaking apart, fading, last wisps. Chinese xianxia luminous painterly pixel RPG art for warm grass and cute chibi beasts. Rich jade turquoise edges, moon white hot cores, pale gold filigree, luminous halos and sparkling shards. Row one very thin straight horizontal rightward slash slicing curling clouds. Row two hollow turquoise elliptical orbit of wind ribbons with six tiny spectral swords, empty center. Row three storm cloud splitting overhead raining vertical downward swords with ground impact below. Row four massive ornate gold winged hilt divine greatsword perfectly horizontal pointing RIGHT, wide white jade blade and streaming golden flames. No people, no landscape.
"""
from pathlib import Path
import numpy as np
from PIL import Image

art = Path(__file__).resolve().parents[1] / 'art'
src = Image.open(art / 'concept/qingyun-source.png').convert('RGBA')
out = Image.new('RGBA', (2048, 1024))
y, x = np.mgrid[:256, :256]
edge = np.minimum.reduce([x, y, 255-x, 255-y])
for row, (top, bottom) in enumerate([(6,230), (230,430), (430,669), (669,887)]):
    for col in range(8):
        left, right = [round(i*src.width/8) for i in (col, col+1)]
        tile = src.crop((left, top, right, bottom)).resize((256,256), Image.Resampling.LANCZOS)
        pixels = np.array(tile)
        alpha = pixels[:,:,3].astype(float)
        alpha *= np.clip((alpha-5)/20,0,1)*np.clip((edge-9)/17,0,1)
        if row == 1:
            alpha *= np.clip((np.hypot(x-128,(y-128)*1.5)-52)/24,0,1)
        alpha *= [.66,.91,1,1,.95,.81,.6,.32][col]
        pixels[:,:,:3] |= 3
        pixels[:,:,3] = alpha.astype(np.uint8) & 252
        pixels[pixels[:,:,3] == 0] = 0
        frame = Image.fromarray(pixels)
        assert frame.getbbox() and not pixels[edge<10,3].any()
        out.paste(frame, (col*256,row*256))
out.save(art / 'fx2-qingyun.png', optimize=True)

