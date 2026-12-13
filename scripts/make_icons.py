# アプリアイコン・起動画面用画像を生成する（python3 scripts/make_icons.py）
from PIL import Image, ImageDraw

BLUE = (37, 99, 235)
WHITE = (255, 255, 255)
S = 4  # 4倍で描いて縮小し、輪郭を滑らかにする


def pictogram(d, cx, cy, h, color):
    """男女のトイレピクトグラムを (cx, cy) 中心・高さ h で描く"""
    u = h / 20
    for dx, dress in ((-4.2, False), (4.2, True)):
        x = cx + dx * u
        top = cy - 10 * u
        d.ellipse([x - 1.7 * u, top, x + 1.7 * u, top + 3.4 * u], fill=color)
        if dress:
            # 女性：台形のスカート＋脚
            d.polygon([(x - 1.4 * u, top + 4.2 * u), (x + 1.4 * u, top + 4.2 * u),
                       (x + 3.0 * u, top + 12.5 * u), (x - 3.0 * u, top + 12.5 * u)], fill=color)
            for lx in (-1.0, 0.3):
                d.rectangle([x + lx * u, top + 12.5 * u, x + (lx + 0.7) * u, top + 20 * u], fill=color)
        else:
            # 男性：胴体＋脚
            d.rounded_rectangle([x - 2.3 * u, top + 4.2 * u, x + 2.3 * u, top + 12 * u], radius=0.9 * u, fill=color)
            for lx in (-2.0, 0.3):
                d.rectangle([x + lx * u, top + 11 * u, x + (lx + 1.7) * u, top + 20 * u], fill=color)
    # 中央の仕切り線
    d.rectangle([cx - 0.35 * u, cy - 10 * u, cx + 0.35 * u, cy + 10 * u], fill=color)


def pin(d, cx, cy, r, color):
    """地図のピン形（円＋下向きの先端）"""
    import math
    tip = r * 1.65
    # 先端から円への接点を求め、段差なくつなぐ
    a = math.acos(r / tip)
    pts = [(cx + r * math.sin(a) * sgn, cy + r * math.cos(a)) for sgn in (-1, 1)]
    d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=color)
    d.polygon([pts[0], pts[1], (cx, cy + tip)], fill=color)


def icon(size, bg, with_bg=True, mono=False, scale=1.0):
    n = size * S
    img = Image.new('RGBA', (n, n), bg + (255,) if with_bg else (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    cx, cy, r = n / 2, n * 0.42, n * 0.27 * scale
    pin_color = WHITE if (with_bg or mono) else BLUE
    pin(d, cx, cy, r, pin_color)
    inner = (0, 0, 0, 0) if mono else (BLUE if pin_color == WHITE else WHITE)
    pictogram(d, cx, cy + r * 0.03, r * 1.15, inner)
    return img.resize((size, size), Image.LANCZOS)


# iOS / 共通アイコン（透過なし）
icon(1024, BLUE).convert('RGB').save('assets/icon.png')
# 起動画面（背景色は app.json で指定、透過）
icon(1024, BLUE, with_bg=False).save('assets/splash-icon.png')
# Android アダプティブアイコン（セーフゾーンに収まるよう縮小）
icon(512, BLUE, with_bg=False, scale=0.62).save('assets/android-icon-foreground.png')
Image.new('RGBA', (512, 512), BLUE + (255,)).save('assets/android-icon-background.png')
icon(432, BLUE, with_bg=False, mono=True, scale=0.62).save('assets/android-icon-monochrome.png')
icon(48, BLUE).save('assets/favicon.png')
print('ok')
