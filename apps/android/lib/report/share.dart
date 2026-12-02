import 'dart:typed_data';

import 'package:printing/printing.dart';

/// Envoi du rapport généré : feuille de partage du système (enregistrer, WhatsApp, e-mail…). Remplaçable en test.
abstract interface class ReportSharer {
  Future<void> share(Uint8List bytes, String fileName);
}

class PrintingReportSharer implements ReportSharer {
  const PrintingReportSharer();

  @override
  Future<void> share(Uint8List bytes, String fileName) async {
    await Printing.sharePdf(bytes: bytes, filename: fileName);
  }
}
