import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';
import 'package:strateo_analytics_engine/strateo_analytics_engine.dart' as an;
import 'package:strateo_audit_engine/strateo_audit_engine.dart';
import 'package:strateo_score_engine/strateo_score_engine.dart' as sc;

import '../../app/auth_controller.dart';
import '../../app/feedback.dart';
import '../../app/services.dart';
import '../../audit/describe.dart';
import '../../audit/draft.dart';
import '../../data/brand.dart';
import '../imports/import_account_stats.dart';
import '../imports/pdf_texts.dart';
import 'audit_images.dart';
import 'profile_search.dart';
import '../../audit/social_import.dart';
import '../../audit/framework.dart';
import '../../audit/payload.dart';
import '../../audit/text_regions.dart';
import '../../audit/time.dart';
import '../../data/ids.dart';
import '../../data/profiles.dart';
import '../../data/social.dart';
import '../../data/workspace_detail.dart';
import '../../data/workspaces.dart';
import '../../design/components.dart';
import '../../offline/outbox.dart';
import '../../offline/sync.dart';
import '../../design/tokens.g.dart';
import '../auth/auth_scaffold.dart';
import '../imports/import_posts.dart';
import 'audit_labels.dart';

/// Origine de la bio importée, rappelée à la vérification (parité Web).
String _bioOrigin(String importLabel) {
  if (importLabel.contains('API officielle')) return ' (lu par l’API officielle du réseau)';
  if (importLabel.contains('PDF scanné')) return ' (bio tirée d’un PDF scanné, lu par reconnaissance de texte)';
  if (importLabel.contains('capture')) return ' (bio tirée d’une capture, lue par reconnaissance de texte)';
  return ' (bio tirée d’un PDF)';
}

const _textLabels = {
  'name': ('Nom affiché du profil', null, false),
  'bio': ('Bio ou description', null, true),
  'category': ('Catégorie', null, false),
  'contactText': ('Coordonnées visibles', 'Téléphone, WhatsApp, e-mail tels qu’ils apparaissent.', false),
  'location': ('Adresse ou localisation', null, false),
  'hours': ('Horaires', null, false),
  'links': ('Liens du profil', 'Un lien par ligne ou séparés par des espaces.', true),
};

const _flagLabels = {
  'photoPresent': 'Photo de profil',
  'coverPresent': 'Photo de couverture',
  'servicesDescribed': 'Produits ou services décrits',
  'catalogPresent': 'Catalogue ou boutique',
  'reviewsPresent': 'Avis clients visibles',
  'faqPresent': 'Questions fréquentes ou réponses rapides',
  'conversionPathPresent': 'Moyen de commander ou réserver',
};

const _formatLabels = {
  an.PostFormat.image: 'Image',
  an.PostFormat.carousel: 'Carrousel',
  an.PostFormat.video: 'Vidéo',
  an.PostFormat.reel: 'Reel ou vidéo courte',
  an.PostFormat.story: 'Story',
  an.PostFormat.text: 'Texte',
  an.PostFormat.link: 'Lien',
  an.PostFormat.other: 'Autre',
};

/// Nouvel audit en mode Core (parité avec le Web, ADR-0021) : paramètres, données, vérification,
/// analyse sur l'appareil, enregistrement atomique et idempotent.
class NewAuditScreen extends ConsumerWidget {
  const NewAuditScreen({super.key, required this.workspaceId});

  final String workspaceId;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final detail = ref.watch(workspaceDetailProvider(workspaceId));
    final framework = ref.watch(frameworkProvider);
    return switch ((detail, framework)) {
      (AsyncValue(value: final w?), AsyncValue(value: final f?)) =>
        w.archived
            ? const Padding(
                padding: EdgeInsets.all(StSpace.screenMargin),
                child: StAlert(
                  tone: StTone.warning,
                  title: 'Espace archivé',
                  message: 'Réactivez l’espace pour réaliser un audit.',
                ),
              )
            : _Wizard(w: w, framework: f),
      (AsyncValue(hasError: true), _) || (_, AsyncValue(hasError: true)) => StErrorState(
        title: 'Espace indisponible',
        message: dataErrorMessage(detail.error ?? framework.error),
        onRetry: () => ref.invalidate(workspaceDetailProvider(workspaceId)),
      ),
      _ => const StLoadingState(label: 'Chargement de l’espace…'),
    };
  }
}

class _Wizard extends ConsumerStatefulWidget {
  const _Wizard({required this.w, required this.framework});

  final WorkspaceDetail w;
  final sc.Framework framework;

  @override
  ConsumerState<_Wizard> createState() => _WizardState();
}

class _WizardState extends ConsumerState<_Wizard> {
  /// Zones de texte mesurées (ADR-0043) pour la vérification : rien si aucune n'est indiquée (parité Web).
  String _zonesLine() {
    final (:measured, :low) = regionsSummary([for (final i in _d.images) i.textRegions]);
    if (measured == 0) return '';
    final s = measured > 1 ? 's' : '';
    return ' · $measured zone$s de texte mesurée$s, dont $low sous 4,5:1';
  }

  late final String _tz = widget.w.profile?.timezone ?? 'Africa/Ouagadougou';
  late final AuditDraft _d = () {
    final today = todayIn(_tz);
    return AuditDraft(
      type: widget.w.type == WorkspaceType.prospect ? 'prospect' : 'full',
      platform: widget.w.socialAccounts.firstOrNull?.platform,
      periodStart: addDays(today, -29),
      periodEnd: today,
    );
  }();
  int _step = 1;
  // Étapes déjà affichées (ADR-0049) : « Retour », la flèche de l'en-tête et le bouton Retour du téléphone y ramènent
  // sans perdre la saisie ; depuis la première étape, ils quittent l'assistant.
  final _history = <int>[];
  // Chaque étape s'affiche depuis son début.
  final _scroll = ScrollController();
  // Recherche d'un profil gardée quand on revient à la première étape (ADR-0049).
  final _search = ProfileSearchMemory();
  // Données lues par l'API officielle du réseau (ADR-0048), annoncées à la vérification.
  SocialImportSummary? _imported;
  var _issues = <DraftIssue>[];
  String? _engineError;
  CoreAuditResult? _result;
  List<DraftSource> _sources = const [];
  // Identifiant et date fixés : un nouvel essai d'enregistrement ne crée pas de doublon.
  final _auditId = uuidV4();
  final _capturedAt = DateTime.now().toUtc().toIso8601String();
  bool _saving = false;
  Object? _saveError;
  var _postSeq = 0;
  // Contrôleurs conservés entre les reconstructions (curseur et saisie intacts), libérés à la fermeture.
  final _controllers = <String, TextEditingController>{};

  TextEditingController _ctrl(String key, String initial) =>
      _controllers.putIfAbsent(key, () => TextEditingController(text: initial));

  @override
  void dispose() {
    for (final c in _controllers.values) {
      c.dispose();
    }
    _search.dispose();
    _scroll.dispose();
    super.dispose();
  }

  void _toTop() {
    if (_scroll.hasClients) _scroll.jumpTo(0);
  }

  void _goTo(int step) {
    _history.add(_step);
    _step = step;
    _toTop();
  }

  /// Étape affichée juste avant (à appeler dans `setState`). Le résultat d'une analyse dont les données ont été
  /// rouvertes n'est plus valable : c'est alors la vérification qui revient, une seule fois.
  void _back() {
    while (_history.isNotEmpty) {
      var previous = _history.removeLast();
      if (previous == 4 && _result == null) previous = 3;
      if (previous != _step) {
        _step = previous;
        _toTop();
        return;
      }
    }
  }

  String? _issue(String field) => _issues.where((i) => i.field == field).firstOrNull?.message;

  /// Kit de marque de l'espace (ADR-0033) : couleurs de référence des visuels et contexte de marque de l'audit.
  BrandKit? get _brand => ref.watch(brandKitProvider(widget.w.id)).value;

  void _analyse() {
    final found = validateDraft(_d);
    setState(() {
      _issues = found;
      _engineError = null;
    });
    if (found.isNotEmpty) return;
    try {
      final built = toAuditData(
        _d,
        AuditContext(
          sector: widget.w.profile?.sectorId,
          brand: _brand == null
              ? null
              : BrandContext(name: _brand!.brandName, colors: _brand!.palette, fonts: _brand!.fonts),
          timezone: _tz,
          newId: uuidV4,
          nowIso: DateTime.now().toUtc().toIso8601String(),
        ),
      );
      setState(() {
        _result = runCoreAudit(widget.framework, built.data);
        _sources = built.sources;
        _goTo(4);
      });
    } on Object {
      setState(
        () => _engineError = 'Les données saisies n’ont pas pu être analysées. Vérifiez les valeurs puis réessayez.',
      );
    }
  }

  bool _queued = false;

  Future<void> _save() async {
    final result = _result;
    if (result == null) return;
    setState(() {
      _saving = true;
      _saveError = null;
    });
    final services = ref.read(servicesProvider);
    final payload = toSavePayload(
      auditId: _auditId,
      workspaceId: widget.w.id,
      draft: _d,
      sources: _sources,
      result: result,
      framework: widget.framework,
      capturedAtIso: _capturedAt,
    );
    // Hors connexion ou réseau perdu pendant l'envoi : l'audit est gardé sur l'appareil (ADR-0029).
    Future<void> queue() async {
      final user = ref.read(authProvider).user;
      if (user == null) return;
      await services.outbox.put(
        OutboxEntry(
          id: _auditId,
          userId: user.id,
          workspaceId: widget.w.id,
          kind: 'audit.save',
          payload: payload,
          label: auditOutboxLabel(_d),
          createdAt: DateTime.now().toUtc().toIso8601String(),
        ),
      );
      ref.read(feedbackProvider).auditComplete();
      if (mounted) setState(() => _queued = true);
    }

    try {
      if (!await services.network.isOnline()) {
        await queue();
        return;
      }
      final id = await services.audits.save(payload);
      ref
        ..invalidate(workspaceAuditsProvider(widget.w.id))
        ..invalidate(allAuditsProvider);
      ref.read(feedbackProvider).auditComplete();
      if (mounted) context.pushReplacement('/audits/$id');
    } on Object catch (e) {
      if (isNetworkError(e)) {
        await queue();
      } else if (mounted) {
        setState(() => _saveError = e);
      }
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  /// Modification d'une publication : si elle venait d'un import, la source devient la saisie (ADR-0026).
  void _post(void Function() change) {
    change();
    _d.markPostsEdited();
  }

  Widget _card(String title, List<Widget> children) => Card(
    child: Padding(
      padding: const EdgeInsets.all(StSpace.cardPadding),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Semantics(header: true, child: Text(title, style: Theme.of(context).textTheme.titleLarge)),
          const SizedBox(height: 12),
          ...children,
        ],
      ),
    ),
  );

  Widget _field(
    String label,
    String initial,
    ValueChanged<String> onChanged, {
    String? error,
    String? help,
    bool number = false,
    int lines = 1,
    bool enabled = true,
    String? id,
  }) => Padding(
    padding: const EdgeInsets.only(bottom: 12),
    child: StTextField(
      key: ValueKey('champ-$label'),
      label: label,
      controller: _ctrl(id ?? label, initial),
      keyboardType: number ? const TextInputType.numberWithOptions(decimal: true) : null,
      error: error,
      help: help,
      maxLines: lines,
      enabled: enabled,
      onChanged: onChanged,
    ),
  );

  Widget _check(String label, bool value, ValueChanged<bool> onChanged, {String? subtitle}) => CheckboxListTile(
    value: value,
    contentPadding: EdgeInsets.zero,
    controlAffinity: ListTileControlAffinity.leading,
    title: Text(label),
    subtitle: subtitle == null ? null : Text(subtitle),
    onChanged: (v) => setState(() => onChanged(v ?? false)),
  );

  Widget _dropdown<T>(String label, T value, List<(T, String)> items, ValueChanged<T> onChanged) => Padding(
    padding: const EdgeInsets.only(bottom: 12),
    child: DropdownButtonFormField<T>(
      key: ValueKey('liste-$label-$value'),
      initialValue: value,
      isExpanded: true,
      decoration: InputDecoration(labelText: label),
      items: [for (final (v, l) in items) DropdownMenuItem(value: v, child: Text(l))],
      onChanged: (v) {
        if (v != null) setState(() => onChanged(v));
      },
    ),
  );

  List<Widget> _stepParams() {
    final accounts = widget.w.socialAccounts.where((a) => _d.platform == null || a.platform == _d.platform).toList();
    return [
      _card('Audit automatique : trouver le profil', [
        ProfileSearch(
          platform: _d.platform,
          period: () => (start: _d.periodStart, end: _d.periodEnd),
          memory: _search,
          onRead: (read) => _afterImport(applySocialRead(_d, read, _tz)),
          onFacebookRead: (read) => _afterImport(applyFacebookRead(_d, read, _tz)),
        ),
      ]),
      const SizedBox(height: 16),
      _card('Paramètres de l’audit', [
        _dropdown('Type d’audit', _d.type, [
          for (final t in draftAuditTypes) (t, auditTypeLabels[t]!),
        ], (v) => _d.type = v),
        _dropdown<Platform?>(
          'Réseau',
          _d.platform,
          [(null, 'Non précisé (pondération générale)'), for (final p in Platform.values) (p, p.label)],
          (v) {
            _d.platform = v;
            _d.accountId = null;
          },
        ),
        if (accounts.isNotEmpty)
          _dropdown<String?>('Profil analysé', _d.accountId, [
            (null, 'Non lié à un profil enregistré'),
            for (final a in accounts) (a.id, '${a.platform.label} · ${a.handle ?? a.profileUrl}'),
          ], (v) => _d.accountId = v),
        _field('Début de la période (AAAA-MM-JJ)', _d.periodStart, (v) => _d.periodStart = v.trim()),
        _field('Fin de la période (AAAA-MM-JJ)', _d.periodEnd, (v) => _d.periodEnd = v.trim(), error: _issue('period')),
        Align(
          alignment: Alignment.centerRight,
          child: StButton(label: 'Continuer', onPressed: () => setState(() => _goTo(2))),
        ),
      ]),
    ];
  }

  List<Widget> _stepData() => [
    if (textAuditTypes.contains(_d.type)) ...[
      _card('Textes d’un PDF ou d’une capture', [
        PdfTexts(
          periodStart: _d.periodStart,
          periodEnd: _d.periodEnd,
          onUse: (choice) => setState(() {
            applyPdfTexts(_d, choice, (_) => 'pdf-${++_postSeq}');
            // Champ déjà affiché : son contrôleur reprend la bio tirée du PDF.
            _controllers[_textLabels['bio']!.$1]?.text = _d.profileText['bio']!.value;
          }),
        ),
      ]),
      const SizedBox(height: 16),
    ],
    _card('Profil', [
      _check('J’ai relevé le profil', _d.profileEnabled, (v) => _d.profileEnabled = v),
      if (_d.profileEnabled) ...[
        Text(
          'Laissez vide ce que vous n’avez pas relevé (N/D, jamais compté comme 0). Cochez « absent du profil » si l’élément manque vraiment.',
          style: Theme.of(context).textTheme.bodyMedium,
        ),
        const SizedBox(height: 12),
        _dropdown('Origine des informations', _d.profileSource, [
          (sc.EvidenceSource.manualEntry, 'Saisie à partir du profil'),
          (sc.EvidenceSource.screenshot, 'Relevé sur une capture d’écran'),
          // Profil lu par l'API officielle (ADR-0048) : proposé seulement tant que la lecture n'a pas été modifiée.
          if (_d.profileSource == sc.EvidenceSource.api) (sc.EvidenceSource.api, 'Lu par l’API officielle du réseau'),
        ], (v) => _d.profileSource = v),
        for (final f in profileTextFields) ...[
          _field(
            _textLabels[f]!.$1,
            _d.profileText[f]!.value,
            (v) {
              _d.markProfileEdited();
              _d.profileText[f]!.value = v;
            },
            help: _textLabels[f]!.$2,
            lines: _textLabels[f]!.$3 ? 3 : 1,
            enabled: !_d.profileText[f]!.absent,
          ),
          _check('${_textLabels[f]!.$1} : absent du profil', _d.profileText[f]!.absent, (v) {
            _d.markProfileEdited();
            _d.profileText[f]!.absent = v;
          }),
        ],
        for (final f in profileFlags)
          _dropdown(_flagLabels[f]!, _d.profileFlagValues[f]!, [for (final t in TriState.values) (t, t.label)], (v) {
            _d.markProfileEdited();
            _d.profileFlagValues[f] = v;
          }),
      ],
    ]),
    const SizedBox(height: 16),
    _card('Statistiques du compte sur la période', [
      ImportAccountStats(
        periodStart: _d.periodStart,
        periodEnd: _d.periodEnd,
        onImport: ({followersStart, followersEnd, interactions, required label}) => setState(() {
          applyAccountImport(
            _d,
            followersStart: followersStart,
            followersEnd: followersEnd,
            interactions: interactions,
            label: label,
          );
          // Champs déjà affichés : leurs contrôleurs reprennent les valeurs importées.
          _controllers['Abonnés au début']?.text = _d.followersStart;
          _controllers['Abonnés à la fin']?.text = _d.followersEnd;
          _controllers['Interactions totales']?.text = _d.interactions;
        }),
      ),
      _check('J’ai les statistiques du compte', _d.accountEnabled, (v) => _d.accountEnabled = v),
      if (_d.accountEnabled) ...[
        _dropdown('Origine des statistiques', _d.accountSource, [
          (sc.EvidenceSource.manualEntry, 'Recopiées depuis le tableau de bord du réseau'),
          (sc.EvidenceSource.export, 'Export officiel du réseau'),
          // Abonnés lus par l'API officielle (ADR-0048) : proposé seulement tant que la lecture n'a pas été modifiée.
          if (_d.accountSource == sc.EvidenceSource.api) (sc.EvidenceSource.api, 'Lues par l’API officielle du réseau'),
        ], (v) => _d.accountSource = v),
        _field(
          'Abonnés au début',
          _d.followersStart,
          (v) => setState(
            () => _d
              ..markAccountEdited()
              ..followersStart = v,
          ),
          number: true,
          error: _issue('account.followersStart'),
          help: 'Vide = non relevé.',
        ),
        _field(
          'Abonnés à la fin',
          _d.followersEnd,
          (v) => setState(
            () => _d
              ..markAccountEdited()
              ..followersEnd = v,
          ),
          number: true,
          error: _issue('account.followersEnd'),
          help: 'Vide = non relevé.',
        ),
        _field(
          'Portée (comptes touchés)',
          _d.accountReach,
          (v) => setState(
            () => _d
              ..markAccountEdited()
              ..accountReach = v,
          ),
          number: true,
          error: _issue('account.reach'),
          help: 'Vide = non relevé.',
        ),
        _field(
          'Interactions totales',
          _d.interactions,
          (v) => setState(
            () => _d
              ..markAccountEdited()
              ..interactions = v,
          ),
          number: true,
          error: _issue('account.interactions'),
          help: 'Vide = non relevé.',
        ),
      ],
    ]),
    const SizedBox(height: 16),
    _card('Publications de la période', [
      ImportPosts(
        periodStart: _d.periodStart,
        periodEnd: _d.periodEnd,
        existing: _d.posts.length,
        onImport: (posts, label, complete) => setState(() {
          _d
            ..postsEnabled = true
            ..postsSource = sc.EvidenceSource.export
            ..postsComplete = complete
            ..postsImportLabel = label;
          _d.posts
            ..clear()
            ..addAll(posts);
        }),
      ),
      _check('Je saisis des publications', _d.postsEnabled, (v) => _d.postsEnabled = v),
      if (_d.postsEnabled) ...[
        _check(
          'Toutes les publications de la période sont saisies',
          _d.postsComplete,
          (v) => _d.postsComplete = v,
          subtitle: 'Sinon, il s’agit d’un échantillon : la fréquence et la régularité restent non disponibles.',
        ),
        for (final (i, p) in _d.posts.indexed)
          Container(
            key: ValueKey(p.key),
            margin: const EdgeInsets.only(bottom: 12),
            padding: const EdgeInsets.all(12),
            decoration: BoxDecoration(
              border: Border.all(color: Theme.of(context).colorScheme.outlineVariant),
              borderRadius: BorderRadius.circular(StRadius.button),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Row(
                  children: [
                    Expanded(child: Text('Publication ${i + 1}', style: Theme.of(context).textTheme.bodyLarge)),
                    IconButton(
                      tooltip: 'Retirer la publication ${i + 1}',
                      constraints: const BoxConstraints(minWidth: 48, minHeight: 48),
                      icon: Icon(LucideIcons.trash2, semanticLabel: 'Retirer la publication ${i + 1}'),
                      onPressed: () => setState(
                        () => _d
                          ..markPostsEdited()
                          ..posts.removeAt(i),
                      ),
                    ),
                  ],
                ),
                _field(
                  'Date (publication ${i + 1}, AAAA-MM-JJ)',
                  p.date,
                  (v) => _post(() => p.date = v.trim()),
                  id: '${p.key}-date',
                  error: _issue('posts.$i.date'),
                ),
                _field(
                  'Heure (publication ${i + 1}, HH:MM)',
                  p.time,
                  (v) => _post(() => p.time = v.trim()),
                  id: '${p.key}-time',
                ),
                _dropdown('Format (publication ${i + 1})', p.format, [
                  for (final f in an.PostFormat.values) (f, _formatLabels[f]!),
                ], (v) => _post(() => p.format = v)),
                _field(
                  'Légende (publication ${i + 1})',
                  p.caption,
                  (v) => _post(() => p.caption = v),
                  id: '${p.key}-caption',
                  lines: 3,
                ),
                _field(
                  'Réactions (publication ${i + 1})',
                  p.reactions,
                  (v) => _post(() => p.reactions = v),
                  id: '${p.key}-reactions',
                  number: true,
                  error: _issue('posts.$i.reactions'),
                ),
                _field(
                  'Commentaires (publication ${i + 1})',
                  p.comments,
                  (v) => _post(() => p.comments = v),
                  id: '${p.key}-comments',
                  number: true,
                  error: _issue('posts.$i.comments'),
                ),
                _field(
                  'Partages (publication ${i + 1})',
                  p.shares,
                  (v) => _post(() => p.shares = v),
                  id: '${p.key}-shares',
                  number: true,
                  error: _issue('posts.$i.shares'),
                ),
                _field(
                  'Enregistrements (publication ${i + 1})',
                  p.saves,
                  (v) => _post(() => p.saves = v),
                  id: '${p.key}-saves',
                  number: true,
                  error: _issue('posts.$i.saves'),
                ),
                _field(
                  'Portée (publication ${i + 1})',
                  p.reach,
                  (v) => _post(() => p.reach = v),
                  id: '${p.key}-reach',
                  number: true,
                  error: _issue('posts.$i.reach'),
                ),
              ],
            ),
          ),
        Align(
          alignment: Alignment.centerLeft,
          child: StButton(
            label: 'Ajouter une publication',
            icon: LucideIcons.plus,
            variant: StButtonVariant.secondary,
            onPressed: () => setState(
              () => _d
                ..markPostsEdited()
                ..posts.add(PostDraft('pub-${++_postSeq}')),
            ),
          ),
        ),
      ],
    ]),
    const SizedBox(height: 16),
    if (visualAuditTypes.contains(_d.type)) ...[
      _card('Visuels publiés', [
        AuditImages(
          items: _d.images,
          brandColors: _brand?.palette ?? const [],
          platform: _d.platform?.label,
          onChanged: () => setState(() {}),
        ),
      ]),
      const SizedBox(height: 16),
    ],
    if (objectiveAuditTypes.contains(_d.type)) ...[
      _card('Objectifs chiffrés', [
        Text(
          'Facultatif. Sans objectif, la fréquence et l’engagement sont mesurés mais pas rapportés à un objectif (N/D) : '
          'aucun repère de marché n’est inventé.',
          style: Theme.of(context).textTheme.bodyMedium,
        ),
        _check('Aucun objectif chiffré n’est défini pour ce compte', _d.objectivesNone, (v) => _d.objectivesNone = v),
        if (!_d.objectivesNone)
          for (final (f, label, help) in const [
            ('postsPerWeek', 'Publications par semaine visées', 'Vide = non renseigné.'),
            (
              'engagementRateReach',
              'Taux d’engagement visé sur la portée (%)',
              'Interactions ÷ comptes touchés × 100.',
            ),
            ('engagementRateFollowers', 'Taux d’engagement visé sur les abonnés (%)', 'Interactions ÷ abonnés × 100.'),
          ])
            _field(
              label,
              _d.objectives[f]!,
              (v) => _d.objectives[f] = v,
              id: 'objectives.$f',
              number: true,
              help: help,
              error: _issue('objectives.$f'),
            ),
      ]),
      const SizedBox(height: 16),
    ],
    _card('Mots-clés métier', [
      _field(
        'Mots-clés',
        _d.keywords,
        (v) => _d.keywords = v,
        lines: 2,
        help: 'Séparés par des virgules, par exemple : pagne, couture, Ouagadougou.',
      ),
    ]),
    const SizedBox(height: 16),
    Wrap(
      alignment: WrapAlignment.spaceBetween,
      spacing: 12,
      runSpacing: 12,
      children: [
        StButton(label: 'Retour', variant: StButtonVariant.ghost, onPressed: () => setState(_back)),
        StButton(label: 'Vérifier', onPressed: () => setState(() => _goTo(3))),
      ],
    ),
  ];

  /// Données lues versées dans la saisie : les champs déjà affichés reprennent les valeurs lues, puis vérification.
  void _afterImport(SocialImportSummary summary) => setState(() {
    _imported = summary;
    for (final c in _controllers.values) {
      c.dispose();
    }
    _controllers.clear();
    _issues = [];
    _goTo(3);
  });

  String _importedMessage(SocialImportSummary s) {
    final v = s.postsInPeriod;
    final youtube = s.platform == Platform.youtube;
    final unit = youtube ? 'vidéo' : 'publication';
    return 'Profil${s.subscribersHidden || s.subscribersOutdated ? '' : ', abonnés'} et '
        '${v == 0 ? 'aucune ${youtube ? 'vidéo publiée' : 'publication'} sur la période' : '$v $unit${v > 1 ? 's' : ''} de la période (${s.complete ? 'liste complète' : 'les plus récentes seulement'})'}'
        '${s.viewers ? ', avec les vues uniques mesurées par Meta (à la place de la portée)' : ''}. '
        '${s.subscribersHidden ? 'Le nombre d’abonnés est ${youtube ? 'masqué par la chaîne' : 'indisponible'} (N/D). ' : ''}'
        '${s.subscribersOutdated ? 'La période est terminée : le nombre actuel d’abonnés n’est pas repris (N/D). ' : ''}'
        '${v == 0 ? 'Élargissez la période pour analyser la régularité et l’engagement. ' : ''}'
        'Vérifiez puis lancez l’analyse. « Retour » ramène à la recherche, « Compléter la saisie » permet de corriger '
        'ou d’ajouter des données.';
  }

  List<Widget> _stepCheck() => [
    _card('Vérification', [
      if (_imported != null) ...[
        StAlert(
          tone: StTone.success,
          title: 'Données lues sur ${_imported!.platform.label} : « ${_imported!.name} »',
          message: _importedMessage(_imported!),
        ),
        const SizedBox(height: 8),
      ],
      Text(
        '${auditTypeLabels[_d.type]} · ${_d.platform?.label ?? 'réseau non précisé'} · du ${_d.periodStart} au ${_d.periodEnd}',
      ),
      Text(
        'Profil : ${_d.profileEnabled ? 'relevé' : 'non relevé'}'
        '${_d.profileEnabled && _d.profileImportLabel != null ? _bioOrigin(_d.profileImportLabel!) : ''}',
      ),
      Text('Statistiques du compte : ${_d.accountEnabled ? 'renseignées' : 'non renseignées'}'),
      Text(
        'Publications : ${_d.postsEnabled ? '${_d.posts.length} (${_d.postsComplete ? 'liste complète' : 'échantillon'})' : 'aucune'}'
        '${undatedPosts(_d) > 0 ? ' · ${undatedPosts(_d)} sans date, non analysée${undatedPosts(_d) > 1 ? 's' : ''} : ajoutez la date de publication' : ''}',
      ),
      if (objectiveAuditTypes.contains(_d.type))
        Text(
          'Objectifs : ${_d.objectivesNone ? 'aucun objectif chiffré défini' : (_d.objectives.values.where((v) => v.trim().isNotEmpty).isEmpty ? 'non renseignés' : '${_d.objectives.values.where((v) => v.trim().isNotEmpty).length} renseigné(s)')}',
        ),
      if (visualAuditTypes.contains(_d.type))
        Text(
          'Visuels : ${_d.images.isEmpty ? 'aucun' : '${_d.images.length} analysé${_d.images.length > 1 ? 's' : ''} sur cet appareil'}'
          '${_zonesLine()}'
          '${_brand != null && (_brand!.palette.isNotEmpty || _brand!.fonts.isNotEmpty) ? ' · kit de marque pris en compte' : ''}',
        ),
      const SizedBox(height: 8),
      _check(
        'Ces données proviennent de sources que j’ai le droit d’utiliser',
        _d.attested,
        (v) => _d.attested = v,
        subtitle: 'Mon compte, un accès accordé par le client ou des informations publiques. Aucun mot de passe de réseau social.',
      ),
      if (_issues.isNotEmpty) ...[
        const SizedBox(height: 8),
        StAlert(
          tone: StTone.danger,
          title: 'À corriger avant l’analyse',
          message: _issues.map((i) => '• ${i.message}').join('\n'),
        ),
      ],
      if (_engineError != null) ...[
        const SizedBox(height: 8),
        StAlert(tone: StTone.danger, title: 'Analyse impossible', message: _engineError),
      ],
      const SizedBox(height: 12),
      Wrap(
        alignment: WrapAlignment.spaceBetween,
        spacing: 12,
        runSpacing: 12,
        children: [
          Wrap(
            spacing: 12,
            runSpacing: 12,
            children: [
              StButton(label: 'Retour', variant: StButtonVariant.ghost, onPressed: () => setState(_back)),
              if (_imported != null)
                StButton(
                  label: 'Compléter la saisie',
                  variant: StButtonVariant.secondary,
                  onPressed: () => setState(() => _goTo(2)),
                ),
            ],
          ),
          StButton(label: 'Analyser', onPressed: _analyse),
        ],
      ),
    ]),
  ];

  List<Widget> _stepResult(CoreAuditResult r) {
    final s = r.score;
    final recs = r.recommendations.recommendations;
    return [
      // Fin d'audit : apparition du résultat en 400 ms (token « audit_complete », ADR-0051).
      StEnter(
        duration: StMotion.auditComplete,
        child: _card('Résultat de l’analyse', [
          StScoreGauge(score: s.globalScore, coverage: s.coverage, status: s.status, reliability: s.reliability),
          const SizedBox(height: 12),
          for (final d in s.dimensions.where((d) => !d.excluded))
            Padding(
              padding: const EdgeInsets.symmetric(vertical: 4),
              child: Row(
                children: [
                  Expanded(child: Text(dimensionLabels[d.id] ?? d.id)),
                  Text(formatScore(d.score)),
                ],
              ),
            ),
          const SizedBox(height: 8),
          Text(
            '${s.evaluatedCount} critère(s) noté(s), ${s.unavailableCount} non disponible(s) faute de données, ${s.notApplicableCount} hors du périmètre de cet audit.',
            style: Theme.of(context).textTheme.bodyMedium,
          ),
        ]),
      ),
      const SizedBox(height: 16),
      _card('Recommandations (${recs.length})', [
        if (recs.isEmpty) const Text('Aucune recommandation ne peut être justifiée par les données saisies.'),
        for (final rec in recs.take(5))
          Padding(
            padding: const EdgeInsets.only(bottom: 12),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                StBadge(
                  label: priorityLabels[rec.priorityLevel] ?? rec.priorityLevel,
                  tone: priorityTones[rec.priorityLevel] ?? StTone.neutral,
                ),
                const SizedBox(height: 4),
                Text(rec.title, style: Theme.of(context).textTheme.bodyLarge),
                Text(rec.action),
                Text('Pourquoi : ${describeReasons(rec.reasons)}', style: Theme.of(context).textTheme.bodyMedium),
              ],
            ),
          ),
      ]),
      if (_saveError != null) ...[
        const SizedBox(height: 16),
        StAlert(
          tone: StTone.danger,
          title: 'Enregistrement impossible',
          message: '${dataErrorMessage(_saveError)} Vous pouvez réessayer sans risque de doublon.',
        ),
      ],
      const SizedBox(height: 16),
      Wrap(
        alignment: WrapAlignment.spaceBetween,
        spacing: 12,
        runSpacing: 12,
        children: [
          if (!_queued)
            StButton(
              label: 'Modifier les données',
              variant: StButtonVariant.ghost,
              // Les données peuvent changer : le résultat affiché n'est plus valable (une nouvelle analyse suit).
              onPressed: _saving
                  ? null
                  : () => setState(() {
                      _result = null;
                      _goTo(2);
                    }),
            ),
          if (_queued)
            StAlert(
              tone: StTone.success,
              title: 'Audit enregistré sur cet appareil',
              message:
                  'Il sera envoyé automatiquement dès le retour de la connexion, sans doublon. Vous le retrouvez en attente '
                  'dans la fiche de l’espace.',
              action: TextButton(
                onPressed: () => context.go('/espaces/${widget.w.id}'),
                child: const Text('Retour à l’espace'),
              ),
            )
          else
            StButton(label: 'Enregistrer l’audit', loading: _saving, onPressed: _save),
        ],
      ),
    ];
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final result = _result;
    // Bouton Retour du téléphone et flèche de l'en-tête : étape précédente tant qu'il y en a une (ADR-0049).
    return PopScope(
      canPop: _history.isEmpty || _queued,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop) setState(_back);
      },
      child: ListView(
        controller: _scroll,
        padding: const EdgeInsets.all(StSpace.screenMargin),
        children: [
          Row(
            children: [
              const StIconTile(icon: LucideIcons.clipboardPlus, tone: StHue.violet, size: StTileSize.lg),
              const SizedBox(width: 12),
              Expanded(
                child: Semantics(header: true, child: Text('Nouvel audit', style: theme.textTheme.headlineLarge)),
              ),
            ],
          ),
          const SizedBox(height: 4),
          Text(
            'Analyse par le moteur Stratéo Core, sur cet appareil, à partir des données que vous fournissez.',
            style: theme.textTheme.bodyMedium,
          ),
          const SizedBox(height: 8),
          Text('Étape $_step sur 4', style: theme.textTheme.bodyMedium),
          formGap,
          ...switch (_step) {
            1 => _stepParams(),
            2 => _stepData(),
            3 => _stepCheck(),
            _ => result == null ? _stepCheck() : _stepResult(result),
          },
        ],
      ),
    );
  }
}

/// Description d'un audit en attente d'envoi (affichée dans la fiche de l'espace), parité Web.
String auditOutboxLabel(AuditDraft d) =>
    '${auditTypeLabels[d.type] ?? d.type} · ${d.platform?.label ?? 'réseau non précisé'} · '
    '${formatIsoDate(d.periodStart)} – ${formatIsoDate(d.periodEnd)}';
