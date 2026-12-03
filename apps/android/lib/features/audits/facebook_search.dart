import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';

import '../../app/services.dart';
import '../../data/social.dart';
import '../../data/social_search.dart';
import '../../design/components.dart';
import '../../design/tokens.g.dart';
import 'profile_search.dart' show groupedFr;

/// Attente de la fin de la connexion dans Facebook (la connexion expire côté serveur après 10 minutes).
const _pollLimit = Duration(minutes: 10);

String _followers(FacebookPage p) =>
    p.followers == null ? 'abonnés : N/D' : '${groupedFr(p.followers!)} abonné${p.followers! > 1 ? 's' : ''}';

/// Audit automatique d'une Page Facebook (ADR-0056, parité Web). Deux voies : connecter la Page avec le compte qui la
/// gère (publications, réactions et vues uniques ; la connexion se fait dans le navigateur, aucun mot de passe ne
/// passe par Stratéo), ou lire une Page par son adresse (données publiques, soumises à la validation de Meta).
/// Android : pas de retour automatique ; la page de Facebook invite à revenir, l'application relit les Pages gérées.
class FacebookSearch extends ConsumerStatefulWidget {
  const FacebookSearch({
    super.key,
    required this.period,
    required this.onRead,
    this.pollInterval = const Duration(seconds: 2),
  });

  /// Période lue au moment de la lecture (voir ProfileSearch).
  final ({String start, String end}) Function() period;
  final void Function(FacebookRead read) onRead;
  final Duration pollInterval;

  @override
  ConsumerState<FacebookSearch> createState() => _FacebookSearchState();
}

class _FacebookSearchState extends ConsumerState<FacebookSearch> {
  final _query = TextEditingController();
  String? _connection;
  String? _loginUrl;
  List<FacebookPage>? _managed;
  List<FacebookPage>? _found;
  String? _busy;
  String? _error;
  Timer? _timer;
  DateTime _started = DateTime.now();

  FacebookRepository get _facebook => ref.read(servicesProvider).socialSearch.facebook;
  bool get _waiting => _connection != null && _managed == null;

  @override
  void dispose() {
    _timer?.cancel();
    _query.dispose();
    super.dispose();
  }

  void _fail(Object e) {
    if (!mounted) return;
    final kind = e is SocialSearchError ? e.kind : SocialSearchErrorKind.upstream;
    setState(() => _error = kind.messageFor(Platform.facebook));
  }

  void _schedule() {
    _timer?.cancel();
    _timer = Timer(widget.pollInterval, _poll);
  }

  Future<void> _poll() async {
    final connection = _connection;
    if (connection == null || !mounted) return;
    try {
      final pages = await _facebook.pages(connection);
      if (mounted && _connection == connection) setState(() => _managed = pages);
    } on Object catch (e) {
      if (!mounted || _connection != connection) return;
      final pending = e is SocialSearchError && e.kind == SocialSearchErrorKind.pending;
      if (pending && DateTime.now().difference(_started) < _pollLimit) {
        _schedule();
        return;
      }
      setState(() {
        _connection = null;
        _loginUrl = null;
      });
      _fail(pending ? const SocialSearchError(SocialSearchErrorKind.expired) : e);
    }
  }

  Future<void> _open(String url) async {
    final opened = await ref.read(servicesProvider).openUrl(Uri.parse(url));
    if (!opened && mounted) {
      setState(() => _error = 'Impossible d’ouvrir Facebook sur cet appareil. Installez ou activez un navigateur.');
    }
  }

  Future<void> _connect() async {
    setState(() {
      _error = null;
      _managed = null;
      _busy = 'connect';
    });
    try {
      // Pas d'origine : Facebook affiche un message invitant à revenir dans l'application.
      final login = await _facebook.connect(null);
      if (!mounted) return;
      _started = DateTime.now();
      setState(() {
        _connection = login.connection;
        _loginUrl = login.url;
      });
      _schedule();
      await _open(login.url);
    } on Object catch (e) {
      _fail(e);
    } finally {
      if (mounted) setState(() => _busy = null);
    }
  }

  void _cancel() {
    _timer?.cancel();
    final connection = _connection;
    if (connection != null) unawaited(_facebook.disconnect(connection).catchError((_) {}));
    setState(() {
      _connection = null;
      _loginUrl = null;
      _managed = null;
    });
  }

  Future<void> _read(FacebookPage page, String? via) async {
    setState(() {
      _error = null;
      _busy = page.id;
    });
    try {
      final period = widget.period();
      final read = await _facebook.read(page.id, period.start, period.end, via);
      if (mounted) widget.onRead(read);
    } on Object catch (e) {
      _fail(e);
    } finally {
      if (mounted) setState(() => _busy = null);
    }
  }

  Future<void> _search() async {
    setState(() {
      _error = null;
      _found = null;
    });
    final q = _query.text.trim();
    if (q.length < 2) {
      setState(() => _error = SocialSearchErrorKind.invalid.messageFor(Platform.facebook));
      return;
    }
    setState(() => _busy = 'search');
    try {
      final found = await _facebook.search(q);
      if (mounted) setState(() => _found = found);
    } on Object catch (e) {
      _fail(e);
    } finally {
      if (mounted) setState(() => _busy = null);
    }
  }

  Widget _pageList(ThemeData theme, List<FacebookPage> pages, String label, String? via) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    children: [
      Semantics(header: true, liveRegion: true, child: Text(label, style: theme.textTheme.titleMedium)),
      for (final p in pages)
        Container(
          margin: const EdgeInsets.only(top: 8),
          padding: const EdgeInsets.all(12),
          decoration: BoxDecoration(
            border: Border.all(color: theme.colorScheme.outlineVariant),
            borderRadius: BorderRadius.circular(StRadius.button),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Row(
                children: [
                  const ExcludeSemantics(child: StSocialIcon(platform: 'Facebook', size: 36)),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(p.name, style: theme.textTheme.titleSmall),
                        Text(
                          [?(p.username == null ? null : '@${p.username}'), ?p.category, _followers(p)].join(' · '),
                          style: theme.textTheme.bodySmall,
                        ),
                      ],
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 8),
              Align(
                alignment: Alignment.centerLeft,
                child: Semantics(
                  label: 'Auditer cette Page : ${p.name}',
                  excludeSemantics: true,
                  button: true,
                  enabled: _busy == null,
                  onTap: _busy == null ? () => _read(p, via) : null,
                  child: StButton(
                    label: 'Auditer cette Page',
                    variant: StButtonVariant.secondary,
                    loading: _busy == p.id,
                    onPressed: _busy == null ? () => _read(p, via) : null,
                  ),
                ),
              ),
            ],
          ),
        ),
    ],
  );

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final managed = _managed;
    final found = _found;
    final reading = _busy != null && _busy != 'search' && _busy != 'connect';
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Semantics(header: true, child: Text('Connecter la Page (recommandé)', style: theme.textTheme.titleMedium)),
        const SizedBox(height: 4),
        Text(
          'Connectez-vous avec le compte Facebook qui gère la Page : Stratéo lit ses publications, réactions, '
          'commentaires, partages et vues uniques de la période. Vous vous connectez sur Facebook ; aucun mot de passe '
          'ne passe par Stratéo, et l’accès cesse au bout de 15 minutes.',
          style: theme.textTheme.bodyMedium,
        ),
        const SizedBox(height: 8),
        if (_connection == null)
          Align(
            alignment: Alignment.centerLeft,
            child: StButton(
              label: 'Se connecter avec Facebook',
              icon: LucideIcons.logIn,
              loading: _busy == 'connect',
              onPressed: _busy == null ? _connect : null,
            ),
          ),
        if (_waiting) ...[
          Semantics(
            liveRegion: true,
            child: Text(
              'Terminez la connexion dans Facebook, puis revenez ici : vos Pages apparaîtront.',
              style: theme.textTheme.bodyMedium,
            ),
          ),
          Wrap(
            spacing: 8,
            children: [
              if (_loginUrl != null)
                StButton(label: 'Rouvrir Facebook', variant: StButtonVariant.ghost, onPressed: () => _open(_loginUrl!)),
              StButton(label: 'Annuler', variant: StButtonVariant.ghost, onPressed: _cancel),
            ],
          ),
        ],
        if (managed != null && managed.isEmpty)
          Semantics(
            liveRegion: true,
            child: const Text(
              'Aucune Page gérée par ce compte n’a été autorisée. Reconnectez-vous et cochez la Page à auditer.',
            ),
          ),
        if (managed != null && managed.isNotEmpty)
          _pageList(
            theme,
            managed,
            '${managed.length} Page${managed.length > 1 ? 's' : ''} gérée${managed.length > 1 ? 's' : ''}',
            _connection,
          ),
        const SizedBox(height: 20),
        Semantics(header: true, child: Text('Ou lire une Page par son adresse', style: theme.textTheme.titleMedium)),
        const SizedBox(height: 8),
        StTextField(
          label: 'Adresse de la Page Facebook, @nom ou identifiant',
          help:
              'Données publiques seulement. Tant que Meta n’a pas validé l’application, seules les Pages dont '
              'l’administrateur est testeur sont lisibles.',
          controller: _query,
          maxLength: 200,
          keyboardType: TextInputType.url,
          textInputAction: TextInputAction.search,
          onSubmitted: (_) => _busy == null ? _search() : null,
        ),
        Align(
          alignment: Alignment.centerLeft,
          child: StButton(
            label: 'Lire la Page',
            icon: LucideIcons.link2,
            variant: StButtonVariant.secondary,
            loading: _busy == 'search',
            onPressed: _busy == null ? _search : null,
          ),
        ),
        if (found != null && found.isEmpty)
          Semantics(liveRegion: true, child: const Text('Aucune Page trouvée à cette adresse.')),
        if (found != null && found.isNotEmpty) ...[
          const SizedBox(height: 8),
          _pageList(theme, found, 'Page trouvée', null),
        ],
        if (reading) ...[
          const SizedBox(height: 8),
          const StLoadingState(label: 'Lecture de la Page et des publications de la période…'),
        ],
        if (_error != null) ...[
          const SizedBox(height: 8),
          StAlert(tone: StTone.danger, title: 'Lecture de Facebook impossible', message: _error),
        ],
      ],
    );
  }
}
