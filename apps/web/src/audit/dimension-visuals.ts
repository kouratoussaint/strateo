import { CalendarClock, FileText, Heart, MessageCircle, Palette, Search, ShoppingBag, UserRound, type LucideIcon } from 'lucide-react';
import type { Tone } from '../components/visual';

/** Icône et ton de chaque dimension du référentiel (ADR-0055) ; décoratifs, le libellé est toujours écrit. */
export const DIMENSION_VISUALS: Readonly<Record<string, { icon: LucideIcon; tone: Tone }>> = {
  profile: { icon: UserRound, tone: 'violet' },
  visual: { icon: Palette, tone: 'pink' },
  content: { icon: FileText, tone: 'blue' },
  engagement: { icon: Heart, tone: 'red' },
  regularity: { icon: CalendarClock, tone: 'yellow' },
  commerce: { icon: ShoppingBag, tone: 'mint' },
  seo: { icon: Search, tone: 'blue' },
  service: { icon: MessageCircle, tone: 'mint' },
};

export const dimensionVisual = (id: string | null | undefined) => DIMENSION_VISUALS[id ?? ''] ?? { icon: FileText, tone: 'violet' as Tone };
