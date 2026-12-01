#!/usr/bin/env python3
"""Reconstruction vectorielle MESURÉE du symbole Stratéo (S ruban) à partir du PNG original.

Aucun dessin à main levée : les contours et les couleurs proviennent des pixels de
design/branding/symbole_original_reference.png. Le résultat est une PROPOSITION soumise à
la validation du propriétaire (CLAUDE.md : ne pas modifier le logo).

Étapes : agrandissement ×8 (Lanczos) → séparation fond / ruban arrière / rubans avant (teinte)
→ le ruban bleu tourné de 180° sert de gabarit pour séparer le ruban menthe du pli droit →
contours sous-pixel → courbes de Bézier (angles vifs conservés, tangentes bornées) → dégradés
linéaires échantillonnés le long de l'axe principal de chaque zone.

Dépendances (développement) : numpy, opencv-python-headless, scikit-image, Pillow.
Usage : python3 -I scripts/logo/vectoriser_symbole.py <png> <dossier_sortie>
"""
import json
import sys
from pathlib import Path

import cv2
import numpy as np
from PIL import Image
from skimage import measure

S = 8


def largest(mask):
    n, lab, st, _ = cv2.connectedComponentsWithStats(mask.astype(np.uint8), 8)
    return (lab == 1 + np.argmax(st[1:, cv2.CC_STAT_AREA])).astype(np.uint8) if n > 1 else mask.astype(np.uint8)


def clean(mask, r=16):
    k = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (r, r))
    return cv2.morphologyEx(cv2.morphologyEx(mask, cv2.MORPH_OPEN, k), cv2.MORPH_CLOSE, k)


def segment(png):
    im = Image.open(png).convert('RGB')
    w, h = im.size
    big = np.array(im.resize((w * S, h * S), Image.LANCZOS)).astype(np.float32)
    border = np.concatenate([big[0], big[-1], big[:, 0], big[:, -1]])
    bg = np.median(border, axis=0)
    fg = (np.linalg.norm(big - bg, axis=2) > 60).astype(np.uint8)
    fg = cv2.morphologyEx(fg, cv2.MORPH_OPEN, np.ones((5, 5), np.uint8))
    hsv = cv2.cvtColor(np.clip(big, 0, 255).astype(np.uint8), cv2.COLOR_RGB2HSV_FULL).astype(np.float32)
    hue, sat, val = hsv[..., 0] * 360 / 255, hsv[..., 1] / 255, hsv[..., 2] / 255
    close = np.ones((9, 9), np.uint8)
    blue = cv2.morphologyEx(largest((hue >= 198) & (hue <= 226) & (val > 0.80) & (sat > 0.55) & (fg == 1)), cv2.MORPH_CLOSE, close)
    mint = cv2.morphologyEx(largest((hue >= 150) & (hue <= 192) & (sat > 0.42) & (val > 0.70) & (fg == 1)), cv2.MORPH_CLOSE, close)
    # Centre de symétrie (rotation 180°) maximisant le recouvrement de la silhouette.
    ys, xs = np.nonzero(fg)
    best = None
    for dx in range(-24, 25, 4):
        for dy in range(-24, 25, 4):
            c = (float(xs.mean() + dx), float(ys.mean() + dy))
            r = cv2.warpAffine(fg, cv2.getRotationMatrix2D(c, 180, 1.0), fg.shape[::-1], flags=cv2.INTER_NEAREST)
            iou = (r & fg).sum() / (r | fg).sum()
            if best is None or iou > best[0]:
                best = (iou, c)
    rb = cv2.warpAffine(blue, cv2.getRotationMatrix2D(best[1], 180, 1.0), blue.shape[::-1], flags=cv2.INTER_NEAREST)
    mint = cv2.morphologyEx(largest(mint & cv2.dilate(rb, np.ones((17, 17), np.uint8))), cv2.MORPH_CLOSE, np.ones((15, 15), np.uint8))
    return big, fg, blue, mint, bg, (w, h), best[0]


def contour(mask, blur=14):
    m = cv2.GaussianBlur(mask.astype(np.float32), (0, 0), blur / 3)
    c = max(measure.find_contours(m, 0.5), key=len)
    return np.stack([c[:, 1], c[:, 0]], 1)[:-1]


def to_path(pts):
    poly = cv2.approxPolyDP(pts.astype(np.float32).reshape(-1, 1, 2), 1.4, True).reshape(-1, 2).astype(np.float64)
    n = len(poly)
    sharp = []
    for i in range(n):
        v1, v2 = poly[i] - poly[i - 1], poly[(i + 1) % n] - poly[i]
        cos = np.dot(v1, v2) / (np.linalg.norm(v1) * np.linalg.norm(v2) + 1e-9)
        sharp.append(np.degrees(np.arccos(np.clip(cos, -1, 1))) > 40)
    P = poly / S

    def tangent(prev, cur, nxt):
        d = nxt - prev
        nd = np.linalg.norm(d)
        return np.zeros(2) if nd < 1e-9 else d / nd * min(nd / 6, 0.5 * min(np.linalg.norm(cur - prev), np.linalg.norm(nxt - cur)))

    f = lambda p: f'{p[0]:.2f} {p[1]:.2f}'
    d = [f'M{f(P[0])}']
    for i in range(n):
        p0, p1, p2, p3 = P[i - 1], P[i], P[(i + 1) % n], P[(i + 2) % n]
        c1 = p1 + (np.zeros(2) if sharp[i] else tangent(p0, p1, p2))
        c2 = p2 - (np.zeros(2) if sharp[(i + 1) % n] else tangent(p1, p2, p3))
        d.append(f'C{f(c1)} {f(c2)} {f(p2)}')
    return ' '.join(d + ['Z'])


def gradient(big, mask, nbins):
    ys, xs = np.nonzero(mask)
    pts = np.stack([xs, ys], 1).astype(np.float64)
    mu = pts.mean(0)
    ax = np.linalg.svd(pts - mu, full_matrices=False)[2][0]
    ax = ax if ax[0] >= 0 else -ax
    t = (pts - mu) @ ax
    t0, t1 = np.percentile(t, 1), np.percentile(t, 99)
    stops = []
    for k in range(nbins):
        sel = (t >= t0 + (t1 - t0) * k / nbins) & (t < t0 + (t1 - t0) * (k + 1) / nbins)
        c = np.median(big[ys[sel], xs[sel]], 0)
        stops.append(((k + 0.5) / nbins, '#%02X%02X%02X' % tuple(int(round(v)) for v in c)))
    p0, p1 = (mu + ax * t0) / S, (mu + ax * t1) / S
    return {'x1': p0[0], 'y1': p0[1], 'x2': p1[0], 'y2': p1[1], 'stops': stops}


def svg(shapes, grads, viewbox, background=None):
    def lg(i, g):
        st = ''.join(f'<stop offset="{o:.3f}" stop-color="{c}"/>' for o, c in g['stops'])
        return (f'<linearGradient id="{i}" gradientUnits="userSpaceOnUse" x1="{g["x1"]:.2f}" y1="{g["y1"]:.2f}" '
                f'x2="{g["x2"]:.2f}" y2="{g["y2"]:.2f}">{st}</linearGradient>')
    bg = f'<rect x="-1000" y="-1000" width="3000" height="3000" fill="{background}"/>' if background else ''
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{viewbox}" role="img" aria-labelledby="titre">\n'
            f'<title id="titre">Stratéo</title>\n<defs>{lg("g-ruban", grads["ruban"])}{lg("g-bleu", grads["bleu"])}'
            f'{lg("g-menthe", grads["menthe"])}<clipPath id="decoupe"><path d="{shapes["silhouette"]}"/></clipPath></defs>\n{bg}'
            f'<path fill="url(#g-ruban)" d="{shapes["silhouette"]}"/>\n'
            f'<g clip-path="url(#decoupe)"><path fill="url(#g-bleu)" d="{shapes["bleu"]}"/>\n'
            f'<path fill="url(#g-menthe)" d="{shapes["menthe"]}"/></g>\n</svg>\n')


def main(png, out):
    big, fg, blue, mint, bg, (w, h), sym = segment(png)
    blue_v = cv2.dilate(clean(blue), np.ones((9, 9), np.uint8))
    mint_v = cv2.dilate(clean(mint), np.ones((9, 9), np.uint8))
    shapes = {'silhouette': to_path(contour(clean(fg, 10))), 'bleu': to_path(contour(blue_v)), 'menthe': to_path(contour(mint_v))}
    erode = lambda m: cv2.erode(m, np.ones((9, 9), np.uint8))
    back = erode(((fg == 1) & (blue == 0) & (mint == 0)).astype(np.uint8))
    grads = {'bleu': gradient(big, erode(blue), 8), 'menthe': gradient(big, erode(mint), 8), 'ruban': gradient(big, back, 12)}
    ys, xs = np.nonzero(fg)
    x0, y0 = np.floor(xs.min() / S - 2), np.floor(ys.min() / S - 2)
    vb = f'{x0:.0f} {y0:.0f} {np.ceil(xs.max() / S + 2) - x0:.0f} {np.ceil(ys.max() / S + 2) - y0:.0f}'
    out = Path(out)
    out.mkdir(parents=True, exist_ok=True)
    (out / 'symbole.svg').write_text(svg(shapes, grads, vb))
    bgc = '#%02X%02X%02X' % tuple(int(v) for v in bg)
    (out / 'symbole-comparaison.svg').write_text(svg(shapes, grads, f'0 0 {w} {h}', bgc))
    json.dump({'symetrie_iou': round(float(sym), 4), 'viewBox': vb, 'fond': bgc}, open(out / 'mesures.json', 'w'), indent=2)
    print(f'✓ {out}/symbole.svg (viewBox {vb}) ; symétrie 180° IoU {sym:.4f}')


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
