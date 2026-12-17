/**
 * Semantic classroom score badge styling (0-10 scale) — High-contrast minimalist palette:
 *  - 8.0 – 10.0 : Vibrant Mint (#00A87E)
 *  - 6.5 –  7.9 : Deep Mint-Charcoal
 *  - 5.0 –  6.4 : Soft Amber
 *  - < 5.0      : Clean Coral (#E55353)
 */
export function getScoreBadgeClasses(score: number | null | undefined): string {
  if (score === null || score === undefined) {
    return 'bg-[#F2F4F7] text-slate-400 border-transparent';
  }
  if (score >= 8) {
    return 'bg-[#00D09C]/16 text-[#008663] border-[#00D09C]/35';
  }
  if (score >= 6.5) {
    return 'bg-[#00A87E]/10 text-[#0B5A46] border-[#00A87E]/25';
  }
  if (score >= 5) {
    return 'bg-amber-50 text-amber-800 border-amber-200/80';
  }
  return 'bg-[#E55353]/12 text-[#C93B3B] border-[#E55353]/25';
}

export const RUBRIC_LEVEL_BADGE_CLASSES: Record<1 | 2 | 3 | 4, string> = {
  1: 'bg-[#E55353]/12 text-[#C93B3B] border-[#E55353]/25',
  2: 'bg-amber-50 text-amber-800 border-amber-200/80',
  3: 'bg-[#111A21]/[0.07] text-[#111A21] border-[#111A21]/15',
  4: 'bg-[#00D09C]/16 text-[#008663] border-[#00D09C]/35',
};
