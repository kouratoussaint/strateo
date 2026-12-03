import { IconTile } from '../components/visual';
import { Calculator, Image, Palette, ScanText, Wrench } from 'lucide-react';
import { useState } from 'react';
import { TabPanel, Tabs, type TabDef } from '../components/tabs';
import { CalculatorTool } from '../features/tools/CalculatorTool';
import { PaletteTool } from '../features/tools/PaletteTool';
import { TextTool } from '../features/tools/TextTool';
import { VisualTool } from '../features/tools/VisualTool';
import { usePageTitle } from '../hooks/usePageTitle';

type ToolId = 'texte' | 'visuel' | 'palette' | 'calculateur';

const TOOLS: readonly TabDef<ToolId>[] = [
  { id: 'texte', label: 'Texte', icon: ScanText },
  { id: 'visuel', label: 'Visuel', icon: Image },
  { id: 'palette', label: 'Palette', icon: Palette },
  { id: 'calculateur', label: 'Calculateur', icon: Calculator },
];

/** Outils (01-produit : visuel, texte, palette, calculateur) : analyses faites sur l'appareil, rien n'est enregistré. */
export function ToolsPage() {
  usePageTitle('Outils');
  const [selected, setSelected] = useState<ToolId>('texte');
  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h1 className="flex items-center gap-3 text-h1 font-bold text-fg">
          <IconTile icon={Wrench} tone="mint" size="lg" />
          Outils
        </h1>
        <p className="text-fg-muted">Analyses rapides faites sur cet appareil, avec les mêmes moteurs que les audits. Rien n’est envoyé ni enregistré.</p>
      </div>
      <Tabs tabs={TOOLS} selected={selected} onSelect={setSelected} prefix="outils" label="Outils" />
      <TabPanel prefix="outils" id="texte" selected={selected} title="Analyse d’un texte" description="Légende, bio ou description : appels à l’action, contacts, hashtags, mots-clés.">
        <TextTool />
      </TabPanel>
      <TabPanel prefix="outils" id="visuel" selected={selected} title="Analyse d’une image" description="Dimensions, formats des plateformes, luminosité, netteté, palette et couleurs de marque.">
        <VisualTool />
      </TabPanel>
      <TabPanel prefix="outils" id="palette" selected={selected} title="Contraste des couleurs" description="Lisibilité d’un texte sur un fond (WCAG) et contrastes d’une palette de marque.">
        <PaletteTool />
      </TabPanel>
      <TabPanel prefix="outils" id="calculateur" selected={selected} title="Calculateur" description="Taux d’engagement et évolutions, avec les formules des audits.">
        <CalculatorTool />
      </TabPanel>
    </div>
  );
}
