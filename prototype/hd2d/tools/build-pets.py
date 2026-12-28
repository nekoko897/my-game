"""以 Pillow、NumPy 和 OpenCV 批次整理靈寵。加 --proof 可輸出三色檢查圖。"""
import argparse
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

ART = Path(__file__).resolve().parents[1] / "art"
SOURCE = ART / "muse-src" / "pets-1"
GREEN = {"marten", "owl", "starbeast"}


def cut(path):
    rgb = np.array(Image.open(path).convert("RGB"))
    green = path.stem in GREEN
    key = np.array((0, 255, 0) if green else (255, 0, 255), np.float32)
    if rgb.shape != (1600, 1600, 3) or not np.array_equal(rgb[0, 0], key):
        raise ValueError(f"請檢查原圖尺寸及色鍵 {path}")

    # 全圖搜尋色鍵，包含封閉空隙。只在附近計算溢色，保留內部彩繪。
    r, g, b = cv2.split(rgb.astype(np.int16))
    spill = g - np.maximum(r, b) if green else np.minimum(r, b) - g
    bg = (spill >= (95 if green else 72)).astype(np.uint8)
    edge = (cv2.dilate(bg, np.ones((17, 17), np.uint8)) != 0) & (spill > 8)
    alpha = np.full(bg.shape, 255, np.uint8)
    # 依色鍵混入比例計算透明度。
    amount = (spill[edge].astype(np.float32) - 8) / 247
    a = 1 - amount

    alpha[edge] = np.rint(255 * a)
    alpha[bg != 0] = 0
    # 封閉區的底色常偏紅，沿輪廓借用最近的實色，避免紅線。
    _, nearest = cv2.distanceTransformWithLabels(
        (alpha < 255).astype(np.uint8), cv2.DIST_L2, 5,
        labelType=cv2.DIST_LABEL_PIXEL)
    fringe = (alpha > 0) & (alpha < 255)
    rgb[fringe] = rgb[alpha == 255][nearest[fringe] - 1]

    # 依連通面積排除小碎點，留下分離的雲朵和火焰。
    _, labels, stats, _ = cv2.connectedComponentsWithStats(alpha)
    alpha[stats[:, cv2.CC_STAT_AREA][labels] < 120] = 0
    img = Image.fromarray(rgb)
    img.putalpha(Image.fromarray(alpha))
    img = img.crop(img.getbbox())
    size = tuple(round(n * 248 / max(img.size)) for n in img.size)
    img = img.convert("RGBa").resize(size, Image.Resampling.LANCZOS).convert("RGBA")
    canvas = Image.new("RGBA", (256, 256))
    canvas.paste(img, ((256 - img.width) // 2, 252 - img.height))
    return canvas


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--proof", action="store_true")
    args = parser.parse_args()
    paths = sorted(SOURCE.glob("*.png"))
    if len(paths) != 30:
        raise ValueError(f"需要 30 張靈寵原圖，目前有 {len(paths)} 張")
    if args.proof:
        sheet = Image.new("RGB", (3 * 768, 10 * 256))
    for i, path in enumerate(paths):
        pet = cut(path)
        dest = ART / f"pet-{path.stem}.png"
        # 只對超出預算的圖逐步降低色彩精度，保留完整透明度。
        original = pet
        for step in (1, 2, 3, 4, 5):
            table = [min(255, round(v / step) * step) for v in range(256)]
            pet = original.point(table * 3 + list(range(256)))
            pet.save(dest, optimize=True)
            if dest.stat().st_size <= 90000:
                break
        print(path.stem, dest.stat().st_size, pet.getbbox(), flush=True)
        if args.proof:
            for j, color in enumerate(("#171829", "#fffaf1", "#68ae48")):
                tile = Image.new("RGB", pet.size, color)
                tile.paste(pet, mask=pet)
                sheet.paste(tile, (i % 3 * 768 + j * 256, i // 3 * 256))
    if args.proof:
        sheet.save(SOURCE.parent / "pets-1-proof.png")


if __name__ == "__main__":
    main()
