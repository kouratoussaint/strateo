import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';

import '../../app/services.dart';
import '../../data/social.dart';
import '../../data/social_search.dart';
import '../../design/components.dart';
import '../../design/tokens.g.dart';
import 'facebook_search.dart';

/// Entier groupé par milliers (espace fine insécable, comme le Web en français).
String groupedFr(int n) {
  final s = '$n';
  final out = StringBuffer();
  for (var i = 0; i < s.length; i++) {
    if (i > 0 && (s.length - i) % 3 == 0) out.write(' ');
    out.write(s[i]);
  }
  return out.toString();
}

String _count(int n, String one, String many) => '${groupedFr(n)} ${n > 1 ? many : one}';

String _stats(SocialChannel c) {
  final subscribers = c.subscribers == null ? 'abonnés masqués' : _count(c.subscribers!, 'abonné', 'abonnés');
  return c.videos == null ? subscribers : '$subscribers · ${_count(c.videos!, 'vidéo', 'vidéos')}';
}

/// Saisie et résultats gardés par l'assistant (ADR-0049) : on les retrouve en revenant à la recherche. L'assistant
/// la crée et la libère.
class ProfileSearchMemory {
  final query = TextEditingController();
  List<SocialChannel>? results;

  void dispose() => query.dispose();
}

/// Audit automatique (ADR-0048, parité Web) : la personne tape un nom, @nom ou l'adresse du profil, choisit parmi les
/// résultats ; les données publiques sont lues par l'API officielle du réseau et versées dans la saisie, vérifiée avant
/// l'analyse.
class ProfileSearch extends ConsumerStatefulWidget {
  const ProfileSearch({
    super.key,
    required this.platform,
    required this.period,
    required this.memory,
    required this.onRead,
    required this.onFacebookRead,
    this.facebookPollInterval = const Duration(seconds: 2),
  });

  final Platform? platform;

  /// Période lue au moment de la lecture : les dates peuvent changer sans reconstruire la recherche.
  final ({String start, String end}) Function() period;
  final ProfileSearchMemory memory;
  final void Function(SocialRead read) onRead;
  final void Function(FacebookRead read) onFacebookRead;
  final Duration facebookPollInterval;

  @override
  ConsumerState<ProfileSearch> createState() => _ProfileSearchState();
}

class _ProfileSearchState extends ConsumerState<ProfileSearch> {
  String? _busy;
  String? _error;

  /// Réseau choisi quand il n'est pas précisé dans les paramètres (YouTube par défaut).
  Platform _chosen = Platform.youtube;

  /// Réseau lu : celui des paramètres s'il est pris en charge, sinon le choix de la personne.
  Platform? get _target {
    final p = widget.platform;
    if (p == null) return _chosen;
    return searchablePlatforms.contains(p) ? p : null;
  }

  /// Réseau non précisé : choix du réseau à lire (parité Web).
  Widget _chooser(ThemeData theme) => Column(
    crossAxisAlignment: CrossAxisAlignment.start,
    children: [
      Semantics(header: true, child: Text('Réseau à lire', style: theme.textTheme.titleSmall)),
      const SizedBox(height: 4),
      Wrap(
        spacing: 8,
        runSpacing: 8,
        children: [
          for (final p in searchablePlatforms)
            Semantics(
              inMutuallyExclusiveGroup: true,
              checked: _chosen == p,
              child: ChoiceChip(
                avatar: ExcludeSemantics(child: StSocialIcon(platform: p.label, size: 22)),
                label: Text(p.label),
                selected: _chosen == p,
                showCheckmark: false,
                onSelected: (_) => setState(() {
                  _chosen = p;
                  _error = null;
                }),
              ),
            ),
        ],
      ),
      const SizedBox(height: 12),
    ],
  );

  void _fail(Object e) {
    if (!mounted) return;
    setState(() => _error = (e is SocialSearchError ? e.kind : SocialSearchErrorKind.upstream).message);
  }

  Future<void> _search() async {
    final target = _target!;
    setState(() {
      _error = null;
      widget.memory.results = null;
    });
    final q = widget.memory.query.text.trim();
    if (q.length < 2) {
      setState(() => _error = SocialSearchErrorKind.invalid.message);
      return;
    }
    setState(() => _busy = 'search');
    try {
      final found = await ref.read(servicesProvider).socialSearch.search(target, q);
      if (mounted) setState(() => widget.memory.results = found);
    } on Object catch (e) {
      _fail(e);
    } finally {
      if (mounted) setState(() => _busy = null);
    }
  }

  Future<void> _pick(SocialChannel c) async {
    setState(() {
      _error = null;
      _busy = c.id;
    });
    try {
      final read = await ref
          .read(servicesProvider)
          .socialSearch
          .read(_target!, c.id, widget.period().start, widget.period().end);
      if (mounted) widget.onRead(read);
    } on Object catch (e) {
      _fail(e);
    } finally {
      if (mounted) setState(() => _busy = null);
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final target = _target;
    if (target == null) {
      return Text(
        'La recherche automatique d’un profil est disponible pour YouTube et Facebook. Pour ${widget.platform!.label}, continuez : '
        'saisie guidée, capture d’écran ou export.',
        style: theme.textTheme.bodyMedium,
      );
    }
    final chooser = widget.platform == null ? _chooser(theme) : null;
    if (target == Platform.facebook) {
      return Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          ?chooser,
          FacebookSearch(
            period: widget.period,
            onRead: widget.onFacebookRead,
            pollInterval: widget.facebookPollInterval,
          ),
        ],
      );
    }
    final results = widget.memory.results;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        ?chooser,
        Text(
          'Tapez le nom du profil ${target.label}, son @nom ou son adresse, puis choisissez-le : ses données publiques sont '
          'lues par l’API officielle du réseau et préparées pour l’audit. Vous les vérifiez avant l’analyse. Aucun mot de '
          'passe n’est demandé.',
          style: theme.textTheme.bodyMedium,
        ),
        const SizedBox(height: 8),
        StTextField(
          label: 'Nom du profil ${target.label}, @nom ou adresse',
          controller: widget.memory.query,
          maxLength: 100,
          textInputAction: TextInputAction.search,
          onSubmitted: (_) => _busy == null ? _search() : null,
        ),
        Align(
          alignment: Alignment.centerLeft,
          child: StButton(
            label: 'Rechercher',
            icon: LucideIcons.search,
            loading: _busy == 'search',
            onPressed: _busy == null ? _search : null,
          ),
        ),
        if (_busy != null && _busy != 'search') ...[
          const SizedBox(height: 8),
          const StLoadingState(label: 'Lecture du profil et des publications de la période…'),
        ],
        if (_error != null) ...[
          const SizedBox(height: 8),
          StAlert(tone: StTone.danger, title: 'Recherche impossible', message: _error),
        ],
        if (results != null && results.isEmpty) ...[
          const SizedBox(height: 8),
          Semantics(
            liveRegion: true,
            child: const Text('Aucun profil trouvé. Essayez son @nom ou l’adresse exacte du profil.'),
          ),
        ],
        if (results != null && results.isNotEmpty) ...[
          const SizedBox(height: 12),
          Semantics(
            header: true,
            liveRegion: true,
            child: Text(
              '${results.length} profil${results.length > 1 ? 's' : ''} trouvé${results.length > 1 ? 's' : ''}',
              style: theme.textTheme.titleMedium,
            ),
          ),
          for (final c in results)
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
                  Text(c.name, style: theme.textTheme.titleSmall),
                  Text('${c.handle == null ? '' : '${c.handle} · '}${_stats(c)}', style: theme.textTheme.bodySmall),
                  if (c.description.isNotEmpty)
                    Text(c.description, maxLines: 2, overflow: TextOverflow.ellipsis, style: theme.textTheme.bodySmall),
                  const SizedBox(height: 8),
                  Align(
                    alignment: Alignment.centerLeft,
                    child: Semantics(
                      label: 'Auditer ce profil : ${c.name}',
                      excludeSemantics: true,
                      button: true,
                      enabled: _busy == null,
                      onTap: _busy == null ? () => _pick(c) : null,
                      child: StButton(
                        label: 'Auditer ce profil',
                        variant: StButtonVariant.secondary,
                        loading: _busy == c.id,
                        onPressed: _busy == null ? () => _pick(c) : null,
                      ),
                    ),
                  ),
                ],
              ),
            ),
        ],
      ],
    );
  }
}
