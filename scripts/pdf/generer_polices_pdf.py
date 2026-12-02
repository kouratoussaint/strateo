#!/usr/bin/env python3
"""Polices des rapports PDF : instances statiques d'Inter (400 et 600) tirées de la police variable embarquée.

Les bibliothèques PDF (pdf-lib côté Web, package `pdf` côté Android) n'interprètent pas les axes variables :
ce script fige les axes et restreint les glyphes aux écritures latines (français, langues ouest-africaines
en alphabet latin) et à la ponctuation utilisée. Résultat identique sur le Web et Android.

Prérequis : fontTools (`pip install fonttools`). Licence : SIL OFL 1.1 (copiée avec les fichiers).
Usage : python3 -I scripts/pdf/generer_polices_pdf.py
"""
import os
import shutil
import sys

from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

RACINE = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
SOURCE = os.path.join(RACINE, 'apps/android/assets/fonts/Inter-Variable.ttf')
LICENCE = os.path.join(RACINE, 'apps/android/assets/fonts/OFL.txt')
SORTIES = [os.path.join(RACINE, 'apps/web/public/pdf'), os.path.join(RACINE, 'apps/android/assets/pdf')]

# Latin de base, Latin-1, Latin étendu A et B (ɛ, ɔ, ŋ… via l'API étendue), ponctuation générale, symboles courants.
UNICODES = (
    list(range(0x20, 0x7F)) + list(range(0xA0, 0x250)) + list(range(0x250, 0x2B0))
    + list(range(0x2000, 0x2070)) + [0x20AC, 0x2116, 0x2122, 0x2190, 0x2192, 0x2212, 0x2260, 0x2264, 0x2265, 0x25A1, 0x25CF]
    + list(range(0x300, 0x370))
)
GRAISSES = {'Inter-Regular.ttf': 400, 'Inter-SemiBold.ttf': 600}


def instance(graisse: int, chemin: str) -> None:
    police = TTFont(SOURCE, recalcTimestamp=False)
    axes = {a.axisTag for a in police['fvar'].axes}
    limites = {'wght': graisse}
    if 'opsz' in axes:
        limites['opsz'] = 14
    statique = instancer.instantiateVariableFont(police, limites, updateFontNames=False)
    options = subset.Options()
    options.layout_features = ['kern', 'liga', 'calt', 'ccmp', 'locl', 'mark', 'mkmk', 'tnum']
    options.name_IDs = ['*']
    options.notdef_outline = True
    options.recalc_timestamp = False
    sous = subset.Subsetter(options)
    sous.populate(unicodes=UNICODES)
    sous.subset(statique)
    statique.recalcTimestamp = False
    statique.save(chemin)


def main() -> int:
    for dossier in SORTIES:
        os.makedirs(dossier, exist_ok=True)
    for nom, graisse in GRAISSES.items():
        premier = os.path.join(SORTIES[0], nom)
        instance(graisse, premier)
        for dossier in SORTIES[1:]:
            shutil.copyfile(premier, os.path.join(dossier, nom))
        print('✓', nom, os.path.getsize(premier), 'octets')
    for dossier in SORTIES:
        shutil.copyfile(LICENCE, os.path.join(dossier, 'OFL.txt'))
    return 0


if __name__ == '__main__':
    sys.exit(main())
