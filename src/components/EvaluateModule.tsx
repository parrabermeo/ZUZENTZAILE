import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  Sparkles,
  Settings,
  Calendar,
  ChevronDown,
  ChevronUp,
  Users,
  FileText,
  Images,
  ImagePlus,
  Camera,
  X,
  Loader2,
  AlertCircle,
  ClipboardList,
  ArrowRight,
  Brain,
  Zap,
  PenLine,
  Check,
  BookOpen,
  PenTool,
  BookmarkPlus,
  Leaf,
  Calculator,
  Languages,
  ClipboardEdit,
  ScanLine,
  Layers,
} from 'lucide-react';
import type {
  AiEvaluationDraft,
  AppSettings,
  AxisIndicatorId,
  BatchEvaluationItem,
  ClassGroup,
  EvaluationRecord,
  ExecutionMode,
  FailedBatchPhoto,
  InguruneIndicatorId,
  InguruneTopicId,
  Language,
  MathAxisId,
  MathIndicatorId,
  PendingBatchJob,
  ReasoningEffort,
  Rubric,
  SavedTestDefinition,
  SkillMode,
  StoredImageAsset,
  Student,
  SubjectId,
  TextTypologyId,
} from '../types';
import { getTagDisplay, type Translations } from '../i18n/translations';
import {
  getSubjectLabel,
  isLanguageSubject,
  languageToSubject,
  resolveEvaluationSubject,
  skillToModalityEs,
  subjectToLanguage,
} from '../utils/subjects';
import { INGURUNE_TOPICS, getInguruneTopicById } from '../config/subjects';
import {
  MATH_AXES,
  MATH_TOPIC_BLOCKS,
  getMathBlockByNumber,
  getMathTopicById,
  type MathBlockNumber,
} from '../config/mathTopics';
import {
  getEvaluationTermByDate,
  getTermBadgeClasses,
  getTermLabel,
} from '../utils/evaluationTerms';
import { compareStudentsBySurname } from '../utils/studentSort';
import {
  getAllowedGroupsForSubject,
  getAllowedSubjectsForClass,
  getAllowedSubjectsForTeacher,
} from '../config/teacherPermissions';
import {
  buildAxisScoresFromEvaluation,
  calculateWeightedScore,
  evaluateBatchDocxWithAI,
  evaluateBatchPhotoWithAI,
  evaluateStudentWorkWithAI,
  resolveGeminiApiKey,
  submitEvaluationBatchJob,
  type BatchJobSubmissionItem,
  type UploadedImageInput,
} from '../services/geminiService';
import {
  STUDENT_UPLOAD_ACCEPT,
  extractTextFromDocx,
  isDocxFile,
  isSupportedExamFile,
  isSupportedImageFile,
  matchStudentByDocxFileName,
  parseBatchExamFiles,
  type ParsedDocxResult,
} from '../services/docxParserService';
import {
  TEXT_TYPOLOGIES,
  getBaseRubric,
  getInguruneBaseRubric,
  getMathBaseRubric,
} from '../data/defaultRubrics';
import {
  optimizeJpegForGemini,
  type OptimizedJpegResult,
} from '../utils/imageOptimizer';
import { EvaluationEditorPanel } from './EvaluationEditorPanel';
import { GoogleDriveLinkInput } from './GoogleDriveLinkInput';
import {
  BatchPhotosReviewPanel,
  type BatchPhotoItem,
  type BatchPhotoProgressState,
} from './BatchPhotosReviewPanel';
import {
  ContinuousCameraModal,
  type CapturedCameraPhoto,
} from './ContinuousCameraModal';
import {
  ManualGradeEntryPanel,
  type ManualGradeSubmissionItem,
} from './ManualGradeEntryPanel';
import {
  GradedExamScanPanel,
  type GradedScanSavePayload,
} from './GradedExamScanPanel';

interface EvaluateModuleProps {
  students: Student[];
  groups: ClassGroup[];
  savedRubrics: Rubric[];
  preselectedStudentId: string | null;
  settings: AppSettings;
  teacherEmail?: string | null;
  activeSubjectFilter?: SubjectId | 'all';
  lang: Language;
  t: Translations;
  onSaveEvaluation: (studentId: string, record: EvaluationRecord) => void;
  onSaveBatchEvaluations: (
    entries: Array<{ studentId: string; record: EvaluationRecord }>
  ) => void;
  onCreatePendingBatchJob?: (job: PendingBatchJob) => void;
  onSaveTestWithoutWork: (testDef: SavedTestDefinition) => void;
  onOpenSettings: () => void;
  onGoToStudents: () => void;
  onGoToRubrics: () => void;
  onNotify: (message: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
}

interface PreviewImage extends UploadedImageInput {
  id: string;
  previewUrl: string;
  storageAsset: StoredImageAsset;
}

interface ReferencePhotoItem extends UploadedImageInput {
  id: string;
  previewUrl: string;
  sizeKb: number;
  storageAsset: StoredImageAsset;
}

interface IndividualDocxState extends ParsedDocxResult {
  id: string;
  matchedStudentId?: string | null;
  matchedStudentName?: string;
}

function getTodayIsoDate(): string {
  const now = new Date();
  const offsetMs = now.getTimezoneOffset() * 60000;
  return new Date(now.getTime() - offsetMs).toISOString().slice(0, 10);
}

function mergePageRanges(prevPages: string, nextPage: string): string {
  const nums = `${prevPages},${nextPage}`
    .match(/\d+/g)
    ?.map((n) => parseInt(n, 10))
    .filter((n) => !Number.isNaN(n));
  if (!nums || nums.length === 0) return `${prevPages}-${nextPage}`;
  const minP = Math.min(...nums);
  const maxP = Math.max(...nums);
  return minP === maxP ? `${minP}` : `${minP}-${maxP}`;
}

function getFirstPageNumber(pagesText: string): number {
  const m = pagesText.match(/\d+/);
  return m ? parseInt(m[0], 10) : 9999;
}

function mergeContinuationIntoPrevious(
  prev: BatchEvaluationItem,
  cont: BatchEvaluationItem
): BatchEvaluationItem {
  const mergedPages = mergePageRanges(prev.pages, cont.pages);
  const mergedTranscription = [prev.draft.transcription, cont.draft.transcription]
    .map((s) => s.trim())
    .filter(Boolean)
    .join('\n\n');

  const contCriteriaMap = new Map(cont.draft.criteria.map((c) => [c.criterionId, c]));
  const mergedCriteria = prev.draft.criteria.map((prevC) => {
    const contC = contCriteriaMap.get(prevC.criterionId);
    if (!contC) return prevC;
    const avgLevel = Math.min(4, Math.max(1, Math.round((prevC.level + contC.level) / 2))) as
      | 1
      | 2
      | 3
      | 4;
    const mergedJust =
      contC.justification && contC.justification !== prevC.justification
        ? `${prevC.justification} ${contC.justification}`.trim()
        : prevC.justification || contC.justification;
    return {
      ...prevC,
      level: avgLevel,
      justification: mergedJust,
    };
  });

  const mergedStrengths = Array.from(
    new Set([...prev.draft.strengths, ...cont.draft.strengths].filter(Boolean))
  ).slice(0, 5);
  const mergedImprovements = Array.from(
    new Set([...prev.draft.improvements, ...cont.draft.improvements].filter(Boolean))
  ).slice(0, 5);

  const seenCorr = new Set(prev.draft.linguisticCorrections.map((c) => c.original.toLowerCase()));
  const mergedCorrections = [
    ...prev.draft.linguisticCorrections,
    ...cont.draft.linguisticCorrections.filter((c) => !seenCorr.has(c.original.toLowerCase())),
  ].slice(0, 8);

  const mergedFeedback =
    cont.draft.studentFeedback.length > prev.draft.studentFeedback.length
      ? cont.draft.studentFeedback
      : prev.draft.studentFeedback;

  return {
    ...prev,
    pages: mergedPages,
    studentImages: [
      ...(prev.studentImages || []),
      ...(cont.studentImages || []),
    ],
    saved: false,
    draft: {
      transcription: mergedTranscription,
      criteria: mergedCriteria,
      finalScore: calculateWeightedScore(mergedCriteria),
      strengths: mergedStrengths,
      improvements: mergedImprovements,
      linguisticCorrections: mergedCorrections,
      studentFeedback: mergedFeedback,
      ...(cont.draft.pendingSubjectAssessment || prev.draft.pendingSubjectAssessment
        ? {
            pendingSubjectAssessment:
              cont.draft.pendingSubjectAssessment || prev.draft.pendingSubjectAssessment,
          }
        : {}),
    },
  };
}

export const EvaluateModule: React.FC<EvaluateModuleProps> = ({
  students,
  groups,
  savedRubrics,
  preselectedStudentId,
  settings,
  teacherEmail,
  activeSubjectFilter: _activeSubjectFilter = 'all',
  lang,
  t,
  onSaveEvaluation,
  onSaveBatchEvaluations,
  onCreatePendingBatchJob,
  onSaveTestWithoutWork,
  onOpenSettings,
  onGoToStudents,
  onGoToRubrics,
  onNotify,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const refPhotoInputRef = useRef<HTMLInputElement>(null);
  const step1Ref = useRef<HTMLDivElement>(null);
  const step2Ref = useRef<HTMLDivElement>(null);
  const step3Ref = useRef<HTMLDivElement>(null);
  const step4Ref = useRef<HTMLDivElement>(null);
  const step5Ref = useRef<HTMLDivElement>(null);
  const activityTitleInputRef = useRef<HTMLInputElement>(null);
  const contextTextareaRef = useRef<HTMLTextAreaElement>(null);

  // 1. Progressive 5-Step Guided Wizard
  // On entry ONLY Step 1 is shown; each next step stays hidden until the previous step is selected.
  const [selectedSubject, setSelectedSubject] = useState<SubjectId | null>(null);
  const [selectedGroupId, setSelectedGroupId] = useState<string>('');
  const [selectedSkill, setSelectedSkill] = useState<SkillMode | null>(null);
  const [selectedInguruneTopic, setSelectedInguruneTopic] = useState<InguruneTopicId | null>(null);
  const [selectedInguruneAxes, setSelectedInguruneAxes] = useState<InguruneIndicatorId[]>([
    'OJ',
    'OJE',
  ]);
  const [selectedMathBlock, setSelectedMathBlock] = useState<MathBlockNumber | null>(null);
  const [selectedMathAxis, setSelectedMathAxis] = useState<MathAxisId>('zenbakikuntza');
  const [selectedMathAxes, setSelectedMathAxes] = useState<MathIndicatorId[]>(['ZE']);
  const [selectedMathTopicId, setSelectedMathTopicId] = useState<string>('');
  const [subjectEvalMode, setSubjectEvalMode] = useState<'manual' | 'graded_scan' | 'ai_rubric'>(
    'manual'
  );
  const [deliveryDate, setDeliveryDate] = useState<string>(() => getTodayIsoDate());
  const [typology, setTypology] = useState<TextTypologyId>('narrative');
  const [activityTitle, setActivityTitle] = useState<string>('');
  const [titleError, setTitleError] = useState<boolean>(false);
  const [pendingEvalConfirm, setPendingEvalConfirm] = useState<'individual' | 'batch' | null>(null);
  const [selectedRubricId, setSelectedRubricId] = useState<string>('base');

  const activeSubject: SubjectId = selectedSubject || languageToSubject(lang);
  const effectiveInguruneTopic: InguruneTopicId = selectedInguruneTopic || 'europa_migrazioak';
  const evalLang: Language = subjectToLanguage(activeSubject);
  const skill: SkillMode = selectedSkill || 'reading';

  // 2. Collapsible Accordions (both start collapsed for ultra-compact 1-screen UX)
  const [rubricOpen, setRubricOpen] = useState<boolean>(false);
  const [contextOpen, setContextOpen] = useState<boolean>(false);
  const [exerciseContext, setExerciseContext] = useState<string>('');
  const [referencePhotos, setReferencePhotos] = useState<ReferencePhotoItem[]>([]);
  const [optimizingRefPhotos, setOptimizingRefPhotos] = useState<boolean>(false);

  // 3. Student & Work Input (Clean start: no preselected student unless opened directly from a student's dossier)
  const [selectedStudentId, setSelectedStudentId] = useState<string>(preselectedStudentId || '');
  const [inputMode, setInputMode] = useState<'text' | 'image' | 'photo_batch'>(
    preselectedStudentId ? 'text' : 'photo_batch'
  );
  const [studentText, setStudentText] = useState<string>('');
  const [images, setImages] = useState<PreviewImage[]>([]);
  const [individualDocx, setIndividualDocx] = useState<IndividualDocxState | null>(null);
  const [docxPreviewOpen, setDocxPreviewOpen] = useState<boolean>(false);
  const [parsingDocx, setParsingDocx] = useState<boolean>(false);
  const [reasoningLevel, setReasoningLevel] = useState<ReasoningEffort>(() =>
    settings.reasoningLevel === 'medium' ? 'medium' : 'low'
  );
  const [executionMode, setExecutionMode] = useState<ExecutionMode>('batch');

  useEffect(() => {
    setReasoningLevel(settings.reasoningLevel === 'medium' ? 'medium' : 'low');
  }, [settings.reasoningLevel]);

  const mathAxisToIndicator = (axis: MathAxisId): MathIndicatorId =>
    axis === 'ene' ? 'ENE' : axis === 'problemak' ? 'PE' : 'ZE';

  const indicatorToMathAxis = (ind: MathIndicatorId): MathAxisId =>
    ind === 'ENE' ? 'ene' : ind === 'PE' ? 'problemak' : 'zenbakikuntza';

  const activeEvaluatedAxes = useMemo<AxisIndicatorId[]>(() => {
    if (activeSubject === 'ingurune') return selectedInguruneAxes;
    if (activeSubject === 'matematika') return selectedMathAxes;
    return [];
  }, [activeSubject, selectedInguruneAxes, selectedMathAxes]);

  const toggleInguruneAxis = (axis: InguruneIndicatorId) => {
    setSelectedInguruneAxes((prev) => {
      if (prev.includes(axis)) {
        if (prev.length <= 1) return prev;
        return prev.filter((a) => a !== axis);
      }
      return axis === 'OJ' ? ['OJ', ...prev] : [...prev, 'OJE'];
    });
  };

  const toggleMathAxisIndicator = (axis: MathIndicatorId) => {
    setSelectedMathAxes((prev) => {
      let next: MathIndicatorId[];
      if (prev.includes(axis)) {
        if (prev.length <= 1) return prev;
        next = prev.filter((a) => a !== axis);
      } else {
        const order: MathIndicatorId[] = ['ZE', 'ENE', 'PE'];
        next = order.filter((code) => code === axis || prev.includes(code));
      }
      if (next.length > 0) {
        setSelectedMathAxis(indicatorToMathAxis(next[0]));
      }
      return next;
    });
  };

  // 4. Individual AI Evaluation State
  const [evaluating, setEvaluating] = useState<boolean>(false);
  const [evalError, setEvalError] = useState<string | null>(null);
  const [draft, setDraft] = useState<AiEvaluationDraft | null>(null);
  const [transcribedImageSig, setTranscribedImageSig] = useState<string>('');
  const [savedForCurrentStudent, setSavedForCurrentStudent] = useState<boolean>(false);
  const [sessionEvaluatedIds, setSessionEvaluatedIds] = useState<Record<string, number>>({});

  // 5. Batch JPG Photos Classroom State (canvas 1400px 0.75 -> 1 photo/req low + resilience cascade)
  const batchAbortRef = useRef<AbortController | null>(null);
  const optimizedCacheRef = useRef<Map<string, OptimizedJpegResult>>(new Map());
  const [batchPhotos, setBatchPhotos] = useState<BatchPhotoItem[]>([]);
  const [batchProcessing, setBatchProcessing] = useState<boolean>(false);
  const [batchProgress, setBatchProgress] = useState<BatchPhotoProgressState | null>(null);
  const [batchError, setBatchError] = useState<string | null>(null);
  const [failedPhotos, setFailedPhotos] = useState<FailedBatchPhoto[]>([]);
  const [batchItems, setBatchItems] = useState<BatchEvaluationItem[]>([]);
  const [cameraModalTarget, setCameraModalTarget] = useState<
    'batch' | 'individual' | 'reference' | null
  >(null);

  // Sync when navigated directly from a student's dossier (preselects their class & subject if unique)
  useEffect(() => {
    if (!preselectedStudentId) return;
    const st = students.find((s) => s.id === preselectedStudentId);
    if (st) {
      setSelectedStudentId(st.id);
      setInputMode('text');
      const grp = groups.find((g) => g.id === st.groupId);
      const allowed = getAllowedSubjectsForClass(teacherEmail, grp?.name);
      if (allowed.length === 1) {
        setSelectedSubject(allowed[0]);
        setSelectedGroupId(st.groupId);
      }
    }
  }, [preselectedStudentId, students, groups, teacherEmail]);

  // Clear group if it was deleted externally
  useEffect(() => {
    if (selectedGroupId && !groups.some((g) => g.id === selectedGroupId)) {
      setSelectedGroupId('');
    }
  }, [groups, selectedGroupId]);

  const allowedTeacherSubjects = useMemo(
    () => getAllowedSubjectsForTeacher(teacherEmail, groups),
    [teacherEmail, groups]
  );

  const isNonLanguage = selectedSubject !== null && !isLanguageSubject(selectedSubject);

  const visibleGroupsForStep2 = useMemo(() => {
    if (!selectedSubject) return [];
    const allowed = getAllowedGroupsForSubject(teacherEmail, groups, selectedSubject);
    return allowed.length > 0 ? allowed : groups;
  }, [groups, teacherEmail, selectedSubject]);

  const selectedGroupObj = useMemo(
    () => groups.find((g) => g.id === selectedGroupId),
    [groups, selectedGroupId]
  );

  // Step 1 change -> reset Steps 2, 3, 4, 5 to guarantee consistent progressive selection
  const handleSelectSubjectStep1 = (subject: SubjectId) => {
    if (selectedSubject === subject) return;
    setSelectedSubject(subject);
    setSelectedGroupId('');
    setSelectedSkill(null);
    setSelectedInguruneTopic(null);
    setSelectedInguruneAxes(['OJ', 'OJE']);
    setSelectedMathBlock(null);
    setSelectedMathTopicId('');
    setSelectedMathAxis('zenbakikuntza');
    setSelectedMathAxes(['ZE']);
    setActivityTitle('');
    setTitleError(false);
    setSelectedRubricId('base');
    setRubricOpen(false);
    setContextOpen(false);
    setSelectedStudentId('');
    setSessionEvaluatedIds({});
    setDraft(null);
    clearWorkForNextStudent();
    handleClearBatchPhotos();
  };

  // Step 2 change -> reset Steps 3, 4, 5
  const handleSelectGroupStep2 = (nextGroupId: string) => {
    if (selectedGroupId === nextGroupId) return;
    setSelectedGroupId(nextGroupId);
    setSelectedSkill(null);
    setSelectedInguruneTopic(null);
    setSelectedInguruneAxes(['OJ', 'OJE']);
    setSelectedMathBlock(null);
    setSelectedMathTopicId('');
    setSelectedMathAxis('zenbakikuntza');
    setSelectedMathAxes(['ZE']);
    setActivityTitle('');
    setTitleError(false);
    setSelectedRubricId('base');
    setRubricOpen(false);
    setSelectedStudentId('');
    setSessionEvaluatedIds({});
    setDraft(null);
    clearWorkForNextStudent();
    handleClearBatchPhotos();
  };

  const groupStudents = useMemo(
    () =>
      students
        .filter((s) => s.groupId === selectedGroupId)
        .sort((a, b) => compareStudentsBySurname(a, b, lang)),
    [students, selectedGroupId, lang]
  );

  // Never auto-preselect a student; only clear if the previously chosen student left the group
  useEffect(() => {
    if (selectedStudentId && !groupStudents.some((s) => s.id === selectedStudentId)) {
      setSelectedStudentId('');
    }
  }, [groupStudents, selectedStudentId]);

  // Matching rubrics from Module 2
  const matchingRubrics = useMemo(() => {
    if (activeSubject === 'ingurune') {
      return savedRubrics.filter(
        (r) => r.asignatura === 'ingurune' && r.inguruneTopicId === effectiveInguruneTopic
      );
    }
    if (activeSubject === 'matematika') {
      return savedRubrics.filter(
        (r) => r.asignatura === 'matematika' && r.mathAxis === selectedMathAxis
      );
    }
    return savedRubrics.filter(
      (r) =>
        (!r.asignatura || r.asignatura === activeSubject) &&
        r.skill === skill &&
        r.language === evalLang &&
        (skill === 'reading' || r.typology === typology)
    );
  }, [
    savedRubrics,
    activeSubject,
    effectiveInguruneTopic,
    selectedMathAxis,
    skill,
    evalLang,
    typology,
  ]);

  const activeRubric: Rubric = useMemo(() => {
    if (selectedRubricId !== 'base') {
      const found = matchingRubrics.find((r) => r.id === selectedRubricId);
      if (found) return found;
    }
    if (activeSubject === 'ingurune') {
      return getInguruneBaseRubric(effectiveInguruneTopic);
    }
    if (activeSubject === 'matematika') {
      return getMathBaseRubric(selectedMathAxis);
    }
    return getBaseRubric(skill, evalLang, typology);
  }, [
    selectedRubricId,
    matchingRubrics,
    activeSubject,
    effectiveInguruneTopic,
    selectedMathAxis,
    skill,
    evalLang,
    typology,
  ]);

  const selectedStudent = useMemo(
    () => groupStudents.find((s) => s.id === selectedStudentId) || null,
    [groupStudents, selectedStudentId]
  );

  // Determine which students are already evaluated for THIS activity (by matching title+date+skill or saved in session)
  const normalizedTitle = activityTitle.trim().toLowerCase();
  const evaluatedMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const st of groupStudents) {
      if (sessionEvaluatedIds[st.id] !== undefined) {
        map.set(st.id, sessionEvaluatedIds[st.id]);
        continue;
      }
      const match = st.evaluations.find(
        (ev) =>
          ev.date === deliveryDate &&
          ev.type === skill &&
          resolveEvaluationSubject(ev) === activeSubject &&
          (normalizedTitle
            ? ev.title.trim().toLowerCase() === normalizedTitle
            : ev.rubricId === activeRubric.id)
      );
      if (match) {
        map.set(st.id, match.overallScore);
      }
    }
    return map;
  }, [groupStudents, sessionEvaluatedIds, deliveryDate, skill, normalizedTitle, activeRubric.id]);

  const pendingStudents = useMemo(
    () => groupStudents.filter((s) => !evaluatedMap.has(s.id)),
    [groupStudents, evaluatedMap]
  );

  const nextPendingStudent = useMemo(
    () => pendingStudents.find((s) => s.id !== selectedStudentId) || pendingStudents[0] || null,
    [pendingStudents, selectedStudentId]
  );

  const hasApiKey = Boolean(resolveGeminiApiKey(settings.geminiApiKey));

  const wordCount = useMemo(() => {
    const trimmed = studentText.trim();
    return trimmed ? trimmed.split(/\s+/).length : 0;
  }, [studentText]);

  const clearWorkForNextStudent = () => {
    images.forEach((img) => {
      if (img.previewUrl.startsWith('blob:')) URL.revokeObjectURL(img.previewUrl);
    });
    setImages([]);
    setIndividualDocx(null);
    setDocxPreviewOpen(false);
    setStudentText('');
    setDraft(null);
    setTranscribedImageSig('');
    setEvalError(null);
    setSavedForCurrentStudent(false);
  };

  const handleSelectStudent = (studentId: string) => {
    if (studentId === selectedStudentId) return;
    setSelectedStudentId(studentId);
    clearWorkForNextStudent();
  };

  const handleReferencePhotoFiles = async (
    fileList: FileList | File[] | null,
    replaceId?: string
  ) => {
    if (!fileList || fileList.length === 0) return;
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

    setOptimizingRefPhotos(true);
    try {
      const additions: ReferencePhotoItem[] = [];
      const qualityMode = settings.imageQualityMode || 'economy';
      for (const file of validFiles) {
        const opt = await optimizeJpegForGemini(file, {
          qualityMode,
          quality: 0.75,
          enhanceDocument: true,
        });
        const id = `ref-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        additions.push({
          id,
          mimeType: 'image/jpeg',
          base64Data: opt.base64Data,
          fileName: file.name,
          previewUrl: opt.dataUrl,
          sizeKb: opt.sizeKb,
          storageAsset: {
            id,
            name: file.name,
            dataUrl: opt.dataUrl,
            sizeKb: opt.sizeKb,
          },
        });
      }

      if (replaceId && additions[0]) {
        setReferencePhotos((prev) =>
          prev.map((item) => {
            if (item.id !== replaceId) return item;
            URL.revokeObjectURL(item.previewUrl);
            return additions[0];
          })
        );
      } else {
        setReferencePhotos((prev) => [...prev, ...additions]);
      }
      setContextOpen(true);
    } finally {
      setOptimizingRefPhotos(false);
    }
  };

  const handleRemoveReferencePhoto = (id: string) => {
    setReferencePhotos((prev) => {
      const target = prev.find((p) => p.id === id);
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((p) => p.id !== id);
    });
  };

  const handleImageFiles = async (fileList: FileList | File[] | null) => {
    if (!fileList || fileList.length === 0) return;
    const incoming = Array.from(fileList).filter((f) => isSupportedExamFile(f));

    if (incoming.length === 0) {
      setEvalError(t.evaluate.batchPhotos.onlyJpgError);
      onNotify(t.evaluate.batchPhotos.onlyJpgError, 'warning');
      return;
    }

    // Check if a Word (.docx) document was selected/dropped in individual mode
    const docxFile = incoming.find((f) => isDocxFile(f));
    if (docxFile) {
      setParsingDocx(true);
      setEvalError(null);
      try {
        const parsed = await extractTextFromDocx(docxFile);
        const match = matchStudentByDocxFileName(docxFile.name, groupStudents);
        images.forEach((img) => URL.revokeObjectURL(img.previewUrl));
        setImages([]);
        setIndividualDocx({
          ...parsed,
          id: `docx-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          matchedStudentId: match?.student.id || null,
          matchedStudentName: match?.student.fullName,
        });
        setDocxPreviewOpen(false);
        setInputMode('image');
        setDraft(null);
        setSavedForCurrentStudent(false);

        if (match?.student) {
          setSelectedStudentId(match.student.id);
        }
        onNotify(t.evaluate.docxLoadedToast(parsed.fileName, parsed.wordCount), 'success');
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        setEvalError(msg);
        onNotify(msg, 'error');
      } finally {
        setParsingDocx(false);
      }
      return;
    }

    const additions: PreviewImage[] = [];
    const qualityMode = settings.imageQualityMode || 'economy';

    for (const file of incoming) {
      if (!isSupportedImageFile(file)) continue;
      const opt = await optimizeJpegForGemini(file, {
        qualityMode,
        quality: 0.75,
        enhanceDocument: true,
      });
      const id = `img-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      additions.push({
        id,
        mimeType: 'image/jpeg',
        base64Data: opt.base64Data,
        fileName: file.name,
        previewUrl: opt.dataUrl,
        storageAsset: {
          id,
          name: file.name,
          dataUrl: opt.dataUrl,
          sizeKb: opt.sizeKb,
        },
      });
    }

    if (additions.length > 0) {
      setIndividualDocx(null);
      setDocxPreviewOpen(false);
      setTranscribedImageSig('');
      setImages((prev) => [...prev, ...additions]);
      setInputMode('image');
      setEvalError(null);
    }
  };

  const handleRemoveImage = (id: string) => {
    setImages((prev) => {
      const target = prev.find((i) => i.id === id);
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((i) => i.id !== id);
    });
  };

  const ensureTitlePresent = (): boolean => {
    if (!selectedSubject) {
      onNotify(t.evaluate.chooseLanguageFirst, 'warning');
      step1Ref.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return false;
    }
    if (isLanguageSubject(selectedSubject) && !selectedSkill) {
      onNotify(t.evaluate.chooseSkillFirst, 'warning');
      step2Ref.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return false;
    }
    if (!activityTitle.trim()) {
      setTitleError(true);
      onNotify(t.evaluate.titleRequiredError, 'warning');
      activityTitleInputRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      setTimeout(() => activityTitleInputRef.current?.focus(), 120);
      return false;
    }
    setTitleError(false);
    return true;
  };

  const hasReferenceProvided =
    exerciseContext.trim().length > 0 || referencePhotos.length > 0;

  const handleSaveTestWithoutWork = () => {
    if (!ensureTitlePresent()) return;
    const now = new Date().toISOString();
    const id =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? `test-${crypto.randomUUID()}`
        : `test-${Date.now()}`;

    const inguruneMeta =
      activeSubject === 'ingurune' ? getInguruneTopicById(effectiveInguruneTopic) : undefined;
    const mathTopicMeta =
      activeSubject === 'matematika' ? getMathTopicById(selectedMathTopicId) : undefined;

    const testDef: SavedTestDefinition = {
      id,
      groupId: selectedGroupId,
      date: deliveryDate,
      asignatura: activeSubject,
      modalidad: skillToModalityEs(skill),
      type: skill,
      typology: isLanguageSubject(activeSubject) && skill === 'writing' ? typology : undefined,
      inguruneTopicId: activeSubject === 'ingurune' ? effectiveInguruneTopic : undefined,
      inguruneTopicTitle: inguruneMeta?.title,
      mathAxis: activeSubject === 'matematika' ? selectedMathAxis : undefined,
      ...(activeEvaluatedAxes.length > 0 ? { evaluatedAxes: activeEvaluatedAxes } : {}),
      mathTopicId: mathTopicMeta?.id,
      mathTopicTitle: mathTopicMeta?.fullLabel,
      language: evalLang,
      title: activityTitle.trim(),
      rubricId: activeRubric.id,
      rubricTitle: activeRubric.title,
      context: exerciseContext.trim() || undefined,
      pruebaImagenes:
        referencePhotos.length > 0 ? referencePhotos.map((p) => p.storageAsset) : undefined,
      createdAt: now,
      updatedAt: now,
    };

    onSaveTestWithoutWork(testDef);
  };

  const requestIndividualEvaluation = () => {
    setEvalError(null);

    if (!ensureTitlePresent()) return;

    if (!selectedStudent) {
      setEvalError(t.evaluate.needStudentWarning);
      return;
    }

    const hasContent =
      (inputMode === 'text' && studentText.trim().length > 0) ||
      (inputMode === 'image' && (images.length > 0 || individualDocx !== null));

    if (!hasContent) {
      setEvalError(t.evaluate.needInputWarning);
      return;
    }

    if (!hasApiKey) {
      setEvalError(t.evaluate.missingKeyWarning);
      return;
    }

    if (!hasReferenceProvided) {
      setPendingEvalConfirm('individual');
      return;
    }

    void executeIndividualEvaluation();
  };

  const executeIndividualEvaluation = async () => {
    if (!selectedStudent) return;
    setEvalError(null);
    setEvaluating(true);
    setSavedForCurrentStudent(false);

    try {
      const typologyMeta = TEXT_TYPOLOGIES.find((item) => item.id === typology);
      const effectiveTitle = activityTitle.trim();

      const pendingCourse =
        activeSubject === 'euskera'
          ? selectedStudent.pendingSubjects?.euskera ?? null
          : selectedStudent.pendingSubjects?.lengua ?? null;

      const isUsingDocx = inputMode === 'image' && individualDocx !== null;
      const currentImagesSig = images.map((img) => img.id).join('|');
      const existingDraftTranscription =
        !isUsingDocx &&
        inputMode === 'image' &&
        images.length > 0 &&
        transcribedImageSig === currentImagesSig &&
        draft?.transcription?.trim()
          ? draft.transcription.trim()
          : '';
      const isReusingTranscription = Boolean(existingDraftTranscription);

      const combinedText = isUsingDocx
        ? [individualDocx.extractedText, studentText.trim()].filter(Boolean).join('\n\n')
        : isReusingTranscription
          ? [existingDraftTranscription, studentText.trim()].filter(Boolean).join('\n\n')
          : studentText.trim();

      if (isReusingTranscription) {
        onNotify(t.evaluate.reusedTranscriptionNotice, 'info');
      }

      if (executionMode === 'batch' && onCreatePendingBatchJob) {
        const inguruneMeta =
          activeSubject === 'ingurune' ? getInguruneTopicById(effectiveInguruneTopic) : undefined;
        const mathTopicMeta =
          activeSubject === 'matematika' ? getMathTopicById(selectedMathTopicId) : undefined;
        const grp = groups.find((g) => g.id === selectedGroupId);

        const batchItem: BatchJobSubmissionItem = {
          label: isUsingDocx ? individualDocx.fileName : selectedStudent.fullName,
          studentId: selectedStudent.id,
          studentName: selectedStudent.fullName,
          ...(isUsingDocx ? { sourceDocxFileName: individualDocx.fileName } : {}),
          ...(combinedText ? { extractedText: combinedText } : {}),
          ...(!isUsingDocx && !isReusingTranscription && inputMode === 'image' && images.length > 0
            ? { images }
            : {}),
        };

        const { pendingBatchJob } = await submitEvaluationBatchJob({
          userApiKey: settings.geminiApiKey,
          model: settings.geminiModel,
          reasoningLevel,
          groupId: selectedGroupId,
          groupName: grp?.name || 'LH 6',
          asignatura: activeSubject,
          evalLanguage: evalLang,
          skill,
          typology: isLanguageSubject(activeSubject) && skill === 'writing' ? typology : undefined,
          typologyLabel: typologyMeta ? typologyMeta.title[evalLang] : undefined,
          inguruneTopicId: activeSubject === 'ingurune' ? effectiveInguruneTopic : undefined,
          inguruneTopicTitle: inguruneMeta?.title,
          mathAxis: activeSubject === 'matematika' ? selectedMathAxis : undefined,
          evaluatedAxes: activeEvaluatedAxes.length > 0 ? activeEvaluatedAxes : undefined,
          mathTopicId: mathTopicMeta?.id,
          mathTopicTitle: mathTopicMeta?.fullLabel,
          activityTitle: effectiveTitle,
          date: deliveryDate,
          exerciseContext,
          referenceImages: referencePhotos.length > 0 ? referencePhotos : undefined,
          rubric: activeRubric,
          roster: groupStudents,
          items: [batchItem],
        });

        onCreatePendingBatchJob(pendingBatchJob);
        clearWorkForNextStudent();
        return;
      }

      const result = await evaluateStudentWorkWithAI({
        userApiKey: settings.geminiApiKey,
        model: settings.geminiModel,
        reasoningLevel,
        evalLanguage: evalLang,
        skill,
        typologyLabel: typologyMeta ? typologyMeta.title[evalLang] : undefined,
        activityTitle: effectiveTitle,
        exerciseContext,
        referenceImages: referencePhotos.length > 0 ? referencePhotos : undefined,
        rubric: activeRubric,
        studentName: selectedStudent.fullName,
        studentTags: selectedStudent.tags,
        pendingCourse,
        studentText: combinedText,
        images:
          !isUsingDocx && !isReusingTranscription && inputMode === 'image' ? images : undefined,
        isDigitalDocx: isUsingDocx,
        reusedTranscription: isReusingTranscription,
        sourceFileName: isUsingDocx ? individualDocx.fileName : undefined,
      });

      setDraft(result);
      if (!isUsingDocx && inputMode === 'image' && images.length > 0 && result.transcription.trim()) {
        setTranscribedImageSig(currentImagesSig);
      }
      onNotify(t.toasts.evaluationDone, 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setEvalError(msg);
    } finally {
      setEvaluating(false);
    }
  };

  // Manual fallback so teachers can also score a student manually if offline
  const handleManualDraft = () => {
    if (!ensureTitlePresent()) return;
    if (!selectedStudent) {
      setEvalError(t.evaluate.needStudentWarning);
      return;
    }
    const baseCriteria = activeRubric.criteria.map((c) => ({
      criterionId: c.id,
      code: c.code,
      name: c.name,
      weight: c.weight,
      level: 3 as const,
      justification: '',
    }));

    setDraft({
      transcription: individualDocx?.extractedText || studentText.trim(),
      criteria: baseCriteria,
      finalScore: calculateWeightedScore(baseCriteria),
      strengths: [''],
      improvements: [''],
      linguisticCorrections: [],
      studentFeedback: '',
    });
    setSavedForCurrentStudent(false);
    setEvalError(null);
  };

  const handleSaveToDossier = (goToNextPending: boolean) => {
    if (!selectedStudent || !draft) return;

    const typologyMeta = TEXT_TYPOLOGIES.find((item) => item.id === typology);
    const effectiveTitle =
      activityTitle.trim() ||
      (skill === 'writing' && typologyMeta
        ? `${typologyMeta.title[evalLang]} (${deliveryDate})`
        : `${t.rubrics.readingCardTitle} (${deliveryDate})`);

    const criteriaScores: Record<string, number> = {};
    for (const c of draft.criteria) {
      criteriaScores[c.criterionId] = c.level;
    }

    const recordId =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? `eval-${crypto.randomUUID()}`
        : `eval-${Date.now()}`;

      const isDocxSubmission = inputMode === 'image' && individualDocx !== null;
      const inguruneMeta =
        activeSubject === 'ingurune' ? getInguruneTopicById(effectiveInguruneTopic) : undefined;
      const mathTopicMeta =
        activeSubject === 'matematika' ? getMathTopicById(selectedMathTopicId) : undefined;
      const computedAxisScores = buildAxisScoresFromEvaluation(
        activeSubject,
        activeEvaluatedAxes.length > 0 ? activeEvaluatedAxes : undefined,
        draft.criteria,
        draft.finalScore
      );
      const record: EvaluationRecord = {
      id: recordId,
      studentId: selectedStudent.id,
      groupId: selectedGroupId,
      date: deliveryDate,
      asignatura: activeSubject,
      modalidad: skillToModalityEs(skill),
      type: skill,
      typology: isLanguageSubject(activeSubject) && skill === 'writing' ? typology : undefined,
      inguruneTopicId: activeSubject === 'ingurune' ? effectiveInguruneTopic : undefined,
      inguruneTopicTitle: inguruneMeta?.title,
      mathAxis: activeSubject === 'matematika' ? selectedMathAxis : undefined,
      ...(activeEvaluatedAxes.length > 0 ? { evaluatedAxes: activeEvaluatedAxes } : {}),
      ...(computedAxisScores ? { axisScores: computedAxisScores } : {}),
      mathTopicId: mathTopicMeta?.id,
      mathTopicTitle: mathTopicMeta?.fullLabel,
      source: 'ai_rubric',
      rubricId: activeRubric.id,
      rubricTitle: activeRubric.title,
      language: evalLang,
      title: effectiveTitle,
      context: exerciseContext.trim() || undefined,
      pruebaImagenes:
        referencePhotos.length > 0
          ? referencePhotos.map((p) => p.storageAsset)
          : undefined,
      studentImages:
        !isDocxSubmission && inputMode === 'image' && images.length > 0
          ? images.map((img) => img.storageAsset)
          : undefined,
      inputMode: isDocxSubmission ? 'docx' : inputMode,
      transcription:
        draft.transcription.trim() || (isDocxSubmission ? individualDocx.extractedText : ''),
      ...(isDocxSubmission
        ? {
            extractedText: individualDocx.extractedText,
            sourceDocxFileName: individualDocx.fileName,
          }
        : {}),
      overallScore: draft.finalScore,
      criteriaScores,
      criteriaResults: draft.criteria,
      strengths: draft.strengths.map((s) => s.trim()).filter(Boolean),
      improvements: draft.improvements.map((s) => s.trim()).filter(Boolean),
      linguisticCorrections: draft.linguisticCorrections.filter(
        (c) => c.original.trim() || c.correction.trim()
      ),
      feedbackSummary: draft.studentFeedback.trim(),
      ...(draft.pendingSubjectAssessment
        ? { pendingSubjectAssessment: draft.pendingSubjectAssessment }
        : {}),
      ...(draft.emailSentAt ? { emailSentAt: draft.emailSentAt } : {}),
      modelUsed: settings.geminiModel,
      actualModelUsed: draft.actualModelUsed || settings.geminiModel,
      reasoningLevel,
      createdAt: new Date().toISOString(),
    };

    onSaveEvaluation(selectedStudent.id, record);
    setSessionEvaluatedIds((prev) => ({ ...prev, [selectedStudent.id]: draft.finalScore }));
    setSavedForCurrentStudent(true);

    if (goToNextPending) {
      const next = groupStudents.find(
        (s) => s.id !== selectedStudent.id && !evaluatedMap.has(s.id)
      );
      if (next) {
        setSelectedStudentId(next.id);
        clearWorkForNextStudent();
      }
    }
  };

  // Batch Files Handlers (Images -> canvas longest-side + grayscale/contrast + JPEG 0.75, Word .docx -> parallel Promise.all)
  const handleAddBatchPhotos = async (incoming: FileList | File[]) => {
    const qualityMode = settings.imageQualityMode || 'economy';
    const { hasSupportedFiles, items, errors } = await parseBatchExamFiles(
      incoming,
      groupStudents,
      'bfile',
      qualityMode
    );

    if (!hasSupportedFiles) {
      setBatchError(t.evaluate.batchPhotos.onlyJpgError);
      return;
    }

    if (errors.length > 0) {
      const formattedErrors = errors.map((e) =>
        t.evaluate.docxBatchReadError(e.fileName, e.message)
      );
      setBatchError(formattedErrors.join(' · '));
      formattedErrors.forEach((msg) => onNotify(msg, 'error'));
    } else {
      setBatchError(null);
    }

    if (items.length > 0) {
      setBatchPhotos((prev) => [...prev, ...items]);
    }
  };

  const handleFinishContinuousCamera = (
    files: File[],
    captured?: CapturedCameraPhoto[]
  ) => {
    const target = cameraModalTarget;
    setCameraModalTarget(null);
    if (files.length === 0) return;

    if (!captured || captured.length === 0) {
      if (target === 'reference') {
        void handleReferencePhotoFiles(files);
      } else if (target === 'individual') {
        void handleImageFiles(files);
      } else {
        setInputMode('photo_batch');
        void handleAddBatchPhotos(files);
      }
      return;
    }

    if (target === 'reference') {
      const additions: ReferencePhotoItem[] = captured.map((photo, idx) => {
        const id = `ref-cam-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`;
        return {
          id,
          mimeType: 'image/jpeg',
          base64Data: photo.optimized.base64Data,
          fileName: photo.name,
          previewUrl: photo.optimized.dataUrl,
          sizeKb: photo.optimized.sizeKb,
          storageAsset: {
            id,
            name: photo.name,
            dataUrl: photo.optimized.dataUrl,
            sizeKb: photo.optimized.sizeKb,
          },
        };
      });
      setReferencePhotos((prev) => [...prev, ...additions]);
      setContextOpen(true);
      onNotify(t.evaluate.cameraModal.addedToast(additions.length), 'success');
      return;
    }

    if (target === 'individual') {
      const additions: PreviewImage[] = captured.map((photo, idx) => {
        const id = `img-cam-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`;
        return {
          id,
          mimeType: 'image/jpeg',
          base64Data: photo.optimized.base64Data,
          fileName: photo.name,
          previewUrl: photo.optimized.dataUrl,
          storageAsset: {
            id,
            name: photo.name,
            dataUrl: photo.optimized.dataUrl,
            sizeKb: photo.optimized.sizeKb,
          },
        };
      });
      setIndividualDocx(null);
      setDocxPreviewOpen(false);
      setTranscribedImageSig('');
      setImages((prev) => [...prev, ...additions]);
      setEvalError(null);
      onNotify(t.evaluate.cameraModal.addedToast(additions.length), 'success');
      return;
    }

    const batchAdditions: BatchPhotoItem[] = captured.map((photo, idx) => {
      const id = `bcam-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`;
      optimizedCacheRef.current.set(id, photo.optimized);
      return {
        id,
        file: photo.file,
        name: photo.name,
        sizeBytes: photo.file.size,
        previewUrl: photo.optimized.dataUrl,
        kind: 'image',
        optimizedSizeKb: photo.optimized.sizeKb,
        optimizedResult: photo.optimized,
      };
    });

    setInputMode('photo_batch');
    setBatchError(null);
    setBatchPhotos((prev) => [...prev, ...batchAdditions]);
    onNotify(t.evaluate.cameraModal.addedToast(batchAdditions.length), 'success');
  };

  const handleFallbackCameraFiles = (files: FileList | File[]) => {
    const target = cameraModalTarget;
    setCameraModalTarget(null);
    if (target === 'reference') {
      void handleReferencePhotoFiles(files);
    } else if (target === 'individual') {
      void handleImageFiles(files);
    } else {
      void handleAddBatchPhotos(files);
    }
  };

  const handleRemoveBatchPhoto = (photoId: string) => {
    setBatchPhotos((prev) => {
      const target = prev.find((p) => p.id === photoId);
      if (target?.previewUrl) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((p) => p.id !== photoId);
    });
    optimizedCacheRef.current.delete(photoId);
    setFailedPhotos((prev) => prev.filter((fp) => fp.photoId !== photoId));
  };

  const handleMoveBatchPhoto = (index: number, direction: -1 | 1) => {
    setBatchPhotos((prev) => {
      const targetIndex = index + direction;
      if (targetIndex < 0 || targetIndex >= prev.length) return prev;
      const next = [...prev];
      const [moved] = next.splice(index, 1);
      next.splice(targetIndex, 0, moved);
      return next;
    });
  };

  const handleClearBatchPhotos = () => {
    batchAbortRef.current?.abort();
    batchAbortRef.current = null;
    batchPhotos.forEach((p) => {
      if (p.previewUrl) URL.revokeObjectURL(p.previewUrl);
    });
    optimizedCacheRef.current.clear();
    setBatchPhotos([]);
    setBatchItems([]);
    setFailedPhotos([]);
    setBatchProgress(null);
    setBatchError(null);
  };

  const handleCancelBatchProcessing = () => {
    batchAbortRef.current?.abort();
  };

  const appendOrMergePhotoResults = (
    photoResults: BatchEvaluationItem[],
    isSelectiveRetry: boolean
  ) => {
    if (photoResults.length === 0) return;

    setBatchItems((prev) => {
      const next = [...prev];

      for (const item of photoResults) {
        if (item.isContinuation && next.length > 0) {
          const itemNum = getFirstPageNumber(item.pages);
          let targetIdx = next.length - 1;
          if (isSelectiveRetry) {
            for (let k = next.length - 1; k >= 0; k--) {
              if (getFirstPageNumber(next[k].pages) < itemNum) {
                targetIdx = k;
                break;
              }
            }
          }
          next[targetIdx] = mergeContinuationIntoPrevious(next[targetIdx], item);
        } else {
          next.push(item);
        }
      }

      if (isSelectiveRetry) {
        next.sort((a, b) => getFirstPageNumber(a.pages) - getFirstPageNumber(b.pages));
      }
      return next;
    });
  };

  const runBatchPhotos = async (
    entriesToRun: Array<{ photo: BatchPhotoItem; photoNumber: number }>,
    totalPhotosCount: number,
    isSelectiveRetry: boolean
  ) => {
    if (entriesToRun.length === 0) return;

    batchAbortRef.current?.abort();
    const abortController = new AbortController();
    batchAbortRef.current = abortController;

    const typologyMeta = TEXT_TYPOLOGIES.find((item) => item.id === typology);
    const effectiveTitle =
      activityTitle.trim() ||
      (skill === 'writing' && typologyMeta
        ? `${typologyMeta.title[evalLang]} (${deliveryDate})`
        : `${t.rubrics.readingCardTitle} (${deliveryDate})`);

    let lastDetectedStudentName: string | undefined;
    let recoveredCount = 0;
    let detectedCount = isSelectiveRetry ? batchItems.length : 0;
    const nextFailures: FailedBatchPhoto[] = [];

    for (let i = 0; i < entriesToRun.length; i++) {
      if (abortController.signal.aborted) {
        onNotify(t.evaluate.batchPhotos.cancelledNotice, 'info');
        break;
      }

      const { photo, photoNumber } = entriesToRun[i];

      setBatchProgress({
        currentPhoto: photoNumber,
        totalPhotos: totalPhotosCount,
        percent: Math.max(4, Math.round((i / entriesToRun.length) * 100)),
        detectedSoFar: detectedCount,
        activeAttempt: 1,
        activeModelName: 'gemini-4-hydrogen',
      });

      try {
        if (photo.kind === 'docx') {
          // Digital Word (.docx): send extracted text directly to Gemini (NEVER image inlineData)
          const extractedText =
            photo.extractedText || (await extractTextFromDocx(photo.file)).extractedText;
          const filenameMatch = matchStudentByDocxFileName(photo.name, groupStudents);
          const preMatchedStudent =
            (photo.preMatchedStudentId
              ? groupStudents.find((s) => s.id === photo.preMatchedStudentId)
              : null) ||
            filenameMatch?.student ||
            null;

          if (abortController.signal.aborted) {
            onNotify(t.evaluate.batchPhotos.cancelledNotice, 'info');
            break;
          }

          const docxResults = await evaluateBatchDocxWithAI({
            userApiKey: settings.geminiApiKey,
            model: settings.geminiModel,
            reasoningLevel,
            itemNumber: photoNumber,
            totalItems: totalPhotosCount,
            fileName: photo.name,
            extractedText,
            preMatchedStudent,
            preMatchConfidence: filenameMatch?.confidence,
            evalLanguage: evalLang,
            skill,
            typologyLabel: typologyMeta ? typologyMeta.title[evalLang] : undefined,
            activityTitle: effectiveTitle,
            exerciseContext,
            referenceImages: referencePhotos.length > 0 ? referencePhotos : undefined,
            rubric: activeRubric,
            roster: groupStudents,
            signal: abortController.signal,
            onAttemptStatus: ({ attempt, model }) => {
              setBatchProgress((prev) =>
                prev
                  ? {
                      ...prev,
                      activeAttempt: attempt,
                      activeModelName: model,
                    }
                  : prev
              );
            },
          });

          if (abortController.signal.aborted) {
            onNotify(t.evaluate.batchPhotos.cancelledNotice, 'info');
            break;
          }

          if (Array.isArray(docxResults) && docxResults.length > 0) {
            detectedCount += docxResults.length;
            recoveredCount += 1;
            // Do not carry Word student into a following handwritten photo continuation
            lastDetectedStudentName = undefined;
            appendOrMergePhotoResults(docxResults, isSelectiveRetry);
          } else {
            recoveredCount += 1;
          }

          if (isSelectiveRetry) {
            setFailedPhotos((prev) => prev.filter((fp) => fp.photoId !== photo.id));
          }
        } else {
          // Reuse already-optimized JPEG (grayscale + contrast + longest-side cap + JPEG 0.75) or optimize now
          const qualityMode = settings.imageQualityMode || 'economy';
          let optimized = photo.optimizedResult || optimizedCacheRef.current.get(photo.id);
          if (!optimized) {
            optimized = await optimizeJpegForGemini(photo.file, {
              qualityMode,
              quality: 0.75,
              enhanceDocument: true,
            });
            optimizedCacheRef.current.set(photo.id, optimized);
          }

          const studentThumbAsset: StoredImageAsset = {
            id: `stimg-${photo.id}`,
            name: photo.name,
            dataUrl: optimized.dataUrl,
            sizeKb: optimized.sizeKb,
          };

          if (abortController.signal.aborted) {
            onNotify(t.evaluate.batchPhotos.cancelledNotice, 'info');
            break;
          }

          const photoResults = await evaluateBatchPhotoWithAI({
            userApiKey: settings.geminiApiKey,
            model: settings.geminiModel,
            reasoningLevel,
            photoNumber,
            totalPhotos: totalPhotosCount,
            base64Data: optimized.base64Data,
            mimeType: 'image/jpeg',
            previousStudentHint: lastDetectedStudentName,
            evalLanguage: evalLang,
            skill,
            typologyLabel: typologyMeta ? typologyMeta.title[evalLang] : undefined,
            activityTitle: effectiveTitle,
            exerciseContext,
            referenceImages: referencePhotos.length > 0 ? referencePhotos : undefined,
            rubric: activeRubric,
            roster: groupStudents,
            signal: abortController.signal,
            onAttemptStatus: ({ attempt, model }) => {
              setBatchProgress((prev) =>
                prev
                  ? {
                      ...prev,
                      activeAttempt: attempt,
                      activeModelName: model,
                    }
                  : prev
              );
            },
          });

          if (abortController.signal.aborted) {
            onNotify(t.evaluate.batchPhotos.cancelledNotice, 'info');
            break;
          }

          if (Array.isArray(photoResults) && photoResults.length > 0) {
            const resultsWithThumb = photoResults.map((res) => ({
              ...res,
              studentImages: [studentThumbAsset],
            }));
            const nonContCount = resultsWithThumb.filter((r) => !r.isContinuation).length;
            detectedCount += nonContCount;
            recoveredCount += 1;

            const lastItem = resultsWithThumb[resultsWithThumb.length - 1];
            const matchedStu = lastItem.matchedStudentId
              ? groupStudents.find((s) => s.id === lastItem.matchedStudentId)
              : undefined;
            if (!lastItem.isContinuation) {
              lastDetectedStudentName =
                matchedStu?.fullName || lastItem.detectedName || lastDetectedStudentName;
            }

            appendOrMergePhotoResults(resultsWithThumb, isSelectiveRetry);
          } else {
            recoveredCount += 1;
          }

          if (isSelectiveRetry) {
            setFailedPhotos((prev) => prev.filter((fp) => fp.photoId !== photo.id));
          }
        }
      } catch (photoErr) {
        if (photoErr instanceof Error && photoErr.message === 'CANCELLED') {
          onNotify(t.evaluate.batchPhotos.cancelledNotice, 'info');
          break;
        }
        const msg = photoErr instanceof Error ? photoErr.message : String(photoErr);
        const failure: FailedBatchPhoto = {
          photoId: photo.id,
          photoNumber,
          fileName: photo.name,
          error: msg,
        };
        nextFailures.push(failure);
        if (!isSelectiveRetry) {
          setFailedPhotos((prev) => [
            ...prev.filter((fp) => fp.photoId !== photo.id),
            failure,
          ]);
        }
      }

      setBatchProgress({
        currentPhoto: photoNumber,
        totalPhotos: totalPhotosCount,
        percent: Math.round(((i + 1) / entriesToRun.length) * 100),
        detectedSoFar: detectedCount,
      });
    }

    if (isSelectiveRetry) {
      setFailedPhotos(nextFailures);
      if (recoveredCount > 0) {
        onNotify(t.evaluate.batchPhotos.retrySuccessNotice(recoveredCount), 'success');
      }
    } else if (!abortController.signal.aborted) {
      if (detectedCount === 0 && nextFailures.length === 0) {
        setBatchError(t.evaluate.batchPhotos.emptyBatchError);
        onNotify(t.evaluate.batchPhotos.emptyBatchError, 'warning');
      } else if (detectedCount > 0) {
        onNotify(t.toasts.batchPdfDone(detectedCount), 'success');
      }
    }
  };

  const requestBatchPhotosEvaluation = () => {
    if (batchPhotos.length === 0 || groupStudents.length === 0) return;
    if (!ensureTitlePresent()) return;
    if (!hasApiKey) {
      setBatchError(t.evaluate.missingKeyWarning);
      return;
    }
    if (!hasReferenceProvided) {
      setPendingEvalConfirm('batch');
      return;
    }
    void executeBatchPhotosEvaluation();
  };

  const executeBatchPhotosEvaluation = async () => {
    if (batchPhotos.length === 0 || groupStudents.length === 0) return;

    setBatchProcessing(true);
    setBatchError(null);
    setFailedPhotos([]);
    setBatchItems([]);

    try {
      if (executionMode === 'batch' && onCreatePendingBatchJob) {
        const typologyMeta = TEXT_TYPOLOGIES.find((item) => item.id === typology);
        const effectiveTitle = activityTitle.trim() || activeRubric.title;
        const inguruneMeta =
          activeSubject === 'ingurune' ? getInguruneTopicById(effectiveInguruneTopic) : undefined;
        const mathTopicMeta =
          activeSubject === 'matematika' ? getMathTopicById(selectedMathTopicId) : undefined;
        const grp = groups.find((g) => g.id === selectedGroupId);
        const qualityMode = settings.imageQualityMode || 'economy';

        const submissionItems: BatchJobSubmissionItem[] = [];
        for (let i = 0; i < batchPhotos.length; i++) {
          const item = batchPhotos[i];
          setBatchProgress({
            currentPhoto: i + 1,
            totalPhotos: batchPhotos.length,
            percent: Math.round(((i + 1) / batchPhotos.length) * 100),
            detectedSoFar: 0,
            activeModelName: settings.geminiModel,
          });

          if (item.kind === 'docx') {
            let extractedText = item.extractedText || '';
            if (!extractedText.trim()) {
              const parsedDoc = await extractTextFromDocx(item.file);
              extractedText = parsedDoc.extractedText;
            }
            const filenameMatch = matchStudentByDocxFileName(item.name, groupStudents);
            const matchedStu = item.preMatchedStudentId
              ? groupStudents.find((s) => s.id === item.preMatchedStudentId) || filenameMatch?.student
              : filenameMatch?.student;

            submissionItems.push({
              label: item.name,
              studentId: matchedStu?.id || null,
              studentName: matchedStu?.fullName,
              sourceDocxFileName: item.name,
              extractedText,
            });
          } else {
            let optimized = item.optimizedResult || optimizedCacheRef.current.get(item.id);
            if (!optimized) {
              optimized = await optimizeJpegForGemini(item.file, {
                qualityMode,
                quality: 0.75,
                enhanceDocument: true,
              });
              optimizedCacheRef.current.set(item.id, optimized);
            }
            submissionItems.push({
              label: item.name,
              images: [
                {
                  mimeType: 'image/jpeg',
                  base64Data: optimized.base64Data,
                  fileName: item.name,
                },
              ],
            });
          }
        }

        const { pendingBatchJob } = await submitEvaluationBatchJob({
          userApiKey: settings.geminiApiKey,
          model: settings.geminiModel,
          reasoningLevel,
          groupId: selectedGroupId,
          groupName: grp?.name || 'LH 6',
          asignatura: activeSubject,
          evalLanguage: evalLang,
          skill,
          typology: isLanguageSubject(activeSubject) && skill === 'writing' ? typology : undefined,
          typologyLabel: typologyMeta ? typologyMeta.title[evalLang] : undefined,
          inguruneTopicId: activeSubject === 'ingurune' ? effectiveInguruneTopic : undefined,
          inguruneTopicTitle: inguruneMeta?.title,
          mathAxis: activeSubject === 'matematika' ? selectedMathAxis : undefined,
          evaluatedAxes: activeEvaluatedAxes.length > 0 ? activeEvaluatedAxes : undefined,
          mathTopicId: mathTopicMeta?.id,
          mathTopicTitle: mathTopicMeta?.fullLabel,
          activityTitle: effectiveTitle,
          date: deliveryDate,
          exerciseContext,
          referenceImages: referencePhotos.length > 0 ? referencePhotos : undefined,
          rubric: activeRubric,
          roster: groupStudents,
          items: submissionItems,
        });

        onCreatePendingBatchJob(pendingBatchJob);
        handleClearBatchPhotos();
        return;
      }

      const entries = batchPhotos.map((photo, idx) => ({
        photo,
        photoNumber: idx + 1,
      }));
      await runBatchPhotos(entries, batchPhotos.length, false);
    } catch (err) {
      const technicalDetail =
        err instanceof Error ? err.message : typeof err === 'string' ? err : JSON.stringify(err);
      setBatchError(technicalDetail || 'Unknown error while processing photos');
      onNotify(`${t.evaluate.batchPhotos.errorTitle}: ${technicalDetail.slice(0, 120)}`, 'error');
    } finally {
      batchAbortRef.current = null;
      setBatchProcessing(false);
      setBatchProgress(null);
    }
  };

  const handleRetryFailedPhotos = async () => {
    if (failedPhotos.length === 0 || batchPhotos.length === 0 || batchProcessing) return;

    setBatchProcessing(true);
    setBatchError(null);
    onNotify(t.evaluate.batchPhotos.retryingFailedNotice(failedPhotos.length), 'info');

    try {
      const failedIds = new Set(failedPhotos.map((fp) => fp.photoId));
      const onlyFailedEntries = batchPhotos
        .map((photo, idx) => ({ photo, photoNumber: idx + 1 }))
        .filter(({ photo }) => failedIds.has(photo.id));

      await runBatchPhotos(onlyFailedEntries, batchPhotos.length, true);
    } catch (err) {
      const technicalDetail =
        err instanceof Error ? err.message : typeof err === 'string' ? err : JSON.stringify(err);
      setBatchError(technicalDetail);
    } finally {
      batchAbortRef.current = null;
      setBatchProcessing(false);
      setBatchProgress(null);
    }
  };

  const handleUpdateBatchItem = (
    batchItemId: string,
    updater: (item: BatchEvaluationItem) => BatchEvaluationItem
  ) => {
    setBatchItems((prev) =>
      prev.map((item) => (item.batchItemId === batchItemId ? updater(item) : item))
    );
  };

  const handleSaveAllBatchValidated = () => {
    // Only save checked items with a unique valid matched student
    const counts = new Map<string, number>();
    for (const item of batchItems) {
      if (item.selected && item.matchedStudentId) {
        counts.set(item.matchedStudentId, (counts.get(item.matchedStudentId) || 0) + 1);
      }
    }

    const readyItems = batchItems.filter(
      (item) =>
        item.selected &&
        Boolean(item.matchedStudentId) &&
        (counts.get(item.matchedStudentId!) || 0) === 1
    );

    if (readyItems.length === 0) return;

    const typologyMeta = TEXT_TYPOLOGIES.find((item) => item.id === typology);
    const effectiveTitle =
      activityTitle.trim() ||
      (skill === 'writing' && typologyMeta
        ? `${typologyMeta.title[evalLang]} (${deliveryDate})`
        : `${t.rubrics.readingCardTitle} (${deliveryDate})`);

    const now = new Date().toISOString();
    const savedIdsSet = new Set<string>();
    const newSessionScores: Record<string, number> = {};

    const inguruneMeta =
      activeSubject === 'ingurune' ? getInguruneTopicById(effectiveInguruneTopic) : undefined;
    const mathTopicMeta =
      activeSubject === 'matematika' ? getMathTopicById(selectedMathTopicId) : undefined;

    const entries = readyItems.map((item, idx) => {
      const studentId = item.matchedStudentId!;
      const criteriaScores: Record<string, number> = {};
      for (const c of item.draft.criteria) {
        criteriaScores[c.criterionId] = c.level;
      }

      const recordId =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? `eval-${crypto.randomUUID()}`
          : `eval-batch-${Date.now()}-${idx}`;

      const computedAxisScores = buildAxisScoresFromEvaluation(
        activeSubject,
        activeEvaluatedAxes.length > 0 ? activeEvaluatedAxes : undefined,
        item.draft.criteria,
        item.draft.finalScore
      );

      const record: EvaluationRecord = {
        id: recordId,
        studentId,
        groupId: selectedGroupId,
        date: deliveryDate,
        asignatura: activeSubject,
        modalidad: skillToModalityEs(skill),
        type: skill,
        typology: isLanguageSubject(activeSubject) && skill === 'writing' ? typology : undefined,
        inguruneTopicId: activeSubject === 'ingurune' ? effectiveInguruneTopic : undefined,
        inguruneTopicTitle: inguruneMeta?.title,
        mathAxis: activeSubject === 'matematika' ? selectedMathAxis : undefined,
        ...(activeEvaluatedAxes.length > 0 ? { evaluatedAxes: activeEvaluatedAxes } : {}),
        ...(computedAxisScores ? { axisScores: computedAxisScores } : {}),
        mathTopicId: mathTopicMeta?.id,
        mathTopicTitle: mathTopicMeta?.fullLabel,
        source: 'ai_rubric',
        rubricId: activeRubric.id,
        rubricTitle: activeRubric.title,
        language: evalLang,
        title: effectiveTitle,
        context: exerciseContext.trim() || undefined,
        pruebaImagenes:
          referencePhotos.length > 0
            ? referencePhotos.map((p) => p.storageAsset)
            : undefined,
        studentImages:
          !item.sourceDocxFileName && item.studentImages && item.studentImages.length > 0
            ? item.studentImages
            : undefined,
        inputMode: item.sourceDocxFileName ? 'docx_batch' : 'photo_batch',
        photoNumbers: item.pages,
        transcription: item.draft.transcription.trim() || item.extractedText || '',
        ...(item.sourceDocxFileName
          ? {
              extractedText: item.extractedText || item.draft.transcription.trim(),
              sourceDocxFileName: item.sourceDocxFileName,
            }
          : {}),
        overallScore: item.draft.finalScore,
        criteriaScores,
        criteriaResults: item.draft.criteria,
        strengths: item.draft.strengths.map((s) => s.trim()).filter(Boolean),
        improvements: item.draft.improvements.map((s) => s.trim()).filter(Boolean),
        linguisticCorrections: item.draft.linguisticCorrections.filter(
          (c) => c.original.trim() || c.correction.trim()
        ),
        feedbackSummary: item.draft.studentFeedback.trim(),
        ...(item.draft.pendingSubjectAssessment
          ? { pendingSubjectAssessment: item.draft.pendingSubjectAssessment }
          : {}),
        ...(item.draft.emailSentAt ? { emailSentAt: item.draft.emailSentAt } : {}),
        modelUsed: settings.geminiModel,
        actualModelUsed: item.actualModelUsed || item.draft.actualModelUsed || settings.geminiModel,
        reasoningLevel,
        createdAt: now,
      };

      savedIdsSet.add(item.batchItemId);
      newSessionScores[studentId] = item.draft.finalScore;
      return { studentId, record };
    });

    onSaveBatchEvaluations(entries);
    setSessionEvaluatedIds((prev) => ({ ...prev, ...newSessionScores }));
    setBatchItems((prev) =>
      prev.map((item) => (savedIdsSet.has(item.batchItemId) ? { ...item, saved: true } : item))
    );
  };

  const handleSaveManualGrades = (items: ManualGradeSubmissionItem[]): boolean => {
    if (!ensureTitlePresent()) return false;
    if (items.length === 0) return false;

    const inguruneMeta =
      activeSubject === 'ingurune' ? getInguruneTopicById(effectiveInguruneTopic) : undefined;
    const mathTopicMeta =
      activeSubject === 'matematika' ? getMathTopicById(selectedMathTopicId) : undefined;
    const now = new Date().toISOString();
    const newSessionScores: Record<string, number> = {};

    const entries = items.map((item, idx) => {
      const recordId =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? `eval-${crypto.randomUUID()}`
          : `eval-manual-${Date.now()}-${idx}`;
      newSessionScores[item.studentId] = item.score;

      const manualAxisScores =
        item.axisScores ||
        buildAxisScoresFromEvaluation(
          activeSubject,
          activeEvaluatedAxes.length > 0 ? activeEvaluatedAxes : undefined,
          [],
          item.score
        );

      const record: EvaluationRecord = {
        id: recordId,
        studentId: item.studentId,
        groupId: selectedGroupId,
        date: deliveryDate,
        asignatura: activeSubject,
        modalidad: skillToModalityEs(skill),
        type: skill,
        inguruneTopicId: activeSubject === 'ingurune' ? effectiveInguruneTopic : undefined,
        inguruneTopicTitle: inguruneMeta?.title,
        mathAxis: activeSubject === 'matematika' ? selectedMathAxis : undefined,
        ...(activeEvaluatedAxes.length > 0 ? { evaluatedAxes: activeEvaluatedAxes } : {}),
        ...(manualAxisScores ? { axisScores: manualAxisScores } : {}),
        mathTopicId: mathTopicMeta?.id,
        mathTopicTitle: mathTopicMeta?.fullLabel,
        source: 'manual',
        teacherNote: item.note || undefined,
        rubricId: activeRubric.id,
        rubricTitle: activeRubric.title,
        language: evalLang,
        title: activityTitle.trim(),
        context: exerciseContext.trim() || undefined,
        pruebaImagenes:
          referencePhotos.length > 0 ? referencePhotos.map((p) => p.storageAsset) : undefined,
        inputMode: 'manual',
        transcription: '',
        overallScore: item.score,
        criteriaScores: {},
        criteriaResults: [],
        strengths: [],
        improvements: [],
        linguisticCorrections: [],
        feedbackSummary: item.note || '',
        modelUsed: settings.geminiModel,
        createdAt: now,
      };
      return { studentId: item.studentId, record };
    });

    onSaveBatchEvaluations(entries);
    setSessionEvaluatedIds((prev) => ({ ...prev, ...newSessionScores }));
    onNotify(t.subjects.evalModes.manualSavedToast(entries.length), 'success');
    return true;
  };

  const handleSaveGradedScans = (items: GradedScanSavePayload[]): boolean => {
    if (!ensureTitlePresent()) return false;
    if (items.length === 0) return false;

    const inguruneMeta =
      activeSubject === 'ingurune' ? getInguruneTopicById(effectiveInguruneTopic) : undefined;
    const mathTopicMeta =
      activeSubject === 'matematika' ? getMathTopicById(selectedMathTopicId) : undefined;
    const now = new Date().toISOString();
    const newSessionScores: Record<string, number> = {};

    const entries = items.map((item, idx) => {
      const recordId =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? `eval-${crypto.randomUUID()}`
          : `eval-gscan-${Date.now()}-${idx}`;
      newSessionScores[item.studentId] = item.score;

      const scannedAxisScores = buildAxisScoresFromEvaluation(
        activeSubject,
        activeEvaluatedAxes.length > 0 ? activeEvaluatedAxes : undefined,
        [],
        item.score
      );

      const record: EvaluationRecord = {
        id: recordId,
        studentId: item.studentId,
        groupId: selectedGroupId,
        date: deliveryDate,
        asignatura: activeSubject,
        modalidad: skillToModalityEs(skill),
        type: skill,
        inguruneTopicId: activeSubject === 'ingurune' ? effectiveInguruneTopic : undefined,
        inguruneTopicTitle: inguruneMeta?.title,
        mathAxis: activeSubject === 'matematika' ? selectedMathAxis : undefined,
        ...(activeEvaluatedAxes.length > 0 ? { evaluatedAxes: activeEvaluatedAxes } : {}),
        ...(scannedAxisScores ? { axisScores: scannedAxisScores } : {}),
        mathTopicId: mathTopicMeta?.id,
        mathTopicTitle: mathTopicMeta?.fullLabel,
        source: 'teacher_graded_scan',
        teacherNote: item.note || undefined,
        rubricId: activeRubric.id,
        rubricTitle: activeRubric.title,
        language: evalLang,
        title: activityTitle.trim(),
        context: exerciseContext.trim() || undefined,
        pruebaImagenes:
          referencePhotos.length > 0 ? referencePhotos.map((p) => p.storageAsset) : undefined,
        studentImages: [item.studentImage],
        inputMode: 'teacher_graded_scan',
        transcription: '',
        overallScore: item.score,
        criteriaScores: {},
        criteriaResults: [],
        strengths: [],
        improvements: [],
        linguisticCorrections: [],
        feedbackSummary: item.note || '',
        modelUsed: settings.geminiModel,
        createdAt: now,
      };
      return { studentId: item.studentId, record };
    });

    onSaveBatchEvaluations(entries);
    setSessionEvaluatedIds((prev) => ({ ...prev, ...newSessionScores }));
    onNotify(t.subjects.evalModes.manualSavedToast(entries.length), 'success');
    return true;
  };

  // Progressive 5-step wizard completion states:
  // Step 1: Subject -> Step 2: Class -> Step 3: Skill / Ingurune Topic / Math Block+Topic -> Step 4: Title & Date -> Step 5: Mode & Upload
  const step1Done = selectedSubject !== null;
  const step2Done = step1Done && selectedGroupId !== '';
  const step3Done =
    step2Done &&
    (selectedSubject === 'ingurune'
      ? selectedInguruneTopic !== null
      : selectedSubject === 'matematika'
        ? selectedMathBlock !== null && selectedMathTopicId !== ''
        : selectedSkill !== null);
  const step4Done = step3Done && activityTitle.trim().length > 0;
  const step5HasWork =
    inputMode === 'photo_batch'
      ? batchPhotos.length > 0
      : inputMode === 'text'
        ? studentText.trim().length > 0
        : images.length > 0 || individualDocx !== null;
  const step5Done =
    inputMode === 'photo_batch'
      ? batchItems.length > 0 && batchItems.every((i) => i.saved)
      : savedForCurrentStudent;

  const activeStep: 1 | 2 | 3 | 4 | 5 = !step1Done
    ? 1
    : !step2Done
      ? 2
      : !step3Done
        ? 3
        : !step4Done
          ? 4
          : 5;

  const scrollToStep = (num: 1 | 2 | 3 | 4 | 5) => {
    const map = {
      1: step1Ref,
      2: step2Ref,
      3: step3Ref,
      4: step4Ref,
      5: step5Ref,
    } as const;
    map[num].current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const stepsMeta = [
    {
      num: 1 as const,
      label: lang === 'eu' ? 'Arloa' : 'Asignatura',
      done: step1Done,
      reachable: true,
    },
    {
      num: 2 as const,
      label: lang === 'eu' ? 'Gela' : 'Clase',
      done: step2Done,
      reachable: step1Done,
    },
    {
      num: 3 as const,
      label:
        selectedSubject === 'matematika'
          ? lang === 'eu'
            ? 'Blokea / Gaia'
            : 'Bloque / Tema'
          : selectedSubject === 'ingurune'
            ? lang === 'eu'
              ? 'Gaia'
              : 'Tema'
            : lang === 'eu'
              ? 'Trebetasuna'
              : 'Destreza',
      done: step3Done,
      reachable: step2Done,
    },
    {
      num: 4 as const,
      label: lang === 'eu' ? 'Izenburua / Data' : 'Título / Fecha',
      done: step4Done,
      reachable: step3Done,
    },
    {
      num: 5 as const,
      label: lang === 'eu' ? 'Ebaluazioa' : 'Evaluación',
      done: step5Done,
      reachable: step4Done,
    },
  ];

  const selectedMathBlockMeta = selectedMathBlock
    ? getMathBlockByNumber(selectedMathBlock)
    : null;
  const currentTerm = getEvaluationTermByDate(deliveryDate);
  const suggestedStep4Title =
    selectedSubject === 'ingurune' && selectedInguruneTopic
      ? getInguruneTopicById(selectedInguruneTopic)?.title || ''
      : selectedSubject === 'matematika' && selectedMathTopicId
        ? getMathTopicById(selectedMathTopicId)?.title || ''
        : '';

  const contextSummaryBadge = (() => {
    const parts: string[] = [];
    if (exerciseContext.trim()) parts.push('TXT');
    if (referencePhotos.length > 0) parts.push(t.evaluate.refPhotosCount(referencePhotos.length));
    return parts.length > 0 ? parts.join(' + ') : null;
  })();

  const renderStepBadge = (num: number, done: boolean, isCurrent: boolean) => (
    <span
      className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-extrabold transition-colors duration-300 tabular-nums ${
        done
          ? 'bg-[#00D09C] text-[#0B1F1A]'
          : isCurrent
            ? 'bg-[#111A21] text-[#00D09C] shadow-xs'
            : 'bg-[#F2F4F7] text-slate-400'
      }`}
    >
      {done ? <Check className="h-3.5 w-3.5 stroke-[3]" /> : num}
    </span>
  );

  return (
    <div className="space-y-4">
      {/* Page Title + Discreet 5-Step Progress Indicator (1 / 5 ... 5 / 5) */}
      <div className="flex flex-col gap-2.5 xl:flex-row xl:items-center xl:justify-between">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#111A21] text-[#00D09C]">
            <Sparkles className="h-4 w-4" />
          </span>
          <h2 className="text-xl font-extrabold tracking-tight text-[#111A21] truncate">
            {t.nav.evaluate}
          </h2>
          <span className="inline-flex items-center rounded-full bg-[#111A21] px-2.5 py-0.5 text-[11px] font-extrabold text-[#00D09C] tabular-nums shrink-0">
            {activeStep} / 5
          </span>
          {step4Done && groupStudents.length > 0 && evaluatedMap.size > 0 && (
            <span className="rounded-full bg-[#00D09C]/15 border border-[#00D09C]/30 px-2.5 py-0.5 text-[11px] font-extrabold text-[#008663] tabular-nums shrink-0">
              {evaluatedMap.size}/{groupStudents.length}
            </span>
          )}
        </div>

        {/* Clickable 5-Step Horizontal Progress Pills (click any reached step to jump back and edit) */}
        <ol className="flex flex-wrap items-center gap-1.5">
          {stepsMeta.map((st, idx) => {
            const isCurrent = st.num === activeStep;
            return (
              <React.Fragment key={st.num}>
                <li>
                  <button
                    type="button"
                    disabled={!st.reachable}
                    onClick={() => st.reachable && scrollToStep(st.num)}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-bold transition-all duration-200 disabled:cursor-default ${
                      st.done
                        ? 'border-[#00D09C]/35 bg-[#00D09C]/15 text-[#008663] hover:bg-[#00D09C]/25 cursor-pointer'
                        : isCurrent
                          ? 'border-[#111A21] bg-[#111A21] text-white shadow-2xs'
                          : 'border-[#111A21]/[0.06] bg-white text-slate-400'
                    }`}
                  >
                    <span
                      className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-[9px] font-extrabold transition-colors duration-200 tabular-nums ${
                        st.done
                          ? 'bg-[#00D09C] text-[#0B1F1A]'
                          : isCurrent
                            ? 'bg-[#00D09C] text-[#0B1F1A]'
                            : 'bg-[#F2F4F7] text-slate-500'
                      }`}
                    >
                      {st.done ? <Check className="h-2.5 w-2.5 stroke-[3]" /> : st.num}
                    </span>
                    <span className="hidden sm:inline whitespace-nowrap">{st.label}</span>
                  </button>
                </li>
                {idx < stepsMeta.length - 1 && (
                  <span
                    className={`hidden md:inline-block h-0.5 w-2.5 rounded-full transition-colors duration-200 ${
                      st.done ? 'bg-[#00D09C]' : 'bg-slate-200'
                    }`}
                  />
                )}
              </React.Fragment>
            );
          })}
        </ol>
      </div>

      {/* PASO 1 — Asignatura (Arloa) */}
      <div
        ref={step1Ref}
        className={`rounded-2xl border bg-white px-5 py-4 shadow-[0_2px_14px_rgba(17,26,33,0.05)] transition-all duration-300 ${
          !step1Done
            ? 'border-[#00D09C] ring-2 ring-[#00D09C]/25'
            : 'border-[#111A21]/[0.06]'
        }`}
      >
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-center gap-2.5">
            {renderStepBadge(1, step1Done, !step1Done)}
            <div>
              <h3 className="text-xs font-extrabold text-[#111A21]">
                1. {t.subjects.label}
              </h3>
              {!step1Done && (
                <p className="text-[11px] text-[#008663] font-semibold">{t.evaluate.step1Hint}</p>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                { id: 'euskera' as const, label: t.subjects.euskeraShort, icon: Languages },
                { id: 'castellano' as const, label: t.subjects.castellanoShort, icon: BookOpen },
                { id: 'ingurune' as const, label: t.subjects.inguruneShort, icon: Leaf },
                { id: 'matematika' as const, label: t.subjects.matematikaShort, icon: Calculator },
              ] as const
            )
              .filter((item) => allowedTeacherSubjects.includes(item.id))
              .map((item) => {
                const Icon = item.icon;
                const subjGroups = getAllowedGroupsForSubject(teacherEmail, groups, item.id);
                const selected = selectedSubject === item.id;
                const isDarkSelected = selected && item.id === 'castellano';
                return (
                  <button
                    key={item.id}
                    type="button"
                    disabled={groups.length > 0 && subjGroups.length === 0}
                    onClick={() => handleSelectSubjectStep1(item.id)}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-4 py-2 text-xs font-extrabold transition-all duration-200 disabled:opacity-40 disabled:cursor-not-allowed ${
                      selected
                        ? isDarkSelected
                          ? 'border-[#111A21] bg-[#111A21] text-white shadow-xs'
                          : 'border-[#00D09C] bg-[#00D09C] text-[#0B1F1A] shadow-xs'
                        : 'border-transparent bg-[#F2F4F7] text-[#111A21] hover:bg-[#E7ECF0]'
                    }`}
                  >
                    <Icon
                      className={`h-3.5 w-3.5 shrink-0 ${
                        selected
                          ? isDarkSelected
                            ? 'text-[#00D09C]'
                            : 'text-[#0B1F1A]'
                          : 'text-[#00A87E]'
                      }`}
                    />
                    <span>{item.label}</span>
                    {subjGroups.length > 0 && subjGroups.length < groups.length && (
                      <span
                        className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                          selected
                            ? isDarkSelected
                              ? 'bg-[#00D09C]/20 text-[#00D09C]'
                              : 'bg-[#0B1F1A]/15 text-[#0B1F1A]'
                            : 'bg-white text-[#111A21]'
                        }`}
                      >
                        {subjGroups.map((g) => g.name).join(', ')}
                      </span>
                    )}
                  </button>
                );
              })}
          </div>
        </div>
      </div>

      {/* PASO 2 — Clase / Grupo (Gela) — Revealed ONLY after Step 1 */}
      {step1Done && (
        <div
          ref={step2Ref}
          className={`panel-slide-down rounded-2xl border bg-white px-5 py-4 shadow-[0_2px_14px_rgba(17,26,33,0.05)] transition-all duration-300 ${
            !step2Done
              ? 'border-[#00D09C] ring-2 ring-[#00D09C]/25'
              : 'border-[#111A21]/[0.06]'
          }`}
        >
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-2.5">
              {renderStepBadge(2, step2Done, !step2Done)}
              <div>
                <h3 className="text-xs font-extrabold text-[#111A21]">
                  2. {t.evaluate.groupLabel}
                </h3>
                {!step2Done && (
                  <p className="text-[11px] text-[#008663] font-semibold">
                    {lang === 'eu'
                      ? 'Hautatu zein gelatan egingo den proba'
                      : 'Selecciona la clase / grupo para esta prueba'}
                  </p>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {visibleGroupsForStep2.map((g) => {
                const selected = selectedGroupId === g.id;
                const count = students.filter((s) => s.groupId === g.id).length;
                return (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => handleSelectGroupStep2(g.id)}
                    className={`inline-flex items-center gap-2 rounded-full border px-4 py-2 text-xs font-extrabold transition-all duration-200 ${
                      selected
                        ? 'border-[#111A21] bg-[#111A21] text-white shadow-xs'
                        : 'border-transparent bg-[#F2F4F7] text-[#111A21] hover:bg-[#E7ECF0]'
                    }`}
                  >
                    <Users
                      className={`h-3.5 w-3.5 shrink-0 ${
                        selected ? 'text-[#00D09C]' : 'text-[#00A87E]'
                      }`}
                    />
                    <span>{g.name}</span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold tabular-nums ${
                        selected
                          ? 'bg-[#00D09C]/20 text-[#00D09C]'
                          : 'bg-white text-slate-600'
                      }`}
                    >
                      {t.students.studentCount(count)}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* PASO 3 — Destreza (Euskara/Castellano) | Gaia (Ingurune) | Blokea -> Gaia (Matematika) — Revealed ONLY after Step 2 */}
      {step2Done && (
        <div
          ref={step3Ref}
          className={`panel-slide-down rounded-2xl border bg-white px-5 py-4 shadow-[0_2px_14px_rgba(17,26,33,0.05)] space-y-3.5 transition-all duration-300 ${
            !step3Done
              ? 'border-[#00D09C] ring-2 ring-[#00D09C]/25'
              : 'border-[#111A21]/[0.06]'
          }`}
        >
          {selectedSubject === 'ingurune' ? (
            <div className="space-y-3">
              <div className="flex items-center gap-2.5">
                {renderStepBadge(3, step3Done, !step3Done)}
                <div>
                  <h3 className="text-xs font-extrabold text-[#111A21]">
                    3. {t.subjects.inguruneTopicLabel}
                  </h3>
                  {!step3Done && (
                    <p className="text-[11px] text-[#008663] font-semibold">
                      {lang === 'eu'
                        ? 'Aukeratu Inguruneko gai kurrikularra'
                        : 'Elige el tema curricular de Ingurune'}
                    </p>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                {INGURUNE_TOPICS.map((topic, idx) => {
                  const active = selectedInguruneTopic === topic.id;
                  return (
                    <button
                      key={topic.id}
                      type="button"
                      onClick={() => {
                        setSelectedInguruneTopic(topic.id);
                        setSelectedSkill('reading');
                        setSelectedRubricId('base');
                        setDraft(null);
                      }}
                      className={`flex flex-col items-start rounded-2xl border p-3 text-left transition-all ${
                        active
                          ? 'border-[#111A21] bg-[#111A21] text-white shadow-sm'
                          : 'border-transparent bg-[#F2F4F7] text-[#111A21] hover:bg-[#E7ECF0]'
                      }`}
                    >
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold tabular-nums ${
                          active ? 'bg-[#00D09C] text-[#0B1F1A]' : 'bg-white text-[#111A21]'
                        }`}
                      >
                        {idx + 1}. Gaia
                      </span>
                      <span className="mt-1.5 text-xs font-extrabold leading-snug">
                        {topic.title}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Ingurune Parameters Checkboxes (OJ & OJE BOTH checked by default, toggleable) */}
              {selectedInguruneTopic && (
                <div className="panel-slide-down space-y-2 pt-3 border-t border-slate-100">
                  <p className="text-[11px] font-bold text-slate-600">
                    {lang === 'eu'
                      ? 'Ebaluatuko diren adierazleak (biak markatuta lehenetsiz):'
                      : 'Parámetros evaluados en esta prueba (ambos marcados por defecto):'}
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {(
                      [
                        {
                          id: 'OJ' as const,
                          title: 'OJ — Oinarrizko Jakintzak',
                          desc:
                            lang === 'eu'
                              ? 'Kontzeptuak, edukiak eta ezagutza zientifikoa'
                              : 'Conceptos y conocimientos básicos',
                        },
                        {
                          id: 'OJE' as const,
                          title: 'OJE — Oinarrizko jakintzen erabilera',
                          desc:
                            lang === 'eu'
                              ? 'Aplikazio praktikoa, mapak, eskemak eta argudiaketa'
                              : 'Aplicación práctica, mapas, esquemas y argumentación',
                        },
                      ] as const
                    ).map((param) => {
                      const checked = selectedInguruneAxes.includes(param.id);
                      const isOnlyOne = checked && selectedInguruneAxes.length === 1;
                      return (
                        <label
                          key={param.id}
                          className={`flex items-start gap-2.5 rounded-2xl border p-3 cursor-pointer transition ${
                            checked
                              ? 'border-[#00D09C] bg-[#00D09C]/10 text-[#111A21]'
                              : 'border-slate-200 bg-[#F2F4F7]/70 text-slate-500 hover:bg-[#F2F4F7]'
                          } ${isOnlyOne ? 'cursor-not-allowed' : ''}`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            disabled={isOnlyOne}
                            onChange={() => toggleInguruneAxis(param.id)}
                            className="mt-0.5 h-4 w-4 rounded accent-[#111A21]"
                          />
                          <div className="min-w-0">
                            <p className="text-xs font-extrabold text-[#111A21]">{param.title}</p>
                            <p className="text-[11px] text-slate-500 mt-0.5">{param.desc}</p>
                          </div>
                        </label>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          ) : selectedSubject === 'matematika' ? (
            <div className="space-y-3.5">
              <div className="flex items-center gap-2.5">
                {renderStepBadge(3, step3Done, !step3Done)}
                <div>
                  <h3 className="text-xs font-extrabold text-[#111A21]">
                    3.{' '}
                    {lang === 'eu'
                      ? 'Liburuko Blokea eta Gaia (Matematika)'
                      : 'Bloque y Tema del libro (Matematika)'}
                  </h3>
                  {!step3Done && (
                    <p className="text-[11px] text-[#008663] font-semibold">
                      {!selectedMathBlock
                        ? lang === 'eu'
                          ? 'Hautatu lehenik liburuko blokea (1., 2. edo 3. Blokea)'
                          : 'Selecciona primero el bloque del libro (1., 2. o 3. Blokea)'
                        : lang === 'eu'
                          ? 'Orain hautatu bloke honetako gaia'
                          : 'Ahora selecciona el tema dentro de este bloque'}
                    </p>
                  )}
                </div>
              </div>

              {/* Step 3A: Select Matematika Book Block (1. / 2. / 3. Blokea) */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
                {MATH_TOPIC_BLOCKS.map((block) => {
                  const active = selectedMathBlock === block.blockNumber;
                  return (
                    <button
                      key={block.blockNumber}
                      type="button"
                      onClick={() => {
                        if (selectedMathBlock === block.blockNumber) return;
                        setSelectedMathBlock(block.blockNumber);
                        setSelectedMathTopicId('');
                        setActivityTitle('');
                        setTitleError(false);
                        setSelectedSkill('reading');
                        setSelectedRubricId('base');
                        setDraft(null);
                      }}
                      className={`flex flex-col items-start rounded-2xl border p-3.5 text-left transition-all ${
                        active
                          ? 'border-[#111A21] bg-[#111A21] text-white shadow-sm'
                          : 'border-transparent bg-[#F2F4F7] text-[#111A21] hover:bg-[#E7ECF0]'
                      }`}
                    >
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[10px] font-extrabold ${
                          active ? 'bg-[#00D09C] text-[#0B1F1A]' : 'bg-white text-[#111A21]'
                        }`}
                      >
                        {block.blockNumber}. Blokea · {block.topics.length}{' '}
                        {lang === 'eu' ? 'gai' : 'temas'}
                      </span>
                      <span className="mt-1.5 text-xs font-extrabold leading-snug">
                        {block.label.replace(/^\d+\.\s*Blokea\s*—\s*/i, '')}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Step 3B: Revealed ONLY after choosing a Block -> Topic selector + ZE/ENE/PE axis */}
              {selectedMathBlockMeta && (
                <div className="panel-slide-down space-y-3 pt-3 border-t border-slate-100">
                  <div className="space-y-1.5">
                    <label className="block text-[11px] font-bold text-slate-600">
                      {t.subjects.mathTopicLabel} ({selectedMathBlockMeta.label})
                    </label>
                    <select
                      value={selectedMathTopicId}
                      onChange={(e) => {
                        const nextId = e.target.value;
                        setSelectedMathTopicId(nextId);
                        const found = getMathTopicById(nextId);
                        if (found) {
                          setSelectedMathAxis(found.defaultAxis);
                          setSelectedMathAxes([mathAxisToIndicator(found.defaultAxis)]);
                          setSelectedSkill('reading');
                          setSelectedRubricId('base');
                          setDraft(null);
                        }
                      }}
                      className="w-full rounded-2xl border border-transparent bg-[#F2F4F7] px-4 py-2.5 text-xs font-bold text-[#111A21] focus:border-[#00D09C] focus:bg-white focus:outline-none"
                    >
                      <option value="">{t.subjects.mathTopicPlaceholder}</option>
                      {selectedMathBlockMeta.topics.map((topic) => (
                        <option key={topic.id} value={topic.id}>
                          {topic.fullLabel}
                        </option>
                      ))}
                    </select>
                  </div>

                  {selectedMathTopicId && (
                    <div className="panel-slide-down space-y-2">
                      <p className="text-[11px] font-bold text-slate-600">
                        {lang === 'eu'
                          ? 'Ebaluatuko diren ardatzak (bat baino gehiago hauta dezakezu):'
                          : 'Eje(s) que evalúa esta prueba (puedes seleccionar varios):'}
                      </p>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        {MATH_AXES.map((axis) => {
                          const code = mathAxisToIndicator(axis.id);
                          const checked = selectedMathAxes.includes(code);
                          const isOnlyOne = checked && selectedMathAxes.length === 1;
                          return (
                            <label
                              key={axis.id}
                              className={`flex items-center gap-2.5 rounded-2xl border px-3.5 py-2.5 cursor-pointer transition ${
                                checked
                                  ? 'border-[#111A21] bg-[#111A21] text-white shadow-xs'
                                  : 'border-transparent bg-[#F2F4F7] text-[#111A21] hover:bg-[#E7ECF0]'
                              } ${isOnlyOne ? 'cursor-not-allowed' : ''}`}
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                disabled={isOnlyOne}
                                onChange={() => {
                                  toggleMathAxisIndicator(code);
                                  setSelectedRubricId('base');
                                  setDraft(null);
                                }}
                                className="h-4 w-4 rounded accent-[#00D09C]"
                              />
                              <div className="min-w-0">
                                <span
                                  className={`inline-block rounded-md px-1.5 py-0.5 text-[10px] font-extrabold mr-1.5 ${
                                    checked
                                      ? 'bg-[#00D09C] text-[#0B1F1A]'
                                      : 'bg-white text-[#111A21]'
                                  }`}
                                >
                                  {code}
                                </span>
                                <span className="text-xs font-extrabold">{axis.title[lang]}</span>
                              </div>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          ) : (
            <>
              <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-center gap-2.5">
                  {renderStepBadge(3, step3Done, !step3Done)}
                  <div>
                    <h3 className="text-xs font-extrabold text-[#111A21]">
                      3. {t.evaluate.compactStep2}
                    </h3>
                    {!step3Done && (
                      <p className="text-[11px] text-[#008663] font-semibold">
                        {t.evaluate.step2Hint}
                      </p>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 sm:min-w-[300px]">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedSkill('reading');
                      setSelectedRubricId('base');
                      setDraft(null);
                    }}
                    className={`inline-flex items-center justify-center gap-1.5 rounded-full border px-4 py-2 text-xs font-extrabold transition-all duration-200 ${
                      selectedSkill === 'reading'
                        ? 'border-[#111A21] bg-[#111A21] text-white shadow-xs'
                        : 'border-transparent bg-[#F2F4F7] text-[#111A21] hover:bg-[#E7ECF0]'
                    }`}
                  >
                    <BookOpen
                      className={`h-3.5 w-3.5 shrink-0 ${
                        selectedSkill === 'reading' ? 'text-[#00D09C]' : ''
                      }`}
                    />
                    <span className="truncate">{t.rubrics.readingCardTitle}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedSkill('writing');
                      setSelectedRubricId('base');
                      setDraft(null);
                    }}
                    className={`inline-flex items-center justify-center gap-1.5 rounded-full border px-4 py-2 text-xs font-extrabold transition-all duration-200 ${
                      selectedSkill === 'writing'
                        ? 'border-[#00D09C] bg-[#00D09C] text-[#0B1F1A] shadow-xs'
                        : 'border-transparent bg-[#F2F4F7] text-[#111A21] hover:bg-[#E7ECF0]'
                    }`}
                  >
                    <PenTool className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">{t.rubrics.writingCardTitle}</span>
                  </button>
                </div>
              </div>

              {/* 7 Text Typologies (compact chips when Expresión Escrita is selected) */}
              {selectedSkill === 'writing' && (
                <div className="panel-slide-down flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-100">
                  {TEXT_TYPOLOGIES.map((typ) => {
                    const active = typology === typ.id;
                    return (
                      <button
                        key={typ.id}
                        type="button"
                        onClick={() => {
                          setTypology(typ.id);
                          setSelectedRubricId('base');
                          setDraft(null);
                        }}
                        className={`rounded-full px-3.5 py-1.5 text-[11px] font-bold transition-all duration-200 ${
                          active
                            ? 'bg-[#111A21] text-[#00D09C] shadow-2xs'
                            : 'bg-[#F2F4F7] text-slate-600 hover:bg-[#E7ECF0] hover:text-[#111A21]'
                        }`}
                      >
                        {typ.title[lang]}
                      </button>
                    );
                  })}
                </div>
              )}
            </>
          )}

          {/* Compact 1-line Rubric Accordion inside Step 3 (when Step 3 is complete) */}
          {step3Done && (
            <div className="panel-slide-down rounded-2xl bg-[#F2F4F7] overflow-hidden">
              <button
                type="button"
                onClick={() => setRubricOpen((v) => !v)}
                className="flex w-full items-center justify-between gap-2 px-3.5 py-2 text-left text-xs hover:bg-[#EAEFF4] transition"
              >
                <span className="flex items-center gap-2 min-w-0">
                  <ClipboardList className="h-3.5 w-3.5 shrink-0 text-[#00A87E]" />
                  <span className="font-bold text-[#111A21] truncate">
                    {t.evaluate.compactRubricSummary(activeRubric.criteria.length)}
                  </span>
                  <span className="hidden sm:inline-block truncate max-w-[240px] rounded-full bg-white px-2.5 py-0.5 text-[10px] font-semibold text-slate-600">
                    {activeRubric.title}
                  </span>
                </span>
                <span className="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-0.5 text-[10px] font-bold text-[#111A21] shrink-0">
                  {rubricOpen ? t.evaluate.compactCloseAction : t.evaluate.compactChangeAction}
                  {rubricOpen ? (
                    <ChevronUp className="h-3 w-3" />
                  ) : (
                    <ChevronDown className="h-3 w-3" />
                  )}
                </span>
              </button>

              {rubricOpen && (
                <div className="panel-slide-down border-t border-white bg-white p-3.5 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <select
                      value={selectedRubricId}
                      onChange={(e) => {
                        setSelectedRubricId(e.target.value);
                        setDraft(null);
                      }}
                      className="flex-1 rounded-full border border-transparent bg-[#F2F4F7] px-3.5 py-1.5 text-xs font-bold text-[#111A21] focus:border-[#00D09C] focus:bg-white focus:outline-none"
                    >
                      <option value="base">
                        {t.rubrics.baseRubricOption} ({evalLang.toUpperCase()})
                      </option>
                      {matchingRubrics.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.generatedByAI ? '✦ ' : ''}
                          {r.title}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={onGoToRubrics}
                      className="shrink-0 rounded-full bg-[#111A21] px-3.5 py-1.5 text-[11px] font-bold text-white hover:bg-[#18222B] transition"
                    >
                      {t.evaluate.customizeRubricBtn}
                    </button>
                  </div>
                  <p className="text-[11px] text-slate-500">
                    {activeRubric.criteria.map((c) => `${c.code} (${c.weight}pt)`).join(' · ')}
                  </p>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* PASO 4 — Datos de la prueba (Izenburua y Data con trimestre automático) — Revealed ONLY after Step 3 */}
      {step3Done && (
        <div
          ref={step4Ref}
          className={`panel-slide-down rounded-2xl border bg-white px-5 py-4 shadow-[0_2px_14px_rgba(17,26,33,0.05)] space-y-3 transition-all duration-300 ${
            !step4Done
              ? 'border-[#00D09C] ring-2 ring-[#00D09C]/25'
              : 'border-[#111A21]/[0.06]'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              {renderStepBadge(4, step4Done, !step4Done)}
              <div>
                <h3 className="text-xs font-extrabold text-[#111A21]">
                  4.{' '}
                  {lang === 'eu'
                    ? 'Probaren datuak (Izenburua eta Data)'
                    : 'Datos de la prueba (Título y Fecha)'}
                </h3>
                {!step4Done && (
                  <p className="text-[11px] text-[#008663] font-semibold">
                    {lang === 'eu'
                      ? 'Idatzi probaren izenburua hurrengo pausoa irekitzeko'
                      : 'Escribe el título de la prueba para abrir el siguiente paso'}
                  </p>
                )}
              </div>
            </div>

            {selectedGroupObj && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#F2F4F7] px-3 py-1 text-[11px] font-extrabold text-[#111A21]">
                {selectedGroupObj.name} · {getSubjectLabel(activeSubject, lang)}
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
            {/* Mandatory Activity Title */}
            <div className="sm:col-span-8">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                <label
                  className={`block text-[11px] font-bold ${
                    titleError ? 'text-[#C93B3B]' : 'text-slate-600'
                  }`}
                >
                  {t.evaluate.activityTitleLabel}
                </label>
                {suggestedStep4Title && !activityTitle.trim() && (
                  <button
                    type="button"
                    onClick={() => {
                      setActivityTitle(suggestedStep4Title);
                      setTitleError(false);
                    }}
                    className="inline-flex items-center gap-1 rounded-full bg-[#00D09C]/15 border border-[#00D09C]/35 px-2.5 py-0.5 text-[10px] font-extrabold text-[#007D5E] hover:bg-[#00D09C]/25 transition"
                  >
                    <span>+ {suggestedStep4Title}</span>
                  </button>
                )}
              </div>
              <input
                ref={activityTitleInputRef}
                type="text"
                value={activityTitle}
                onChange={(e) => {
                  setActivityTitle(e.target.value);
                  if (e.target.value.trim()) setTitleError(false);
                  setSessionEvaluatedIds({});
                }}
                placeholder={t.evaluate.activityTitlePlaceholder}
                className={`w-full rounded-2xl border px-3.5 py-2.5 text-xs font-bold text-[#111A21] placeholder:text-slate-400 focus:outline-none transition-all duration-300 ${
                  titleError
                    ? 'border-[#E55353] bg-[#E55353]/10 ring-2 ring-[#E55353]/25'
                    : 'border-transparent bg-[#F2F4F7] focus:border-[#00D09C] focus:bg-white'
                }`}
              />
            </div>

            {/* Delivery Date + Automatic Term Badge (1. Eb. / 2. Eb. / 3. Eb.) */}
            <div className="sm:col-span-4">
              <div className="flex items-center justify-between gap-2 mb-1">
                <label className="flex items-center gap-1 text-[11px] font-bold text-slate-500">
                  <Calendar className="h-3 w-3 text-[#00A87E]" />
                  {t.evaluate.dateLabel}
                </label>
                <span
                  className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-extrabold ${getTermBadgeClasses(
                    currentTerm
                  )}`}
                >
                  {getTermLabel(currentTerm, lang, true)}
                </span>
              </div>
              <input
                type="date"
                value={deliveryDate}
                onChange={(e) => {
                  setDeliveryDate(e.target.value);
                  setSessionEvaluatedIds({});
                }}
                className="w-full rounded-2xl border border-transparent bg-[#F2F4F7] px-3.5 py-2.5 text-xs font-bold text-[#111A21] focus:border-[#00D09C] focus:bg-white focus:outline-none"
              />
            </div>
          </div>

          {titleError && (
            <p className="panel-slide-down flex items-center gap-1.5 text-[11px] font-bold text-[#C93B3B]">
              <AlertCircle className="h-3.5 w-3.5 shrink-0" />
              {t.evaluate.titleRequiredError}
            </p>
          )}
        </div>
      )}

      {/* PASO 5 — Modo de evaluación y subida/introducción — Revealed ONLY after Step 4 */}
      {step4Done && (
        <div
          ref={step5Ref}
          className={`panel-slide-down rounded-2xl border bg-white px-5 py-4 shadow-[0_2px_14px_rgba(17,26,33,0.05)] space-y-4 transition-all duration-300 ${
            !step5HasWork
              ? 'border-[#00D09C] ring-2 ring-[#00D09C]/25'
              : 'border-[#111A21]/[0.06]'
          }`}
        >
          <input
            ref={refPhotoInputRef}
            type="file"
            accept="image/*"
            multiple
            onChange={(e) => {
              void handleReferencePhotoFiles(e.target.files);
              e.target.value = '';
            }}
            className="hidden"
          />

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              {renderStepBadge(5, step5Done, !step5Done)}
              <h3 className="text-xs font-extrabold text-[#111A21]">
                5.{' '}
                {isNonLanguage
                  ? lang === 'eu'
                    ? 'Ebaluazio-modua eta noten sarrera'
                    : 'Modo de evaluación y carga'
                  : t.evaluate.compactStep5}
              </h3>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleSaveTestWithoutWork}
                disabled={batchProcessing || evaluating}
                className="inline-flex items-center gap-1.5 rounded-full bg-[#F2F4F7] px-3.5 py-1.5 text-[11px] font-bold text-[#111A21] hover:bg-[#E7ECF0] transition disabled:opacity-50"
              >
                <BookmarkPlus className="h-3.5 w-3.5 text-[#00A87E] shrink-0" />
                <span>{t.evaluate.saveWithoutWorkBtn}</span>
              </button>

              {groupStudents.length > 0 && (!isNonLanguage || subjectEvalMode === 'ai_rubric') && (
                <div className="inline-flex flex-wrap items-center gap-1 rounded-full bg-[#F2F4F7] p-1">
                  <button
                    type="button"
                    onClick={() => setInputMode('photo_batch')}
                    className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-extrabold transition ${
                      inputMode === 'photo_batch'
                        ? 'bg-[#111A21] text-white shadow-2xs'
                        : 'text-slate-600 hover:text-[#111A21]'
                    }`}
                  >
                    <Images
                      className={`h-3.5 w-3.5 ${inputMode === 'photo_batch' ? 'text-[#00D09C]' : ''}`}
                    />
                    <span>{t.evaluate.inputModePhotoBatch}</span>
                    {batchPhotos.length > 0 && (
                      <span
                        className={`rounded-full px-1.5 text-[10px] font-extrabold tabular-nums ${
                          inputMode === 'photo_batch'
                            ? 'bg-[#00D09C] text-[#0B1F1A]'
                            : 'bg-[#111A21] text-white'
                        }`}
                      >
                        {batchPhotos.length}
                      </span>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => setInputMode('text')}
                    className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-[11px] font-bold transition ${
                      inputMode === 'text'
                        ? 'bg-white text-[#111A21] shadow-2xs'
                        : 'text-slate-600 hover:text-[#111A21]'
                    }`}
                  >
                    <FileText className="h-3 w-3" />
                    {t.evaluate.inputModeText}
                  </button>
                  <button
                    type="button"
                    onClick={() => setInputMode('image')}
                    className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-[11px] font-bold transition ${
                      inputMode === 'image'
                        ? 'bg-white text-[#111A21] shadow-2xs'
                        : 'text-slate-600 hover:text-[#111A21]'
                    }`}
                  >
                    <Camera className="h-3 w-3" />
                    {t.evaluate.inputModePhoto}
                    {(images.length > 0 || individualDocx) && (
                      <span className="rounded-full bg-[#00D09C] px-1.5 text-[10px] font-extrabold text-[#0B1F1A]">
                        {individualDocx ? 'DOCX' : images.length}
                      </span>
                    )}
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Optional Reference Prompt / Enunciado Accordion (visible for Language subjects or AI Rubric mode) */}
          {(!isNonLanguage || subjectEvalMode === 'ai_rubric') && (
            <div className="rounded-2xl border border-[#111A21]/[0.06] bg-[#F4F6F8]/70 overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5">
                <button
                  type="button"
                  onClick={() => setContextOpen((v) => !v)}
                  className="flex items-center gap-2 text-left min-w-0 flex-1"
                >
                  <FileText className="h-3.5 w-3.5 text-[#00A87E] shrink-0" />
                  <span className="text-xs font-extrabold text-[#111A21]">
                    {t.evaluate.compactStep4}
                  </span>
                  {contextSummaryBadge ? (
                    <span className="rounded-full bg-[#00D09C]/15 px-2.5 py-0.5 text-[10px] font-extrabold text-[#008663]">
                      {t.evaluate.compactContextReady} · {contextSummaryBadge}
                    </span>
                  ) : (
                    <span className="text-[11px] text-slate-400 font-medium">
                      {t.evaluate.compactContextEmpty}
                    </span>
                  )}
                </button>

                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    disabled={optimizingRefPhotos}
                    onClick={() => setCameraModalTarget('reference')}
                    className="inline-flex items-center gap-1.5 rounded-full bg-[#00D09C] px-3 py-1 text-[11px] font-extrabold text-[#0B1F1A] hover:bg-[#00B588] transition disabled:opacity-50"
                  >
                    <Camera className="h-3 w-3" />
                    <span>{t.evaluate.takePhotoBtn}</span>
                  </button>
                  <button
                    type="button"
                    disabled={optimizingRefPhotos}
                    onClick={() => refPhotoInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 rounded-full bg-[#111A21] px-3 py-1 text-[11px] font-bold text-white hover:bg-[#18222B] transition disabled:opacity-50"
                  >
                    {optimizingRefPhotos ? (
                      <Loader2 className="h-3 w-3 animate-spin text-[#00D09C]" />
                    ) : (
                      <ImagePlus className="h-3 w-3 text-[#00D09C]" />
                    )}
                    <span className="hidden sm:inline">{t.evaluate.uploadRefPhotosBtn}</span>
                    <span className="sm:hidden">Irudia</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setContextOpen((v) => !v)}
                    className="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-1 text-[11px] font-bold text-[#111A21] hover:bg-[#E7ECF0] transition"
                  >
                    {contextOpen ? t.evaluate.compactCloseAction : t.evaluate.compactOpenAction}
                    {contextOpen ? (
                      <ChevronUp className="h-3 w-3" />
                    ) : (
                      <ChevronDown className="h-3 w-3" />
                    )}
                  </button>
                </div>
              </div>

              {contextOpen && (
                <div className="panel-slide-down border-t border-slate-200/70 bg-white px-4 py-3 space-y-2.5">
                  <GoogleDriveLinkInput
                    disabled={optimizingRefPhotos}
                    onImageLoaded={async (file) => {
                      await handleReferencePhotoFiles([file]);
                      onNotify(t.toasts.driveImageLoaded, 'success');
                    }}
                    t={t}
                    compact
                  />
                  {referencePhotos.length > 0 && (
                    <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
                      {referencePhotos.map((refImg, idx) => (
                        <div
                          key={refImg.id}
                          className="group relative overflow-hidden rounded-lg border border-indigo-200/80 bg-white"
                        >
                          <div className="relative aspect-[4/3] w-full bg-slate-100">
                            <img
                              src={refImg.previewUrl}
                              alt={refImg.fileName}
                              className="h-full w-full object-cover"
                            />
                            <span className="absolute left-1 top-1 rounded bg-indigo-700/90 px-1 py-0.5 font-mono text-[9px] font-bold text-white">
                              #{idx + 1} · {refImg.sizeKb} KB
                            </span>
                            <button
                              type="button"
                              onClick={() => handleRemoveReferencePhoto(refImg.id)}
                              className="absolute right-1 top-1 rounded-full bg-slate-900/75 p-0.5 text-white hover:bg-rose-600 transition"
                              aria-label="Remove reference image"
                            >
                              <X className="h-3 w-3" />
                            </button>
                          </div>
                          <div className="flex items-center justify-between gap-1 px-1.5 py-0.5 text-[9px]">
                            <span
                              className="truncate font-medium text-slate-700"
                              title={refImg.fileName}
                            >
                              {refImg.fileName}
                            </span>
                            <label className="shrink-0 cursor-pointer font-bold text-indigo-700 hover:underline">
                              {t.evaluate.replaceRefPhotoBtn}
                              <input
                                type="file"
                                accept="image/*"
                                onChange={(e) => {
                                  void handleReferencePhotoFiles(e.target.files, refImg.id);
                                  e.target.value = '';
                                }}
                                className="hidden"
                              />
                            </label>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  <textarea
                    ref={contextTextareaRef}
                    value={exerciseContext}
                    onChange={(e) => setExerciseContext(e.target.value)}
                    rows={2}
                    placeholder={
                      skill === 'writing'
                        ? t.evaluate.contextPlaceholderWriting
                        : t.evaluate.contextPlaceholderReading
                    }
                    className="w-full rounded-xl border border-slate-200 bg-white p-2.5 text-xs leading-relaxed text-slate-800 placeholder:text-slate-400 focus:border-[#00D09C] focus:outline-none"
                  />
                </div>
              )}
            </div>
          )}

        {groupStudents.length === 0 ? (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50/70 p-3.5 text-xs text-amber-900">
            <div className="flex items-center gap-2">
              <Users className="h-4 w-4 shrink-0 text-amber-600" />
              <span>{t.evaluate.noStudentsInGroup}</span>
            </div>
            <button
              type="button"
              onClick={onGoToStudents}
              className="inline-flex items-center gap-1 rounded-xl bg-amber-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-amber-700"
            >
              {t.evaluate.goToStudents}
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            {/* 3 Evaluation Modes exclusively for Ingurune & Matematika */}
            {isNonLanguage && (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                {(
                  [
                    {
                      id: 'manual' as const,
                      title: t.subjects.evalModes.manualTitle,
                      badge: t.subjects.evalModes.manualBadge,
                      desc: t.subjects.evalModes.manualDesc,
                      icon: ClipboardEdit,
                    },
                    {
                      id: 'graded_scan' as const,
                      title: t.subjects.evalModes.gradedScanTitle,
                      badge: t.subjects.evalModes.gradedScanBadge,
                      desc: t.subjects.evalModes.gradedScanDesc,
                      icon: ScanLine,
                    },
                    {
                      id: 'ai_rubric' as const,
                      title: t.subjects.evalModes.aiRubricTitle,
                      badge: t.subjects.evalModes.aiRubricBadge,
                      desc: t.subjects.evalModes.aiRubricDesc,
                      icon: Sparkles,
                    },
                  ] as const
                ).map((mode) => {
                  const Icon = mode.icon;
                  const active = subjectEvalMode === mode.id;
                  return (
                    <button
                      key={mode.id}
                      type="button"
                      onClick={() => setSubjectEvalMode(mode.id)}
                      className={`flex flex-col items-start rounded-2xl border p-3.5 text-left transition-all ${
                        active
                          ? 'border-[#111A21] bg-[#111A21] text-white shadow-md'
                          : 'border-[#111A21]/[0.06] bg-[#F2F4F7] text-[#111A21] hover:bg-white hover:border-[#00D09C]/50'
                      }`}
                    >
                      <div className="flex w-full items-center justify-between gap-2">
                        <span
                          className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${
                            active ? 'bg-[#00D09C] text-[#0B1F1A]' : 'bg-white text-[#111A21]'
                          }`}
                        >
                          <Icon className="h-4 w-4" />
                        </span>
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[10px] font-extrabold ${
                            active
                              ? 'bg-[#00D09C]/20 text-[#00D09C]'
                              : 'bg-white text-[#008663]'
                          }`}
                        >
                          {mode.badge}
                        </span>
                      </div>
                      <p className="mt-2.5 text-xs font-extrabold">{mode.title}</p>
                      <p
                        className={`mt-1 text-[11px] leading-relaxed ${
                          active ? 'text-slate-300' : 'text-slate-500'
                        }`}
                      >
                        {mode.desc}
                      </p>
                    </button>
                  );
                })}
              </div>
            )}

            {/* AI Execution Mode (Batch API default vs. Immediate) & Effort Level (low default / medium) */}
            {(!isNonLanguage || subjectEvalMode === 'ai_rubric') && (
              <div className="rounded-2xl bg-[#111A21] p-3.5 sm:p-4 text-white space-y-3">
                <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                  {/* Execution Mode Selector */}
                  <div className="space-y-1.5">
                    <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
                      {lang === 'eu' ? 'Exekuzio modua' : 'Modo de ejecución IA'}
                    </span>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setExecutionMode('batch')}
                        className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-extrabold transition ${
                          executionMode === 'batch'
                            ? 'bg-[#00D09C] text-[#0B1F1A] shadow-xs'
                            : 'bg-[#18222B] text-slate-300 hover:text-white'
                        }`}
                      >
                        <Layers className="h-3.5 w-3.5" />
                        <span>
                          {lang === 'eu'
                            ? 'Batch API (Merkeagoa)'
                            : 'Batch API (Más económico)'}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setExecutionMode('immediate')}
                        className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-extrabold transition ${
                          executionMode === 'immediate'
                            ? 'bg-white text-[#111A21] shadow-xs'
                            : 'bg-[#18222B] text-slate-300 hover:text-white'
                        }`}
                      >
                        <Zap className="h-3.5 w-3.5" />
                        <span>{lang === 'eu' ? 'Berehalakoa' : 'Inmediato'}</span>
                      </button>
                    </div>
                  </div>

                  {/* Gemini 4 Helium Thinking Effort Toggle (low / medium) */}
                  <div className="space-y-1.5">
                    <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
                      {lang === 'eu'
                        ? `Arrazoiketa (${settings.geminiModel})`
                        : `Pensamiento (${settings.geminiModel})`}
                    </span>
                    <div className="inline-flex items-center rounded-full bg-[#18222B] p-1 border border-white/10">
                      <button
                        type="button"
                        onClick={() => setReasoningLevel('low')}
                        className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-extrabold transition ${
                          reasoningLevel === 'low'
                            ? 'bg-[#00D09C] text-[#0B1F1A]'
                            : 'text-slate-300 hover:text-white'
                        }`}
                      >
                        <Zap className="h-3 w-3" />
                        <span>Low</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setReasoningLevel('medium')}
                        className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-extrabold transition ${
                          reasoningLevel === 'medium'
                            ? 'bg-white text-[#111A21]'
                            : 'text-slate-300 hover:text-white'
                        }`}
                      >
                        <Brain className="h-3 w-3" />
                        <span>Medium</span>
                      </button>
                    </div>
                  </div>
                </div>

                <p className="text-[11px] text-slate-300 leading-relaxed">
                  {executionMode === 'batch'
                    ? lang === 'eu'
                      ? 'Batch API aktibatuta: lanak atzeko planoan bidaltzen dira (-%50 merkeagoa), Proben Historialean "Batch zain" gisa agertuko dira eta amaitutakoan goiko kanpaian abisatuko zaitu.'
                      : 'Modo Batch API activo: las entregas se envían en segundo plano (50% más económico), aparecerán en Historial como "Batch en proceso" y te avisaremos en la campana superior al terminar.'
                    : lang === 'eu'
                      ? 'Berehalako modua: emaitzak zuzenean pantailan sortuko dira unean bertan (gemini-4-helium → gemini-4-hydrogen → gemini-3.8-flash babesarekin).'
                      : 'Modo inmediato: los resultados se generan en directo ahora mismo (con respaldo automático gemini-4-helium → gemini-4-hydrogen → gemini-3.8-flash).'}
                </p>
              </div>
            )}

            {isNonLanguage && subjectEvalMode === 'manual' ? (
              <ManualGradeEntryPanel
                groupStudents={groupStudents}
                evaluatedAxes={activeEvaluatedAxes}
                lang={lang}
                t={t}
                onSaveManualGrades={handleSaveManualGrades}
              />
            ) : isNonLanguage && subjectEvalMode === 'graded_scan' ? (
              <GradedExamScanPanel
                groupStudents={groupStudents}
                userApiKey={settings.geminiApiKey}
                hasApiKey={hasApiKey}
                qualityMode={settings.imageQualityMode || 'economy'}
                evalLanguage={evalLang}
                lang={lang}
                t={t}
                onOpenSettings={onOpenSettings}
                onSaveScannedGrades={handleSaveGradedScans}
                onNotify={onNotify}
              />
            ) : inputMode === 'photo_batch' ? (
              <BatchPhotosReviewPanel
                groupStudents={groupStudents}
                activeRubric={activeRubric}
                activeModelId={settings.geminiModel}
                executionMode={executionMode}
                hasApiKey={hasApiKey}
                processing={batchProcessing}
                progress={batchProgress}
                error={batchError}
                failedPhotos={failedPhotos}
                photos={batchPhotos}
                batchItems={batchItems}
                onAddPhotos={handleAddBatchPhotos}
                onRemovePhoto={handleRemoveBatchPhoto}
                onMovePhoto={handleMoveBatchPhoto}
                onClearAllPhotos={handleClearBatchPhotos}
                onProcessPhotos={requestBatchPhotosEvaluation}
                onRetryFailedPhotos={handleRetryFailedPhotos}
                onCancelProcessing={handleCancelBatchProcessing}
                onUpdateBatchItem={handleUpdateBatchItem}
                onSaveAllValidated={handleSaveAllBatchValidated}
                onOpenSettings={onOpenSettings}
                onOpenContinuousCamera={() => setCameraModalTarget('batch')}
                highlightUpload={step3Done && !step5HasWork}
                highlightEvaluate={
                  step3Done && step5HasWork && !batchProcessing && batchItems.length === 0
                }
                testTitle={activityTitle.trim() || activeRubric.title}
                onNotify={onNotify}
                t={t}
              />
            ) : (
              <>
                  {/* Manual Student Selector ONLY shown in individual text/photo mode (never preselected) */}
                  <div className="rounded-xl border border-slate-200/90 bg-slate-50/70 p-3.5 space-y-2">
                    <label className="block text-xs font-bold text-slate-700">
                      {t.evaluate.selectStudent}
                    </label>
                    <select
                      value={selectedStudentId}
                      onChange={(e) => handleSelectStudent(e.target.value)}
                      className="w-full sm:max-w-md rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-semibold text-slate-800 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/15"
                    >
                      <option value="">{t.evaluate.selectStudentPlaceholder}</option>
                      {groupStudents.map((st) => {
                        const score = evaluatedMap.get(st.id);
                        return (
                          <option key={st.id} value={st.id}>
                            {st.fullName} ({st.code})
                            {score !== undefined ? ` — ✓ ${score.toFixed(1)}/10` : ''}
                          </option>
                        );
                      })}
                    </select>

                    {selectedStudent && selectedStudent.tags.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5 pt-1">
                        <span className="text-[11px] font-semibold text-slate-500">
                          {selectedStudent.code}:
                        </span>
                        {selectedStudent.tags.map((tag) => {
                          const disp = getTagDisplay(tag, lang);
                          return (
                            <span
                              key={tag}
                              className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${disp.classes}`}
                            >
                              {disp.label}
                            </span>
                          );
                        })}
                      </div>
                    )}
                  </div>
                  {inputMode === 'text' ? (
                    <div>
                      <div className="flex items-center justify-between mb-1.5">
                        <label className="text-xs font-bold text-slate-700">
                          {t.evaluate.textAreaLabel}
                        </label>
                        <span className="text-[11px] font-semibold text-slate-400">
                          {t.evaluate.wordCount(wordCount)}
                        </span>
                      </div>
                      <textarea
                        value={studentText}
                        onChange={(e) => setStudentText(e.target.value)}
                        rows={8}
                        placeholder={t.evaluate.textAreaPlaceholder}
                        className="w-full rounded-xl border border-slate-200 bg-slate-50/40 p-4 text-sm leading-relaxed text-slate-800 placeholder:text-slate-400 focus:border-teal-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-teal-500/15"
                      />
                    </div>
                  ) : (
                    <div className="space-y-4">
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept={STUDENT_UPLOAD_ACCEPT}
                        multiple
                        onChange={(e) => {
                          void handleImageFiles(e.target.files);
                          e.target.value = '';
                        }}
                        className="hidden"
                      />

                      <div
                        onDragOver={(e) => e.preventDefault()}
                        onDrop={(e) => {
                          e.preventDefault();
                          void handleImageFiles(e.dataTransfer.files);
                        }}
                        onClick={() => fileInputRef.current?.click()}
                        className="cursor-pointer rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50/60 px-6 py-7 text-center transition hover:border-teal-500 hover:bg-teal-50/30"
                      >
                        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-white text-teal-600 shadow-xs border border-slate-100 mb-3">
                          {parsingDocx ? (
                            <Loader2 className="h-6 w-6 animate-spin text-blue-600" />
                          ) : (
                            <Camera className="h-6 w-6" />
                          )}
                        </div>
                        <p className="text-sm font-bold text-slate-900">
                          {t.evaluate.photoDropTitle}
                        </p>
                        <p className="mx-auto mt-1 max-w-lg text-xs text-slate-500">
                          {t.evaluate.photoDropDesc}
                        </p>
                        <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setCameraModalTarget('individual');
                            }}
                            className="inline-flex items-center gap-1.5 rounded-full bg-[#111A21] px-4 py-2 text-xs font-bold text-white shadow-2xs hover:bg-[#18222B] transition min-h-[38px]"
                          >
                            <Camera className="h-3.5 w-3.5 text-[#00D09C]" />
                            {t.evaluate.takePhotoBtn}
                          </button>
                          <span className="inline-flex items-center gap-1.5 rounded-xl bg-white border border-slate-200 px-4 py-2 text-xs font-bold text-teal-700 shadow-2xs min-h-[38px]">
                            <ImagePlus className="h-3.5 w-3.5" />
                            {t.evaluate.addPhotoBtn}
                          </span>
                        </div>
                      </div>

                      <GoogleDriveLinkInput
                        disabled={evaluating}
                        onImageLoaded={async (file) => {
                          await handleImageFiles([file]);
                          onNotify(t.toasts.driveImageLoaded, 'success');
                        }}
                        t={t}
                        compact
                      />

                      {/* Uploaded Word (.docx) Document Card with Collapsible Extracted Text Preview */}
                      {individualDocx && (
                        <div className="panel-slide-down rounded-2xl border border-blue-200 bg-gradient-to-br from-blue-50/70 via-white to-indigo-50/40 p-4 shadow-2xs space-y-3">
                          <div className="flex flex-wrap items-start justify-between gap-3">
                            <div className="flex items-start gap-3 min-w-0 flex-1">
                              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-blue-600 text-white shadow-xs">
                                <FileText className="h-5 w-5" />
                              </div>
                              <div className="min-w-0 flex-1 space-y-1">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="rounded-md bg-blue-100 px-2 py-0.5 font-mono text-[10px] font-extrabold text-blue-800">
                                    WORD (.docx)
                                  </span>
                                  <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-600">
                                    {t.evaluate.wordCount(individualDocx.wordCount)}
                                  </span>
                                  {individualDocx.matchedStudentName && (
                                    <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                                      ✓ {t.evaluate.docxAutoLinked(individualDocx.matchedStudentName)}
                                    </span>
                                  )}
                                </div>
                                <p
                                  className="truncate text-sm font-extrabold text-slate-900"
                                  title={individualDocx.fileName}
                                >
                                  {individualDocx.fileName}
                                </p>
                              </div>
                            </div>

                            <div className="flex items-center gap-2 shrink-0">
                              <button
                                type="button"
                                onClick={() => setDocxPreviewOpen((v) => !v)}
                                className="inline-flex items-center gap-1.5 rounded-xl border border-blue-200 bg-white px-3 py-1.5 text-xs font-bold text-blue-700 hover:bg-blue-50 transition"
                              >
                                <span>
                                  {docxPreviewOpen
                                    ? t.evaluate.docxHidePreview
                                    : t.evaluate.docxShowPreview}
                                </span>
                                {docxPreviewOpen ? (
                                  <ChevronUp className="h-3.5 w-3.5" />
                                ) : (
                                  <ChevronDown className="h-3.5 w-3.5" />
                                )}
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setIndividualDocx(null);
                                  setDocxPreviewOpen(false);
                                }}
                                aria-label="Remove Word document"
                                className="rounded-xl border border-slate-200 bg-white p-1.5 text-slate-500 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600 transition"
                              >
                                <X className="h-4 w-4" />
                              </button>
                            </div>
                          </div>

                          {docxPreviewOpen && (
                            <div className="panel-slide-down max-h-60 overflow-y-auto rounded-xl border border-blue-100 bg-white p-3.5 text-xs leading-relaxed text-slate-800 whitespace-pre-wrap">
                              {individualDocx.extractedText}
                            </div>
                          )}
                        </div>
                      )}

                      {/* Image Thumbnails */}
                      {images.length > 0 && (
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                          {images.map((img, idx) => (
                            <div
                              key={img.id}
                              className="group relative overflow-hidden rounded-xl border border-slate-200 bg-slate-100 aspect-[4/3]"
                            >
                              <img
                                src={img.previewUrl}
                                alt={img.fileName}
                                className="h-full w-full object-cover"
                              />
                              <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-slate-900/75 to-transparent px-2.5 py-1.5 flex items-center justify-between gap-1 text-[10px] font-semibold text-white">
                                <span className="truncate">
                                  {idx + 1}. {img.fileName}
                                </span>
                                {img.storageAsset.sizeKb !== undefined && (
                                  <span className="shrink-0 rounded bg-emerald-600/90 px-1.5 py-0.5 font-mono text-[9px] font-bold text-white">
                                    {img.storageAsset.sizeKb} KB
                                  </span>
                                )}
                              </div>
                              <button
                                type="button"
                                onClick={() => handleRemoveImage(img.id)}
                                className="absolute right-1.5 top-1.5 rounded-full bg-slate-900/75 p-1 text-white hover:bg-rose-600 transition"
                              >
                                <X className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          ))}
                        </div>
                      )}

                      {/* Optional extra text note alongside photo */}
                      <input
                        type="text"
                        value={studentText}
                        onChange={(e) => setStudentText(e.target.value)}
                        placeholder={t.evaluate.photoOptionalNote}
                        className="w-full rounded-xl border border-slate-200 bg-slate-50/40 px-3.5 py-2 text-xs text-slate-800 placeholder:text-slate-400 focus:border-teal-500 focus:bg-white focus:outline-none"
                      />
                    </div>
                  )}

                  {/* Missing API Key Warning */}
                  {!hasApiKey && (
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900">
                      <div className="flex items-center gap-2">
                        <AlertCircle className="h-4 w-4 shrink-0 text-amber-600" />
                        <span>{t.evaluate.missingKeyWarning}</span>
                      </div>
                      <button
                        type="button"
                        onClick={onOpenSettings}
                        className="inline-flex items-center gap-1 rounded-lg bg-amber-600 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-amber-700"
                      >
                        <Settings className="h-3.5 w-3.5" />
                        {t.evaluate.configureAi}
                      </button>
                    </div>
                  )}

                  {/* Error Alert */}
                  {evalError && (
                    <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800">
                      <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-rose-600" />
                      <span className="break-words">{evalError}</span>
                    </div>
                  )}

                  {/* Evaluate Action Bar with Reasoning Level Selector */}
                  <div className="flex flex-col gap-3 border-t border-slate-100 pt-4 sm:flex-row sm:items-center sm:justify-between">
                    {/* Reasoning Level Toggle (low / medium) */}
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-bold text-slate-600">
                        {t.evaluate.reasoningLabel}:
                      </span>
                      <div className="inline-flex rounded-xl bg-slate-100 p-1">
                        <button
                          type="button"
                          onClick={() => setReasoningLevel('low')}
                          className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                            reasoningLevel === 'low'
                              ? 'bg-[#111A21] text-[#00D09C] shadow-2xs'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          <Zap className="h-3.5 w-3.5" />
                          Low
                        </button>
                        <button
                          type="button"
                          onClick={() => setReasoningLevel('medium')}
                          className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                            reasoningLevel === 'medium'
                              ? 'bg-[#111A21] text-white shadow-2xs'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          <Brain className="h-3.5 w-3.5" />
                          Medium
                        </button>
                      </div>
                    </div>

                    {/* Action Buttons */}
                    <div className="flex flex-wrap items-center gap-2.5">
                      <button
                        type="button"
                        onClick={handleManualDraft}
                        disabled={evaluating}
                        className="inline-flex items-center gap-1.5 rounded-full border border-[#111A21]/10 bg-white px-4 py-2.5 text-xs font-bold text-[#111A21] hover:bg-[#F2F4F7] transition disabled:opacity-50"
                      >
                        <PenLine className="h-3.5 w-3.5" />
                        {t.evaluate.manualFallbackBtn}
                      </button>

                      <button
                        type="button"
                        onClick={requestIndividualEvaluation}
                        disabled={evaluating}
                        className={`inline-flex items-center gap-2 rounded-full bg-[#00D09C] px-6 py-2.5 text-xs font-extrabold text-[#0B1F1A] shadow-sm shadow-[#00D09C]/30 hover:bg-[#00B588] transition-all duration-300 disabled:cursor-not-allowed disabled:opacity-60 ${
                          step3Done && step5HasWork && !evaluating && !draft
                            ? 'ring-2 ring-[#00D09C]/60 cta-ready-pulse scale-[1.02]'
                            : ''
                        }`}
                      >
                        {evaluating ? (
                          <>
                            <Loader2 className="h-4 w-4 animate-spin" />
                            {t.evaluate.evaluatingBtn}
                          </>
                        ) : executionMode === 'batch' ? (
                          <>
                            <Layers className="h-4 w-4" />
                            {lang === 'eu' ? 'Bidali Batch API-ra' : 'Enviar a Batch API'}
                          </>
                        ) : (
                          <>
                            <Sparkles className="h-4 w-4" />
                            {t.evaluate.evaluateBtn}
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                </>
              )}
            </div>
        )}
        </div>
      )}

      {/* SECTION 3: Teacher Review & Editable Results Panel (Individual mode) */}
      {(!isNonLanguage || subjectEvalMode === 'ai_rubric') &&
        inputMode !== 'photo_batch' &&
        draft &&
        selectedStudent && (
        <EvaluationEditorPanel
          draft={draft}
          rubric={activeRubric}
          student={selectedStudent}
          studentName={selectedStudent.fullName}
          studentEmail={selectedStudent.email}
          asignatura={activeSubject}
          testTitle={activityTitle.trim() || activeRubric.title}
          evalLanguage={evalLang}
          modelUsed={settings.geminiModel}
          reasoningLevel={reasoningLevel}
          hasNextPending={Boolean(nextPendingStudent && nextPendingStudent.id !== selectedStudent.id)}
          isSaved={savedForCurrentStudent}
          onChangeDraft={(next) => {
            setDraft(next);
            setSavedForCurrentStudent(false);
          }}
          onSave={handleSaveToDossier}
          onGoToNextPending={() => {
            if (nextPendingStudent) {
              setSelectedStudentId(nextPendingStudent.id);
              clearWorkForNextStudent();
            }
          }}
          onNotify={onNotify}
          t={t}
        />
      )}

      {/* Missing Reference Context Warning Modal */}
      {pendingEvalConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4">
          <div
            className="fixed inset-0 bg-[#111A21]/70 backdrop-blur-xs"
            onClick={() => setPendingEvalConfirm(null)}
          />
          <div className="relative z-10 w-full max-w-md rounded-3xl border border-[#E5E9EF] bg-white shadow-2xl overflow-hidden">
            <div className="flex items-start gap-3 bg-[#111A21] text-white px-6 py-4">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-amber-400 text-[#111A21]">
                <AlertCircle className="h-5 w-5" />
              </div>
              <div className="flex-1 min-w-0">
                <h3 className="text-base font-extrabold text-white">
                  {t.evaluate.missingContextModal.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setPendingEvalConfirm(null)}
                className="rounded-full p-1 text-slate-300 hover:bg-white/10 hover:text-white transition"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="p-6 space-y-5">
              <p className="text-sm leading-relaxed text-slate-700">
                {t.evaluate.missingContextModal.message}
              </p>

              <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2 border-t border-[#E5E9EF]">
                <button
                  type="button"
                  onClick={() => {
                    setPendingEvalConfirm(null);
                    setContextOpen(true);
                    setTimeout(() => {
                      contextTextareaRef.current?.scrollIntoView({
                        behavior: 'smooth',
                        block: 'center',
                      });
                      contextTextareaRef.current?.focus();
                    }, 120);
                  }}
                  className="rounded-full bg-[#00D09C] px-5 py-2.5 text-xs font-extrabold text-[#0B1F1A] shadow-xs hover:bg-[#00B588] transition"
                >
                  {t.evaluate.missingContextModal.addContextBtn}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const mode = pendingEvalConfirm;
                    setPendingEvalConfirm(null);
                    if (mode === 'individual') {
                      void executeIndividualEvaluation();
                    } else if (mode === 'batch') {
                      void executeBatchPhotosEvaluation();
                    }
                  }}
                  className="rounded-full border border-slate-200 bg-white px-4 py-2.5 text-xs font-bold text-[#111A21] hover:bg-[#F2F4F7] transition"
                >
                  {t.evaluate.missingContextModal.continueAnywayBtn}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
      {/* Full-Screen Continuous Camera Modal (getUserMedia batch exam scanner) */}
      <ContinuousCameraModal
        isOpen={cameraModalTarget !== null}
        title={
          cameraModalTarget === 'reference'
            ? t.evaluate.cameraModal.referencePromptTitle
            : t.evaluate.cameraModal.studentExamsTitle
        }
        qualityMode={settings.imageQualityMode || 'economy'}
        t={t}
        onFinish={handleFinishContinuousCamera}
        onFallbackFilesSelected={handleFallbackCameraFiles}
        onClose={() => setCameraModalTarget(null)}
      />
    </div>
  );
};
