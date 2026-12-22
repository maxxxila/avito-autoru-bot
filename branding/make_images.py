"""Рисует аватарку (640x640) и картинку описания (640x360) бота. Запуск: python branding/make_images.py"""
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

OUT = Path(__file__).resolve().parent
S = 2  # рисуем в 2 раза крупнее и уменьшаем, чтобы края были гладкими
FONT_BOLD = "/usr/share/fonts/opentype/inter/Inter-Bold.otf"
FONT_MED = "/usr/share/fonts/opentype/inter/Inter-Medium.otf"
TOP, BOTTOM = (11, 44, 99), (18, 132, 160)
GREEN = (46, 204, 113)
WHITE = (255, 255, 255)


def gradient(w, h):
    img = Image.new("RGB", (w, h))
    d = ImageDraw.Draw(img)
    for y in range(h):
        t = y / (h - 1)
        d.line([(0, y), (w, y)], fill=tuple(int(a + (b - a) * t) for a, b in zip(TOP, BOTTOM)))
    return img


def car(d, cx, cy, w, color=WHITE):
    """Простой силуэт легковушки, ширина w, центр (cx, cy)."""
    h = w * 0.22
    x0, x1 = cx - w / 2, cx + w / 2
    body_top = cy - h / 2
    d.rounded_rectangle([x0, body_top, x1, body_top + h], radius=h * 0.45, fill=color)
    # кабина
    d.polygon([(x0 + w * 0.22, body_top + 2), (x0 + w * 0.34, cy - h * 1.35),
               (x0 + w * 0.66, cy - h * 1.35), (x0 + w * 0.80, body_top + 2)], fill=color)
    # окна
    win = TOP
    d.polygon([(x0 + w * 0.29, body_top), (x0 + w * 0.37, cy - h * 1.12),
               (x0 + w * 0.49, cy - h * 1.12), (x0 + w * 0.49, body_top)], fill=win)
    d.polygon([(x0 + w * 0.52, body_top), (x0 + w * 0.52, cy - h * 1.12),
               (x0 + w * 0.64, cy - h * 1.12), (x0 + w * 0.73, body_top)], fill=win)
    # колёса
    r = h * 0.55
    for wx in (x0 + w * 0.24, x0 + w * 0.76):
        d.ellipse([wx - r, body_top + h - r, wx + r, body_top + h + r], fill=(20, 30, 50))
        d.ellipse([wx - r * 0.45, body_top + h - r * 0.45, wx + r * 0.45, body_top + h + r * 0.45], fill=(200, 210, 225))


def badge(d, cx, cy, r, font_size):
    d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=GREEN, outline=WHITE, width=int(r * 0.09))
    # стрелка вниз и знак процента
    f = ImageFont.truetype(FONT_BOLD, font_size)
    d.text((cx, cy - r * 0.05), "−%", font=f, fill=WHITE, anchor="mm")


def avatar():
    W = 640 * S
    img = gradient(W, W)
    d = ImageDraw.Draw(img)
    car(d, W * 0.47, W * 0.56, W * 0.62)
    badge(d, W * 0.70, W * 0.33, W * 0.13, int(W * 0.10))
    img.resize((640, 640), Image.LANCZOS).save(OUT / "avatar_640.png")


def header():
    W, H = 640 * S, 360 * S
    img = gradient(W, H)
    d = ImageDraw.Draw(img)
    car(d, W * 0.19, H * 0.56, W * 0.28)
    badge(d, W * 0.29, H * 0.33, H * 0.10, int(H * 0.08))
    title = ImageFont.truetype(FONT_BOLD, int(H * 0.115))
    sub = ImageFont.truetype(FONT_MED, int(H * 0.052))
    pill = ImageFont.truetype(FONT_MED, int(H * 0.048))
    x = W * 0.38
    d.text((x, H * 0.20), "Машины", font=title, fill=WHITE)
    d.text((x, H * 0.33), "ниже рынка", font=title, fill=WHITE)
    d.text((x, H * 0.50), "Подборка с Авито для перепродажи", font=sub, fill=(220, 236, 245))
    y = H * 0.64
    for row in (["Год и пробег", "Битые отмечены"], ["Кнопка «В бота»"]):
        px = x
        for label in row:
            tw = d.textlength(label, font=pill)
            pad = H * 0.03
            d.rounded_rectangle([px, y, px + tw + pad * 2, y + H * 0.085], radius=H * 0.04,
                                fill=None, outline=(220, 236, 245), width=S * 2)
            d.text((px + pad, y + H * 0.0425), label, font=pill, fill=WHITE, anchor="lm")
            px += tw + pad * 2 + H * 0.025
        y += H * 0.11
    img.resize((640, 360), Image.LANCZOS).save(OUT / "header_640x360.png")


if __name__ == "__main__":
    avatar()
    header()
    print("готово:", OUT)
