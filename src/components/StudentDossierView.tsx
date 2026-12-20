import React, { useMemo, useState, useEffect } from 'react';
import {
  ArrowLeft,
  Printer,
  Pencil,
  Sparkles,
  BookOpen,
  PenTool,
  Calendar,
  ThumbsUp,
  TrendingUp,
  SpellCheck,
  MessageSquareHeart,
  FileText,
  Trash2,
  ClipboardCheck,
  Save,
  X,
  Tag,
  ZoomIn,
  ZoomOut,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  Images,
  Mail,
  MailCheck,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  Leaf,
  Calculator,
  Award,
} from 'lucide-react';
import type {
  AiEvaluationDraft,
  AppSettings,
  ClassGroup,
  EvaluationRecord,
  InguruneTopicId,
  Language,
  Rubric,
  SkillMode,
  Student,
  SubjectId,
} from '../types';
import { getTagDisplay, type Translations } from '../i18n/translations';
import { TEXT_TYPOLOGIES, getBaseRubric } from '../data/defaultRubrics';
import { getScoreBadgeClasses, RUBRIC_LEVEL_BADGE_CLASSES } from '../utils/scoreStyles';
import {
  getSubjectLabel,
  isLanguageSubject,
  resolveEvaluationSubject,
} from '../utils/subjects';
import { INGURUNE_TOPICS, getInguruneTopicTitle } from '../config/subjects';
import {
  MATH_TOPIC_BLOCKS,
  getMathAxisLabel,
  getMathBlockShortLabel,
  resolveMathBlockNumber,
  type MathBlockNumber,
} from '../config/mathTopics';
import { computeStudentTrend } from '../utils/analytics';
import { getAllowedSubjectsForClass } from '../config/teacherPermissions';
import {
  EVALUATION_TERMS,
  computeTermIndicatorSummary,
  getEvaluationTermByDate,
  getQualitativeBadgeClasses,
  getQualitativeTooltip,
  getTermBadgeClasses,
  getTermLabel,
  type TermFilterValue,
} from '../utils/evaluationTerms';
import { EvaluationEditorPanel } from './EvaluationEditorPanel';
import { EmailReportButtons } from './EmailReportButtons';
import { StudentEvolutionCharts } from './StudentEvolutionCharts';
import { StudentEvolutionReportPanel } from './StudentEvolutionReportPanel';

interface StudentDossierViewProps {
  student: Student;
  group: ClassGroup | undefined;
  savedRubrics: Rubric[];
  settings: AppSettings;
  teacherEmail?: string | null;
  activeSubjectFilter?: SubjectId | 'all';
  lang: Language;
  t: Translations;
  onBack: () => void;
  onEditStudent: (student: Student) => void;
  onGoToEvaluate: (studentId: string) => void;
  onUpdateEvaluation: (studentId: string, updated: EvaluationRecord) => void;
  onDeleteEvaluation: (studentId: string, evaluationId: string) => void;
  onNotify: (message: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

function computeAvg(evals: EvaluationRecord[]): number | null {
  const numeric = evals.filter(
    (ev) => ev.source !== 'official_term_grade' && !ev.isUngraded
  );
  if (numeric.length === 0) return null;
  const sum = numeric.reduce((acc, ev) => acc + (Number(ev.overallScore) || 0), 0);
  return Number((sum / numeric.length).toFixed(1));
}

function formatDisplayDate(isoDate: string): string {
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

const LEVEL_PILL_CLASSES = RUBRIC_LEVEL_BADGE_CLASSES;

export const StudentDossierView: React.FC<StudentDossierViewProps> = ({
  student,
  group,
  savedRubrics,
  settings,
  teacherEmail,
  activeSubjectFilter = 'all',
  lang,
  t,
  onBack,
  onEditStudent,
  onGoToEvaluate,
  onUpdateEvaluation,
  onDeleteEvaluation,
  onNotify,
}) => {
  const [printOnlyBoletin, setPrintOnlyBoletin] = useState(false);
  const [termFilter, setTermFilter] = useState<TermFilterValue>('all');

  const allowedSubjects = useMemo(
    () => getAllowedSubjectsForClass(teacherEmail, group?.name),
    [teacherEmail, group?.name]
  );

  // Evaluations strictly scoped per allowed subject and active term filter
  const evalsBySubject = useMemo(() => {
    const map: Record<SubjectId, EvaluationRecord[]> = {
      euskera: [],
      castellano: [],
      ingurune: [],
      matematika: [],
    };
    for (const ev of student.evaluations) {
      const subj = resolveEvaluationSubject(ev);
      if (!allowedSubjects.includes(subj)) continue;
      if (termFilter !== 'all' && getEvaluationTermByDate(ev.date) !== termFilter) continue;
      map[subj].push(ev);
    }
    for (const key of Object.keys(map) as SubjectId[]) {
      map[key].sort((a, b) => b.date.localeCompare(a.date));
    }
    return map;
  }, [student.evaluations, allowedSubjects, termFilter]);

  const [activeSubject, setActiveSubject] = useState<SubjectId>(() => {
    if (activeSubjectFilter !== 'all' && allowedSubjects.includes(activeSubjectFilter)) {
      return activeSubjectFilter;
    }
    if (allowedSubjects.length === 1) return allowedSubjects[0];
    const firstWithData = allowedSubjects.find((s) => evalsBySubject[s].length > 0);
    return firstWithData || allowedSubjects[0] || 'euskera';
  });

  useEffect(() => {
    if (activeSubjectFilter !== 'all' && allowedSubjects.includes(activeSubjectFilter)) {
      setActiveSubject(activeSubjectFilter);
    }
  }, [activeSubjectFilter, allowedSubjects]);

  // Enforce allowed subject if teacher or student's class changes
  useEffect(() => {
    if (!allowedSubjects.includes(activeSubject)) {
      setActiveSubject(allowedSubjects[0] || 'euskera');
    }
  }, [allowedSubjects, activeSubject]);

  const subjectEvals = evalsBySubject[activeSubject] || [];
  const activeSubjectLabel = getSubjectLabel(activeSubject, lang);

  const readingEvals = useMemo(
    () => subjectEvals.filter((ev) => ev.type === 'reading'),
    [subjectEvals]
  );

  const writingEvals = useMemo(
    () => subjectEvals.filter((ev) => ev.type === 'writing'),
    [subjectEvals]
  );

  const allSortedEvals = subjectEvals;

  const [activeBlock, setActiveBlock] = useState<'all' | SkillMode>(() => {
    if (readingEvals.length > 0 && writingEvals.length === 0) return 'reading';
    if (writingEvals.length > 0 && readingEvals.length === 0) return 'writing';
    return 'all';
  });
  const [activeInguruneTopicFilter, setActiveInguruneTopicFilter] = useState<
    'all' | InguruneTopicId
  >('all');
  const [activeMathBlockFilter, setActiveMathBlockFilter] = useState<'all' | MathBlockNumber>(
    'all'
  );

  // Switch cleanly between any of the teacher's allowed subjects in this class
  const handleSelectSubject = (nextSubj: SubjectId) => {
    setActiveSubject(nextSubj);
    setActiveInguruneTopicFilter('all');
    setActiveMathBlockFilter('all');
    const nextList = evalsBySubject[nextSubj] || [];
    if (nextSubj === 'ingurune' || nextSubj === 'matematika') {
      setActiveBlock('all');
      return;
    }
    const hasR = nextList.some((e) => e.type === 'reading');
    const hasW = nextList.some((e) => e.type === 'writing');
    if (hasR && !hasW) setActiveBlock('reading');
    else if (hasW && !hasR) setActiveBlock('writing');
    else setActiveBlock('all');
  };

  // Independent accordion state per evaluation ID (all collapsed by default)
  const [expandedPruebaIds, setExpandedPruebaIds] = useState<Record<string, boolean>>({});

  useEffect(() => {
    setExpandedPruebaIds({});
    if (activeSubjectFilter !== 'all' && allowedSubjects.includes(activeSubjectFilter)) {
      setActiveSubject(activeSubjectFilter);
    } else if (allowedSubjects.length === 1) {
      setActiveSubject(allowedSubjects[0]);
    }
  }, [student.id, allowedSubjects, activeSubjectFilter]);

  const togglePruebaExpanded = (evalId: string) => {
    setExpandedPruebaIds((prev) => ({
      ...prev,
      [evalId]: !prev[evalId],
    }));
  };

  // Inline quick-edit state for title & date on a single evaluation card
  const [quickEditId, setQuickEditId] = useState<string | null>(null);
  const [quickEditTitle, setQuickEditTitle] = useState<string>('');
  const [quickEditDate, setQuickEditDate] = useState<string>('');

  // Full inline editing state for a specific evaluation card
  const [editingEvalId, setEditingEvalId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState<string>('');
  const [editingDate, setEditingDate] = useState<string>('');
  const [editingDraft, setEditingDraft] = useState<AiEvaluationDraft | null>(null);

  // Full-screen Lightbox / Zoom state for reference & student sheet images
  const [lightbox, setLightbox] = useState<{
    images: Array<{ dataUrl: string; caption: string; badge: string }>;
    index: number;
    zoom: number;
  } | null>(null);

  useEffect(() => {
    if (!lightbox) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLightbox(null);
      if (e.key === 'ArrowRight') {
        setLightbox((prev) =>
          prev ? { ...prev, index: (prev.index + 1) % prev.images.length, zoom: 1 } : null
        );
      }
      if (e.key === 'ArrowLeft') {
        setLightbox((prev) =>
          prev
            ? {
                ...prev,
                index: (prev.index - 1 + prev.images.length) % prev.images.length,
                zoom: 1,
              }
            : null
        );
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [lightbox]);

  const openLightboxForEvaluation = (ev: EvaluationRecord, targetDataUrl: string) => {
    const gallery: Array<{ dataUrl: string; caption: string; badge: string }> = [];
    (ev.pruebaImagenes || []).forEach((img, idx) => {
      gallery.push({
        dataUrl: img.dataUrl,
        caption: img.name,
        badge: `${t.dossier.referenceTestSection} #${idx + 1}`,
      });
    });
    (ev.studentImages || []).forEach((img, idx) => {
      gallery.push({
        dataUrl: img.dataUrl,
        caption: img.name,
        badge: `${t.dossier.studentSheetSection} #${idx + 1}`,
      });
    });
    const startIdx = Math.max(
      0,
      gallery.findIndex((g) => g.dataUrl === targetDataUrl)
    );
    setLightbox({ images: gallery, index: startIdx, zoom: 1 });
  };

  const subjectAvg = computeAvg(subjectEvals);
  const readingAvg = computeAvg(readingEvals);
  const writingAvg = computeAvg(writingEvals);
  const subjectTrend = useMemo(() => computeStudentTrend(subjectEvals), [subjectEvals]);
  const isLangSubject = isLanguageSubject(activeSubject);

  const activeTermIndicators = useMemo(
    () => computeTermIndicatorSummary(student.evaluations || [], activeSubject, termFilter),
    [student.evaluations, activeSubject, termFilter]
  );

  const visibleEvals = useMemo(() => {
    if (activeSubject === 'ingurune') {
      if (activeInguruneTopicFilter === 'all') return allSortedEvals;
      return allSortedEvals.filter(
        (ev) => (ev.inguruneTopicId || 'europa_migrazioak') === activeInguruneTopicFilter
      );
    }
    if (activeSubject === 'matematika') {
      if (activeMathBlockFilter === 'all') return allSortedEvals;
      return allSortedEvals.filter(
        (ev) =>
          ev.source !== 'official_term_grade' &&
          resolveMathBlockNumber(ev) === activeMathBlockFilter
      );
    }
    return activeBlock === 'reading'
      ? readingEvals
      : activeBlock === 'writing'
        ? writingEvals
        : allSortedEvals;
  }, [
    activeSubject,
    activeInguruneTopicFilter,
    activeMathBlockFilter,
    activeBlock,
    allSortedEvals,
    readingEvals,
    writingEvals,
  ]);

  const resolveRubricForEval = (ev: EvaluationRecord): Rubric => {
    if (ev.rubricId) {
      const found = savedRubrics.find((r) => r.id === ev.rubricId);
      if (found) return found;
    }
    return getBaseRubric(ev.type, ev.language, ev.typology || 'narrative');
  };

  const handleStartEditEval = (ev: EvaluationRecord) => {
    setExpandedPruebaIds((prev) => ({ ...prev, [ev.id]: true }));
    const fallbackRubric = resolveRubricForEval(ev);
    const criteria =
      ev.criteriaResults && ev.criteriaResults.length > 0
        ? ev.criteriaResults.map((c) => ({ ...c }))
        : fallbackRubric.criteria.map((rc) => ({
            criterionId: rc.id,
            code: rc.code,
            name: rc.name,
            weight: rc.weight,
            level: (ev.criteriaScores?.[rc.id] || 3) as 1 | 2 | 3 | 4,
            justification: '',
          }));

    setEditingEvalId(ev.id);
    setEditingTitle(ev.title);
    setEditingDate(ev.date);
    setEditingDraft({
      transcription: ev.transcription || '',
      criteria,
      finalScore: ev.overallScore,
      strengths: ev.strengths && ev.strengths.length > 0 ? [...ev.strengths] : [''],
      improvements: ev.improvements && ev.improvements.length > 0 ? [...ev.improvements] : [''],
      linguisticCorrections: ev.linguisticCorrections
        ? ev.linguisticCorrections.map((lc) => ({ ...lc }))
        : [],
      studentFeedback: ev.feedbackSummary || '',
      ...(ev.pendingSubjectAssessment
        ? { pendingSubjectAssessment: { ...ev.pendingSubjectAssessment } }
        : {}),
      ...(ev.emailSentAt ? { emailSentAt: ev.emailSentAt } : {}),
    });
  };

  const handleCancelEditEval = () => {
    setEditingEvalId(null);
    setEditingDraft(null);
  };

  const handleCommitEditEval = (original: EvaluationRecord) => {
    if (!editingDraft) return;

    const nextScores: Record<string, number> = {};
    for (const c of editingDraft.criteria) {
      nextScores[c.criterionId] = c.level;
    }

    const updated: EvaluationRecord = {
      ...original,
      title: editingTitle.trim() || original.title,
      date: editingDate || original.date,
      transcription: editingDraft.transcription.trim(),
      overallScore: editingDraft.finalScore,
      criteriaScores: nextScores,
      criteriaResults: editingDraft.criteria,
      strengths: editingDraft.strengths.map((s) => s.trim()).filter(Boolean),
      improvements: editingDraft.improvements.map((s) => s.trim()).filter(Boolean),
      linguisticCorrections: editingDraft.linguisticCorrections.filter(
        (c) => c.original.trim() || c.correction.trim()
      ),
      feedbackSummary: editingDraft.studentFeedback.trim(),
      pendingSubjectAssessment: editingDraft.pendingSubjectAssessment,
      emailSentAt: editingDraft.emailSentAt || original.emailSentAt,
    };

    onUpdateEvaluation(student.id, updated);
    setEditingEvalId(null);
    setEditingDraft(null);
  };

  const handleConfirmDeleteEval = (ev: EvaluationRecord) => {
    if (window.confirm(t.dossier.confirmDeleteEval(ev.title))) {
      onDeleteEvaluation(student.id, ev.id);
      if (editingEvalId === ev.id) {
        handleCancelEditEval();
      }
    }
  };

  const renderEvaluationCard = (ev: EvaluationRecord, forceExpandedForPrint = false) => {
    const isEditing = editingEvalId === ev.id && editingDraft !== null;
    const isExpanded = forceExpandedForPrint || Boolean(expandedPruebaIds[ev.id]);
    const typologyMeta = ev.typology
      ? TEXT_TYPOLOGIES.find((item) => item.id === ev.typology)
      : undefined;
    const activeRubric = resolveRubricForEval(ev);

    if (isEditing && editingDraft) {
      return (
        <div
          key={ev.id}
          className="rounded-3xl border-2 border-[#00D09C] bg-white shadow-md overflow-hidden"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 bg-[#F2F4F7] px-5 py-3.5">
            <div className="flex flex-wrap items-center gap-3 flex-1 min-w-0">
              <input
                type="text"
                value={editingTitle}
                onChange={(e) => setEditingTitle(e.target.value)}
                className="flex-1 min-w-[200px] rounded-2xl border border-[#111A21]/10 bg-white px-3.5 py-2 text-sm font-bold text-[#111A21] focus:border-[#00D09C] focus:outline-none"
              />
              <input
                type="date"
                value={editingDate}
                onChange={(e) => setEditingDate(e.target.value)}
                className="rounded-2xl border border-[#111A21]/10 bg-white px-3.5 py-2 text-xs font-semibold text-[#111A21] focus:border-[#00D09C] focus:outline-none"
              />
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleCancelEditEval}
                className="inline-flex items-center gap-1 rounded-full border border-[#111A21]/10 bg-white px-4 py-2 text-xs font-bold text-[#111A21] hover:bg-slate-50"
              >
                <X className="h-3.5 w-3.5" />
                {t.dossier.cancelEdit}
              </button>
              <button
                type="button"
                onClick={() => handleCommitEditEval(ev)}
                className="inline-flex items-center gap-1.5 rounded-full bg-[#00D09C] px-4.5 py-2 text-xs font-extrabold text-[#0B1F1A] shadow-xs hover:bg-[#00B588]"
              >
                <Save className="h-3.5 w-3.5" />
                {t.dossier.saveEvaluationChanges}
              </button>
            </div>
          </div>

          <div className="p-4 sm:p-5 bg-[#F4F6F8]">
            <EvaluationEditorPanel
              draft={editingDraft}
              rubric={activeRubric}
              student={student}
              studentName={student.fullName}
              studentEmail={student.email}
              asignatura={resolveEvaluationSubject(ev)}
              testTitle={editingTitle.trim() || ev.title}
              evalLanguage={ev.language}
              modelUsed={ev.modelUsed}
              reasoningLevel={ev.reasoningLevel || 'medium'}
              hasNextPending={false}
              isSaved={false}
              embedded
              onChangeDraft={setEditingDraft}
              onEditStudentEmail={() => onEditStudent(student)}
              onNotify={onNotify}
              t={t}
            />
          </div>
        </div>
      );
    }

    const hasOriginalMaterials = Boolean(
      (ev.pruebaImagenes && ev.pruebaImagenes.length > 0) ||
        (ev.studentImages && ev.studentImages.length > 0) ||
        ev.context?.trim()
    );

    const evaluationBreakdownContent = (
      <div className="space-y-6">
        {/* 0. Official Term Indicators (ZE / ENE / PE or OJ / OJE — excluding JP) */}
        {ev.source === 'official_term_grade' && ev.officialIndicators && (
          <section className="space-y-3">
            <h4 className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-slate-500">
              <ClipboardCheck className="h-4 w-4 text-[#00A87E]" />
              {t.subjects.sourceBadges.officialTermGrade} ·{' '}
              {getTermLabel(getEvaluationTermByDate(ev.date), lang, false)}
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {(['ZE', 'ENE', 'PE', 'OJ', 'OJE'] as const).map((indKey) => {
                const code = ev.officialIndicators?.[indKey];
                if (code === undefined) return null;
                const fullName =
                  indKey === 'ZE'
                    ? t.subjects.terms.zeFull
                    : indKey === 'ENE'
                      ? t.subjects.terms.eneFull
                      : indKey === 'PE'
                        ? t.subjects.terms.peFull
                        : indKey === 'OJ'
                          ? t.subjects.terms.ojFull
                          : t.subjects.terms.ojeFull;
                return (
                  <div
                    key={indKey}
                    className="rounded-2xl bg-[#F2F4F7] p-3.5 flex items-center justify-between gap-2.5"
                  >
                    <div className="min-w-0">
                      <p className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
                        {indKey}
                      </p>
                      <p className="text-xs font-bold text-[#111A21] truncate" title={fullName}>
                        {fullName}
                      </p>
                    </div>
                    <span
                      title={getQualitativeTooltip(code)}
                      className={`shrink-0 rounded-full border px-3 py-1 text-xs font-extrabold ${getQualitativeBadgeClasses(
                        code
                      )}`}
                    >
                      {code ?? '—'}
                    </span>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* 1. Rubric Criteria Breakdown */}
        {ev.criteriaResults && ev.criteriaResults.length > 0 && (
          <section className="space-y-3">
            <h4 className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-slate-500">
              <ClipboardCheck className="h-4 w-4 text-[#00A87E]" />
              {t.dossier.rubricBreakdown}
            </h4>
            <div
              className={`grid grid-cols-1 ${
                hasOriginalMaterials ? 'xl:grid-cols-2' : 'md:grid-cols-2'
              } gap-3`}
            >
              {ev.criteriaResults.map((crit) => {
                const lvlIdx = Math.min(4, Math.max(1, crit.level)) - 1;
                const lvlName = t.rubrics.levels[lvlIdx]?.name || `Nivel ${crit.level}`;
                const earned = ((crit.level / 4) * crit.weight).toFixed(2);
                const pct = Math.min(100, Math.max(0, (crit.level / 4) * 100));
                const barColor =
                  crit.level >= 4
                    ? 'bg-[#00D09C]'
                    : crit.level === 3
                      ? 'bg-[#111A21]'
                      : crit.level === 2
                        ? 'bg-amber-400'
                        : 'bg-[#E55353]';
                return (
                  <div
                    key={crit.criterionId}
                    className="rounded-2xl bg-[#F2F4F7] p-3.5 space-y-2.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <span className="inline-block rounded-lg bg-[#111A21] px-2 py-0.5 font-mono text-[10px] font-bold text-[#00D09C] mr-1.5">
                          {crit.code}
                        </span>
                        <span className="text-xs font-extrabold text-[#111A21]">{crit.name}</span>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[10px] font-extrabold ${LEVEL_PILL_CLASSES[crit.level]}`}
                        >
                          {crit.level}/4 · {lvlName}
                        </span>
                        <span className="text-[11px] font-extrabold text-[#111A21] tabular-nums">
                          {earned}/{crit.weight}
                        </span>
                      </div>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/90">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${barColor}`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    {crit.justification && (
                      <p className="text-xs leading-relaxed text-slate-600">
                        {crit.justification}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* 2. Transcription / Student Text Extract (Handwriting OCR or Digital Word .docx) */}
        {(ev.transcription || ev.extractedText) && (
          <section className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-slate-500">
                <FileText className="h-4 w-4 text-[#111A21]" />
                {t.dossier.transcriptionTitle}
              </h4>
              {ev.sourceDocxFileName && (
                <span className="inline-flex items-center gap-1 rounded-full bg-[#111A21] px-2.5 py-0.5 text-[10px] font-bold text-[#00D09C]">
                  <FileText className="h-3 w-3" />
                  Word · {ev.sourceDocxFileName}
                </span>
              )}
            </div>
            <div className="rounded-2xl bg-[#F2F4F7] p-4 text-sm leading-relaxed text-[#111A21] whitespace-pre-wrap">
              {ev.transcription || ev.extractedText}
            </div>
          </section>
        )}

        {/* 3. Strengths (Indarguneak) & Improvements (Hobetzekoak) */}
        {((ev.strengths && ev.strengths.length > 0) ||
          (ev.improvements && ev.improvements.length > 0)) && (
          <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="rounded-2xl border border-[#00D09C]/30 bg-[#00D09C]/[0.07] p-4 space-y-2">
              <h4 className="flex items-center gap-2 text-xs font-extrabold text-[#0B5A46]">
                <ThumbsUp className="h-4 w-4 text-[#00A87E]" />
                {t.dossier.strengthsTitle}
              </h4>
              <ul className="space-y-1.5 text-xs leading-relaxed text-[#111A21]/85 list-disc pl-4">
                {(ev.strengths || []).map((item, idx) => (
                  <li key={idx}>{item}</li>
                ))}
              </ul>
            </div>

            <div className="rounded-2xl border border-amber-200/80 bg-amber-50/60 p-4 space-y-2">
              <h4 className="flex items-center gap-2 text-xs font-extrabold text-amber-950">
                <TrendingUp className="h-4 w-4 text-amber-600" />
                {t.dossier.improvementsTitle}
              </h4>
              <ul className="space-y-1.5 text-xs leading-relaxed text-[#111A21]/85 list-disc pl-4">
                {(ev.improvements || []).map((item, idx) => (
                  <li key={idx}>{item}</li>
                ))}
              </ul>
            </div>
          </section>
        )}

        {/* 4. Linguistic Corrections */}
        {ev.linguisticCorrections && ev.linguisticCorrections.length > 0 && (
          <section className="space-y-2.5">
            <h4 className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-slate-500">
              <SpellCheck className="h-4 w-4 text-[#111A21]" />
              {t.dossier.linguisticTitle} ({ev.linguisticCorrections.length})
            </h4>
            <div className="space-y-1.5">
              {ev.linguisticCorrections.map((lc) => (
                <div
                  key={lc.id}
                  className="grid grid-cols-1 sm:grid-cols-12 gap-2 rounded-2xl bg-[#F2F4F7] px-4 py-2.5 text-xs items-baseline"
                >
                  <div className="sm:col-span-3 font-semibold text-[#C93B3B] line-through">
                    {lc.original}
                  </div>
                  <div className="sm:col-span-3 font-extrabold text-[#008663]">→ {lc.correction}</div>
                  <div className="sm:col-span-6 text-slate-600">{lc.explanation}</div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* 5. Pending Subject Assessment (LH4 / LH5) */}
        {ev.pendingSubjectAssessment && (
          <section
            className={`rounded-2xl border p-4 space-y-2 ${
              ev.pendingSubjectAssessment.sufficient
                ? 'border-[#00D09C]/35 bg-[#00D09C]/[0.08]'
                : 'border-amber-300 bg-amber-50/75'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="flex items-center gap-2 text-xs font-extrabold text-[#111A21]">
                <AlertTriangle
                  className={`h-4 w-4 shrink-0 ${
                    ev.pendingSubjectAssessment.sufficient ? 'text-[#00A87E]' : 'text-amber-600'
                  }`}
                />
                <span>
                  {t.dossier.pendingEvalCardTitle(
                    getSubjectLabel(ev.pendingSubjectAssessment.subject, lang),
                    ev.pendingSubjectAssessment.pendingCourse
                  )}
                </span>
              </h4>
              <span
                className={`inline-flex items-center gap-1 rounded-full px-3 py-0.5 text-[11px] font-extrabold ${
                  ev.pendingSubjectAssessment.sufficient
                    ? 'bg-[#00D09C] text-[#0B1F1A]'
                    : 'bg-[#E55353] text-white'
                }`}
              >
                {ev.pendingSubjectAssessment.sufficient ? (
                  <CheckCircle2 className="h-3.5 w-3.5" />
                ) : (
                  <XCircle className="h-3.5 w-3.5" />
                )}
                {ev.pendingSubjectAssessment.sufficient
                  ? t.dossier.pendingEvalSufficient
                  : t.dossier.pendingEvalInsufficient}
              </span>
            </div>
            {ev.pendingSubjectAssessment.justification && (
              <p className="text-xs leading-relaxed text-[#111A21]/85">
                {ev.pendingSubjectAssessment.justification}
              </p>
            )}
          </section>
        )}

        {/* 6. Personalized Student Feedback */}
        {ev.feedbackSummary && (
          <section className="rounded-2xl bg-[#111A21] p-4 sm:p-5 text-white space-y-1.5">
            <h4 className="flex items-center gap-2 text-xs font-extrabold text-[#00D09C]">
              <MessageSquareHeart className="h-4 w-4" />
              {t.dossier.feedbackTitle}
            </h4>
            <p className="text-sm leading-relaxed text-slate-100">{ev.feedbackSummary}</p>
          </section>
        )}
      </div>
    );

    const evSubject = resolveEvaluationSubject(ev);
    const evIsLang = isLanguageSubject(evSubject);
    const modalityPillText =
      ev.type === 'reading'
        ? t.reports.readingSeries
        : `${t.reports.writingSeries}${typologyMeta ? ` · ${typologyMeta.title[lang]}` : ''}`;

    return (
      <article
        key={ev.id}
        className={`rounded-3xl border bg-white overflow-hidden transition-all duration-200 ${
          isExpanded
            ? 'border-[#00D09C]/45 shadow-[0_4px_20px_rgba(17,26,33,0.07)]'
            : 'border-[#111A21]/[0.05] shadow-[0_2px_12px_rgba(17,26,33,0.04)] hover:border-[#00D09C]/35'
        }`}
      >
        {/* Compact Clickable Summary Header (Collapsed by default; click anywhere to expand/collapse) */}
        <div
          role="button"
          tabIndex={0}
          aria-expanded={isExpanded}
          onClick={() => {
            if (!forceExpandedForPrint && quickEditId !== ev.id) {
              togglePruebaExpanded(ev.id);
            }
          }}
          onKeyDown={(e) => {
            if (
              (e.key === 'Enter' || e.key === ' ') &&
              !forceExpandedForPrint &&
              quickEditId !== ev.id
            ) {
              e.preventDefault();
              togglePruebaExpanded(ev.id);
            }
          }}
          className={`print-avoid-break flex flex-col gap-3 px-4 py-4 sm:px-5 sm:flex-row sm:items-center sm:justify-between cursor-pointer select-none transition-colors ${
            isExpanded
              ? 'border-b border-slate-100 bg-[#F4F6F8]/60'
              : 'bg-white hover:bg-[#F2F4F7]/60'
          }`}
        >
          <div className="min-w-0 flex-1 space-y-1">
            {quickEditId === ev.id ? (
              <div
                className="no-print flex flex-wrap items-center gap-2 py-0.5"
                onClick={(e) => e.stopPropagation()}
              >
                <input
                  type="text"
                  value={quickEditTitle}
                  onChange={(e) => setQuickEditTitle(e.target.value)}
                  className="flex-1 min-w-[200px] rounded-full border border-[#00D09C] bg-white px-3.5 py-1.5 text-sm font-bold text-[#111A21] focus:outline-none"
                />
                <input
                  type="date"
                  value={quickEditDate}
                  onChange={(e) => setQuickEditDate(e.target.value)}
                  className="rounded-full border border-[#00D09C] bg-white px-3 py-1.5 text-xs font-semibold text-[#111A21] focus:outline-none"
                />
                <button
                  type="button"
                  disabled={!quickEditTitle.trim() || !quickEditDate.trim()}
                  onClick={() => {
                    onUpdateEvaluation(student.id, {
                      ...ev,
                      title: quickEditTitle.trim(),
                      date: quickEditDate.trim(),
                    });
                    setQuickEditId(null);
                  }}
                  className="inline-flex items-center gap-1 rounded-full bg-[#00D09C] px-3.5 py-1.5 text-xs font-extrabold text-[#0B1F1A] hover:bg-[#00B588] disabled:opacity-50"
                >
                  <Save className="h-3.5 w-3.5" />
                  {t.dossier.saveMetaBtn}
                </button>
                <button
                  type="button"
                  onClick={() => setQuickEditId(null)}
                  className="rounded-full border border-[#111A21]/10 bg-white p-1.5 text-slate-500 hover:bg-slate-50"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
                <span
                  className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${
                    ev.source === 'official_term_grade'
                      ? 'bg-[#111A21] text-[#00D09C]'
                      : evSubject === 'ingurune'
                        ? 'bg-[#00D09C] text-[#0B1F1A]'
                        : evSubject === 'matematika'
                          ? 'bg-[#111A21] text-[#00D09C]'
                          : ev.type === 'reading'
                            ? 'bg-[#111A21] text-white'
                            : 'bg-[#00D09C] text-[#0B1F1A]'
                  }`}
                >
                  {ev.source === 'official_term_grade' ? (
                    <Award className="h-3.5 w-3.5" />
                  ) : evSubject === 'ingurune' ? (
                    <Leaf className="h-3.5 w-3.5" />
                  ) : evSubject === 'matematika' ? (
                    <Calculator className="h-3.5 w-3.5" />
                  ) : ev.type === 'reading' ? (
                    <BookOpen className="h-3.5 w-3.5" />
                  ) : (
                    <PenTool className="h-3.5 w-3.5" />
                  )}
                </span>
                <span className="inline-flex items-center gap-1 rounded-full bg-[#F2F4F7] px-2.5 py-0.5 font-mono text-[11px] font-bold text-[#111A21] tabular-nums shrink-0">
                  <Calendar className="h-3 w-3 text-[#00A87E]" />
                  {formatDisplayDate(ev.date)}
                </span>
                {(() => {
                  const evTerm = getEvaluationTermByDate(ev.date);
                  return (
                    <span
                      className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-extrabold shrink-0 ${getTermBadgeClasses(
                        evTerm
                      )}`}
                    >
                      {getTermLabel(evTerm, lang, true)}
                    </span>
                  );
                })()}
                <h3 className="text-sm sm:text-base font-extrabold text-[#111A21] leading-snug truncate max-w-full sm:max-w-md">
                  {ev.title}
                </h3>
                {ev.source === 'official_term_grade' ? (
                  <>
                    <span className="inline-flex items-center rounded-full bg-[#111A21] px-2.5 py-0.5 text-[10px] font-extrabold text-[#00D09C] shrink-0">
                      {t.subjects.sourceBadges.officialTermGrade}
                    </span>
                    {evSubject === 'ingurune' && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-[11px] font-bold text-emerald-800 shrink-0">
                        <Leaf className="h-3 w-3 shrink-0" />
                        {ev.topic ||
                          ev.inguruneTopicTitle ||
                          getInguruneTopicTitle(ev.inguruneTopicId)}
                      </span>
                    )}
                  </>
                ) : evSubject === 'ingurune' ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-[11px] font-bold text-emerald-800 shrink-0">
                    <Leaf className="h-3 w-3 shrink-0" />
                    {ev.inguruneTopicTitle || getInguruneTopicTitle(ev.inguruneTopicId)}
                  </span>
                ) : evSubject === 'matematika' ? (
                  <>
                    <span className="inline-flex items-center gap-1 rounded-full bg-[#111A21] px-2.5 py-0.5 text-[10px] font-extrabold text-[#00D09C] shrink-0">
                      <Calculator className="h-3 w-3 shrink-0" />
                      {getMathBlockShortLabel(resolveMathBlockNumber(ev))}
                    </span>
                    <span className="inline-flex items-center rounded-full bg-[#00D09C]/15 border border-[#00D09C]/30 px-2 py-0.5 text-[10px] font-extrabold text-[#007D5E] shrink-0">
                      {getMathAxisLabel(ev.mathAxis, lang, true)}
                    </span>
                    {ev.mathTopicTitle && (
                      <span className="inline-flex items-center rounded-full bg-amber-50 border border-amber-200 px-2.5 py-0.5 text-[10px] font-bold text-amber-900 max-w-[240px] truncate">
                        {ev.mathTopicTitle}
                      </span>
                    )}
                  </>
                ) : evIsLang ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-[#F2F4F7] px-2.5 py-0.5 text-[11px] font-bold text-slate-600 shrink-0">
                    {modalityPillText}
                  </span>
                ) : null}
                {ev.emailSentAt && (
                  <span
                    className="inline-flex items-center gap-1 rounded-full border border-[#00D09C]/30 bg-[#00D09C]/15 px-2.5 py-0.5 text-[10px] font-bold text-[#008663] shrink-0"
                    title={ev.emailSentAt}
                  >
                    <MailCheck className="h-3 w-3 text-[#00A87E]" />
                    {t.dossier.emailSentBadge}
                  </span>
                )}
              </div>
            )}
            {isExpanded && ev.rubricTitle && (
              <p className="text-[11px] text-slate-500 pl-10">{ev.rubricTitle}</p>
            )}
          </div>

          {/* Right side: Semantic Score Badge + Subtle Expand/Collapse Indicator */}
          <div className="flex items-center justify-between sm:justify-end gap-2.5 shrink-0">
            {ev.source === 'official_term_grade' ? (
              <div className="flex flex-wrap items-center gap-1.5">
                {ev.officialIndicators &&
                  (['ZE', 'ENE', 'PE', 'OJ', 'OJE'] as const).map((indKey) => {
                    const val = ev.officialIndicators?.[indKey];
                    if (val === undefined) return null;
                    return (
                      <span
                        key={indKey}
                        title={getQualitativeTooltip(val)}
                        className={`rounded-full border px-2 py-0.5 text-[10px] font-extrabold ${getQualitativeBadgeClasses(
                          val
                        )}`}
                      >
                        {indKey}: {val ?? '—'}
                      </span>
                    );
                  })}
                <span
                  className={`rounded-full border px-3 py-1 text-xs font-extrabold ${getQualitativeBadgeClasses(
                    ev.qualitativeFinal
                  )}`}
                >
                  {ev.qualitativeFinal || t.subjects.terms.ungraded}
                </span>
              </div>
            ) : (
              <div
                className={`flex items-baseline gap-1 rounded-full border px-3.5 py-1 ${getScoreBadgeClasses(
                  ev.overallScore
                )}`}
              >
                <span className="text-base sm:text-lg font-extrabold tabular-nums">
                  {ev.overallScore.toFixed(1)}
                </span>
                <span className="text-[11px] font-bold opacity-75">/ 10</span>
              </div>
            )}

            {!forceExpandedForPrint && (
              <span
                className={`no-print inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-[11px] font-bold transition ${
                  isExpanded
                    ? 'bg-[#111A21] text-white'
                    : 'bg-[#F2F4F7] text-[#111A21] hover:bg-[#00D09C]/15 hover:text-[#008663]'
                }`}
              >
                <span>{isExpanded ? t.dossier.collapseReportBtn : t.dossier.viewReportBtn}</span>
                {isExpanded ? (
                  <ChevronUp className="h-3.5 w-3.5 text-[#00D09C]" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5" />
                )}
              </span>
            )}
          </div>
        </div>

        {/* Expandable Full Evaluation Report */}
        {isExpanded && (
          <div className="panel-slide-down">
            {/* Action Toolbar inside Expanded Report (Email Report, Edit Title/Date, Full Edit, Delete) */}
            <div className="no-print space-y-2.5 border-b border-slate-100 bg-[#F4F6F8]/70 px-4 sm:px-5 py-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setQuickEditId(ev.id);
                      setQuickEditTitle(ev.title);
                      setQuickEditDate(ev.date);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-full border border-[#111A21]/10 bg-white px-3 py-1.5 text-[11px] font-bold text-[#111A21] hover:bg-[#F2F4F7] transition"
                  >
                    <Calendar className="h-3.5 w-3.5 text-[#00A87E]" />
                    {t.dossier.quickEditMetaBtn}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleStartEditEval(ev)}
                    className="inline-flex items-center gap-1.5 rounded-full bg-[#111A21] px-3.5 py-1.5 text-[11px] font-bold text-white hover:bg-[#18222B] transition"
                  >
                    <Pencil className="h-3.5 w-3.5 text-[#00D09C]" />
                    {t.dossier.editEvaluation}
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => handleConfirmDeleteEval(ev)}
                  className="inline-flex items-center gap-1 rounded-full border border-[#E55353]/30 bg-[#E55353]/10 px-3 py-1.5 text-[11px] font-bold text-[#C93B3B] hover:bg-[#E55353]/20 transition"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  {t.dossier.deleteEvaluation}
                </button>
              </div>

              <EmailReportButtons
                student={student}
                studentName={student.fullName}
                studentEmail={student.email}
                asignatura={resolveEvaluationSubject(ev)}
                testTitle={ev.title}
                language={ev.language}
                strengths={ev.strengths || []}
                improvements={ev.improvements || []}
                linguisticCorrections={ev.linguisticCorrections || []}
                feedbackSummary={ev.feedbackSummary || ''}
                emailSentAt={ev.emailSentAt}
                onEmailSent={(sentAt) =>
                  onUpdateEvaluation(student.id, {
                    ...ev,
                    emailSentAt: sentAt,
                  })
                }
                onEditStudentEmail={() => onEditStudent(student)}
                onNotify={onNotify}
                t={t}
                compact
              />
            </div>

            {/* Card Detailed Body: 2-column split viewer when reference test or student photos exist */}
            {hasOriginalMaterials ? (
              <div className="grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-slate-200/80">
                {/* LEFT COLUMN: Original Test (Reading + Questions) & Student's Handwritten Sheet */}
                <div className="lg:col-span-5 bg-slate-50/60 p-5 space-y-5">
                  <h4 className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-indigo-800">
                    <Images className="h-4 w-4 text-indigo-600" />
                    {t.dossier.originalMaterialsCol}
                  </h4>

                  {/* Reference Test / Reading Prompt */}
                  {((ev.pruebaImagenes && ev.pruebaImagenes.length > 0) || ev.context?.trim()) && (
                    <div className="print-avoid-break space-y-2.5">
                      <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                        {t.dossier.referenceTestSection}
                      </p>

                      {ev.pruebaImagenes && ev.pruebaImagenes.length > 0 && (
                        <div className="grid grid-cols-2 gap-2.5">
                          {ev.pruebaImagenes.map((img, idx) => (
                            <button
                              key={img.id}
                              type="button"
                              onClick={() => openLightboxForEvaluation(ev, img.dataUrl)}
                              className="group relative overflow-hidden rounded-xl border border-indigo-200 bg-white text-left shadow-2xs transition hover:border-indigo-500 hover:shadow-sm"
                            >
                              <div className="relative aspect-[4/3] w-full bg-slate-100">
                                <img
                                  src={img.dataUrl}
                                  alt={img.name}
                                  className="h-full w-full object-cover transition group-hover:scale-105"
                                />
                                <span className="absolute left-1.5 top-1.5 rounded-md bg-indigo-700/90 px-1.5 py-0.5 font-mono text-[10px] font-bold text-white">
                                  Ref #{idx + 1}
                                </span>
                                <span className="no-print absolute inset-0 flex items-center justify-center bg-slate-900/0 group-hover:bg-slate-900/35 transition">
                                  <span className="inline-flex items-center gap-1 rounded-lg bg-white/95 px-2 py-1 text-[10px] font-bold text-slate-900 opacity-0 group-hover:opacity-100 shadow-sm transition">
                                    <ZoomIn className="h-3 w-3 text-indigo-600" />
                                    {t.dossier.zoomHint}
                                  </span>
                                </span>
                              </div>
                              <p className="truncate px-2 py-1 text-[10px] font-medium text-slate-600">
                                {img.name}
                              </p>
                            </button>
                          ))}
                        </div>
                      )}

                      {ev.context?.trim() && (
                        <div className="rounded-xl border border-indigo-100 bg-white p-3.5 text-xs leading-relaxed text-slate-700 whitespace-pre-wrap max-h-60 overflow-y-auto print:max-h-none">
                          {ev.context}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Student's Handwritten Sheet(s) */}
                  {ev.studentImages && ev.studentImages.length > 0 && (
                    <div className="print-avoid-break space-y-2.5">
                      <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                        {t.dossier.studentSheetSection}
                      </p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2 gap-2.5">
                        {ev.studentImages.map((img, idx) => (
                          <button
                            key={img.id}
                            type="button"
                            onClick={() => openLightboxForEvaluation(ev, img.dataUrl)}
                            className="group relative overflow-hidden rounded-xl border border-emerald-200 bg-white text-left shadow-2xs transition hover:border-emerald-500 hover:shadow-sm"
                          >
                            <div className="relative aspect-[3/4] w-full bg-slate-100">
                              <img
                                src={img.dataUrl}
                                alt={img.name}
                                className="h-full w-full object-cover transition group-hover:scale-105"
                              />
                              <span className="absolute left-1.5 top-1.5 rounded-md bg-emerald-700/90 px-1.5 py-0.5 font-mono text-[10px] font-bold text-white">
                                #{idx + 1}
                              </span>
                              <span className="no-print absolute inset-0 flex items-center justify-center bg-slate-900/0 group-hover:bg-slate-900/35 transition">
                                <span className="inline-flex items-center gap-1 rounded-lg bg-white/95 px-2 py-1 text-[10px] font-bold text-slate-900 opacity-0 group-hover:opacity-100 shadow-sm transition">
                                  <ZoomIn className="h-3 w-3 text-emerald-600" />
                                  {t.dossier.zoomHint}
                                </span>
                              </span>
                            </div>
                            <p className="truncate px-2 py-1 text-[10px] font-medium text-slate-600">
                              {img.name}
                            </p>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {/* RIGHT COLUMN: Full Evaluation Breakdown */}
                <div className="lg:col-span-7 p-5 sm:p-6">
                  {evaluationBreakdownContent}
                </div>
              </div>
            ) : (
              <div className="p-5 sm:p-6">{evaluationBreakdownContent}</div>
            )}

            {/* Bottom Collapse Button inside Expanded Report */}
            {!forceExpandedForPrint && (
              <div className="no-print flex justify-end border-t border-slate-100 bg-slate-50/70 px-5 py-2.5">
                <button
                  type="button"
                  onClick={() => togglePruebaExpanded(ev.id)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-100 transition"
                >
                  <ChevronUp className="h-3.5 w-3.5" />
                  {t.dossier.collapseReportBtn}
                </button>
              </div>
            )}
          </div>
        )}
      </article>
    );
  };

  return (
    <div className={`space-y-6 ${printOnlyBoletin ? 'print-only-boletin' : ''}`}>
      {/* Top Action Bar */}
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 rounded-full bg-[#111A21] px-4 py-2 text-xs font-bold text-white shadow-xs hover:bg-[#18222B] transition"
        >
          <ArrowLeft className="h-4 w-4 text-[#00D09C]" />
          {t.dossier.backToList.replace(/^←\s*/, '')}
        </button>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onEditStudent(student)}
            className="inline-flex items-center gap-1.5 rounded-full border border-[#111A21]/10 bg-white px-4 py-2 text-xs font-bold text-[#111A21] hover:bg-[#F2F4F7] transition"
          >
            <Pencil className="h-3.5 w-3.5 text-slate-500" />
            {t.dossier.editStudent}
          </button>

          <button
            type="button"
            onClick={() => onGoToEvaluate(student.id)}
            className="inline-flex items-center gap-1.5 rounded-full bg-[#00D09C] px-4.5 py-2 text-xs font-extrabold text-[#0B1F1A] shadow-sm shadow-[#00D09C]/25 hover:bg-[#00B588] transition"
          >
            <Sparkles className="h-3.5 w-3.5" />
            {t.dossier.goToEvaluate}
          </button>

          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-full bg-[#111A21] px-4 py-2 text-xs font-bold text-white shadow-xs hover:bg-[#18222B] transition"
          >
            <Printer className="h-3.5 w-3.5 text-[#00D09C]" />
            {t.dossier.printPdf}
          </button>
        </div>
      </div>

      {/* Dedicated Formal A4 Print Header (only visible when printing full dossier, scoped to active subject) */}
      <div className="hidden print:block dossier-non-boletin border-b-2 border-[#111A21] pb-4 mb-2">
        <div className="flex items-end justify-between gap-4">
          <div className="space-y-1">
            <p className="text-[10px] font-bold uppercase tracking-wider text-[#008663]">
              {t.curriculumBadge} · {activeSubjectLabel}
            </p>
            <h1 className="text-xl font-extrabold text-[#111A21]">
              {t.dossier.printFormalTitle} ({activeSubjectLabel})
            </h1>
            <p className="text-xs text-slate-700">
              <strong>{student.fullName}</strong> ({student.code}) · {t.dossier.printCourseLabel} ·{' '}
              {group ? `${group.name} (${group.academicYear})` : 'LH6'}
            </p>
            <p className="text-[11px] text-slate-500">
              {t.dossier.printIssueDateLabel}:{' '}
              {new Date().toLocaleDateString(lang === 'eu' ? 'eu-ES' : 'es-ES', {
                year: 'numeric',
                month: 'long',
                day: 'numeric',
              })}
            </p>
          </div>
          <div className="flex items-center gap-2.5 text-center shrink-0">
            {isLangSubject ? (
              <>
                <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5">
                  <p className="text-[9px] font-bold uppercase text-slate-600">{t.dossier.readingAvg}</p>
                  <p className="text-sm font-extrabold text-[#111A21] tabular-nums">
                    {readingAvg !== null ? `${readingAvg.toFixed(1)}/10` : '—'}
                  </p>
                </div>
                <div className="rounded-xl border border-[#00D09C]/35 bg-[#00D09C]/10 px-3 py-1.5">
                  <p className="text-[9px] font-bold uppercase text-[#008663]">{t.dossier.writingAvg}</p>
                  <p className="text-sm font-extrabold text-[#0B5A46] tabular-nums">
                    {writingAvg !== null ? `${writingAvg.toFixed(1)}/10` : '—'}
                  </p>
                </div>
              </>
            ) : (
              <div className="rounded-xl border border-[#00D09C]/35 bg-[#00D09C]/10 px-3.5 py-1.5">
                <p className="text-[9px] font-bold uppercase text-[#008663]">{t.reports.colGlobal}</p>
                <p className="text-sm font-extrabold text-[#0B5A46] tabular-nums">
                  {activeTermIndicators.hasOfficialRecord && activeTermIndicators.finalLabel
                    ? activeTermIndicators.finalLabel
                    : subjectAvg !== null
                      ? `${subjectAvg.toFixed(1)}/10`
                      : activeTermIndicators.finalLabel || '—'}
                </p>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Dark Charcoal Full-Width Student Hero Card (Clean Header without student code/class + Prominent Globala) */}
      <div className="no-print dossier-non-boletin rounded-3xl bg-[#111A21] p-6 text-white shadow-lg shadow-[#111A21]/10 space-y-5">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-start gap-4 min-w-0">
            <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-[#00D09C] text-xl font-extrabold text-[#0B1F1A] shadow-sm">
              {getInitials(student.fullName)}
            </div>
            <div className="min-w-0 space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-2xl font-extrabold tracking-tight text-white break-words">
                  {student.fullName}
                </h2>
                {subjectTrend.direction !== 'none' && subjectTrend.delta !== null && (
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-extrabold tabular-nums ${
                      subjectTrend.direction === 'up'
                        ? 'bg-[#00D09C]/20 text-[#00D09C]'
                        : subjectTrend.direction === 'down'
                          ? 'bg-[#E55353]/25 text-[#FF8C8C]'
                          : 'bg-white/10 text-slate-300'
                    }`}
                  >
                    {subjectTrend.direction === 'up'
                      ? `↗ ${t.reports.trendUp} (+${subjectTrend.delta.toFixed(1)})`
                      : subjectTrend.direction === 'down'
                        ? `↘ ${t.reports.trendDown} (${subjectTrend.delta.toFixed(1)})`
                        : `→ ${t.reports.trendStable} (${subjectTrend.delta.toFixed(1)})`}
                  </span>
                )}
                {student.pendingSubjects?.euskera && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/40 bg-amber-400/15 px-2.5 py-0.5 text-[11px] font-bold text-amber-200">
                    <AlertTriangle className="h-3 w-3 text-amber-300 shrink-0" />
                    {t.studentForm.pendingBadgeEu(student.pendingSubjects.euskera)}
                  </span>
                )}
                {student.pendingSubjects?.lengua && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/40 bg-amber-400/15 px-2.5 py-0.5 text-[11px] font-bold text-amber-200">
                    <AlertTriangle className="h-3 w-3 text-amber-300 shrink-0" />
                    {t.studentForm.pendingBadgeEs(student.pendingSubjects.lengua)}
                  </span>
                )}
              </div>

              {student.email && (
                <p className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-300">
                  <Mail className="h-3.5 w-3.5 text-[#00D09C] shrink-0" />
                  <span className="truncate">{student.email}</span>
                </p>
              )}

              {/* Pedagogical Tags */}
              {student.tags.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                  <Tag className="h-3.5 w-3.5 text-slate-400" />
                  {student.tags.map((tag) => {
                    const disp = getTagDisplay(tag, lang);
                    return (
                      <span
                        key={tag}
                        className="rounded-full bg-[#18222B] border border-white/10 px-2.5 py-0.5 text-[11px] font-semibold text-slate-200"
                      >
                        {disp.label}
                      </span>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Prominent Globala Spotlight for Active Ingurune / Matematika Subject */}
          {!isLangSubject && (
            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <div className="rounded-2xl border border-[#00D09C]/50 bg-[#00D09C]/15 px-4 py-2.5 text-center min-w-[130px]">
                <p className="text-[10px] font-extrabold uppercase tracking-wider text-[#00D09C]">
                  {t.reports.colGlobal} · {activeSubjectLabel}
                </p>
                <p className="mt-0.5 text-lg font-extrabold text-white leading-tight tabular-nums">
                  {activeTermIndicators.hasOfficialRecord &&
                  activeTermIndicators.finalLabel &&
                  (termFilter === '1eb' || activeTermIndicators.globalNumeric === null)
                    ? activeTermIndicators.finalLabel
                    : activeTermIndicators.globalNumeric !== null
                      ? `${activeTermIndicators.globalNumeric.toFixed(1)} / 10`
                      : subjectAvg !== null
                        ? `${subjectAvg.toFixed(1)} / 10`
                        : activeTermIndicators.finalLabel || '—'}
                </p>
                {activeTermIndicators.finalIsProposal && activeTermIndicators.finalLabel && (
                  <p className="text-[10px] font-bold text-[#00D09C]/90">
                    {activeTermIndicators.globalCode ? `${activeTermIndicators.globalCode} · ` : ''}
                    {activeTermIndicators.finalLabel}
                  </p>
                )}
                {activeTermIndicators.partialAxisWarning && (
                  <p className="mt-0.5 text-[9px] font-bold text-amber-300">
                    {activeTermIndicators.partialAxisWarning === 'OJ_ONLY'
                      ? lang === 'eu'
                        ? '⚠ OJ bakarrik (OJE falta)'
                        : '⚠ Solo OJ (falta OJE)'
                      : lang === 'eu'
                        ? '⚠ OJE bakarrik (OJ falta)'
                        : '⚠ Solo OJE (falta OJ)'}
                  </p>
                )}
              </div>

              {activeSubject === 'ingurune' ? (
                <div className="flex items-center gap-2">
                  <div
                    className="rounded-2xl border border-white/10 bg-[#18222B] px-3.5 py-2.5 text-center min-w-[66px]"
                    title={t.subjects.terms.ojFull}
                  >
                    <p className="text-[10px] font-extrabold uppercase text-slate-400">
                      {t.subjects.studentColumns.oj}
                    </p>
                    <p className="mt-0.5 text-base font-extrabold text-white">
                      {activeTermIndicators.OJ.code ?? '—'}
                    </p>
                  </div>
                  <div
                    className="rounded-2xl border border-white/10 bg-[#18222B] px-3.5 py-2.5 text-center min-w-[66px]"
                    title={t.subjects.terms.ojeFull}
                  >
                    <p className="text-[10px] font-extrabold uppercase text-slate-400">
                      {t.subjects.studentColumns.oje}
                    </p>
                    <p className="mt-0.5 text-base font-extrabold text-white">
                      {activeTermIndicators.OJE.code ?? '—'}
                    </p>
                  </div>
                </div>
              ) : (
                <div className="flex items-center gap-2">
                  <div
                    className="rounded-2xl border border-white/10 bg-[#18222B] px-3 py-2.5 text-center min-w-[60px]"
                    title={t.subjects.terms.eneFull}
                  >
                    <p className="text-[10px] font-extrabold uppercase text-slate-400">ENE</p>
                    <p className="mt-0.5 text-base font-extrabold text-white">
                      {activeTermIndicators.ENE.code ?? '—'}
                    </p>
                  </div>
                  <div
                    className="rounded-2xl border border-white/10 bg-[#18222B] px-3 py-2.5 text-center min-w-[60px]"
                    title={t.subjects.terms.peFull}
                  >
                    <p className="text-[10px] font-extrabold uppercase text-slate-400">PE</p>
                    <p className="mt-0.5 text-base font-extrabold text-white">
                      {activeTermIndicators.PE.code ?? '—'}
                    </p>
                  </div>
                  <div
                    className="rounded-2xl border border-white/10 bg-[#18222B] px-3 py-2.5 text-center min-w-[60px]"
                    title={t.subjects.terms.zeFull}
                  >
                    <p className="text-[10px] font-extrabold uppercase text-slate-400">ZE</p>
                    <p className="mt-0.5 text-base font-extrabold text-white">
                      {activeTermIndicators.ZE.code ?? '—'}
                    </p>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* INDEPENDENT SUBJECT SUMMARY BLOCK(S) — Strictly scoped to teacher's allowed subject(s) in this class */}
        <div
          className={`grid grid-cols-1 ${
            allowedSubjects.length >= 2 ? 'sm:grid-cols-2' : ''
          } ${allowedSubjects.length >= 3 ? 'lg:grid-cols-3' : ''} gap-3`}
        >
            {allowedSubjects.map((subj) => {
              const list = evalsBySubject[subj] || [];
              const globalScore = computeAvg(list);
              const isSelected = activeSubject === subj;
              const subjTermInd = computeTermIndicatorSummary(
                student.evaluations || [],
                subj,
                termFilter
              );

              const col2Label = t.reports.readingSeries;
              const col2Val = computeAvg(list.filter((e) => e.type === 'reading'));
              const col3Label = t.reports.writingSeries;
              const col3Val = computeAvg(list.filter((e) => e.type === 'writing'));

              const formatGlobalDisplay = () => {
                if (
                  subjTermInd.hasOfficialRecord &&
                  subjTermInd.finalLabel &&
                  (termFilter === '1eb' || globalScore === null)
                ) {
                  return subjTermInd.finalLabel;
                }
                if (globalScore !== null) return `${globalScore.toFixed(1)}`;
                if (subjTermInd.finalLabel) return subjTermInd.finalLabel;
                return '—';
              };

              return (
                <button
                  key={subj}
                  type="button"
                  onClick={() => handleSelectSubject(subj)}
                  className={`rounded-2xl border p-4 text-left transition ${
                    isSelected
                      ? 'border-[#00D09C] bg-[#18222B] shadow-sm'
                      : 'border-white/10 bg-[#18222B]/60 hover:border-white/25'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 mb-2.5">
                    <span className="text-xs font-extrabold text-[#00D09C]">
                      {getSubjectLabel(subj, lang)}
                    </span>
                    <span className="rounded-full bg-white/10 px-2.5 py-0.5 text-[10px] font-extrabold text-white tabular-nums">
                      {list.length}
                    </span>
                  </div>

                  {subj === 'ingurune' ? (
                    <div className="grid grid-cols-12 gap-1.5 text-center">
                      <div className="col-span-6 rounded-xl bg-[#111A21] px-2.5 py-1.5">
                        <p className="text-[9px] font-bold uppercase text-slate-400">
                          {t.reports.colGlobal}
                        </p>
                        <p className="text-xs font-extrabold text-[#00D09C] tabular-nums">
                          {formatGlobalDisplay()}
                        </p>
                      </div>
                      <div className="col-span-3 rounded-xl bg-[#111A21] px-2 py-1.5">
                        <p className="text-[9px] font-bold uppercase text-slate-400">
                          {t.subjects.studentColumns.oj}
                        </p>
                        <p className="text-xs font-extrabold text-white tabular-nums">
                          {subjTermInd.OJ.code ?? '—'}
                        </p>
                      </div>
                      <div className="col-span-3 rounded-xl bg-[#111A21] px-2 py-1.5">
                        <p className="text-[9px] font-bold uppercase text-slate-400">
                          {t.subjects.studentColumns.oje}
                        </p>
                        <p className="text-xs font-extrabold text-white tabular-nums">
                          {subjTermInd.OJE.code ?? '—'}
                        </p>
                      </div>
                    </div>
                  ) : subj === 'matematika' ? (
                    <div className="grid grid-cols-12 gap-1.5 text-center">
                      <div className="col-span-6 rounded-xl bg-[#111A21] px-2.5 py-1.5">
                        <p className="text-[9px] font-bold uppercase text-slate-400">
                          {t.reports.colGlobal}
                        </p>
                        <p className="text-xs font-extrabold text-[#00D09C] tabular-nums">
                          {formatGlobalDisplay()}
                        </p>
                      </div>
                      <div className="col-span-2 rounded-xl bg-[#111A21] px-1.5 py-1.5">
                        <p className="text-[8px] font-bold uppercase text-slate-400">ENE</p>
                        <p className="text-xs font-extrabold text-white tabular-nums">
                          {subjTermInd.ENE.code ?? '—'}
                        </p>
                      </div>
                      <div className="col-span-2 rounded-xl bg-[#111A21] px-1.5 py-1.5">
                        <p className="text-[8px] font-bold uppercase text-slate-400">PE</p>
                        <p className="text-xs font-extrabold text-white tabular-nums">
                          {subjTermInd.PE.code ?? '—'}
                        </p>
                      </div>
                      <div className="col-span-2 rounded-xl bg-[#111A21] px-1.5 py-1.5">
                        <p className="text-[8px] font-bold uppercase text-slate-400">ZE</p>
                        <p className="text-xs font-extrabold text-white tabular-nums">
                          {subjTermInd.ZE.code ?? '—'}
                        </p>
                      </div>
                    </div>
                  ) : (
                    <div className="grid grid-cols-3 gap-2 text-center">
                      <div className="rounded-xl bg-[#111A21] px-2.5 py-1.5">
                        <p className="text-[9px] font-bold text-slate-400 truncate">
                          {t.reports.colGlobal}
                        </p>
                        <p className="text-base font-extrabold text-[#00D09C] tabular-nums">
                          {globalScore !== null ? globalScore.toFixed(1) : '—'}
                        </p>
                      </div>
                      <div className="rounded-xl bg-[#111A21] px-2.5 py-1.5">
                        <p className="text-[9px] font-bold text-slate-400 truncate">{col2Label}</p>
                        <p className="text-base font-extrabold text-white tabular-nums">
                          {col2Val !== null ? col2Val.toFixed(1) : '—'}
                        </p>
                      </div>
                      <div className="rounded-xl bg-[#111A21] px-2.5 py-1.5">
                        <p className="text-[9px] font-bold text-slate-400 truncate">{col3Label}</p>
                        <p className="text-base font-extrabold text-white tabular-nums">
                          {col3Val !== null ? col3Val.toFixed(1) : '—'}
                        </p>
                      </div>
                    </div>
                  )}
                </button>
              );
            })}
          </div>

        {/* Pedagogical Notes Strip (if any) */}
        {student.notes && (
          <div className="rounded-2xl bg-[#18222B] border border-white/[0.06] px-4 py-3 text-xs leading-relaxed text-slate-200">
            <strong className="text-[#00D09C]">{t.dossier.notes}: </strong>
            {student.notes}
          </div>
        )}
      </div>

      {/* Primary Subject Tabs Bar (shown when teacher teaches >1 subject in this class) */}
      {allowedSubjects.length > 1 && (
        <div
          className={`no-print dossier-non-boletin grid grid-cols-2 ${
            allowedSubjects.length >= 3 ? 'sm:grid-cols-3' : ''
          } gap-2.5`}
        >
          {allowedSubjects.map((subj) => {
            const list = evalsBySubject[subj] || [];
            const selected = activeSubject === subj;
            return (
              <button
                key={subj}
                type="button"
                onClick={() => handleSelectSubject(subj)}
                className={`flex items-center justify-between rounded-2xl border px-4 py-3 text-left transition ${
                  selected
                    ? subj === 'castellano'
                      ? 'border-[#111A21] bg-[#111A21] text-white shadow-sm'
                      : 'border-[#00D09C] bg-[#00D09C] text-[#0B1F1A] shadow-sm'
                    : 'border-[#111A21]/[0.06] bg-white text-[#111A21] hover:bg-[#F2F4F7]'
                }`}
              >
                <span className="text-xs sm:text-sm font-extrabold truncate">
                  {getSubjectLabel(subj, lang)}
                </span>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-xs font-extrabold tabular-nums ${
                    selected
                      ? subj === 'castellano'
                        ? 'bg-[#00D09C]/20 text-[#00D09C]'
                        : 'bg-[#0B1F1A]/15 text-[#0B1F1A]'
                      : 'bg-[#F2F4F7] text-[#111A21]'
                  }`}
                >
                  {list.length}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* Term Filter Bar (Guztiak / 1. Ebaluazioa / 2. Ebaluazioa / 3. Ebaluazioa) */}
      <div className="no-print dossier-non-boletin flex flex-wrap items-center gap-1.5 rounded-2xl bg-white px-4 py-2.5 shadow-[0_1px_8px_rgba(17,26,33,0.04)] border border-[#111A21]/[0.05]">
        <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-400 mr-1.5">
          {t.subjects.terms.filterLabel}:
        </span>
        {(['all', ...EVALUATION_TERMS] as TermFilterValue[]).map((termVal) => {
          const active = termFilter === termVal;
          const label =
            termVal === 'all' ? t.subjects.terms.all : getTermLabel(termVal, lang, false);
          return (
            <button
              key={termVal}
              type="button"
              onClick={() => setTermFilter(termVal)}
              className={`rounded-full px-3 py-1.5 text-xs font-extrabold transition ${
                active
                  ? 'bg-[#111A21] text-[#00D09C] shadow-xs'
                  : 'bg-[#F2F4F7] text-slate-600 hover:bg-[#E6EAF0] hover:text-[#111A21]'
              }`}
            >
              {label}
            </button>
          );
        })}
      </div>

      {/* MODULE 4: Chronological Evolution Line Chart + Competency Radar / Subject Breakdown (scoped to active subject) */}
      <div className="dossier-non-boletin">
        <StudentEvolutionCharts
          evaluations={subjectEvals}
          subject={activeSubject}
          subjectLabel={activeSubjectLabel}
          lang={lang}
          t={t}
        />
      </div>

      {/* MODULE 4: AI Evolutionary Pedagogical Report & Printable A4 Boletín (scoped to active subject) */}
      <StudentEvolutionReportPanel
        student={student}
        group={group}
        subject={activeSubject}
        subjectEvaluations={subjectEvals}
        settings={settings}
        uiLang={lang}
        t={t}
        subjectAvg={subjectAvg}
        readingAvg={readingAvg}
        writingAvg={writingAvg}
        onReportPrintModeChange={setPrintOnlyBoletin}
        onNotify={onNotify}
      />

      {/* Subject-Native Classification Tabs:
          - Euskara / Castellano: Irakurmena vs Idazmena (+ Proba guztiak)
          - Ingurune: 4 curricular topics (+ Proba guztiak)
          - Matematika: 3 textbook blocks (+ Proba guztiak) */}
      {isLangSubject ? (
        <div className="no-print grid grid-cols-1 md:grid-cols-12 gap-3">
          <button
            type="button"
            onClick={() => setActiveBlock('reading')}
            className={`md:col-span-5 flex items-center justify-between rounded-2xl border px-5 py-4 text-left transition ${
              activeBlock === 'reading'
                ? 'border-[#111A21] bg-[#111A21] text-white shadow-sm'
                : 'border-[#111A21]/[0.06] bg-white text-[#111A21] hover:bg-[#F2F4F7]'
            }`}
          >
            <div className="flex items-center gap-3 min-w-0">
              <span
                className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                  activeBlock === 'reading'
                    ? 'bg-[#00D09C] text-[#0B1F1A]'
                    : 'bg-[#F2F4F7] text-[#111A21]'
                }`}
              >
                <BookOpen className="h-5 w-5" />
              </span>
              <span className="text-sm font-extrabold truncate">{t.dossier.tabReading}</span>
            </div>
            <span
              className={`ml-2 rounded-full px-2.5 py-0.5 text-xs font-extrabold tabular-nums ${
                activeBlock === 'reading'
                  ? 'bg-[#00D09C]/20 text-[#00D09C]'
                  : 'bg-[#F2F4F7] text-[#111A21]'
              }`}
            >
              {readingEvals.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveBlock('writing')}
            className={`md:col-span-5 flex items-center justify-between rounded-2xl border px-5 py-4 text-left transition ${
              activeBlock === 'writing'
                ? 'border-[#00D09C] bg-[#00D09C] text-[#0B1F1A] shadow-sm'
                : 'border-[#111A21]/[0.06] bg-white text-[#111A21] hover:bg-[#F2F4F7]'
            }`}
          >
            <div className="flex items-center gap-3 min-w-0">
              <span
                className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                  activeBlock === 'writing'
                    ? 'bg-[#111A21] text-[#00D09C]'
                    : 'bg-[#00D09C]/15 text-[#008663]'
                }`}
              >
                <PenTool className="h-5 w-5" />
              </span>
              <span className="text-sm font-extrabold truncate">{t.dossier.tabWriting}</span>
            </div>
            <span
              className={`ml-2 rounded-full px-2.5 py-0.5 text-xs font-extrabold tabular-nums ${
                activeBlock === 'writing'
                  ? 'bg-[#0B1F1A]/15 text-[#0B1F1A]'
                  : 'bg-[#F2F4F7] text-[#111A21]'
              }`}
            >
              {writingEvals.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveBlock('all')}
            className={`md:col-span-2 flex items-center justify-center gap-2 rounded-2xl border px-4 py-4 text-xs font-extrabold transition ${
              activeBlock === 'all'
                ? 'border-[#111A21] bg-[#111A21] text-white shadow-sm'
                : 'border-[#111A21]/[0.06] bg-white text-[#111A21] hover:bg-[#F2F4F7]'
            }`}
          >
            <span>{t.dossier.tabAll}</span>
            <span
              className={`rounded-full px-2 py-0.5 text-[11px] tabular-nums ${
                activeBlock === 'all' ? 'bg-[#00D09C] text-[#0B1F1A]' : 'bg-[#F2F4F7] text-[#111A21]'
              }`}
            >
              {subjectEvals.length}
            </span>
          </button>
        </div>
      ) : activeSubject === 'ingurune' ? (
        <div className="no-print grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
          <button
            type="button"
            onClick={() => setActiveInguruneTopicFilter('all')}
            className={`flex items-center justify-between gap-2 rounded-2xl border px-4 py-3.5 text-left transition ${
              activeInguruneTopicFilter === 'all'
                ? 'border-[#111A21] bg-[#111A21] text-white shadow-sm'
                : 'border-[#111A21]/[0.06] bg-white text-[#111A21] hover:bg-[#F2F4F7]'
            }`}
          >
            <span className="text-xs font-extrabold truncate">{t.dossier.tabAll}</span>
            <span
              className={`rounded-full px-2 py-0.5 text-[11px] font-extrabold tabular-nums ${
                activeInguruneTopicFilter === 'all'
                  ? 'bg-[#00D09C] text-[#0B1F1A]'
                  : 'bg-[#F2F4F7] text-[#111A21]'
              }`}
            >
              {subjectEvals.length}
            </span>
          </button>
          {INGURUNE_TOPICS.map((topic) => {
            const count = subjectEvals.filter(
              (ev) => (ev.inguruneTopicId || 'europa_migrazioak') === topic.id
            ).length;
            const active = activeInguruneTopicFilter === topic.id;
            return (
              <button
                key={topic.id}
                type="button"
                onClick={() => setActiveInguruneTopicFilter(topic.id)}
                className={`flex items-center justify-between gap-2 rounded-2xl border px-3.5 py-3.5 text-left transition ${
                  active
                    ? 'border-[#00D09C] bg-[#00D09C] text-[#0B1F1A] shadow-sm'
                    : 'border-[#111A21]/[0.06] bg-white text-[#111A21] hover:bg-[#F2F4F7]'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <Leaf
                    className={`h-4 w-4 shrink-0 ${
                      active ? 'text-[#0B1F1A]' : 'text-[#00A87E]'
                    }`}
                  />
                  <span className="text-xs font-extrabold leading-tight line-clamp-2">
                    {topic.title}
                  </span>
                </div>
                <span
                  className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-extrabold tabular-nums ${
                    active ? 'bg-[#0B1F1A]/15 text-[#0B1F1A]' : 'bg-[#F2F4F7] text-[#111A21]'
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>
      ) : (
        <div className="no-print grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          <button
            type="button"
            onClick={() => setActiveMathBlockFilter('all')}
            className={`flex items-center justify-between gap-2 rounded-2xl border px-4 py-3.5 text-left transition ${
              activeMathBlockFilter === 'all'
                ? 'border-[#111A21] bg-[#111A21] text-white shadow-sm'
                : 'border-[#111A21]/[0.06] bg-white text-[#111A21] hover:bg-[#F2F4F7]'
            }`}
          >
            <span className="text-xs font-extrabold truncate">{t.dossier.tabAll}</span>
            <span
              className={`rounded-full px-2 py-0.5 text-[11px] font-extrabold tabular-nums ${
                activeMathBlockFilter === 'all'
                  ? 'bg-[#00D09C] text-[#0B1F1A]'
                  : 'bg-[#F2F4F7] text-[#111A21]'
              }`}
            >
              {subjectEvals.length}
            </span>
          </button>
          {MATH_TOPIC_BLOCKS.map((block) => {
            const count = subjectEvals.filter(
              (ev) =>
                ev.source !== 'official_term_grade' &&
                resolveMathBlockNumber(ev) === block.blockNumber
            ).length;
            const active = activeMathBlockFilter === block.blockNumber;
            return (
              <button
                key={block.blockNumber}
                type="button"
                onClick={() => setActiveMathBlockFilter(block.blockNumber)}
                className={`flex items-center justify-between gap-2 rounded-2xl border px-3.5 py-3.5 text-left transition ${
                  active
                    ? 'border-[#00D09C] bg-[#00D09C] text-[#0B1F1A] shadow-sm'
                    : 'border-[#111A21]/[0.06] bg-white text-[#111A21] hover:bg-[#F2F4F7]'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <Calculator
                    className={`h-4 w-4 shrink-0 ${
                      active ? 'text-[#0B1F1A]' : 'text-[#111A21]'
                    }`}
                  />
                  <span className="text-xs font-extrabold leading-tight line-clamp-2">
                    {block.label}
                  </span>
                </div>
                <span
                  className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-extrabold tabular-nums ${
                    active ? 'bg-[#0B1F1A]/15 text-[#0B1F1A]' : 'bg-[#F2F4F7] text-[#111A21]'
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* Screen View: Active Category Cards (Compact Collapsed by Default + Expand/Collapse All Toolbar) */}
      <div className="space-y-3 print:hidden">
        {visibleEvals.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <p className="text-xs font-bold text-slate-500 tabular-nums">
              {visibleEvals.length} {t.dossier.evaluationsTitle.toLowerCase()}
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  const next: Record<string, boolean> = { ...expandedPruebaIds };
                  visibleEvals.forEach((ev) => {
                    next[ev.id] = true;
                  });
                  setExpandedPruebaIds(next);
                }}
                className="inline-flex items-center gap-1.5 rounded-full border border-[#111A21]/10 bg-white px-3.5 py-1.5 text-[11px] font-bold text-[#111A21] hover:bg-[#F2F4F7] transition"
              >
                <ChevronDown className="h-3.5 w-3.5 text-[#00A87E]" />
                {t.dossier.expandAllEvalsBtn}
              </button>
              <button
                type="button"
                onClick={() => setExpandedPruebaIds({})}
                className="inline-flex items-center gap-1.5 rounded-full border border-[#111A21]/10 bg-white px-3.5 py-1.5 text-[11px] font-bold text-slate-600 hover:bg-[#F2F4F7] transition"
              >
                <ChevronUp className="h-3.5 w-3.5" />
                {t.dossier.collapseAllEvalsBtn}
              </button>
            </div>
          </div>
        )}

        {subjectEvals.length === 0 ? (
          <div className="rounded-3xl bg-white px-6 py-14 text-center shadow-[0_2px_14px_rgba(17,26,33,0.05)] border border-[#111A21]/[0.05] space-y-3">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#111A21] text-[#00D09C]">
              <Sparkles className="h-7 w-7" />
            </div>
            <h3 className="text-base font-extrabold text-[#111A21]">
              {t.dossier.noEvalsForSubject(activeSubjectLabel)}
            </h3>
            <p className="mx-auto max-w-md text-xs leading-relaxed text-slate-500">
              {t.dossier.emptyEvalsDesc}
            </p>
            <button
              type="button"
              onClick={() => onGoToEvaluate(student.id)}
              className="mt-2 inline-flex items-center gap-2 rounded-full bg-[#00D09C] px-5 py-2.5 text-xs font-extrabold text-[#0B1F1A] shadow-sm hover:bg-[#00B588] transition"
            >
              <Sparkles className="h-4 w-4" />
              {t.dossier.goToEvaluate}
            </button>
          </div>
        ) : visibleEvals.length === 0 ? (
          <div className="rounded-3xl bg-white px-6 py-12 text-center shadow-[0_2px_14px_rgba(17,26,33,0.05)] border border-[#111A21]/[0.05] space-y-2">
            <p className="text-sm font-bold text-[#111A21]">{t.dossier.emptyCategoryDesc}</p>
            <button
              type="button"
              onClick={() => onGoToEvaluate(student.id)}
              className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-[#00D09C] px-4.5 py-2 text-xs font-extrabold text-[#0B1F1A] hover:bg-[#00B588]"
            >
              <Sparkles className="h-3.5 w-3.5" />
              {t.dossier.goToEvaluate}
            </button>
          </div>
        ) : (
          visibleEvals.map((ev) => renderEvaluationCard(ev, false))
        )}
      </div>

      {/* Print-Only Full Dossier (Prints expanded tests if user selected specific ones, or ALL full reports cleanly if none are toggled) */}
      {(() => {
        const hasManuallyExpanded = subjectEvals.some((ev) => Boolean(expandedPruebaIds[ev.id]));
        if (!isLangSubject) {
          const printAll = hasManuallyExpanded
            ? subjectEvals.filter((ev) => Boolean(expandedPruebaIds[ev.id]))
            : subjectEvals;
          return (
            <div className="dossier-non-boletin hidden print:block space-y-6">
              {printAll.length > 0 && (
                <div className="space-y-4">
                  <h3 className="text-base font-extrabold text-[#111A21] border-b-2 border-[#00D09C] pb-1">
                    {activeSubjectLabel} ({printAll.length})
                  </h3>
                  {printAll.map((ev) => renderEvaluationCard(ev, true))}
                </div>
              )}
            </div>
          );
        }

        const printReadingEvals = hasManuallyExpanded
          ? readingEvals.filter((ev) => Boolean(expandedPruebaIds[ev.id]))
          : readingEvals;
        const printWritingEvals = hasManuallyExpanded
          ? writingEvals.filter((ev) => Boolean(expandedPruebaIds[ev.id]))
          : writingEvals;

        return (
          <div className="dossier-non-boletin hidden print:block space-y-6">
            {printReadingEvals.length > 0 && (
              <div className="space-y-4">
                <h3 className="text-base font-extrabold text-indigo-900 border-b-2 border-indigo-200 pb-1">
                  {t.dossier.tabReading} ({printReadingEvals.length})
                </h3>
                {printReadingEvals.map((ev) => renderEvaluationCard(ev, true))}
              </div>
            )}
            {printWritingEvals.length > 0 && (
              <div className="space-y-4">
                <h3 className="text-base font-extrabold text-emerald-900 border-b-2 border-emerald-200 pb-1">
                  {t.dossier.tabWriting} ({printWritingEvals.length})
                </h3>
                {printWritingEvals.map((ev) => renderEvaluationCard(ev, true))}
              </div>
            )}
          </div>
        );
      })()}

      {/* Full-Screen Zoom Lightbox Modal for Test & Student Sheet Photos */}
      {lightbox && lightbox.images[lightbox.index] && (
        <div
          className="no-print fixed inset-0 z-[70] flex flex-col bg-[#111A21]/95 backdrop-blur-xs"
          onClick={() => setLightbox(null)}
        >
          {/* Lightbox Top Controls */}
          <div
            className="flex items-center justify-between gap-3 border-b border-white/10 px-5 py-3.5 text-white"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="min-w-0">
              <span className="rounded-full bg-[#00D09C]/20 px-2.5 py-0.5 text-[11px] font-bold text-[#00D09C]">
                {lightbox.images[lightbox.index].badge}
              </span>
              <p className="mt-1 truncate text-xs text-slate-300 tabular-nums">
                {lightbox.images[lightbox.index].caption} ({lightbox.index + 1} /{' '}
                {lightbox.images.length})
              </p>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  setLightbox((prev) =>
                    prev ? { ...prev, zoom: Math.max(0.75, prev.zoom - 0.25) } : null
                  )
                }
                className="rounded-full bg-white/10 p-2 hover:bg-white/20 transition"
                aria-label="Zoom out"
              >
                <ZoomOut className="h-4 w-4" />
              </button>
              <span className="min-w-12 text-center font-mono text-xs font-bold tabular-nums">
                {Math.round(lightbox.zoom * 100)}%
              </span>
              <button
                type="button"
                onClick={() =>
                  setLightbox((prev) =>
                    prev ? { ...prev, zoom: Math.min(2.5, prev.zoom + 0.25) } : null
                  )
                }
                className="rounded-full bg-white/10 p-2 hover:bg-white/20 transition"
                aria-label="Zoom in"
              >
                <ZoomIn className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setLightbox(null)}
                className="ml-2 rounded-full bg-white/15 p-2 hover:bg-[#E55353] transition"
                aria-label={t.dossier.close}
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Image Stage */}
          <div
            className="relative flex-1 overflow-auto flex items-center justify-center p-6"
            onClick={(e) => e.stopPropagation()}
          >
            {lightbox.images.length > 1 && (
              <button
                type="button"
                onClick={() =>
                  setLightbox((prev) =>
                    prev
                      ? {
                          ...prev,
                          index: (prev.index - 1 + prev.images.length) % prev.images.length,
                          zoom: 1,
                        }
                      : null
                  )
                }
                className="fixed left-4 top-1/2 -translate-y-1/2 z-10 rounded-full bg-white/15 p-3 text-white hover:bg-white/25 transition"
              >
                <ChevronLeft className="h-6 w-6" />
              </button>
            )}

            <img
              src={lightbox.images[lightbox.index].dataUrl}
              alt={lightbox.images[lightbox.index].caption}
              style={{
                transform: `scale(${lightbox.zoom})`,
                transformOrigin: 'center center',
              }}
              className="max-h-[80vh] max-w-full rounded-xl shadow-2xl transition-transform duration-150"
            />

            {lightbox.images.length > 1 && (
              <button
                type="button"
                onClick={() =>
                  setLightbox((prev) =>
                    prev ? { ...prev, index: (prev.index + 1) % prev.images.length, zoom: 1 } : null
                  )
                }
                className="fixed right-4 top-1/2 -translate-y-1/2 z-10 rounded-full bg-white/15 p-3 text-white hover:bg-white/25 transition"
              >
                <ChevronRight className="h-6 w-6" />
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
