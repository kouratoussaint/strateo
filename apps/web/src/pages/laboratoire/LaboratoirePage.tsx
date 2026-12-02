import type { EvidenceSource } from '@strateo/score-engine';
import { ChartNoAxesColumn, FlaskConical, Gauge, Image as ImageIcon, Lightbulb, Type } from 'lucide-react';
import { useCallback, useMemo, useState } from 'react';
import { Alert } from '../../components/ui';
import { buildCriteria, type CriteriaEntries, type CriterionEntry } from '../../lab/criteria';
import type { ImageDecoder } from '../../lab/decode-image';
import { applyDerived, type DerivedFact, type FactEntries, type FactEntry } from '../../lab/facts';
import { FRAMEWORK, PLATFORMS, SECTORS } from '../../lab/referentiel';
import { SelectField } from './controls';
import { ImageLab } from './ImageLab';
import { RecommendationLab } from './RecommendationLab';
import { ScoreLab } from './ScoreLab';
import { StatsLab } from './StatsLab';
import { TabPanel, Tabs, type TabDef } from '../../components/tabs';
import { TextLab } from './TextLab';

type TabId = 'texte' | 'image' | 'statistiques' | 'score' | 'recommandations';

const TABS: readonly TabDef<TabId>[] = [
  { id: 'texte', label: 'Texte', icon: Type },
  { id: 'image', label: 'Image', icon: ImageIcon },
  { id: 'statistiques', label: 'Statistiques', icon: ChartNoAxesColumn },
  { id: 'score', label: 'Score', icon: Gauge },
  { id: 'recommandations', label: 'Recommandations', icon: Lightbulb },
];

const PREFIX = 'labo';
type DerivedOrigin = DerivedFact['origin'];

/**
 * Laboratoire des moteurs (outil interne, ADR-0015) : essayer le Core sur ses propres données.
 * Tout est calculé dans le navigateur ; rien n'est envoyé ni enregistré.
 */
export function LaboratoirePage({ decodeImage }: { decodeImage?: ImageDecoder }) {
  const [tab, setTab] = useState<TabId>('texte');
  const [platform, setPlatform] = useState<string | null>(null);
  const [sector, setSector] = useState<string | null>(null);
  const [criteria, setCriteria] = useState<CriteriaEntries>({});
  const [source, setSource] = useState<EvidenceSource>('manual_entry');
  const [facts, setFacts] = useState<FactEntries>({});
  const [derived, setDerived] = useState<Readonly<Record<DerivedOrigin, readonly DerivedFact[]>>>({
    texte: [],
    image: [],
    statistiques: [],
  });

  const onDerived = useCallback(
    (origin: DerivedOrigin) => (list: DerivedFact[]) => setDerived((d) => ({ ...d, [origin]: list })),
    [],
  );
  const allDerived = useMemo(() => [...derived.texte, ...derived.image, ...derived.statistiques], [derived]);
  const recommendationCriteria = useMemo(
    () => buildCriteria(FRAMEWORK, criteria, source).recommendationCriteria,
    [criteria, source],
  );

  return (
    <main id="contenu" tabIndex={-1} className="mx-auto flex max-w-5xl flex-col gap-6 p-(--st-screen-margin) py-10">
      <header className="flex flex-col gap-3">
        <a href="/" className="text-secondary text-primary-fg underline underline-offset-4">
          ← Retour
        </a>
        <h1 className="flex items-center gap-3 text-h1 font-bold">
          <FlaskConical aria-hidden className="size-8 text-primary-fg" />
          Laboratoire des moteurs
        </h1>
        <p className="text-fg-muted">
          Essayez le moteur Stratéo Core sur vos propres données : texte, images, statistiques, score et recommandations.
        </p>
        <Alert tone="info" title="Outil interne">
          Les calculs se font dans ce navigateur : rien n’est envoyé ni enregistré, et tout est perdu en quittant la page.
          Les résultats ne reflètent que ce que vous saisissez.
        </Alert>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <SelectField
            label="Plateforme"
            value={platform ?? ''}
            onChange={(e) => setPlatform(e.target.value === '' ? null : e.target.value)}
            options={[{ value: '', label: 'Toutes (poids généraux)' }, ...PLATFORMS.map((p) => ({ value: p, label: p }))]}
          />
          <SelectField
            label="Secteur"
            value={sector ?? ''}
            onChange={(e) => setSector(e.target.value === '' ? null : e.target.value)}
            options={[{ value: '', label: 'Non précisé' }, ...SECTORS.map((s) => ({ value: s.id, label: s.label }))]}
          />
        </div>
      </header>

      <div>
        <Tabs tabs={TABS} selected={tab} onSelect={setTab} prefix={PREFIX} label="Moteurs" />
        <TabPanel
          prefix={PREFIX}
          id="texte"
          selected={tab}
          title="Moteur éditorial"
          description="Comptages, hashtags, appels à l’action, prix, signaux de confiance et mots-clés, repérés par un lexique déterministe."
        >
          <TextLab onDerived={onDerived('texte')} />
        </TabPanel>
        <TabPanel
          prefix={PREFIX}
          id="image"
          selected={tab}
          title="Moteur visuel"
          description="Dimensions, formats recommandés, luminance, contraste, netteté, palette et proximité des couleurs de marque."
        >
          <ImageLab onDerived={onDerived('image')} decode={decodeImage} />
        </TabPanel>
        <TabPanel
          prefix={PREFIX}
          id="statistiques"
          selected={tab}
          title="Moteur de statistiques"
          description="Taux, croissance, fréquence et régularité, avec leur définition. Une valeur manquante reste N/D."
        >
          <StatsLab onDerived={onDerived('statistiques')} />
        </TabPanel>
        <TabPanel
          prefix={PREFIX}
          id="score"
          selected={tab}
          title="Stratéo Score"
          description="Notez les critères de votre choix : score, couverture et fiabilité sont calculés comme dans l’application."
        >
          <ScoreLab
            platform={platform}
            entries={criteria}
            onEntryChange={(id: string, entry: CriterionEntry) => setCriteria((c) => ({ ...c, [id]: entry }))}
            onReset={() => setCriteria({})}
            source={source}
            onSourceChange={setSource}
          />
        </TabPanel>
        <TabPanel
          prefix={PREFIX}
          id="recommandations"
          selected={tab}
          title="Moteur de recommandations"
          description="Les 164 règles structurées appliquées aux faits renseignés et aux critères de l’onglet Score."
        >
          <RecommendationLab
            platform={platform}
            sector={sector}
            criteria={recommendationCriteria}
            entries={facts}
            onEntryChange={(key: string, entry: FactEntry) => setFacts((f) => ({ ...f, [key]: entry }))}
            derived={allDerived}
            onApplyDerived={() => setFacts((f) => applyDerived(f, allDerived))}
            onReset={() => setFacts({})}
          />
        </TabPanel>
      </div>
    </main>
  );
}
