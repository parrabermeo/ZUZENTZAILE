import React, { useEffect, useState } from 'react';
import {
  Sparkles,
  Loader2,
  Printer,
  RefreshCw,
  AlertCircle,
  FileText,
  X,
  BookOpenCheck,
} from 'lucide-react';
import type {
  AppSettings,
  ClassGroup,
  EvaluationRecord,
  Language,
  Student,
  SubjectId,
} from '../types';
import type { Translations } from '../i18n/translations';
import {
  generateStudentEvolutionReportWithAI,
  resolveGeminiApiKey,
  type StudentEvolutionReport,
} from '../services/geminiService';
import { getSubjectLabel, isLanguageSubject, subjectToLanguage } from '../utils/subjects';

interface StudentEvolutionReportPanelProps {
  student: Student;
  group: ClassGroup | undefined;
  subject: SubjectId;
  subjectEvaluations: EvaluationRecord[];
  settings: AppSettings;
  uiLang: Language;
  t: Translations;
  subjectAvg: number | null;
  readingAvg: number | null;
  writingAvg: number | null;
  onReportPrintModeChange: (printOnlyReport: boolean) => void;
  onNotify: (message: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
}

export const StudentEvolutionReportPanel: React.FC<StudentEvolutionReportPanelProps> = ({
  student,
  group,
  subject,
  subjectEvaluations,
  settings,
  uiLang,
  t,
  subjectAvg,
  readingAvg,
  writingAvg,
  onReportPrintModeChange,
  onNotify,
}) => {
  const [reportLang, setReportLang] = useState<Language>(() => subjectToLanguage(subject));
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reportsBySubject, setReportsBySubject] = useState<
    Record<SubjectId, StudentEvolutionReport | null>
  >({
    euskera: null,
    castellano: null,
    ingurune: null,
    matematika: null,
  });

  // Sync default report language to the active subject when switching between Euskera and Castellano
  useEffect(() => {
    setReportLang(subjectToLanguage(subject));
    setError(null);
  }, [subject]);

  const report = reportsBySubject[subject];
  const setCurrentReport = (next: StudentEvolutionReport | null) => {
    setReportsBySubject((prev) => ({ ...prev, [subject]: next }));
  };

  const hasApiKey = Boolean(resolveGeminiApiKey(settings.geminiApiKey));
  const hasEvaluations = subjectEvaluations.length > 0;
  const subjectName = getSubjectLabel(subject, uiLang);
  const isLangSubj = isLanguageSubject(subject);

  const handleGenerate = async () => {
    if (!hasEvaluations) {
      setError(t.dossier.aiReportNeedEvals);
      return;
    }
    if (!hasApiKey) {
      setError(t.evaluate.missingKeyWarning);
      return;
    }

    setGenerating(true);
    setError(null);
    try {
      const result = await generateStudentEvolutionReportWithAI({
        userApiKey: settings.geminiApiKey,
        model: settings.geminiModel,
        reportLanguage: reportLang,
        subject,
        evaluations: subjectEvaluations,
        student,
        groupName: group ? `${group.name} (${group.academicYear})` : 'LH6',
      });
      setCurrentReport(result);
      onNotify(t.toasts.reportGenerated, 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setError(msg);
    } finally {
      setGenerating(false);
    }
  };

  const handlePrintBoletin = () => {
    onReportPrintModeChange(true);
    setTimeout(() => {
      window.print();
      setTimeout(() => onReportPrintModeChange(false), 300);
    }, 60);
  };

  const todayFormatted = new Date().toLocaleDateString(
    reportLang === 'eu' ? 'eu-ES' : 'es-ES',
    { year: 'numeric', month: 'long', day: 'numeric' }
  );

  return (
    <section className="space-y-4">
      {/* Trigger Bar (hidden in print) */}
      <div className="no-print rounded-3xl bg-[#111A21] p-5 text-white shadow-md shadow-[#111A21]/10 flex flex-col gap-3.5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#00D09C] text-[#0B1F1A] shadow-xs">
            <FileText className="h-5 w-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-extrabold text-white">{t.dossier.aiReportTitle}</h3>
              <span className="rounded-full bg-[#18222B] border border-[#00D09C]/35 px-2.5 py-0.5 text-[10px] font-extrabold text-[#00D09C]">
                {subjectName}
              </span>
            </div>
            <p className="text-xs text-slate-300 mt-0.5">{t.dossier.aiReportSubtitle}</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {/* Report Language Switch */}
          <div className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-[#18222B] p-1">
            <button
              type="button"
              onClick={() => setReportLang('eu')}
              className={`rounded-full px-3 py-1 text-[11px] font-bold transition ${
                reportLang === 'eu' ? 'bg-[#00D09C] text-[#0B1F1A]' : 'text-slate-300 hover:text-white'
              }`}
            >
              EU
            </button>
            <button
              type="button"
              onClick={() => setReportLang('es')}
              className={`rounded-full px-3 py-1 text-[11px] font-bold transition ${
                reportLang === 'es' ? 'bg-[#00D09C] text-[#0B1F1A]' : 'text-slate-300 hover:text-white'
              }`}
            >
              ES
            </button>
          </div>

          <button
            type="button"
            disabled={generating || !hasEvaluations}
            onClick={handleGenerate}
            className="inline-flex items-center gap-2 rounded-full bg-[#00D09C] px-5 py-2.5 text-xs font-extrabold text-[#0B1F1A] shadow-sm shadow-[#00D09C]/25 hover:bg-[#00B588] transition disabled:cursor-not-allowed disabled:opacity-50"
          >
            {generating ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                {t.dossier.aiReportGenerating}
              </>
            ) : (
              <>
                {report ? <RefreshCw className="h-3.5 w-3.5" /> : <Sparkles className="h-4 w-4" />}
                {report ? t.dossier.aiReportRegenerateBtn : t.dossier.aiReportBtn}
              </>
            )}
          </button>
        </div>
      </div>

      {error && (
        <div className="no-print flex items-start gap-2 rounded-2xl border border-[#E55353]/25 bg-[#E55353]/10 px-4 py-3 text-xs text-[#C93B3B]">
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-[#E55353]" />
          <span className="break-words font-semibold">{error}</span>
        </div>
      )}

      {/* Editable A4 Formal Boletín Card */}
      {report && (
        <div className="boletin-print-sheet rounded-3xl border border-[#111A21]/10 bg-white shadow-[0_4px_20px_rgba(17,26,33,0.06)] overflow-hidden">
          {/* Action bar (hidden when printing) */}
          <div className="no-print flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-[#F2F4F7] px-5 py-3">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#111A21] px-3 py-1 text-[11px] font-bold text-[#00D09C]">
              <Sparkles className="h-3 w-3" />
              {subjectName} · {report.language.toUpperCase()}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handlePrintBoletin}
                className="inline-flex items-center gap-1.5 rounded-full bg-[#111A21] px-4 py-2 text-xs font-bold text-white shadow-xs hover:bg-[#18222B] transition"
              >
                <Printer className="h-3.5 w-3.5 text-[#00D09C]" />
                {t.dossier.aiReportPrintBtn}
              </button>
              <button
                type="button"
                onClick={() => setCurrentReport(null)}
                className="rounded-full p-1.5 text-slate-400 hover:bg-white hover:text-[#111A21] transition"
                aria-label={t.dossier.close}
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Printable Formal A4 Content */}
          <div className="p-6 sm:p-8 space-y-6">
            {/* Official A4 Boletín Header */}
            <div className="border-b-2 border-[#111A21] pb-4 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
              <div className="space-y-1 flex-1">
                <p className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#008663]">
                  <BookOpenCheck className="h-3.5 w-3.5" />
                  {t.dossier.aiReportOfficialHeader} · {subjectName}
                </p>
                <input
                  type="text"
                  value={report.title}
                  onChange={(e) => setCurrentReport({ ...report, title: e.target.value })}
                  className="no-print w-full rounded-xl border border-transparent bg-transparent text-xl font-extrabold text-[#111A21] hover:border-slate-200 focus:border-[#00D09C] focus:bg-[#F2F4F7]/50 px-1.5 py-0.5 focus:outline-none"
                />
                <h2 className="hidden print:block text-xl font-extrabold text-[#111A21]">
                  {report.title}
                </h2>
                <p className="text-xs text-slate-600">
                  <strong>{student.fullName}</strong> ({student.code}) · {t.dossier.printCourseLabel}{' '}
                  · {group?.name || 'LH6'} ({group?.academicYear || '2026-2027'}) ·{' '}
                  <strong>{subjectName}</strong> · {todayFormatted}
                </p>
              </div>

              {/* Compact Subject-Scoped Averages Strip inside Boletín */}
              <div className="flex items-center gap-2.5 text-center shrink-0">
                <div className="rounded-2xl bg-[#111A21] px-3.5 py-2 text-white">
                  <p className="text-[9px] font-bold uppercase text-slate-400">
                    {t.dossier.subjectAvgLabel}
                  </p>
                  <p className="text-sm font-extrabold text-[#00D09C] tabular-nums">
                    {subjectAvg !== null ? `${subjectAvg.toFixed(1)}/10` : '—'}
                  </p>
                </div>
                {isLangSubj && (
                  <>
                    <div className="rounded-2xl bg-[#F2F4F7] px-3.5 py-2">
                      <p className="text-[9px] font-bold uppercase text-slate-500">
                        {t.dossier.readingAvg}
                      </p>
                      <p className="text-sm font-extrabold text-[#111A21] tabular-nums">
                        {readingAvg !== null ? `${readingAvg.toFixed(1)}/10` : '—'}
                      </p>
                    </div>
                    <div className="rounded-2xl bg-[#00D09C]/15 px-3.5 py-2">
                      <p className="text-[9px] font-bold uppercase text-[#008663]">
                        {t.dossier.writingAvg}
                      </p>
                      <p className="text-sm font-extrabold text-[#0B5A46] tabular-nums">
                        {writingAvg !== null ? `${writingAvg.toFixed(1)}/10` : '—'}
                      </p>
                    </div>
                  </>
                )}
              </div>
            </div>

            {/* 4 Editable Report Sections */}
            {(
              [
                ['temporalEvolution', t.dossier.aiReportSecTemporal],
                [
                  'modalityAndTypologyAnalysis',
                  isLangSubj
                    ? t.dossier.aiReportSecModality
                    : subject === 'ingurune'
                      ? uiLang === 'eu'
                        ? '2. Gai kurrikularren eta adierazleen (OJ / OJE) analisia'
                        : '2. Análisis por temas curriculares e indicadores (OJ / OJE)'
                      : uiLang === 'eu'
                        ? '2. Liburuko blokeen eta ardatzen (ZE / ENE / PE) analisia'
                        : '2. Análisis por bloques del libro y ejes (ZE / ENE / PE)',
                ],
                ['consolidatedStrengths', t.dossier.aiReportSecStrengths],
                ['improvementObjectives', t.dossier.aiReportSecObjectives],
              ] as const
            ).map(([field, heading]) => (
              <div key={field} className="print-avoid-break space-y-1.5">
                <h4 className="text-xs font-extrabold uppercase tracking-wider text-[#111A21]">
                  {heading}
                </h4>
                <textarea
                  value={report[field]}
                  onChange={(e) => setCurrentReport({ ...report, [field]: e.target.value })}
                  rows={4}
                  className="no-print w-full rounded-2xl border border-transparent bg-[#F2F4F7] p-3.5 text-sm leading-relaxed text-[#111A21] focus:border-[#00D09C] focus:bg-white focus:outline-none transition"
                />
                <p className="hidden print:block text-sm leading-relaxed text-[#111A21] whitespace-pre-wrap">
                  {report[field]}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
};
