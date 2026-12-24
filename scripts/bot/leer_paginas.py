#!/usr/bin/env python3
"""
Lee las paginas del catalogo online como imagen (OCR), con el lugar de cada texto.

    python3 scripts/bot/leer_paginas.py paginas.json salida.json

paginas.json: [{ "linea": "unlock", "n": 10, "url": "https://..." }]
Sale lo mismo que da pdf.js (ver lib/ciclo/leer/pdf.js): [{ linea, n, ancho, alto,
items: [{ x, y, s }] }], con el alto llevado a 590 como el PDF. Asi los lectores
del PDF sirven tal cual. Necesita: pip install rapidocr-onnxruntime pillow
"""
import io, json, os, sys, urllib.request
from concurrent.futures import ProcessPoolExecutor

ALTO = 590
SITIOS = ('https://peiperless.sfo2.cdn.digitaloceanspaces.com/',)
MAXIMO = 15 * 1024 * 1024
motor = None


def leer(p):
    global motor
    import numpy as np
    from PIL import Image
    from rapidocr_onnxruntime import RapidOCR
    if motor is None:
        motor = RapidOCR(intra_op_num_threads=1)
    if not p['url'].startswith(SITIOS):
        raise ValueError(f"direccion inesperada: {p['url']}")
    r = urllib.request.urlopen(urllib.request.Request(p['url'], headers={'User-Agent': 'Mozilla/5.0'}), timeout=60)
    im = Image.open(io.BytesIO(r.read(MAXIMO))).convert('RGB')
    w, h = im.size
    k = ALTO / h
    grande = im.resize((w * 2, h * 2), Image.LANCZOS)
    items, vistos = [], set()
    # En franjas que se pisan: el OCR achica la imagen y pierde la letra chica.
    for y0 in (0, int(h * 0.6), int(h * 1.2)):
        franja = grande.crop((0, y0, w * 2, min(h * 2, y0 + int(h * 0.8))))
        res, _ = motor(np.array(franja))
        for caja, texto, _conf in res or []:
            x = min(q[0] for q in caja) / 2 * k
            y = (max(q[1] for q in caja) + y0) / 2 * k  # la linea de base, como pdf.js
            clave = (texto, round(x / 6), round(y / 6))
            if clave in vistos:
                continue
            vistos.add(clave)
            items.append({'x': round(x), 'y': round(y), 's': texto})
    return {'linea': p['linea'], 'n': p['n'], 'ancho': round(w * k), 'alto': ALTO, 'items': items}


if __name__ == '__main__':
    if len(sys.argv) != 3:
        raise SystemExit(__doc__)
    paginas = json.load(open(sys.argv[1]))
    with ProcessPoolExecutor(os.cpu_count()) as grupo:
        salida = list(grupo.map(leer, paginas))
    json.dump(salida, open(sys.argv[2], 'w'), ensure_ascii=False)
    print(f"{len(salida)} paginas, {sum(len(p['items']) for p in salida)} textos")
