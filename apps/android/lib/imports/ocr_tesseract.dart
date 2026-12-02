import 'dart:io';

import 'package:flutter/services.dart';
import 'package:path_provider/path_provider.dart';

import 'ocr.dart';

/// Données de langue embarquées (assets/tessdata, mêmes que le Web).
const _langAsset = 'assets/tessdata/fra.traineddata';

/// Lecture sur l'appareil avec Tesseract4Android (canal « com.strateo.app/ocr », MainActivity.kt, ADR-0044).
class TesseractOcr implements OcrEngine {
  TesseractOcr({MethodChannel? channel, Future<String> Function()? prepare})
    : _channel = channel ?? const MethodChannel('com.strateo.app/ocr'),
      _prepareData = prepare;

  final MethodChannel _channel;

  /// Préparation des données de langue, remplaçable en test.
  final Future<String> Function()? _prepareData;
  Future<String>? _dataPath;

  /// Copie unique des données de langue dans le dossier privé de l'application (Tesseract lit un fichier).
  Future<String> _prepare() async {
    final dir = await getApplicationSupportDirectory();
    final file = File('${dir.path}/tessdata/fra.traineddata');
    final data = await rootBundle.load(_langAsset);
    if (!file.existsSync() || file.lengthSync() != data.lengthInBytes) {
      await file.parent.create(recursive: true);
      await file.writeAsBytes(data.buffer.asUint8List(data.offsetInBytes, data.lengthInBytes), flush: true);
    }
    return dir.path;
  }

  @override
  Future<List<OcrBlock>> recognize(Uint8List image, int page, {int rotation = 0}) async {
    final String dataPath;
    try {
      dataPath = await (_dataPath ??= (_prepareData ?? _prepare)());
    } on Object {
      _dataPath = null;
      throw const OcrError(OcrErrorKind.unavailable);
    }
    try {
      final lines = await _channel.invokeListMethod<Map<Object?, Object?>>('recognize', {
        'image': image,
        'dataPath': dataPath,
        'rotation': rotation,
      });
      return ocrBlocksFromLines([for (final l in lines ?? const <Map<Object?, Object?>>[]) OcrLine.fromMap(l)], page);
    } on PlatformException catch (e) {
      throw OcrError(switch (e.code) {
        'too_large' => OcrErrorKind.tooLarge,
        'unavailable' => OcrErrorKind.unavailable,
        _ => OcrErrorKind.unreadable,
      });
    } on MissingPluginException {
      throw const OcrError(OcrErrorKind.unavailable);
    }
  }
}
