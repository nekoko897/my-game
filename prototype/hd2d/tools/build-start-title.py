from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
ART = ROOT / "art"
UI = ART / "concept/ui"
X, Y, WIDTH, HEIGHT = 350, 35, 675, 250
FEATHER = 25
PROMPT = "編輯這張封面裁切圖，完全清除原本五字及其陰影，唯一標題為「問道長生」，繁體正楷毛筆，左至右一行四字，問是門內一個口，道，長必須繁體，生。沿用原圖金箔質感、深褐描邊、立體陰影、筆勢，四字略大，整行佔畫面寬度72%、高度40%，中心對準光環中心。保持原圖寬高比和所有背景位置、天空色調、雲紋和光環不變。無其他文字。"

bg = Image.open(ROOT.parents[1] / "bg.jpg").convert("RGB")
src = Image.open(UI / "start-title-src.png").convert("RGB")
# 依原始參考裁切範圍還原比例與位置。
scaled = src.resize((768, 320), Image.Resampling.LANCZOS)
patch = scaled.crop((X-295, Y, X-295+WIDTH, Y+HEIGHT))

def opacity(x, y):
    # 右側沿屋簷上緣收窄，左側避開遠山。
    bottom = min(284, 244 + max(0, 890-x), 246 + max(0, x-420))
    distance = min(x-X, X+WIDTH-1-x, y-Y, bottom-y)
    t = max(0, min(1, distance / FEATHER))
    return round(255 * t*t*(3-2*t))

alpha = Image.new("L", patch.size)
alpha.putdata([opacity(x, y) for y in range(Y, Y+HEIGHT)
               for x in range(X, X+WIDTH)])
patch.putalpha(alpha)
output = ART / "start-title.png"
patch.save(output, optimize=True)
assert output.stat().st_size < 700000
bg.paste(patch, (X, Y), alpha)
bg.save(UI / "start-preview.png")
(UI / "start-title.txt").write_text(
    f"原圖左上角為原點，單位為像素\nx={X}, y={Y}, 寬={WIDTH}, 高={HEIGHT}\n"
    f"羽化={FEATHER}\n內建 image_gen 提示詞\n{PROMPT}\n", encoding="utf-8")
