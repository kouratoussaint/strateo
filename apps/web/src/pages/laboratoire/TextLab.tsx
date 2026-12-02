import {
  analyzeText,
  analyzeTexts,
  CTA_CATEGORIES,
  EditorialInputError,
  MAX_KEYWORDS,
  type PhraseCount,
  type TextAnalysis,
  type TextsAnalysis,
} from '@strateo/editorial-engine';
import { ScanText } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Alert, Button, Card, CardDescription, CardTitle, TextField } from '../../components/ui';
import { factsFromBio, factsFromCaptions, type DerivedFact } from '../../lab/facts';
import { formatNumber, formatWithUnit } from '../../lab/format';
import { CTA_LABELS } from '../../lab/labels';
import { CAPTION_SEPARATOR, parseList, splitCaptions } from '../../lab/parse';
import { DerivedFactsNote, StatGrid, TextArea, TokenList } from './controls';

interface TextResult {
  readonly captions: readonly string[];
  readonly texts: TextsAnalysis | null;
  readonly bio: TextAnalysis | null;
  readonly facts: readonly DerivedFact[];
}

const phrases = (items: readonly PhraseCount[]) => items.map((p) => (p.occurrences > 1 ? `${p.phrase} ×${p.occurrences}` : p.phrase));

function TextDetail({ a }: { a: TextAnalysis }) {
  return (
    <div className="flex flex-col gap-4">
      <StatGrid
        items={[
          { label: 'Caractères', value: formatNumber(a.characters) },
          { label: 'Mots', value: formatNumber(a.words) },
          { label: 'Phrases', value: formatNumber(a.sentences) },
          { label: 'Mots par phrase', value: formatNumber(a.averageWordsPerSentence) },
          { label: 'Phrases longues', value: formatNumber(a.longSentences), hint: 'Plus de 25 mots.' },
          { label: 'Émojis', value: formatNumber(a.emojis) },
          { label: 'Points d’exclamation', value: formatNumber(a.exclamations) },
          { label: 'Questions', value: formatNumber(a.questions) },
          { label: 'Lettres en capitales', value: formatWithUnit(a.uppercaseRatio, 'percent') },
        ]}
      />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <TokenList label="Appels à l’action" items={a.callsToAction.map((c) => `${c.phrase} (${CTA_LABELS[c.category]})`)} />
        <TokenList label="Hashtags" items={a.hashtags.map((h) => `#${h}`)} />
        <TokenList label="Mentions" items={a.mentions.map((m) => `@${m}`)} />
        <TokenList label="Liens" items={a.urls} />
        <TokenList label="E-mails" items={a.emails} />
        <TokenList label="Téléphones" items={a.phones} />
        <TokenList label="Prix" items={a.prices} />
        <TokenList label="Remises" items={a.discounts} />
        <TokenList label="Promotions" items={phrases(a.promotions)} />
        <TokenList label="Horaires" items={[...a.hours, ...phrases(a.openingHours)]} />
        <TokenList label="Signaux de confiance" items={phrases(a.trust)} />
        <TokenList label="Paiement et livraison" items={phrases(a.paymentDelivery)} />
        <TokenList label="Localisation" items={phrases(a.location)} />
        <TokenList label="Mots-clés trouvés" items={phrases(a.keywords.filter((k) => k.occurrences > 0))} />
      </div>
      {a.keywordCoverage !== null ? (
        <p className="text-secondary text-fg-muted">
          Couverture des mots-clés : <span className="font-semibold text-fg">{formatWithUnit(a.keywordCoverage, 'percent')}</span>
        </p>
      ) : null}
    </div>
  );
}

function CaptionsSummary({ t }: { t: TextsAnalysis }) {
  const ctas = CTA_CATEGORIES.filter((c) => t.ctaCategoryCounts[c] > 0).map((c) => `${CTA_LABELS[c]} : ${t.ctaCategoryCounts[c]}`);
  return (
    <Card className="flex flex-col gap-4">
      <CardTitle>Ensemble des légendes</CardTitle>
      <StatGrid
        items={[
          { label: 'Légendes', value: formatNumber(t.count), hint: t.emptyCount > 0 ? `Dont ${t.emptyCount} vides.` : undefined },
          { label: 'Caractères en moyenne', value: formatNumber(t.meanCharacters) },
          { label: 'Mots en moyenne', value: formatNumber(t.meanWords) },
          { label: 'Hashtags par légende', value: formatNumber(t.meanHashtags) },
          { label: 'Avec appel à l’action', value: formatWithUnit(t.shareWithCta, 'percent') },
          { label: 'Avec hashtag', value: formatWithUnit(t.shareWithHashtags, 'percent') },
          { label: 'Avec question', value: formatWithUnit(t.shareWithQuestion, 'percent') },
          { label: 'Avec émoji', value: formatWithUnit(t.shareWithEmoji, 'percent') },
          { label: 'Doublons', value: formatWithUnit(t.duplicateShare, 'percent'), hint: 'Légende identique à une précédente.' },
        ]}
      />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <TokenList label="Hashtags les plus utilisés" items={t.topHashtags.map((h) => `#${h.hashtag} ×${h.count}`)} />
        <TokenList label="Catégories d’appels à l’action" items={ctas} />
        <TokenList label="Mots-clés (occurrences cumulées)" items={t.keywords.map((k) => `${k.phrase} ×${k.occurrences}`)} />
      </div>
      {t.keywordCoverage !== null ? (
        <p className="text-secondary text-fg-muted">
          Mots-clés présents dans au moins une légende :{' '}
          <span className="font-semibold text-fg">{formatWithUnit(t.keywordCoverage, 'percent')}</span>
        </p>
      ) : null}
    </Card>
  );
}

const preview = (s: string) => (s.length > 70 ? `${s.slice(0, 70).trimEnd()}…` : s).replace(/\s+/g, ' ');

/** Moteur éditorial : légendes, biographie, mots-clés métier. */
export function TextLab({ onDerived }: { onDerived: (facts: DerivedFact[]) => void }) {
  const [captions, setCaptions] = useState('');
  const [bio, setBio] = useState('');
  const [keywords, setKeywords] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<TextResult | null>(null);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const list = splitCaptions(captions);
    const kw = parseList(keywords);
    if (list.length === 0 && bio.trim().length === 0) {
      setError('Collez au moins une légende ou une biographie.');
      return;
    }
    if (kw.length > MAX_KEYWORDS) {
      setError(`${MAX_KEYWORDS} mots-clés au plus.`);
      return;
    }
    try {
      const texts = list.length > 0 ? analyzeTexts(list, { keywords: kw }) : null;
      const bioAnalysis = bio.trim().length > 0 ? analyzeText(bio, { keywords: kw }) : null;
      const facts = [...(texts ? factsFromCaptions(list, texts) : []), ...(bioAnalysis ? factsFromBio(bioAnalysis) : [])];
      setError(null);
      setResult({ captions: list, texts, bio: bioAnalysis, facts });
      onDerived(facts);
    } catch (e) {
      if (!(e instanceof EditorialInputError)) throw e;
      setError(`Texte refusé par le moteur : ${e.message}.`);
    }
  };

  return (
    <>
      <Card>
        <form className="flex flex-col gap-4" onSubmit={submit} noValidate>
          <TextArea
            label="Légendes de publications"
            value={captions}
            onChange={(e) => setCaptions(e.target.value)}
            rows={8}
            help={`Une ou plusieurs légendes. Séparez-les par une ligne contenant seulement ${CAPTION_SEPARATOR}`}
          />
          <TextArea
            label="Biographie du profil (facultatif)"
            value={bio}
            onChange={(e) => setBio(e.target.value)}
            rows={3}
          />
          <TextField
            label="Mots-clés métier (facultatif)"
            value={keywords}
            onChange={(e) => setKeywords(e.target.value)}
            help="Séparés par des virgules, par exemple : poulet braisé, livraison, Ouaga 2000"
          />
          {error ? (
            <Alert tone="danger" title="Analyse impossible">
              {error}
            </Alert>
          ) : null}
          <div>
            <Button type="submit" icon={<ScanText aria-hidden className="size-5" />}>
              Analyser le texte
            </Button>
          </div>
        </form>
      </Card>

      {result ? (
        <section aria-label="Résultats de l’analyse du texte" className="flex flex-col gap-6">
          {result.bio ? (
            <Card className="flex flex-col gap-4">
              <CardTitle>Biographie</CardTitle>
              <TextDetail a={result.bio} />
            </Card>
          ) : null}
          {result.texts ? <CaptionsSummary t={result.texts} /> : null}
          {result.texts && result.texts.items.length > 0 ? (
            <Card className="flex flex-col gap-3">
              <CardTitle>Détail par légende</CardTitle>
              <CardDescription>Ouvrez une légende pour voir tout ce que le moteur y a repéré.</CardDescription>
              {result.texts.items.map((a, i, items) => (
                <details key={i} className="rounded-button border border-border p-3" open={items.length === 1}>
                  <summary className="cursor-pointer font-medium">
                    Légende {i + 1} — {preview(result.captions[i] ?? '')}
                  </summary>
                  <div className="pt-4">
                    <TextDetail a={a} />
                  </div>
                </details>
              ))}
            </Card>
          ) : null}
          <DerivedFactsNote facts={result.facts} />
        </section>
      ) : null}
    </>
  );
}
