"""Images de référence pour la lecture de texte (OCR, ADR-0044 et ADR-0047), texte connu.

- profil.png : capture de profil simulée ;
- scan.pdf : PDF « scanné » de deux pages, sans texte : page 1 en JPEG stocké couché (à tourner de 90° dans le sens
  horaire, d'après sa matrice), page 2 en niveaux de gris (Flate) stockée à l'envers sur une page /Rotate 180.

Usage : python3 scripts/ocr/generer_fixture_ocr.py
Police : Inter (OFL), déjà fournie dans apps/android/assets/pdf.
"""
import io
import zlib
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[2]
FONT = ROOT / "apps/android/assets/pdf/Inter-Regular.ttf"
OUT = ROOT / "tests/fixtures/imports/ocr/profil.png"
SCAN = ROOT / "tests/fixtures/imports/ocr/scan.pdf"

PARAGRAPHS = [
    ["Pagnes tissés à Ouagadougou.", "Commandez sur WhatsApp."],
    ["Livraison offerte le samedi."],
]

SCAN_PAGE_2 = [
    ["Boutique ouverte du lundi au samedi."],
    ["Paiement à la livraison."],
]


def render(paragraphs: list[list[str]], size: tuple[int, int]) -> Image.Image:
    font = ImageFont.truetype(str(FONT), 36)
    image = Image.new("RGB", size, "white")
    draw = ImageDraw.Draw(image)
    y = 40
    for paragraph in paragraphs:
        for line in paragraph:
            draw.text((40, y), line, font=font, fill=(20, 20, 20))
            y += 52
        y += 60
    return image


def stream(entries: str, data: bytes) -> bytes:
    return f"<< {entries} /Length {len(data)} >>\nstream\n".encode() + data + b"\nendstream"


def scan_pdf() -> bytes:
    # Page 1 : JPEG couché (rotation antihoraire) ; la matrice le remet debout (haut de l'image vers la droite de la page).
    couche = render(PARAGRAPHS, (900, 360)).convert("L").rotate(90, expand=True)
    jpeg = io.BytesIO()
    couche.save(jpeg, "JPEG", quality=90)
    # Page 2 : niveaux de gris stockés à l'envers, page affichée tournée de 180°.
    envers = render(SCAN_PAGE_2, (900, 300)).convert("L").rotate(180)
    objets = [
        b"<< /Type /Catalog /Pages 2 0 R >>",
        b"<< /Type /Pages /Kids [3 0 R 5 0 R] /Count 2 >>",
        b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /XObject << /Im0 7 0 R >> >> /Contents 4 0 R >>",
        stream("", b"q 0 -540 216 0 150 700 cm /Im0 Do Q"),
        b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Rotate 180 /Resources << /XObject << /Im0 8 0 R >> >> /Contents 6 0 R >>",
        stream("", b"q 540 0 0 180 30 500 cm /Im0 Do Q"),
        stream(f"/Type /XObject /Subtype /Image /Width {couche.width} /Height {couche.height} /ColorSpace /DeviceGray "
               "/BitsPerComponent 8 /Filter /DCTDecode", jpeg.getvalue()),
        stream(f"/Type /XObject /Subtype /Image /Width {envers.width} /Height {envers.height} /ColorSpace /DeviceGray "
               "/BitsPerComponent 8 /Filter /FlateDecode", zlib.compress(envers.tobytes(), 9)),
    ]
    out = bytearray(b"%PDF-1.7\n%\xe2\xe3\xcf\xd3\n")
    positions = []
    for i, corps in enumerate(objets, start=1):
        positions.append(len(out))
        out += f"{i} 0 obj\n".encode() + corps + b"\nendobj\n"
    debut = len(out)
    out += f"xref\n0 {len(objets) + 1}\n0000000000 65535 f \n".encode()
    out += b"".join(f"{p:010d} 00000 n \n".encode() for p in positions)
    out += f"trailer\n<< /Size {len(objets) + 1} /Root 1 0 R >>\nstartxref\n{debut}\n%%EOF\n".encode()
    return bytes(out)


def main() -> None:
    OUT.parent.mkdir(parents=True, exist_ok=True)
    render(PARAGRAPHS, (900, 360)).save(OUT, optimize=True)
    SCAN.write_bytes(scan_pdf())
    for path in (OUT, SCAN):
        print(path, path.stat().st_size)


if __name__ == "__main__":
    main()
