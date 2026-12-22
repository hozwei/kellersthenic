#!/usr/bin/env python3
# Erzeugt die PNG-Symbole der installierten App aus web/icon.svg (Pfad des K, Farben): python3 werkzeuge/symbole.py
# iOS nimmt für den Startbildschirm nur PNG (apple-touch-icon, ohne eigene Rundung); Android braucht dazu ein Symbol, dessen
# Zeichen in der sicheren Zone liegt (maskable). Nötig ist Pillow; die Ergebnisse in web/symbole/ gehören zum Quelltext.
import re
from pathlib import Path
from PIL import Image, ImageDraw

WEB = Path(__file__).resolve().parent.parent / 'web'
svg = (WEB / 'icon.svg').read_text(encoding='utf8')
hintergrund = re.search(r'<rect[^>]*fill="(#[0-9A-Fa-f]{6})"', svg).group(1)
zeichen = re.search(r'<path fill="(#[0-9A-Fa-f]{6})" d="([^"]+)"', svg)
radius = float(re.search(r'rx="([\d.]+)"', svg).group(1)) / 32
versatz = [float(x) for x in re.search(r'translate\(([\d.]+) ([\d.]+)\)', svg).groups()]


def punkte(d):
    """Eckpunkte des Pfads (nur M, L, H, V und Z)."""
    x = y = 0
    out = []
    for befehl, rest in re.findall(r'([MLHVZ])([^MLHVZ]*)', d):
        z = [float(n) for n in re.findall(r'-?[\d.]+', rest)]
        if befehl in 'ML':
            for i in range(0, len(z), 2):
                x, y = z[i], z[i + 1]
                out.append((x, y))
        elif befehl == 'H':
            x = z[0]; out.append((x, y))
        elif befehl == 'V':
            y = z[0]; out.append((x, y))
    return [(px + versatz[0], py + versatz[1]) for px, py in out]


def symbol(kante, massstab=1.0, rund=False):
    g = 8  # Überabtastung für glatte Schrägen
    n = kante * g
    bild = Image.new('RGBA', (n, n), (0, 0, 0, 0))
    z = ImageDraw.Draw(bild)
    if rund:
        z.rounded_rectangle((0, 0, n - 1, n - 1), radius * n, fill=hintergrund)
    else:
        z.rectangle((0, 0, n, n), fill=hintergrund)
    f = n / 32
    z.polygon([((x - 16) * massstab * f + n / 2, (y - 16) * massstab * f + n / 2) for x, y in punkte(zeichen.group(2))], fill=zeichen.group(1))
    bild = bild.resize((kante, kante), Image.LANCZOS)
    return bild if rund else bild.convert('RGB')


ziel = WEB / 'symbole'
ziel.mkdir(exist_ok=True)
symbol(180, .94).save(ziel / 'apple-touch-icon.png', optimize=True)
symbol(192, rund=True).save(ziel / 'symbol-192.png', optimize=True)
symbol(512, rund=True).save(ziel / 'symbol-512.png', optimize=True)
symbol(512, .8).save(ziel / 'symbol-maske-512.png', optimize=True)
for p in sorted(ziel.iterdir()):
    print(p.name, p.stat().st_size, 'Byte')
