"""Génère les icônes d'application (Android, Web) depuis le symbole vectoriel validé.

Usage : python3 -I scripts/logo/generer_icones.py
Prérequis : rsvg-convert (librsvg). Le symbole n'est jamais retouché : il est seulement
placé, à l'échelle, sur le fond bleu nuit de la marque (#041B3D), comme sur le logo d'origine.
"""
import os
import shutil
import re
import subprocess
import sys
import tempfile

RACINE = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
SOURCE = os.path.join(RACINE, 'design/branding/vectoriel/symbole.svg')
NUIT = '#041B3D'
VB_X, VB_Y, VB_W, VB_H = 7, 7, 174, 204

svg = open(SOURCE, encoding='utf-8').read()
interieur = re.sub(r'^.*?<svg[^>]*>', '', svg, flags=re.S)
interieur = re.sub(r'</svg>\s*$', '', interieur)
interieur = re.sub(r'<title[^>]*>.*?</title>', '', interieur, flags=re.S)


def compose(taille, hauteur_symbole, fond=NUIT, arrondi=0.0, blanc=False):
    """SVG carré de `taille` px : fond (rayon relatif `arrondi`) et symbole centré de hauteur donnée."""
    echelle = hauteur_symbole / VB_H
    largeur = VB_W * echelle
    tx = (taille - largeur) / 2 - VB_X * echelle
    ty = (taille - hauteur_symbole) / 2 - VB_Y * echelle
    corps = interieur
    if blanc:
        # Icône monochrome Android 13 : silhouette blanche (le système applique sa teinte).
        corps = re.sub(r'fill="url\(#[^)]+\)"', 'fill="#FFFFFF"', corps)
        corps = re.sub(r'fill="#[0-9A-Fa-f]{6}"', 'fill="#FFFFFF"', corps)
    rect = '' if fond is None else (
        f'<rect width="{taille}" height="{taille}" rx="{taille * arrondi:.3f}" fill="{fond}"/>')
    return (f'<svg xmlns="http://www.w3.org/2000/svg" width="{taille}" height="{taille}" '
            f'viewBox="0 0 {taille} {taille}">{rect}'
            f'<g transform="translate({tx:.4f} {ty:.4f}) scale({echelle:.6f})">{corps}</g></svg>')


def png(svg_texte, chemin, taille):
    os.makedirs(os.path.dirname(chemin), exist_ok=True)
    with tempfile.NamedTemporaryFile('w', suffix='.svg', delete=False, encoding='utf-8') as f:
        f.write(svg_texte)
    try:
        subprocess.run(['rsvg-convert', '-w', str(taille), '-h', str(taille), '-o', chemin, f.name], check=True)
    finally:
        os.unlink(f.name)
    print('✓', os.path.relpath(chemin, RACINE))


def main():
    web = os.path.join(RACINE, 'apps/web/public')
    # Favicon vectoriel : carré arrondi bleu nuit, lisible sur onglet clair ou sombre.
    with open(os.path.join(web, 'favicon.svg'), 'w', encoding='utf-8') as f:
        f.write(compose(64, 50, arrondi=0.22) + '\n')
    print('✓ apps/web/public/favicon.svg')
    png(compose(32, 25, arrondi=0.22), os.path.join(web, 'favicon-32.png'), 32)
    png(compose(180, 126), os.path.join(web, 'apple-touch-icon.png'), 180)
    for t in (192, 512):
        png(compose(t, round(t * 0.72), arrondi=0.22), os.path.join(web, f'icon-{t}.png'), t)
    # Masquable : symbole inscrit dans le cercle de sécurité de 80 % (diagonale ≤ 0,8 × côté).
    png(compose(512, 300), os.path.join(web, 'icon-maskable-512.png'), 512)

    res = os.path.join(RACINE, 'apps/android/android/app/src/main/res')
    densites = {'mdpi': 1, 'hdpi': 1.5, 'xhdpi': 2, 'xxhdpi': 3, 'xxxhdpi': 4}
    for nom, d in densites.items():
        # Icône classique (avant Android 8) : 48 dp.
        t = round(48 * d)
        png(compose(t, t * 0.72, arrondi=0.18), os.path.join(res, f'mipmap-{nom}/ic_launcher.png'), t)
        # Icône adaptative : calque de 108 dp, symbole dans le cercle de sécurité de 66 dp.
        t = round(108 * d)
        png(compose(t, t * 48 / 108, fond=None), os.path.join(res, f'mipmap-{nom}/ic_launcher_foreground.png'), t)
        png(compose(t, t * 48 / 108, fond=None, blanc=True), os.path.join(res, f'mipmap-{nom}/ic_launcher_monochrome.png'), t)

    # Symbole seul, fond transparent, pour l'en-tête de l'application Android (hauteur 56 dp × 3).
    chemin = os.path.join(RACINE, 'apps/android/assets/brand/symbole.png')
    subprocess.run(['rsvg-convert', '-h', '168', '-o', chemin, SOURCE], check=True)
    print('✓', os.path.relpath(chemin, RACINE))
    # Même symbole pour l'en-tête des rapports PDF du Web (identique au fichier Android).
    os.makedirs(os.path.join(web, 'pdf'), exist_ok=True)
    shutil.copyfile(chemin, os.path.join(web, 'pdf/symbole.png'))
    print('✓ apps/web/public/pdf/symbole.png')
    return 0


if __name__ == '__main__':
    sys.exit(main())
