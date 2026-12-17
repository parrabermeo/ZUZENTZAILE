import type { NavTab } from '../types';

export interface SectionTheme {
  id: NavTab;
  dot: string;
  sidebarActive: string;
  sidebarIconActive: string;
  sidebarBadgeActive: string;
  headerPill: string;
  cardTopBorder: string;
  accentText: string;
}

const UNIFIED_DARK_MINT_THEME = {
  dot: 'bg-[#00D09C]',
  sidebarActive: 'bg-[#18222B] text-white shadow-sm ring-1 ring-white/10',
  sidebarIconActive: 'bg-[#00D09C] text-[#0B1F1A] shadow-xs',
  sidebarBadgeActive: 'bg-[#00D09C]/20 text-[#00D09C]',
  headerPill: 'bg-[#00D09C]/15 text-[#008663] border-[#00D09C]/30',
  cardTopBorder: '',
  accentText: 'text-[#00A87E]',
} as const;

export const SECTION_THEMES: Record<NavTab, SectionTheme> = {
  students: { id: 'students', ...UNIFIED_DARK_MINT_THEME },
  rubrics: { id: 'rubrics', ...UNIFIED_DARK_MINT_THEME },
  evaluate: { id: 'evaluate', ...UNIFIED_DARK_MINT_THEME },
  history: { id: 'history', ...UNIFIED_DARK_MINT_THEME },
  reports: { id: 'reports', ...UNIFIED_DARK_MINT_THEME },
};
