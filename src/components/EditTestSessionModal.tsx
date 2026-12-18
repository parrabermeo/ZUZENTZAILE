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
  InguruneTopicId,
  Language,
  MathAxisId,
  ModalityEs,
  Rubric,
  SkillMode,
  SubjectId,
  TextTypologyId,
} from '../types';
import type { Translations } from '../i18n/translations';
import type { GroupedTestSession } from './TestHistoryModule';
import {
  TEXT_TYPOLOGIES,
  getBaseRubric,
  getInguruneBaseRubric,
  getMathBaseRubric,
} from '../data/defaultRubrics';
import { INGURUNE_TOPICS, getInguruneTopicById } from '../config/subjects';
import { MATH_AXES, MATH_TOPIC_BLOCKS, getMathTopicById } from '../config/mathTopics';
import { isLanguageSubject, skillToModalityEs, subjectToLanguage } from '../utils/subjects';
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
  inguruneTopicId?: InguruneTopicId;
  inguruneTopicTitle?: string;
  mathAxis?: MathAxisId;
  mathTopicId?: string;
  mathTopicTitle?: string;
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
  const [inguruneTopic, setInguruneTopic] = useState<InguruneTopicId>('europa_migrazioak');
  const [mathAxis, setMathAxis] = useState<MathAxisId>('zenbakikuntza');
  const [mathTopicId, setMathTopicId] = useState<string>('');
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
    setInguruneTopic(session.inguruneTopicId || 'europa_migrazioak');
    setMathAxis(session.mathAxis || 'zenbakikuntza');
    setMathTopicId(session.mathTopicId || '');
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

  // Auto-sync subject when switching class if current subject is not allowed in that class
  useEffect(() => {
    if (
      allowedSubjectsForSelectedGroup.length > 0 &&
      !allowedSubjectsForSelectedGroup.includes(asignatura)
    ) {
      setAsignatura(allowedSubjectsForSelectedGroup[0]);
    }
  }, [allowedSubjectsForSelectedGroup, asignatura]);

  const evalLanguage: Language = subjectToLanguage(asignatura);

  const baseRubric = useMemo(() => {
    if (asignatura === 'ingurune') return getInguruneBaseRubric(inguruneTopic);
    if (asignatura === 'matematika') return getMathBaseRubric(mathAxis);
    return getBaseRubric(type, evalLanguage, type === 'writing' ? typology : undefined);
  }, [asignatura, inguruneTopic, mathAxis, type, evalLanguage, typology]);

  const matchingRubrics = useMemo(() => {
    if (asignatura === 'ingurune') {
      return savedRubrics.filter(
        (r) => r.asignatura === 'ingurune' && r.inguruneTopicId === inguruneTopic
      );
    }
    if (asignatura === 'matematika') {
      return savedRubrics.filter(
        (r) => r.asignatura === 'matematika' && r.mathAxis === mathAxis
      );
    }
    return savedRubrics.filter(
      (r) =>
        (!r.asignatura || r.asignatura === asignatura) &&
        r.skill === type &&
        r.language === evalLanguage &&
        (type === 'reading' || r.typology === typology)
    );
  }, [savedRubrics, asignatura, inguruneTopic, mathAxis, type, evalLanguage, typology]);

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
      isLanguageSubject(asignatura) && type === 'writing' ? typology : undefined;
    const inguruneMeta =
      asignatura === 'ingurune' ? getInguruneTopicById(inguruneTopic) : undefined;
    const mathTopicMeta =
      asignatura === 'matematika' ? getMathTopicById(mathTopicId) : undefined;

    onSave(session, {
      title: cleanTitle,
      date: cleanDate,
      asignatura,
      language: effectiveLanguage,
      groupId: effectiveGroupId,
      type,
      modalidad: skillToModalityEs(type),
      typology: effectiveTypology,
      inguruneTopicId: asignatura === 'ingurune' ? inguruneTopic : undefined,
      inguruneTopicTitle: inguruneMeta?.title,
      mathAxis: asignatura === 'matematika' ? mathAxis : undefined,
      mathTopicId: mathTopicMeta?.id,
      mathTopicTitle: mathTopicMeta?.fullLabel,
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
        className="fixed inset-0 bg-[#111A21]/70 backdrop-blur-xs"
        onClick={onClose}
      />

      <div className="relative z-10 flex w-full max-w-2xl max-h-[92vh] flex-col rounded-3xl border border-[#E5E9EF] bg-white shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 bg-[#111A21] text-white px-5 py-4 shrink-0">
          <div className="flex items-start gap-3 min-w-0">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#00D09C] text-[#0B1F1A]">
              <Pencil className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-base font-extrabold text-white truncate">
                {t.history.editModal.title}
              </h3>
              <p className="mt-0.5 text-xs text-slate-300">
                {t.history.editModal.subtitle(session.entries.length)}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label={t.history.cancelTestEditBtn}
            className="rounded-full p-1.5 text-slate-300 hover:bg-white/10 hover:text-white transition"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="flex flex-1 flex-col overflow-hidden">
          <div className="flex-1 overflow-y-auto px-5 py-5 space-y-4">
            {validationError && (
              <div className="flex items-start gap-2 rounded-2xl border border-[#E55353]/30 bg-[#E55353]/10 px-3.5 py-2.5 text-xs font-semibold text-[#C93B3B]">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-[#E55353]" />
                <span>{validationError}</span>
              </div>
            )}

            {/* 1. Title & Date */}
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3.5">
              <div className="sm:col-span-8 space-y-1.5">
                <label className="block text-xs font-bold text-[#111A21]">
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
                  className="w-full rounded-2xl border border-[#E5E9EF] bg-[#F2F4F7] px-4 py-2.5 text-sm font-semibold text-[#111A21] focus:border-[#00D09C] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#00D09C]/25"
                />
              </div>

              <div className="sm:col-span-4 space-y-1.5">
                <label className="flex items-center gap-1.5 text-xs font-bold text-[#111A21]">
                  <Calendar className="h-3.5 w-3.5 text-[#00A87E]" />
                  <span>{t.history.editModal.dateLabel} *</span>
                </label>
                <input
                  type="date"
                  value={date}
                  onChange={(e) => {
                    setDate(e.target.value);
                    if (validationError) setValidationError(null);
                  }}
                  className="w-full rounded-2xl border border-[#E5E9EF] bg-[#F2F4F7] px-3.5 py-2.5 text-xs font-bold text-[#111A21] tabular-nums focus:border-[#00D09C] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#00D09C]/25"
                />
              </div>
            </div>

            {/* 2. Subject / Language & Target Class */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="space-y-1.5">
                <label className="flex items-center gap-1.5 text-xs font-bold text-[#111A21]">
                  <Globe className="h-3.5 w-3.5 text-[#00A87E]" />
                  <span>{t.history.editModal.subjectLabel}</span>
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {(
                    [
                      { id: 'euskera' as const, label: t.subjects.euskeraShort },
                      { id: 'castellano' as const, label: t.subjects.castellanoShort },
                      { id: 'ingurune' as const, label: t.subjects.inguruneShort },
                      { id: 'matematika' as const, label: t.subjects.matematikaShort },
                    ] as const
                  )
                    .filter((item) => allowedSubjectsForSelectedGroup.includes(item.id))
                    .map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setAsignatura(item.id)}
                        className={`rounded-full border px-3.5 py-2 text-xs font-extrabold transition min-h-[38px] ${
                          asignatura === item.id
                            ? item.id === 'castellano'
                              ? 'border-[#111A21] bg-[#111A21] text-white shadow-xs'
                              : 'border-[#00D09C] bg-[#00D09C] text-[#0B1F1A] shadow-xs'
                            : 'border-[#E5E9EF] bg-[#F2F4F7] text-slate-700 hover:bg-slate-200/70'
                        }`}
                      >
                        {item.label}
                      </button>
                    ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="flex items-center gap-1.5 text-xs font-bold text-[#111A21]">
                  <Users className="h-3.5 w-3.5 text-[#00A87E]" />
                  <span>{t.history.editModal.groupLabel}</span>
                </label>
                <select
                  value={groupId}
                  onChange={(e) => setGroupId(e.target.value)}
                  className="w-full rounded-2xl border border-[#E5E9EF] bg-[#F2F4F7] px-4 py-2.5 text-xs font-bold text-[#111A21] focus:border-[#00D09C] focus:bg-white focus:outline-none min-h-[42px]"
                >
                  {groups.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name} ({g.academicYear})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* 3. Subject-specific Topic/Axis OR Language Skill/Modality */}
            {asignatura === 'ingurune' ? (
              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-[#111A21]">
                  {t.subjects.inguruneTopicLabel}
                </label>
                <select
                  value={inguruneTopic}
                  onChange={(e) => setInguruneTopic(e.target.value as InguruneTopicId)}
                  className="w-full rounded-2xl border border-[#E5E9EF] bg-[#F2F4F7] px-3.5 py-2.5 text-xs font-bold text-[#111A21] focus:border-[#00D09C] focus:bg-white focus:outline-none min-h-[42px]"
                >
                  {INGURUNE_TOPICS.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.title}
                    </option>
                  ))}
                </select>
              </div>
            ) : asignatura === 'matematika' ? (
              <div className="space-y-3">
                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-[#111A21]">
                    {t.subjects.mathTopicLabel}
                  </label>
                  <select
                    value={mathTopicId}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      setMathTopicId(nextId);
                      const found = getMathTopicById(nextId);
                      if (found) setMathAxis(found.defaultAxis);
                    }}
                    className="w-full rounded-2xl border border-[#E5E9EF] bg-[#F2F4F7] px-3.5 py-2.5 text-xs font-bold text-[#111A21] focus:border-[#00D09C] focus:bg-white focus:outline-none min-h-[42px]"
                  >
                    <option value="">{t.subjects.mathTopicPlaceholder}</option>
                    {MATH_TOPIC_BLOCKS.map((block) => (
                      <optgroup key={block.blockNumber} label={block.label}>
                        {block.topics.map((tp) => (
                          <option key={tp.id} value={tp.id}>
                            {tp.fullLabel}
                          </option>
                        ))}
                      </optgroup>
                    ))}
                  </select>
                </div>
                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-[#111A21]">
                    {t.subjects.mathAxisLabel}
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    {MATH_AXES.map((ax) => (
                      <button
                        key={ax.id}
                        type="button"
                        onClick={() => setMathAxis(ax.id)}
                        className={`rounded-full border px-3 py-2 text-xs font-extrabold transition ${
                          mathAxis === ax.id
                            ? 'border-[#111A21] bg-[#111A21] text-white'
                            : 'border-[#E5E9EF] bg-[#F2F4F7] text-[#111A21]'
                        }`}
                      >
                        {ax.shortTitle[lang]}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            ) : (
              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-[#111A21]">
                  {t.history.editModal.skillLabel}
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setType('reading')}
                    className={`flex items-center gap-2.5 rounded-2xl border px-4 py-3 text-left transition min-h-[46px] ${
                      type === 'reading'
                        ? 'border-[#111A21] bg-[#111A21] text-white shadow-sm'
                        : 'border-[#E5E9EF] bg-[#F2F4F7] text-[#111A21] hover:bg-slate-200/70'
                    }`}
                  >
                    <BookOpen
                      className={`h-4 w-4 shrink-0 ${
                        type === 'reading' ? 'text-[#00D09C]' : 'text-slate-500'
                      }`}
                    />
                    <span className="text-xs font-extrabold">{t.rubrics.readingCardTitle}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setType('writing')}
                    className={`flex items-center gap-2.5 rounded-2xl border px-4 py-3 text-left transition min-h-[46px] ${
                      type === 'writing'
                        ? 'border-[#00D09C] bg-[#00D09C] text-[#0B1F1A] shadow-sm'
                        : 'border-[#E5E9EF] bg-[#F2F4F7] text-[#111A21] hover:bg-slate-200/70'
                    }`}
                  >
                    <PenTool
                      className={`h-4 w-4 shrink-0 ${
                        type === 'writing' ? 'text-[#0B1F1A]' : 'text-slate-500'
                      }`}
                    />
                    <span className="text-xs font-extrabold">{t.rubrics.writingCardTitle}</span>
                  </button>
                </div>
              </div>
            )}

            {/* 4. Text Typology (only for Idazmena in language subjects) & Associated Rubric */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              {isLanguageSubject(asignatura) && type === 'writing' && (
                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-[#111A21]">
                    {t.history.editModal.typologyLabel}
                  </label>
                  <select
                    value={typology}
                    onChange={(e) => setTypology(e.target.value as TextTypologyId)}
                    className="w-full rounded-2xl border border-[#E5E9EF] bg-[#F2F4F7] px-3.5 py-2.5 text-xs font-bold text-[#111A21] focus:border-[#00D09C] focus:bg-white focus:outline-none min-h-[42px]"
                  >
                    {TEXT_TYPOLOGIES.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.title[lang]}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div
                className={`space-y-1.5 ${
                  !isLanguageSubject(asignatura) || type === 'reading' ? 'sm:col-span-2' : ''
                }`}
              >
                <label className="flex items-center gap-1.5 text-xs font-bold text-[#111A21]">
                  <ClipboardList className="h-3.5 w-3.5 text-[#00A87E]" />
                  <span>{t.history.editModal.rubricLabel}</span>
                </label>
                <select
                  value={rubricId}
                  onChange={(e) => setRubricId(e.target.value)}
                  className="w-full rounded-2xl border border-[#E5E9EF] bg-[#F2F4F7] px-3.5 py-2.5 text-xs font-bold text-[#111A21] focus:border-[#00D09C] focus:bg-white focus:outline-none min-h-[42px]"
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
              <label className="flex items-center gap-1.5 text-xs font-bold text-[#111A21]">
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
                className="w-full rounded-2xl border border-[#E5E9EF] bg-[#F2F4F7] p-3.5 text-xs leading-relaxed text-[#111A21] placeholder:text-slate-400 focus:border-[#00D09C] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#00D09C]/25"
              />
            </div>

            {/* Cascade propagation note */}
            {session.entries.length > 0 && (
              <div className="rounded-2xl border border-[#00D09C]/35 bg-[#00D09C]/10 px-4 py-3 text-[11px] leading-relaxed font-semibold text-[#0B1F1A]">
                {t.history.editModal.cascadeNote(session.entries.length)}
              </div>
            )}
          </div>

          {/* Sticky Footer Actions */}
          <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-[#E5E9EF] bg-[#F4F6F8] px-5 py-3.5 shrink-0">
            <button
              type="button"
              onClick={onClose}
              className="rounded-full border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-slate-700 hover:bg-[#F2F4F7] transition min-h-[40px]"
            >
              {t.history.cancelTestEditBtn}
            </button>
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 rounded-full bg-[#00D09C] px-6 py-2 text-xs font-extrabold text-[#0B1F1A] shadow-sm hover:bg-[#00B588] transition min-h-[40px]"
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
