import React, { useEffect, useMemo, useState } from 'react';
import {
  X,
  Pencil,
  Save,
  Calendar,
  BookOpen,
  PenTool,
  Users,
  FileText,
  ClipboardList,
  Globe,
  AlertCircle,
} from 'lucide-react';
import type {
  ClassGroup,
  Language,
  ModalityEs,
  Rubric,
  SkillMode,
  SubjectId,
  TextTypologyId,
} from '../types';
import type { Translations } from '../i18n/translations';
import type { GroupedTestSession } from './TestHistoryModule';
import { TEXT_TYPOLOGIES, getBaseRubric } from '../data/defaultRubrics';
import { skillToModalityEs, subjectToLanguage } from '../utils/subjects';
import { getAllowedSubjectsForClass } from '../config/teacherPermissions';

export interface TestSessionUpdatePayload {
  title: string;
  date: string;
  asignatura: SubjectId;
  language: Language;
  groupId: string;
  type: SkillMode;
  modalidad: ModalityEs;
  typology?: TextTypologyId;
  rubricId?: string;
  rubricTitle?: string;
  context?: string;
}

interface EditTestSessionModalProps {
  session: GroupedTestSession | null;
  groups: ClassGroup[];
  savedRubrics: Rubric[];
  teacherEmail?: string | null;
  lang: Language;
  t: Translations;
  onClose: () => void;
  onSave: (session: GroupedTestSession, payload: TestSessionUpdatePayload) => void;
}

export const EditTestSessionModal: React.FC<EditTestSessionModalProps> = ({
  session,
  groups,
  savedRubrics,
  teacherEmail,
  lang,
  t,
  onClose,
  onSave,
}) => {
  const [title, setTitle] = useState('');
  const [date, setDate] = useState('');
  const [asignatura, setAsignatura] = useState<SubjectId>('euskera');
  const [groupId, setGroupId] = useState('');
  const [type, setType] = useState<SkillMode>('reading');
  const [typology, setTypology] = useState<TextTypologyId>('narrative');
  const [rubricId, setRubricId] = useState('base');
  const [context, setContext] = useState('');
  const [validationError, setValidationError] = useState<string | null>(null);

  useEffect(() => {
    if (!session) return;
    setTitle(session.title || '');
    setDate(session.date || '');
    setAsignatura(session.asignatura);
    setGroupId(session.groupId || groups[0]?.id || '');
    setType(session.type);
    setTypology(session.typology || 'narrative');
    setContext(session.context || '');
    setValidationError(null);

    const existingRubric = session.rubricId
      ? savedRubrics.find((r) => r.id === session.rubricId)
      : undefined;
    setRubricId(existingRubric ? existingRubric.id : 'base');
  }, [session, groups, savedRubrics]);

  const activeGroupObj = useMemo(
    () => groups.find((g) => g.id === groupId),
    [groups, groupId]
  );

  const allowedSubjectsForSelectedGroup = useMemo(
    () => getAllowedSubjectsForClass(teacherEmail, activeGroupObj?.name),
    [teacherEmail, activeGroupObj?.name]
  );

  // Auto-sync subject when switching class if the teacher only teaches one subject in that class
  useEffect(() => {
    if (
      allowedSubjectsForSelectedGroup.length === 1 &&
      asignatura !== allowedSubjectsForSelectedGroup[0]
    ) {
      setAsignatura(allowedSubjectsForSelectedGroup[0]);
    }
  }, [allowedSubjectsForSelectedGroup, asignatura]);

  const evalLanguage: Language = subjectToLanguage(asignatura);

  const baseRubric = useMemo(
    () => getBaseRubric(type, evalLanguage, type === 'writing' ? typology : undefined),
    [type, evalLanguage, typology]
  );

  const matchingRubrics = useMemo(
    () =>
      savedRubrics.filter(
        (r) =>
          r.skill === type &&
          r.language === evalLanguage &&
          (type === 'reading' || r.typology === typology)
      ),
    [savedRubrics, type, evalLanguage, typology]
  );

  // If user switches subject/skill/typology and the previously chosen custom rubric no longer matches, reset to base
  useEffect(() => {
    if (rubricId !== 'base' && !matchingRubrics.some((r) => r.id === rubricId)) {
      setRubricId('base');
    }
  }, [rubricId, matchingRubrics]);

  if (!session) return null;

  const selectedRubric: Rubric =
    rubricId !== 'base'
      ? matchingRubrics.find((r) => r.id === rubricId) || baseRubric
      : baseRubric;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = title.trim();
    const cleanDate = date.trim();
    if (!cleanTitle) {
      setValidationError(t.evaluate.titleRequiredError);
      return;
    }
    if (!cleanDate) {
      setValidationError(t.history.editModal.dateRequiredError);
      return;
    }

    const effectiveGroupId = groupId || session.groupId || groups[0]?.id || '';
    const effectiveLanguage = subjectToLanguage(asignatura);
    const effectiveTypology: TextTypologyId | undefined =
      type === 'writing' ? typology : undefined;

    onSave(session, {
      title: cleanTitle,
      date: cleanDate,
      asignatura,
      language: effectiveLanguage,
      groupId: effectiveGroupId,
      type,
      modalidad: skillToModalityEs(type),
      typology: effectiveTypology,
      rubricId: selectedRubric.id,
      rubricTitle: selectedRubric.title,
      context: context.trim() || undefined,
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4"
      onClick={(e) => e.stopPropagation()}
    >
      <div
        className="fixed inset-0 bg-slate-900/55 backdrop-blur-xs"
        onClick={onClose}
      />

      <div className="relative z-10 flex w-full max-w-2xl max-h-[92vh] flex-col rounded-2xl border border-slate-200 bg-white shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-slate-100 bg-gradient-to-r from-amber-50/80 via-white to-white px-5 py-4 shrink-0">
          <div className="flex items-start gap-3 min-w-0">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-700 border border-amber-200/80">
              <Pencil className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-base font-extrabold text-slate-900 truncate">
                {t.history.editModal.title}
              </h3>
              <p className="mt-0.5 text-xs text-slate-500">
                {t.history.editModal.subtitle(session.entries.length)}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label={t.history.cancelTestEditBtn}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="flex flex-1 flex-col overflow-hidden">
          <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
            {validationError && (
              <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-800">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-rose-600" />
                <span>{validationError}</span>
              </div>
            )}

            {/* 1. Title & Date */}
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3.5">
              <div className="sm:col-span-8 space-y-1.5">
                <label className="block text-xs font-bold text-slate-700">
                  {t.history.editModal.titleLabel} *
                </label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => {
                    setTitle(e.target.value);
                    if (validationError) setValidationError(null);
                  }}
                  placeholder={t.evaluate.activityTitlePlaceholder}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-sm font-semibold text-slate-900 focus:border-amber-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-amber-500/15"
                />
              </div>

              <div className="sm:col-span-4 space-y-1.5">
                <label className="flex items-center gap-1.5 text-xs font-bold text-slate-700">
                  <Calendar className="h-3.5 w-3.5 text-amber-600" />
                  <span>{t.history.editModal.dateLabel} *</span>
                </label>
                <input
                  type="date"
                  value={date}
                  onChange={(e) => {
                    setDate(e.target.value);
                    if (validationError) setValidationError(null);
                  }}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2.5 text-xs font-semibold text-slate-800 focus:border-amber-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-amber-500/15"
                />
              </div>
            </div>

            {/* 2. Subject / Language & Target Class */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="space-y-1.5">
                <label className="flex items-center gap-1.5 text-xs font-bold text-slate-700">
                  <Globe className="h-3.5 w-3.5 text-emerald-600" />
                  <span>{t.history.editModal.subjectLabel}</span>
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={!allowedSubjectsForSelectedGroup.includes('euskera')}
                    onClick={() => setAsignatura('euskera')}
                    className={`rounded-xl border-2 px-3 py-2.5 text-xs font-extrabold transition min-h-[42px] disabled:opacity-40 disabled:cursor-not-allowed ${
                      asignatura === 'euskera'
                        ? 'border-emerald-600 bg-emerald-50 text-emerald-900 shadow-2xs'
                        : 'border-slate-200 bg-white text-slate-600 hover:border-emerald-300'
                    }`}
                  >
                    {t.subjects.euskera}
                  </button>
                  <button
                    type="button"
                    disabled={!allowedSubjectsForSelectedGroup.includes('castellano')}
                    onClick={() => setAsignatura('castellano')}
                    className={`rounded-xl border-2 px-3 py-2.5 text-xs font-extrabold transition min-h-[42px] disabled:opacity-40 disabled:cursor-not-allowed ${
                      asignatura === 'castellano'
                        ? 'border-indigo-600 bg-indigo-50 text-indigo-900 shadow-2xs'
                        : 'border-slate-200 bg-white text-slate-600 hover:border-indigo-300'
                    }`}
                  >
                    {t.subjects.castellano}
                  </button>
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="flex items-center gap-1.5 text-xs font-bold text-slate-700">
                  <Users className="h-3.5 w-3.5 text-indigo-600" />
                  <span>{t.history.editModal.groupLabel}</span>
                </label>
                <select
                  value={groupId}
                  onChange={(e) => setGroupId(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-xs font-bold text-slate-900 focus:border-amber-500 focus:bg-white focus:outline-none min-h-[42px]"
                >
                  {groups.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name} ({g.academicYear})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* 3. Skill / Modality (Irakurmena vs Idazmena) */}
            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-slate-700">
                {t.history.editModal.skillLabel}
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setType('reading')}
                  className={`flex items-center gap-2.5 rounded-xl border-2 px-3.5 py-2.5 text-left transition min-h-[46px] ${
                    type === 'reading'
                      ? 'border-indigo-600 bg-indigo-50 text-indigo-950 shadow-2xs'
                      : 'border-slate-200 bg-white text-slate-700 hover:border-indigo-300'
                  }`}
                >
                  <BookOpen
                    className={`h-4 w-4 shrink-0 ${
                      type === 'reading' ? 'text-indigo-600' : 'text-slate-400'
                    }`}
                  />
                  <span className="text-xs font-extrabold">{t.rubrics.readingCardTitle}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setType('writing')}
                  className={`flex items-center gap-2.5 rounded-xl border-2 px-3.5 py-2.5 text-left transition min-h-[46px] ${
                    type === 'writing'
                      ? 'border-emerald-600 bg-emerald-50 text-emerald-950 shadow-2xs'
                      : 'border-slate-200 bg-white text-slate-700 hover:border-emerald-300'
                  }`}
                >
                  <PenTool
                    className={`h-4 w-4 shrink-0 ${
                      type === 'writing' ? 'text-emerald-600' : 'text-slate-400'
                    }`}
                  />
                  <span className="text-xs font-extrabold">{t.rubrics.writingCardTitle}</span>
                </button>
              </div>
            </div>

            {/* 4. Text Typology (only for Idazmena) & Associated Rubric */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              {type === 'writing' && (
                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-slate-700">
                    {t.history.editModal.typologyLabel}
                  </label>
                  <select
                    value={typology}
                    onChange={(e) => setTypology(e.target.value as TextTypologyId)}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2.5 text-xs font-semibold text-slate-900 focus:border-amber-500 focus:bg-white focus:outline-none min-h-[42px]"
                  >
                    {TEXT_TYPOLOGIES.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.title[lang]}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className={`space-y-1.5 ${type === 'reading' ? 'sm:col-span-2' : ''}`}>
                <label className="flex items-center gap-1.5 text-xs font-bold text-slate-700">
                  <ClipboardList className="h-3.5 w-3.5 text-teal-600" />
                  <span>{t.history.editModal.rubricLabel}</span>
                </label>
                <select
                  value={rubricId}
                  onChange={(e) => setRubricId(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2.5 text-xs font-semibold text-slate-900 focus:border-amber-500 focus:bg-white focus:outline-none min-h-[42px]"
                >
                  <option value="base">
                    {t.rubrics.baseRubricOption} — {baseRubric.title}
                  </option>
                  {matchingRubrics.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.title}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* 5. Exercise Context / Base Text */}
            <div className="space-y-1.5">
              <label className="flex items-center gap-1.5 text-xs font-bold text-slate-700">
                <FileText className="h-3.5 w-3.5 text-slate-500" />
                <span>{t.history.editModal.contextLabel}</span>
              </label>
              <textarea
                value={context}
                onChange={(e) => setContext(e.target.value)}
                rows={4}
                placeholder={
                  type === 'writing'
                    ? t.evaluate.contextPlaceholderWriting
                    : t.evaluate.contextPlaceholderReading
                }
                className="w-full rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-xs leading-relaxed text-slate-800 placeholder:text-slate-400 focus:border-amber-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-amber-500/15"
              />
            </div>

            {/* Cascade propagation note */}
            {session.entries.length > 0 && (
              <div className="rounded-xl border border-amber-200/80 bg-amber-50/70 px-3.5 py-2.5 text-[11px] leading-relaxed font-medium text-amber-900">
                {t.history.editModal.cascadeNote(session.entries.length)}
              </div>
            )}
          </div>

          {/* Sticky Footer Actions */}
          <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-slate-100 bg-slate-50/80 px-5 py-3.5 shrink-0">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition min-h-[40px]"
            >
              {t.history.cancelTestEditBtn}
            </button>
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 rounded-xl bg-amber-600 px-5 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-amber-700 transition min-h-[40px]"
            >
              <Save className="h-4 w-4" />
              <span>{t.history.editModal.saveChangesBtn}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
