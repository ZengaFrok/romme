# Erzeugt die App-Symbole. Aufruf: python tools/icons.py
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont
S = 1024
im = Image.new('RGB', (S, S), '#17573f')
def card(angle, dx, color, heart):
    c = Image.new('RGBA', (S, S), (0, 0, 0, 0)); d = ImageDraw.Draw(c)
    d.rounded_rectangle((342, 270, 682, 754), 40, fill='#fffdf6', outline='#8a8a80', width=5)
    if heart:
        d.ellipse((392, 400, 522, 530), fill=color); d.ellipse((502, 400, 632, 530), fill=color)
        d.polygon([(402, 500), (622, 500), (512, 650)], fill=color)
    else:
        d.polygon([(512, 360), (612, 512), (512, 664), (412, 512)], fill=color)
    c = c.rotate(angle, resample=Image.BICUBIC, center=(512, 900))
    im.paste(c, (dx, 0), c)
card(16, 0, '#1b1b1b', False)
card(-10, 0, '#c4161c', True)
out = Path(__file__).parent.parent / 'docs' / 'icons'
for n in (192, 512): im.resize((n, n), Image.LANCZOS).save(out / f'icon-{n}.png')
