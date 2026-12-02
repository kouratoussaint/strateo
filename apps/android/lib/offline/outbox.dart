import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:path_provider/path_provider.dart';

/// Opération mise en attente faute de réseau (parité Web, ADR-0029) : identifiant = UUID de l'objet créé,
/// donc jamais en double, et traitée de façon idempotente par le serveur.
class OutboxEntry {
  const OutboxEntry({
    required this.id,
    required this.userId,
    required this.workspaceId,
    required this.kind,
    required this.payload,
    required this.label,
    required this.createdAt,
    this.attempts = 0,
    this.status = 'pending',
    this.error,
  });

  final String id;
  final String userId;
  final String workspaceId;

  /// « audit.save », « plan.create » (identifiant du plan) ou « task.status » (identifiant de la tâche : un seul
  /// changement en attente par tâche, conditionné par sa version, ADR-0032).
  final String kind;
  final Map<String, Object?> payload;
  final String label;
  final String createdAt;
  final int attempts;

  /// pending ou failed (refus du serveur : décision de l'utilisateur).
  final String status;
  final String? error;

  OutboxEntry copyWith({
    int? attempts,
    String? status,
    String? error,
    bool clearError = false,
    Map<String, Object?>? payload,
    String? label,
  }) => OutboxEntry(
    id: id,
    userId: userId,
    workspaceId: workspaceId,
    kind: kind,
    payload: payload ?? this.payload,
    label: label ?? this.label,
    createdAt: createdAt,
    attempts: attempts ?? this.attempts,
    status: status ?? this.status,
    error: clearError ? null : (error ?? this.error),
  );

  Map<String, Object?> toJson() => {
    'id': id,
    'userId': userId,
    'workspaceId': workspaceId,
    'kind': kind,
    'payload': payload,
    'label': label,
    'createdAt': createdAt,
    'attempts': attempts,
    'status': status,
    'error': error,
  };

  static OutboxEntry fromJson(Map<String, Object?> j) => OutboxEntry(
    id: j['id']! as String,
    userId: j['userId']! as String,
    workspaceId: j['workspaceId']! as String,
    kind: j['kind']! as String,
    payload: (j['payload']! as Map).cast<String, Object?>(),
    label: j['label']! as String,
    createdAt: j['createdAt']! as String,
    attempts: (j['attempts'] as num?)?.toInt() ?? 0,
    status: j['status'] as String? ?? 'pending',
    error: j['error'] as String?,
  );
}

abstract interface class OutboxStore {
  Future<List<OutboxEntry>> list(String userId);
  Future<void> put(OutboxEntry entry);
  Future<void> remove(String id);

  /// Changement de contenu (rafraîchissement de l'affichage).
  Stream<void> get changes;
}

int _byDate(OutboxEntry a, OutboxEntry b) {
  final c = a.createdAt.compareTo(b.createdAt);
  return c != 0 ? c : a.id.compareTo(b.id);
}

/// Stockage en mémoire (tests).
class MemoryOutboxStore implements OutboxStore {
  final entries = <String, OutboxEntry>{};
  final _changes = StreamController<void>.broadcast();

  @override
  Stream<void> get changes => _changes.stream;

  @override
  Future<List<OutboxEntry>> list(String userId) async =>
      entries.values.where((e) => e.userId == userId).toList()..sort(_byDate);

  @override
  Future<void> put(OutboxEntry entry) async {
    entries[entry.id] = entry;
    _changes.add(null);
  }

  @override
  Future<void> remove(String id) async {
    entries.remove(id);
    _changes.add(null);
  }
}

/// File persistante dans le dossier privé de l'application (écriture atomique : fichier temporaire puis renommage).
class FileOutboxStore implements OutboxStore {
  FileOutboxStore([Future<Directory> Function()? directory]) : _directory = directory ?? getApplicationSupportDirectory;

  final Future<Directory> Function() _directory;
  final _changes = StreamController<void>.broadcast();
  Future<void> _lock = Future.value();

  @override
  Stream<void> get changes => _changes.stream;

  Future<File> get _file async => File('${(await _directory()).path}/outbox.json');

  Future<Map<String, OutboxEntry>> _read() async {
    final f = await _file;
    if (!f.existsSync()) return {};
    try {
      final list = jsonDecode(await f.readAsString()) as List<Object?>;
      return {for (final e in list.cast<Map<String, Object?>>().map(OutboxEntry.fromJson)) e.id: e};
    } on Object {
      // Fichier illisible : on ne l'écrase pas en silence, il est conservé à côté pour diagnostic.
      await f.rename('${f.path}.illisible');
      return {};
    }
  }

  Future<void> _write(Map<String, OutboxEntry> entries) async {
    final f = await _file;
    final tmp = File('${f.path}.tmp');
    await tmp.writeAsString(jsonEncode([for (final e in entries.values) e.toJson()]), flush: true);
    await tmp.rename(f.path);
  }

  /// Opérations sérialisées : pas d'écriture concurrente du fichier.
  Future<T> _locked<T>(Future<T> Function() action) {
    final result = _lock.then((_) => action());
    _lock = result.then((_) {}, onError: (_) {});
    return result;
  }

  @override
  Future<List<OutboxEntry>> list(String userId) =>
      _locked(() async => (await _read()).values.where((e) => e.userId == userId).toList()..sort(_byDate));

  @override
  Future<void> put(OutboxEntry entry) => _locked(() async {
    final all = await _read();
    all[entry.id] = entry;
    await _write(all);
    _changes.add(null);
  });

  @override
  Future<void> remove(String id) => _locked(() async {
    final all = await _read();
    all.remove(id);
    await _write(all);
    _changes.add(null);
  });
}
