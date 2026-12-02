#!/usr/bin/env python3
"""Jeux d'essai de l'extraction des images de pages (PDF scannés, ADR-0047), communs au Web et à Android.

Chaque PDF est construit à la main (bibliothèque standard seulement) pour couvrir un cas précis : image JPEG transmise
telle quelle, filtres enchaînés, prédicteurs PNG et TIFF, image binaire inversée, couleurs (RVB, CMJN, ICC, indexée,
espace nommé), rotation (matrice et /Rotate héritée), choix de la plus grande image (formulaire, image trop petite ou
non prise en charge écartée), pages sans image lisible, limite de pages, fichier protégé, « bombe » de compression.

Le résultat attendu (expected.json) est calculé ici, indépendamment des lecteurs : niveaux de gris par formules
entières, rotations par transposition de listes. Les pixels sont résumés par leur empreinte SHA-256.

Usage : python3 -I scripts/pdf/generer_fixtures_images.py
"""
import hashlib
import json
import os
import zlib

RACINE = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
SORTIE = os.path.join(RACINE, 'tests', 'fixtures', 'imports', 'pdf-images')
ENTETE = b'%PDF-1.7\n%\xe2\xe3\xcf\xd3\n'


def b(texte: str) -> bytes:
    return texte.encode('latin-1')


def flux(dictionnaire: str, donnees: bytes) -> bytes:
    return f'<< {dictionnaire} /Length {len(donnees)} >>\nstream\n'.encode('latin-1') + donnees + b'\nendstream'


def pdf(objets: list[tuple[int, bytes]], fin: str = '') -> bytes:
    out = bytearray(ENTETE)
    positions: dict[int, int] = {}
    for numero, corps in objets:
        positions[numero] = len(out)
        out += f'{numero} 0 obj\n'.encode('latin-1') + corps + b'\nendobj\n'
    debut = len(out)
    taille = max(positions) + 1
    out += f'xref\n0 {taille}\n'.encode('latin-1') + b'0000000000 65535 f \n'
    for i in range(1, taille):
        out += (f'{positions[i]:010d} 00000 n \n' if i in positions else '0000000000 65535 f \n').encode('latin-1')
    out += f'trailer\n<< /Size {taille} /Root 1 0 R {fin}>>\nstartxref\n{debut}\n%%EOF\n'.encode('latin-1')
    return bytes(out)


def document(pages: list[dict], extra: list[tuple[int, bytes]] | None = None, pages_attrs: str = '', fin: str = '') -> bytes:
    """pages : {'contenu': bytes, 'ressources': str, 'attrs': str} ; objets supplémentaires numérotés à partir de 100."""
    objets = [(1, b'<< /Type /Catalog /Pages 2 0 R >>')]
    kids = ' '.join(f'{10 + 2 * i} 0 R' for i in range(len(pages)))
    objets.append((2, b(f'<< /Type /Pages /Kids [{kids}] /Count {len(pages)} {pages_attrs}>>')))
    for i, p in enumerate(pages):
        n = 10 + 2 * i
        objets.append((n, b(f'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << {p.get("ressources", "")} >> '
                            f'/Contents {n + 1} 0 R {p.get("attrs", "")}>>')))
        objets.append((n + 1, flux('', p['contenu'])))
    return pdf(objets + (extra or []), fin)


def sha(donnees: bytes) -> str:
    return hashlib.sha256(donnees).hexdigest()


# ---------------------------------------------------------------------------------------------------------------------
# Pixels et références indépendantes

def motif(largeur: int, hauteur: int, graine: int) -> list[list[int]]:
    """Valeurs 0–255 déterministes, sans symétrie (pour que toute rotation se voie)."""
    return [[(x * 7 + y * 13 + graine * 31 + (x * y) % 11) % 256 for x in range(largeur)] for y in range(hauteur)]


def gris(r: int, v: int, bl: int) -> int:
    return (299 * r + 587 * v + 114 * bl + 500) // 1000


def cmjn_gris(c: int, m: int, j: int, k: int) -> int:
    return gris(((255 - c) * (255 - k) + 127) // 255, ((255 - m) * (255 - k) + 127) // 255, ((255 - j) * (255 - k) + 127) // 255)


def tourner(lignes: list[list[int]], degres: int) -> list[list[int]]:
    """Rotation dans le sens horaire, par transposition de listes."""
    for _ in range((degres // 90) % 4):
        lignes = [list(l) for l in zip(*lignes[::-1])]
    return lignes


def resume_gris(page: int, lignes: list[list[int]]) -> list:
    return [page, 'gray', len(lignes[0]), len(lignes), 0, sha(bytes(v for l in lignes for v in l))]


def paeth(a: int, b_: int, c: int) -> int:
    p = a + b_ - c
    pa, pb, pc = abs(p - a), abs(p - b_), abs(p - c)
    if pa <= pb and pa <= pc:
        return a
    return b_ if pb <= pc else c


def predire_png(lignes: list[bytes], octets_par_pixel: int) -> bytes:
    """Prédicteurs PNG : un type de filtre par ligne, en cycle (aucun, gauche, haut, moyenne, Paeth)."""
    out = bytearray()
    precedente = bytes(len(lignes[0]))
    for y, ligne in enumerate(lignes):
        t = y % 5
        out.append(t)
        for i, v in enumerate(ligne):
            g = ligne[i - octets_par_pixel] if i >= octets_par_pixel else 0
            h = precedente[i]
            gh = precedente[i - octets_par_pixel] if i >= octets_par_pixel else 0
            pred = [0, g, h, (g + h) // 2, paeth(g, h, gh)][t]
            out.append((v - pred) % 256)
        precedente = ligne
    return bytes(out)


def predire_tiff(lignes: list[bytes], couleurs: int) -> bytes:
    out = bytearray()
    for ligne in lignes:
        for i, v in enumerate(ligne):
            out.append((v - ligne[i - couleurs]) % 256 if i >= couleurs else v)
    return bytes(out)


def run_length(donnees: bytes) -> bytes:
    """Codage RunLength (répétitions de 3 octets au moins, sinon littéraux)."""
    out = bytearray()
    i = 0
    while i < len(donnees):
        j = i
        while j < len(donnees) and j - i < 128 and donnees[j] == donnees[i]:
            j += 1
        if j - i >= 3:
            out += bytes([257 - (j - i), donnees[i]])
            i = j
            continue
        k = i
        while k < len(donnees) and k - i < 128 and not (k + 2 < len(donnees) and donnees[k] == donnees[k + 1] == donnees[k + 2]):
            k += 1
        out += bytes([k - i - 1]) + donnees[i:k]
        i = k
    return bytes(out + b'\x80')


def binaire(lignes: list[list[int]]) -> bytes:
    """1 bit par pixel, lignes complétées à l'octet."""
    out = bytearray()
    for ligne in lignes:
        octet, n = 0, 0
        for v in ligne:
            octet = (octet << 1) | v
            n += 1
            if n == 8:
                out.append(octet)
                octet, n = 0, 0
        if n:
            out.append(octet << (8 - n))
    return bytes(out)


def quatre_bits(lignes: list[list[int]]) -> bytes:
    out = bytearray()
    for ligne in lignes:
        for i in range(0, len(ligne), 2):
            out.append((ligne[i] << 4) | (ligne[i + 1] if i + 1 < len(ligne) else 0))
    return bytes(out)


# JPEG factice : l'extraction ne le décode pas, elle le transmet tel quel (décodé ensuite par la plateforme).
JPEG = b'\xff\xd8\xff\xe0\x00\x10JFIF\x00\x01\x01\x00\x00\x01\x00\x01\x00\x00' + bytes(range(256)) + b'\xff\xd9'

CAS: dict[str, tuple[bytes, dict]] = {}

# 1. JPEG en pleine page : transmis tel quel.
CAS['jpeg.pdf'] = (
    document(
        [{'contenu': b('q 595 0 0 842 0 0 cm /Im0 Do Q'), 'ressources': '/XObject << /Im0 100 0 R >>'}],
        [(100, flux('/Type /XObject /Subtype /Image /Width 600 /Height 800 /ColorSpace /DeviceRGB /BitsPerComponent 8 '
                    '/Filter /DCTDecode', JPEG))],
    ),
    {'pages': 1, 'images': [[1, 'jpeg', 600, 800, 0, sha(JPEG)]], 'missing': [], 'skipped': 0},
)

# 2. Filtres enchaînés avant le JPEG ; /Rotate héritée de l'arbre des pages (90) ; matrice tournée (270 + 90 = 0).
hexa = JPEG.hex().encode() + b'>'
CAS['jpeg-rotation.pdf'] = (
    document(
        [
            {'contenu': b('q 595 0 0 842 0 0 cm /Im0 Do Q'), 'ressources': '/XObject << /Im0 100 0 R >>'},
            {'contenu': b('q 0 842 -595 0 595 0 cm /Im0 Do Q'), 'ressources': '/XObject << /Im0 101 0 R >>'},
            {'contenu': b('q -595 0 0 -842 595 842 cm /Im0 Do Q'), 'ressources': '/XObject << /Im0 101 0 R >>',
             'attrs': '/Rotate -90 '},
        ],
        [
            (100, flux('/Type /XObject /Subtype /Image /Width 600 /Height 800 /ColorSpace /DeviceGray /BitsPerComponent 8 '
                       '/Filter [/ASCIIHexDecode /DCTDecode]', hexa)),
            (101, flux('/Type /XObject /Subtype /Image /Width 800 /Height 600 /ColorSpace /DeviceGray /BitsPerComponent 8 '
                       '/Filter /DCTDecode', JPEG)),
        ],
        pages_attrs='/Rotate 90 ',
    ),
    {'pages': 3, 'images': [[1, 'jpeg', 600, 800, 90, sha(JPEG)], [2, 'jpeg', 800, 600, 0, sha(JPEG)],
                            [3, 'jpeg', 800, 600, 90, sha(JPEG)]], 'missing': [], 'skipped': 0},
)

# 3. Gris 8 bits, prédicteurs PNG (les cinq types), page tournée de 180° : pixels tournés par l'extraction.
g = motif(40, 36, 1)
CAS['gray-predictor.pdf'] = (
    document(
        [{'contenu': b('q 595 0 0 842 0 0 cm /Im0 Do Q'), 'ressources': '/XObject << /Im0 100 0 R >>', 'attrs': '/Rotate 180 '}],
        [(100, flux('/Type /XObject /Subtype /Image /Width 40 /Height 36 /ColorSpace /DeviceGray /BitsPerComponent 8 '
                    '/Filter /FlateDecode /DecodeParms << /Predictor 15 /Colors 1 /BitsPerComponent 8 /Columns 40 >>',
                    zlib.compress(predire_png([bytes(l) for l in g], 1), 9)))],
    ),
    {'pages': 1, 'images': [resume_gris(1, tourner(g, 180))], 'missing': [], 'skipped': 0},
)

# 4. Image binaire (1 bit, largeur non multiple de 8), /Decode [1 0] (inversée), matrice tournée de 90°.
bits = [[(x // 3 + y // 2) % 2 for x in range(45)] for y in range(33)]
CAS['bilevel.pdf'] = (
    document(
        [{'contenu': b('q 0 -300 400 0 100 500 cm /Im0 Do Q'), 'ressources': '/XObject << /Im0 100 0 R >>'}],
        [(100, flux('/Type /XObject /Subtype /Image /Width 45 /Height 33 /ColorSpace /DeviceGray /BitsPerComponent 1 '
                    '/Decode [1 0] /Filter /FlateDecode', zlib.compress(binaire(bits))))],
    ),
    {'pages': 1, 'images': [resume_gris(1, tourner([[255 - v * 255 for v in l] for l in bits], 90))], 'missing': [], 'skipped': 0},
)

# 5. Couleurs : RVB (prédicteur TIFF), CMJN (RunLength), ICC à 3 composantes, indexée 4 bits par espace nommé.
rvb = [[[(x * 5 + c * 60 + y) % 256 for c in range(3)] for x in range(34)] for y in range(32)]
cmjn = [[[(x * 3 + y * 2 + c * 50) % 256 for c in range(4)] for x in range(33)] for y in range(32)]
icc = [[[(x + y * 4 + c * 90) % 256 for c in range(3)] for x in range(32)] for y in range(35)]
palette = [((i * 17) % 256, (i * 40) % 256, (255 - i * 9) % 256) for i in range(16)]
index = [[(x + 2 * y) % 16 for x in range(37)] for y in range(32)]
CAS['colors.pdf'] = (
    document(
        [
            {'contenu': b('q 595 0 0 842 0 0 cm /Im0 Do Q'), 'ressources': '/XObject << /Im0 100 0 R >>'},
            {'contenu': b('q 595 0 0 842 0 0 cm /Im0 Do Q'), 'ressources': '/XObject << /Im0 101 0 R >>'},
            {'contenu': b('q 595 0 0 842 0 0 cm /Im0 Do Q'), 'ressources': '/XObject << /Im0 102 0 R >>'},
            {'contenu': b('q 595 0 0 842 0 0 cm /Im0 Do Q'),
             'ressources': '/XObject << /Im0 104 0 R >> /ColorSpace << /CS0 [/Indexed /DeviceRGB 15 <'
                           + bytes(v for p in palette for v in p).hex() + '>] >>'},
        ],
        [
            (100, flux('/Type /XObject /Subtype /Image /Width 34 /Height 32 /ColorSpace /DeviceRGB /BitsPerComponent 8 '
                       '/Filter /FlateDecode /DecodeParms << /Predictor 2 /Colors 3 /BitsPerComponent 8 /Columns 34 >>',
                       zlib.compress(predire_tiff([bytes(v for px in l for v in px) for l in rvb], 3)))),
            (101, flux('/Type /XObject /Subtype /Image /Width 33 /Height 32 /ColorSpace /DeviceCMYK /BitsPerComponent 8 '
                       '/Filter /RunLengthDecode', run_length(bytes(v for l in cmjn for px in l for v in px)))),
            (102, flux('/Type /XObject /Subtype /Image /Width 32 /Height 35 /ColorSpace [/ICCBased 103 0 R] '
                       '/BitsPerComponent 8 /Filter /FlateDecode', zlib.compress(bytes(v for l in icc for px in l for v in px)))),
            (103, flux('/N 3 /Alternate /DeviceRGB', b'profil ICC factice')),
            (104, flux('/Type /XObject /Subtype /Image /Width 37 /Height 32 /ColorSpace /CS0 /BitsPerComponent 4 '
                       '/Filter /FlateDecode', zlib.compress(quatre_bits(index)))),
        ],
    ),
    {'pages': 4, 'images': [
        resume_gris(1, [[gris(*px) for px in l] for l in rvb]),
        resume_gris(2, [[cmjn_gris(*px) for px in l] for l in cmjn]),
        resume_gris(3, [[gris(*px) for px in l] for l in icc]),
        resume_gris(4, [[gris(*palette[v]) for v in l] for l in index]),
    ], 'missing': [], 'skipped': 0},
)

# 6. Plus grande image peinte : celle d'un formulaire (mis à l'échelle) ; une image plus grande mais non prise en charge
#    (CCITT) et une image trop petite (8 × 8 pixels) sont écartées ; une petite image directe perd.
grande = motif(64, 64, 2)
petite = motif(40, 40, 3)
CAS['largest.pdf'] = (
    document(
        [{'contenu': b('q 50 0 0 50 10 10 cm /Petite Do Q q 600 0 0 842 0 0 cm /Minuscule Do Q '
                       'q 0.6 0 0 0.6 0 0 cm /Fx Do Q q 2000 0 0 2000 0 0 cm /Fax Do Q'),
          'ressources': '/XObject << /Petite 100 0 R /Minuscule 101 0 R /Fx 102 0 R /Fax 104 0 R >>'}],
        [
            (100, flux('/Type /XObject /Subtype /Image /Width 40 /Height 40 /ColorSpace /DeviceGray /BitsPerComponent 8 '
                       '/Filter /FlateDecode', zlib.compress(bytes(v for l in petite for v in l)))),
            (101, flux('/Type /XObject /Subtype /Image /Width 8 /Height 8 /ColorSpace /DeviceGray /BitsPerComponent 8',
                       bytes(64))),
            (102, flux('/Type /XObject /Subtype /Form /BBox [0 0 1000 1500] /Matrix [2 0 0 2 0 0] '
                       '/Resources << /XObject << /Grande 103 0 R >> >> /Filter /FlateDecode',
                       zlib.compress(b('q 900 0 0 1400 0 0 cm /Grande Do Q')))),
            (103, flux('/Type /XObject /Subtype /Image /Width 64 /Height 64 /ColorSpace /DeviceGray /BitsPerComponent 8 '
                       '/Filter /FlateDecode', zlib.compress(bytes(v for l in grande for v in l)))),
            (104, flux('/Type /XObject /Subtype /Image /Width 1700 /Height 2300 /ColorSpace /DeviceGray /BitsPerComponent 1 '
                       '/Filter /CCITTFaxDecode /DecodeParms << /K -1 /Columns 1700 >>', b'\x00\x01\x02')),
        ],
    ),
    {'pages': 1, 'images': [resume_gris(1, grande)], 'missing': [], 'skipped': 0},
)

# 7. Images non prises en charge seulement (CCITT, JPEG 2000) : aucune image lisible.
CAS['unsupported.pdf'] = (
    document(
        [
            {'contenu': b('q 595 0 0 842 0 0 cm /Im0 Do Q'), 'ressources': '/XObject << /Im0 100 0 R >>'},
            {'contenu': b('q 595 0 0 842 0 0 cm /Im0 Do Q'), 'ressources': '/XObject << /Im0 101 0 R >>'},
        ],
        [
            (100, flux('/Type /XObject /Subtype /Image /Width 1700 /Height 2300 /ColorSpace /DeviceGray /BitsPerComponent 1 '
                       '/Filter /CCITTFaxDecode', b'\x00\x01')),
            (101, flux('/Type /XObject /Subtype /Image /Width 1700 /Height 2300 /ColorSpace /DeviceRGB /BitsPerComponent 8 '
                       '/Filter /JPXDecode', b'\x00\x00\x00\x0cjP  ')),
        ],
    ),
    {'error': 'no_image'},
)

# 8. Pages mêlées : JPEG lisible ; image LZW (non prise en charge) ; page de texte sans image ; JPEG de 48 millions de
#    pixels (au-delà de la limite) ; image en ligne seule et image grise tronquée.
CAS['mixed.pdf'] = (
    document(
        [
            {'contenu': b('q 595 0 0 842 0 0 cm /Im0 Do Q'), 'ressources': '/XObject << /Im0 100 0 R >>'},
            {'contenu': b('q 595 0 0 842 0 0 cm /Im0 Do Q'), 'ressources': '/XObject << /Im0 101 0 R >>'},
            {'contenu': b('BT /F1 12 Tf 72 700 Td (Texte) Tj ET'), 'ressources': ''},
            {'contenu': b('q 595 0 0 842 0 0 cm /Im0 Do Q'), 'ressources': '/XObject << /Im0 102 0 R >>'},
            {'contenu': b('q 100 0 0 100 0 0 cm BI /W 40 /H 40 /CS /G /BPC 8 ID ') + bytes(range(40)) * 40
                        + b(' EI Q q 595 0 0 842 0 0 cm /Im0 Do Q'), 'ressources': '/XObject << /Im0 103 0 R >>'},
        ],
        [
            (100, flux('/Type /XObject /Subtype /Image /Width 600 /Height 800 /ColorSpace /DeviceRGB /BitsPerComponent 8 '
                       '/Filter /DCTDecode', JPEG)),
            (101, flux('/Type /XObject /Subtype /Image /Width 600 /Height 800 /ColorSpace /DeviceGray /BitsPerComponent 8 '
                       '/Filter /LZWDecode', b'\x80\x0b\x60\x50')),
            (102, flux('/Type /XObject /Subtype /Image /Width 8000 /Height 6000 /ColorSpace /DeviceRGB /BitsPerComponent 8 '
                       '/Filter /DCTDecode', JPEG)),
            (103, flux('/Type /XObject /Subtype /Image /Width 100 /Height 100 /ColorSpace /DeviceGray /BitsPerComponent 8 '
                       '/Filter /FlateDecode', zlib.compress(bytes(5000)))),
        ],
    ),
    {'pages': 5, 'images': [[1, 'jpeg', 600, 800, 0, sha(JPEG)]], 'missing': [2, 3, 4, 5], 'skipped': 0},
)

# 9. Douze pages : seules les dix premières sont lues.
petites = [motif(32, 32, 10 + i) for i in range(12)]
CAS['many.pdf'] = (
    document(
        [{'contenu': b('q 595 0 0 842 0 0 cm /Im0 Do Q'), 'ressources': f'/XObject << /Im0 {100 + i} 0 R >>'} for i in range(12)],
        [(100 + i, flux('/Type /XObject /Subtype /Image /Width 32 /Height 32 /ColorSpace /DeviceGray /BitsPerComponent 8 '
                        '/Filter /FlateDecode', zlib.compress(bytes(v for l in petites[i] for v in l)))) for i in range(12)],
    ),
    {'pages': 12, 'images': [resume_gris(i + 1, petites[i]) for i in range(10)], 'missing': [], 'skipped': 2},
)

# 10. Fichier protégé.
CAS['encrypted.pdf'] = (
    document(
        [{'contenu': b('q 595 0 0 842 0 0 cm /Im0 Do Q'), 'ressources': '/XObject << /Im0 100 0 R >>'}],
        [
            (100, flux('/Type /XObject /Subtype /Image /Width 600 /Height 800 /ColorSpace /DeviceRGB /BitsPerComponent 8 '
                       '/Filter /DCTDecode', JPEG)),
            (101, b'<< /Filter /Standard /V 2 /R 3 /Length 128 /P -1028 /O <00> /U <00> >>'),
        ],
        fin='/Encrypt 101 0 R ',
    ),
    {'error': 'encrypted'},
)

# 11. « Bombe » de compression : 21 Mo de pixels dans un flux de quelques dizaines de Ko.
CAS['bomb.pdf'] = (
    document(
        [{'contenu': b('q 595 0 0 842 0 0 cm /Im0 Do Q'), 'ressources': '/XObject << /Im0 100 0 R >>'}],
        [(100, flux('/Type /XObject /Subtype /Image /Width 4700 /Height 4700 /ColorSpace /DeviceGray /BitsPerComponent 8 '
                    '/Filter /FlateDecode', zlib.compress(bytes(4700 * 4700), 9)))],
    ),
    {'error': 'too_large'},
)

# 12. Pas un PDF.
CAS['not-pdf.pdf'] = (b'\xff\xd8\xff\xe0 ceci est une image, pas un PDF', {'error': 'not_pdf'})


def main() -> None:
    os.makedirs(SORTIE, exist_ok=True)
    attendu = {}
    for nom, (contenu, resultat) in sorted(CAS.items()):
        with open(os.path.join(SORTIE, nom), 'wb') as f:
            f.write(contenu)
        attendu[nom] = resultat
    with open(os.path.join(SORTIE, 'expected.json'), 'w', encoding='utf-8') as f:
        json.dump(attendu, f, ensure_ascii=False, indent=2)
        f.write('\n')
    print(f'{len(CAS)} jeux d’essai écrits dans {os.path.relpath(SORTIE, RACINE)}')


if __name__ == '__main__':
    main()
