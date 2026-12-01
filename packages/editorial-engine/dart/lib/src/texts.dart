import 'lexicon.g.dart' as lex;
import 'text.dart';

const int maxTexts = 2000;
const int topHashtagsLimit = 20;

class HashtagCount {
  const HashtagCount(this.hashtag, this.count);
  final String hashtag;
  final int count;
  Map<String, Object?> toJson() => {'hashtag': hashtag, 'count': count};
}

/// Miroir de TextsAnalysis (packages/editorial-engine/ts/src/texts.ts).
class TextsAnalysis {
  const TextsAnalysis({
    required this.count,
    required this.emptyCount,
    required this.meanCharacters,
    required this.meanWords,
    required this.meanHashtags,
    required this.shareWithCta,
    required this.shareWithHashtags,
    required this.shareWithQuestion,
    required this.shareWithEmoji,
    required this.duplicateShare,
    required this.ctaCategoryCounts,
    required this.topHashtags,
    required this.keywords,
    required this.keywordCoverage,
    required this.items,
  });

  final int count;
  final int emptyCount;
  final double? meanCharacters;
  final double? meanWords;
  final double? meanHashtags;
  final double? shareWithCta;
  final double? shareWithHashtags;
  final double? shareWithQuestion;
  final double? shareWithEmoji;
  final double? duplicateShare;
  final Map<lex.CtaCategory, int> ctaCategoryCounts;
  final List<HashtagCount> topHashtags;
  final List<PhraseCount> keywords;
  final double? keywordCoverage;
  final List<TextAnalysis> items;

  /// Sans `items` (comme le corpus de parité).
  Map<String, Object?> toJson() => {
    'count': count,
    'emptyCount': emptyCount,
    'meanCharacters': meanCharacters,
    'meanWords': meanWords,
    'meanHashtags': meanHashtags,
    'shareWithCta': shareWithCta,
    'shareWithHashtags': shareWithHashtags,
    'shareWithQuestion': shareWithQuestion,
    'shareWithEmoji': shareWithEmoji,
    'duplicateShare': duplicateShare,
    'ctaCategoryCounts': {for (final e in ctaCategoryCounts.entries) e.key.wire: e.value},
    'topHashtags': [for (final h in topHashtags) h.toJson()],
    'keywords': [for (final k in keywords) k.toJson()],
    'keywordCoverage': keywordCoverage,
  };
}

double? _pct(int n, int d) => d == 0 ? null : (n / d) * 100;
double? _mean(int sum, int d) => d == 0 ? null : sum / d;

/// Analyse d'un ensemble de textes (miroir de analyzeTexts en TypeScript).
TextsAnalysis analyzeTexts(List<String> texts, {List<String> keywords = const []}) {
  if (texts.length > maxTexts) throw EditorialInputError('trop de textes (> $maxTexts)');
  final kw = normalizeKeywords(keywords);
  final items = [for (final t in texts) analyzeText(t, keywords: kw)];
  final seen = <String>{};
  final ctaCounts = {for (final c in lex.CtaCategory.values) c: 0};
  final hashtagCounts = <String, int>{};
  final keywordTotals = List<int>.filled(kw.length, 0);
  var nonEmpty = 0;
  var duplicates = 0;
  var chars = 0;
  var words = 0;
  var tags = 0;
  var withCta = 0;
  var withTags = 0;
  var withQuestion = 0;
  var withEmoji = 0;

  for (var i = 0; i < items.length; i++) {
    final a = items[i];
    for (var j = 0; j < a.keywords.length; j++) {
      keywordTotals[j] += a.keywords[j].occurrences;
    }
    final normalized = normalizeSpaces(foldText(texts[i]));
    if (normalized.isEmpty) continue;
    nonEmpty++;
    if (!seen.add(normalized)) duplicates++;
    chars += a.characters;
    words += a.words;
    tags += a.hashtagOccurrences;
    if (a.ctaCategories.isNotEmpty) withCta++;
    if (a.hashtags.isNotEmpty) withTags++;
    if (a.questions > 0) withQuestion++;
    if (a.emojis > 0) withEmoji++;
    for (final c in a.ctaCategories) {
      ctaCounts[c] = ctaCounts[c]! + 1;
    }
    for (final h in a.hashtags) {
      hashtagCounts[h] = (hashtagCounts[h] ?? 0) + 1;
    }
  }

  final top = [for (final e in hashtagCounts.entries) HashtagCount(e.key, e.value)]
    ..sort((a, b) => a.count != b.count ? b.count - a.count : a.hashtag.compareTo(b.hashtag));
  final keywordCounts = [for (var j = 0; j < kw.length; j++) PhraseCount(kw[j], keywordTotals[j])];

  return TextsAnalysis(
    count: texts.length,
    emptyCount: texts.length - nonEmpty,
    meanCharacters: _mean(chars, nonEmpty),
    meanWords: _mean(words, nonEmpty),
    meanHashtags: _mean(tags, nonEmpty),
    shareWithCta: _pct(withCta, nonEmpty),
    shareWithHashtags: _pct(withTags, nonEmpty),
    shareWithQuestion: _pct(withQuestion, nonEmpty),
    shareWithEmoji: _pct(withEmoji, nonEmpty),
    duplicateShare: _pct(duplicates, nonEmpty),
    ctaCategoryCounts: ctaCounts,
    topHashtags: top.take(topHashtagsLimit).toList(),
    keywords: keywordCounts,
    keywordCoverage: kw.isEmpty ? null : _pct(keywordCounts.where((k) => k.occurrences > 0).length, kw.length),
    items: items,
  );
}
