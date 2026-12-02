import 'dart:typed_data';

import 'package:file_picker/file_picker.dart';

import 'table.dart';

class PickedFile {
  const PickedFile(this.name, this.bytes);
  final String name;
  final Uint8List bytes;
}

/// Choix d'un fichier sur l'appareil (sélecteur du système, sans permission de stockage). Remplaçable en test.
abstract interface class FileSource {
  /// null si l'utilisateur annule ; [ImportError] trop volumineux si le fichier dépasse 10 Mo (taille lue avant le contenu).
  Future<PickedFile?> pick(List<String> extensions);
}

class SystemFileSource implements FileSource {
  const SystemFileSource();

  @override
  Future<PickedFile?> pick(List<String> extensions) async {
    final files = await FilePicker.pickFiles(type: FileType.custom, allowedExtensions: extensions);
    if (files.isEmpty) return null;
    final f = files.first;
    final size = f.lengthSync() ?? await f.length();
    if (size != null && size > ImportLimits.maxBytes) throw const ImportError(ImportErrorKind.tooLarge);
    return PickedFile(f.name, await f.readAsBytes());
  }
}
