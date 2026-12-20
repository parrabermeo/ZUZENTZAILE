import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  History,
  Calendar,
  Users,
  Trash2,
  ChevronDown,
  ChevronUp,
  ChevronLeft,
  ChevronRight,
  Search,
  AlertTriangle,
  Award,
  ClipboardCheck,
  Sparkles,
  X,
  ZoomIn,
  ZoomOut,
  Pencil,
  Check,
  UserPlus,
  ImagePlus,
  Camera,
  Loader2,
  BookOpen,
  PenTool,
  Languages,
  Mail,
  MailCheck,
  Send,
  Leaf,
  Calculator,
  Layers,
  RefreshCw,
} from 'lucide-react';
import type {
  AppSettings,
  AxisIndicatorId,
  ClassGroup,
  EvaluationRecord,
  EvaluationSource,
  InguruneTopicId,
  Language,
  MathAxisId,
  PendingBatchJob,
  Rubric,
  SavedTestDefinition,
  SkillMode,
  StoredImageAsset,
  Student,
  SubjectId,
  TextTypologyId,
} from '../types';
import type { Translations } from '../i18n/translations';
import { TEXT_TYPOLOGIES } from '../data/defaultRubrics';
import { getScoreBadgeClasses } from '../utils/scoreStyles';
import {
  getSubjectBadgeClasses,
  getSubjectLabel,
  isLanguageSubject,
  resolveEvaluationSubject,
} from '../utils/subjects';
import { INGURUNE_TOPICS, getInguruneTopicTitle } from '../config/subjects';
import {
  MATH_TOPIC_BLOCKS,
  getMathAxisLabel,
  getMathBlockShortLabel,
  getMathTopicById,
  resolveMathBlockNumber,
} from '../config/mathTopics';
import {
  extractReferenceImagesFromRecord,
  mergeUniqueReferenceImages,
} from '../utils/referenceImages';
import { optimizeImageForStorage } from '../utils/imageOptimizer';
import { findMatchingStudentEmail } from '../data/studentEmailDirectory';
import { buildStudentReportEmail } from '../utils/reportEmail';
import { getValidGmailAccessToken, sendEvaluationEmail } from '../services/gmailService';
import {
  canTeacherViewClassSubject,
  getAllowedGroupsForSubject,
  getAllowedSubjectsForTeacher,
  getAssignedGroupForSubject,
} from '../config/teacherPermissions';
import { compareStudentsBySurname } from '../utils/studentSort';
import {
  EVALUATION_TERMS,
  getEvaluationTermByDate,
  getQualitativeBadgeClasses,
  getQualitativeTooltip,
  getTermBadgeClasses,
  getTermLabel,
  type TermFilterValue,
} from '../utils/evaluationTerms';
import { AddLateSubmissionModal } from './AddLateSubmissionModal';
import {
  EditTestSessionModal,
  type TestSessionUpdatePayload,
} from './EditTestSessionModal';
import { SingleTestSubmissionView } from './SingleTestSubmissionView';
import {
  ContinuousCameraModal,
  type CapturedCameraPhoto,
} from './ContinuousCameraModal';

export interface GroupedTestEntry {
  student: Student;
  evaluation: EvaluationRecord;
}

export interface GroupedTestSession {
  key: string;
  savedTestId?: string;
  groupId: string;
  groupName: string;
  title: string;
  date: string;
  asignatura: SubjectId;
  type: SkillMode;
  typology?: TextTypologyId;
  inguruneTopicId?: InguruneTopicId;
  inguruneTopicTitle?: string;
  mathAxis?: MathAxisId;
  evaluatedAxes?: AxisIndicatorId[];
  mathTopicId?: string;
  mathTopicTitle?: string;
  source?: EvaluationSource;
  preferredEvalMode?: 'ai_rubric' | 'graded_scan' | 'manual';
  uploadStatus?: 'pending_uploads' | 'ready';
  photosPending?: boolean;
  language: Language;
  rubricId?: string;
  rubricTitle?: string;
  context?: string;
  pruebaImagenes?: StoredImageAsset[];
  thumbnailUrl?: string;
  entries: GroupedTestEntry[];
  averageScore: number;
  totalStudentsInGroup: number;
}

export function buildTestSessions(
  groups: ClassGroup[],
  students: Student[],
  savedTests: SavedTestDefinition[] = []
): GroupedTestSession[] {
  const groupMap = new Map(groups.map((g) => [g.id, g]));
  const groupCounts = new Map<string, number>();
  for (const s of students) {
    groupCounts.set(s.groupId, (groupCounts.get(s.groupId) || 0) + 1);
  }

  const sessionMap = new Map<string, GroupedTestSession>();

  // 1. Seed all saved tests (including 0-evaluation tests created in advance)
  for (const def of savedTests) {
    const normalizedTitle = def.title.trim().toLowerCase();
    const subKey =
      def.asignatura === 'ingurune'
        ? def.inguruneTopicId || ''
        : def.asignatura === 'matematika'
          ? `${def.mathAxis || ''}::${def.mathTopicId || ''}`
          : `${def.type}::${def.typology || ''}`;
    const key = `${def.groupId}::${def.asignatura}::${def.date}::${subKey}::${normalizedTitle}`;
    if (!sessionMap.has(key)) {
      const grp = groupMap.get(def.groupId);
      const defImages = extractReferenceImagesFromRecord(def, `def-${def.id}`);
      sessionMap.set(key, {
        key,
        savedTestId: def.id,
        groupId: def.groupId,
        groupName: grp?.name || '—',
        title: def.title.trim(),
        date: def.date,
        asignatura: def.asignatura,
        type: def.type,
        typology: def.typology,
        inguruneTopicId: def.inguruneTopicId,
        inguruneTopicTitle: def.inguruneTopicTitle,
        mathAxis: def.mathAxis,
        evaluatedAxes: def.evaluatedAxes,
        mathTopicId: def.mathTopicId,
        mathTopicTitle: def.mathTopicTitle,
        source: def.source,
        preferredEvalMode: def.preferredEvalMode,
        uploadStatus: def.uploadStatus,
        photosPending: def.photosPending,
        language: def.language,
        rubricId: def.rubricId,
        rubricTitle: def.rubricTitle,
        context: def.context,
        pruebaImagenes: defImages.length > 0 ? defImages : undefined,
        thumbnailUrl: defImages[0]?.dataUrl,
        entries: [],
        averageScore: 0,
        totalStudentsInGroup: groupCounts.get(def.groupId) || 0,
      });
    }
  }

  // 2. Merge all saved student evaluations into matching or new test sessions
  //    and smartly recover any reference image stored on any linked evaluation (including legacy schemas)
  for (const student of students) {
    for (const ev of student.evaluations) {
      const effectiveGroupId = ev.groupId || student.groupId;
      const effectiveSubject = resolveEvaluationSubject(ev);
      const normalizedTitle = ev.title.trim().toLowerCase();
      const subKey =
        ev.source === 'official_term_grade'
          ? 'official_term_grade'
          : effectiveSubject === 'ingurune'
            ? ev.inguruneTopicId || ''
            : effectiveSubject === 'matematika'
              ? `${ev.mathAxis || ''}::${ev.mathTopicId || ''}`
              : `${ev.type}::${ev.typology || ''}`;
      const key = `${effectiveGroupId}::${effectiveSubject}::${ev.date}::${subKey}::${normalizedTitle}`;
      const evImages = extractReferenceImagesFromRecord(ev, `ev-${ev.id}`);

      let session = sessionMap.get(key);
      if (!session) {
        const grp = groupMap.get(effectiveGroupId);
        session = {
          key,
          groupId: effectiveGroupId,
          groupName: grp?.name || '—',
          title: ev.title.trim(),
          date: ev.date,
          asignatura: effectiveSubject,
          type: ev.type,
          typology: ev.typology,
          inguruneTopicId: ev.inguruneTopicId,
          inguruneTopicTitle: ev.inguruneTopicTitle,
          mathAxis: ev.mathAxis,
          evaluatedAxes: ev.evaluatedAxes,
          mathTopicId: ev.mathTopicId,
          mathTopicTitle: ev.mathTopicTitle,
          source: ev.source,
          language: ev.language,
          rubricId: ev.rubricId,
          rubricTitle: ev.rubricTitle,
          context: ev.context,
          pruebaImagenes: evImages.length > 0 ? evImages : undefined,
          thumbnailUrl: evImages[0]?.dataUrl,
          entries: [],
          averageScore: 0,
          totalStudentsInGroup: groupCounts.get(effectiveGroupId) || 0,
        };
        sessionMap.set(key, session);
      }

      if (!session.context && ev.context) session.context = ev.context;
      if (!session.source && ev.source) session.source = ev.source;
      if (!session.inguruneTopicId && ev.inguruneTopicId) {
        session.inguruneTopicId = ev.inguruneTopicId;
        session.inguruneTopicTitle = ev.inguruneTopicTitle;
      }
      if (!session.mathAxis && ev.mathAxis) {
        session.mathAxis = ev.mathAxis;
      }
      if (!session.evaluatedAxes && ev.evaluatedAxes && ev.evaluatedAxes.length > 0) {
        session.evaluatedAxes = ev.evaluatedAxes;
      }
      if (!session.mathTopicId && ev.mathTopicId) {
        session.mathTopicId = ev.mathTopicId;
        session.mathTopicTitle = ev.mathTopicTitle;
      }
      if (!session.rubricId && ev.rubricId) {
        session.rubricId = ev.rubricId;
        session.rubricTitle = ev.rubricTitle;
      }
      if (evImages.length > 0) {
        const merged = mergeUniqueReferenceImages(session.pruebaImagenes, evImages);
        session.pruebaImagenes = merged;
        session.thumbnailUrl = merged[0]?.dataUrl;
      }

      session.entries.push({ student, evaluation: ev });
    }
  }

  const sessions = Array.from(sessionMap.values()).map((session) => {
    const gradedEntries = session.entries.filter((entry) => !entry.evaluation.isUngraded);
    const sum = gradedEntries.reduce(
      (acc, entry) => acc + (Number(entry.evaluation.overallScore) || 0),
      0
    );
    const avg =
      gradedEntries.length > 0 ? Number((sum / gradedEntries.length).toFixed(1)) : 0;

    session.entries.sort((a, b) => compareStudentsBySurname(a.student, b.student));
    return {
      ...session,
      averageScore: avg,
    };
  });

  // Sort most recent delivery date first, then alphabetically by title
  sessions.sort((a, b) => {
    const dateDiff = b.date.localeCompare(a.date);
    if (dateDiff !== 0) return dateDiff;
    return a.title.localeCompare(b.title);
  });

  return sessions;
}

interface TestHistoryModuleProps {
  groups: ClassGroup[];
  students: Student[];
  savedTests: SavedTestDefinition[];
  savedRubrics: Rubric[];
  pendingBatches?: PendingBatchJob[];
  checkingBatchIds?: Record<string, boolean>;
  settings: AppSettings;
  teacherEmail?: string | null;
  activeSubjectFilter?: SubjectId | 'all';
  focusTarget?: {
    groupId: string;
    type: SkillMode;
    sessionKey: string;
    nonce: number;
  } | null;
  lang: Language;
  t: Translations;
  onSaveEvaluation: (studentId: string, record: EvaluationRecord) => void;
  onSaveBatchEvaluations: (
    entries: Array<{ studentId: string; record: EvaluationRecord }>
  ) => void;
  onCheckBatchJob?: (jobId: string) => void;
  onDeletePendingBatchJob?: (jobId: string) => void;
  onUpdateEvaluation: (studentId: string, updated: EvaluationRecord) => void;
  onEditStudent: (student: Student) => void;
  onUpdateTestSession: (
    session: GroupedTestSession,
    payload: TestSessionUpdatePayload
  ) => void;
  onUpdateTestSessionImages: (
    session: GroupedTestSession,
    nextImages: StoredImageAsset[]
  ) => void;
  onDeleteTestSession: (
    title: string,
    targets: Array<{ studentId: string; evaluationId: string }>,
    savedTestId?: string
  ) => void;
  onDeleteSingleEvaluation: (studentId: string, evaluationId: string) => void;
  onMarkEvaluationEmailSent: (studentId: string, evaluationId: string, sentAtIso: string) => void;
  onGoToEvaluate: () => void;
  onOpenSettings: () => void;
  onNotify: (message: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
}

const SUBJECT_HISTORY_ORDER: SubjectId[] = [
  'euskera',
  'castellano',
  'ingurune',
  'matematika',
];

function resolveSessionSublevelKey(session: {
  asignatura: SubjectId;
  type: SkillMode;
  source?: EvaluationSource;
  inguruneTopicId?: InguruneTopicId;
  mathTopicId?: string;
  mathAxis?: MathAxisId;
}): string {
  if (session.asignatura === 'ingurune') {
    return `ing:${session.inguruneTopicId || 'europa_migrazioak'}`;
  }
  if (session.asignatura === 'matematika') {
    if (session.source === 'official_term_grade') return 'mat:official';
    return `mat:block-${resolveMathBlockNumber(session)}`;
  }
  return session.type === 'writing' ? 'writing' : 'reading';
}

function getSubjectHistoryIcon(subject: SubjectId): React.ComponentType<{ className?: string }> {
  switch (subject) {
    case 'euskera':
      return Languages;
    case 'castellano':
      return BookOpen;
    case 'ingurune':
      return Leaf;
    case 'matematika':
      return Calculator;
  }
}

export const TestHistoryModule: React.FC<TestHistoryModuleProps> = ({
  groups,
  students,
  savedTests,
  savedRubrics,
  pendingBatches = [],
  checkingBatchIds = {},
  settings,
  teacherEmail,
  activeSubjectFilter = 'all',
  focusTarget,
  lang,
  t,
  onSaveEvaluation,
  onSaveBatchEvaluations,
  onCheckBatchJob,
  onDeletePendingBatchJob,
  onUpdateEvaluation,
  onEditStudent,
  onUpdateTestSession,
  onUpdateTestSessionImages,
  onDeleteTestSession,
  onDeleteSingleEvaluation,
  onMarkEvaluationEmailSent,
  onGoToEvaluate,
  onOpenSettings,
  onNotify,
}) => {
  const promptPhotoInputRef = useRef<HTMLInputElement>(null);
  const uploadTargetSessionRef = useRef<GroupedTestSession | null>(null);
  const [promptCameraSession, setPromptCameraSession] = useState<GroupedTestSession | null>(null);

  const [groupFilter, setGroupFilter] = useState<string>('all');
  const [subjectFilter, setSubjectFilter] = useState<'all' | SubjectId>(activeSubjectFilter);
  const [modalityFilter, setModalityFilter] = useState<'all' | SkillMode>('all');
  const [termFilter, setTermFilter] = useState<TermFilterValue>('all');

  useEffect(() => {
    setSubjectFilter(activeSubjectFilter);
    if (activeSubjectFilter === 'ingurune' || activeSubjectFilter === 'matematika') {
      setModalityFilter('all');
    }
    if (activeSubjectFilter !== 'all') {
      const allowed = getAllowedGroupsForSubject(teacherEmail, groups, activeSubjectFilter);
      if (allowed.length === 1) {
        setGroupFilter(allowed[0].id);
      } else {
        setGroupFilter('all');
      }
    } else {
      setGroupFilter('all');
    }
  }, [activeSubjectFilter, teacherEmail, groups]);

  const allowedSubjects = useMemo(
    () => getAllowedSubjectsForTeacher(teacherEmail, groups),
    [teacherEmail, groups]
  );
  const [searchQuery, setSearchQuery] = useState<string>('');
  // 3-Level Hierarchical Accordion States: Level 1 (Subject) -> Level 2 (Sublevel) -> Level 3 (Tests)
  const [expandedSubjectIds, setExpandedSubjectIds] = useState<Record<string, boolean>>({});
  const [expandedSublevelKeys, setExpandedSublevelKeys] = useState<Record<string, boolean>>({});
  const [expandedSessions, setExpandedSessions] = useState<Record<string, boolean>>({});
  const [editingSession, setEditingSession] = useState<GroupedTestSession | null>(null);
  // Strict single-test submission detail view (NEVER redirects to global StudentDossierView)
  const [selectedSubmissionRef, setSelectedSubmissionRef] = useState<{
    studentId: string;
    evaluationId: string;
    sessionKey: string;
    subject: SubjectId;
    sublevelKey: string;
  } | null>(null);

  // When navigated from the top-bar Bell popover, auto-expand the target test's subject, sublevel, and student list
  useEffect(() => {
    if (!focusTarget) return;
    setSelectedSubmissionRef(null);
    const targetSession = buildTestSessions(groups, students, savedTests).find(
      (s) => s.key === focusTarget.sessionKey
    );
    if (targetSession) {
      const subKey = resolveSessionSublevelKey(targetSession);
      setExpandedSubjectIds((prev) => ({ ...prev, [targetSession.asignatura]: true }));
      setExpandedSublevelKeys((prev) => ({
        ...prev,
        [`${targetSession.asignatura}::${subKey}`]: true,
      }));
    }
    setExpandedSessions((prev) => ({ ...prev, [focusTarget.sessionKey]: true }));
  }, [focusTarget, groups, students, savedTests]);

  const visibleActiveBatches = useMemo(() => {
    return pendingBatches.filter((job) => {
      if (job.status !== 'pending_batch' && job.status !== 'failed') return false;
      if (!canTeacherViewClassSubject(teacherEmail, job.groupName, job.asignatura)) return false;
      if (subjectFilter !== 'all' && job.asignatura !== subjectFilter) return false;
      if (groupFilter !== 'all' && job.groupId !== groupFilter) return false;
      return true;
    });
  }, [pendingBatches, teacherEmail, subjectFilter, groupFilter]);
  const [pendingDeleteSession, setPendingDeleteSession] = useState<GroupedTestSession | null>(null);
  const [lateSubmissionSessionKey, setLateSubmissionSessionKey] = useState<string | null>(null);
  const [uploadingSessionKey, setUploadingSessionKey] = useState<string | null>(null);
  const [bulkEmailDialog, setBulkEmailDialog] = useState<{
    session: GroupedTestSession;
    mode: 'pending' | 'all';
  } | null>(null);
  const [bulkSendProgress, setBulkSendProgress] = useState<{
    sessionKey: string;
    sessionTitle: string;
    current: number;
    total: number;
    currentStudentName: string;
  } | null>(null);
  const [lightbox, setLightbox] = useState<{
    images: StoredImageAsset[];
    index: number;
    title: string;
    zoom: number;
  } | null>(null);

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

  const handleTriggerPromptUpload = (session: GroupedTestSession) => {
    uploadTargetSessionRef.current = session;
    promptPhotoInputRef.current?.click();
  };

  const handleTriggerPromptCamera = (session: GroupedTestSession) => {
    setPromptCameraSession(session);
  };

  const handlePromptFilesSelected = async (
    fileList: FileList | File[] | null,
    explicitSession?: GroupedTestSession | null
  ) => {
    const targetSession = explicitSession || uploadTargetSessionRef.current;
    if (!targetSession || !fileList || fileList.length === 0) return;

    const validFiles = Array.from(fileList).filter((f) => {
      const lower = f.name.toLowerCase();
      return (
        f.type.startsWith('image/') ||
        lower.endsWith('.jpg') ||
        lower.endsWith('.jpeg') ||
        lower.endsWith('.png') ||
        lower.endsWith('.webp') ||
        lower.endsWith('.heic')
      );
    });
    if (validFiles.length === 0) return;

    setUploadingSessionKey(targetSession.key);
    try {
      const additions: StoredImageAsset[] = [];
      const qualityMode = settings.imageQualityMode || 'economy';
      for (const file of validFiles) {
        const opt = await optimizeImageForStorage(file, {
          qualityMode,
          quality: 0.75,
          enhanceDocument: true,
        });
        additions.push({
          id: `ref-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          name: file.name,
          dataUrl: opt.dataUrl,
          sizeKb: opt.sizeKb,
        });
      }
      const nextImages = mergeUniqueReferenceImages(targetSession.pruebaImagenes, additions);
      onUpdateTestSessionImages(targetSession, nextImages);
    } finally {
      setUploadingSessionKey(null);
      uploadTargetSessionRef.current = null;
    }
  };

  const handleFinishPromptCamera = (
    files: File[],
    captured?: CapturedCameraPhoto[]
  ) => {
    const targetSession = promptCameraSession;
    setPromptCameraSession(null);
    if (!targetSession || files.length === 0) return;

    if (captured && captured.length > 0) {
      const additions: StoredImageAsset[] = captured.map((photo, idx) => ({
        id: `ref-cam-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
        name: photo.name,
        dataUrl: photo.optimized.dataUrl,
        sizeKb: photo.optimized.sizeKb,
      }));
      const nextImages = mergeUniqueReferenceImages(targetSession.pruebaImagenes, additions);
      onUpdateTestSessionImages(targetSession, nextImages);
      return;
    }

    void handlePromptFilesSelected(files, targetSession);
  };

  const allSessions = useMemo(
    () =>
      buildTestSessions(groups, students, savedTests).filter((session) =>
        canTeacherViewClassSubject(teacherEmail, session.groupName, session.asignatura)
      ),
    [groups, students, savedTests, teacherEmail]
  );

  const activeLateSession = useMemo(
    () =>
      lateSubmissionSessionKey
        ? allSessions.find((s) => s.key === lateSubmissionSessionKey) || null
        : null,
    [allSessions, lateSubmissionSessionKey]
  );

  const filteredSessions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allSessions.filter((session) => {
      if (groupFilter !== 'all' && session.groupId !== groupFilter) return false;
      if (subjectFilter !== 'all' && session.asignatura !== subjectFilter) return false;
      if (modalityFilter !== 'all' && session.type !== modalityFilter) return false;
      if (termFilter !== 'all' && getEvaluationTermByDate(session.date) !== termFilter) return false;
      if (q && !session.title.toLowerCase().includes(q) && !session.groupName.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [allSessions, groupFilter, subjectFilter, modalityFilter, termFilter, searchQuery]);

  const totalSubmissions = useMemo(
    () => filteredSessions.reduce((acc, s) => acc + s.entries.length, 0),
    [filteredSessions]
  );

  const globalAvg = useMemo(() => {
    let sum = 0;
    let count = 0;
    for (const s of filteredSessions) {
      for (const e of s.entries) {
        if (e.evaluation.isUngraded) continue;
        sum += Number(e.evaluation.overallScore) || 0;
        count += 1;
      }
    }
    return count > 0 ? Number((sum / count).toFixed(1)) : null;
  }, [filteredSessions]);

  const toggleSubjectExpanded = (subject: SubjectId) => {
    setExpandedSubjectIds((prev) => ({
      ...prev,
      [subject]: !prev[subject],
    }));
  };

  const toggleSublevelExpanded = (subject: SubjectId, bucketKey: string) => {
    const key = `${subject}::${bucketKey}`;
    setExpandedSublevelKeys((prev) => ({
      ...prev,
      [key]: !prev[key],
    }));
  };

  const toggleSession = (key: string) => {
    setExpandedSessions((prev) => ({
      ...prev,
      [key]: !prev[key],
    }));
  };

  const hasActiveHistoryFilter =
    searchQuery.trim().length > 0 ||
    groupFilter !== 'all' ||
    subjectFilter !== 'all' ||
    modalityFilter !== 'all' ||
    termFilter !== 'all';

  // Organize filtered test sessions by Level 1 (Subject) -> Level 2 (Blocks/Topics/Skills) -> Level 3 (Tests)
  const subjectBuckets = useMemo(() => {
    const bySubject = new Map<SubjectId, GroupedTestSession[]>();
    for (const s of filteredSessions) {
      const list = bySubject.get(s.asignatura) || [];
      list.push(s);
      bySubject.set(s.asignatura, list);
    }

    const orderedAllowed = SUBJECT_HISTORY_ORDER.filter((subj) =>
      allowedSubjects.includes(subj)
    );

    const buckets: Array<{
      subject: SubjectId;
      assignedGroupName: string | null;
      sessions: GroupedTestSession[];
      total: number;
      pendingUploadCount: number;
    }> = [];

    for (const subj of orderedAllowed) {
      if (subjectFilter !== 'all' && subjectFilter !== subj) continue;
      const list = bySubject.get(subj) || [];
      if (hasActiveHistoryFilter && subjectFilter === 'all' && list.length === 0) continue;

      const assignedGrp = getAssignedGroupForSubject(teacherEmail, groups, subj);
      const pendingUploadCount = list.filter(
        (s) =>
          Boolean(s.photosPending || s.uploadStatus === 'pending_uploads') &&
          s.entries.length === 0
      ).length;

      buckets.push({
        subject: subj,
        assignedGroupName: assignedGrp?.name || list[0]?.groupName || null,
        sessions: list,
        total: list.length,
        pendingUploadCount,
      });
    }

    return buckets;
  }, [allowedSubjects, filteredSessions, subjectFilter, teacherEmail, groups, hasActiveHistoryFilter]);

  const handleStartEditSession = (
    e: React.MouseEvent<HTMLButtonElement>,
    session: GroupedTestSession
  ) => {
    e.stopPropagation();
    setEditingSession(session);
  };

  const handleSaveEditSessionModal = (
    session: GroupedTestSession,
    payload: TestSessionUpdatePayload
  ) => {
    onUpdateTestSession(session, payload);
    setEditingSession(null);

    // Keep the destination subject and sublevel expanded so the user immediately sees the updated/moved test
    const nextSubKey = resolveSessionSublevelKey({
      asignatura: payload.asignatura,
      type: payload.type,
      source: session.source,
      inguruneTopicId: session.inguruneTopicId,
      mathTopicId: session.mathTopicId,
      mathAxis: session.mathAxis,
    });
    setExpandedSubjectIds((prev) => ({
      ...prev,
      [payload.asignatura]: true,
    }));
    setExpandedSublevelKeys((prev) => ({
      ...prev,
      [`${payload.asignatura}::${nextSubKey}`]: true,
    }));
  };

  const handleConfirmCascadeDelete = () => {
    if (!pendingDeleteSession) return;
    const targets = pendingDeleteSession.entries.map((entry) => ({
      studentId: entry.student.id,
      evaluationId: entry.evaluation.id,
    }));
    onDeleteTestSession(
      pendingDeleteSession.title,
      targets,
      pendingDeleteSession.savedTestId
    );
    setPendingDeleteSession(null);
  };

  const handleDeleteSingle = (entry: GroupedTestEntry, sessionTitle: string) => {
    if (
      window.confirm(t.history.confirmSingleDelete(entry.student.fullName, sessionTitle))
    ) {
      onDeleteSingleEvaluation(entry.student.id, entry.evaluation.id);
    }
  };

  const resolveEntryEmail = (entry: GroupedTestEntry): string => {
    const freshStudent = students.find((s) => s.id === entry.student.id) || entry.student;
    const raw = (
      freshStudent.email ||
      findMatchingStudentEmail(freshStudent.fullName) ||
      ''
    ).trim();
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(raw) ? raw : '';
  };

  const analyzeSessionRecipients = (session: GroupedTestSession) => {
    const withValidEmail: Array<{ entry: GroupedTestEntry; email: string }> = [];
    const missingEmail: GroupedTestEntry[] = [];

    for (const entry of session.entries) {
      const email = resolveEntryEmail(entry);
      if (email) {
        withValidEmail.push({ entry, email });
      } else {
        missingEmail.push(entry);
      }
    }

    const alreadySent = withValidEmail.filter((item) => Boolean(item.entry.evaluation.emailSentAt));
    const pendingSend = withValidEmail.filter((item) => !item.entry.evaluation.emailSentAt);

    return {
      withValidEmail,
      missingEmail,
      alreadySent,
      pendingSend,
    };
  };

  const handleOpenBulkEmailDialog = (session: GroupedTestSession) => {
    if (bulkSendProgress) return;
    const analysis = analyzeSessionRecipients(session);
    const defaultMode: 'pending' | 'all' =
      analysis.alreadySent.length > 0 && analysis.pendingSend.length > 0 ? 'pending' : 'all';
    setBulkEmailDialog({
      session,
      mode: defaultMode,
    });
  };

  const handleConfirmBulkEmailSend = async () => {
    if (!bulkEmailDialog || bulkSendProgress) return;
    const { session, mode } = bulkEmailDialog;
    const analysis = analyzeSessionRecipients(session);
    const targets =
      mode === 'pending' && analysis.alreadySent.length > 0 && analysis.pendingSend.length > 0
        ? analysis.pendingSend
        : analysis.withValidEmail;

    if (targets.length === 0) {
      onNotify(t.history.bulkEmailModal.noValidEmailsError, 'warning');
      return;
    }

    console.log(
      `[BulkEmail] Iniciando envío masivo para "${session.title}": ${targets.length} destinatarios (modo=${mode})`
    );

    // Close modal and acquire a valid Gmail OAuth token ONCE before iterating
    setBulkEmailDialog(null);
    setBulkSendProgress({
      sessionKey: session.key,
      sessionTitle: session.title,
      current: 0,
      total: targets.length,
      currentStudentName: targets[0].entry.student.fullName,
    });

    try {
      await getValidGmailAccessToken();
    } catch (err) {
      console.error('[BulkEmail] Error obteniendo token OAuth de Gmail:', err);
      const rawMsg = err instanceof Error ? err.message : String(err);
      setBulkSendProgress(null);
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

        setBulkSendProgress({
          sessionKey: session.key,
          sessionTitle: session.title,
          current: i + 1,
          total: targets.length,
          currentStudentName: freshStudent.fullName,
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
          console.log(
            `[BulkEmail] (${i + 1}/${targets.length}) Enviado a ${freshStudent.fullName} <${built.to}>`
          );
        } catch (err) {
          const errMsg = err instanceof Error ? err.message : String(err);
          failures.push({
            studentName: freshStudent.fullName,
            email,
            error: errMsg,
          });
          console.error(
            `[BulkEmail] (${i + 1}/${targets.length}) Error enviando a ${freshStudent.fullName} <${email}>:`,
            err
          );
        }

        // Respect Gmail API rate limits with a 600ms pause between consecutive messages
        if (i < targets.length - 1) {
          await new Promise<void>((resolve) => {
            window.setTimeout(resolve, 600);
          });
        }
      }
    } finally {
      setBulkSendProgress(null);
    }

    if (failures.length === 0) {
      onNotify(t.history.bulkEmailSummarySuccess(sentCount, targets.length), 'success');
    } else {
      console.warn('[BulkEmail] Resumen de fallos:', failures);
      onNotify(
        t.history.bulkEmailSummaryPartial(sentCount, targets.length, failures.length),
        sentCount > 0 ? 'warning' : 'error'
      );
    }
  };

  const bulkEmailDialogAnalysis = useMemo(
    () => (bulkEmailDialog ? analyzeSessionRecipients(bulkEmailDialog.session) : null),
    [bulkEmailDialog, students]
  );

  // Resolve live single-test submission when a student is clicked inside a specific test
  const resolvedSelectedSubmission = useMemo(() => {
    if (!selectedSubmissionRef) return null;
    const student = students.find((s) => s.id === selectedSubmissionRef.studentId);
    if (!student) return null;
    const evaluation = student.evaluations.find(
      (ev) => ev.id === selectedSubmissionRef.evaluationId
    );
    if (!evaluation) return null;
    const grp = groups.find((g) => g.id === (evaluation.groupId || student.groupId));
    return {
      student,
      evaluation,
      groupName: grp?.name || '—',
    };
  }, [selectedSubmissionRef, students, groups]);

  if (selectedSubmissionRef && resolvedSelectedSubmission) {
    return (
      <SingleTestSubmissionView
        student={resolvedSelectedSubmission.student}
        evaluation={resolvedSelectedSubmission.evaluation}
        groupName={resolvedSelectedSubmission.groupName}
        savedRubrics={savedRubrics}
        lang={lang}
        t={t}
        onBack={() => {
          const ref = selectedSubmissionRef;
          setSelectedSubmissionRef(null);
          // Ensure the teacher returns directly to the expanded student list of that exact test
          setExpandedSubjectIds((prev) => ({ ...prev, [ref.subject]: true }));
          setExpandedSublevelKeys((prev) => ({
            ...prev,
            [`${ref.subject}::${ref.sublevelKey}`]: true,
          }));
          setExpandedSessions((prev) => ({ ...prev, [ref.sessionKey]: true }));
        }}
        onEditStudent={onEditStudent}
        onUpdateEvaluation={onUpdateEvaluation}
        onDeleteEvaluation={onDeleteSingleEvaluation}
        onMarkEvaluationEmailSent={onMarkEvaluationEmailSent}
        onNotify={onNotify}
      />
    );
  }

  return (
    <div className="space-y-5">
      {/* Hidden multi-file input for attaching/updating reference prompt photos from gallery */}
      <input
        ref={promptPhotoInputRef}
        type="file"
        accept="image/*"
        multiple
        onChange={(e) => {
          void handlePromptFilesSelected(e.target.files);
          e.target.value = '';
        }}
        className="hidden"
      />

      {/* Minimalist High-Contrast Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-2xl font-extrabold tracking-tight text-[#111A21]">
            {t.history.title}
          </h2>
          <p className="text-xs sm:text-sm text-slate-500 mt-1 max-w-3xl">{t.history.subtitle}</p>
        </div>

        <button
          type="button"
          onClick={onGoToEvaluate}
          className="inline-flex shrink-0 items-center justify-center gap-2 rounded-full bg-[#00D09C] px-5 py-2.5 text-xs font-extrabold text-[#0B1F1A] shadow-sm shadow-[#00D09C]/25 hover:bg-[#00B588] transition min-h-[42px]"
        >
          <Sparkles className="h-4 w-4" />
          {t.history.goToEvaluate}
        </button>
      </div>

      {/* Active Bulk Email Sending Progress Banner */}
      {bulkSendProgress && (
        <div className="rounded-3xl bg-[#111A21] p-4 sm:p-5 text-white shadow-md space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 font-extrabold text-white min-w-0">
              <Loader2 className="h-4 w-4 animate-spin text-[#00D09C] shrink-0" />
              <span className="truncate tabular-nums">
                {t.history.bulkEmailSendingProgress(
                  Math.max(1, bulkSendProgress.current),
                  bulkSendProgress.total
                )}{' '}
                · {bulkSendProgress.sessionTitle}
              </span>
            </div>
            <span className="text-[11px] font-semibold text-[#00D09C] truncate">
              {bulkSendProgress.currentStudentName}
            </span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-white/10">
            <div
              className="h-full rounded-full bg-[#00D09C] transition-all duration-300"
              style={{
                width: `${Math.max(
                  4,
                  Math.round((bulkSendProgress.current / Math.max(1, bulkSendProgress.total)) * 100)
                )}%`,
              }}
            />
          </div>
        </div>
      )}

      {/* Dark Charcoal & White Summary KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
        <div className="rounded-3xl bg-[#111A21] p-5 text-white shadow-md shadow-[#111A21]/10">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-400">
            <span>{t.history.statsTests}</span>
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#18222B] text-[#00D09C]">
              <History className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-2.5 text-3xl font-extrabold text-white tabular-nums">
            {filteredSessions.length}
          </p>
        </div>

        <div className="rounded-3xl bg-white p-5 shadow-[0_2px_14px_rgba(17,26,33,0.05)] border border-[#111A21]/[0.05]">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>{t.history.statsSubmissions}</span>
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#F2F4F7] text-[#111A21]">
              <ClipboardCheck className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-2.5 text-3xl font-extrabold text-[#111A21] tabular-nums">
            {totalSubmissions}
          </p>
        </div>

        <div className="rounded-3xl bg-white p-5 shadow-[0_2px_14px_rgba(17,26,33,0.05)] border border-[#111A21]/[0.05]">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>{t.history.statsGlobalAvg}</span>
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#00D09C]/15 text-[#00A87E]">
              <Award className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-2.5 text-3xl font-extrabold text-[#111A21] tabular-nums">
            {globalAvg !== null ? (
              <>
                {globalAvg.toFixed(1)}
                <span className="text-sm font-bold text-slate-400 ml-1">/ 10</span>
              </>
            ) : (
              '—'
            )}
          </p>
        </div>
      </div>

      {/* Filters Toolbar */}
      {allSessions.length > 0 && (
        <div className="space-y-3 rounded-3xl bg-white p-4 shadow-[0_2px_14px_rgba(17,26,33,0.05)] border border-[#111A21]/[0.05]">
          <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <div className="relative flex-1 max-w-md">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t.history.searchPlaceholder}
                className="w-full rounded-full border border-transparent bg-[#F2F4F7] py-2.5 pl-10 pr-4 text-xs font-medium text-[#111A21] placeholder:text-slate-400 focus:border-[#00D09C] focus:bg-white focus:outline-none transition"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={subjectFilter}
                onChange={(e) => {
                  const next = e.target.value as 'all' | SubjectId;
                  setSubjectFilter(next);
                  if (next === 'ingurune' || next === 'matematika') {
                    setModalityFilter('all');
                  }
                }}
                className="rounded-full border border-transparent bg-[#F2F4F7] px-3.5 py-2 text-xs font-bold text-[#111A21] focus:border-[#00D09C] focus:bg-white focus:outline-none"
              >
                <option value="all">{t.history.allSubjects}</option>
                {allowedSubjects.map((subj) => (
                  <option key={subj} value={subj}>
                    {getSubjectLabel(subj, lang)}
                  </option>
                ))}
              </select>

              <select
                value={groupFilter}
                onChange={(e) => setGroupFilter(e.target.value)}
                className="rounded-full border border-transparent bg-[#F2F4F7] px-3.5 py-2 text-xs font-bold text-[#111A21] focus:border-[#00D09C] focus:bg-white focus:outline-none"
              >
                <option value="all">{t.history.allGroups}</option>
                {groups.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                  </option>
                ))}
              </select>

              {subjectFilter !== 'ingurune' && subjectFilter !== 'matematika' && (
                <select
                  value={modalityFilter}
                  onChange={(e) => setModalityFilter(e.target.value as 'all' | SkillMode)}
                  className="rounded-full border border-transparent bg-[#F2F4F7] px-3.5 py-2 text-xs font-bold text-[#111A21] focus:border-[#00D09C] focus:bg-white focus:outline-none"
                >
                  <option value="all">{t.history.allModalities}</option>
                  <option value="reading">{t.rubrics.readingCardTitle}</option>
                  <option value="writing">{t.rubrics.writingCardTitle}</option>
                </select>
              )}
            </div>
          </div>

          {/* Term Filter Bar (Guztiak / 1. Ebaluazioa / 2. Ebaluazioa / 3. Ebaluazioa) */}
          <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-100">
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-400 mr-1.5">
              {t.subjects.terms.filterLabel}:
            </span>
            {(['all', ...EVALUATION_TERMS] as TermFilterValue[]).map((termVal) => {
              const active = termFilter === termVal;
              const label =
                termVal === 'all'
                  ? t.subjects.terms.all
                  : getTermLabel(termVal, lang, false);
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
        </div>
      )}

      {/* Active / Pending Gemini Batch API Jobs ("Batch zain / En proceso") */}
      {visibleActiveBatches.length > 0 && (
        <div className="rounded-3xl bg-[#111A21] p-4 sm:p-5 text-white shadow-lg shadow-[#111A21]/15 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-2xl bg-[#00D09C]/20 text-[#00D09C]">
                <Layers className="h-4.5 w-4.5" />
              </div>
              <div>
                <h3 className="text-sm font-extrabold text-white">
                  {lang === 'eu' ? 'Batch zain · Prozesuan' : 'Lotes Batch en proceso'}
                </h3>
                <p className="text-[11px] font-medium text-slate-400">
                  {lang === 'eu'
                    ? 'Aplikazioa irekitzean automatikoki egiaztatzen dira, edo eskuz egiazta ditzakezu.'
                    : 'Se comprueban automáticamente al volver a la app, o puedes comprobarlos manualmente.'}
                </p>
              </div>
            </div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#00D09C]/15 px-3 py-1 text-xs font-extrabold text-[#00D09C] tabular-nums">
              {visibleActiveBatches.length}
            </span>
          </div>

          <div className="space-y-2.5">
            {visibleActiveBatches.map((job) => {
              const isChecking = Boolean(checkingBatchIds[job.id]);
              const isFailed = job.status === 'failed';
              const term = getEvaluationTermByDate(job.date);
              return (
                <div
                  key={job.id}
                  className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between rounded-2xl bg-[#18222B] border border-white/10 p-3.5"
                >
                  <div className="min-w-0 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-extrabold ${
                          isFailed
                            ? 'bg-[#E55353]/20 text-[#FF8C8C]'
                            : 'bg-[#00D09C]/20 text-[#00D09C]'
                        }`}
                      >
                        {!isFailed && (
                          <span className="h-1.5 w-1.5 rounded-full bg-[#00D09C] animate-pulse" />
                        )}
                        {isFailed
                          ? lang === 'eu'
                            ? 'Batch errorea'
                            : 'Error en Batch'
                          : lang === 'eu'
                            ? 'Batch zain / En proceso'
                            : 'Batch en proceso'}
                      </span>
                      <span className="rounded-full bg-white/10 px-2.5 py-0.5 font-bold text-white">
                        {job.groupName}
                      </span>
                      <span
                        className={`rounded-full border px-2 py-0.5 font-extrabold ${getSubjectBadgeClasses(
                          job.asignatura
                        )}`}
                      >
                        {getSubjectLabel(job.asignatura, lang)}
                      </span>
                      <span className="rounded-full bg-white/10 px-2 py-0.5 font-semibold text-slate-300 tabular-nums">
                        {getTermLabel(term, lang, true)} · {job.date}
                      </span>
                    </div>

                    <p className="text-sm font-extrabold text-white truncate">{job.title}</p>
                    <p className="text-[11px] text-slate-400">
                      {lang === 'eu'
                        ? `${job.items.length} entrega · ${job.actualModelUsed || job.modelUsed} (${job.reasoningLevel})`
                        : `${job.items.length} entregas · ${job.actualModelUsed || job.modelUsed} (${job.reasoningLevel})`}
                    </p>
                    {isFailed && job.errorMessage && (
                      <p className="text-[11px] font-semibold text-[#FF8C8C]">
                        {job.errorMessage}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {!isFailed && onCheckBatchJob && (
                      <button
                        type="button"
                        disabled={isChecking}
                        onClick={() => onCheckBatchJob(job.id)}
                        className="inline-flex items-center gap-1.5 rounded-full bg-[#00D09C] px-3.5 py-2 text-xs font-extrabold text-[#0B1F1A] shadow-xs hover:bg-[#00B588] disabled:opacity-60 transition"
                      >
                        {isChecking ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <RefreshCw className="h-3.5 w-3.5" />
                        )}
                        <span>
                          {lang === 'eu' ? 'Egiaztatu emaitzak' : 'Comprobar resultados'}
                        </span>
                      </button>
                    )}
                    {onDeletePendingBatchJob && (
                      <button
                        type="button"
                        onClick={() => onDeletePendingBatchJob(job.id)}
                        title={lang === 'eu' ? 'Kendu zerrendatik' : 'Eliminar de la lista'}
                        className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-slate-300 hover:bg-[#E55353]/25 hover:text-[#FF8C8C] transition"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Sessions List or Empty State */}
      {allSessions.length === 0 && visibleActiveBatches.length === 0 ? (
        <div className="rounded-3xl bg-white px-6 py-16 text-center shadow-[0_2px_14px_rgba(17,26,33,0.05)] border border-[#111A21]/[0.05] space-y-3">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#111A21] text-[#00D09C]">
            <History className="h-7 w-7" />
          </div>
          <h3 className="text-base font-extrabold text-[#111A21]">{t.history.emptyTitle}</h3>
          <p className="mx-auto max-w-md text-xs leading-relaxed text-slate-500">
            {t.history.emptyDesc}
          </p>
          <button
            type="button"
            onClick={onGoToEvaluate}
            className="mt-2 inline-flex items-center gap-2 rounded-full bg-[#00D09C] px-5 py-2.5 text-xs font-extrabold text-[#0B1F1A] shadow-sm hover:bg-[#00B588] transition"
          >
            <Sparkles className="h-4 w-4" />
            {t.history.goToEvaluate}
          </button>
        </div>
      ) : filteredSessions.length === 0 ? (
        <div className="rounded-3xl bg-white px-6 py-12 text-center shadow-[0_2px_14px_rgba(17,26,33,0.05)] border border-[#111A21]/[0.05] space-y-3">
          <p className="text-sm font-extrabold text-[#111A21]">{t.history.noResultsTitle}</p>
          <button
            type="button"
            onClick={() => {
              setGroupFilter('all');
              setSubjectFilter('all');
              setModalityFilter('all');
              setTermFilter('all');
              setSearchQuery('');
            }}
            className="rounded-full bg-[#111A21] px-4 py-2 text-xs font-bold text-white hover:bg-[#18222B] transition"
          >
            {t.history.clearFilters}
          </button>
        </div>
      ) : (
        /* 3-Level Hierarchical Accordion: Level 1 (Subject) -> Level 2 (Blocks/Topics/Skills) -> Level 3 (Tests) */
        <div className="space-y-3">
          {!hasActiveHistoryFilter && (
            <p className="text-xs font-medium text-slate-500 px-1">
              {lang === 'eu'
                ? 'Ireki arlo bat (Euskara, Gaztelania, Ingurune edo Matematika) bloke, gai eta probak ikusteko.'
                : 'Despliega una asignatura (Euskara, Castellano, Ingurune o Matematika) para ver sus bloques, temas y pruebas.'}
            </p>
          )}

          {subjectBuckets.map(
            ({ subject, assignedGroupName, sessions: subjectSessions, total, pendingUploadCount }) => {
              const isSubjectExpanded = hasActiveHistoryFilter
                ? true
                : Boolean(expandedSubjectIds[subject]);
              const SubjectIcon = getSubjectHistoryIcon(subject);

              const sublevels: Array<{
                key: string;
                skillFilter?: SkillMode;
                title: string;
                mathBlockNumber?: 1 | 2 | 3;
                sessions: GroupedTestSession[];
                icon: React.ComponentType<{ className?: string }>;
                iconClasses: string;
              }> = [];

              if (subject === 'ingurune') {
                for (const topic of INGURUNE_TOPICS) {
                  sublevels.push({
                    key: `ing:${topic.id}`,
                    title: topic.title,
                    sessions: subjectSessions.filter(
                      (s) => (s.inguruneTopicId || 'europa_migrazioak') === topic.id
                    ),
                    icon: Leaf,
                    iconClasses: 'bg-[#00D09C] text-[#0B1F1A]',
                  });
                }
              } else if (subject === 'matematika') {
                const officialMath = subjectSessions.filter(
                  (s) => s.source === 'official_term_grade'
                );
                if (officialMath.length > 0) {
                  sublevels.push({
                    key: 'mat:official',
                    title: t.subjects.sourceBadges.officialTermGrade,
                    sessions: officialMath,
                    icon: Award,
                    iconClasses: 'bg-[#00D09C] text-[#0B1F1A]',
                  });
                }
                for (const block of MATH_TOPIC_BLOCKS) {
                  sublevels.push({
                    key: `mat:block-${block.blockNumber}`,
                    title: block.label,
                    mathBlockNumber: block.blockNumber,
                    sessions: subjectSessions.filter(
                      (s) =>
                        s.source !== 'official_term_grade' &&
                        resolveMathBlockNumber(s) === block.blockNumber
                    ),
                    icon: Calculator,
                    iconClasses: 'bg-[#111A21] text-[#00D09C]',
                  });
                }
              } else {
                sublevels.push(
                  {
                    key: 'writing',
                    skillFilter: 'writing',
                    title: t.rubrics.writingCardTitle,
                    sessions: subjectSessions.filter((s) => s.type === 'writing'),
                    icon: PenTool,
                    iconClasses: 'bg-[#00D09C] text-[#0B1F1A]',
                  },
                  {
                    key: 'reading',
                    skillFilter: 'reading',
                    title: t.rubrics.readingCardTitle,
                    sessions: subjectSessions.filter((s) => s.type === 'reading'),
                    icon: BookOpen,
                    iconClasses: 'bg-[#111A21] text-white',
                  }
                );
              }

              const renderSessionCard = (session: GroupedTestSession) => {
                const isExpanded = Boolean(expandedSessions[session.key]);
                const isPhotosPending =
                  Boolean(session.photosPending || session.uploadStatus === 'pending_uploads') &&
                  session.entries.length === 0;
                const typologyMeta = session.typology
                  ? TEXT_TYPOLOGIES.find((item) => item.id === session.typology)
                  : undefined;

              return (
                <div
                  key={session.key}
                  className="rounded-2xl bg-white border border-[#111A21]/[0.06] shadow-[0_1px_8px_rgba(17,26,33,0.04)] overflow-hidden"
                >
                  {/* Test Session Row / Card Header */}
                  <div className="flex flex-col gap-4 p-4 sm:p-5 lg:flex-row lg:items-center lg:justify-between">
                    <div className="flex items-start gap-3.5 min-w-0 flex-1">
                      {/* Prominent Expandable Reference Prompt Thumbnail(s) OR Clean Attach-Photo Placeholder */}
                      {session.pruebaImagenes && session.pruebaImagenes.length > 0 ? (
                        <div className="flex flex-col items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() =>
                              setLightbox({
                                images: session.pruebaImagenes!,
                                index: 0,
                                title: session.title,
                                zoom: 1,
                              })
                            }
                            className="group relative h-16 w-16 sm:h-[72px] sm:w-[72px] overflow-hidden rounded-2xl border-2 border-[#111A21]/15 bg-[#F2F4F7] hover:border-[#00D09C] transition"
                            title={t.dossier.zoomHint}
                          >
                            <img
                              src={session.pruebaImagenes[0].dataUrl}
                              alt={session.title}
                              className="h-full w-full object-cover transition group-hover:scale-110"
                            />
                            {session.pruebaImagenes.length > 1 && (
                              <span className="absolute bottom-1 right-1 rounded-full bg-[#111A21]/90 px-1.5 py-0.5 font-mono text-[9px] font-extrabold text-[#00D09C] tabular-nums">
                                1/{session.pruebaImagenes.length}
                              </span>
                            )}
                            <span className="absolute inset-0 flex items-center justify-center bg-[#111A21]/0 group-hover:bg-[#111A21]/35 transition">
                              <ZoomIn className="h-4 w-4 text-white opacity-0 group-hover:opacity-100 transition" />
                            </span>
                          </button>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              disabled={uploadingSessionKey === session.key}
                              onClick={() => handleTriggerPromptUpload(session)}
                              className="inline-flex items-center gap-0.5 text-[10px] font-bold text-[#111A21] hover:text-[#00A87E] disabled:opacity-50"
                            >
                              {uploadingSessionKey === session.key ? (
                                <Loader2 className="h-2.5 w-2.5 animate-spin" />
                              ) : (
                                <ImagePlus className="h-2.5 w-2.5" />
                              )}
                              <span>
                                {uploadingSessionKey === session.key
                                  ? t.history.uploadingPromptPhoto
                                  : t.history.updatePromptPhotoBtn}
                              </span>
                            </button>
                            <button
                              type="button"
                              disabled={uploadingSessionKey === session.key}
                              onClick={() => handleTriggerPromptCamera(session)}
                              title={t.evaluate.takePhotoBtn}
                              className="inline-flex items-center text-[10px] font-bold text-[#00A87E] hover:text-[#0B5A46] disabled:opacity-50"
                            >
                              <Camera className="h-3 w-3" />
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="flex flex-col gap-1.5 shrink-0">
                          <button
                            type="button"
                            disabled={uploadingSessionKey === session.key}
                            onClick={() => handleTriggerPromptUpload(session)}
                            title={t.history.addPromptPhotoBtn}
                            className="group flex h-[60px] w-[110px] sm:w-[126px] flex-col items-center justify-center gap-1 rounded-2xl border border-dashed border-[#111A21]/20 bg-[#F2F4F7] px-2 text-center text-[#111A21] hover:border-[#00D09C] hover:bg-[#00D09C]/10 transition disabled:opacity-50"
                          >
                            {uploadingSessionKey === session.key ? (
                              <Loader2 className="h-4 w-4 animate-spin text-[#00A87E]" />
                            ) : (
                              <ImagePlus className="h-4 w-4 text-[#00A87E] group-hover:scale-110 transition" />
                            )}
                            <span className="text-[10px] font-bold leading-tight">
                              {uploadingSessionKey === session.key
                                ? t.history.uploadingPromptPhoto
                                : t.history.addPromptPhotoBtn}
                            </span>
                          </button>
                          <button
                            type="button"
                            disabled={uploadingSessionKey === session.key}
                            onClick={() => handleTriggerPromptCamera(session)}
                            className="inline-flex items-center justify-center gap-1 rounded-full bg-[#111A21] px-2.5 py-1 text-[10px] font-bold text-white hover:bg-[#18222B] transition disabled:opacity-50"
                          >
                            <Camera className="h-3 w-3 text-[#00D09C]" />
                            <span>{t.evaluate.takePhotoBtn}</span>
                          </button>
                        </div>
                      )}

                      {/* Test Metadata */}
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-1.5 text-xs">
                          <span className="rounded-full bg-[#111A21] px-2.5 py-0.5 text-[10px] font-extrabold text-white">
                            {session.groupName}
                          </span>
                          <span
                            className={`rounded-full border px-2.5 py-0.5 text-[11px] font-extrabold ${getSubjectBadgeClasses(
                              session.asignatura
                            )}`}
                          >
                            {getSubjectLabel(session.asignatura, lang)}
                          </span>
                          <span className="inline-flex items-center gap-1 rounded-full bg-[#F2F4F7] px-2.5 py-0.5 font-semibold text-[#111A21] tabular-nums">
                            <Calendar className="h-3 w-3 text-[#00A87E]" />
                            {session.date}
                          </span>
                          {(() => {
                            const sessionTerm = getEvaluationTermByDate(session.date);
                            return (
                              <span
                                className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-extrabold ${getTermBadgeClasses(
                                  sessionTerm
                                )}`}
                              >
                                {getTermLabel(sessionTerm, lang, true)}
                              </span>
                            );
                          })()}
                          {session.asignatura === 'ingurune' && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-[11px] font-bold text-emerald-800">
                              <Leaf className="h-3 w-3 shrink-0" />
                              {session.inguruneTopicTitle ||
                                getInguruneTopicTitle(session.inguruneTopicId)}
                            </span>
                          )}
                          {session.asignatura === 'matematika' &&
                            session.source !== 'official_term_grade' && (
                              <>
                                <span className="inline-flex items-center gap-1 rounded-full bg-[#111A21] px-2.5 py-0.5 text-[11px] font-bold text-[#00D09C]">
                                  <Calculator className="h-3 w-3 shrink-0" />
                                  {getMathBlockShortLabel(resolveMathBlockNumber(session))}
                                </span>
                                <span className="inline-flex items-center rounded-full bg-[#00D09C]/15 border border-[#00D09C]/30 px-2 py-0.5 text-[10px] font-extrabold text-[#007D5E]">
                                  {getMathAxisLabel(session.mathAxis, lang, true)}
                                </span>
                                {session.mathTopicTitle && (
                                  <span className="inline-flex items-center rounded-full bg-amber-50 border border-amber-200 px-2.5 py-0.5 text-[10px] font-bold text-amber-900 max-w-[260px] truncate">
                                    {session.mathTopicTitle}
                                  </span>
                                )}
                              </>
                            )}
                          {session.source === 'official_term_grade' && (
                            <span className="inline-flex items-center rounded-full bg-[#111A21] px-2.5 py-0.5 text-[10px] font-extrabold text-[#00D09C]">
                              {t.subjects.sourceBadges.officialTermGrade}
                            </span>
                          )}
                          {isLanguageSubject(session.asignatura) &&
                            session.type === 'writing' &&
                            typologyMeta && (
                              <span className="inline-flex items-center gap-1 rounded-full bg-[#00D09C]/12 px-2.5 py-0.5 text-[11px] font-bold text-[#0B5A46]">
                                {typologyMeta.title[lang]}
                              </span>
                            )}
                          {session.source === 'manual' && (
                            <span className="inline-flex items-center rounded-full bg-[#F2F4F7] border border-slate-200 px-2 py-0.5 text-[10px] font-bold text-slate-600">
                              {t.subjects.sourceBadges.manual}
                            </span>
                          )}
                          {session.source === 'teacher_graded_scan' && (
                            <span className="inline-flex items-center rounded-full bg-[#00D09C]/15 border border-[#00D09C]/30 px-2 py-0.5 text-[10px] font-bold text-[#008663]">
                              {t.subjects.sourceBadges.teacherGradedScan}
                            </span>
                          )}
                          <span className="rounded-full bg-[#F2F4F7] px-2 py-0.5 font-mono text-[10px] font-bold text-slate-500">
                            {session.language.toUpperCase()}
                          </span>
                        </div>

                        <h3 className="text-base font-extrabold text-[#111A21] truncate">
                          {session.title}
                        </h3>

                        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                          <span className="inline-flex items-center gap-1.5 font-bold text-[#111A21]/80 tabular-nums">
                            <Users className="h-3.5 w-3.5 text-slate-400" />
                            {t.history.evaluatedRatio(
                              session.entries.length,
                              session.totalStudentsInGroup
                            )}
                          </span>

                          {session.entries.length > 0 && (() => {
                            const sentCountInSession = session.entries.filter((e) =>
                              Boolean(e.evaluation.emailSentAt)
                            ).length;
                            const isThisSessionSending =
                              bulkSendProgress?.sessionKey === session.key;
                            const allAlreadySent =
                              sentCountInSession > 0 &&
                              sentCountInSession === session.entries.length;

                            return (
                              <>
                                {sentCountInSession > 0 && (
                                  <span className="inline-flex items-center gap-1 rounded-full bg-[#00D09C]/15 border border-[#00D09C]/30 px-2.5 py-0.5 text-[10px] font-bold text-[#008663] tabular-nums">
                                    <MailCheck className="h-3 w-3 text-[#00A87E]" />
                                    {t.history.bulkEmailSentRatioBadge(
                                      sentCountInSession,
                                      session.entries.length
                                    )}
                                  </span>
                                )}

                                <button
                                  type="button"
                                  disabled={Boolean(bulkSendProgress)}
                                  onClick={() => handleOpenBulkEmailDialog(session)}
                                  className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[11px] font-extrabold shadow-2xs transition disabled:opacity-60 disabled:cursor-not-allowed ${
                                    isThisSessionSending
                                      ? 'bg-[#111A21] text-[#00D09C] cursor-wait'
                                      : allAlreadySent
                                        ? 'bg-[#111A21] text-white hover:bg-[#18222B]'
                                        : 'bg-[#00D09C] text-[#0B1F1A] hover:bg-[#00B588]'
                                  }`}
                                >
                                  {isThisSessionSending && bulkSendProgress ? (
                                    <>
                                      <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />
                                      <span className="tabular-nums">
                                        {t.history.bulkEmailSendingProgress(
                                          Math.max(1, bulkSendProgress.current),
                                          bulkSendProgress.total
                                        )}
                                      </span>
                                    </>
                                  ) : (
                                    <>
                                      <Mail className="h-3.5 w-3.5 shrink-0" />
                                      <span>{t.history.bulkEmailBtn}</span>
                                    </>
                                  )}
                                </button>
                              </>
                            );
                          })()}
                        </div>
                      </div>
                    </div>

                    {/* Right side: Group Average + Add Work / Upload Photos + Edit + Expand + Delete */}
                    <div className="flex flex-wrap items-center justify-between lg:justify-end gap-2 shrink-0">
                      {session.entries.length === 0 ? (
                        <span
                          className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[11px] font-extrabold ${
                            isPhotosPending
                              ? 'border-amber-300 bg-amber-50 text-amber-900'
                              : 'border-amber-200 bg-amber-50 text-amber-800'
                          }`}
                        >
                          {isPhotosPending ? (
                            <Camera className="h-3.5 w-3.5 text-amber-600" />
                          ) : (
                            <Sparkles className="h-3.5 w-3.5 text-amber-600" />
                          )}
                          {isPhotosPending
                            ? lang === 'eu'
                              ? 'Argazkiak igotzeko zain'
                              : 'Pendiente de subir fotos'
                            : t.history.zeroEvaluatedBadge}
                        </span>
                      ) : (
                        <div
                          className={`rounded-2xl border px-3.5 py-1.5 text-center ${getScoreBadgeClasses(
                            session.averageScore
                          )}`}
                        >
                          <p className="text-[9px] font-bold uppercase tracking-wider opacity-75">
                            {t.history.groupAvgLabel}
                          </p>
                          <p className="text-sm font-extrabold tabular-nums">
                            {session.averageScore.toFixed(1)} / 10
                          </p>
                        </div>
                      )}

                      <button
                        type="button"
                        onClick={() => setLateSubmissionSessionKey(session.key)}
                        className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-extrabold shadow-xs transition ${
                          isPhotosPending
                            ? 'bg-[#00D09C] text-[#0B1F1A] hover:bg-[#00B588]'
                            : 'bg-[#111A21] text-white hover:bg-[#18222B]'
                        }`}
                      >
                        {isPhotosPending ? (
                          <Camera className="h-3.5 w-3.5" />
                        ) : (
                          <UserPlus className="h-3.5 w-3.5 text-[#00D09C]" />
                        )}
                        <span>
                          {isPhotosPending
                            ? lang === 'eu'
                              ? 'Argazkiak igo'
                              : 'Subir pruebas'
                            : t.history.addLateStudentBtn}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={(e) => handleStartEditSession(e, session)}
                        className="inline-flex items-center gap-1.5 rounded-full bg-[#F2F4F7] px-3.5 py-2 text-xs font-bold text-[#111A21] hover:bg-[#E5EAF0] transition"
                      >
                        <Pencil className="h-3.5 w-3.5 text-slate-600" />
                        <span>{t.history.editTestBtn}</span>
                      </button>

                      {session.entries.length > 0 && (
                        <button
                          type="button"
                          onClick={() => toggleSession(session.key)}
                          className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-bold transition ${
                            isExpanded
                              ? 'bg-[#00D09C]/15 text-[#008663]'
                              : 'border border-[#111A21]/10 bg-white text-[#111A21] hover:bg-[#F2F4F7]'
                          }`}
                        >
                          <span>
                            {isExpanded ? t.history.hideStudentsBtn : t.history.viewStudentsBtn}
                          </span>
                          {isExpanded ? (
                            <ChevronUp className="h-4 w-4" />
                          ) : (
                            <ChevronDown className="h-4 w-4" />
                          )}
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => setPendingDeleteSession(session)}
                        className="inline-flex items-center gap-1.5 rounded-full border border-[#E55353]/25 bg-[#E55353]/10 px-3.5 py-2 text-xs font-bold text-[#C93B3B] hover:bg-[#E55353]/20 transition"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>{t.history.deleteFullTestBtn}</span>
                      </button>
                    </div>
                  </div>

                  {/* Expandable Per-Student List (Opens Single-Test Submission Report — NEVER Global Dossier) */}
                  {isExpanded && (
                    <div className="border-t border-slate-100 bg-[#F4F6F8]/70 p-3.5 sm:p-5">
                      <div className="space-y-2">
                        {session.entries.map((entry) => (
                          <div
                            key={entry.evaluation.id}
                            role="button"
                            tabIndex={0}
                            onClick={() => {
                              setSelectedSubmissionRef({
                                studentId: entry.student.id,
                                evaluationId: entry.evaluation.id,
                                sessionKey: session.key,
                                subject: session.asignatura,
                                sublevelKey: resolveSessionSublevelKey(session),
                              });
                              window.scrollTo({ top: 0, behavior: 'smooth' });
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                setSelectedSubmissionRef({
                                  studentId: entry.student.id,
                                  evaluationId: entry.evaluation.id,
                                  sessionKey: session.key,
                                  subject: session.asignatura,
                                  sublevelKey: resolveSessionSublevelKey(session),
                                });
                                window.scrollTo({ top: 0, behavior: 'smooth' });
                              }
                            }}
                            title={t.history.viewSubmissionTooltip}
                            className="group flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[#F2F4F7] hover:bg-white border border-transparent hover:border-[#00D09C]/40 hover:shadow-[0_2px_10px_rgba(17,26,33,0.06)] px-3.5 py-3 cursor-pointer transition"
                          >
                            <div className="flex items-center gap-3 min-w-0 flex-1">
                              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#111A21] font-mono text-[10px] font-extrabold text-[#00D09C]">
                                {entry.student.code.slice(-2)}
                              </span>
                              <div className="min-w-0 flex-1">
                                <p className="text-xs sm:text-sm font-extrabold text-[#111A21] group-hover:text-[#008663] truncate transition">
                                  {entry.student.fullName}
                                </p>
                                <p className="text-[10px] font-semibold text-slate-400">
                                  {entry.student.code} · {t.history.viewSubmissionTooltip}
                                </p>
                              </div>
                            </div>

                            <div className="flex items-center gap-2 shrink-0">
                              {entry.evaluation.emailSentAt && (
                                <span
                                  className="inline-flex items-center gap-1 rounded-full border border-[#00D09C]/30 bg-[#00D09C]/15 px-2.5 py-0.5 text-[10px] font-bold text-[#008663]"
                                  title={entry.evaluation.emailSentAt}
                                >
                                  <MailCheck className="h-3 w-3 text-[#00A87E]" />
                                  <span className="hidden sm:inline">
                                    {t.dossier.emailSentBadge}
                                  </span>
                                </span>
                              )}
                              {entry.evaluation.source === 'official_term_grade' ? (
                                <div className="flex flex-wrap items-center gap-1.5">
                                  {entry.evaluation.officialIndicators &&
                                    (['ZE', 'ENE', 'PE', 'OJ', 'OJE'] as const).map((indKey) => {
                                      const val = entry.evaluation.officialIndicators?.[indKey];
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
                                      entry.evaluation.qualitativeFinal
                                    )}`}
                                  >
                                    {entry.evaluation.qualitativeFinal || t.subjects.terms.ungraded}
                                  </span>
                                </div>
                              ) : (
                                <span
                                  className={`rounded-full border px-3 py-1 text-xs font-extrabold tabular-nums ${getScoreBadgeClasses(
                                    entry.evaluation.overallScore
                                  )}`}
                                >
                                  {entry.evaluation.overallScore.toFixed(1)} / 10
                                </span>
                              )}

                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleDeleteSingle(entry, session.title);
                                }}
                                title={t.history.deleteSingleTooltip}
                                className="inline-flex items-center justify-center rounded-full p-1.5 text-slate-400 hover:bg-[#E55353]/12 hover:text-[#C93B3B] transition"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>

                              <ChevronRight className="h-4 w-4 text-slate-400 group-hover:text-[#00A87E] group-hover:translate-x-0.5 transition" />
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              );
            };

              return (
                <section
                  key={subject}
                  className="rounded-3xl bg-white shadow-[0_2px_14px_rgba(17,26,33,0.05)] border border-[#111A21]/[0.05] overflow-hidden transition-all duration-200"
                >
                  {/* LEVEL 1: Subject Header (Euskara / Gaztelania / Ingurune / Matematika) */}
                  <button
                    type="button"
                    aria-expanded={isSubjectExpanded}
                    onClick={() => toggleSubjectExpanded(subject)}
                    className={`flex w-full items-center justify-between gap-3 px-4 py-4 sm:px-6 text-left transition-colors ${
                      isSubjectExpanded
                        ? 'bg-[#111A21] text-white'
                        : 'bg-white hover:bg-[#F2F4F7]/70 text-[#111A21]'
                    }`}
                  >
                    <div className="flex flex-wrap items-center gap-2.5 min-w-0">
                      <span
                        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                          isSubjectExpanded
                            ? 'bg-[#00D09C] text-[#0B1F1A]'
                            : 'bg-[#111A21] text-[#00D09C]'
                        }`}
                      >
                        <SubjectIcon className="h-4.5 w-4.5" />
                      </span>
                      <span className="text-base font-extrabold truncate">
                        {getSubjectLabel(subject, lang)}
                      </span>
                      {assignedGroupName && (
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold tabular-nums ${
                            isSubjectExpanded
                              ? 'bg-[#18222B] text-slate-300'
                              : 'bg-[#F2F4F7] text-slate-600'
                          }`}
                        >
                          {assignedGroupName}
                        </span>
                      )}
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-extrabold tabular-nums ${
                          isSubjectExpanded
                            ? 'bg-[#00D09C]/20 text-[#00D09C]'
                            : 'bg-[#00D09C]/15 text-[#008663]'
                        }`}
                      >
                        {t.history.testsCountBadge(total)}
                      </span>
                      {pendingUploadCount > 0 && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-400/20 border border-amber-400/40 px-2.5 py-0.5 text-[10px] font-extrabold text-amber-600 tabular-nums">
                          <Camera className="h-3 w-3" />
                          {lang === 'eu'
                            ? `${pendingUploadCount} argazki zain`
                            : `${pendingUploadCount} sin fotos`}
                        </span>
                      )}
                    </div>

                    <span
                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition ${
                        isSubjectExpanded
                          ? 'bg-[#18222B] text-[#00D09C]'
                          : 'bg-[#F2F4F7] text-[#111A21]'
                      }`}
                    >
                      {isSubjectExpanded ? (
                        <ChevronUp className="h-4 w-4" />
                      ) : (
                        <ChevronDown className="h-4 w-4" />
                      )}
                    </span>
                  </button>

                  {/* LEVEL 2: Sublevels (Math Blocks+Topics / Ingurune 4 Topics / Idazmena & Irakurmena) */}
                  {isSubjectExpanded && (
                    <div className="panel-slide-down p-3.5 sm:p-5 space-y-2.5 bg-[#F4F6F8]/60">
                      {sublevels.map((mod) => {
                        if (
                          modalityFilter !== 'all' &&
                          mod.skillFilter &&
                          modalityFilter !== mod.skillFilter
                        ) {
                          return null;
                        }
                        const modKey = `${subject}::${mod.key}`;
                        const isModExpanded = hasActiveHistoryFilter
                          ? mod.sessions.length > 0
                          : Boolean(expandedSublevelKeys[modKey]);
                        const ModIcon = mod.icon;

                        // For Matematika blocks, group sessions cleanly by topic for crystal-clear hierarchy
                        const mathTopicGroups =
                          mod.mathBlockNumber && mod.sessions.length > 0
                            ? (() => {
                                const blockDef = MATH_TOPIC_BLOCKS.find(
                                  (b) => b.blockNumber === mod.mathBlockNumber
                                );
                                const grouped = new Map<
                                  string,
                                  { label: string; sessions: GroupedTestSession[] }
                                >();
                                for (const s of mod.sessions) {
                                  const topicMeta = getMathTopicById(s.mathTopicId);
                                  const topicId = topicMeta?.id || s.mathTopicId || '__other__';
                                  const topicLabel =
                                    topicMeta?.fullLabel ||
                                    s.mathTopicTitle ||
                                    (lang === 'eu' ? 'Gai orokorra' : 'Tema general');
                                  const existing = grouped.get(topicId);
                                  if (existing) {
                                    existing.sessions.push(s);
                                  } else {
                                    grouped.set(topicId, { label: topicLabel, sessions: [s] });
                                  }
                                }
                                const ordered: Array<{
                                  id: string;
                                  label: string;
                                  sessions: GroupedTestSession[];
                                }> = [];
                                if (blockDef) {
                                  for (const tDef of blockDef.topics) {
                                    const entry = grouped.get(tDef.id);
                                    if (entry) {
                                      ordered.push({ id: tDef.id, ...entry });
                                      grouped.delete(tDef.id);
                                    }
                                  }
                                }
                                for (const [id, entry] of grouped.entries()) {
                                  ordered.push({ id, ...entry });
                                }
                                return ordered;
                              })()
                            : null;

                        return (
                          <div
                            key={modKey}
                            className={`rounded-2xl overflow-hidden transition-all border ${
                              isModExpanded
                                ? 'border-[#00D09C]/35 bg-white shadow-xs'
                                : 'border-transparent bg-[#F2F4F7] hover:bg-white hover:border-[#111A21]/10'
                            }`}
                          >
                            <button
                              type="button"
                              aria-expanded={isModExpanded}
                              onClick={() => toggleSublevelExpanded(subject, mod.key)}
                              className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left transition min-h-[52px]"
                            >
                              <div className="flex items-center gap-3 min-w-0">
                                <span
                                  className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${mod.iconClasses}`}
                                >
                                  <ModIcon className="h-4 w-4" />
                                </span>
                                <span className="text-sm font-extrabold text-[#111A21] truncate">
                                  {mod.title}
                                </span>
                                <span className="rounded-full bg-white px-2.5 py-0.5 text-[11px] font-extrabold text-[#111A21] tabular-nums shadow-2xs shrink-0">
                                  {t.history.testsCountBadge(mod.sessions.length)}
                                </span>
                              </div>

                              <span
                                className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full transition ${
                                  isModExpanded
                                    ? 'bg-[#111A21] text-[#00D09C]'
                                    : 'bg-white text-slate-500'
                                }`}
                              >
                                {isModExpanded ? (
                                  <ChevronUp className="h-4 w-4" />
                                ) : (
                                  <ChevronDown className="h-4 w-4" />
                                )}
                              </span>
                            </button>

                            {/* LEVEL 3: Saved Tests for this Subject + Sublevel */}
                            {isModExpanded && (
                              <div className="panel-slide-down border-t border-slate-100 bg-[#F4F6F8]/60 p-3 sm:p-4 space-y-3">
                                {mod.sessions.length === 0 ? (
                                  <p className="text-xs text-slate-500 py-2 px-1">
                                    {t.history.noTestsInModality}
                                  </p>
                                ) : mathTopicGroups ? (
                                  <div className="space-y-3.5">
                                    {mathTopicGroups.map((tg) => (
                                      <div key={tg.id} className="space-y-2">
                                        <div className="flex items-center gap-2 px-1">
                                          <span className="h-1.5 w-1.5 rounded-full bg-[#00D09C]" />
                                          <span className="text-[11px] font-extrabold uppercase tracking-wide text-slate-600">
                                            {tg.label}
                                          </span>
                                          <span className="rounded-full bg-white border border-slate-200 px-2 py-0.5 text-[10px] font-bold text-slate-500 tabular-nums">
                                            {tg.sessions.length}
                                          </span>
                                        </div>
                                        <div className="space-y-2.5">
                                          {tg.sessions.map((session) => renderSessionCard(session))}
                                        </div>
                                      </div>
                                    ))}
                                  </div>
                                ) : (
                                  mod.sessions.map((session) => renderSessionCard(session))
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>
              );
            }
          )}
        </div>
      )}

      {/* Full Test Metadata Edit Modal (Cascade Sync to Evaluations, Firestore & IndexedDB) */}
      <EditTestSessionModal
        session={editingSession}
        groups={groups}
        savedRubrics={savedRubrics}
        teacherEmail={teacherEmail}
        lang={lang}
        t={t}
        onClose={() => setEditingSession(null)}
        onSave={handleSaveEditSessionModal}
      />

      {/* Add Exercises & Evaluate Modal (Batch .jpg + Individual) */}
      <AddLateSubmissionModal
        session={activeLateSession}
        groupStudents={
          activeLateSession
            ? students.filter((s) => s.groupId === activeLateSession.groupId)
            : []
        }
        savedRubrics={savedRubrics}
        settings={settings}
        lang={lang}
        t={t}
        onClose={() => setLateSubmissionSessionKey(null)}
        onSaveEvaluation={onSaveEvaluation}
        onSaveBatchEvaluations={onSaveBatchEvaluations}
        onOpenSettings={onOpenSettings}
        onNotify={onNotify}
      />

      {/* Bulk Email Confirmation Modal */}
      {bulkEmailDialog && bulkEmailDialogAnalysis && (() => {
        const { session, mode } = bulkEmailDialog;
        const { withValidEmail, missingEmail, alreadySent, pendingSend } = bulkEmailDialogAnalysis;
        const showModeSelector = alreadySent.length > 0 && pendingSend.length > 0;
        const selectedRecipientCount =
          showModeSelector && mode === 'pending' ? pendingSend.length : withValidEmail.length;

        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <div
              className="fixed inset-0 bg-[#111A21]/65 backdrop-blur-xs"
              onClick={() => setBulkEmailDialog(null)}
            />
            <div className="relative z-10 w-full max-w-lg rounded-3xl bg-white shadow-2xl overflow-hidden">
              <div className="flex items-start gap-3 bg-[#111A21] px-6 py-4 text-white">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#00D09C]/20 text-[#00D09C]">
                  <Mail className="h-5 w-5" />
                </div>
                <div className="flex-1 min-w-0">
                  <h3 className="text-base font-extrabold text-white">
                    {t.history.bulkEmailModal.title}
                  </h3>
                  <p className="mt-0.5 text-xs font-semibold text-slate-300 truncate">
                    {t.history.bulkEmailModal.subtitle(
                      session.title,
                      session.groupName,
                      session.date
                    )}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setBulkEmailDialog(null)}
                  className="rounded-full bg-[#18222B] p-1.5 text-slate-300 hover:bg-white/10 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="p-6 space-y-4">
                {withValidEmail.length === 0 ? (
                  <div className="flex items-start gap-2.5 rounded-2xl border border-[#E55353]/25 bg-[#E55353]/10 px-4 py-3 text-xs text-[#C93B3B]">
                    <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-[#E55353]" />
                    <span className="leading-relaxed font-semibold">
                      {t.history.bulkEmailModal.noValidEmailsError}
                    </span>
                  </div>
                ) : (
                  <>
                    {/* Valid recipient summary */}
                    <div className="flex items-center gap-3 rounded-2xl border border-[#00D09C]/35 bg-[#00D09C]/10 px-4 py-3 text-xs font-extrabold text-[#0B5A46]">
                      <MailCheck className="h-4 w-4 shrink-0 text-[#00A87E]" />
                      <span>{t.history.bulkEmailModal.willReceiveCount(selectedRecipientCount)}</span>
                    </div>

                    {/* Already-sent smart filter selector */}
                    {alreadySent.length > 0 && (
                      <div className="rounded-2xl bg-[#F2F4F7] p-3.5 space-y-2.5">
                        <p className="text-xs font-semibold text-[#111A21] leading-relaxed">
                          {t.history.bulkEmailModal.alreadySentNotice(
                            alreadySent.length,
                            pendingSend.length
                          )}
                        </p>

                        {showModeSelector && (
                          <div className="grid grid-cols-1 gap-2">
                            <button
                              type="button"
                              onClick={() =>
                                setBulkEmailDialog((prev) =>
                                  prev ? { ...prev, mode: 'pending' } : null
                                )
                              }
                              className={`flex items-center justify-between rounded-2xl border px-3.5 py-2.5 text-left text-xs font-bold transition ${
                                mode === 'pending'
                                  ? 'border-[#111A21] bg-[#111A21] text-white shadow-xs'
                                  : 'border-transparent bg-white text-[#111A21] hover:border-[#111A21]/20'
                              }`}
                            >
                              <span>
                                {t.history.bulkEmailModal.modePendingOnly(pendingSend.length)}
                              </span>
                              {mode === 'pending' && <Check className="h-4 w-4 text-[#00D09C] shrink-0" />}
                            </button>

                            <button
                              type="button"
                              onClick={() =>
                                setBulkEmailDialog((prev) =>
                                  prev ? { ...prev, mode: 'all' } : null
                                )
                              }
                              className={`flex items-center justify-between rounded-2xl border px-3.5 py-2.5 text-left text-xs font-bold transition ${
                                mode === 'all'
                                  ? 'border-[#111A21] bg-[#111A21] text-white shadow-xs'
                                  : 'border-transparent bg-white text-[#111A21] hover:border-[#111A21]/20'
                              }`}
                            >
                              <span>
                                {t.history.bulkEmailModal.modeAllStudents(withValidEmail.length)}
                              </span>
                              {mode === 'all' && <Check className="h-4 w-4 text-[#00D09C] shrink-0" />}
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                  </>
                )}

                {/* Students missing an email */}
                {missingEmail.length > 0 && (
                  <div className="rounded-2xl border border-amber-200 bg-amber-50/80 p-3.5 space-y-1.5">
                    <div className="flex items-center gap-2 text-xs font-bold text-amber-900">
                      <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
                      <span>{t.history.bulkEmailModal.missingEmailWarning(missingEmail.length)}</span>
                    </div>
                    <p className="text-[11px] leading-relaxed text-amber-800 pl-6 max-h-24 overflow-y-auto">
                      {missingEmail.map((item) => item.student.fullName).join(', ')}
                    </p>
                  </div>
                )}

                {withValidEmail.length > 0 && (
                  <p className="text-[11px] leading-relaxed text-slate-500">
                    {t.history.bulkEmailModal.rateLimitHint}
                  </p>
                )}

                <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => setBulkEmailDialog(null)}
                    className="rounded-full border border-[#111A21]/10 bg-white px-4 py-2 text-xs font-bold text-[#111A21] hover:bg-[#F2F4F7] transition"
                  >
                    {t.history.bulkEmailModal.cancelBtn}
                  </button>
                  <button
                    type="button"
                    disabled={selectedRecipientCount === 0}
                    onClick={() => void handleConfirmBulkEmailSend()}
                    className="inline-flex items-center gap-1.5 rounded-full bg-[#00D09C] px-5 py-2 text-xs font-extrabold text-[#0B1F1A] shadow-sm hover:bg-[#00B588] transition disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    <Send className="h-3.5 w-3.5" />
                    <span>{t.history.bulkEmailModal.confirmSendBtn(selectedRecipientCount)}</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Explicit Cascade Delete Confirmation Modal */}
      {pendingDeleteSession && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-[#111A21]/65 backdrop-blur-xs"
            onClick={() => setPendingDeleteSession(null)}
          />
          <div className="relative z-10 w-full max-w-md rounded-3xl bg-white shadow-2xl overflow-hidden">
            <div className="flex items-start gap-3 bg-[#111A21] px-6 py-4 text-white">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#E55353]/20 text-[#FF7B7B]">
                <AlertTriangle className="h-5 w-5" />
              </div>
              <div className="flex-1 min-w-0">
                <h3 className="text-base font-extrabold text-white">{t.history.modalTitle}</h3>
                <p className="mt-0.5 text-xs font-semibold text-slate-300 tabular-nums">
                  {pendingDeleteSession.groupName} · {pendingDeleteSession.date}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPendingDeleteSession(null)}
                className="rounded-full bg-[#18222B] p-1.5 text-slate-300 hover:bg-white/10 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="p-6 space-y-5">
              <p className="text-sm leading-relaxed text-[#111A21]/85">
                {t.history.modalMessage(
                  pendingDeleteSession.title,
                  pendingDeleteSession.date,
                  pendingDeleteSession.entries.length
                )}
              </p>

              <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setPendingDeleteSession(null)}
                  className="rounded-full border border-[#111A21]/10 bg-white px-4 py-2 text-xs font-bold text-[#111A21] hover:bg-[#F2F4F7] transition"
                >
                  {t.history.modalCancel}
                </button>
                <button
                  type="button"
                  onClick={handleConfirmCascadeDelete}
                  className="inline-flex items-center gap-1.5 rounded-full bg-[#E55353] px-5 py-2 text-xs font-bold text-white shadow-sm hover:bg-[#D14343] transition"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  {t.history.modalConfirm}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Full-Screen Multi-Image Lightbox for Reference Prompt Photos (Esc or click outside to close) */}
      {lightbox && lightbox.images[lightbox.index] && (
        <div
          className="fixed inset-0 z-[70] flex flex-col bg-[#111A21]/95 backdrop-blur-xs"
          onClick={() => setLightbox(null)}
        >
          {/* Top Lightbox Controls */}
          <div
            className="flex items-center justify-between gap-3 border-b border-white/10 px-5 py-3.5 text-white"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="rounded-full bg-[#00D09C]/20 border border-[#00D09C]/40 px-2.5 py-0.5 font-mono text-[11px] font-bold text-[#00D09C] tabular-nums">
                  {lightbox.index + 1} / {lightbox.images.length}
                </span>
                <p className="truncate text-sm font-bold text-white">{lightbox.title}</p>
              </div>
              <p className="mt-0.5 truncate text-[11px] text-slate-400">
                {lightbox.images[lightbox.index].name}
              </p>
            </div>

            <div className="flex items-center gap-2 shrink-0">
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

          {/* Center Image Viewer with Prev/Next Arrows */}
          <div className="relative flex-1 overflow-auto flex items-center justify-center p-6">
            {lightbox.images.length > 1 && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setLightbox((prev) =>
                    prev
                      ? {
                          ...prev,
                          index: (prev.index - 1 + prev.images.length) % prev.images.length,
                          zoom: 1,
                        }
                      : null
                  );
                }}
                className="fixed left-4 top-1/2 -translate-y-1/2 z-20 rounded-full bg-white/15 p-3 text-white hover:bg-white/30 transition"
                aria-label="Previous image"
              >
                <ChevronLeft className="h-6 w-6" />
              </button>
            )}

            <img
              src={lightbox.images[lightbox.index].dataUrl}
              alt={lightbox.images[lightbox.index].name}
              onClick={(e) => e.stopPropagation()}
              style={{
                transform: `scale(${lightbox.zoom})`,
                transformOrigin: 'center center',
              }}
              className="max-h-[78vh] max-w-[90vw] rounded-2xl shadow-2xl transition-transform duration-150"
            />

            {lightbox.images.length > 1 && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setLightbox((prev) =>
                    prev
                      ? { ...prev, index: (prev.index + 1) % prev.images.length, zoom: 1 }
                      : null
                  );
                }}
                className="fixed right-4 top-1/2 -translate-y-1/2 z-20 rounded-full bg-white/15 p-3 text-white hover:bg-white/30 transition"
                aria-label="Next image"
              >
                <ChevronRight className="h-6 w-6" />
              </button>
            )}
          </div>

          {/* Bottom Thumbnail Strip for Multi-Page Reference Prompts */}
          {lightbox.images.length > 1 && (
            <div
              className="flex items-center justify-center gap-2 border-t border-white/10 bg-[#111A21]/90 px-4 py-3"
              onClick={(e) => e.stopPropagation()}
            >
              {lightbox.images.map((img, idx) => (
                <button
                  key={img.id}
                  type="button"
                  onClick={() => setLightbox((prev) => (prev ? { ...prev, index: idx, zoom: 1 } : null))}
                  className={`relative h-12 w-12 overflow-hidden rounded-xl border-2 transition ${
                    idx === lightbox.index
                      ? 'border-[#00D09C] scale-105'
                      : 'border-white/20 opacity-60 hover:opacity-100'
                  }`}
                >
                  <img src={img.dataUrl} alt={img.name} className="h-full w-full object-cover" />
                </button>
              ))}
            </div>
          )}
        </div>
      )}
      {/* Full-Screen Continuous Camera Modal for Test Prompt / Reference Photos */}
      <ContinuousCameraModal
        isOpen={promptCameraSession !== null}
        title={t.evaluate.cameraModal.referencePromptTitle}
        qualityMode={settings.imageQualityMode || 'economy'}
        t={t}
        onFinish={handleFinishPromptCamera}
        onFallbackFilesSelected={(files) => {
          const targetSession = promptCameraSession;
          setPromptCameraSession(null);
          void handlePromptFilesSelected(files, targetSession);
        }}
        onClose={() => setPromptCameraSession(null)}
      />
    </div>
  );
};
