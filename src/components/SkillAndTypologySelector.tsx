import React from 'react';
import {
  BookOpen,
  PenTool,
  Image,
  FileSpreadsheet,
  Scale,
  ListOrdered,
  Mail,
  Newspaper,
  CheckCircle2,
} from 'lucide-react';
import type { Language, SkillMode, TextTypologyId } from '../types';
import type { Translations } from '../i18n/translations';
import { TEXT_TYPOLOGIES, type TextTypologyMeta } from '../data/defaultRubrics';

interface SkillAndTypologySelectorProps {
  skill: SkillMode;
  typology: TextTypologyId;
  onChangeSkill: (skill: SkillMode) => void;
  onChangeTypology: (typology: TextTypologyId) => void;
  lang: Language;
  t: Translations;
  compact?: boolean;
}

const TYPOLOGY_ICONS: Record<
  TextTypologyMeta['iconName'],
  React.ComponentType<{ className?: string }>
> = {
  'book-open': BookOpen,
  image: Image,
  'file-spreadsheet': FileSpreadsheet,
  scale: Scale,
  'list-ordered': ListOrdered,
  mail: Mail,
  newspaper: Newspaper,
};

export const SkillAndTypologySelector: React.FC<SkillAndTypologySelectorProps> = ({
  skill,
  typology,
  onChangeSkill,
  onChangeTypology,
  lang,
  t,
  compact = false,
}) => {
  return (
    <div className="space-y-5">
      {/* 1. Large Visual Modality Selector */}
      <div>
        <p className="text-xs font-extrabold uppercase tracking-wider text-slate-500 mb-2.5">
          {t.rubrics.modalityLabel}
        </p>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {/* Comprensión Escrita (Irakurmenaren Ulermena) */}
          <button
            type="button"
            onClick={() => onChangeSkill('reading')}
            className={`group relative flex items-start gap-4 rounded-3xl border p-5 text-left transition-all ${
              skill === 'reading'
                ? 'border-[#111A21] bg-[#111A21] text-white shadow-md shadow-[#111A21]/10'
                : 'border-[#111A21]/[0.06] bg-white hover:bg-[#F2F4F7]'
            }`}
          >
            <div
              className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl transition-all ${
                skill === 'reading'
                  ? 'bg-[#00D09C] text-[#0B1F1A]'
                  : 'bg-[#F2F4F7] text-[#111A21] group-hover:bg-white'
              }`}
            >
              <BookOpen className="h-5.5 w-5.5" />
            </div>
            <div className="min-w-0 flex-1 pr-6">
              <h3 className={`text-base font-extrabold ${skill === 'reading' ? 'text-white' : 'text-[#111A21]'}`}>
                {t.rubrics.readingCardTitle}
              </h3>
              <p className={`mt-1 text-xs leading-relaxed ${skill === 'reading' ? 'text-slate-300' : 'text-slate-500'}`}>
                {t.rubrics.readingCardSub}
              </p>
            </div>
            {skill === 'reading' && (
              <CheckCircle2 className="absolute right-4 top-4 h-5 w-5 text-[#00D09C]" />
            )}
          </button>

          {/* Expresión Escrita (Idazmena) */}
          <button
            type="button"
            onClick={() => onChangeSkill('writing')}
            className={`group relative flex items-start gap-4 rounded-3xl border p-5 text-left transition-all ${
              skill === 'writing'
                ? 'border-[#00D09C] bg-[#00D09C] text-[#0B1F1A] shadow-md shadow-[#00D09C]/20'
                : 'border-[#111A21]/[0.06] bg-white hover:bg-[#F2F4F7]'
            }`}
          >
            <div
              className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl transition-all ${
                skill === 'writing'
                  ? 'bg-[#111A21] text-[#00D09C]'
                  : 'bg-[#00D09C]/15 text-[#008663]'
              }`}
            >
              <PenTool className="h-5.5 w-5.5" />
            </div>
            <div className="min-w-0 flex-1 pr-6">
              <h3 className="text-base font-extrabold text-[#111A21]">
                {t.rubrics.writingCardTitle}
              </h3>
              <p className={`mt-1 text-xs leading-relaxed ${skill === 'writing' ? 'text-[#0B1F1A]/80' : 'text-slate-500'}`}>
                {t.rubrics.writingCardSub}
              </p>
            </div>
            {skill === 'writing' && (
              <CheckCircle2 className="absolute right-4 top-4 h-5 w-5 text-[#111A21]" />
            )}
          </button>
        </div>
      </div>

      {/* 2. Sub-selector de Tipología Textual (visible when Expresión Escrita is active) */}
      {skill === 'writing' && (
        <div className="rounded-3xl bg-white p-4 sm:p-5 shadow-[0_2px_14px_rgba(17,26,33,0.05)] border border-[#111A21]/[0.05]">
          <p className="text-xs font-extrabold uppercase tracking-wider text-slate-500 mb-3">
            {t.rubrics.typologyLabel}
          </p>
          <div
            className={`grid gap-2.5 ${
              compact
                ? 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-4'
                : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-4'
            }`}
          >
            {TEXT_TYPOLOGIES.map((item) => {
              const Icon = TYPOLOGY_ICONS[item.iconName];
              const active = typology === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onChangeTypology(item.id)}
                  className={`group relative flex items-start gap-3 rounded-2xl border p-3.5 text-left transition-all ${
                    active
                      ? 'border-[#111A21] bg-[#111A21] text-white shadow-xs'
                      : 'border-transparent bg-[#F2F4F7] hover:bg-white hover:border-[#00D09C]/40'
                  }`}
                >
                  <div
                    className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl transition-all ${
                      active
                        ? 'bg-[#00D09C] text-[#0B1F1A]'
                        : 'bg-white text-[#111A21] shadow-2xs'
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p
                      className={`text-xs font-extrabold leading-snug ${
                        active ? 'text-white' : 'text-[#111A21]'
                      }`}
                    >
                      {item.title[lang]}
                    </p>
                    <p className={`mt-0.5 text-[11px] leading-snug line-clamp-2 ${active ? 'text-slate-300' : 'text-slate-500'}`}>
                      {item.subtitle[lang]}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
