import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';

import '../../app/auth_controller.dart';
import '../../app/feedback.dart';
import '../../app/services.dart';
import '../../data/audits.dart';
import '../../design/components.dart';
import '../../report/model.dart';
import '../../report/render_pdf.dart';

/// Charge les ressources du rapport embarquées dans l'application (fonctionne hors connexion).
Future<ReportAssets> loadReportAssets(AssetBundle bundle) async => ReportAssets(
  regular: await bundle.load('assets/pdf/Inter-Regular.ttf'),
  semibold: await bundle.load('assets/pdf/Inter-SemiBold.ttf'),
  symbol: (await bundle.load('assets/brand/symbole.png')).buffer.asUint8List(),
);

/// Rapport PDF généré sur l'appareil puis proposé au partage (parité Web, ADR-0024).
class ReportButton extends ConsumerStatefulWidget {
  const ReportButton({super.key, required this.audit});

  final AuditDetail audit;

  @override
  ConsumerState<ReportButton> createState() => _ReportButtonState();
}

class _ReportButtonState extends ConsumerState<ReportButton> {
  bool _busy = false;
  String? _done;
  bool _failed = false;

  Future<void> _generate() async {
    final a = widget.audit;
    final workspace = ref.read(workspaceDetailProvider(a.summary.workspaceId)).value;
    final plan = ref.read(planForAuditProvider(a.summary.id));
    if (workspace == null || !plan.hasValue) return;
    setState(() {
      _busy = true;
      _failed = false;
      _done = null;
    });
    try {
      final now = DateTime.now();
      final model = buildReport(
        audit: a,
        plan: plan.value,
        workspaceName: workspace.name,
        preparedBy: ref.read(profileProvider).value?.displayName,
        generatedAt: now,
        timezone: workspace.profile?.timezone ?? 'Africa/Ouagadougou',
        framework: ref.read(frameworkProvider).value,
      );
      // Logos du kit de marque et du préparateur (ADR-0033) ; indisponibles : rapport sans logo.
      final clientLogo = await ref.read(brandKitProvider(a.summary.workspaceId).future).catchError((Object _) => null);
      final preparerLogo = await ref.read(myLogoProvider.future).catchError((Object _) => null);
      final assets = (await loadReportAssets(rootBundle))
          .withLogos(client: clientLogo?.logo?.bytes, preparer: preparerLogo?.bytes);
      final bytes = await renderReportPdf(model, assets, now);
      await ref.read(servicesProvider).reportSharer.share(bytes, model.fileName);
      ref.read(feedbackProvider).reportReady();
      if (mounted) setState(() => _done = model.fileName);
    } on Object {
      ref.read(feedbackProvider).warning();
      if (mounted) setState(() => _failed = true);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final a = widget.audit;
    final ready =
        ref.watch(workspaceDetailProvider(a.summary.workspaceId)).hasValue &&
        ref.watch(planForAuditProvider(a.summary.id)).hasValue;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        StButton(
          label: 'Partager le rapport PDF',
          icon: LucideIcons.fileDown,
          variant: StButtonVariant.secondary,
          loading: _busy,
          onPressed: ready ? _generate : null,
        ),
        if (_done != null)
          Padding(
            padding: const EdgeInsets.only(top: 8),
            child: Semantics(liveRegion: true, child: Text('Rapport prêt : $_done')),
          ),
        if (_failed)
          const Padding(
            padding: EdgeInsets.only(top: 8),
            child: StAlert(
              title: 'Rapport non généré',
              message: 'Le rapport n’a pas pu être créé ou partagé. Réessayez.',
              tone: StTone.danger,
            ),
          ),
      ],
    );
  }
}
