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
} from 'lucide-react';
import type {
  ClassGroup,
  Language,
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
  teacherEmail?: string | null;
  lang: Language;
  t: Translations;
  onMarkEvaluationEmailSent: (studentId: string, evaluationId: string, sentAtIso: string) => void;
  onOpenTestInHistory: (session: GroupedTestSession) => void;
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
  teacherEmail,
  lang,
  t,
  onMarkEvaluationEmailSent,
  onOpenTestInHistory,
  onNotify,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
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
      const pendingEntries: Array<{ entry: GroupedTestEntry; email: string }> = [];
      for (const entry of session.entries) {
        if (entry.evaluation.emailSentAt) continue;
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
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-label={t.headerBell.buttonTitle}
        title={t.headerBell.buttonTitle}
        className={`relative inline-flex h-[34px] w-[34px] items-center justify-center rounded-xl border transition ${
          open
            ? 'border-indigo-300 bg-indigo-50 text-indigo-700 shadow-2xs'
            : pendingTestsCount > 0
              ? 'border-amber-200 bg-amber-50/70 text-amber-800 hover:bg-amber-100/70'
              : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900'
        }`}
      >
        {sendingState ? (
          <Loader2 className="h-4 w-4 animate-spin text-indigo-600" />
        ) : (
          <Bell className="h-4 w-4" />
        )}

        {pendingTestsCount > 0 && (
          <span className="absolute -right-1.5 -top-1.5 flex h-4.5 min-w-[18px] items-center justify-center rounded-full bg-rose-600 px-1 font-mono text-[10px] font-extrabold text-white shadow-xs ring-2 ring-white">
            {pendingTestsCount > 99 ? '99+' : pendingTestsCount}
          </span>
        )}
      </button>

      {open && (
        <div className="panel-slide-down fixed inset-x-3 top-[66px] z-50 sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:mt-2 sm:w-[400px] max-w-[calc(100vw-1.5rem)] rounded-2xl border border-slate-200/95 bg-white shadow-2xl shadow-slate-900/15 overflow-hidden">
          {/* Popover Header */}
          <div className="flex items-center justify-between gap-2 border-b border-slate-100 bg-gradient-to-r from-amber-50/70 via-white to-white px-4 py-3">
            <div className="flex items-center gap-2 min-w-0">
              <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-amber-100 text-amber-700">
                <Bell className="h-3.5 w-3.5" />
              </div>
              <div className="min-w-0">
                <h3 className="text-xs font-extrabold text-slate-900 truncate">
                  {t.headerBell.panelTitle}
                </h3>
                {pendingTestsCount > 0 && (
                  <p className="text-[10px] font-semibold text-amber-800">
                    {t.headerBell.pendingTestsCount(pendingTestsCount)}
                  </p>
                )}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label={t.settings.close}
              className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Popover Content */}
          <div className="max-h-[70vh] overflow-y-auto p-3 space-y-2.5">
            {pendingSessions.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-8 px-4 text-center space-y-2">
                <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600">
                  <CheckCircle2 className="h-6 w-6" />
                </div>
                <p className="text-xs font-bold text-slate-700">{t.headerBell.emptyState}</p>
              </div>
            ) : (
              pendingSessions.map((item) => {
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
                    className="rounded-xl border border-slate-200/90 bg-slate-50/60 p-3 space-y-2.5 transition hover:border-indigo-200"
                  >
                    <div className="space-y-1.5">
                      {/* Metadata pills */}
                      <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                        <span className="rounded-full bg-slate-900 px-2 py-0.5 font-bold text-white">
                          {session.groupName}
                        </span>
                        <span
                          className={`rounded-full border px-2 py-0.5 font-extrabold ${getSubjectBadgeClasses(
                            session.asignatura
                          )}`}
                        >
                          {getSubjectLabel(session.asignatura, lang)}
                        </span>
                        <span className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white px-2 py-0.5 font-semibold text-slate-600">
                          <SkillIcon className="h-2.5 w-2.5 text-indigo-500" />
                          {skillLabel}
                        </span>
                        <span className="inline-flex items-center gap-0.5 text-slate-400 font-medium">
                          <Calendar className="h-2.5 w-2.5" />
                          {session.date}
                        </span>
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
                        <span className="text-xs font-extrabold text-slate-900 group-hover:text-indigo-700 transition truncate">
                          {session.title}
                        </span>
                        <ExternalLink className="h-3.5 w-3.5 shrink-0 text-slate-400 group-hover:text-indigo-600 transition" />
                      </button>
                    </div>

                    {/* Pending count + Direct Send CTA */}
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-slate-200/70">
                      <span className="text-[11px] font-bold text-amber-800">
                        {t.headerBell.pendingStudentsLabel(pendingEntries.length)}
                      </span>

                      <button
                        type="button"
                        disabled={Boolean(sendingState)}
                        onClick={(e) => void handleSendPendingForSession(e, item)}
                        className={`inline-flex items-center justify-center gap-1.5 rounded-xl px-3 py-1.5 text-[11px] font-bold text-white shadow-2xs transition min-h-[34px] disabled:opacity-60 disabled:cursor-not-allowed ${
                          isSendingThis
                            ? 'bg-indigo-700 cursor-wait'
                            : 'bg-violet-600 hover:bg-violet-700'
                        }`}
                      >
                        {isSendingThis && sendingState ? (
                          <>
                            <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />
                            <span>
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
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
};
