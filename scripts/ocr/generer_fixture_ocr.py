"""Image de référence pour la lecture de texte (OCR, ADR-0044) : capture de profil simulée, texte connu.

Usage : python3 scripts/ocr/generer_fixture_ocr.py
Police : Inter (OFL), déjà fournie dans apps/android/assets/pdf.
"""
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[2]
FONT = ROOT / "apps/android/assets/pdf/Inter-Regular.ttf"
OUT = ROOT / "tests/fixtures/imports/ocr/profil.png"

PARAGRAPHS = [
    ["Pagnes tissés à Ouagadougou.", "Commandez sur WhatsApp."],
    ["Livraison offerte le samedi."],
]


def main() -> None:
    font = ImageFont.truetype(str(FONT), 36)
    image = Image.new("RGB", (900, 360), "white")
    draw = ImageDraw.Draw(image)
    y = 40
    for paragraph in PARAGRAPHS:
        for line in paragraph:
            draw.text((40, y), line, font=font, fill=(20, 20, 20))
            y += 52
        y += 60
    OUT.parent.mkdir(parents=True, exist_ok=True)
    image.save(OUT, optimize=True)
    print(OUT, OUT.stat().st_size)


if __name__ == "__main__":
    main()
