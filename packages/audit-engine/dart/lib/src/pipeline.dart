/// Pipeline d'audit : miroir de packages/audit-engine/ts/src/pipeline.ts et de private.audit_transition_allowed.
library;

const List<String> pipelineStages = ['queued', 'validating', 'preprocessing', 'analyzing', 'scoring', 'generating'];
const List<String> terminalStatuses = ['completed', 'partial', 'failed', 'cancelled'];

const Map<String, List<String>> _transitions = {
  'draft': ['queued', 'cancelled'],
  'queued': ['validating', 'cancelled', 'failed'],
  'validating': ['preprocessing', 'draft', 'failed', 'cancelled'],
  'preprocessing': ['analyzing', 'failed', 'cancelled'],
  'analyzing': ['scoring', 'failed', 'cancelled'],
  'scoring': ['generating', 'failed', 'cancelled'],
  'generating': ['completed', 'partial', 'failed', 'cancelled'],
  'completed': [],
  'partial': [],
  'failed': ['queued'],
  'cancelled': [],
};

final List<String> auditStatuses = _transitions.keys.toList(growable: false);

bool canTransition(String from, String to) => from == to || (_transitions[from]?.contains(to) ?? false);

bool isTerminal(String status) => terminalStatuses.contains(status);

String? nextStage(String status) {
  final i = pipelineStages.indexOf(status);
  if (i == -1 || i == pipelineStages.length - 1) return null;
  return pipelineStages[i + 1];
}

/// Progression réelle (étapes franchies ÷ étapes), jamais simulée ; null pour un échec ou une annulation.
double? progress(String status) {
  if (status == 'completed' || status == 'partial') return 1;
  if (status == 'failed' || status == 'cancelled') return null;
  if (status == 'draft') return 0;
  return pipelineStages.indexOf(status) / pipelineStages.length;
}
