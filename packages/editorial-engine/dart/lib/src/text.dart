import 'lexicon.g.dart' as lex;

/// Garde-fous contre les entrées démesurées (unités UTF-16).
const int maxTextLength = 20000;
const int maxKeywords = 200;
const int maxKeywordLength = 100;

/// Une phrase de plus de 25 mots est signalée comme longue.
const int longSentenceWords = 25;

class EditorialInputError implements Exception {
  EditorialInputError(this.message);
  final String message;
  @override
  String toString() => 'EditorialInputError: $message';
}

class PhraseCount {
  const PhraseCount(this.phrase, this.occurrences);
  final String phrase;
  final int occurrences;

  Map<String, Object?> toJson() => {'phrase': phrase, 'occurrences': occurrences};
}

class CtaMatch extends PhraseCount {
  const CtaMatch(this.category, super.phrase, super.occurrences);
  final lex.CtaCategory category;

  @override
  Map<String, Object?> toJson() => {'category': category.wire, 'phrase': phrase, 'occurrences': occurrences};
}

/// Miroir de TextAnalysis (packages/editorial-engine/ts/src/text.ts).
class TextAnalysis {
  const TextAnalysis({
    required this.characters,
    required this.words,
    required this.sentences,
    required this.lines,
    required this.averageWordsPerSentence,
    required this.longSentences,
    required this.hashtags,
    required this.hashtagOccurrences,
    required this.mentions,
    required this.urls,
    required this.emails,
    required this.phones,
    required this.emojis,
    required this.exclamations,
    required this.questions,
    required this.uppercaseRatio,
    required this.callsToAction,
    required this.ctaCategories,
    required this.promotions,
    required this.discounts,
    required this.prices,
    required this.hours,
    required this.openingHours,
    required this.trust,
    required this.paymentDelivery,
    required this.location,
    required this.keywords,
    required this.keywordCoverage,
  });

  final int characters;
  final int words;
  final int sentences;
  final int lines;
  final double? averageWordsPerSentence;
  final int longSentences;
  final List<String> hashtags;
  final int hashtagOccurrences;
  final List<String> mentions;
  final List<String> urls;
  final List<String> emails;
  final List<String> phones;
  final int emojis;
  final int exclamations;
  final int questions;
  final double? uppercaseRatio;
  final List<CtaMatch> callsToAction;
  final List<lex.CtaCategory> ctaCategories;
  final List<PhraseCount> promotions;
  final List<String> discounts;
  final List<String> prices;
  final List<String> hours;
  final List<PhraseCount> openingHours;
  final List<PhraseCount> trust;
  final List<PhraseCount> paymentDelivery;
  final List<PhraseCount> location;
  final List<PhraseCount> keywords;
  final double? keywordCoverage;

  Map<String, Object?> toJson() => {
    'characters': characters,
    'words': words,
    'sentences': sentences,
    'lines': lines,
    'averageWordsPerSentence': averageWordsPerSentence,
    'longSentences': longSentences,
    'hashtags': hashtags,
    'hashtagOccurrences': hashtagOccurrences,
    'mentions': mentions,
    'urls': urls,
    'emails': emails,
    'phones': phones,
    'emojis': emojis,
    'exclamations': exclamations,
    'questions': questions,
    'uppercaseRatio': uppercaseRatio,
    'callsToAction': [for (final c in callsToAction) c.toJson()],
    'ctaCategories': [for (final c in ctaCategories) c.wire],
    'promotions': [for (final p in promotions) p.toJson()],
    'discounts': discounts,
    'prices': prices,
    'hours': hours,
    'openingHours': [for (final p in openingHours) p.toJson()],
    'trust': [for (final p in trust) p.toJson()],
    'paymentDelivery': [for (final p in paymentDelivery) p.toJson()],
    'location': [for (final p in location) p.toJson()],
    'keywords': [for (final p in keywords) p.toJson()],
    'keywordCoverage': keywordCoverage,
  };
}

/// Minuscules puis table de normalisation du lexique (accents, apostrophes, tirets, espaces insécables).
String foldText(String text) {
  final lower = text.toLowerCase();
  final out = StringBuffer();
  for (var i = 0; i < lower.length; i++) {
    final ch = lower[i];
    out.write(lex.fold[ch] ?? ch);
  }
  return out.toString();
}

final RegExp _escapeRe = RegExp(r'[.*+?^${}()|[\]\\]');

/// Expression → motif (identique à phraseSource en TypeScript).
String phraseSource(String phrase, {bool plural = false}) {
  final src = StringBuffer();
  for (final rune in phrase.runes) {
    final ch = String.fromCharCode(rune);
    if (ch == ' ') {
      src.write(r'\s+');
    } else if (ch == '-') {
      src.write(r'[-\s]?');
    } else if (ch == "'") {
      src.write(r"['\s]?");
    } else {
      src.write(ch.replaceAllMapped(_escapeRe, (m) => '\\${m[0]}'));
    }
  }
  return '(?<![\\p{L}\\p{N}])$src${plural ? '(?:s|x)?' : ''}(?![\\p{L}\\p{N}])';
}

final Map<String, RegExp> _phraseCache = {};
RegExp _phraseRegExp(String phrase, {bool plural = false}) => _phraseCache.putIfAbsent(
  '${plural ? 'p:' : 'l:'}$phrase',
  () => RegExp(phraseSource(phrase, plural: plural), unicode: true),
);

List<PhraseCount> _countPhrases(List<String> phrases, String folded) => [
  for (final phrase in phrases)
    if (_phraseRegExp(phrase).allMatches(folded).length case final n when n > 0) PhraseCount(phrase, n),
];

List<String> _uniqueInOrder(Iterable<String> values) {
  final seen = <String>{};
  return [
    for (final v in values)
      if (seen.add(v)) v,
  ];
}

RegExp _re(String source, {bool caseSensitive = true}) => RegExp(source, unicode: true, caseSensitive: caseSensitive);

final RegExp _urlRe = _re(
  r'(?<![\p{L}\p{N}])(?:https?:\/\/|www\.)[^\s<>"«»]+|(?<![\p{L}\p{N}.@/])(?:wa\.me|bit\.ly|linktr\.ee|t\.me|m\.me)\/[^\s<>"«»]*',
  caseSensitive: false,
);
final RegExp _urlTrailRe = _re(r'''[.,;:!?)\]}'"»]+$''');
final RegExp _emailRe = _re(r'(?<![\p{L}\p{N}._%+-])[\p{L}\p{N}._%+-]+@[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)*\.\p{L}{2,}');
final RegExp _hashtagRe = _re(r'(?<![\p{L}\p{N}_&#])#([\p{L}\p{N}_]+)');
final RegExp _mentionRe = _re(r'(?<![\p{L}\p{N}_.@])@([\p{L}\p{N}_.]+)');
final RegExp _hasLetterRe = _re(r'\p{L}');
final RegExp _phoneRe = _re(
  r'(?<![\p{N}+])(?:(?:\+|00)\d{1,3}(?:[\s.-]?\d){7,12}|\d{2}([\s.-]?)\d{2}\1\d{2}\1\d{2})(?![\p{N}])',
);
final RegExp _wordRe = _re(r"[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*");
final RegExp _sentenceEndRe = _re(r'[.!?…]+(?=\s|$)|\n');
final RegExp _emojiRe = _re(r'\p{Extended_Pictographic}');
final RegExp _upperRe = _re(r'\p{Lu}');
final RegExp _lowerRe = _re(r'\p{Ll}');
final RegExp _priceRe = _re(
  r'(?<![\p{L}\p{N}])\d+(?:[\s.]\d{3})*(?:,\d+)?\s?(?:f\s?cfa|fcfa|cfa|xof|francs?(?:\s?cfa)?|f|€|eur|euros?|\$|usd)(?![\p{L}\p{N}])',
);
final RegExp _discountRe = _re(
  r'(?<![\p{L}\p{N}])-\s?\d{1,2}\s?%|(?<![\p{L}\p{N}])\d{1,2}\s?%\s?(?:de\s)?(?:reduction|remise|off)(?![\p{L}\p{N}])',
);
final RegExp _hourRe = _re(r'(?<![\p{N}])(?:[01]?\d|2[0-3])\s?(?:heures?|h)\s?(?:[0-5]\d)?(?![\p{L}\p{N}])');
final RegExp _spacesRe = _re(r'\s+');
final RegExp _nonBlankRe = _re(r'\S');
final RegExp _edgeSpaceRe = _re(r'^ | $');
final RegExp _trailingDotsRe = _re(r'\.+$');
final RegExp _nonDigitRe = _re(r'\D');

/// Blancs regroupés en une espace, bords retirés (sans trim, dont la définition diffère entre Dart et JS).
String normalizeSpaces(String s) => s.replaceAll(_spacesRe, ' ').replaceAll(_edgeSpaceRe, '');

void _checkText(String text) {
  if (text.length > maxTextLength) throw EditorialInputError('texte trop long (> $maxTextLength)');
}

/// Normalise et valide les mots-clés (doublons supprimés après normalisation).
List<String> normalizeKeywords(List<String> keywords) {
  if (keywords.length > maxKeywords) throw EditorialInputError('trop de mots-clés (> $maxKeywords)');
  final out = <String>[];
  for (final k in keywords) {
    final n = normalizeSpaces(foldText(k));
    if (n.isEmpty || n.length > maxKeywordLength) throw EditorialInputError('mot-clé invalide : « $k »');
    out.add(n);
  }
  return _uniqueInOrder(out);
}

/// Analyse déterministe d'un texte (miroir de analyzeText en TypeScript).
TextAnalysis analyzeText(String text, {List<String> keywords = const []}) {
  _checkText(text);
  final kw = normalizeKeywords(keywords);
  final folded = foldText(text);

  final urls = _uniqueInOrder(_urlRe.allMatches(text).map((m) => m[0]!.replaceAll(_urlTrailRe, '')));
  final emails = _uniqueInOrder(_emailRe.allMatches(text).map((m) => m[0]!.toLowerCase()));
  final hashtagMatches = _hashtagRe.allMatches(text).where((m) => _hasLetterRe.hasMatch(m[1]!)).toList();
  final hashtags = _uniqueInOrder(hashtagMatches.map((m) => foldText(m[1]!)));
  final mentions = _uniqueInOrder(
    _mentionRe
        .allMatches(text)
        .map((m) => foldText(m[1]!.replaceAll(_trailingDotsRe, '')))
        .where(_hasLetterRe.hasMatch),
  );
  final phones = _uniqueInOrder(
    _phoneRe.allMatches(text).map((m) {
      final raw = m[0]!;
      final plus = raw.startsWith('+') || raw.startsWith('00');
      final digits = raw.replaceAll(_nonDigitRe, '');
      return plus ? '+${raw.startsWith('00') ? digits.substring(2) : digits}' : digits;
    }),
  );

  var cleaned = text;
  for (final re in [_urlRe, _emailRe, _hashtagRe, _mentionRe]) {
    cleaned = cleaned.replaceAll(re, ' ');
  }
  final words = _wordRe.allMatches(cleaned).length;
  var sentences = 0;
  var longSentences = 0;
  var start = 0;
  void countSegment(String segment) {
    final n = _wordRe.allMatches(segment).length;
    if (n > 0) sentences++;
    if (n > longSentenceWords) longSentences++;
  }

  for (final m in _sentenceEndRe.allMatches(cleaned)) {
    countSegment(cleaned.substring(start, m.start));
    start = m.end;
  }
  countSegment(cleaned.substring(start));

  var lines = 0;
  for (final line in text.split('\n')) {
    if (_nonBlankRe.hasMatch(line)) lines++;
  }

  final upper = _upperRe.allMatches(text).length;
  final lower = _lowerRe.allMatches(text).length;

  final callsToAction = <CtaMatch>[];
  final ctaCategories = <lex.CtaCategory>[];
  for (final category in lex.CtaCategory.values) {
    final found = _countPhrases(lex.cta[category]!, folded);
    if (found.isNotEmpty) ctaCategories.add(category);
    for (final f in found) {
      callsToAction.add(CtaMatch(category, f.phrase, f.occurrences));
    }
  }

  final keywordCounts = [for (final k in kw) PhraseCount(k, _phraseRegExp(k, plural: true).allMatches(folded).length)];
  final found = keywordCounts.where((k) => k.occurrences > 0).length;
  var exclamations = 0;
  var questions = 0;
  for (final unit in text.codeUnits) {
    if (unit == 0x21) exclamations++;
    if (unit == 0x3f) questions++;
  }

  return TextAnalysis(
    characters: text.runes.length,
    words: words,
    sentences: sentences,
    lines: lines,
    averageWordsPerSentence: sentences == 0 ? null : words / sentences,
    longSentences: longSentences,
    hashtags: hashtags,
    hashtagOccurrences: hashtagMatches.length,
    mentions: mentions,
    urls: urls,
    emails: emails,
    phones: phones,
    emojis: _emojiRe.allMatches(text).length,
    exclamations: exclamations,
    questions: questions,
    uppercaseRatio: upper + lower == 0 ? null : (upper / (upper + lower)) * 100,
    callsToAction: callsToAction,
    ctaCategories: ctaCategories,
    promotions: _countPhrases(lex.promotion, folded),
    discounts: _uniqueInOrder(_discountRe.allMatches(folded).map((m) => normalizeSpaces(m[0]!))),
    prices: _uniqueInOrder(_priceRe.allMatches(folded).map((m) => normalizeSpaces(m[0]!))),
    hours: _uniqueInOrder(_hourRe.allMatches(folded).map((m) => normalizeSpaces(m[0]!))),
    openingHours: _countPhrases(lex.openingHours, folded),
    trust: _countPhrases(lex.trust, folded),
    paymentDelivery: _countPhrases(lex.paymentDelivery, folded),
    location: _countPhrases(lex.location, folded),
    keywords: keywordCounts,
    keywordCoverage: kw.isEmpty ? null : (found / kw.length) * 100,
  );
}
