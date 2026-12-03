import { ClipboardCheck, FileDown, Lightbulb } from 'lucide-react';
import { IconTile } from '../../components/visual';
import { IllustrationGrowth } from '../../components/visual/illustrations';

const POINTS = [
  { icon: ClipboardCheck, tone: 'mint', text: 'Un audit de vos réseaux à partir de vos propres données' },
  { icon: Lightbulb, tone: 'yellow', text: 'Des priorités expliquées, chacune justifiée par ce qui a été observé' },
  { icon: FileDown, tone: 'blue', text: 'Un rapport PDF et un plan d’action à partager' },
] as const;

/** Panneau de marque des écrans d'accès (grand écran) : promesse, illustration originale, ce que fait Stratéo. */
export function BrandPanel() {
  return (
    <div className="st-hero relative hidden overflow-hidden rounded-[28px] p-10 lg:flex lg:flex-col lg:justify-between">
      <div className="flex items-center gap-3">
        <img src="/brand/symbole.svg" alt="" width={36} height={42} className="h-10 w-auto" />
        <span className="text-h3 font-semibold">Stratéo</span>
      </div>
      <div className="flex flex-col gap-6">
        <p className="text-[2.25rem] leading-tight font-bold">Votre stratégie digitale, intelligemment.</p>
        <IllustrationGrowth className="max-w-[380px]" />
        <ul className="flex flex-col gap-3">
          {POINTS.map((p) => (
            <li key={p.text} className="flex items-center gap-3 text-white/90">
              <IconTile icon={p.icon} tone={p.tone} size="sm" />
              {p.text}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
