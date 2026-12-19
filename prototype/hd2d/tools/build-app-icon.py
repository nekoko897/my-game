"""從單張原圖建立手機主畫面圖示。"""
from pathlib import Path
from PIL import Image, ImageFilter, ImageDraw

ART = Path(__file__).resolve().parents[1] / "art"


def extend_sky(source):
    # 劍柄最遠距中心約 720 像素，縮至 340 寬後半徑小於 196。
    # 僅拉伸最外側的天空與雲層，使用相鄰共用座標避免接縫。
    def axis(start, end):
        # 逐漸降低取樣速度，保留日輪與雲朵的輪廓。
        from math import exp
        points = []
        for x in range(0, 1025, 8):
            u = (x - 512) * 1254 / 680 + 627
            if u < start:
                u = start * exp((u - start) / start)
            elif u > 1254 - end:
                u = 1254 - end * exp((1254 - end - u) / end)
            points.append(u)
        return points

    xs, ys = axis(90, 84), axis(42, 140)
    def sample(i, j):
        x, y = xs[i], ys[j]
        dx = max(0, abs(i-64)-36) / 28
        dy = max(0, abs(j-64)-38) / 26
        return (x + (627-x)*dy**2*0.32, y + (627-y)*dx**2*0.28)

    mesh = []
    for i in range(128):
        for j in range(128):
            box = i*8, j*8, i*8+8, j*8+8
            mesh.append((box, sample(i,j) + sample(i,j+1) + sample(i+1,j+1) + sample(i+1,j)))
    sky = source.transform((1024, 1024), Image.Transform.MESH, mesh,
                            Image.Resampling.BICUBIC)
    mask = Image.new("L", sky.size)
    ImageDraw.Draw(mask).rectangle((156, 154, 868, 858), fill=255)
    return Image.composite(sky, sky.filter(ImageFilter.GaussianBlur(14)),
                           mask.filter(ImageFilter.GaussianBlur(40)))


def save(image, name, size):
    path = ART / f"app-icon-{name}.png"
    image.resize((size, size), Image.Resampling.LANCZOS).save(path, optimize=True)
    if path.stat().st_size >= 500_000:
        raise ValueError(f"{path} 超過大小限制")


if __name__ == "__main__":
    original = Image.open(ART / "concept/ui/app-icon-src.png").convert("RGB")
    if original.size != (1254, 1254):
        raise ValueError("原圖尺寸已變更，請重新確認安全區")
    for size in (512, 192, 180):
        save(original, size, size)
    save(extend_sky(original), "maskable-512", 512)
