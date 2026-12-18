import React, { useMemo, useState } from 'react';
import { CheckCircle2, ClipboardEdit, Save, Trash2 } from 'lucide-react';
import type { Language, Student } from '../types';
import type { Translations } from '../i18n/translations';
import { compareStudentsBySurname } from '../utils/studentSort';
import { getScoreBadgeClasses } from '../utils/scoreStyles';

export interface ManualGradeSubmissionItem {
  studentId: string;
  score: number;
  note: string;
}

interface ManualGradeEntryPanelProps {
  groupStudents: Student[];
  lang: Language;
  t: Translations;
  onSaveManualGrades: (items: ManualGradeSubmissionItem[]) => boolean;
}

function parseScoreInput(raw: string): number | null {
  const cleaned = raw.trim().replace(',', '.');
  if (!cleaned) return null;
  const num = Number(cleaned);
  if (!Number.isFinite(num) || num < 0 || num > 10) return null;
  return Number(num.toFixed(1));
}

export const ManualGradeEntryPanel: React.FC<ManualGradeEntryPanelProps> = ({
  groupStudents,
  lang,
  t,
  onSaveManualGrades,
}) => {
  const [scoresByStudent, setScoresByStudent] = useState<Record<string, string>>({});
  const [notesByStudent, setNotesByStudent] = useState<Record<string, string>>({});

  const sortedStudents = useMemo(
    () => [...groupStudents].sort((a, b) => compareStudentsBySurname(a, b, lang)),
    [groupStudents, lang]
  );

  const validEntries = useMemo(() => {
    const list: ManualGradeSubmissionItem[] = [];
    for (const st of sortedStudents) {
      const parsed = parseScoreInput(scoresByStudent[st.id] || '');
      if (parsed !== null) {
        list.push({
          studentId: st.id,
          score: parsed,
          note: (notesByStudent[st.id] || '').trim(),
        });
      }
    }
    return list;
  }, [sortedStudents, scoresByStudent, notesByStudent]);

  const classAvg = useMemo(() => {
    if (validEntries.length === 0) return null;
    const sum = validEntries.reduce((acc, item) => acc + item.score, 0);
    return Number((sum / validEntries.length).toFixed(1));
  }, [validEntries]);

  const handleSaveAll = () => {
    if (validEntries.length === 0) return;
    const saved = onSaveManualGrades(validEntries);
    if (saved) {
      setScoresByStudent({});
      setNotesByStudent({});
    }
  };

  const handleClear = () => {
    setScoresByStudent({});
    setNotesByStudent({});
  };

  return (
    <div className="space-y-4">
      {/* Top Status & Save Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[#111A21] px-4 py-3.5 text-white">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#00D09C] text-[#0B1F1A]">
            <ClipboardEdit className="h-4 w-4" />
          </span>
          <div>
            <div className="flex items-center gap-2">
              <h4 className="text-xs sm:text-sm font-extrabold text-white">
                {t.subjects.evalModes.manualTitle}
              </h4>
              <span className="rounded-full bg-[#00D09C]/20 px-2 py-0.5 text-[10px] font-extrabold text-[#00D09C]">
                {t.subjects.evalModes.manualBadge}
              </span>
            </div>
            <p className="text-[11px] text-slate-300 mt-0.5">
              {validEntries.length > 0
                ? `${validEntries.length} / ${sortedStudents.length}${
                    classAvg !== null ? ` · ⌀ ${classAvg.toFixed(1)}/10` : ''
                  }`
                : t.subjects.evalModes.manualEmptyHint}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {validEntries.length > 0 && (
            <button
              type="button"
              onClick={handleClear}
              className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-[#18222B] px-3 py-1.5 text-[11px] font-bold text-slate-300 hover:bg-white/10 hover:text-white transition"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          )}
          <button
            type="button"
            disabled={validEntries.length === 0}
            onClick={handleSaveAll}
            className="inline-flex items-center gap-1.5 rounded-full bg-[#00D09C] px-4 py-2 text-xs font-extrabold text-[#0B1F1A] shadow-sm hover:bg-[#00B588] transition disabled:cursor-not-allowed disabled:opacity-45"
          >
            <Save className="h-3.5 w-3.5" />
            <span>{t.subjects.evalModes.manualSaveAllBtn(validEntries.length)}</span>
          </button>
        </div>
      </div>

      {/* Responsive Alphabetical Student Roster Table */}
      <div className="space-y-1.5">
        <div className="hidden sm:grid sm:grid-cols-12 items-center gap-3 px-4 py-1.5 text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
          <div className="col-span-5">{t.students.columns.student}</div>
          <div className="col-span-2 text-center">{t.subjects.evalModes.gradedScanScoreCol} (0–10)</div>
          <div className="col-span-5">{t.subjects.evalModes.manualNotePlaceholder}</div>
        </div>

        {sortedStudents.map((student, index) => {
          const rawScore = scoresByStudent[student.id] ?? '';
          const parsedScore = parseScoreInput(rawScore);
          const isInvalid = rawScore.trim() !== '' && parsedScore === null;

          return (
            <div
              key={student.id}
              className={`rounded-2xl border px-3.5 py-2.5 sm:grid sm:grid-cols-12 sm:items-center gap-2.5 transition ${
                parsedScore !== null
                  ? 'border-[#00D09C]/40 bg-white shadow-2xs'
                  : isInvalid
                    ? 'border-[#E55353]/50 bg-[#E55353]/5'
                    : 'border-transparent bg-[#F2F4F7]'
              }`}
            >
              <div className="sm:col-span-5 flex items-center gap-2.5 min-w-0 mb-2 sm:mb-0">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#111A21] font-mono text-[10px] font-extrabold text-[#00D09C] tabular-nums">
                  {index + 1}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-extrabold text-[#111A21]">
                    {student.fullName}
                  </p>
                  <p className="text-[10px] font-mono text-slate-400">{student.code}</p>
                </div>
                {parsedScore !== null && (
                  <span
                    className={`sm:hidden rounded-full border px-2 py-0.5 text-[11px] font-extrabold tabular-nums ${getScoreBadgeClasses(
                      parsedScore
                    )}`}
                  >
                    {parsedScore.toFixed(1)}
                  </span>
                )}
              </div>

              <div className="sm:col-span-2 flex items-center gap-2 mb-2 sm:mb-0">
                <input
                  type="number"
                  inputMode="decimal"
                  min={0}
                  max={10}
                  step={0.1}
                  value={rawScore}
                  onChange={(e) =>
                    setScoresByStudent((prev) => ({
                      ...prev,
                      [student.id]: e.target.value,
                    }))
                  }
                  placeholder={t.subjects.evalModes.manualScorePlaceholder}
                  className={`w-full rounded-xl border px-3 py-2 text-center text-sm font-extrabold tabular-nums focus:outline-none focus:ring-2 ${
                    isInvalid
                      ? 'border-[#E55353] bg-white text-[#C93B3B] focus:ring-[#E55353]/25'
                      : parsedScore !== null
                        ? 'border-[#00D09C] bg-[#00D09C]/10 text-[#0B1F1A] focus:ring-[#00D09C]/25'
                        : 'border-slate-200 bg-white text-[#111A21] focus:border-[#00D09C] focus:ring-[#00D09C]/25'
                  }`}
                />
              </div>

              <div className="sm:col-span-5 flex items-center gap-2">
                <input
                  type="text"
                  value={notesByStudent[student.id] ?? ''}
                  onChange={(e) =>
                    setNotesByStudent((prev) => ({
                      ...prev,
                      [student.id]: e.target.value,
                    }))
                  }
                  placeholder={t.subjects.evalModes.manualNotePlaceholder}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-[#111A21] placeholder:text-slate-400 focus:border-[#00D09C] focus:outline-none focus:ring-2 focus:ring-[#00D09C]/20"
                />
                {parsedScore !== null && (
                  <CheckCircle2 className="hidden sm:block h-4 w-4 shrink-0 text-[#00A87E]" />
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Bottom Sticky-like Save CTA */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
        <span className="text-xs font-semibold text-slate-500 tabular-nums">
          {validEntries.length} / {sortedStudents.length}
        </span>
        <button
          type="button"
          disabled={validEntries.length === 0}
          onClick={handleSaveAll}
          className="inline-flex items-center gap-2 rounded-full bg-[#00D09C] px-6 py-2.5 text-xs font-extrabold text-[#0B1F1A] shadow-sm shadow-[#00D09C]/25 hover:bg-[#00B588] transition disabled:cursor-not-allowed disabled:opacity-45"
        >
          <Save className="h-4 w-4" />
          <span>{t.subjects.evalModes.manualSaveAllBtn(validEntries.length)}</span>
        </button>
      </div>
    </div>
  );
};
