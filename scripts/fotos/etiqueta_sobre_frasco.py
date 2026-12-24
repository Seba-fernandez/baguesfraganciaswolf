#!/usr/bin/env python3
"""
Un frasco Bagués de 50 ml en alta cuando la proveedora no publica su PNG.

El frasco es siempre el mismo (vidrio, tapa de madera, plaquita): cambia la
etiqueta. Se toma un frasco transparente en alta de bagues.com.ar y se le pone
la etiqueta REAL del perfume, recortada de la pagina del catalogo online.

    python3 scripts/fotos/etiqueta_sobre_frasco.py FRASCO.png PAGINA.jpg x0,y0,x1,y1 SALIDA.png [--plata]

x0,y0,x1,y1: la etiqueta en la pagina, sin contar la plaquita. --plata: la
plaquita es plateada y no dorada.
"""
import sys
import numpy as np
from PIL import Image, ImageFilter

# Donde esta la etiqueta y la plaquita en los PNG de 3543 x 3543 ("..._frasco_frente_montaje").
ETIQUETA = (1404, 1323, 2141, 2452)
PLAQUITA = (1675, 2403, 1874, 2501)


def main(frasco, pagina, caja, salida, plata):
    base = Image.open(frasco).convert('RGBA')
    x0, y0, x1, y1 = ETIQUETA
    et = Image.open(pagina).convert('RGB').crop(caja)
    et = et.resize((x1 - x0, y1 - y0), Image.LANCZOS).filter(ImageFilter.UnsharpMask(radius=7, percent=90, threshold=2))
    px0, py0, px1, py1 = PLAQUITA
    placa = base.crop(PLAQUITA)
    if plata:
        a = np.asarray(placa).astype(np.float32)
        gris = a[..., :3].mean(-1, keepdims=True)
        a[..., :3] = np.clip((gris - gris.mean()) * 0.8 + 196, 0, 255)
        placa = Image.fromarray(a.astype(np.uint8))
    base.paste(et, (x0, y0))
    base.paste(placa, (px0, py0))
    base = base.crop(base.getbbox())
    base.thumbnail((1200, 1800), Image.LANCZOS)  # sobra para los 1200 px de alto de la foto
    base.save(salida, optimize=True)
    print(salida, base.size)


if __name__ == '__main__':
    if len(sys.argv) < 5:
        raise SystemExit(__doc__)
    main(sys.argv[1], sys.argv[2], tuple(int(v) for v in sys.argv[3].split(',')), sys.argv[4], '--plata' in sys.argv)
