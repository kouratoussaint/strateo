import 'dart:convert';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';

import '../../app/auth_controller.dart';
import '../../app/services.dart';
import '../../audit/describe.dart';
import '../../data/geo.dart';
import '../../data/profiles.dart';
import '../../data/social.dart';
import '../../data/audits.dart';
import '../../data/workspace_detail.dart';
import '../../data/workspaces.dart';
import '../../design/components.dart';
import '../../design/tokens.g.dart';
import '../../offline/pending_audits.dart';
import '../account/delete_workspace.dart';
import '../audits/audit_tile.dart';
import '../auth/auth_scaffold.dart';
import '../brand/brand_kit_section.dart';

/// Section de la fiche (titre et contenu dans une carte).
class _Section extends StatelessWidget {
  const _Section({required this.title, this.description, required this.children});

  /// Icône et ton de chaque section (ADR-0055).
  static const Map<String, (IconData, StHue)> visuals = {
    'Audits': (LucideIcons.clipboardList, StHue.violet),
    'Identité': (LucideIcons.idCard, StHue.blue),
    'Profil d’activité': (LucideIcons.briefcase, StHue.mint),
    'Objectifs': (LucideIcons.target, StHue.yellow),
    'Profils sociaux': (LucideIcons.share2, StHue.blue),
  };

  final String title;
  final String? description;
  final List<Widget> children;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(StSpace.cardPadding),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                if (visuals[title] case (final icon, final hue)) ...[
                  StIconTile(icon: icon, tone: hue),
                  const SizedBox(width: 12),
                ],
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Semantics(header: true, child: Text(title, style: theme.textTheme.titleLarge)),
                      if (description != null) ...[
                        const SizedBox(height: 4),
                        Text(description!, style: theme.textTheme.bodyMedium),
                      ],
                    ],
                  ),
                ),
              ],
            ),
            const SizedBox(height: 12),
            ...children,
          ],
        ),
      ),
    );
  }
}

/// Exécute une modification puis recharge la fiche et la liste des espaces ; renvoie l'erreur éventuelle.
Future<Object?> _mutate(
  WidgetRef ref,
  String workspaceId,
  Future<void> Function(WorkspaceDetailRepository repo) run,
) async {
  try {
    await run(ref.read(servicesProvider).workspaceDetail);
    ref
      ..invalidate(workspaceDetailProvider(workspaceId))
      ..invalidate(workspacesProvider);
    return null;
  } on Object catch (e) {
    return e;
  }
}

/// Fiche d'un espace : identité, profil d'activité, objectifs, profils sociaux, archivage (parité avec le Web).
class WorkspaceScreen extends ConsumerWidget {
  const WorkspaceScreen({super.key, required this.workspaceId});

  final String workspaceId;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final detail = ref.watch(workspaceDetailProvider(workspaceId));
    return switch (detail) {
      AsyncValue(:final value?) => ListView(
        padding: const EdgeInsets.all(StSpace.screenMargin),
        children: [
          _Header(w: value),
          if (value.archived) ...[
            const SizedBox(height: 12),
            const StAlert(
              tone: StTone.warning,
              title: 'Espace archivé',
              message: 'Il est conservé en lecture seule. Réactivez-le pour le modifier.',
            ),
          ],
          const SizedBox(height: 16),
          _Audits(w: value),
          const SizedBox(height: 16),
          _Identity(key: ValueKey('id-${value.name}-${value.archived}'), w: value),
          const SizedBox(height: 16),
          _ProfileSection(key: ValueKey('profil-${value.archived}'), w: value),
          const SizedBox(height: 16),
          BrandKitSection(key: ValueKey('marque-${value.archived}'), w: value),
          const SizedBox(height: 16),
          _Objectives(w: value),
          const SizedBox(height: 16),
          _Socials(w: value),
          if (value.role == MemberRole.owner) ...[const SizedBox(height: 16), DeleteWorkspace(w: value)],
        ],
      ),
      AsyncValue(hasError: true) => StErrorState(
        title: 'Espace indisponible',
        message: dataErrorMessage(detail.error),
        onRetry: () => ref.invalidate(workspaceDetailProvider(workspaceId)),
      ),
      _ => const StLoadingState(label: 'Chargement de l’espace…'),
    };
  }
}

/// Écart entre les deux derniers scores publiés ; null s'il en manque un (jamais d'écart inventé). Parité Web.
({AuditSummary latest, double? delta})? scoreTrend(List<AuditSummary> audits) {
  final published = [
    for (final a in audits)
      if (a.status == 'completed' && a.globalScore != null) a,
  ];
  if (published.isEmpty) return null;
  final latest = published.first;
  final previous = published.length > 1 ? published[1] : null;
  return (latest: latest, delta: previous == null ? null : latest.globalScore! - previous.globalScore!);
}

/// En-tête de la fiche : bandeau, logo du kit (ou initiales), secteur et lieu, réseaux déclarés, dernier score publié
/// et son évolution, actions (parité Web).
class _Header extends ConsumerWidget {
  const _Header({required this.w});

  final WorkspaceDetail w;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final theme = Theme.of(context);
    final kit = ref.watch(brandKitProvider(w.id)).value;
    final sectors = ref.watch(sectorsProvider).value ?? const <Sector>[];
    final audits = ref.watch(workspaceAuditsProvider(w.id)).value;
    final sector = sectors.where((s) => s.id == w.profile?.sectorId).firstOrNull?.label;
    final p = w.profile;
    final place = p == null
        ? ''
        : [p.city, countryByCode(p.country)?.label ?? p.country].whereType<String>().join(', ');
    final platforms = {for (final a in w.socialAccounts) a.platform.label}.toList();
    final trend = audits == null ? null : scoreTrend(audits);
    final logo = kit?.logo == null ? null : base64Decode(kit!.logo!.png);
    final delta = trend?.delta;
    final dark = theme.brightness == Brightness.dark;
    final trendColor = (delta ?? 0) >= 0
        ? (dark ? StDark.successText : StLight.successText)
        : (dark ? StDark.errorText : StLight.errorText);
    return Card(
      clipBehavior: Clip.antiAlias,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Stack(
            clipBehavior: Clip.none,
            children: [
              const SizedBox(height: 112, child: StIllustration(StIllustrationKind.cover, fit: BoxFit.cover)),
              Positioned(
                left: StSpace.cardPadding,
                bottom: -44,
                child: DecoratedBox(
                  decoration: BoxDecoration(
                    shape: BoxShape.circle,
                    border: Border.all(color: theme.colorScheme.surface, width: 4),
                  ),
                  child: StWorkspaceAvatar(name: w.name, logoPng: logo, size: 88),
                ),
              ),
            ],
          ),
          Padding(
            padding: const EdgeInsets.fromLTRB(StSpace.cardPadding, 56, StSpace.cardPadding, StSpace.cardPadding),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Wrap(
                  spacing: 8,
                  runSpacing: 8,
                  crossAxisAlignment: WrapCrossAlignment.center,
                  children: [
                    Semantics(header: true, child: Text(w.name, style: theme.textTheme.headlineLarge)),
                    StBadge(
                      label: workspaceTypeLabels[w.type]!,
                      tone: w.type == WorkspaceType.prospect ? StTone.warning : StTone.primary,
                    ),
                    if (w.archived) const StBadge(label: 'Archivé'),
                  ],
                ),
                if (sector != null || place.isNotEmpty) ...[
                  const SizedBox(height: 6),
                  Text([?sector, if (place.isNotEmpty) place].join(' · '), style: theme.textTheme.bodyMedium),
                ],
                if (platforms.isNotEmpty) ...[
                  const SizedBox(height: 8),
                  Semantics(
                    label: 'Réseaux déclarés : ${platforms.join(', ')}',
                    child: Wrap(spacing: 6, children: [for (final p in platforms) StSocialIcon(platform: p, size: 30)]),
                  ),
                ],
                if (trend != null) ...[
                  const SizedBox(height: 12),
                  Material(
                    color: theme.scaffoldBackgroundColor.withValues(alpha: 0.6),
                    shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(StRadius.card),
                      side: BorderSide(color: theme.colorScheme.outlineVariant),
                    ),
                    clipBehavior: Clip.antiAlias,
                    child: InkWell(
                      onTap: () => context.push('/audits/${trend.latest.id}'),
                      child: Padding(
                        padding: const EdgeInsets.all(14),
                        child: Row(
                          children: [
                            StScoreRing(score: trend.latest.globalScore, size: 72, stroke: 8),
                            const SizedBox(width: 14),
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text('Stratéo Score', style: theme.textTheme.titleLarge),
                                  const SizedBox(height: 4),
                                  if (delta != null)
                                    Row(
                                      children: [
                                        Icon(
                                          delta >= 0 ? LucideIcons.trendingUp : LucideIcons.trendingDown,
                                          size: 20,
                                          color: trendColor,
                                        ),
                                        const SizedBox(width: 4),
                                        Flexible(
                                          child: Text(
                                            '${delta >= 0 ? '+' : '−'}${formatDecimal(delta.abs())} pts depuis l’audit précédent',
                                            style: theme.textTheme.bodyLarge?.copyWith(color: trendColor),
                                          ),
                                        ),
                                      ],
                                    )
                                  else
                                    Text(
                                      'Dernier score publié ; l’évolution apparaîtra au prochain audit.',
                                      style: theme.textTheme.bodyMedium,
                                    ),
                                ],
                              ),
                            ),
                          ],
                        ),
                      ),
                    ),
                  ),
                ],
                const SizedBox(height: 12),
                _Actions(w: w),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

class _Actions extends ConsumerStatefulWidget {
  const _Actions({required this.w});

  final WorkspaceDetail w;

  @override
  ConsumerState<_Actions> createState() => _ActionsState();
}

class _ActionsState extends ConsumerState<_Actions> {
  Object? _error;
  bool _converted = false;
  bool _busy = false;

  Future<void> _run(Future<void> Function(WorkspaceDetailRepository repo) action, {bool convert = false}) async {
    setState(() {
      _busy = true;
      _error = null;
    });
    final error = await _mutate(ref, widget.w.id, action);
    if (mounted) {
      setState(() {
        _busy = false;
        _error = error;
        _converted = convert && error == null;
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final w = widget.w;
    if (w.role != MemberRole.owner) return const SizedBox.shrink();
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Wrap(
          spacing: 12,
          runSpacing: 12,
          children: [
            if (w.type == WorkspaceType.prospect && !w.archived)
              StButton(
                label: 'Convertir en client',
                icon: LucideIcons.userCheck,
                variant: StButtonVariant.secondary,
                onPressed: _busy ? null : () => _run((r) => r.convertProspect(w.id), convert: true),
              ),
            StButton(
              label: w.archived ? 'Réactiver' : 'Archiver',
              icon: w.archived ? LucideIcons.archiveRestore : LucideIcons.archive,
              variant: StButtonVariant.secondary,
              onPressed: _busy ? null : () => _run((r) => r.setArchived(w.id, archived: !w.archived)),
            ),
          ],
        ),
        if (_error != null) ...[
          const SizedBox(height: 12),
          StAlert(tone: StTone.danger, title: 'Action impossible', message: dataErrorMessage(_error)),
        ],
        if (_converted) ...[
          const SizedBox(height: 12),
          const StAlert(
            tone: StTone.success,
            title: 'Prospect converti en client',
            message: 'L’historique de l’espace est conservé.',
          ),
        ],
      ],
    );
  }
}

class _Identity extends ConsumerStatefulWidget {
  const _Identity({super.key, required this.w});

  final WorkspaceDetail w;

  @override
  ConsumerState<_Identity> createState() => _IdentityState();
}

class _IdentityState extends ConsumerState<_Identity> {
  late final _name = TextEditingController(text: widget.w.name);
  String? _fieldError;
  Object? _error;
  bool _busy = false;

  @override
  void dispose() {
    _name.dispose();
    super.dispose();
  }

  Future<void> _save() async {
    final value = _name.text.trim();
    if (value.isEmpty) return setState(() => _fieldError = 'Le nom ne peut pas être vide.');
    if (value.runes.length > workspaceNameMax) {
      return setState(() => _fieldError = '$workspaceNameMax caractères au maximum.');
    }
    setState(() {
      _fieldError = null;
      _busy = true;
    });
    final error = await _mutate(ref, widget.w.id, (r) => r.rename(widget.w.id, value));
    if (mounted) {
      setState(() {
        _busy = false;
        _error = error;
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final editable = widget.w.canManage;
    return _Section(
      title: 'Identité',
      children: [
        StTextField(
          label: 'Nom',
          controller: _name,
          maxLength: workspaceNameMax,
          enabled: editable,
          error: _fieldError,
        ),
        if (_error != null) ...[
          const SizedBox(height: 12),
          StAlert(tone: StTone.danger, title: 'Enregistrement impossible', message: dataErrorMessage(_error)),
        ],
        if (editable) ...[
          const SizedBox(height: 12),
          Align(
            alignment: Alignment.centerLeft,
            child: StButton(
              label: 'Enregistrer le nom',
              variant: StButtonVariant.secondary,
              loading: _busy,
              onPressed: _save,
            ),
          ),
        ],
      ],
    );
  }
}

class _ProfileSection extends ConsumerStatefulWidget {
  const _ProfileSection({super.key, required this.w});

  final WorkspaceDetail w;

  @override
  ConsumerState<_ProfileSection> createState() => _ProfileSectionState();
}

class _ProfileSectionState extends ConsumerState<_ProfileSection> {
  late BusinessProfile _p =
      widget.w.profile ?? const BusinessProfile(sectorId: 'general', country: 'BF', timezone: 'Africa/Ouagadougou');
  late final _city = TextEditingController(text: _p.city ?? '');
  late final _description = TextEditingController(text: _p.description ?? '');
  late final _audience = TextEditingController(text: _p.audience ?? '');
  late final _email = TextEditingController(text: _p.contactEmail ?? '');
  late final _phone = TextEditingController(text: _p.contactPhone ?? '');
  late final _website = TextEditingController(text: _p.website ?? '');
  Map<String, String> _errors = const {};
  Object? _error;
  bool _saved = false;
  bool _busy = false;

  @override
  void dispose() {
    for (final c in [_city, _description, _audience, _email, _phone, _website]) {
      c.dispose();
    }
    super.dispose();
  }

  String? _orNull(TextEditingController c) => c.text.trim().isEmpty ? null : c.text.trim();

  Future<void> _save() async {
    final errors = <String, String>{
      if (_city.text.trim().runes.length > cityMax) 'city': '$cityMax caractères au maximum.',
      if (_description.text.runes.length > descriptionMax) 'description': '$descriptionMax caractères au maximum.',
      if (_audience.text.runes.length > audienceMax) 'audience': '$audienceMax caractères au maximum.',
      if (_orNull(_email) != null && !isValidEmail(_email.text.trim())) 'email': 'Adresse e-mail invalide.',
      if (_orNull(_phone) != null && !isValidPhone(_phone.text.trim()))
        'phone': 'Numéro invalide : chiffres, espaces et indicatif (+226…) uniquement.',
      if (_orNull(_website) != null && !RegExp(r'^https?://', caseSensitive: false).hasMatch(_website.text.trim()))
        'website': 'L’adresse doit commencer par https://.',
    };
    setState(() {
      _errors = errors;
      _saved = false;
    });
    if (errors.isNotEmpty) return;
    setState(() => _busy = true);
    final profile = BusinessProfile(
      sectorId: _p.sectorId,
      country: _p.country,
      timezone: _p.timezone,
      city: _orNull(_city),
      description: _orNull(_description),
      audience: _orNull(_audience),
      contactEmail: _orNull(_email),
      contactPhone: _orNull(_phone),
      website: _orNull(_website),
    );
    final error = await _mutate(ref, widget.w.id, (r) => r.updateProfile(widget.w.id, profile));
    if (mounted) {
      setState(() {
        _busy = false;
        _error = error;
        _saved = error == null;
      });
    }
  }

  BusinessProfile _with({String? sectorId, String? country, String? timezone}) => BusinessProfile(
    sectorId: sectorId ?? _p.sectorId,
    country: country ?? _p.country,
    timezone: timezone ?? _p.timezone,
  );

  @override
  Widget build(BuildContext context) {
    final editable = widget.w.canManage;
    final sectors = ref.watch(sectorsProvider).value ?? [Sector(_p.sectorId, _p.sectorId)];
    final zones = timezones.contains(_p.timezone) ? timezones : [_p.timezone, ...timezones];
    return _Section(
      title: 'Profil d’activité',
      description: 'Ces informations adaptent les audits et les recommandations. Contact professionnel uniquement.',
      children: [
        DropdownButtonFormField<String>(
          initialValue: sectors.any((s) => s.id == _p.sectorId) ? _p.sectorId : null,
          decoration: const InputDecoration(labelText: 'Secteur d’activité'),
          isExpanded: true,
          items: [for (final s in sectors) DropdownMenuItem(value: s.id, child: Text(s.label))],
          onChanged: editable ? (v) => setState(() => _p = _with(sectorId: v)) : null,
        ),
        formGap,
        DropdownButtonFormField<String>(
          initialValue: _p.country,
          decoration: const InputDecoration(labelText: 'Pays'),
          isExpanded: true,
          items: [for (final c in countries) DropdownMenuItem(value: c.code, child: Text(c.label))],
          onChanged: editable
              ? (v) => setState(() => _p = _with(country: v, timezone: countryByCode(v)?.timezone))
              : null,
        ),
        formGap,
        StTextField(label: 'Ville', controller: _city, maxLength: cityMax, enabled: editable, error: _errors['city']),
        formGap,
        DropdownButtonFormField<String>(
          key: ValueKey(_p.timezone),
          initialValue: _p.timezone,
          decoration: const InputDecoration(labelText: 'Fuseau horaire'),
          isExpanded: true,
          items: [for (final t in zones) DropdownMenuItem(value: t, child: Text(t))],
          onChanged: editable ? (v) => setState(() => _p = _with(timezone: v)) : null,
        ),
        formGap,
        StTextField(
          label: 'Description de l’activité',
          controller: _description,
          maxLength: descriptionMax,
          enabled: editable,
          maxLines: 4,
          help: 'Produits ou services, points forts, zone desservie.',
          error: _errors['description'],
        ),
        formGap,
        StTextField(
          label: 'Audience visée',
          controller: _audience,
          maxLength: audienceMax,
          enabled: editable,
          maxLines: 3,
          help: 'Par exemple : étudiants de Ouagadougou, familles, entreprises.',
          error: _errors['audience'],
        ),
        formGap,
        StTextField(
          label: 'E-mail professionnel',
          controller: _email,
          keyboardType: TextInputType.emailAddress,
          enabled: editable,
          error: _errors['email'],
        ),
        formGap,
        StTextField(
          label: 'Téléphone professionnel',
          controller: _phone,
          keyboardType: TextInputType.phone,
          enabled: editable,
          error: _errors['phone'],
        ),
        formGap,
        StTextField(
          label: 'Site Web',
          controller: _website,
          keyboardType: TextInputType.url,
          enabled: editable,
          error: _errors['website'],
        ),
        if (_error != null) ...[
          formGap,
          StAlert(tone: StTone.danger, title: 'Enregistrement impossible', message: dataErrorMessage(_error)),
        ],
        if (_saved) ...[formGap, const StAlert(tone: StTone.success, title: 'Profil d’activité enregistré')],
        if (editable) ...[
          formGap,
          Align(
            alignment: Alignment.centerLeft,
            child: StButton(
              label: 'Enregistrer le profil',
              variant: StButtonVariant.secondary,
              loading: _busy,
              onPressed: _save,
            ),
          ),
        ],
      ],
    );
  }
}

String _formatNumber(double v) {
  final fixed = v == v.roundToDouble() ? v.toStringAsFixed(0) : v.toString();
  final parts = fixed.split('.');
  final grouped = parts[0].replaceAllMapped(RegExp(r'\B(?=(\d{3})+(?!\d))'), (_) => ' ');
  return parts.length > 1 ? '$grouped,${parts[1]}' : grouped;
}

const _months = [
  'janvier',
  'février',
  'mars',
  'avril',
  'mai',
  'juin',
  'juillet',
  'août',
  'septembre',
  'octobre',
  'novembre',
  'décembre',
];

String _formatDate(String iso) {
  final p = iso.split('-').map(int.parse).toList();
  return '${p[2]} ${_months[p[1] - 1]} ${p[0]}';
}

class _Objectives extends ConsumerStatefulWidget {
  const _Objectives({required this.w});

  final WorkspaceDetail w;

  @override
  ConsumerState<_Objectives> createState() => _ObjectivesState();
}

class _ObjectivesState extends ConsumerState<_Objectives> {
  final _objective = TextEditingController();
  final _metric = TextEditingController();
  final _target = TextEditingController();
  String? _deadline;
  Map<String, String> _errors = const {};
  Object? _error;
  bool _busy = false;

  @override
  void dispose() {
    for (final c in [_objective, _metric, _target]) {
      c.dispose();
    }
    super.dispose();
  }

  Future<void> _add() async {
    final text = _objective.text.trim();
    final rawTarget = _target.text.trim().replaceAll(RegExp(r'\s'), '').replaceAll(',', '.');
    // Cible vide = non chiffrée (N/D), jamais 0.
    final target = rawTarget.isEmpty ? null : double.tryParse(rawTarget);
    final errors = <String, String>{
      if (text.isEmpty) 'objective': 'Décrivez l’objectif.',
      if (text.runes.length > objectiveMax) 'objective': '$objectiveMax caractères au maximum.',
      if (_metric.text.trim().runes.length > metricMax) 'metric': '$metricMax caractères au maximum.',
      if (rawTarget.isNotEmpty && (target == null || !target.isFinite || target < 0))
        'target': 'Indiquez un nombre positif, ou laissez vide.',
    };
    setState(() => _errors = errors);
    if (errors.isNotEmpty) return;
    setState(() => _busy = true);
    final metric = _metric.text.trim().isEmpty ? null : _metric.text.trim();
    final error = await _mutate(
      ref,
      widget.w.id,
      (r) => r.addObjective(widget.w.id, objective: text, metric: metric, target: target, deadline: _deadline),
    );
    if (!mounted) return;
    setState(() {
      _busy = false;
      _error = error;
      if (error == null) {
        _objective.clear();
        _metric.clear();
        _target.clear();
        _deadline = null;
      }
    });
  }

  Future<void> _pickDeadline() async {
    final now = DateTime.now();
    final picked = await showDatePicker(
      context: context,
      initialDate: now,
      firstDate: DateTime(now.year - 1),
      lastDate: DateTime(now.year + 10),
      helpText: 'Échéance',
    );
    if (picked != null) {
      setState(() {
        _deadline =
            '${picked.year.toString().padLeft(4, '0')}-${picked.month.toString().padLeft(2, '0')}-${picked.day.toString().padLeft(2, '0')}';
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final w = widget.w;
    final editable = w.canManage;
    return _Section(
      title: 'Objectifs',
      description: 'Ce que l’activité veut obtenir de sa présence en ligne ; les recommandations en tiennent compte.',
      children: [
        if (w.objectives.isEmpty) Text('Aucun objectif enregistré.', style: theme.textTheme.bodyMedium),
        for (final o in w.objectives)
          Container(
            margin: const EdgeInsets.only(bottom: 12),
            padding: const EdgeInsets.all(12),
            decoration: BoxDecoration(
              border: Border.all(color: theme.colorScheme.outlineVariant),
              borderRadius: BorderRadius.circular(StRadius.button),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Text(o.objective, style: theme.textTheme.bodyLarge),
                const SizedBox(height: 4),
                Text(
                  [
                    if (o.metric != null) 'Indicateur : ${o.metric}',
                    o.target != null ? 'Cible : ${_formatNumber(o.target!)}' : 'Cible non chiffrée',
                    if (o.deadline != null) 'Échéance : ${_formatDate(o.deadline!)}',
                  ].join(' · '),
                  style: theme.textTheme.bodyMedium,
                ),
                const SizedBox(height: 8),
                if (editable)
                  Row(
                    children: [
                      Expanded(
                        child: DropdownButtonFormField<ObjectiveStatus>(
                          initialValue: o.status,
                          isExpanded: true,
                          decoration: const InputDecoration(labelText: 'État'),
                          items: [
                            for (final s in ObjectiveStatus.values) DropdownMenuItem(value: s, child: Text(s.label)),
                          ],
                          onChanged: (s) async {
                            if (s == null) return;
                            final error = await _mutate(ref, w.id, (r) => r.setObjectiveStatus(w.id, o.id, s));
                            if (mounted) setState(() => _error = error);
                          },
                        ),
                      ),
                      IconButton(
                        tooltip: 'Supprimer l’objectif',
                        constraints: const BoxConstraints(minWidth: 48, minHeight: 48),
                        icon: const Icon(LucideIcons.trash2, semanticLabel: 'Supprimer l’objectif'),
                        onPressed: () async {
                          final error = await _mutate(ref, w.id, (r) => r.deleteObjective(w.id, o.id));
                          if (mounted) setState(() => _error = error);
                        },
                      ),
                    ],
                  )
                else
                  Align(
                    alignment: Alignment.centerLeft,
                    child: StBadge(label: o.status.label),
                  ),
              ],
            ),
          ),
        if (_error != null)
          StAlert(tone: StTone.danger, title: 'Modification impossible', message: dataErrorMessage(_error)),
        if (editable) ...[
          const Divider(height: 32),
          Semantics(header: true, child: Text('Ajouter un objectif', style: theme.textTheme.bodyLarge)),
          formGap,
          StTextField(
            label: 'Objectif',
            controller: _objective,
            required: true,
            maxLength: objectiveMax,
            help: 'Par exemple : recevoir plus de commandes sur WhatsApp.',
            error: _errors['objective'],
          ),
          formGap,
          StTextField(
            label: 'Indicateur',
            controller: _metric,
            maxLength: metricMax,
            help: 'Facultatif.',
            error: _errors['metric'],
          ),
          formGap,
          StTextField(
            label: 'Cible',
            controller: _target,
            keyboardType: const TextInputType.numberWithOptions(decimal: true),
            help: 'Facultatif.',
            error: _errors['target'],
          ),
          formGap,
          // Texte agrandi : le bouton passe sous l'échéance plutôt que de l'écraser.
          Wrap(
            crossAxisAlignment: WrapCrossAlignment.center,
            spacing: 8,
            children: [
              Text(
                _deadline == null ? 'Échéance : aucune' : 'Échéance : ${_formatDate(_deadline!)}',
                style: theme.textTheme.bodyMedium,
              ),
              TextButton(onPressed: _pickDeadline, child: const Text('Choisir l’échéance')),
            ],
          ),
          formGap,
          Align(
            alignment: Alignment.centerLeft,
            child: StButton(
              label: 'Ajouter l’objectif',
              variant: StButtonVariant.secondary,
              loading: _busy,
              onPressed: _add,
            ),
          ),
        ],
      ],
    );
  }
}

class _Socials extends ConsumerStatefulWidget {
  const _Socials({required this.w});

  final WorkspaceDetail w;

  @override
  ConsumerState<_Socials> createState() => _SocialsState();
}

class _SocialsState extends ConsumerState<_Socials> {
  Platform _platform = Platform.facebook;
  final _url = TextEditingController();
  final _handle = TextEditingController();
  Map<String, String> _errors = const {};
  Object? _error;
  bool _busy = false;

  @override
  void dispose() {
    _url.dispose();
    _handle.dispose();
    super.dispose();
  }

  Future<void> _add() async {
    final check = checkProfileUrl(_platform, _url.text);
    final errors = <String, String>{
      if (check.problem != null) 'url': profileUrlMessages[check.problem]!,
      if (_handle.text.trim().runes.length > handleMax) 'handle': '$handleMax caractères au maximum.',
    };
    setState(() {
      _errors = errors;
      _error = null;
    });
    final url = check.url;
    if (errors.isNotEmpty || url == null) return;
    setState(() => _busy = true);
    final handle = _handle.text.trim().isEmpty ? handleFromUrl(_platform, url) : _handle.text.trim();
    final error = await _mutate(
      ref,
      widget.w.id,
      (r) => r.addSocialAccount(widget.w.id, platform: _platform, profileUrl: url, handle: handle),
    );
    if (!mounted) return;
    setState(() {
      _busy = false;
      _error = error;
      if (error == null) {
        _url.clear();
        _handle.clear();
      }
    });
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final w = widget.w;
    final editable = w.canManage;
    return _Section(
      title: 'Profils sociaux',
      description:
          'Adresse publique de référence de chaque profil. Stratéo ne la consulte pas automatiquement et ne demande '
          'jamais de mot de passe.',
      children: [
        if (w.socialAccounts.isEmpty) Text('Aucun profil enregistré.', style: theme.textTheme.bodyMedium),
        for (final a in w.socialAccounts)
          ListTile(
            contentPadding: EdgeInsets.zero,
            title: Text('${a.platform.label}${a.handle != null ? ' · ${a.handle}' : ''}'),
            subtitle: SelectableText(a.profileUrl),
            trailing: editable
                ? IconButton(
                    tooltip: 'Retirer le profil ${a.platform.label}',
                    constraints: const BoxConstraints(minWidth: 48, minHeight: 48),
                    icon: Icon(LucideIcons.trash2, semanticLabel: 'Retirer le profil ${a.platform.label}'),
                    onPressed: () async {
                      final error = await _mutate(ref, w.id, (r) => r.deleteSocialAccount(w.id, a.id));
                      if (mounted) setState(() => _error = error);
                    },
                  )
                : null,
          ),
        if (_error != null)
          StAlert(tone: StTone.danger, title: 'Enregistrement impossible', message: dataErrorMessage(_error)),
        if (editable) ...[
          const Divider(height: 32),
          Semantics(header: true, child: Text('Ajouter un profil', style: theme.textTheme.bodyLarge)),
          formGap,
          DropdownButtonFormField<Platform>(
            initialValue: _platform,
            decoration: const InputDecoration(labelText: 'Réseau'),
            items: [for (final p in Platform.values) DropdownMenuItem(value: p, child: Text(p.label))],
            onChanged: (p) => setState(() => _platform = p ?? Platform.facebook),
          ),
          formGap,
          StTextField(
            label: 'Adresse du profil',
            controller: _url,
            required: true,
            keyboardType: TextInputType.url,
            maxLength: profileUrlMax,
            help: 'Copiez l’adresse complète, par exemple https://www.instagram.com/votre.compte.',
            error: _errors['url'],
          ),
          formGap,
          StTextField(
            label: 'Nom du compte',
            controller: _handle,
            maxLength: handleMax,
            help: 'Facultatif, par exemple @votre.compte.',
            error: _errors['handle'],
          ),
          formGap,
          Align(
            alignment: Alignment.centerLeft,
            child: StButton(
              label: 'Ajouter le profil',
              variant: StButtonVariant.secondary,
              loading: _busy,
              onPressed: _add,
            ),
          ),
        ],
      ],
    );
  }
}

class _Audits extends ConsumerWidget {
  const _Audits({required this.w});

  final WorkspaceDetail w;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final theme = Theme.of(context);
    final audits = ref.watch(workspaceAuditsProvider(w.id));
    return _Section(
      title: 'Audits',
      description:
          'Analyse Stratéo Core à partir des données que vous fournissez ; chaque audit est conservé et comparable.',
      children: [
        if (!w.archived)
          Align(
            alignment: Alignment.centerLeft,
            child: StButton(
              label: 'Nouvel audit',
              icon: LucideIcons.filePlus2,
              onPressed: () => context.push('/espaces/${w.id}/audits/nouveau'),
            ),
          ),
        const SizedBox(height: 12),
        PendingAudits(workspaceId: w.id),
        if (audits.isLoading) const StLoadingState(label: 'Chargement des audits…'),
        if (audits.hasError)
          StAlert(tone: StTone.danger, title: 'Audits indisponibles', message: dataErrorMessage(audits.error)),
        if (audits.value case final list? when list.isEmpty)
          Text('Aucun audit pour cet espace.', style: theme.textTheme.bodyMedium),
        for (final a in audits.value ?? const <AuditSummary>[]) AuditTile(audit: a),
      ],
    );
  }
}
