#!/usr/bin/env python3
# Bildschirmfotos für docs/bilder/ verkleinern: Palette mit höchstens 256 Farben, gerastert (Verläufe bleiben glatt), ohne Metadaten.
# Aufruf: python3 werkzeuge/bilder-verkleinern.py <quellordner> <zielordner>   (nötig ist Pillow; Ende 1, wenn ein Bild zu groß bleibt)
import sys
from pathlib import Path
from PIL import Image

GRENZE = 250_000  # Byte je Bild

quelle, ziel = map(Path, sys.argv[1:3])
ziel.mkdir(parents=True, exist_ok=True)
zu_gross = 0
for datei in sorted(quelle.glob('*.png')):
    bild = Image.open(datei).convert('RGB')
    for farben in (256, 160, 96):
        palette = bild.quantize(farben, method=Image.Quantize.MAXCOVERAGE, kmeans=3)
        bild.quantize(palette=palette, dither=Image.Dither.FLOYDSTEINBERG).save(ziel / datei.name, optimize=True)
        groesse = (ziel / datei.name).stat().st_size
        if groesse <= GRENZE:
            break
    zu_gross += groesse > GRENZE
    print(f'{datei.name}: {datei.stat().st_size // 1000} KB → {groesse // 1000} KB, {farben} Farben')
sys.exit(1 if zu_gross else 0)
