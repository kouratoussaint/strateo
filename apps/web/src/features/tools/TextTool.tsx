import { analyzeText, EditorialInputError, MAX_KEYWORDS, MAX_TEXT_LENGTH, type PhraseCount, type TextAnalysis } from '@strateo/editorial-engine';
import { ScanText } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { StatGrid, TokenList } from '../../components/stats';
import { Alert, Button, TextArea, TextField } from '../../components/ui';
import { formatNumber, formatWithUnit } from '../../lab/format';
import { CTA_LABELS } from '../../lab/labels';
import { parseList } from '../../lab/parse';

const phrases = (items: readonly PhraseCount[]) => items.map((p) => (p.occurrences > 1 ? `${p.phrase} ×${p.occurrences}` : p.phrase));

/** Outil texte : signaux repérés dans une légende, une bio ou une description (moteur éditorial, sans note). */
export function TextTool() {
  const [text, setText] = useState('');
  const [keywords, setKeywords] = useState('');
  const [result, setResult] = useState<TextAnalysis | null>(null);
  const [error, setError] = useState<string | null>(null);

  const run = (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    const list = parseList(keywords);
    if (list.length > MAX_KEYWORDS) {
      setError(`${MAX_KEYWORDS} mots-clés au plus.`);
      return;
    }
    try {
      setResult(analyzeText(text, { keywords: list }));
    } catch (e) {
      setResult(null);
      setError(e instanceof EditorialInputError ? 'Texte refusé : vérifiez sa longueur et ses mots-clés.' : 'Analyse impossible.');
    }
  };

  const a = result;
  return (
    <div className="flex flex-col gap-6">
      <form className="flex flex-col gap-4" onSubmit={run}>
        <TextArea
          label="Texte à analyser"
          help="Légende, bio ou description, telle que publiée."
          value={text}
          maxLength={MAX_TEXT_LENGTH}
          rows={6}
          onChange={(e) => setText(e.target.value)}
        />
        <TextField
          label="Mots-clés de l’activité"
          help="Facultatif, séparés par des virgules (ex. : pagne, tissage, Ouagadougou)."
          value={keywords}
          onChange={(e) => setKeywords(e.target.value)}
        />
        <div>
          <Button type="submit" icon={<ScanText aria-hidden className="size-5" />} disabled={text.trim() === ''}>
            Analyser le texte
          </Button>
        </div>
      </form>
      {error ? (
        <Alert tone="danger" title="Analyse impossible">
          {error}
        </Alert>
      ) : null}
      {a ? (
        <section aria-label="Résultats de l’analyse du texte" className="flex flex-col gap-4">
          <p className="text-secondary text-fg-muted">
            Signaux repérés, sans note ni jugement : à apprécier selon votre public et votre objectif.
          </p>
          <StatGrid
            items={[
              { label: 'Caractères', value: formatNumber(a.characters) },
              { label: 'Mots', value: formatNumber(a.words) },
              { label: 'Phrases', value: formatNumber(a.sentences) },
              { label: 'Mots par phrase', value: formatNumber(a.averageWordsPerSentence) },
              { label: 'Phrases longues', value: formatNumber(a.longSentences), hint: 'Plus de 25 mots.' },
              { label: 'Émojis', value: formatNumber(a.emojis) },
              { label: 'Lettres en capitales', value: formatWithUnit(a.uppercaseRatio, 'percent') },
              {
                label: 'Mots-clés présents',
                value: formatWithUnit(a.keywordCoverage, 'percent'),
                hint: a.keywordCoverage === null ? 'Aucun mot-clé fourni.' : 'Mots-clés trouvés parmi ceux fournis.',
              },
            ]}
          />
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <TokenList label="Appels à l’action" items={a.callsToAction.map((c) => `${c.phrase} (${CTA_LABELS[c.category]})`)} />
            <TokenList label="Hashtags" items={a.hashtags.map((h) => `#${h}`)} />
            <TokenList label="Mentions" items={a.mentions.map((m) => `@${m}`)} />
            <TokenList label="Liens" items={a.urls} />
            <TokenList label="Contacts (e-mails, téléphones)" items={[...a.emails, ...a.phones]} />
            <TokenList label="Prix et remises" items={[...a.prices, ...a.discounts]} />
            <TokenList label="Horaires" items={[...a.hours, ...phrases(a.openingHours)]} />
            <TokenList label="Paiement et livraison" items={phrases(a.paymentDelivery)} />
            <TokenList label="Localisation" items={phrases(a.location)} />
            <TokenList label="Mots-clés trouvés" items={phrases(a.keywords.filter((k) => k.occurrences > 0))} />
          </div>
        </section>
      ) : null}
    </div>
  );
}
