import 'dart:typed_data';
import 'dart:ui' show Color;

import 'package:pdf/pdf.dart';
import 'package:pdf/widgets.dart' as pw;

import '../design/tokens.g.dart';
import 'model.dart';

/// Ressources du rapport : Inter 400 et 600 statiques (identiques au Web), symbole validé et logos facultatifs du
/// client et du préparateur (kit de marque, ADR-0033).
class ReportAssets {
  const ReportAssets({
    required this.regular,
    required this.semibold,
    required this.symbol,
    this.clientLogo,
    this.preparerLogo,
  });
  final ByteData regular;
  final ByteData semibold;
  final Uint8List symbol;
  final Uint8List? clientLogo;
  final Uint8List? preparerLogo;

  ReportAssets withLogos({Uint8List? client, Uint8List? preparer}) =>
      ReportAssets(regular: regular, semibold: semibold, symbol: symbol, clientLogo: client, preparerLogo: preparer);
}

/// Logo facultatif : une image illisible est ignorée (le rapport reste générable).
pw.MemoryImage? _logo(Uint8List? bytes) {
  if (bytes == null) return null;
  try {
    return pw.MemoryImage(bytes);
  } on Object {
    return null;
  }
}

PdfColor _c(Color c) => PdfColor.fromInt(c.toARGB32());

final _text = _c(StLight.text);
final _muted = _c(StLight.secondaryText);
final _primary = _c(StLight.primaryText);
final _border = _c(StLight.border);
final _zebra = _c(StLight.background);
final _tones = {
  ReportTone.danger: _c(StLight.errorText),
  ReportTone.warning: _c(StLight.warningText),
  ReportTone.info: _c(StLight.infoText),
  ReportTone.success: _c(StLight.successText),
  ReportTone.neutral: _c(StLight.secondaryText),
};

/// Remplace ce que la police ne sait pas dessiner (émojis, autres écritures) par □, retire les caractères de contrôle.
String printable(String text, Set<int> supported) {
  final out = StringBuffer();
  for (final cp in text.replaceAll('\r\n', '\n').replaceAll('\r', '\n').runes) {
    if (cp == 0x0A) {
      out.writeCharCode(cp);
    } else if (cp < 0x20 || (cp >= 0x7F && cp < 0xA0)) {
      out.write(' ');
    } else {
      out.write(supported.contains(cp) ? String.fromCharCode(cp) : '□');
    }
  }
  return out.toString();
}

/// Génère le PDF du rapport (A4, pages numérotées), même contenu que le Web.
Future<Uint8List> renderReportPdf(ReportModel model, ReportAssets assets, DateTime generatedAt) {
  final regular = pw.Font.ttf(assets.regular);
  final semibold = pw.Font.ttf(assets.semibold);
  final supported = TtfParser(assets.regular).charToGlyphIndexMap.keys.toSet()
    ..retainAll(TtfParser(assets.semibold).charToGlyphIndexMap.keys);
  String p(String s) => printable(s, supported);

  final doc = pw.Document(
    title: '${model.title} — ${model.subtitle}',
    author: 'Stratéo',
    creator: 'Stratéo',
    producer: 'Stratéo (pdf)',
    subject: 'Rapport d’audit Stratéo Core',
    theme: pw.ThemeData.withFont(base: regular, bold: semibold),
  );
  final body = pw.TextStyle(fontNormal: regular, fontBold: semibold, fontSize: 10, color: _text, lineSpacing: 2);
  final muted = body.copyWith(color: _muted);
  final strong = body.copyWith(fontWeight: pw.FontWeight.bold, fontSize: 11);
  final symbol = pw.MemoryImage(assets.symbol);
  final preparerLogo = _logo(assets.preparerLogo);
  final clientLogo = _logo(assets.clientLogo);

  pw.Widget facts(List<(String, String)> rows) => pw.Column(
    crossAxisAlignment: pw.CrossAxisAlignment.start,
    children: [
      for (final (k, v) in rows)
        pw.Padding(
          padding: const pw.EdgeInsets.only(bottom: 3),
          child: pw.Row(
            crossAxisAlignment: pw.CrossAxisAlignment.start,
            children: [
              pw.SizedBox(width: 130, child: pw.Text(p(k), style: muted)),
              pw.Expanded(child: pw.Text(p(v), style: body)),
            ],
          ),
        ),
    ],
  );

  List<pw.Widget> block(ReportBlock b) => switch (b) {
    ReportParagraph(:final text, :final tone) => [
      pw.Padding(
        padding: const pw.EdgeInsets.only(bottom: 6),
        child: pw.Text(p(text), style: tone == 'muted' ? muted : (tone == 'strong' ? strong : body)),
      ),
    ],
    ReportFacts(:final rows) => [facts(rows), pw.SizedBox(height: 6)],
    ReportSubheading(:final text) => [
      pw.Padding(
        padding: const pw.EdgeInsets.only(top: 4, bottom: 4),
        child: pw.Text(p(text), style: strong.copyWith(fontSize: 11.5)),
      ),
    ],
    ReportTable(:final columns, :final widths, :final rows) => [
      pw.TableHelper.fromTextArray(
        headers: [for (final c in columns) p(c)],
        data: [
          for (final r in rows) [for (final v in r) p(v)],
        ],
        headerStyle: body.copyWith(fontWeight: pw.FontWeight.bold, fontSize: 9),
        cellStyle: body.copyWith(fontSize: 9),
        headerDecoration: pw.BoxDecoration(color: _zebra),
        headerAlignment: pw.Alignment.centerLeft,
        cellAlignment: pw.Alignment.topLeft,
        border: pw.TableBorder(
          horizontalInside: pw.BorderSide(color: _border, width: 0.75),
          bottom: pw.BorderSide(color: _border, width: 0.75),
          top: pw.BorderSide(color: _border, width: 0.75),
        ),
        columnWidths: {for (var i = 0; i < widths.length; i++) i: pw.FlexColumnWidth(widths[i])},
      ),
      pw.SizedBox(height: 10),
    ],
    // Un élément reste entier sur une page (contenus bornés : constat ≤ 300 caractères, description ≤ 2 000).
    ReportItem(:final tag, :final tone, :final title, :final lines) => [
      pw.Inseparable(
        child: pw.Container(
          margin: const pw.EdgeInsets.only(bottom: 10),
          padding: const pw.EdgeInsets.only(left: 9),
          decoration: pw.BoxDecoration(
            border: pw.Border(left: pw.BorderSide(color: tag == null ? _border : _tones[tone]!, width: 3)),
          ),
          child: pw.Column(
            crossAxisAlignment: pw.CrossAxisAlignment.start,
            children: [
              if (tag != null)
                pw.Text(
                  p(tag.toUpperCase()),
                  style: body.copyWith(fontWeight: pw.FontWeight.bold, fontSize: 8.5, color: _tones[tone]),
                ),
              pw.Text(p(title), style: body.copyWith(fontWeight: pw.FontWeight.bold, fontSize: 10.5)),
              for (final l in lines)
                if (l.isNotEmpty) pw.Text(p(l), style: body),
            ],
          ),
        ),
      ),
    ],
  };

  doc.addPage(
    pw.MultiPage(
      pageFormat: PdfPageFormat.a4.copyWith(marginLeft: 50, marginRight: 50, marginTop: 50, marginBottom: 50),
      maxPages: 200,
      footer: (context) => pw.Container(
        padding: const pw.EdgeInsets.only(top: 6),
        decoration: pw.BoxDecoration(
          border: pw.Border(top: pw.BorderSide(color: _border, width: 0.5)),
        ),
        child: pw.Row(
          children: [
            pw.Expanded(
              child: pw.Text(
                p(model.footer),
                style: muted.copyWith(fontSize: 8),
                maxLines: 1,
                overflow: pw.TextOverflow.clip,
              ),
            ),
            pw.Text('Page ${context.pageNumber} / ${context.pagesCount}', style: muted.copyWith(fontSize: 8)),
          ],
        ),
      ),
      build: (context) => [
        pw.Row(
          children: [
            pw.Image(symbol, height: 34),
            pw.SizedBox(width: 10),
            pw.Text('Stratéo', style: body.copyWith(fontWeight: pw.FontWeight.bold, fontSize: 18)),
            // Logo du préparateur du rapport, à droite de l'en-tête (parité Web).
            if (preparerLogo != null) ...[
              pw.Spacer(),
              pw.ConstrainedBox(
                constraints: const pw.BoxConstraints(maxWidth: 150, maxHeight: 34),
                child: pw.Image(preparerLogo, fit: pw.BoxFit.contain),
              ),
            ],
          ],
        ),
        pw.SizedBox(height: 22),
        // Logo du client au-dessus du titre (kit de marque).
        if (clientLogo != null) ...[
          pw.ConstrainedBox(
            constraints: const pw.BoxConstraints(maxWidth: 200, maxHeight: 60),
            child: pw.Image(clientLogo, fit: pw.BoxFit.contain, alignment: pw.Alignment.centerLeft),
          ),
          pw.SizedBox(height: 16),
        ],
        pw.Text(p(model.title), style: body.copyWith(fontWeight: pw.FontWeight.bold, fontSize: 20)),
        pw.Text(p(model.subtitle), style: muted.copyWith(fontSize: 13)),
        pw.SizedBox(height: 10),
        facts(model.meta),
        for (final section in model.sections) ...[
          pw.SizedBox(height: 14),
          pw.Container(
            padding: const pw.EdgeInsets.only(bottom: 2),
            margin: const pw.EdgeInsets.only(bottom: 8),
            decoration: pw.BoxDecoration(
              border: pw.Border(bottom: pw.BorderSide(color: _primary)),
            ),
            child: pw.Text(
              p(section.heading),
              style: body.copyWith(fontWeight: pw.FontWeight.bold, fontSize: 14, color: _primary),
            ),
          ),
          for (final b in section.blocks) ...block(b),
        ],
      ],
    ),
  );
  return doc.save();
}
