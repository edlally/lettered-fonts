import type { ComponentType } from 'react';
import type { RingId } from '@/lib/rings/registry';
import { LetteredPanel, LetteredPartCard } from '@/components/rings/lettered/LetteredPanel';
import type { PanelProps, PartCardProps } from './types';

/** Each ring type's options panel, and the card shown when a part of the ring is clicked in 3D. */
export const PANELS: Record<RingId, { Panel: ComponentType<PanelProps>; PartCard: ComponentType<PartCardProps> }> = {
  lettered: { Panel: LetteredPanel, PartCard: LetteredPartCard },
};

/** Which panel section a part maps to (phones scroll the sheet there instead of showing the card). */
export const PART_SECTION: Record<string, string> = { letters: 'word', band: 'proportions', conn: 'supports', bar: 'supports' };
