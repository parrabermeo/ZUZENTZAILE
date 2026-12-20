import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bell,
  Send,
  Loader2,
  CheckCircle2,
  X,
  ExternalLink,
  Calendar,
  BookOpen,
  PenTool,
  Layers,
  Mail,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type {
  ClassGroup,
  Language,
  PendingBatchJob,
  SavedTestDefinition,
  Student,
} from '../types';
import type { Translations } from '../i18n/translations';
import {
  buildTestSessions,
  type GroupedTestEntry,
  type GroupedTestSession,
} from './TestHistoryModule';
import { canTeacherViewClassSubject } from '../config/teacherPermissions';
import { findMatchingStudentEmail } from '../data/studentEmailDirectory';
import { buildStudentReportEmail } from '../utils/reportEmail';
import { getValidGmailAccessToken, sendEvaluationEmail } from '../services/gmailService';
import {
  getSubjectBadgeClasses,
  getSubjectLabel,
  resolveEvaluationSubject,
} from '../utils/subjects';

interface PendingEmailsBellPopoverProps {
  groups: ClassGroup[];
  students: Student[];
  savedTests: SavedTestDefinition[];
  pendingBatches?: PendingBatchJob[];
  teacherEmail?: string | null;
  lang: Language;
  t: Translations;
  onMarkEvaluationEmailSent: (studentId: string, evaluationId: string, sentAtIso: string) => void;
  onDismissEmailNotifications?: (
    targets: Array<{ studentId: string; evaluationId: string }>,
    isBulkClear?: boolean
  ) => void;
  onOpenTestInHistory: (session: GroupedTestSession) => void;
  onOpenCompletedBatch?: (job: PendingBatchJob) => void;
  onDismissCompletedBatch?: (jobId: string) => void;
  onNotify: (message: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
}

interface PendingSessionItem {
  session: GroupedTestSession;
  pendingEntries: Array<{ entry: GroupedTestEntry; email: string }>;
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function resolveValidStudentEmail(student: Student): string {
  const raw = (student.email || findMatchingStudentEmail(student.fullName) || '').trim();
  return EMAIL_REGEX.test(raw) ? raw : '';
}

export const PendingEmailsBellPopover: React.FC<PendingEmailsBellPopoverProps> = ({
  groups,
  students,
  savedTests,
  pendingBatches = [],
  teacherEmail,
  lang,
  t,
  onMarkEvaluationEmailSent,
  onDismissEmailNotifications,
  onOpenTestInHistory,
  onOpenCompletedBatch,
  onDismissCompletedBatch,
  onNotify,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [activeBellTab, setActiveBellTab] = useState<'emails' | 'batches'>('emails');
  const [sendingState, setSendingState] = useState<{
    sessionKey: string;
    current: number;
    total: number;
  } | null>(null);

  // Close on outside click or Escape
  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  // Compute visible tests for this teacher that have >=1 evaluated student with valid email and !emailSentAt
  const pendingSessions = useMemo<PendingSessionItem[]>(() => {
    const visibleSessions = buildTestSessions(groups, students, savedTests).filter((session) =>
      canTeacherViewClassSubject(teacherEmail, session.groupName, session.asignatura)
    );

    const results: PendingSessionItem[] = [];
    for (const session of visibleSessions) {
      if (session.source === 'official_term_grade') continue;
      const pendingEntries: Array<{ entry: GroupedTestEntry; email: string }> = [];
      for (const entry of session.entries) {
        if (entry.evaluation.source === 'official_term_grade') continue;
        if (entry.evaluation.emailSentAt) continue;
        if (entry.evaluation.emailNotificationDismissed) continue;
        const email = resolveValidStudentEmail(entry.student);
        if (email) {
          pendingEntries.push({ entry, email });
        }
      }
      if (pendingEntries.length > 0) {
        results.push({ session, pendingEntries });
      }
    }
    return results;
  }, [groups, students, savedTests, teacherEmail]);

  const pendingTestsCount = pendingSessions.length;

  const completedBatches = useMemo<PendingBatchJob[]>(() => {
    return pendingBatches.filter(
      (job) =>
        job.status === 'completed' &&
        !job.acknowledged &&
        canTeacherViewClassSubject(teacherEmail, job.groupName, job.asignatura)
    );
  }, [pendingBatches, teacherEmail]);

  const totalBellBadgeCount = pendingTestsCount + completedBatches.length;

  const handleToggleOpen = () => {
    setOpen((prev) => {
      const next = !prev;
      if (next && completedBatches.length > 0 && pendingTestsCount === 0) {
        setActiveBellTab('batches');
      } else if (next && pendingTestsCount > 0 && completedBatches.length === 0) {
        setActiveBellTab('emails');
      }
      return next;
    });
  };

  const handleSendPendingForSession = async (
    e: React.MouseEvent<HTMLButtonElement>,
    item: PendingSessionItem
  ) => {
    e.stopPropagation();
    if (sendingState) return;

    const targets = [...item.pendingEntries];
    if (targets.length === 0) return;

    const { session } = item;
    console.log(
      `[BellBulkEmail] Iniciando envío directo para "${session.title}": ${targets.length} pendientes`
    );

    setSendingState({
      sessionKey: session.key,
      current: 0,
      total: targets.length,
    });

    try {
      await getValidGmailAccessToken();
    } catch (err) {
      console.error('[BellBulkEmail] Error obteniendo token OAuth de Gmail:', err);
      const rawMsg = err instanceof Error ? err.message : String(err);
      setSendingState(null);
      onNotify(t.history.bulkEmailAuthError(rawMsg), 'error');
      return;
    }

    let sentCount = 0;
    const failures: Array<{ studentName: string; email: string; error: string }> = [];

    try {
      for (let i = 0; i < targets.length; i++) {
        const { entry, email } = targets[i];
        const ev = entry.evaluation;
        const freshStudent = students.find((s) => s.id === entry.student.id) || entry.student;

        setSendingState({
          sessionKey: session.key,
          current: i + 1,
          total: targets.length,
        });

        try {
          const built = buildStudentReportEmail({
            studentName: freshStudent.fullName,
            studentEmail: email,
            senderEmail: teacherEmail,
            asignatura: resolveEvaluationSubject(ev),
            testTitle: ev.title,
            language: ev.language,
            strengths: ev.strengths || [],
            improvements: ev.improvements || [],
            linguisticCorrections: ev.linguisticCorrections || [],
            feedbackSummary: ev.feedbackSummary || '',
          });

          const result = await sendEvaluationEmail({
            to: built.to,
            subject: built.subject,
            body: built.body,
            htmlBody: built.htmlBody,
          });

          sentCount += 1;
          onMarkEvaluationEmailSent(freshStudent.id, ev.id, result.sentAt);
        } catch (err) {
          const errMsg = err instanceof Error ? err.message : String(err);
          failures.push({
            studentName: freshStudent.fullName,
            email,
            error: errMsg,
          });
          console.error(
            `[BellBulkEmail] Error enviando a ${freshStudent.fullName} <${email}>:`,
            err
          );
        }

        // Respect Gmail API rate limits with a 600ms pause between sends
        if (i < targets.length - 1) {
          await new Promise<void>((resolve) => {
            window.setTimeout(resolve, 600);
          });
        }
      }
    } finally {
      setSendingState(null);
    }

    if (failures.length === 0) {
      onNotify(t.history.bulkEmailSummarySuccess(sentCount, targets.length), 'success');
    } else {
      console.warn('[BellBulkEmail] Fallos de envío:', failures);
      onNotify(
        t.history.bulkEmailSummaryPartial(sentCount, targets.length, failures.length),
        sentCount > 0 ? 'warning' : 'error'
      );
    }
  };

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={handleToggleOpen}
        aria-expanded={open}
        aria-label={t.headerBell.buttonTitle}
        title={t.headerBell.buttonTitle}
        className={`relative inline-flex h-9 w-9 items-center justify-center rounded-full border transition ${
          open
            ? 'border-[#00D09C] bg-[#00D09C] text-[#0B1F1A] shadow-sm'
            : totalBellBadgeCount > 0
              ? 'border-[#00D09C]/35 bg-[#18222B] text-[#00D09C] hover:bg-[#22303C]'
              : 'border-white/10 bg-[#18222B] text-slate-300 hover:bg-[#22303C] hover:text-white'
        }`}
      >
        {sendingState ? (
          <Loader2 className="h-4 w-4 animate-spin" />
        ) : (
          <Bell className="h-4 w-4" />
        )}

        {totalBellBadgeCount > 0 && (
          <span className="absolute -right-1 -top-1 flex h-4.5 min-w-[18px] items-center justify-center rounded-full bg-[#E55353] px-1 font-mono text-[10px] font-extrabold text-white tabular-nums shadow-xs ring-2 ring-[#111A21]">
            {totalBellBadgeCount > 99 ? '99+' : totalBellBadgeCount}
          </span>
        )}
      </button>

      {open && (
        <div className="panel-slide-down fixed inset-x-3 top-[66px] z-50 sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:mt-2.5 sm:w-[420px] max-w-[calc(100vw-1.5rem)] rounded-3xl border border-[#111A21]/10 bg-white text-[#111A21] shadow-2xl shadow-[#111A21]/20 overflow-hidden">
          {/* Popover Dark Charcoal Header */}
          <div className="bg-[#111A21] px-4 pt-3.5 pb-3 text-white space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#00D09C]/20 text-[#00D09C]">
                  <Bell className="h-4 w-4" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-xs font-extrabold text-white truncate">
                    {t.headerBell.panelTitle}
                  </h3>
                  {totalBellBadgeCount > 0 && (
                    <p className="text-[10px] font-semibold text-[#00D09C] tabular-nums">
                      {lang === 'eu'
                        ? `${pendingTestsCount} korreo · ${completedBatches.length} Batch prest`
                        : `${pendingTestsCount} correos · ${completedBatches.length} Batch listos`}
                    </p>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label={t.settings.close}
                className="rounded-full bg-[#18222B] p-1.5 text-slate-300 hover:bg-white/10 hover:text-white transition"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Differentiated 2-Tab Switcher: Pending Emails vs. Completed Batch Evaluations */}
            <div className="grid grid-cols-2 gap-1.5 rounded-2xl bg-[#18222B] p-1">
              <button
                type="button"
                onClick={() => setActiveBellTab('emails')}
                className={`inline-flex items-center justify-center gap-1.5 rounded-xl px-2.5 py-1.5 text-[11px] font-extrabold transition ${
                  activeBellTab === 'emails'
                    ? 'bg-[#00D09C] text-[#0B1F1A] shadow-xs'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <Mail className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">{lang === 'eu' ? 'Korreoak' : 'Correos'}</span>
                {pendingTestsCount > 0 && (
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10px] font-extrabold tabular-nums ${
                      activeBellTab === 'emails'
                        ? 'bg-[#111A21]/15 text-[#0B1F1A]'
                        : 'bg-white/10 text-white'
                    }`}
                  >
                    {pendingTestsCount}
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={() => setActiveBellTab('batches')}
                className={`inline-flex items-center justify-center gap-1.5 rounded-xl px-2.5 py-1.5 text-[11px] font-extrabold transition ${
                  activeBellTab === 'batches'
                    ? 'bg-[#00D09C] text-[#0B1F1A] shadow-xs'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <Layers className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">
                  {lang === 'eu' ? 'Batch amaituta' : 'Evaluaciones listas'}
                </span>
                {completedBatches.length > 0 && (
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10px] font-extrabold tabular-nums ${
                      activeBellTab === 'batches'
                        ? 'bg-[#111A21]/15 text-[#0B1F1A]'
                        : 'bg-[#00D09C]/20 text-[#00D09C]'
                    }`}
                  >
                    {completedBatches.length}
                  </span>
                )}
              </button>
            </div>
          </div>

          {/* Popover Content */}
          <div className="max-h-[70vh] overflow-y-auto p-3.5 space-y-2.5 bg-white">
            {activeBellTab === 'batches' ? (
              completedBatches.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-8 px-4 text-center space-y-2.5">
                  <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#00D09C]/15 text-[#00A87E]">
                    <Sparkles className="h-6 w-6" />
                  </div>
                  <p className="text-xs font-bold text-[#111A21]">
                    {lang === 'eu'
                      ? 'Ez dago berrikusteke dagoen Batch emaitzarik'
                      : 'No hay evaluaciones Batch pendientes de revisar'}
                  </p>
                </div>
              ) : (
                completedBatches.map((job) => (
                  <div
                    key={job.id}
                    className="rounded-2xl bg-[#F2F4F7] p-3.5 space-y-2.5 border border-[#00D09C]/25"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="space-y-1.5 min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                          <span className="rounded-full bg-[#111A21] px-2.5 py-0.5 font-bold text-white">
                            {job.groupName}
                          </span>
                          <span
                            className={`rounded-full border px-2 py-0.5 font-extrabold ${getSubjectBadgeClasses(
                              job.asignatura
                            )}`}
                          >
                            {getSubjectLabel(job.asignatura, lang)}
                          </span>
                          <span className="inline-flex items-center gap-1 rounded-full bg-[#E6FBF5] px-2 py-0.5 font-extrabold text-[#008563]">
                            <CheckCircle2 className="h-2.5 w-2.5" />
                            {lang === 'eu' ? 'Batch amaituta' : 'Batch listo'}
                          </span>
                        </div>
                        <p className="text-xs font-extrabold text-[#111A21] truncate">
                          {job.title}
                        </p>
                        <p className="text-[11px] font-semibold text-slate-500 tabular-nums">
                          {lang === 'eu'
                            ? `${job.savedCount ?? job.items.length} ikasle zuzenduta · ${job.actualModelUsed || job.modelUsed} (${job.reasoningLevel})`
                            : `${job.savedCount ?? job.items.length} alumnos corregidos · ${job.actualModelUsed || job.modelUsed} (${job.reasoningLevel})`}
                        </p>
                      </div>
                      {onDismissCompletedBatch && (
                        <button
                          type="button"
                          onClick={() => onDismissCompletedBatch(job.id)}
                          className="rounded-full p-1 text-slate-400 hover:bg-white hover:text-[#111A21] transition"
                          aria-label="Dismiss"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#111A21]/[0.07]">
                      <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-slate-500 tabular-nums">
                        <Calendar className="h-3 w-3" />
                        {job.date}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setOpen(false);
                          onOpenCompletedBatch?.(job);
                        }}
                        className="inline-flex items-center gap-1.5 rounded-full bg-[#00D09C] px-3.5 py-1.5 text-[11px] font-extrabold text-[#0B1F1A] shadow-xs hover:bg-[#00B588] transition min-h-[34px]"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                        <span>{lang === 'eu' ? 'Ireki proba' : 'Abrir prueba'}</span>
                      </button>
                    </div>
                  </div>
                ))
              )
            ) : pendingSessions.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-8 px-4 text-center space-y-2.5">
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#00D09C]/15 text-[#00A87E]">
                  <CheckCircle2 className="h-6 w-6" />
                </div>
                <p className="text-xs font-bold text-[#111A21]">{t.headerBell.emptyState}</p>
              </div>
            ) : (
              <>
                {onDismissEmailNotifications && (
                  <div className="flex items-center justify-between gap-2 px-1 pb-1">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 tabular-nums">
                      {lang === 'eu'
                        ? `${pendingSessions.length} proba jakinarazpen`
                        : `${pendingSessions.length} notificaciones`}
                    </span>
                    <button
                      type="button"
                      disabled={Boolean(sendingState)}
                      onClick={() => {
                        const allTargets = pendingSessions.flatMap((item) =>
                          item.pendingEntries.map((pe) => ({
                            studentId: pe.entry.student.id,
                            evaluationId: pe.entry.evaluation.id,
                          }))
                        );
                        onDismissEmailNotifications(allTargets, true);
                      }}
                      className="inline-flex items-center gap-1 rounded-full bg-[#E55353]/10 px-2.5 py-1 text-[10px] font-extrabold text-[#C93B3B] hover:bg-[#E55353]/20 transition disabled:opacity-50"
                    >
                      <Trash2 className="h-3 w-3" />
                      <span>{lang === 'eu' ? 'Ezabatu guztiak' : 'Borrar todas'}</span>
                    </button>
                  </div>
                )}

                {pendingSessions.map((item) => {
                  const { session, pendingEntries } = item;
                  const isSendingThis = sendingState?.sessionKey === session.key;
                  const SkillIcon = session.type === 'reading' ? BookOpen : PenTool;
                  const skillLabel =
                    session.type === 'reading'
                      ? t.reports.readingSeries
                      : t.reports.writingSeries;

                  return (
                    <div
                      key={session.key}
                      className="rounded-2xl bg-[#F2F4F7] p-3.5 space-y-2.5 transition hover:bg-[#EAEFF4]"
                    >
                      <div className="space-y-1.5">
                        {/* Metadata pills + Individual Dismiss Button */}
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-1.5 text-[10px] min-w-0">
                            <span className="rounded-full bg-[#111A21] px-2.5 py-0.5 font-bold text-white">
                              {session.groupName}
                            </span>
                            <span
                              className={`rounded-full border px-2 py-0.5 font-extrabold ${getSubjectBadgeClasses(
                                session.asignatura
                              )}`}
                            >
                              {getSubjectLabel(session.asignatura, lang)}
                            </span>
                            <span className="inline-flex items-center gap-1 rounded-full bg-white px-2 py-0.5 font-semibold text-[#111A21]/80">
                              <SkillIcon className="h-2.5 w-2.5 text-[#00A87E]" />
                              {skillLabel}
                            </span>
                            <span className="inline-flex items-center gap-0.5 text-slate-500 font-medium tabular-nums">
                              <Calendar className="h-2.5 w-2.5" />
                              {session.date}
                            </span>
                          </div>

                          {onDismissEmailNotifications && (
                            <button
                              type="button"
                              disabled={Boolean(sendingState)}
                              onClick={(e) => {
                                e.stopPropagation();
                                onDismissEmailNotifications(
                                  pendingEntries.map((pe) => ({
                                    studentId: pe.entry.student.id,
                                    evaluationId: pe.entry.evaluation.id,
                                  })),
                                  false
                                );
                              }}
                              title={
                                lang === 'eu'
                                  ? 'Baztertu jakinarazpena (ez du ebaluazioa ezabatzen)'
                                  : 'Descartar notificación (no elimina la evaluación)'
                              }
                              aria-label={
                                lang === 'eu' ? 'Baztertu jakinarazpena' : 'Descartar notificación'
                              }
                              className="shrink-0 rounded-full p-1 text-slate-400 hover:bg-white hover:text-[#C93B3B] transition disabled:opacity-40"
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>

                        {/* Clickable test title -> opens in Proben Historiala */}
                        <button
                          type="button"
                          onClick={() => {
                            setOpen(false);
                            onOpenTestInHistory(session);
                          }}
                          title={t.headerBell.openInHistoryHint}
                          className="group flex w-full items-center justify-between gap-2 text-left"
                        >
                          <span className="text-xs font-extrabold text-[#111A21] group-hover:text-[#00A87E] transition truncate">
                            {session.title}
                          </span>
                          <ExternalLink className="h-3.5 w-3.5 shrink-0 text-slate-400 group-hover:text-[#00A87E] transition" />
                        </button>
                      </div>

                      {/* Pending count + Direct Mint Send CTA */}
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#111A21]/[0.07]">
                        <span className="text-[11px] font-bold text-amber-800 tabular-nums">
                          {t.headerBell.pendingStudentsLabel(pendingEntries.length)}
                        </span>

                        <button
                          type="button"
                          disabled={Boolean(sendingState)}
                          onClick={(e) => void handleSendPendingForSession(e, item)}
                          className={`inline-flex items-center justify-center gap-1.5 rounded-full px-3.5 py-1.5 text-[11px] font-extrabold shadow-xs transition min-h-[34px] disabled:opacity-60 disabled:cursor-not-allowed ${
                            isSendingThis
                              ? 'bg-[#111A21] text-[#00D09C] cursor-wait'
                              : 'bg-[#00D09C] text-[#0B1F1A] hover:bg-[#00B588]'
                          }`}
                        >
                          {isSendingThis && sendingState ? (
                            <>
                              <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />
                              <span className="tabular-nums">
                                {t.history.bulkEmailSendingProgress(
                                  Math.max(1, sendingState.current),
                                  sendingState.total
                                )}
                              </span>
                            </>
                          ) : (
                            <>
                              <Send className="h-3.5 w-3.5 shrink-0" />
                              <span>{t.headerBell.sendEmailsBtn}</span>
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
