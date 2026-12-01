import 'dates.dart';
import 'definitions.dart';
import 'types.dart';

const double defaultDurationTolerance = 0.1;
const double _epsilon = 1e-9;

/// Vérifie une valeur facultative : null = N/D ; sinon nombre fini ≥ 0.
double? checkCount(String name, double? value) {
  if (value == null) return null;
  if (!value.isFinite || value < 0) throw AnalyticsInputError('$name doit être un nombre fini positif ou nul');
  return value;
}

/// numérateur ÷ dénominateur × 100, ou N/D (dénominateur nul ou manquant).
Metric ratePercent(MetricKey key, double? numerator, double? denominator) {
  if (numerator == null || denominator == null) return unavailable(key, UnavailableReason.missingValue);
  if (denominator == 0) return unavailable(key, UnavailableReason.zeroDenominator);
  return available(key, (numerator / denominator) * 100);
}

/// (fin − début) ÷ début × 100, ou N/D.
Metric growthPercent(MetricKey key, double? start, double? end) {
  if (start == null || end == null) return unavailable(key, UnavailableReason.missingValue);
  if (start == 0) return unavailable(key, UnavailableReason.zeroDenominator);
  return available(key, ((end - start) / start) * 100);
}

AccountAnalysis analyzeAccount(AccountInput input) {
  final days = resolvePeriod(input.period).days;
  final followersStart = checkCount('followersStart', input.followersStart);
  final followersEnd = checkCount('followersEnd', input.followersEnd);
  final reach = checkCount('reach', input.reach);
  final interactions = checkCount('interactions', input.interactions);
  return AccountAnalysis(
    period: input.period,
    days: days,
    metrics: [
      ratePercent(MetricKey.engagementRateReach, interactions, reach),
      ratePercent(MetricKey.engagementRateFollowers, interactions, followersEnd),
      growthPercent(MetricKey.audienceGrowth, followersStart, followersEnd),
    ],
  );
}

/// Évolution des interactions entre deux périodes de durées comparables (écart relatif ≤ tolérance).
Metric interactionsGrowth(PeriodTotal current, PeriodTotal previous, {double? durationTolerance}) {
  final tolerance = durationTolerance ?? defaultDurationTolerance;
  final dc = resolvePeriod(current.period).days;
  final dp = resolvePeriod(previous.period).days;
  if ((dc - dp).abs() / (dc > dp ? dc : dp) > tolerance + _epsilon) {
    return unavailable(MetricKey.interactionsGrowth, UnavailableReason.nonComparablePeriod);
  }
  return growthPercent(
    MetricKey.interactionsGrowth,
    checkCount('previous.value', previous.value),
    checkCount('current.value', current.value),
  );
}
