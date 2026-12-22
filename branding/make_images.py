"""Рисует оформление бота: две аватарки (640x640) и картинку описания (640x360).
Запуск: python branding/make_images.py  (нужен pillow)"""
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageFont

OUT = Path(__file__).resolve().parent
SS = 4  # суперсэмплинг для гладких краёв
FONTS = Path("/usr/share/fonts/opentype/inter")
BLACK_F = str(FONTS / "Inter-Black.otf")
BOLD_F = str(FONTS / "Inter-Bold.otf")
MED_F = str(FONTS / "Inter-Medium.otf")

GREEN = (0, 230, 118)
CYAN = (0, 210, 255)
VIOLET = (124, 77, 255)


def bezier(p0, p1, p2, p3, n=24):
    pts = []
    for i in range(n + 1):
        t = i / n
        a, b, c, d = (1 - t) ** 3, 3 * t * (1 - t) ** 2, 3 * t * t * (1 - t), t ** 3
        pts.append((a * p0[0] + b * p1[0] + c * p2[0] + d * p3[0], a * p0[1] + b * p1[1] + c * p2[1] + d * p3[1]))
    return pts


FACING_RIGHT = True  # машина едет вправо, «линии скорости» слева


def car_shape(x, y, w):
    """Силуэт современного седана сбоку: точки контура и центры колёс. (x, y) левый верх, w ширина."""
    def P(px, py):
        if FACING_RIGHT:
            px = 1 - px
        return (x + px * w, y + py * w)
    pts = []
    pts += bezier(P(0.02, 0.30), P(0.00, 0.24), P(0.02, 0.20), P(0.08, 0.19))     # нос
    pts += bezier(P(0.08, 0.19), P(0.18, 0.17), P(0.26, 0.16), P(0.32, 0.15))     # капот
    pts += bezier(P(0.32, 0.15), P(0.38, 0.10), P(0.44, 0.06), P(0.52, 0.055))    # лобовое
    pts += bezier(P(0.52, 0.055), P(0.62, 0.05), P(0.70, 0.06), P(0.76, 0.11))    # крыша
    pts += bezier(P(0.76, 0.11), P(0.82, 0.15), P(0.88, 0.16), P(0.95, 0.17))     # заднее стекло, багажник
    pts += bezier(P(0.95, 0.17), P(0.99, 0.18), P(1.00, 0.24), P(0.98, 0.30))     # корма
    pts += [P(0.98, 0.30), P(0.02, 0.30)]
    window = []
    window += bezier(P(0.36, 0.15), P(0.41, 0.105), P(0.46, 0.08), P(0.53, 0.078))
    window += bezier(P(0.53, 0.078), P(0.62, 0.075), P(0.69, 0.085), P(0.73, 0.15))
    wheels = [(P(0.215, 0.30), 0.085 * w), (P(0.785, 0.30), 0.085 * w)]
    return pts, window, wheels


def draw_car(img, x, y, w, body=(255, 255, 255), glass=(20, 24, 40), glow=None):
    pts, window, wheels = car_shape(x, y, w)
    W, H = img.size
    if glow:
        g = Image.new("L", (W, H), 0)
        ImageDraw.Draw(g).polygon(pts, fill=255)
        g = g.filter(ImageFilter.GaussianBlur(w * 0.06))
        color = Image.new("RGB", (W, H), glow)
        img.paste(color, (0, 0), g.point(lambda v: int(v * 0.8)))
    d = ImageDraw.Draw(img)
    d.polygon(pts, fill=body)
    # нижняя тень кузова
    d.polygon([(x + 0.04 * w, y + 0.255 * w), (x + 0.96 * w, y + 0.255 * w),
               (x + 0.98 * w, y + 0.30 * w), (x + 0.02 * w, y + 0.30 * w)], fill=tuple(int(c * 0.85) for c in body))
    d.polygon(window, fill=glass)
    def X(px):
        return x + (1 - px if FACING_RIGHT else px) * w
    # стойка между окнами
    d.line([(X(0.555), y + 0.075 * w), (X(0.555), y + 0.15 * w)], fill=body, width=int(w * 0.018))
    # фара и фонарь
    fx = sorted([X(0.025), X(0.075)])
    d.ellipse([fx[0], y + 0.205 * w, fx[1], y + 0.225 * w], fill=(255, 241, 170))
    rx = sorted([X(0.94), X(0.975)])
    d.rounded_rectangle([rx[0], y + 0.19 * w, rx[1], y + 0.21 * w], radius=w * 0.008, fill=(255, 82, 82))
    for (cx, cy), r in wheels:
        d.ellipse([cx - r * 1.12, cy - r * 1.12, cx + r * 1.12, cy + r * 1.12], fill=glass)  # арка
        d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=(18, 20, 30))
        d.ellipse([cx - r * 0.58, cy - r * 0.58, cx + r * 0.58, cy + r * 0.58], fill=(205, 214, 230))
        d.ellipse([cx - r * 0.18, cy - r * 0.18, cx + r * 0.18, cy + r * 0.18], fill=(90, 100, 120))


def radial_bg(W, H, base, spots):
    img = Image.new("RGB", (W, H), base)
    for (cx, cy, r, color, strength) in spots:
        m = Image.new("L", (W, H), 0)
        ImageDraw.Draw(m).ellipse([cx - r, cy - r, cx + r, cy + r], fill=int(255 * strength))
        m = m.filter(ImageFilter.GaussianBlur(r * 0.6))
        img.paste(Image.new("RGB", (W, H), color), (0, 0), m)
    return img


def linear_bg(W, H, c1, c2, diagonal=True):
    img = Image.new("RGB", (W, H))
    px = img.load()
    for yy in range(H):
        for xx in range(0, W, 1):
            t = ((xx / W) * 0.5 + (yy / H) * 0.5) if diagonal else yy / H
            px[xx, yy] = tuple(int(a + (b - a) * t) for a, b in zip(c1, c2))
    return img


def tag(img, cx, cy, h, text, fill=GREEN, color=(10, 20, 15), angle=-8):
    """Ценник со скидкой, слегка наклонённый."""
    font = ImageFont.truetype(BLACK_F, int(h * 0.62))
    tmp_d = ImageDraw.Draw(img)
    tw = tmp_d.textlength(text, font=font)
    w = tw + h * 0.9
    layer = Image.new("RGBA", (int(w + h), int(h * 2)), (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    ox, oy = h * 0.5, h * 0.5
    d.rounded_rectangle([ox, oy, ox + w, oy + h], radius=h * 0.28, fill=fill + (255,))
    d.ellipse([ox + h * 0.24, oy + h * 0.42, ox + h * 0.40, oy + h * 0.58], fill=color + (255,))
    d.text((ox + h * 0.62 + tw / 2, oy + h / 2), text, font=font, fill=color + (255,), anchor="mm")
    layer = layer.rotate(-angle, resample=Image.BICUBIC, expand=True)
    shadow = Image.new("RGBA", layer.size, (0, 0, 0, 0))
    shadow.putalpha(layer.getchannel("A").filter(ImageFilter.GaussianBlur(h * 0.15)).point(lambda v: int(v * 0.5)))
    base = img.convert("RGBA")
    pos = (int(cx - layer.width / 2), int(cy - layer.height / 2))
    base.alpha_composite(shadow, (pos[0] + int(h * 0.08), pos[1] + int(h * 0.12)))
    base.alpha_composite(layer, pos)
    return base.convert("RGB")


def speed_lines(img, x0, y0, length, n, gap, color, width):
    d = ImageDraw.Draw(img)
    for i in range(n):
        l = length * (1 - i * 0.22)
        yy = y0 + i * gap
        d.rounded_rectangle([x0 - l, yy, x0, yy + width], radius=width / 2, fill=color)


def save(img, name, size):
    img.resize(size, Image.LANCZOS).save(OUT / name, optimize=True)


def avatar_dark():
    W = 640 * SS
    img = radial_bg(W, W, (9, 10, 22), [
        (W * 0.30, W * 0.30, W * 0.45, VIOLET, 0.55),
        (W * 0.75, W * 0.75, W * 0.45, CYAN, 0.45),
    ])
    speed_lines(img, W * 0.17, W * 0.45, W * 0.10, 3, W * 0.045, (255, 255, 255), W * 0.014)
    draw_car(img, W * 0.17, W * 0.38, W * 0.68, glow=CYAN)
    img = tag(img, W * 0.40, W * 0.27, W * 0.13, "−20%", angle=-8)
    save(img, "avatar_dark.png", (640, 640))


def avatar_bright():
    W = 640 * SS
    img = linear_bg(W // 4, W // 4, (255, 94, 58), (255, 42, 122)).resize((W, W), Image.BICUBIC)
    img = radial_bg_overlay(img, W)
    speed_lines(img, W * 0.15, W * 0.50, W * 0.09, 3, W * 0.045, (255, 255, 255), W * 0.014)
    draw_car(img, W * 0.15, W * 0.43, W * 0.70, body=(255, 255, 255), glass=(70, 12, 45))
    # белый круг со стрелкой вниз: «цена ниже»
    d = ImageDraw.Draw(img)
    cx, cy, r = W * 0.64, W * 0.27, W * 0.13
    sh = Image.new("L", (W, W), 0)
    ImageDraw.Draw(sh).ellipse([cx - r, cy - r + W * 0.015, cx + r, cy + r + W * 0.015], fill=110)
    img.paste(Image.new("RGB", (W, W), (120, 10, 50)), (0, 0), sh.filter(ImageFilter.GaussianBlur(W * 0.02)))
    d = ImageDraw.Draw(img)
    d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=(255, 255, 255))
    pink = (255, 52, 100)
    aw = r * 0.34
    d.rounded_rectangle([cx - aw / 2, cy - r * 0.58, cx + aw / 2, cy + r * 0.12], radius=aw * 0.3, fill=pink)
    d.polygon([(cx - r * 0.5, cy + r * 0.0), (cx + r * 0.5, cy + r * 0.0), (cx, cy + r * 0.62)], fill=pink)
    save(img, "avatar_bright.png", (640, 640))


def radial_bg_overlay(img, W):
    m = Image.new("L", (W, W), 0)
    ImageDraw.Draw(m).ellipse([W * 0.1, W * 0.1, W * 0.9, W * 0.9], fill=90)
    m = m.filter(ImageFilter.GaussianBlur(W * 0.15))
    img.paste(Image.new("RGB", (W, W), (255, 200, 120)), (0, 0), m)
    return img


def header():
    W, H = 640 * SS, 360 * SS
    img = radial_bg(W, H, (9, 10, 22), [
        (W * 0.80, H * 0.30, H * 0.65, VIOLET, 0.55),
        (W * 0.95, H * 0.95, H * 0.55, CYAN, 0.45),
        (W * 0.05, H * 0.05, H * 0.40, (40, 60, 160), 0.35),
    ])
    # тонкая сетка
    d = ImageDraw.Draw(img)
    for gx in range(0, W, int(H * 0.09)):
        d.line([(gx, 0), (gx, H)], fill=(255, 255, 255, 0) if False else (22, 24, 40), width=SS)
    for gy in range(0, H, int(H * 0.09)):
        d.line([(0, gy), (W, gy)], fill=(22, 24, 40), width=SS)
    speed_lines(img, W * 0.62, H * 0.58, W * 0.07, 3, H * 0.05, (255, 255, 255), H * 0.016)
    draw_car(img, W * 0.62, H * 0.48, W * 0.35, glow=CYAN)
    img = tag(img, W * 0.80, H * 0.36, H * 0.14, "−20%")
    d = ImageDraw.Draw(img)
    x = W * 0.06
    big = ImageFont.truetype(BLACK_F, int(H * 0.135))
    d.text((x, H * 0.15), "ТАЧКИ", font=big, fill=(255, 255, 255))
    d.text((x, H * 0.30), "НИЖЕ РЫНКА", font=big, fill=GREEN)
    sub = ImageFont.truetype(MED_F, int(H * 0.052))
    d.text((x, H * 0.52), "Лучшие предложения", font=sub, fill=(200, 205, 230))
    d.text((x, H * 0.59), "с Авито в одной подборке", font=sub, fill=(200, 205, 230))
    chip = ImageFont.truetype(BOLD_F, int(H * 0.045))
    y = H * 0.74
    px = x
    for label in ("Сравнение с рынком", "Битые отмечены"):
        tw = d.textlength(label, font=chip)
        pad = H * 0.03
        d.rounded_rectangle([px, y, px + tw + pad * 2, y + H * 0.085], radius=H * 0.0425,
                            fill=(30, 33, 58), outline=(70, 76, 120), width=SS * 2)
        d.text((px + pad, y + H * 0.0425), label, font=chip, fill=(235, 238, 255), anchor="lm")
        px += tw + pad * 2 + H * 0.025
    save(img, "header_640x360.png", (640, 360))




# ---------- Chrome Web Store ----------

def ext_icon(size):
    """Значок расширения: тёмный скруглённый квадрат с машиной и зелёной стрелкой вниз.
    Для 128 px: рисунок 96x96 и по 16 px прозрачного поля, как требует магазин."""
    W = size * SS
    art = int(W * (96 / 128)) if size == 128 else W
    pad = (W - art) // 2
    img = Image.new("RGBA", (W, W), (0, 0, 0, 0))
    bg = radial_bg(art, art, (12, 14, 30), [(art * 0.3, art * 0.25, art * 0.6, VIOLET, 0.6),
                                            (art * 0.8, art * 0.85, art * 0.6, CYAN, 0.5)])
    mask = Image.new("L", (art, art), 0)
    ImageDraw.Draw(mask).rounded_rectangle([0, 0, art - 1, art - 1], radius=art * 0.22, fill=255)
    draw_car(bg, art * 0.09, art * 0.40, art * 0.82)
    d = ImageDraw.Draw(bg)
    cx, top, aw = art * 0.73, art * 0.10, art * 0.10
    d.rounded_rectangle([cx - aw / 2, top, cx + aw / 2, top + art * 0.17], radius=aw * 0.3, fill=GREEN)
    d.polygon([(cx - aw * 1.4, top + art * 0.14), (cx + aw * 1.4, top + art * 0.14), (cx, top + art * 0.31)], fill=GREEN)
    img.paste(bg, (pad, pad), mask)
    img.resize((size, size), Image.LANCZOS).save(OUT.parent / "extension" / "icons" / f"icon{size}.png", optimize=True)


def store_screenshot():
    """Скриншот-схема 1280x800: как пользоваться."""
    W, H = 1280 * 2, 800 * 2
    img = radial_bg(W, H, (9, 10, 22), [(W * 0.85, H * 0.2, H * 0.6, VIOLET, 0.5), (W * 0.1, H * 0.95, H * 0.5, CYAN, 0.4)])
    d = ImageDraw.Draw(img)
    d.text((W * 0.06, H * 0.08), "Как это работает", font=ImageFont.truetype(BLACK_F, int(H * 0.085)), fill=(255, 255, 255))
    steps = [
        ("1", "Пропиши запрос боту", "«солярис 2017-2020 до 900к москва»"),
        ("2", "Открой выдачу и нажми «В бота»", "Синяя кнопка внизу справа на странице"),
        ("3", "Получи топ в Telegram", "Сверху машины дешевле похожих, битые отмечены"),
    ]
    num = ImageFont.truetype(BLACK_F, int(H * 0.07))
    t1 = ImageFont.truetype(BOLD_F, int(H * 0.05))
    t2 = ImageFont.truetype(MED_F, int(H * 0.036))
    y = H * 0.27
    for n, a, b in steps:
        d.rounded_rectangle([W * 0.06, y, W * 0.94, y + H * 0.18], radius=H * 0.03, fill=(24, 27, 50), outline=(60, 66, 110), width=4)
        d.ellipse([W * 0.085, y + H * 0.035, W * 0.085 + H * 0.11, y + H * 0.145], fill=GREEN)
        d.text((W * 0.085 + H * 0.055, y + H * 0.09), n, font=num, fill=(10, 20, 15), anchor="mm")
        d.text((W * 0.085 + H * 0.15, y + H * 0.045), a, font=t1, fill=(255, 255, 255))
        d.text((W * 0.085 + H * 0.15, y + H * 0.11), b, font=t2, fill=(190, 196, 225))
        y += H * 0.22
    # кнопка как в расширении
    bx, by = W * 0.72, H * 0.545
    d.rounded_rectangle([bx, by, bx + W * 0.17, by + H * 0.075], radius=H * 0.0375, fill=(34, 158, 217))
    d.text((bx + W * 0.085, by + H * 0.0375), "В бота (50)", font=ImageFont.truetype(BOLD_F, int(H * 0.033)), fill=(255, 255, 255), anchor="mm")
    img.resize((1280, 800), Image.LANCZOS).save(OUT / "store_screenshot_1280x800.png", optimize=True)


def promo_tile():
    W, H = 440 * SS, 280 * SS
    img = radial_bg(W, H, (9, 10, 22), [(W * 0.85, H * 0.2, H * 0.7, VIOLET, 0.55), (W * 0.9, H * 1.0, H * 0.6, CYAN, 0.45)])
    draw_car(img, W * 0.52, H * 0.50, W * 0.44, glow=CYAN)
    d = ImageDraw.Draw(img)
    big = ImageFont.truetype(BLACK_F, int(H * 0.15))
    d.text((W * 0.07, H * 0.22), "ТАЧКИ", font=big, fill=(255, 255, 255))
    d.text((W * 0.07, H * 0.40), "НИЖЕ", font=big, fill=GREEN)
    d.text((W * 0.07, H * 0.58), "РЫНКА", font=big, fill=GREEN)
    img.resize((440, 280), Image.LANCZOS).save(OUT / "store_promo_440x280.png", optimize=True)


if __name__ == "__main__":
    avatar_dark()
    avatar_bright()
    header()
    (OUT.parent / "extension" / "icons").mkdir(exist_ok=True)
    for size in (16, 32, 48, 128):
        ext_icon(size)
    store_screenshot()
    promo_tile()
    print("готово:", OUT)
