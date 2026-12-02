import 'dart:convert';
import 'dart:typed_data';

import '../app/services.dart';
import '../auth/auth_types.dart';
import 'audits.dart';
import 'brand.dart';
import 'plans.dart';
import 'workspace_detail.dart';

const exportFormat = 'strateo-export';
const exportVersion = 1;

Map<String, Object?> _audit(AuditDetail a, ActionPlan? plan) {
  final s = a.summary;
  return {
    'id': s.id,
    'workspaceId': s.workspaceId,
    'type': s.type,
    'platform': s.platform,
    'periodStart': s.periodStart,
    'periodEnd': s.periodEnd,
    'status': s.status,
    'completedAt': s.completedAt,
    'scoreStatus': s.scoreStatus,
    'globalScore': s.globalScore,
    'coverage': s.coverage,
    'reliability': a.reliability,
    'frameworkVersion': a.frameworkVersion,
    'engineVersion': a.engineVersion,
    'dimensions': [
      for (final d in a.dimensions)
        {'dimensionId': d.dimensionId, 'excluded': d.excluded, 'score': d.score, 'coverage': d.coverage},
    ],
    'criteria': [
      for (final c in a.criteria)
        {
          'criterionId': c.criterionId,
          'status': c.status,
          'score': c.score,
          'method': c.method,
          'justification': c.justification,
          'evidenceIds': c.evidenceIds,
        },
    ],
    'recommendations': [
      for (final r in a.recommendations)
        {
          'id': r.id,
          'criterionId': r.criterionId,
          'observation': r.observation,
          'action': r.action,
          'priority': r.priority,
          'priorityLevel': r.priorityLevel,
          'costFcfa': r.costFcfa,
          'effort': r.effort,
          'kpi': r.kpi,
          'basis': r.basis,
          'status': r.status,
        },
    ],
    'evidence': [
      for (final e in a.evidence)
        {'id': e.id, 'source': e.source, 'provenance': e.provenance, 'excerpt': e.excerpt, 'confidence': e.confidence},
    ],
    'plan': plan == null
        ? null
        : {
            'id': plan.id,
            'title': plan.title,
            'horizonDays': plan.horizonDays,
            'tasks': [
              for (final t in plan.tasks)
                {
                  'id': t.id,
                  'recommendationId': t.recommendationId,
                  'title': t.title,
                  'description': t.description,
                  'status': t.status,
                  'priorityLevel': t.priorityLevel,
                  'dueAt': t.dueAt,
                  'completedAt': t.completedAt,
                },
            ],
          },
  };
}

Map<String, Object?> _workspace(WorkspaceDetail w, BrandKit? brandKit, List<Map<String, Object?>> audits) => {
  'id': w.id,
  'name': w.name,
  'type': w.type.name,
  'archived': w.archived,
  'role': w.role?.name,
  'profile': w.profile == null
      ? null
      : {
          'sectorId': w.profile!.sectorId,
          'country': w.profile!.country,
          'city': w.profile!.city,
          'timezone': w.profile!.timezone,
          'description': w.profile!.description,
          'audience': w.profile!.audience,
          'contactEmail': w.profile!.contactEmail,
          'contactPhone': w.profile!.contactPhone,
          'website': w.profile!.website,
        },
  'objectives': [
    for (final o in w.objectives)
      {
        'id': o.id,
        'objective': o.objective,
        'metric': o.metric,
        'target': o.target,
        'deadline': o.deadline,
        'status': o.status.name,
      },
  ],
  'socialAccounts': [
    for (final a in w.socialAccounts)
      {'id': a.id, 'platform': a.platform.label, 'profileUrl': a.profileUrl, 'handle': a.handle},
  ],
  'brandKit': brandKit?.toJson(),
  'audits': audits,
};

/// Export de toutes les données accessibles au compte (portabilité, parité Web, ADR-0027), lu avec les droits de
/// l'application (RLS) : profil et logo des rapports, espaces, fiches, kits de marque, objectifs, profils sociaux,
/// audits, preuves, plans d'action.
Future<Map<String, Object?>> collectExport(AppServices services, AuthUser user, DateTime now) async {
  final profile = await services.profiles.get(user.id);
  final reportLogo = await services.brand.myLogo(user.id);
  final workspaces = <Map<String, Object?>>[];
  for (final s in await services.workspaces.listMine()) {
    final detail = await services.workspaceDetail.get(s.id, user.id);
    final brandKit = await services.brand.kit(s.id);
    final audits = <Map<String, Object?>>[];
    for (final a in await services.audits.listForWorkspace(s.id)) {
      audits.add(_audit(await services.audits.get(a.id), await services.plans.forAudit(a.id)));
    }
    workspaces.add(_workspace(detail, brandKit, audits));
  }
  return {
    'format': exportFormat,
    'version': exportVersion,
    'generatedAt': now.toUtc().toIso8601String(),
    'account': {
      'id': user.id,
      'email': user.email,
      'displayName': profile.displayName,
      'accountMode': profile.accountMode?.name,
      'reportLogo': reportLogo?.toJson(),
    },
    'workspaces': workspaces,
    'notes': [
      'Les valeurs null correspondent à des données non disponibles (N/D), jamais à 0.',
      'Les fichiers importés ne sont pas conservés par Stratéo : seuls leur nom et leur empreinte figurent dans les sources des audits.',
      'Les logos (kit de marque, logo de vos rapports) figurent en PNG encodé en base64, avec leur empreinte SHA-256.',
    ],
  };
}

String exportFileName(DateTime now) => 'strateo-donnees-${now.toUtc().toIso8601String().substring(0, 10)}.json';

Uint8List exportBytes(Map<String, Object?> data) =>
    Uint8List.fromList(utf8.encode(const JsonEncoder.withIndent('  ').convert(data)));
