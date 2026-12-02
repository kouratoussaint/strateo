import 'csv.dart';
import 'file_source.dart';
import 'posts.dart';
import 'table.dart';
import 'xlsx.dart';

class LoadedFile {
  const LoadedFile(this.name, this.sha256, this.table);
  final String name;
  final String sha256;
  final ImportedTable table;
}

/// Lecture du fichier sur l'appareil : XLSX reconnu à sa signature d'archive, sinon CSV. Rien n'est envoyé (parité Web).
LoadedFile readImportFile(PickedFile file) {
  final bytes = file.bytes;
  if (bytes.length > ImportLimits.maxBytes) throw const ImportError(ImportErrorKind.tooLarge);
  if (bytes.isEmpty) throw const ImportError(ImportErrorKind.empty);
  final isZip = bytes.length >= 4 && bytes[0] == 0x50 && bytes[1] == 0x4b && bytes[2] == 0x03 && bytes[3] == 0x04;
  final lower = file.name.toLowerCase();
  final ImportedTable table;
  if (isZip) {
    if (!lower.endsWith('.xlsx')) throw const ImportError(ImportErrorKind.unsupported);
    table = readXlsx(bytes);
  } else if (lower.endsWith('.csv') || lower.endsWith('.txt')) {
    table = parseCsv(decodeText(bytes));
  } else {
    throw const ImportError(ImportErrorKind.unsupported);
  }
  return LoadedFile(file.name, sha256Hex(bytes), table);
}
