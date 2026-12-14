import { daysBetween } from '../../lib/format';

/* Job stages for made-to-order work, the same as the website (web/jobs.tsx). Named for a print shop but they
   fit any order that is produced, then handed over. */
export const STAGES = ['received', 'designing', 'printing', 'ready', 'delivered'] as const;
export type Stage = typeof STAGES[number] | 'cancelled';

export const stageLabel: Record<Stage, [string, string]> = {
  received: ['Received', 'प्राप्त'], designing: ['Designing', 'डिजाइन'], printing: ['In production', 'उत्पादनमा'],
  ready: ['Ready for pickup', 'लैजान तयार'], delivered: ['Delivered', 'हस्तान्तरण'], cancelled: ['Cancelled', 'रद्द'],
};

export function nextStage(stage: Stage): Stage | null {
  const at = STAGES.indexOf(stage as typeof STAGES[number]);
  return at >= 0 && at < STAGES.length - 1 ? STAGES[at + 1] : null;
}

/* "3 days late", "Due today", "Due in 2 days". */
export function dueText(t: (en: string, ne: string) => string, date: string | null | undefined, today: string) {
  if (!date) return null;
  const days = daysBetween(today, date);
  if (days < 0) return { text: t(`${-days} day${days === -1 ? '' : 's'} late`, `${-days} दिन ढिला`), late: true };
  if (days === 0) return { text: t('Due today', 'आज दिनुपर्ने'), late: false };
  return { text: t(`Due in ${days} day${days === 1 ? '' : 's'}`, `${days} दिनमा`), late: false };
}
