import React from 'react';
import {
  Users,
  ClipboardList,
  Sparkles,
  History,
  BarChart3,
  Settings,
  BookOpenCheck,
  BookOpen,
  Languages,
  Leaf,
  Calculator,
  X,
} from 'lucide-react';
import type { Language, NavTab, SubjectId } from '../types';
import type { Translations } from '../i18n/translations';
import { SECTION_THEMES } from '../utils/sectionThemes';

interface SidebarProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  activeSubjectFilter: SubjectId | 'all';
  allowedSubjects: SubjectId[];
  onChangeSubjectFilter: (subject: SubjectId | 'all') => void;
  language: Language;
  onChangeLanguage: (lang: Language) => void;
  onOpenSettings: () => void;
  studentCount: number;
  testSessionCount: number;
  t: Translations;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  activeTab,
  onSelectTab,
  activeSubjectFilter,
  allowedSubjects,
  onChangeSubjectFilter,
  language,
  onChangeLanguage,
  onOpenSettings,
  studentCount,
  testSessionCount,
  t,
  mobileOpen,
  onCloseMobile,
}) => {
  const subjectEntries: Array<{
    id: SubjectId;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = (
    [
      { id: 'euskera' as const, label: t.subjects.euskeraShort, icon: Languages },
      { id: 'castellano' as const, label: t.subjects.castellanoShort, icon: BookOpen },
      { id: 'ingurune' as const, label: t.subjects.inguruneShort, icon: Leaf },
      { id: 'matematika' as const, label: t.subjects.matematikaShort, icon: Calculator },
    ] as const
  ).filter((entry) => allowedSubjects.includes(entry.id));
  const navItems: Array<{
    id: NavTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: string | number;
  }> = [
    {
      id: 'students',
      label: t.nav.students,
      icon: Users,
      badge: studentCount > 0 ? studentCount : undefined,
    },
    {
      id: 'rubrics',
      label: t.nav.rubrics,
      icon: ClipboardList,
    },
    {
      id: 'evaluate',
      label: t.nav.evaluate,
      icon: Sparkles,
    },
    {
      id: 'history',
      label: t.nav.history,
      icon: History,
      badge: testSessionCount > 0 ? testSessionCount : undefined,
    },
    {
      id: 'reports',
      label: t.nav.reports,
      icon: BarChart3,
    },
  ];

  const content = (
    <div className="flex h-full flex-col bg-[#111A21] text-white border-r border-white/[0.06]">
      {/* Clean Minimal Brand Header */}
      <div className="flex items-center justify-between px-5 py-5 border-b border-white/[0.07]">
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#00D09C] text-[#0B1F1A] shadow-sm shadow-[#00D09C]/20">
            <BookOpenCheck className="h-5 w-5 stroke-[2.2]" />
          </div>
          <div className="min-w-0">
            <span className="block truncate text-base font-extrabold tracking-tight text-white">
              LH6
            </span>
            <span className="block truncate text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              Ebaluatzailea
            </span>
          </div>
        </div>
        <button
          type="button"
          onClick={onCloseMobile}
          className="md:hidden flex h-9 w-9 items-center justify-center rounded-full bg-[#18222B] text-slate-300 hover:bg-white/10 hover:text-white transition"
          aria-label="Close sidebar"
        >
          <X className="h-4.5 w-4.5" />
        </button>
      </div>

      {/* Bilingual Language Switcher */}
      <div className="px-4 pt-4 pb-2">
        <div className="flex items-center justify-between rounded-full bg-[#18222B] p-1 border border-white/[0.06]">
          <button
            type="button"
            onClick={() => onChangeLanguage('eu')}
            className={`flex-1 min-h-[36px] md:min-h-[30px] rounded-full py-1 text-xs font-bold transition-all ${
              language === 'eu'
                ? 'bg-[#00D09C] text-[#0B1F1A] shadow-xs'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            Euskara
          </button>
          <button
            type="button"
            onClick={() => onChangeLanguage('es')}
            className={`flex-1 min-h-[36px] md:min-h-[30px] rounded-full py-1 text-xs font-bold transition-all ${
              language === 'es'
                ? 'bg-[#00D09C] text-[#0B1F1A] shadow-xs'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            Castellano
          </button>
        </div>
      </div>

      {/* Minimalist High-Contrast Navigation */}
      <div className="flex-1 overflow-y-auto px-3 py-3 space-y-5">
        <nav className="space-y-1.5">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            const theme = SECTION_THEMES[item.id];
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onSelectTab(item.id);
                  onCloseMobile();
                }}
                className={`group flex w-full min-h-[46px] md:min-h-0 items-center gap-3 rounded-2xl px-3 py-2.5 text-left text-sm font-semibold transition-all duration-200 ${
                  isActive
                    ? theme.sidebarActive
                    : 'text-slate-400 hover:bg-[#18222B]/80 hover:text-white'
                }`}
              >
                <span
                  className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl transition-colors ${
                    isActive
                      ? theme.sidebarIconActive
                      : 'bg-[#18222B] text-slate-400 group-hover:bg-white/10 group-hover:text-white'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                </span>
                <span className="flex-1 truncate">{item.label}</span>
                {item.badge !== undefined ? (
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold tabular-nums ${
                      isActive ? theme.sidebarBadgeActive : 'bg-white/[0.07] text-slate-300'
                    }`}
                  >
                    {item.badge}
                  </span>
                ) : (
                  <span
                    className={`h-1.5 w-1.5 rounded-full transition-opacity ${
                      isActive
                        ? 'bg-[#00D09C] opacity-100'
                        : 'bg-slate-600 opacity-0 group-hover:opacity-60'
                    }`}
                  />
                )}
              </button>
            );
          })}
        </nav>

        {/* Subject Selector (Euskara, Gaztelania, Ingurune, Matematika — filtered by teacher permissions) */}
        {subjectEntries.length > 0 && (
          <div className="border-t border-white/[0.07] pt-4 px-1 space-y-2">
            <div className="flex items-center justify-between px-2">
              <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
                {t.subjects.sidebarTitle}
              </span>
              {activeSubjectFilter !== 'all' && (
                <button
                  type="button"
                  onClick={() => {
                    onChangeSubjectFilter('all');
                    onCloseMobile();
                  }}
                  className="text-[10px] font-bold text-[#00D09C] hover:underline"
                >
                  {t.subjects.sidebarAll}
                </button>
              )}
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              {subjectEntries.map((subj) => {
                const Icon = subj.icon;
                const selected = activeSubjectFilter === subj.id;
                return (
                  <button
                    key={subj.id}
                    type="button"
                    onClick={() => {
                      onChangeSubjectFilter(selected ? 'all' : subj.id);
                      onCloseMobile();
                    }}
                    className={`flex items-center gap-2 rounded-xl px-2.5 py-2 text-left text-xs font-bold transition-all ${
                      selected
                        ? 'bg-[#00D09C] text-[#0B1F1A] shadow-sm shadow-[#00D09C]/25'
                        : 'bg-[#18222B] text-slate-300 hover:bg-[#22303C] hover:text-white'
                    }`}
                  >
                    <Icon
                      className={`h-3.5 w-3.5 shrink-0 ${
                        selected ? 'text-[#0B1F1A]' : 'text-[#00D09C]'
                      }`}
                    />
                    <span className="truncate">{subj.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Dark Settings Footer */}
      <div className="border-t border-white/[0.07] p-3.5">
        <button
          type="button"
          onClick={() => {
            onOpenSettings();
            onCloseMobile();
          }}
          className="flex w-full min-h-[44px] md:min-h-0 items-center justify-center gap-2 rounded-full border border-white/10 bg-[#18222B] px-4 py-2.5 text-xs font-bold text-white transition hover:border-[#00D09C]/40 hover:bg-[#22303C]"
        >
          <Settings className="h-4 w-4 shrink-0 text-[#00D09C]" />
          <span className="truncate">{t.sidebar.settings}</span>
        </button>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop & tablet (>= 768px) fixed charcoal sidebar */}
      <aside className="no-print hidden md:block md:w-64 md:shrink-0 h-screen sticky top-0">
        {content}
      </aside>

      {/* Mobile (< 768px) slide-over drawer */}
      {mobileOpen && (
        <div className="no-print fixed inset-0 z-50 flex md:hidden">
          <div
            className="fixed inset-0 bg-[#111A21]/65 backdrop-blur-xs"
            onClick={onCloseMobile}
          />
          <div className="relative z-10 w-72 max-w-[85vw] h-full shadow-2xl">{content}</div>
        </div>
      )}

      {/* Mobile (< 768px) Minimalist Bottom Navigation Bar */}
      <nav
        aria-label={t.sidebar.navigation}
        className="no-print md:hidden fixed bottom-0 inset-x-0 z-40 border-t border-[#111A21]/[0.08] bg-white/95 backdrop-blur-md shadow-[0_-6px_24px_rgba(17,26,33,0.06)] pb-[env(safe-area-inset-bottom)]"
      >
        <div className="grid grid-cols-5 items-center px-1.5 py-1.5">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className="flex flex-col items-center justify-center gap-0.5 py-1 px-1 min-w-0 transition"
              >
                <span
                  className={`flex h-8 w-11 items-center justify-center rounded-full transition-all ${
                    isActive
                      ? 'bg-[#111A21] text-[#00D09C] shadow-xs'
                      : 'text-slate-400 hover:text-[#111A21]'
                  }`}
                >
                  <Icon className="h-4.5 w-4.5" />
                </span>
                <span
                  className={`max-w-full truncate text-[10px] leading-tight ${
                    isActive ? 'font-extrabold text-[#111A21]' : 'font-medium text-slate-400'
                  }`}
                >
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </>
  );
};
