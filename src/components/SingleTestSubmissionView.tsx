import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Calendar,
  BookOpen,
  PenTool,
  ClipboardCheck,
  FileText,
  ThumbsUp,
  TrendingUp,
  SpellCheck,
  MessageSquareHeart,
  Pencil,
  Trash2,
  Save,
  X,
  Images,
  ZoomIn,
  ZoomOut,
  ChevronLeft,
  ChevronRight,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  Mail,
  Leaf,
  Calculator,
} from 'lucide-react';
import type {
  AiEvaluationDraft,
  EvaluationRecord,
  Language,
  Rubric,
  Student,
} from '../types';
import type { Translations } from '../i18n/translations';
import {
  TEXT_TYPOLOGIES,
  getBaseRubric,
  getInguruneBaseRubric,
  getMathBaseRubric,
} from '../data/defaultRubrics';
import { getInguruneTopicTitle } from '../config/subjects';
import {
  getMathAxisLabel,
  getMathBlockByNumber,
  resolveMathBlockNumber,
} from '../config/mathTopics';
import { RUBRIC_LEVEL_BADGE_CLASSES } from '../utils/scoreStyles';
import {
  getSubjectLabel,
  isLanguageSubject,
  resolveEvaluationSubject,
} from '../utils/subjects';
import { EmailReportButtons } from './EmailReportButtons';
import { EvaluationEditorPanel } from './EvaluationEditorPanel';
import {
  getEvaluationTermByDate,
  getQualitativeBadgeClasses,
  getQualitativeTooltip,
  getTermLabel,
} from '../utils/evaluationTerms';

interface SingleTestSubmissionViewProps {
  student: Student;
  evaluation: EvaluationRecord;
  groupName: string;
  savedRubrics: Rubric[];
  lang: Language;
  t: Translations;
  onBack: () => void;
  onEditStudent: (student: Student) => void;
  onUpdateEvaluation: (studentId: string, updated: EvaluationRecord) => void;
  onDeleteEvaluation: (studentId: string, evaluationId: string) => void;
  onMarkEvaluationEmailSent: (studentId: string, evaluationId: string, sentAtIso: string) => void;
  onNotify: (message: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

function formatDisplayDate(isoDate: string): string {
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

export const SingleTestSubmissionView: React.FC<SingleTestSubmissionViewProps> = ({
  student,
  evaluation,
  groupName,
  savedRubrics,
  lang,
  t,
  onBack,
  onEditStudent,
  onUpdateEvaluation,
  onDeleteEvaluation,
  onMarkEvaluationEmailSent,
  onNotify,
}) => {
  const [isEditing, setIsEditing] = useState(false);
  const [editingTitle, setEditingTitle] = useState(evaluation.title);
  const [editingDate, setEditingDate] = useState(evaluation.date);
  const [editingManualScore, setEditingManualScore] = useState(String(evaluation.overallScore));
  const [editingManualNote, setEditingManualNote] = useState(
    evaluation.teacherNote || evaluation.feedbackSummary || ''
  );
  const [editingDraft, setEditingDraft] = useState<AiEvaluationDraft | null>(null);

  const [lightbox, setLightbox] = useState<{
    images: Array<{ dataUrl: string; caption: string; badge: string }>;
    index: number;
    zoom: number;
  } | null>(null);

  // Reset edit mode if viewing a different submission
  useEffect(() => {
    setIsEditing(false);
    setEditingDraft(null);
    setEditingTitle(evaluation.title);
    setEditingDate(evaluation.date);
  }, [evaluation.id]);

  useEffect(() => {
    if (!lightbox) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLightbox(null);
      if (e.key === 'ArrowRight' && lightbox.images.length > 1) {
        setLightbox((prev) =>
          prev ? { ...prev, index: (prev.index + 1) % prev.images.length, zoom: 1 } : null
        );
      }
      if (e.key === 'ArrowLeft' && lightbox.images.length > 1) {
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

  const subject = resolveEvaluationSubject(evaluation);
  const isManualOrScan =
    evaluation.source === 'manual' || evaluation.source === 'teacher_graded_scan';
  const typologyMeta = evaluation.typology
    ? TEXT_TYPOLOGIES.find((item) => item.id === evaluation.typology)
    : undefined;

  const activeRubric: Rubric = (() => {
    if (evaluation.rubricId) {
      const found = savedRubrics.find((r) => r.id === evaluation.rubricId);
      if (found) return found;
    }
    if (subject === 'ingurune') {
      return getInguruneBaseRubric(evaluation.inguruneTopicId);
    }
    if (subject === 'matematika') {
      return getMathBaseRubric(evaluation.mathAxis);
    }
    return getBaseRubric(evaluation.type, evaluation.language, evaluation.typology || 'narrative');
  })();

  const handleStartEdit = () => {
    setEditingTitle(evaluation.title);
    setEditingDate(evaluation.date);
    setEditingManualScore(String(evaluation.overallScore));
    setEditingManualNote(evaluation.teacherNote || evaluation.feedbackSummary || '');

    if (isManualOrScan && (!evaluation.criteriaResults || evaluation.criteriaResults.length === 0)) {
      setEditingDraft(null);
      setIsEditing(true);
      return;
    }

    const criteria =
      evaluation.criteriaResults && evaluation.criteriaResults.length > 0
        ? evaluation.criteriaResults.map((c) => ({ ...c }))
        : activeRubric.criteria.map((rc) => ({
            criterionId: rc.id,
            code: rc.code,
            name: rc.name,
            weight: rc.weight,
            level: (evaluation.criteriaScores?.[rc.id] || 3) as 1 | 2 | 3 | 4,
            justification: '',
          }));

    setEditingDraft({
      transcription: evaluation.transcription || evaluation.extractedText || '',
      criteria,
      finalScore: evaluation.overallScore,
      strengths:
        evaluation.strengths && evaluation.strengths.length > 0 ? [...evaluation.strengths] : [''],
      improvements:
        evaluation.improvements && evaluation.improvements.length > 0
          ? [...evaluation.improvements]
          : [''],
      linguisticCorrections: evaluation.linguisticCorrections
        ? evaluation.linguisticCorrections.map((lc) => ({ ...lc }))
        : [],
      studentFeedback: evaluation.feedbackSummary || '',
      ...(evaluation.pendingSubjectAssessment
        ? { pendingSubjectAssessment: { ...evaluation.pendingSubjectAssessment } }
        : {}),
      ...(evaluation.emailSentAt ? { emailSentAt: evaluation.emailSentAt } : {}),
    });
    setIsEditing(true);
  };

  const handleCancelEdit = () => {
    setIsEditing(false);
    setEditingDraft(null);
  };

  const handleCommitEdit = () => {
    if (!editingDraft) return;
    const nextScores: Record<string, number> = {};
    for (const c of editingDraft.criteria) {
      nextScores[c.criterionId] = c.level;
    }

    const updated: EvaluationRecord = {
      ...evaluation,
      title: editingTitle.trim() || evaluation.title,
      date: editingDate || evaluation.date,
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
      emailSentAt: editingDraft.emailSentAt || evaluation.emailSentAt,
    };

    onUpdateEvaluation(student.id, updated);
    setIsEditing(false);
    setEditingDraft(null);
  };

  const handleDeleteThisSubmission = () => {
    if (window.confirm(t.history.confirmSingleDelete(student.fullName, evaluation.title))) {
      onDeleteEvaluation(student.id, evaluation.id);
      onBack();
    }
  };

  const openLightbox = (targetDataUrl: string) => {
    const gallery: Array<{ dataUrl: string; caption: string; badge: string }> = [];
    (evaluation.pruebaImagenes || []).forEach((img, idx) => {
      gallery.push({
        dataUrl: img.dataUrl,
        caption: img.name,
        badge: `${t.dossier.referenceTestSection} #${idx + 1}`,
      });
    });
    (evaluation.studentImages || []).forEach((img, idx) => {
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

  const hasOriginalMaterials = Boolean(
    (evaluation.pruebaImagenes && evaluation.pruebaImagenes.length > 0) ||
      (evaluation.studentImages && evaluation.studentImages.length > 0) ||
      evaluation.context?.trim()
  );

  const modalityLabel = (() => {
    if (evaluation.source === 'official_term_grade') {
      return t.subjects.sourceBadges.officialTermGrade;
    }
    if (subject === 'ingurune') {
      return evaluation.inguruneTopicTitle || getInguruneTopicTitle(evaluation.inguruneTopicId);
    }
    if (subject === 'matematika') {
      const blockMeta = getMathBlockByNumber(resolveMathBlockNumber(evaluation));
      const axisShort = getMathAxisLabel(evaluation.mathAxis, lang, true);
      const parts = [blockMeta.label];
      if (evaluation.mathTopicTitle) parts.push(evaluation.mathTopicTitle);
      parts.push(axisShort);
      return parts.join(' · ');
    }
    return evaluation.type === 'reading'
      ? t.reports.readingSeries
      : `${t.reports.writingSeries}${typologyMeta ? ` · ${typologyMeta.title[lang]}` : ''}`;
  })();

  const breakdownContent = (
    <div className="space-y-6">
      {/* 0. Official Term Indicators (ZE / ENE / PE or OJ / OJE — excluding JP) */}
      {evaluation.source === 'official_term_grade' && evaluation.officialIndicators && (
        <section className="space-y-3">
          <h4 className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-slate-500">
            <ClipboardCheck className="h-4 w-4 text-[#00A87E]" />
            {t.subjects.sourceBadges.officialTermGrade} ·{' '}
            {getTermLabel(getEvaluationTermByDate(evaluation.date), lang, false)}
          </h4>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {(['ZE', 'ENE', 'PE', 'OJ', 'OJE'] as const).map((indKey) => {
              const code = evaluation.officialIndicators?.[indKey];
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
                  className="rounded-2xl bg-[#F2F4F7] p-4 flex items-center justify-between gap-3"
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
      {evaluation.criteriaResults && evaluation.criteriaResults.length > 0 && (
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
            {evaluation.criteriaResults.map((crit) => {
              const lvlIdx = Math.min(4, Math.max(1, crit.level)) - 1;
              const lvlName = t.rubrics.levels[lvlIdx]?.name || `Nivel ${crit.level}`;
              const earned = (crit.level / 4) * crit.weight;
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
                  className="rounded-2xl bg-[#F2F4F7] p-4 space-y-2.5"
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
                        className={`rounded-full border px-2.5 py-0.5 text-[10px] font-extrabold ${RUBRIC_LEVEL_BADGE_CLASSES[crit.level]}`}
                      >
                        {crit.level}/4 · {lvlName}
                      </span>
                      <span className="text-[11px] font-extrabold text-[#111A21] tabular-nums">
                        {earned.toFixed(2)}/{crit.weight}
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
                    <p className="text-xs leading-relaxed text-slate-600">{crit.justification}</p>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* 2. Transcription / Digital Word (.docx) Text */}
      {(evaluation.transcription || evaluation.extractedText) && (
        <section className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-slate-500">
              <FileText className="h-4 w-4 text-[#111A21]" />
              {t.dossier.transcriptionTitle}
            </h4>
            {evaluation.sourceDocxFileName && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#111A21] px-3 py-1 text-[10px] font-bold text-[#00D09C]">
                <FileText className="h-3 w-3" />
                Word · {evaluation.sourceDocxFileName}
              </span>
            )}
          </div>
          <div className="rounded-2xl bg-[#F2F4F7] p-4 sm:p-5 text-sm leading-relaxed text-[#111A21] whitespace-pre-wrap break-words">
            {evaluation.transcription || evaluation.extractedText}
          </div>
        </section>
      )}

      {/* 3. Indarguneak (Strengths) & Hobetzekoak (Improvements) */}
      {((evaluation.strengths && evaluation.strengths.length > 0) ||
        (evaluation.improvements && evaluation.improvements.length > 0)) && (
        <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="rounded-2xl border border-[#00D09C]/30 bg-[#00D09C]/[0.07] p-4 sm:p-5 space-y-2.5">
            <h4 className="flex items-center gap-2 text-xs font-extrabold text-[#0B5A46]">
              <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-[#00D09C] text-[#0B1F1A]">
                <ThumbsUp className="h-3.5 w-3.5" />
              </span>
              {t.dossier.strengthsTitle}
            </h4>
            <ul className="space-y-1.5 text-xs leading-relaxed text-[#111A21]/85 list-disc pl-4">
              {(evaluation.strengths || []).map((item, idx) => (
                <li key={idx}>{item}</li>
              ))}
            </ul>
          </div>

          <div className="rounded-2xl border border-amber-200/80 bg-amber-50/70 p-4 sm:p-5 space-y-2.5">
            <h4 className="flex items-center gap-2 text-xs font-extrabold text-amber-950">
              <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-amber-400 text-[#111A21]">
                <TrendingUp className="h-3.5 w-3.5" />
              </span>
              {t.dossier.improvementsTitle}
            </h4>
            <ul className="space-y-1.5 text-xs leading-relaxed text-[#111A21]/85 list-disc pl-4">
              {(evaluation.improvements || []).map((item, idx) => (
                <li key={idx}>{item}</li>
              ))}
            </ul>
          </div>
        </section>
      )}

      {/* 4. Spelling & Linguistic Mistakes / Corrections */}
      {evaluation.linguisticCorrections && evaluation.linguisticCorrections.length > 0 && (
        <section className="space-y-2.5">
          <h4 className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-slate-500">
            <SpellCheck className="h-4 w-4 text-[#111A21]" />
            {t.dossier.linguisticTitle}{' '}
            <span className="tabular-nums">({evaluation.linguisticCorrections.length})</span>
          </h4>
          <div className="space-y-2">
            {evaluation.linguisticCorrections.map((lc) => (
              <div
                key={lc.id}
                className="grid grid-cols-1 sm:grid-cols-12 gap-2 rounded-2xl bg-[#F2F4F7] px-4 py-3 text-xs items-baseline"
              >
                <div className="sm:col-span-3 font-semibold text-[#C93B3B] line-through break-words">
                  {lc.original}
                </div>
                <div className="sm:col-span-3 font-extrabold text-[#008663] break-words">
                  → {lc.correction}
                </div>
                <div className="sm:col-span-6 text-slate-600 break-words">{lc.explanation}</div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* 5. Pending Subject Assessment (LH4 / LH5) if applicable */}
      {evaluation.pendingSubjectAssessment && (
        <section
          className={`rounded-2xl border p-4 sm:p-5 space-y-2 ${
            evaluation.pendingSubjectAssessment.sufficient
              ? 'border-[#00D09C]/40 bg-[#00D09C]/[0.08]'
              : 'border-amber-300 bg-amber-50/80'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="flex items-center gap-2 text-xs font-extrabold text-[#111A21]">
              <AlertTriangle
                className={`h-4 w-4 shrink-0 ${
                  evaluation.pendingSubjectAssessment.sufficient
                    ? 'text-[#00A87E]'
                    : 'text-amber-600'
                }`}
              />
              <span>
                {t.dossier.pendingEvalCardTitle(
                  getSubjectLabel(evaluation.pendingSubjectAssessment.subject, lang),
                  evaluation.pendingSubjectAssessment.pendingCourse
                )}
              </span>
            </h4>
            <span
              className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-[11px] font-extrabold ${
                evaluation.pendingSubjectAssessment.sufficient
                  ? 'bg-[#00D09C] text-[#0B1F1A]'
                  : 'bg-[#E55353] text-white'
              }`}
            >
              {evaluation.pendingSubjectAssessment.sufficient ? (
                <CheckCircle2 className="h-3.5 w-3.5" />
              ) : (
                <XCircle className="h-3.5 w-3.5" />
              )}
              {evaluation.pendingSubjectAssessment.sufficient
                ? t.dossier.pendingEvalSufficient
                : t.dossier.pendingEvalInsufficient}
            </span>
          </div>
          {evaluation.pendingSubjectAssessment.justification && (
            <p className="text-xs leading-relaxed text-[#111A21]/85">
              {evaluation.pendingSubjectAssessment.justification}
            </p>
          )}
        </section>
      )}

      {/* 6. Personalized Final Message */}
      {evaluation.feedbackSummary && (
        <section className="rounded-2xl bg-[#111A21] p-5 text-white space-y-2">
          <h4 className="flex items-center gap-2 text-xs font-extrabold text-[#00D09C]">
            <MessageSquareHeart className="h-4 w-4 shrink-0" />
            {t.dossier.feedbackTitle}
          </h4>
          <p className="text-sm leading-relaxed text-slate-100 whitespace-pre-wrap">
            {evaluation.feedbackSummary}
          </p>
        </section>
      )}
    </div>
  );

  const handleCommitManualEdit = () => {
    const parsedScore = Number(editingManualScore.trim().replace(',', '.'));
    if (!Number.isFinite(parsedScore) || parsedScore < 0 || parsedScore > 10) {
      onNotify(t.subjects.evalModes.manualEmptyHint, 'warning');
      return;
    }
    const cleanNote = editingManualNote.trim();
    const updated: EvaluationRecord = {
      ...evaluation,
      title: editingTitle.trim() || evaluation.title,
      date: editingDate || evaluation.date,
      overallScore: Number(parsedScore.toFixed(1)),
      teacherNote: cleanNote || undefined,
      feedbackSummary: cleanNote,
    };
    onUpdateEvaluation(student.id, updated);
    setIsEditing(false);
  };

  return (
    <div className="space-y-5 panel-slide-down">
      {/* Top Back Navigation Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 rounded-full bg-[#111A21] px-4 py-2 text-xs font-bold text-white shadow-xs hover:bg-[#18222B] transition"
        >
          <ArrowLeft className="h-4 w-4 text-[#00D09C]" />
          <span>{t.history.backToTestStudents}</span>
        </button>

        <span className="inline-flex items-center gap-1.5 rounded-full bg-white px-3.5 py-1.5 text-[11px] font-bold text-slate-600 shadow-[0_1px_6px_rgba(17,26,33,0.05)]">
          <span className="h-2 w-2 rounded-full bg-[#00D09C]" />
          {t.history.singleSubmissionBadge}
        </span>
      </div>

      {/* Dark Charcoal Hero Card for This Single Test Submission */}
      <div className="rounded-3xl bg-[#111A21] p-5 sm:p-6 text-white shadow-lg shadow-[#111A21]/10 space-y-5">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex items-start gap-3.5 min-w-0">
            <div className="flex h-13 w-13 shrink-0 items-center justify-center rounded-2xl bg-[#00D09C] text-base font-extrabold text-[#0B1F1A] shadow-sm">
              {getInitials(student.fullName)}
            </div>
            <div className="min-w-0 space-y-1.5">
              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                <span className="rounded-full bg-[#18222B] border border-white/10 px-2.5 py-0.5 font-mono font-bold text-[#00D09C]">
                  {student.code}
                </span>
                <span className="rounded-full bg-[#18222B] border border-white/10 px-2.5 py-0.5 font-bold text-white">
                  {groupName}
                </span>
                <span
                  className={`rounded-full border px-2.5 py-0.5 font-extrabold ${
                    subject === 'euskera'
                      ? 'bg-[#00D09C]/20 text-[#00D09C] border-[#00D09C]/35'
                      : 'bg-white/12 text-white border-white/20'
                  }`}
                >
                  {getSubjectLabel(subject, lang)}
                </span>
                <span className="inline-flex items-center gap-1 rounded-full bg-[#18222B] px-2.5 py-0.5 font-semibold text-slate-300 tabular-nums">
                  <Calendar className="h-3 w-3 text-[#00D09C]" />
                  {formatDisplayDate(evaluation.date)}
                </span>
                <span className="rounded-full bg-[#00D09C]/15 border border-[#00D09C]/35 px-2.5 py-0.5 font-extrabold text-[#00D09C]">
                  {getTermLabel(getEvaluationTermByDate(evaluation.date), lang, true)}
                </span>
              </div>

              <h2 className="text-xl sm:text-2xl font-extrabold tracking-tight text-white break-words">
                {student.fullName}
              </h2>

              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-300">
                <span className="font-bold text-white/95">{evaluation.title}</span>
                <span className="text-slate-500">·</span>
                <span className="inline-flex items-center gap-1 text-[#00D09C] font-semibold">
                  {subject === 'ingurune' ? (
                    <Leaf className="h-3.5 w-3.5 shrink-0" />
                  ) : subject === 'matematika' ? (
                    <Calculator className="h-3.5 w-3.5 shrink-0" />
                  ) : evaluation.type === 'reading' ? (
                    <BookOpen className="h-3.5 w-3.5 shrink-0" />
                  ) : (
                    <PenTool className="h-3.5 w-3.5 shrink-0" />
                  )}
                  {modalityLabel}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-0.5">
                {student.email && (
                  <span className="inline-flex items-center gap-1 text-[11px] text-slate-400 truncate max-w-full">
                    <Mail className="h-3 w-3 text-[#00D09C] shrink-0" />
                    <span className="truncate">{student.email}</span>
                  </span>
                )}
                {student.pendingSubjects?.euskera && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-amber-400/15 border border-amber-400/35 px-2.5 py-0.5 text-[10px] font-bold text-amber-200">
                    <AlertTriangle className="h-3 w-3 text-amber-300 shrink-0" />
                    {t.studentForm.pendingBadgeEu(student.pendingSubjects.euskera)}
                  </span>
                )}
                {student.pendingSubjects?.lengua && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-amber-400/15 border border-amber-400/35 px-2.5 py-0.5 text-[10px] font-bold text-amber-200">
                    <AlertTriangle className="h-3 w-3 text-amber-300 shrink-0" />
                    {t.studentForm.pendingBadgeEs(student.pendingSubjects.lengua)}
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Single-Test Score Tile */}
          <div className="flex items-center sm:flex-col sm:items-end justify-between gap-2 shrink-0">
            {evaluation.source === 'official_term_grade' ? (
              <div
                className={`rounded-2xl border px-4 py-2.5 text-center ${getQualitativeBadgeClasses(
                  evaluation.qualitativeFinal
                )}`}
              >
                <p className="text-[10px] font-extrabold uppercase tracking-wider opacity-75">
                  {t.evaluate.results.finalScoreLabel}
                </p>
                <p className="text-lg sm:text-xl font-extrabold leading-tight">
                  {evaluation.qualitativeFinal || t.subjects.terms.ungraded}
                </p>
              </div>
            ) : (
              <div
                className={`rounded-2xl border px-4 py-2.5 text-center ${
                  evaluation.overallScore >= 8
                    ? 'bg-[#00D09C] border-[#00D09C] text-[#0B1F1A]'
                    : evaluation.overallScore >= 5
                      ? 'bg-amber-400 border-amber-300 text-[#111A21]'
                      : 'bg-[#E55353] border-[#E55353] text-white'
                }`}
              >
                <p className="text-[10px] font-extrabold uppercase tracking-wider opacity-75">
                  {t.evaluate.results.finalScoreLabel}
                </p>
                <p className="text-2xl sm:text-3xl font-extrabold tabular-nums leading-tight">
                  {evaluation.overallScore.toFixed(1)}
                  <span className="text-xs font-bold opacity-80 ml-1">/ 10</span>
                </p>
              </div>
            )}
            {evaluation.rubricTitle && (
              <p className="text-[11px] text-slate-400 max-w-[220px] sm:text-right truncate">
                {evaluation.rubricTitle}
                {!isLanguageSubject(subject) && subject === 'ingurune' && (
                  <> · {evaluation.inguruneTopicTitle || getInguruneTopicTitle(evaluation.inguruneTopicId)}</>
                )}
                {!isLanguageSubject(subject) && subject === 'matematika' && (
                  <>
                    {' '}· {getMathAxisLabel(evaluation.mathAxis, lang)}
                    {evaluation.mathTopicTitle ? ` · ${evaluation.mathTopicTitle}` : ''}
                  </>
                )}
                {evaluation.source === 'manual' && ` · ${t.subjects.sourceBadges.manual}`}
                {evaluation.source === 'teacher_graded_scan' &&
                  ` · ${t.subjects.sourceBadges.teacherGradedScan}`}
              </p>
            )}
          </div>
        </div>
      </div>

      {/* Main White Rounded Surface: Action Toolbar + Report OR Inline Editor */}
      <div className="rounded-3xl bg-white shadow-[0_2px_16px_rgba(17,26,33,0.05)] border border-[#111A21]/[0.05] overflow-hidden">
        {isEditing && isManualOrScan && !editingDraft ? (
          <div>
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 bg-[#F2F4F7] px-5 py-4">
              <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-0">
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
                  onClick={handleCancelEdit}
                  className="inline-flex items-center gap-1.5 rounded-full border border-[#111A21]/10 bg-white px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 transition"
                >
                  <X className="h-3.5 w-3.5" />
                  {t.dossier.cancelEdit}
                </button>
                <button
                  type="button"
                  onClick={handleCommitManualEdit}
                  className="inline-flex items-center gap-1.5 rounded-full bg-[#00D09C] px-5 py-2 text-xs font-extrabold text-[#0B1F1A] shadow-sm hover:bg-[#00B588] transition"
                >
                  <Save className="h-3.5 w-3.5" />
                  {t.dossier.saveEvaluationChanges}
                </button>
              </div>
            </div>

            <div className="p-5 sm:p-6 bg-[#F4F6F8] grid grid-cols-1 sm:grid-cols-12 gap-4">
              <div className="sm:col-span-4 space-y-1.5">
                <label className="block text-xs font-bold text-[#111A21]">
                  {t.subjects.evalModes.gradedScanScoreCol} (0–10)
                </label>
                <input
                  type="number"
                  inputMode="decimal"
                  min={0}
                  max={10}
                  step={0.1}
                  value={editingManualScore}
                  onChange={(e) => setEditingManualScore(e.target.value)}
                  className="w-full rounded-2xl border border-[#00D09C] bg-white px-4 py-3 text-xl font-extrabold text-center text-[#111A21] tabular-nums focus:outline-none focus:ring-2 focus:ring-[#00D09C]/25"
                />
              </div>
              <div className="sm:col-span-8 space-y-1.5">
                <label className="block text-xs font-bold text-[#111A21]">
                  {t.subjects.evalModes.manualNotePlaceholder}
                </label>
                <textarea
                  rows={3}
                  value={editingManualNote}
                  onChange={(e) => setEditingManualNote(e.target.value)}
                  placeholder={t.subjects.evalModes.manualNotePlaceholder}
                  className="w-full rounded-2xl border border-[#111A21]/10 bg-white p-3.5 text-sm text-[#111A21] focus:border-[#00D09C] focus:outline-none"
                />
              </div>
            </div>
          </div>
        ) : isEditing && editingDraft ? (
          <div>
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 bg-[#F2F4F7] px-5 py-4">
              <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-0">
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
                  onClick={handleCancelEdit}
                  className="inline-flex items-center gap-1.5 rounded-full border border-[#111A21]/10 bg-white px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 transition"
                >
                  <X className="h-3.5 w-3.5" />
                  {t.dossier.cancelEdit}
                </button>
                <button
                  type="button"
                  onClick={handleCommitEdit}
                  className="inline-flex items-center gap-1.5 rounded-full bg-[#00D09C] px-5 py-2 text-xs font-extrabold text-[#0B1F1A] shadow-sm hover:bg-[#00B588] transition"
                >
                  <Save className="h-3.5 w-3.5" />
                  {t.dossier.saveEvaluationChanges}
                </button>
              </div>
            </div>

            <div className="p-4 sm:p-6 bg-[#F4F6F8]">
              <EvaluationEditorPanel
                draft={editingDraft}
                rubric={activeRubric}
                student={student}
                studentName={student.fullName}
                studentEmail={student.email}
                asignatura={subject}
                testTitle={editingTitle.trim() || evaluation.title}
                evalLanguage={evaluation.language}
                modelUsed={evaluation.modelUsed}
                reasoningLevel={evaluation.reasoningLevel || 'medium'}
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
        ) : (
          <div>
            {/* Action Toolbar: Send Email, Copy Report, Edit Submission, Delete Submission */}
            <div className="flex flex-col gap-3 border-b border-slate-100 bg-[#F4F6F8]/70 px-5 py-4 lg:flex-row lg:items-center lg:justify-between">
              <EmailReportButtons
                student={student}
                studentName={student.fullName}
                studentEmail={student.email}
                asignatura={subject}
                testTitle={evaluation.title}
                language={evaluation.language}
                strengths={evaluation.strengths || []}
                improvements={evaluation.improvements || []}
                linguisticCorrections={evaluation.linguisticCorrections || []}
                feedbackSummary={evaluation.feedbackSummary || ''}
                emailSentAt={evaluation.emailSentAt}
                onEmailSent={(sentAt) =>
                  onMarkEvaluationEmailSent(student.id, evaluation.id, sentAt)
                }
                onEditStudentEmail={() => onEditStudent(student)}
                onNotify={onNotify}
                t={t}
              />

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handleStartEdit}
                  className="inline-flex items-center gap-1.5 rounded-full bg-[#111A21] px-4 py-2 text-xs font-bold text-white hover:bg-[#18222B] transition min-h-[38px]"
                >
                  <Pencil className="h-3.5 w-3.5 text-[#00D09C]" />
                  <span>{t.history.editSubmissionBtn}</span>
                </button>
                <button
                  type="button"
                  onClick={handleDeleteThisSubmission}
                  className="inline-flex items-center gap-1.5 rounded-full border border-[#E55353]/30 bg-[#E55353]/10 px-4 py-2 text-xs font-bold text-[#C93B3B] hover:bg-[#E55353]/20 transition min-h-[38px]"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>{t.dossier.deleteEvaluation}</span>
                </button>
              </div>
            </div>

            {/* Single-Test Full Detailed Body */}
            {hasOriginalMaterials ? (
              <div className="grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-slate-100">
                {/* LEFT COLUMN: Original Test & Student Sheet Photos */}
                <div className="lg:col-span-5 bg-[#F4F6F8]/50 p-5 space-y-5">
                  <h4 className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-[#111A21]">
                    <Images className="h-4 w-4 text-[#00A87E]" />
                    {t.dossier.originalMaterialsCol}
                  </h4>

                  {((evaluation.pruebaImagenes && evaluation.pruebaImagenes.length > 0) ||
                    evaluation.context?.trim()) && (
                    <div className="space-y-2.5">
                      <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                        {t.dossier.referenceTestSection}
                      </p>

                      {evaluation.pruebaImagenes && evaluation.pruebaImagenes.length > 0 && (
                        <div className="grid grid-cols-2 gap-2.5">
                          {evaluation.pruebaImagenes.map((img, idx) => (
                            <button
                              key={img.id}
                              type="button"
                              onClick={() => openLightbox(img.dataUrl)}
                              className="group relative overflow-hidden rounded-2xl border border-[#111A21]/10 bg-white text-left shadow-2xs transition hover:border-[#00D09C]"
                            >
                              <div className="relative aspect-[4/3] w-full bg-[#F2F4F7]">
                                <img
                                  src={img.dataUrl}
                                  alt={img.name}
                                  className="h-full w-full object-cover transition group-hover:scale-105"
                                />
                                <span className="absolute left-1.5 top-1.5 rounded-full bg-[#111A21]/90 px-2 py-0.5 font-mono text-[10px] font-bold text-[#00D09C]">
                                  Ref #{idx + 1}
                                </span>
                                <span className="absolute inset-0 flex items-center justify-center bg-[#111A21]/0 group-hover:bg-[#111A21]/35 transition">
                                  <span className="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-1 text-[10px] font-bold text-[#111A21] opacity-0 group-hover:opacity-100 shadow-sm transition">
                                    <ZoomIn className="h-3 w-3 text-[#00A87E]" />
                                    {t.dossier.zoomHint}
                                  </span>
                                </span>
                              </div>
                              <p className="truncate px-2.5 py-1.5 text-[10px] font-semibold text-slate-600">
                                {img.name}
                              </p>
                            </button>
                          ))}
                        </div>
                      )}

                      {evaluation.context?.trim() && (
                        <div className="rounded-2xl bg-white border border-[#111A21]/[0.06] p-3.5 text-xs leading-relaxed text-[#111A21]/85 whitespace-pre-wrap max-h-60 overflow-y-auto">
                          {evaluation.context}
                        </div>
                      )}
                    </div>
                  )}

                  {evaluation.studentImages && evaluation.studentImages.length > 0 && (
                    <div className="space-y-2.5">
                      <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                        {t.dossier.studentSheetSection}
                      </p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2 gap-2.5">
                        {evaluation.studentImages.map((img, idx) => (
                          <button
                            key={img.id}
                            type="button"
                            onClick={() => openLightbox(img.dataUrl)}
                            className="group relative overflow-hidden rounded-2xl border border-[#111A21]/10 bg-white text-left shadow-2xs transition hover:border-[#00D09C]"
                          >
                            <div className="relative aspect-[3/4] w-full bg-[#F2F4F7]">
                              <img
                                src={img.dataUrl}
                                alt={img.name}
                                className="h-full w-full object-cover transition group-hover:scale-105"
                              />
                              <span className="absolute left-1.5 top-1.5 rounded-full bg-[#00D09C] px-2 py-0.5 font-mono text-[10px] font-extrabold text-[#0B1F1A]">
                                #{idx + 1}
                              </span>
                              <span className="absolute inset-0 flex items-center justify-center bg-[#111A21]/0 group-hover:bg-[#111A21]/35 transition">
                                <span className="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-1 text-[10px] font-bold text-[#111A21] opacity-0 group-hover:opacity-100 shadow-sm transition">
                                  <ZoomIn className="h-3 w-3 text-[#00A87E]" />
                                  {t.dossier.zoomHint}
                                </span>
                              </span>
                            </div>
                            <p className="truncate px-2.5 py-1.5 text-[10px] font-semibold text-slate-600">
                              {img.name}
                            </p>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {/* RIGHT COLUMN: Single-Test Breakdown */}
                <div className="lg:col-span-7 p-5 sm:p-6">{breakdownContent}</div>
              </div>
            ) : (
              <div className="p-5 sm:p-6">{breakdownContent}</div>
            )}
          </div>
        )}
      </div>

      {/* Bottom Back Button for convenient mobile return */}
      <div className="flex justify-start">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 rounded-full border border-[#111A21]/10 bg-white px-4 py-2 text-xs font-bold text-[#111A21] hover:bg-[#F2F4F7] transition"
        >
          <ArrowLeft className="h-4 w-4 text-[#00A87E]" />
          <span>{t.history.backToTestStudents}</span>
        </button>
      </div>

      {/* Full-Screen Zoom Lightbox */}
      {lightbox && lightbox.images[lightbox.index] && (
        <div
          className="fixed inset-0 z-[70] flex flex-col bg-[#111A21]/95 backdrop-blur-xs"
          onClick={() => setLightbox(null)}
        >
          <div
            className="flex items-center justify-between gap-3 border-b border-white/10 px-5 py-3.5 text-white"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="min-w-0">
              <span className="rounded-full bg-[#00D09C]/20 border border-[#00D09C]/40 px-2.5 py-0.5 text-[11px] font-bold text-[#00D09C]">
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
                className="ml-1 rounded-full bg-white/15 p-2 hover:bg-[#E55353] transition"
                aria-label={t.dossier.close}
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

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
              className="max-h-[80vh] max-w-full rounded-2xl shadow-2xl transition-transform duration-150"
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
