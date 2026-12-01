"""Oracle indépendant (numpy, scikit-image) : python3 -I scripts/oracles/visual_cases.py tests/fixtures/visual/cases.json"""
import base64, json, math, sys
import numpy as np
from skimage.color import rgb2lab, deltaE_ciede2000

FORMATS = json.load(open('frameworks/visual-formats.json'))

def b64(a): return base64.b64encode(np.ascontiguousarray(a, dtype=np.uint8).tobytes()).decode()
def hx(c): return '#%02X%02X%02X' % tuple(int(v) for v in c)
def rgb(h): return [int(h[i:i+2], 16) for i in (1, 3, 5)]
def lin(c):
    c = np.asarray(c, dtype=np.float64) / 255
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
def lum(c):
    l = lin(c); return 0.2126 * l[..., 0] + 0.7152 * l[..., 1] + 0.0722 * l[..., 2]
def ratio(a, b):
    la, lb = float(lum(np.array(a))), float(lum(np.array(b)))
    return (max(la, lb) + 0.05) / (min(la, lb) + 0.05)

def composite(img, bg):
    a = img[..., 3:4].astype(np.int64)
    return (img[..., :3].astype(np.int64) * a + np.array(bg) * (255 - a) + 127) // 255

def reduce(img, bg, side):
    h, w = img.shape[:2]
    f = max(1, math.ceil(max(w, h) / side))
    oh, ow = math.ceil(h / f), math.ceil(w / f)
    comp = composite(img, bg); alpha = img[..., 3].astype(np.int64)
    out = np.zeros((oh, ow, 3), np.int64); oa = np.zeros((oh, ow), np.int64)
    for oy in range(oh):
        for ox in range(ow):
            blk = comp[oy*f:(oy+1)*f, ox*f:(ox+1)*f].reshape(-1, 3); n = len(blk)
            out[oy, ox] = (2 * blk.sum(0) + n) // (2 * n)
            ab = alpha[oy*f:(oy+1)*f, ox*f:(ox+1)*f]; oa[oy, ox] = (2 * ab.sum() + n) // (2 * n)
    return out, oa

def analysis(img, bg=(255, 255, 255), side=512, brand=None, brand_de=10):
    h, w = img.shape[:2]
    red, ra = reduce(img, bg, side)
    L = lum(red)
    y8 = (77 * red[..., 0] + 150 * red[..., 1] + 29 * red[..., 2] + 128) >> 8
    r, g, b = [red[..., i].astype(np.float64) for i in range(3)]
    rg, yb = r - g, 0.5 * (r + g) - b
    sharp = None
    if red.shape[0] >= 3 and red.shape[1] >= 3:
        c = y8[1:-1, 1:-1].astype(np.int64)
        lap = 4 * c - y8[:-2, 1:-1] - y8[2:, 1:-1] - y8[1:-1, :-2] - y8[1:-1, 2:]
        sharp = float(lap.astype(np.float64).var())
    ar = w / h
    tol = FORMATS['ratio_tolerance']
    formats = [dict(id=f['id'], platform=f['platform'], usage=f['usage'], meetsRecommendedSize=bool(w >= f['width'] and h >= f['height']))
               for f in FORMATS['formats'] if abs(ar - f['width'] / f['height']) / (f['width'] / f['height']) <= tol + 1e-9]
    return dict(width=w, height=h, aspectRatio=ar,
                orientation='square' if abs(ar - 1) <= tol else 'portrait' if ar < 1 else 'landscape',
                megapixels=w * h / 1e6, analyzedWidth=red.shape[1], analyzedHeight=red.shape[0],
                transparentShare=float((img[..., 3] < 255).mean() * 100), meanLuminance=float(L.mean() * 100),
                rmsContrast=float(L.std() * 100), darkClipping=float((y8 <= 7).mean() * 100), lightClipping=float((y8 >= 248).mean() * 100),
                sharpness=sharp, colorfulness=float(math.sqrt(rg.var() + yb.var()) + 0.3 * math.sqrt(rg.mean() ** 2 + yb.mean() ** 2)),
                formats=formats)

def otsu(img, region, bg=(255, 255, 255)):
    x, y, w, h = region['x'], region['y'], region['width'], region['height']
    comp = composite(img, bg)[y:y+h, x:x+w].reshape(-1, 3)
    y8 = (77 * comp[:, 0] + 150 * comp[:, 1] + 29 * comp[:, 2] + 128) >> 8
    hist = np.bincount(y8, minlength=256).astype(np.float64); n = len(y8)
    best, thr = 0.0, -1
    for t in range(255):
        w0 = hist[:t+1].sum(); w1 = n - w0
        if w0 == 0 or w1 == 0: continue
        m0 = (np.arange(t+1) * hist[:t+1]).sum() / w0; m1 = (np.arange(t+1, 256) * hist[t+1:]).sum() / w1
        v = w0 * w1 * (m0 - m1) ** 2
        if v > best: best, thr = v, t
    def mean(mask):
        sel = comp[mask]; c = len(sel); return [int(v) for v in (2 * sel.sum(0) + c) // (2 * c)], c
    if thr == -1:
        m, _ = mean(np.ones(n, bool)); return dict(separable=False, ratio=1, dark=hx(m), light=hx(m), darkShare=100, threshold=255)
    d, dc = mean(y8 <= thr); l, _ = mean(y8 > thr)
    return dict(separable=True, ratio=ratio(d, l), dark=hx(d), light=hx(l), darkShare=dc / n * 100, threshold=thr)

def rgba(h, w, color, alpha=255):
    a = np.zeros((h, w, 4), np.uint8); a[..., :3] = color; a[..., 3] = alpha; return a

images = []
def add(id, img, options=None, palette=None, brand=None, region_cases=()):
    opts = options or {}
    bg = rgb(opts.get('background', '#FFFFFF'))
    exp = analysis(img, bg, opts.get('analysisSide', 512))
    if palette is not None: exp['palette'] = palette
    if brand is not None: exp.update(brand)
    regions = [dict(region=r, expected=otsu(img, r, bg)) for r in region_cases]
    images.append(dict(id=id, width=img.shape[1], height=img.shape[0], rgba=b64(img), options=opts, expected=exp, regions=regions))

add('rouge-uni', rgba(6, 8, (255, 0, 0)), palette=[dict(hex='#FF0000', share=100)])
three = np.zeros((10, 10, 4), np.uint8); three[..., 3] = 255
three[:5, :, :3] = rgb('#041B3D'); three[5:8, :, :3] = rgb('#6540F5'); three[8:, :, :3] = rgb('#59DFBE')
add('trois-couleurs-de-marque', three, {'paletteSize': 3, 'brandColors': ['#041b3d', '#6540F5', '#59DFBE', '#4699F5']},
    palette=[dict(hex='#041B3D', share=50), dict(hex='#6540F5', share=30), dict(hex='#59DFBE', share=20)],
    brand=dict(brandCoverage=100, brandMatches=[dict(hex=h, share=s, nearestBrand=h, deltaE=0) for h, s in [('#041B3D', 50), ('#6540F5', 30), ('#59DFBE', 20)]]))
half = rgba(8, 8, (0, 0, 0)); half[:, 4:, 3] = 0; half[:, 4:, :3] = (12, 200, 99)
add('moitie-transparente', half, palette=[dict(hex='#000000', share=100)])
chk = np.zeros((16, 16, 4), np.uint8); chk[..., 3] = 255
chk[(np.add.outer(np.arange(16), np.arange(16)) % 2) == 0, :3] = 255
add('damier', chk, region_cases=[dict(x=2, y=2, width=8, height=8)])
grad = np.zeros((30, 40, 4), np.uint8); grad[..., 3] = 255; grad[..., :3] = (np.arange(40) * 6)[None, :, None]
add('degrade-reduit', grad, {'analysisSide': 16})
rng = np.random.default_rng(20261201)
noise = rng.integers(0, 256, size=(18, 24, 4), dtype=np.uint8)
add('bruit-fond-noir', noise, {'background': '#000000', 'paletteSize': 5})
txt = rgba(20, 30, (255, 255, 255)); txt[7:9, 6:24, :3] = 0; txt[11:13, 6:18, :3] = 0
add('texte-noir', txt, region_cases=[dict(x=5, y=5, width=20, height=10), dict(x=0, y=0, width=30, height=4)])
vio = rgba(20, 30, (255, 255, 255)); vio[8:12, 4:26, :3] = rgb('#6540F5')
add('texte-violet', vio, region_cases=[dict(x=2, y=6, width=26, height=8)])
add('portrait-4-5', rgba(25, 20, (200, 200, 200)))

colors = ['#041B3D', '#4699F5', '#6540F5', '#59DFBE', '#FFFFFF', '#000000', '#767676', '#D5283B', '#FFC857', '#0C6DDA', '#808080', '#123456']
pairs = [(a, b) for i, a in enumerate(colors) for b in colors[i+1:]]
lab = lambda h: rgb2lab(np.array([[rgb(h)]], dtype=np.float64) / 255)[0, 0]
colors_out = [dict(a=a, b=b, contrast=ratio(rgb(a), rgb(b)), deltaE=float(deltaE_ciede2000(lab(a), lab(b)))) for a, b in pairs]
labs = [dict(hex=h, lab=[float(v) for v in lab(h)]) for h in colors]
# Paires de Sharma et al. (2005) : référence publiée de CIEDE2000, recalculée par scikit-image.
sharma = [((50, 2.6772, -79.7751), (50, 0, -82.7485)), ((50, 0, 0), (50, -1, 2)), ((50, 2.5, 0), (56, -27, -3)),
          ((60.2574, -34.0099, 36.2677), (60.4626, -34.1751, 39.4387)), ((22.7233, 20.0904, -46.694), (23.0331, 14.973, -42.5619)),
          ((50, 2.5, 0), (50, 0, -2.5)), ((50, -0.001, 2.49), (50, 0.0009, -2.49))]
sharma_out = [dict(lab1=list(a), lab2=list(b), deltaE=float(deltaE_ciede2000(np.array(a, float), np.array(b, float)))) for a, b in sharma]

def fm(w, h):
    ar = w / h; tol = FORMATS['ratio_tolerance']
    return [dict(id=f['id'], platform=f['platform'], usage=f['usage'], meetsRecommendedSize=bool(w >= f['width'] and h >= f['height']))
            for f in FORMATS['formats'] if abs(ar - f['width'] / f['height']) / (f['width'] / f['height']) <= tol + 1e-9]
format_cases = [dict(width=w, height=h, expected=fm(w, h)) for w, h in [(1080, 1350), (540, 675), (1080, 1080), (1200, 628), (1920, 1080), (1080, 1920), (851, 315), (1000, 700)]]

errors = [
    dict(id='largeur-nulle', width=0, height=4, length=0),
    dict(id='longueur-incoherente', width=4, height=4, length=60),
    dict(id='trop-grande', width=9000, height=2, length=72000),
    dict(id='palette-invalide', width=2, height=2, length=16, options={'paletteSize': 13}),
    dict(id='couleur-de-marque-invalide', width=2, height=2, length=16, options={'brandColors': ['#12345G']}),
    dict(id='fond-invalide', width=2, height=2, length=16, options={'background': 'blanc'}),
    dict(id='zone-hors-image', width=4, height=4, length=64, region={'x': 2, 'y': 2, 'width': 3, 'height': 1}),
]
out = dict(description='Cas de référence du moteur visuel ; valeurs calculées par un oracle indépendant (numpy, scikit-image). Images RGBA en base64.',
           images=images, colors=colors_out, labs=labs, sharma=sharma_out, formats=format_cases, errors=errors)
json.dump(out, open(sys.argv[1], 'w'), ensure_ascii=False, indent=1); open(sys.argv[1], 'a').write('\n')
print(len(images), 'images,', len(colors_out), 'paires de couleurs,', len(format_cases), 'formats,', len(errors), 'erreurs')
