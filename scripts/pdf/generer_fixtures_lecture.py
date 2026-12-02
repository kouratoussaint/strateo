#!/usr/bin/env python3
"""Jeux d'essai du lecteur de PDF textuel (ADR-0036), communs au Web et à Android.

Chaque PDF est construit à la main (bibliothèque standard seulement) pour couvrir un cas précis du lecteur :
encodages, polices composites et tables ToUnicode, flux d'objets, formulaires, filtres, fichiers protégés, scannés,
endommagés ou piégés. Le résultat attendu est écrit dans expected.json ; les tests TypeScript et Dart le comparent
à la sortie de leur lecteur (parité stricte).

Usage : python3 -I scripts/pdf/generer_fixtures_lecture.py
"""
import json
import os
import zlib

RACINE = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
SORTIE = os.path.join(RACINE, 'tests', 'fixtures', 'imports', 'pdf')
ENTETE = b'%PDF-1.7\n%\xe2\xe3\xcf\xd3\n'


def flux(dictionnaire: str, donnees: bytes, filtre: str | None = 'flate') -> bytes:
    """Corps d'un objet flux : dictionnaire complété par /Length (et /Filter), puis les données."""
    if filtre == 'flate':
        donnees = zlib.compress(donnees, 9)
        dictionnaire += ' /Filter /FlateDecode'
    return f'<< {dictionnaire} /Length {len(donnees)} >>\nstream\n'.encode('latin-1') + donnees + b'\nendstream'


def pdf(objets: list[tuple[int, bytes]], racine: int | None = 1, fin: str = '', table: bool = True) -> bytes:
    """Fichier complet : objets numérotés, table de références et dictionnaire de fin (facultatifs)."""
    out = bytearray(ENTETE)
    positions: dict[int, int] = {}
    for numero, corps in objets:
        positions[numero] = len(out)
        out += f'{numero} 0 obj\n'.encode('latin-1') + corps + b'\nendobj\n'
    if not table:
        return bytes(out)
    debut = len(out)
    taille = max(positions) + 1
    out += f'xref\n0 {taille}\n'.encode('latin-1') + b'0000000000 65535 f \n'
    for i in range(1, taille):
        out += (f'{positions[i]:010d} 00000 n \n' if i in positions else '0000000000 65535 f \n').encode('latin-1')
    racine_txt = f'/Root {racine} 0 R ' if racine else ''
    out += f'trailer\n<< /Size {taille} {racine_txt}{fin}>>\nstartxref\n{debut}\n%%EOF\n'.encode('latin-1')
    return bytes(out)


def b(texte: str) -> bytes:
    return texte.encode('latin-1')


HELVETICA = b'<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>'


def page_simple(contenu: bytes, police: bytes = HELVETICA, filtre: str | None = 'flate') -> list[tuple[int, bytes]]:
    return [
        (1, b'<< /Type /Catalog /Pages 2 0 R >>'),
        (2, b'<< /Type /Pages /Kids [3 0 R] /Count 1 >>'),
        (3, b'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>'),
        (4, police),
        (5, flux('', contenu, filtre)),
    ]


CAS: dict[str, tuple[bytes, dict]] = {}

# 1. Police standard (sans largeurs), WinAnsi, lignes, paragraphes, opérateurs ' et T*, segments sur une même ligne.
CAS['simple-winansi.pdf'] = (
    pdf(page_simple(b(
        'BT /F1 12 Tf 72 720 Td (Pagnes tiss\\351s \\340 Ouagadougou.) Tj 0 -14 Td (Commandez   sur WhatsApp !) Tj ET\n'
        '% commentaire (ignor\\351)\n'
        'BT /F1 12 Tf 72 660 Td (#pagne #mode) Tj ET\n'
        'BT /F1 10 Tf 14 TL 72 600 Td (Ligne A) Tj (Ligne B) \' T* (Prix :) Tj 50 0 Td (2 500 F CFA) Tj ET\n'
    ))),
    {'pages': 1, 'blocks': [
        [1, 'Pagnes tissés à Ouagadougou.\nCommandez sur WhatsApp !'],
        [1, '#pagne #mode'],
        [1, 'Ligne A\nLigne B\nPrix : 2 500 F CFA'],
    ], 'incomplete': False, 'truncated': False},
)

# 2. Police composite Identity-H, table ToUnicode (bfchar, bfrange, tableau, ligature, paire de substitution), largeurs W,
#    espace déduit d'un crénage TJ, segment repositionné par Tm sur la même ligne.
TO_UNICODE = b(
    '/CIDInit /ProcSet findresource begin 12 dict begin begincmap\n'
    '/CMapName /Adobe-Identity-UCS def /CMapType 2 def\n'
    '1 begincodespacerange <0000> <FFFF> endcodespacerange\n'
    '2 beginbfchar <0001> <004F> <0003> <00660069> endbfchar\n'
    '2 beginbfrange <0010> <0029> <0061> <0030> <0031> [<00E9> <D83DDE0A>] endbfrange\n'
    'endcmap CMapName currentdict /CMap defineresource pop end end\n'
)
CAS['type0-tounicode.pdf'] = (
    pdf([
        (1, b'<< /Type /Catalog /Pages 2 0 R >>'),
        (2, b'<< /Type /Pages /Kids [3 0 R] /Count 1 >>'),
        (3, b'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F2 4 0 R >> >> /Contents 7 0 R >>'),
        (4, b'<< /Type /Font /Subtype /Type0 /BaseFont /ABCDEF+Inter /Encoding /Identity-H /DescendantFonts [5 0 R] /ToUnicode 6 0 R >>'),
        (5, b'<< /Type /Font /Subtype /CIDFontType2 /BaseFont /ABCDEF+Inter /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> /DW 600 /W [1 [500 520 540] 16 41 450] >>'),
        (6, flux('', TO_UNICODE)),
        (7, flux('', b(
            'BT /F2 11 Tf 1 0 0 1 72 700 Tm [<00010015001500210014> -300 <0022001F0030001200180010001B0014>] TJ\n'
            '1 0 0 1 200 700 Tm <0031> Tj\n'
            '1 0 0 1 72 686 Tm <001F0021001E0003002300140029> Tj ET\n'
        ))),
    ]),
    {'pages': 1, 'blocks': [[1, 'Offre spéciale \U0001F60A\nprofitez']], 'incomplete': False, 'truncated': False},
)

# 3. Encodage MacRoman + Differences (nom connu, uniXXXX, ligature f_f, glyphe inconnu), largeurs connues ;
#    StandardEncoding par défaut d'une police Type1 (apostrophe typographique).
LARGEURS = ' '.join(['500'] * 224)
CAS['differences-macroman.pdf'] = (
    pdf([
        (1, b'<< /Type /Catalog /Pages 2 0 R >>'),
        (2, b'<< /Type /Pages /Kids [3 0 R] /Count 1 >>'),
        (3, b'<< /Type /Page /Parent 2 0 R /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>'),
        (4, b(f'<< /Type /Font /Subtype /Type1 /BaseFont /Times-Roman /FirstChar 32 /LastChar 255 /Widths [{LARGEURS}] '
              '/Encoding << /Type /Encoding /BaseEncoding /MacRomanEncoding /Differences [200 /eacute /uni00E0 /g42 /f_f] >> >>')),
        (5, b'<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'),
        (6, flux('', b(
            'BT /F1 12 Tf 72 700 Td (Caf\\310 \\311 emporter\\312, o\\313re de Fran\\215ois) Tj ET\n'
            "BT /F2 12 Tf 72 686 Td (l'avis) Tj ET\n"
        ))),
    ]),
    {'pages': 1, 'blocks': [[1, 'Café à emporter, offre de François\nl’avis']], 'incomplete': False, 'truncated': False},
)

# 4. Flux d'objets et table de références en flux (PDF 1.5) ; ressources héritées ; ordre de l'arbre des pages.
objets_compresses = [
    (1, '<< /Type /Catalog /Pages 2 0 R >>'),
    (2, '<< /Type /Pages /Kids [5 0 R 4 0 R] /Count 2 /Resources << /Font << /F1 3 0 R >> >> >>'),
    (3, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>'),
    (4, '<< /Type /Page /Parent 2 0 R /Contents 7 0 R >>'),
    (5, '<< /Type /Page /Parent 2 0 R /Contents 6 0 R >>'),
]
corps, entete, decalage = '', [], 0
for numero, texte in objets_compresses:
    entete += [str(numero), str(decalage)]
    corps += texte + '\n'
    decalage = len(corps)
entete_txt = ' '.join(entete) + '\n'
donnees_objstm = b(entete_txt + corps)
CAS['object-streams.pdf'] = (
    pdf([
        (6, flux('', b('BT /F1 12 Tf 72 700 Td (Premi\\350re page) Tj ET'))),
        (7, flux('', b('BT /F1 12 Tf 72 700 Td (Deuxi\\350me page) Tj ET'))),
        (8, flux(f'/Type /ObjStm /N {len(objets_compresses)} /First {len(entete_txt)}', donnees_objstm)),
        (9, flux('/Type /XRef /Size 10 /Root 1 0 R /W [1 2 1]', bytes(40))),
    ], table=False) + b'startxref\n0\n%%EOF\n',
    {'pages': 2, 'blocks': [[1, 'Première page'], [2, 'Deuxième page']], 'incomplete': False, 'truncated': False},
)

# 5. Contenu en deux flux (ASCIIHex ; ASCII85 puis Flate), image en ligne contenant « EI », formulaire mis à l'échelle
#    avec ses propres ressources et appel récursif ignoré.
def ascii85(donnees: bytes) -> bytes:
    import base64
    return base64.a85encode(donnees) + b'~>'


premier = b('q BI /W 2 /H 2 /BPC 8 /CS /G ID ') + b'\x00EI\xffab' + b(' EI Q BT /F1 12 Tf 72 700 Td (Avant le formulaire) Tj ET')
second = zlib.compress(b('q 2 0 0 2 0 0 cm /Fm1 Do Q'), 9)
CAS['form-xobject.pdf'] = (
    pdf([
        (1, b'<< /Type /Catalog /Pages 2 0 R >>'),
        (2, b'<< /Type /Pages /Kids [3 0 R] /Count 1 >>'),
        (3, b'<< /Type /Page /Parent 2 0 R /Resources << /Font << /F1 4 0 R >> /XObject << /Fm1 8 0 R >> >> /Contents [6 0 R 7 0 R] >>'),
        (4, HELVETICA),
        (6, flux('/Filter /ASCIIHexDecode', premier.hex().upper().encode('latin-1') + b'>', None)),
        (7, flux('/Filter [/ASCII85Decode /FlateDecode]', ascii85(second), None)),
        (8, flux('/Type /XObject /Subtype /Form /BBox [0 0 300 300] /Matrix [1 0 0 1 10 10] '
                 '/Resources << /Font << /F9 9 0 R >> /XObject << /Fm1 8 0 R >> >>',
                 b('BT /F9 6 Tf 20 300 Td (Dans le formulaire) Tj ET /Fm1 Do'))),
        (9, HELVETICA),
    ]),
    {'pages': 1, 'blocks': [[1, 'Avant le formulaire'], [1, 'Dans le formulaire']], 'incomplete': False, 'truncated': False},
)

# 6. Fichier protégé.
CAS['encrypted.pdf'] = (
    pdf(page_simple(b('BT /F1 12 Tf 72 700 Td (Secret) Tj ET')) + [(6, b'<< /Filter /Standard /V 2 /R 3 /O <00> /U <00> /P -4 >>')],
        fin='/Encrypt 6 0 R '),
    {'error': 'encrypted'},
)

# 7. Document scanné : une image, aucun texte.
CAS['scanned.pdf'] = (
    pdf([
        (1, b'<< /Type /Catalog /Pages 2 0 R >>'),
        (2, b'<< /Type /Pages /Kids [3 0 R] /Count 1 >>'),
        (3, b'<< /Type /Page /Parent 2 0 R /Resources << /XObject << /Im1 4 0 R >> >> /Contents 5 0 R >>'),
        (4, flux('/Type /XObject /Subtype /Image /Width 1 /Height 1 /ColorSpace /DeviceGray /BitsPerComponent 8 /Filter /DCTDecode',
                 b'\xff\xd8\xff\xd9', None)),
        (5, flux('', b('q 595 0 0 842 0 0 cm /Im1 Do Q'))),
    ]),
    {'error': 'no_text'},
)

# 8. Police composite sans table ToUnicode : texte non décodable.
CAS['unreadable.pdf'] = (
    pdf([
        (1, b'<< /Type /Catalog /Pages 2 0 R >>'),
        (2, b'<< /Type /Pages /Kids [3 0 R] /Count 1 >>'),
        (3, b'<< /Type /Page /Parent 2 0 R /Resources << /Font << /F1 4 0 R >> >> /Contents 6 0 R >>'),
        (4, b'<< /Type /Font /Subtype /Type0 /BaseFont /Inconnue /Encoding /Identity-H /DescendantFonts [5 0 R] >>'),
        (5, b'<< /Type /Font /Subtype /CIDFontType2 /BaseFont /Inconnue /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> >>'),
        (6, flux('', b('BT /F1 12 Tf 72 700 Td <00010002000300040005> Tj ET'))),
    ]),
    {'error': 'unreadable'},
)

# 9. Pas un PDF.
CAS['not-pdf.pdf'] = (b'Date;Publication\n2026-11-01;Bonjour\n', {'error': 'not_pdf'})

# 10. Fichier endommagé : ni table ni catalogue (pages retrouvées dans le fichier), longueur de flux fausse,
#     mise à jour incrémentale (la dernière définition d'un objet l'emporte).
endommage = pdf([
    (2, b'<< /Type /Pages /Kids [3 0 R] /Count 1 /Resources << /Font << /F1 4 0 R >> >> >>'),
    (3, b'<< /Type /Page /Parent 2 0 R /Contents 5 0 R >>'),
    (4, HELVETICA),
    (5, b'<< /Length 3 >>\nstream\nBT /F1 12 Tf 72 700 Td (Version initiale) Tj ET\nendstream'),
], table=False)
endommage += b('5 0 obj\n<< /Length 999 >>\nstream\nBT /F1 12 Tf 72 700 Td (Version corrig\\351e) Tj ET\nendstream\nendobj\n')
CAS['broken.pdf'] = (endommage, {'pages': 1, 'blocks': [[1, 'Version corrigée']], 'incomplete': False, 'truncated': False})

# 11. « Bombe » de compression : 21 Mo de zéros dans un flux de quelques dizaines de Ko.
CAS['bomb.pdf'] = (pdf(page_simple(bytes(21 * 1024 * 1024))), {'error': 'too_large'})

# 12. Texte au-delà de la limite de caractères (200 000) : tronqué.
lignes = ''.join(f'BT /F1 10 Tf 72 {800 - (i % 70) * 11} Td (Ligne {i:05d} : ' + 'texte ' * 14 + ') Tj ET\n' for i in range(2400))


def resume_long() -> dict:
    """Résultat attendu, calculé indépendamment des lecteurs : paragraphes de 70 lignes, coupe à 200 000 caractères."""
    textes = [f'Ligne {i:05d} : ' + ' '.join(['texte'] * 14) for i in range(2400)]
    blocs, total = [], 0
    for debut in range(0, 2400, 70):
        texte = '\n'.join(textes[debut:debut + 70])
        if total + len(texte) > 200_000:
            texte = texte[:200_000 - total].strip()
            total += len(texte)
            blocs.append(texte)
            break
        total += len(texte)
        blocs.append(texte)
    return {'pages': 1, 'blocks': len(blocs), 'chars': total, 'truncated': True, 'lastEnd': blocs[-1][-30:]}


CAS['long.pdf'] = (pdf(page_simple(b(lignes))), {'summary': resume_long()})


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
