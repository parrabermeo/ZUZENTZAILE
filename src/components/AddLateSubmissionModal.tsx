import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  X,
  UserPlus,
  Camera,
  FileText,
  Sparkles,
  Loader2,
  AlertCircle,
  Save,
  Calendar,
  BookOpen,
  PenTool,
  Image as ImageIcon,
  Images,
  ChevronDown,
  ChevronUp,
  ScanLine,
  ClipboardEdit,
} from 'lucide-react';
import type {
  AiEvaluationDraft,
  AppSettings,
  AxisIndicatorId,
  BatchEvaluationItem,
  EvaluationRecord,
  FailedBatchPhoto,
  Language,
  Rubric,
  StoredImageAsset,
  Student,
} from '../types';
import type { Translations } from '../i18n/translations';
import type { GroupedTestSession } from './TestHistoryModule';
import {
  TEXT_TYPOLOGIES,
  getBaseRubric,
  getInguruneBaseRubric,
  getMathBaseRubric,
} from '../data/defaultRubrics';
import {
  buildAxisScoresFromEvaluation,
  calculateWeightedScore,
  evaluateBatchDocxWithAI,
  evaluateBatchPhotoWithAI,
  evaluateStudentWorkWithAI,
  resolveGeminiApiKey,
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
  optimizeJpegForGemini,
  type OptimizedJpegResult,
} from '../utils/imageOptimizer';
import {
  getSubjectBadgeClasses,
  getSubjectLabel,
  isLanguageSubject,
  skillToModalityEs,
  subjectToLanguage,
} from '../utils/subjects';
import { EvaluationEditorPanel } from './EvaluationEditorPanel';
import { GoogleDriveLinkInput } from './GoogleDriveLinkInput';
import {
  BatchPhotosReviewPanel,
  type BatchPhotoItem,
  type BatchPhotoProgressState,
} from './BatchPhotosReviewPanel';
import {
  GradedExamScanPanel,
  type GradedScanSavePayload,
} from './GradedExamScanPanel';
import {
  ManualGradeEntryPanel,
  type ManualGradeSubmissionItem,
} from './ManualGradeEntryPanel';
import {
  ContinuousCameraModal,
  type CapturedCameraPhoto,
} from './ContinuousCameraModal';

interface AddLateSubmissionModalProps {
  session: GroupedTestSession | null;
  groupStudents: Student[];
  savedRubrics: Rubric[];
  settings: AppSettings;
  lang: Language;
  t: Translations;
  onClose: () => void;
  onSaveEvaluation: (studentId: string, record: EvaluationRecord) => void;
  onSaveBatchEvaluations: (
    entries: Array<{ studentId: string; record: EvaluationRecord }>
  ) => void;
  onOpenSettings: () => void;
  onNotify: (message: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
}

interface LatePhotoPreview extends UploadedImageInput {
  id: string;
  previewUrl: string;
  storageAsset: StoredImageAsset;
}

interface LateDocxPreview extends ParsedDocxResult {
  id: string;
  matchedStudentId?: string | null;
  matchedStudentName?: string;
}

function dataUrlToUploadedImage(asset: StoredImageAsset): UploadedImageInput | null {
  if (!asset.dataUrl) return null;
  const commaIdx = asset.dataUrl.indexOf(',');
  if (commaIdx === -1) return null;
  const header = asset.dataUrl.slice(0, commaIdx);
  const base64Data = asset.dataUrl.slice(commaIdx + 1);
  const mimeMatch = header.match(/data:([^;]+);/);
  return {
    mimeType: mimeMatch?.[1] || 'image/jpeg',
    base64Data,
    fileName: asset.name || 'reference.jpg',
  };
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
    studentImages: [...(prev.studentImages || []), ...(cont.studentImages || [])],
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

export const AddLateSubmissionModal: React.FC<AddLateSubmissionModalProps> = ({
  session,
  groupStudents,
  savedRubrics,
  settings,
  lang,
  t,
  onClose,
  onSaveEvaluation,
  onSaveBatchEvaluations,
  onOpenSettings,
  onNotify,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const batchAbortRef = useRef<AbortController | null>(null);
  const optimizedCacheRef = useRef<Map<string, OptimizedJpegResult>>(new Map());

  const [evalMode, setEvalMode] = useState<'batch' | 'graded_scan' | 'manual' | 'individual'>('batch');
  const [cameraModalTarget, setCameraModalTarget] = useState<'batch' | 'individual' | null>(null);

  useEffect(() => {
    if (!session) return;
    if (session.preferredEvalMode === 'graded_scan' || session.source === 'teacher_graded_scan') {
      setEvalMode('graded_scan');
    } else if (session.preferredEvalMode === 'manual' || session.source === 'manual') {
      setEvalMode('manual');
    } else {
      setEvalMode('batch');
    }
  }, [session?.key, session?.preferredEvalMode, session?.source]);

  // Batch Multi-JPG State
  const [batchPhotos, setBatchPhotos] = useState<BatchPhotoItem[]>([]);
  const [batchProcessing, setBatchProcessing] = useState<boolean>(false);
  const [batchProgress, setBatchProgress] = useState<BatchPhotoProgressState | null>(null);
  const [batchError, setBatchError] = useState<string | null>(null);
  const [failedPhotos, setFailedPhotos] = useState<FailedBatchPhoto[]>([]);
  const [batchItems, setBatchItems] = useState<BatchEvaluationItem[]>([]);

  // Individual Student State
  const [selectedStudentId, setSelectedStudentId] = useState<string>('');
  const [inputMode, setInputMode] = useState<'image' | 'text'>('image');
  const [studentText, setStudentText] = useState<string>('');
  const [photos, setPhotos] = useState<LatePhotoPreview[]>([]);
  const [individualDocx, setIndividualDocx] = useState<LateDocxPreview | null>(null);
  const [docxPreviewOpen, setDocxPreviewOpen] = useState<boolean>(false);
  const [parsingDocx, setParsingDocx] = useState<boolean>(false);
  const [evaluating, setEvaluating] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState<AiEvaluationDraft | null>(null);
  const [transcribedPhotosSig, setTranscribedPhotosSig] = useState<string>('');

  const evaluatedIds = useMemo(
    () => new Set((session?.entries || []).map((e) => e.student.id)),
    [session]
  );

  const missingStudents = useMemo(
    () =>
      groupStudents
        .filter((s) => !evaluatedIds.has(s.id))
        .sort((a, b) => a.fullName.localeCompare(b.fullName, lang === 'eu' ? 'eu' : 'es')),
    [groupStudents, evaluatedIds, lang]
  );

  const alreadyEvaluatedStudents = useMemo(
    () =>
      groupStudents
        .filter((s) => evaluatedIds.has(s.id))
        .sort((a, b) => a.fullName.localeCompare(b.fullName, lang === 'eu' ? 'eu' : 'es')),
    [groupStudents, evaluatedIds, lang]
  );

  if (!session) return null;

  const evalLang = subjectToLanguage(session.asignatura);
  const subjectLabel = getSubjectLabel(session.asignatura, lang);
  const isNonLanguageSession = !isLanguageSubject(session.asignatura);
  const effectiveEvaluatedAxes: AxisIndicatorId[] = (() => {
    if (session.evaluatedAxes && session.evaluatedAxes.length > 0) {
      return session.evaluatedAxes;
    }
    if (session.asignatura === 'ingurune') return ['OJ', 'OJE'];
    if (session.asignatura === 'matematika') {
      if (session.mathAxis === 'ene') return ['ENE'];
      if (session.mathAxis === 'problemak') return ['PE'];
      return ['ZE'];
    }
    return [];
  })();
  const activeReasoningLevel = settings.reasoningLevel || 'low';
  const typologyMeta =
    session.type === 'writing' && session.typology
      ? TEXT_TYPOLOGIES.find((item) => item.id === session.typology)
      : undefined;

  const activeRubric: Rubric = (() => {
    if (session.rubricId) {
      const found = savedRubrics.find((r) => r.id === session.rubricId);
      if (found) return found;
    }
    if (session.asignatura === 'ingurune') {
      return getInguruneBaseRubric(session.inguruneTopicId);
    }
    if (session.asignatura === 'matematika') {
      return getMathBaseRubric(session.mathAxis);
    }
    return getBaseRubric(session.type, evalLang, session.typology || 'narrative');
  })();

  const selectedStudent = groupStudents.find((s) => s.id === selectedStudentId) || null;
  const hasApiKey = Boolean(resolveGeminiApiKey(settings.geminiApiKey));

  const reusedRefImages: UploadedImageInput[] = (session.pruebaImagenes || [])
    .map(dataUrlToUploadedImage)
    .filter((img): img is UploadedImageInput => Boolean(img));

  // ---------- Batch Multi-File (Images + Word .docx) Handlers ----------
  const handleAddBatchPhotos = async (files: FileList | File[]) => {
    const qualityMode = settings.imageQualityMode || 'economy';
    const { hasSupportedFiles, items, errors } = await parseBatchExamFiles(
      files,
      groupStudents,
      'hist-file',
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
      if (target === 'individual') {
        void handlePhotoFiles(files);
      } else {
        setEvalMode('batch');
        void handleAddBatchPhotos(files);
      }
      return;
    }

    if (target === 'individual') {
      const additions: LatePhotoPreview[] = captured.map((photo, idx) => {
        const id = `late-cam-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`;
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
      setTranscribedPhotosSig('');
      setPhotos((prev) => [...prev, ...additions]);
      setError(null);
      onNotify(t.evaluate.cameraModal.addedToast(additions.length), 'success');
      return;
    }

    const batchAdditions: BatchPhotoItem[] = captured.map((photo, idx) => {
      const id = `hist-cam-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`;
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

    setEvalMode('batch');
    setBatchError(null);
    setBatchPhotos((prev) => [...prev, ...batchAdditions]);
    onNotify(t.evaluate.cameraModal.addedToast(batchAdditions.length), 'success');
  };

  const handleFallbackCameraFiles = (files: FileList | File[]) => {
    const target = cameraModalTarget;
    setCameraModalTarget(null);
    if (target === 'individual') {
      void handlePhotoFiles(files);
    } else {
      void handleAddBatchPhotos(files);
    }
  };

  const handleRemoveBatchPhoto = (photoId: string) => {
    setBatchPhotos((prev) => {
      const target = prev.find((p) => p.id === photoId);
      if (target?.previewUrl) URL.revokeObjectURL(target.previewUrl);
      optimizedCacheRef.current.delete(photoId);
      return prev.filter((p) => p.id !== photoId);
    });
    setFailedPhotos((prev) => prev.filter((f) => f.photoId !== photoId));
  };

  const handleMoveBatchPhoto = (index: number, direction: -1 | 1) => {
    setBatchPhotos((prev) => {
      const targetIdx = index + direction;
      if (targetIdx < 0 || targetIdx >= prev.length) return prev;
      const copy = [...prev];
      const [moved] = copy.splice(index, 1);
      copy.splice(targetIdx, 0, moved);
      return copy;
    });
  };

  const handleClearBatchPhotos = () => {
    batchPhotos.forEach((p) => {
      if (p.previewUrl) URL.revokeObjectURL(p.previewUrl);
    });
    optimizedCacheRef.current.clear();
    setBatchPhotos([]);
    setBatchItems([]);
    setFailedPhotos([]);
    setBatchError(null);
    setBatchProgress(null);
  };

  const runBatchPhotos = async (
    entriesToRun: Array<{ photo: BatchPhotoItem; photoNumber: number }>,
    totalPhotosCount: number,
    isSelectiveRetry: boolean
  ) => {
    const abortController = new AbortController();
    batchAbortRef.current = abortController;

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
        activeModelName: settings.geminiModel,
      });

      try {
        let returnedItems: BatchEvaluationItem[] = [];

        if (photo.kind === 'docx') {
          const extractedText =
            photo.extractedText || (await extractTextFromDocx(photo.file)).extractedText;
          const filenameMatch = matchStudentByDocxFileName(photo.name, groupStudents);
          const preMatchedStudent =
            (photo.preMatchedStudentId
              ? groupStudents.find((s) => s.id === photo.preMatchedStudentId)
              : null) ||
            filenameMatch?.student ||
            null;

          returnedItems = await evaluateBatchDocxWithAI({
            userApiKey: settings.geminiApiKey,
            model: settings.geminiModel,
            reasoningLevel: activeReasoningLevel,
            itemNumber: photoNumber,
            totalItems: totalPhotosCount,
            fileName: photo.name,
            extractedText,
            preMatchedStudent,
            preMatchConfidence: filenameMatch?.confidence,
            evalLanguage: evalLang,
            skill: session.type,
            typologyLabel: typologyMeta ? typologyMeta.title[evalLang] : undefined,
            activityTitle: session.title,
            deliveryDate: session.date,
            exerciseContext: session.context,
            referenceImages: reusedRefImages.length > 0 ? reusedRefImages : undefined,
            rubric: activeRubric,
            roster: groupStudents,
            signal: abortController.signal,
            onAttemptStatus: ({ attempt, model }) => {
              setBatchProgress((prev) =>
                prev
                  ? { ...prev, activeAttempt: attempt, activeModelName: model }
                  : {
                      currentPhoto: photoNumber,
                      totalPhotos: totalPhotosCount,
                      percent: Math.max(4, Math.round((i / entriesToRun.length) * 100)),
                      detectedSoFar: detectedCount,
                      activeAttempt: attempt,
                      activeModelName: model,
                    }
              );
            },
          });
        } else {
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

          const rawReturned = await evaluateBatchPhotoWithAI({
            userApiKey: settings.geminiApiKey,
            model: settings.geminiModel,
            reasoningLevel: activeReasoningLevel,
            photoNumber,
            totalPhotos: totalPhotosCount,
            base64Data: optimized.base64Data,
            mimeType: 'image/jpeg',
            previousStudentHint: lastDetectedStudentName,
            evalLanguage: evalLang,
            skill: session.type,
            typologyLabel: typologyMeta ? typologyMeta.title[evalLang] : undefined,
            activityTitle: session.title,
            deliveryDate: session.date,
            exerciseContext: session.context,
            referenceImages: reusedRefImages.length > 0 ? reusedRefImages : undefined,
            rubric: activeRubric,
            roster: groupStudents,
            signal: abortController.signal,
            onAttemptStatus: ({ attempt, model }) => {
              setBatchProgress((prev) =>
                prev
                  ? { ...prev, activeAttempt: attempt, activeModelName: model }
                  : {
                      currentPhoto: photoNumber,
                      totalPhotos: totalPhotosCount,
                      percent: Math.max(4, Math.round((i / entriesToRun.length) * 100)),
                      detectedSoFar: detectedCount,
                      activeAttempt: attempt,
                      activeModelName: model,
                    }
              );
            },
          });

          returnedItems = rawReturned.map((item) => ({
            ...item,
            studentImages: [studentThumbAsset],
          }));
        }

        if (isSelectiveRetry) {
          recoveredCount += 1;
          setFailedPhotos((prev) => prev.filter((f) => f.photoId !== photo.id));
        }

        if (returnedItems.length > 0) {
          setBatchItems((prev) => {
            const next = [...prev];
            for (const item of returnedItems) {
              if (item.isContinuation && next.length > 0) {
                const targetIdx = isSelectiveRetry
                  ? next.reduce(
                      (best, cur, idx) =>
                        getFirstPageNumber(cur.pages) < photoNumber ? idx : best,
                      -1
                    )
                  : next.length - 1;
                if (targetIdx >= 0) {
                  next[targetIdx] = mergeContinuationIntoPrevious(next[targetIdx], item);
                  continue;
                }
              }
              next.push(item);
            }
            next.sort((a, b) => getFirstPageNumber(a.pages) - getFirstPageNumber(b.pages));
            return next;
          });

          const lastItem = returnedItems[returnedItems.length - 1];
          if (photo.kind === 'docx') {
            lastDetectedStudentName = undefined;
            detectedCount += returnedItems.length;
          } else if (!lastItem.isContinuation) {
            const matchedRosterStudent = lastItem.matchedStudentId
              ? groupStudents.find((s) => s.id === lastItem.matchedStudentId)
              : undefined;
            lastDetectedStudentName =
              matchedRosterStudent?.fullName || lastItem.detectedName || lastDetectedStudentName;
            detectedCount += returnedItems.filter((it) => !it.isContinuation).length;
          }
        }
      } catch (err) {
        if (err instanceof Error && err.message === 'CANCELLED') {
          onNotify(t.evaluate.batchPhotos.cancelledNotice, 'info');
          break;
        }
        const errMsg = err instanceof Error ? err.message : String(err);
        nextFailures.push({
          photoId: photo.id,
          photoNumber,
          fileName: photo.name,
          error: errMsg,
        });
        setFailedPhotos((prev) => {
          const filtered = prev.filter((f) => f.photoId !== photo.id);
          return [...filtered, { photoId: photo.id, photoNumber, fileName: photo.name, error: errMsg }].sort(
            (a, b) => a.photoNumber - b.photoNumber
          );
        });
      }

      setBatchProgress({
        currentPhoto: photoNumber,
        totalPhotos: totalPhotosCount,
        percent: Math.round(((i + 1) / entriesToRun.length) * 100),
        detectedSoFar: detectedCount,
      });
    }

    if (!abortController.signal.aborted) {
      if (isSelectiveRetry && recoveredCount > 0) {
        onNotify(t.evaluate.batchPhotos.retrySuccessNotice(recoveredCount), 'success');
      } else if (!isSelectiveRetry && detectedCount === 0 && nextFailures.length === 0) {
        setBatchError(t.evaluate.batchPhotos.emptyBatchError);
      } else if (!isSelectiveRetry && detectedCount > 0) {
        onNotify(t.evaluate.batchPhotos.detectedLiveCount(detectedCount), 'success');
      }
    }
  };

  const handleProcessBatchPhotos = async () => {
    if (batchPhotos.length === 0 || groupStudents.length === 0) return;
    if (!hasApiKey) {
      setBatchError(t.evaluate.missingKeyWarning);
      return;
    }

    setBatchProcessing(true);
    setBatchError(null);
    setFailedPhotos([]);
    setBatchItems([]);

    try {
      const entries = batchPhotos.map((photo, idx) => ({ photo, photoNumber: idx + 1 }));
      await runBatchPhotos(entries, batchPhotos.length, false);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setBatchError(msg);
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
      const entriesToRetry = failedPhotos
        .map((fp) => {
          const idx = batchPhotos.findIndex((p) => p.id === fp.photoId);
          return idx >= 0 ? { photo: batchPhotos[idx], photoNumber: idx + 1 } : null;
        })
        .filter((e): e is { photo: BatchPhotoItem; photoNumber: number } => Boolean(e));
      await runBatchPhotos(entriesToRetry, batchPhotos.length, true);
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
    setBatchItems((prev) => prev.map((it) => (it.batchItemId === batchItemId ? updater(it) : it)));
  };

  const handleSaveAllBatchValidated = () => {
    const selectedByStudent = new Map<string, number>();
    for (const item of batchItems) {
      if (item.selected && item.matchedStudentId) {
        selectedByStudent.set(
          item.matchedStudentId,
          (selectedByStudent.get(item.matchedStudentId) || 0) + 1
        );
      }
    }

    const readyItems = batchItems.filter(
      (item) =>
        item.selected &&
        item.matchedStudentId &&
        (selectedByStudent.get(item.matchedStudentId) || 0) === 1
    );
    if (readyItems.length === 0) return;

    const now = new Date().toISOString();
    const entries = readyItems.map((item, idx) => {
      const studentId = item.matchedStudentId!;
      const criteriaScores: Record<string, number> = {};
      for (const c of item.draft.criteria) {
        criteriaScores[c.criterionId] = c.level;
      }
      const recordId =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? `eval-${crypto.randomUUID()}`
          : `eval-${Date.now()}-${idx}`;

      const computedAxisScores = buildAxisScoresFromEvaluation(
        session.asignatura,
        effectiveEvaluatedAxes.length > 0 ? effectiveEvaluatedAxes : undefined,
        item.draft.criteria,
        item.draft.finalScore
      );

      const record: EvaluationRecord = {
        id: recordId,
        studentId,
        groupId: session.groupId,
        date: session.date,
        asignatura: session.asignatura,
        modalidad: skillToModalityEs(session.type),
        type: session.type,
        typology: session.type === 'writing' ? session.typology : undefined,
        inguruneTopicId: session.inguruneTopicId,
        inguruneTopicTitle: session.inguruneTopicTitle,
        mathAxis: session.mathAxis,
        ...(effectiveEvaluatedAxes.length > 0 ? { evaluatedAxes: effectiveEvaluatedAxes } : {}),
        ...(computedAxisScores ? { axisScores: computedAxisScores } : {}),
        mathTopicId: session.mathTopicId,
        mathTopicTitle: session.mathTopicTitle,
        source: 'ai_rubric',
        rubricId: activeRubric.id,
        rubricTitle: activeRubric.title,
        language: evalLang,
        title: session.title,
        context: session.context,
        pruebaImagenes: session.pruebaImagenes,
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
        reasoningLevel: activeReasoningLevel,
        createdAt: now,
      };
      return { studentId, record };
    });

    onSaveBatchEvaluations(entries);
    handleClearBatchPhotos();
    onClose();
  };

  // ---------- Teacher-Graded Scan (Late Photo Upload) & Manual Grade Handlers ----------
  const handleSaveLateGradedScans = (items: GradedScanSavePayload[]): boolean => {
    if (items.length === 0) return false;
    const now = new Date().toISOString();

    const entries = items.map((item, idx) => {
      const recordId =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? `eval-${crypto.randomUUID()}`
          : `eval-gscan-${Date.now()}-${idx}`;
      const scannedAxisScores = buildAxisScoresFromEvaluation(
        session.asignatura,
        effectiveEvaluatedAxes.length > 0 ? effectiveEvaluatedAxes : undefined,
        [],
        item.score
      );

      const record: EvaluationRecord = {
        id: recordId,
        studentId: item.studentId,
        groupId: session.groupId,
        date: session.date,
        asignatura: session.asignatura,
        modalidad: skillToModalityEs(session.type),
        type: session.type,
        typology: session.type === 'writing' ? session.typology : undefined,
        inguruneTopicId: session.inguruneTopicId,
        inguruneTopicTitle: session.inguruneTopicTitle,
        mathAxis: session.mathAxis,
        ...(effectiveEvaluatedAxes.length > 0 ? { evaluatedAxes: effectiveEvaluatedAxes } : {}),
        ...(scannedAxisScores ? { axisScores: scannedAxisScores } : {}),
        mathTopicId: session.mathTopicId,
        mathTopicTitle: session.mathTopicTitle,
        source: 'teacher_graded_scan',
        teacherNote: item.note || undefined,
        rubricId: activeRubric.id,
        rubricTitle: activeRubric.title,
        language: evalLang,
        title: session.title,
        context: session.context,
        pruebaImagenes: session.pruebaImagenes,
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
        actualModelUsed: item.modelUsed || settings.geminiModel,
        createdAt: now,
      };
      return { studentId: item.studentId, record };
    });

    onSaveBatchEvaluations(entries);
    onNotify(t.subjects.evalModes.manualSavedToast(entries.length), 'success');
    onClose();
    return true;
  };

  const handleSaveLateManualGrades = (items: ManualGradeSubmissionItem[]): boolean => {
    if (items.length === 0) return false;
    const now = new Date().toISOString();

    const entries = items.map((item, idx) => {
      const recordId =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? `eval-${crypto.randomUUID()}`
          : `eval-manual-${Date.now()}-${idx}`;
      const manualAxisScores =
        item.axisScores ||
        buildAxisScoresFromEvaluation(
          session.asignatura,
          effectiveEvaluatedAxes.length > 0 ? effectiveEvaluatedAxes : undefined,
          [],
          item.score
        );

      const record: EvaluationRecord = {
        id: recordId,
        studentId: item.studentId,
        groupId: session.groupId,
        date: session.date,
        asignatura: session.asignatura,
        modalidad: skillToModalityEs(session.type),
        type: session.type,
        typology: session.type === 'writing' ? session.typology : undefined,
        inguruneTopicId: session.inguruneTopicId,
        inguruneTopicTitle: session.inguruneTopicTitle,
        mathAxis: session.mathAxis,
        ...(effectiveEvaluatedAxes.length > 0 ? { evaluatedAxes: effectiveEvaluatedAxes } : {}),
        ...(manualAxisScores ? { axisScores: manualAxisScores } : {}),
        mathTopicId: session.mathTopicId,
        mathTopicTitle: session.mathTopicTitle,
        source: 'manual',
        teacherNote: item.note || undefined,
        rubricId: activeRubric.id,
        rubricTitle: activeRubric.title,
        language: evalLang,
        title: session.title,
        context: session.context,
        pruebaImagenes: session.pruebaImagenes,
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
    onNotify(t.subjects.evalModes.manualSavedToast(entries.length), 'success');
    onClose();
    return true;
  };

  // ---------- Individual Student Handlers (Images + Word .docx) ----------
  const handlePhotoFiles = async (fileList: FileList | File[] | null) => {
    if (!fileList || fileList.length === 0) return;
    const incoming = Array.from(fileList).filter((f) => isSupportedExamFile(f));

    if (incoming.length === 0) {
      setError(t.evaluate.batchPhotos.onlyJpgError);
      onNotify(t.evaluate.batchPhotos.onlyJpgError, 'warning');
      return;
    }

    const docxFile = incoming.find((f) => isDocxFile(f));
    if (docxFile) {
      setParsingDocx(true);
      setError(null);
      try {
        const parsed = await extractTextFromDocx(docxFile);
        const match = matchStudentByDocxFileName(docxFile.name, groupStudents);
        photos.forEach((p) => URL.revokeObjectURL(p.previewUrl));
        setPhotos([]);
        setIndividualDocx({
          ...parsed,
          id: `late-docx-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          matchedStudentId: match?.student.id || null,
          matchedStudentName: match?.student.fullName,
        });
        setDocxPreviewOpen(false);
        setDraft(null);
        if (match?.student) {
          setSelectedStudentId(match.student.id);
        }
        onNotify(t.evaluate.docxLoadedToast(parsed.fileName, parsed.wordCount), 'success');
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        setError(msg);
        onNotify(msg, 'error');
      } finally {
        setParsingDocx(false);
      }
      return;
    }

    const additions: LatePhotoPreview[] = [];
    const qualityMode = settings.imageQualityMode || 'economy';

    for (const file of incoming) {
      if (!isSupportedImageFile(file)) continue;
      const opt = await optimizeJpegForGemini(file, {
        qualityMode,
        quality: 0.75,
        enhanceDocument: true,
      });
      const id = `late-img-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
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
      setTranscribedPhotosSig('');
      setPhotos((prev) => [...prev, ...additions]);
      setError(null);
    }
  };

  const handleRemovePhoto = (id: string) => {
    setPhotos((prev) => {
      const target = prev.find((p) => p.id === id);
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((p) => p.id !== id);
    });
  };

  const handleEvaluateIndividual = async () => {
    setError(null);
    if (!selectedStudent) {
      setError(t.evaluate.needStudentWarning);
      return;
    }

    const hasContent =
      (inputMode === 'image' && (photos.length > 0 || individualDocx !== null)) ||
      (inputMode === 'text' && studentText.trim().length > 0);

    if (!hasContent) {
      setError(t.evaluate.needInputWarning);
      return;
    }

    if (!hasApiKey) {
      setError(t.evaluate.missingKeyWarning);
      return;
    }

    setEvaluating(true);
    try {
      const pendingCourse =
        session.asignatura === 'euskera'
          ? selectedStudent.pendingSubjects?.euskera ?? null
          : selectedStudent.pendingSubjects?.lengua ?? null;

      const isUsingDocx = inputMode === 'image' && individualDocx !== null;
      const currentPhotosSig = photos.map((p) => p.id).join('|');
      const existingTranscription =
        !isUsingDocx &&
        inputMode === 'image' &&
        photos.length > 0 &&
        transcribedPhotosSig === currentPhotosSig &&
        draft?.transcription?.trim()
          ? draft.transcription.trim()
          : '';
      const isReusingTranscription = Boolean(existingTranscription);

      if (isReusingTranscription) {
        onNotify(t.evaluate.reusedTranscriptionNotice, 'info');
      }

      const result = await evaluateStudentWorkWithAI({
        userApiKey: settings.geminiApiKey,
        model: settings.geminiModel,
        reasoningLevel: activeReasoningLevel,
        evalLanguage: evalLang,
        skill: session.type,
        typologyLabel: typologyMeta ? typologyMeta.title[evalLang] : undefined,
        activityTitle: session.title,
        deliveryDate: session.date,
        exerciseContext: session.context,
        referenceImages: reusedRefImages.length > 0 ? reusedRefImages : undefined,
        rubric: activeRubric,
        studentName: selectedStudent.fullName,
        studentTags: selectedStudent.tags,
        pendingCourse,
        studentText: isUsingDocx
          ? individualDocx.extractedText
          : isReusingTranscription
            ? existingTranscription
            : studentText.trim(),
        images:
          !isUsingDocx && !isReusingTranscription && inputMode === 'image' ? photos : undefined,
        isDigitalDocx: isUsingDocx,
        reusedTranscription: isReusingTranscription,
        sourceFileName: isUsingDocx ? individualDocx.fileName : undefined,
      });

      setDraft(result);
      if (!isUsingDocx && inputMode === 'image' && photos.length > 0 && result.transcription.trim()) {
        setTranscribedPhotosSig(currentPhotosSig);
      }
      onNotify(t.toasts.evaluationDone, 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setError(msg);
    } finally {
      setEvaluating(false);
    }
  };

  const handleSaveIndividual = () => {
    if (!selectedStudent || !draft) return;

    const criteriaScores: Record<string, number> = {};
    for (const c of draft.criteria) {
      criteriaScores[c.criterionId] = c.level;
    }

    const recordId =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? `eval-${crypto.randomUUID()}`
        : `eval-${Date.now()}`;

    const isDocxSubmission = inputMode === 'image' && individualDocx !== null;
    const computedAxisScores = buildAxisScoresFromEvaluation(
      session.asignatura,
      effectiveEvaluatedAxes.length > 0 ? effectiveEvaluatedAxes : undefined,
      draft.criteria,
      draft.finalScore
    );

    const record: EvaluationRecord = {
      id: recordId,
      studentId: selectedStudent.id,
      groupId: session.groupId,
      date: session.date,
      asignatura: session.asignatura,
      modalidad: skillToModalityEs(session.type),
      type: session.type,
      typology: session.type === 'writing' ? session.typology : undefined,
      inguruneTopicId: session.inguruneTopicId,
      inguruneTopicTitle: session.inguruneTopicTitle,
      mathAxis: session.mathAxis,
      ...(effectiveEvaluatedAxes.length > 0 ? { evaluatedAxes: effectiveEvaluatedAxes } : {}),
      ...(computedAxisScores ? { axisScores: computedAxisScores } : {}),
      mathTopicId: session.mathTopicId,
      mathTopicTitle: session.mathTopicTitle,
      source: 'ai_rubric',
      rubricId: activeRubric.id,
      rubricTitle: activeRubric.title,
      language: evalLang,
      title: session.title,
      context: session.context,
      pruebaImagenes: session.pruebaImagenes,
      studentImages:
        !isDocxSubmission && inputMode === 'image' && photos.length > 0
          ? photos.map((p) => p.storageAsset)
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
      reasoningLevel: activeReasoningLevel,
      createdAt: new Date().toISOString(),
    };

    onSaveEvaluation(selectedStudent.id, record);
    photos.forEach((p) => URL.revokeObjectURL(p.previewUrl));
    onClose();
  };

  const hasReusedReference = Boolean(
    session.context?.trim() || (session.pruebaImagenes && session.pruebaImagenes.length > 0)
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4">
      <div
        className="fixed inset-0 bg-[#111A21]/70 backdrop-blur-xs"
        onClick={() => {
          if (!batchProcessing && !evaluating) onClose();
        }}
      />
      <div className="relative z-10 w-full max-w-5xl max-h-[92vh] overflow-y-auto rounded-3xl border border-[#E5E9EF] bg-white shadow-2xl">
        {/* Header */}
        <div className="sticky top-0 z-20 flex items-start justify-between gap-3 bg-[#111A21] text-white px-5 py-4">
          <div className="flex items-start gap-3 min-w-0">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#00D09C] text-[#0B1F1A]">
              <Sparkles className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-base font-extrabold text-white truncate">
                {t.history.lateModal.title}
              </h3>
              <p className="text-xs text-slate-300 mt-0.5">{t.history.lateModal.subtitle}</p>
            </div>
          </div>
          <button
            type="button"
            disabled={batchProcessing || evaluating}
            onClick={onClose}
            className="rounded-full p-1.5 text-slate-300 hover:bg-white/10 hover:text-white disabled:opacity-40 transition"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="p-5 space-y-5">
          {/* Top Reused Test Summary Card (Title, Subject, Date, Rubric, Reference Prompt Thumbnail) */}
          <div className="rounded-2xl bg-[#F2F4F7] p-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border border-[#E5E9EF]">
            <div className="min-w-0 flex-1 space-y-1.5">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[11px] font-extrabold ${getSubjectBadgeClasses(
                    session.asignatura
                  )}`}
                >
                  {subjectLabel}
                </span>
                <span className="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-0.5 font-bold text-[#111A21] tabular-nums shadow-2xs">
                  <Calendar className="h-3 w-3 text-[#00A87E]" />
                  {session.date}
                </span>
                <span className="rounded-full bg-[#111A21] px-2.5 py-0.5 text-[11px] font-bold text-white">
                  {session.groupName}
                </span>
                <span className="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-0.5 text-[11px] font-bold text-[#111A21] shadow-2xs">
                  {session.type === 'reading' ? (
                    <BookOpen className="h-3 w-3 text-[#111A21]" />
                  ) : (
                    <PenTool className="h-3 w-3 text-[#00A87E]" />
                  )}
                  {session.type === 'reading'
                    ? t.rubrics.readingCardTitle
                    : `${t.rubrics.writingCardTitle}${
                        typologyMeta ? ` · ${typologyMeta.title[lang]}` : ''
                      }`}
                </span>
                {hasReusedReference && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-[#00D09C]/15 px-2.5 py-0.5 text-[10px] font-extrabold text-[#008663]">
                    <ImageIcon className="h-3 w-3" />
                    {t.history.lateModal.reusedRefBadge}
                  </span>
                )}
              </div>
              <p className="text-sm font-extrabold text-[#111A21]">{session.title}</p>
              <p className="text-[11px] text-slate-600 tabular-nums">
                {activeRubric.title} ·{' '}
                {activeRubric.criteria.map((c) => `${c.code} (${c.weight}pt)`).join(' · ')}
              </p>
            </div>

            {session.pruebaImagenes && session.pruebaImagenes.length > 0 && (
              <div className="flex items-center gap-1.5 shrink-0">
                {session.pruebaImagenes.slice(0, 3).map((img, idx) => (
                  <div
                    key={img.id}
                    className="relative h-14 w-14 overflow-hidden rounded-xl border border-[#E5E9EF] bg-white shadow-2xs"
                    title={img.name}
                  >
                    <img src={img.dataUrl} alt={img.name} className="h-full w-full object-cover" />
                    <span className="absolute left-1 top-1 rounded-full bg-[#111A21]/85 px-1.5 text-[9px] font-bold text-white tabular-nums">
                      #{idx + 1}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Evaluation Mode Tabs: AI Batch, Teacher-Graded Scan, Manual Grades, and Individual */}
          <div className="flex flex-wrap items-center gap-2 border-b border-[#E5E9EF] pb-3.5">
            <button
              type="button"
              disabled={batchProcessing || evaluating}
              onClick={() => setEvalMode('batch')}
              className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-extrabold transition ${
                evalMode === 'batch'
                  ? 'bg-[#111A21] text-white shadow-sm'
                  : 'bg-[#F2F4F7] text-slate-700 hover:bg-slate-200/70'
              }`}
            >
              <Images className={`h-4 w-4 ${evalMode === 'batch' ? 'text-[#00D09C]' : 'text-slate-500'}`} />
              {t.history.lateModal.batchTab}
            </button>
            <button
              type="button"
              disabled={batchProcessing || evaluating}
              onClick={() => setEvalMode('graded_scan')}
              className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-extrabold transition ${
                evalMode === 'graded_scan'
                  ? 'bg-[#111A21] text-white shadow-sm'
                  : 'bg-[#F2F4F7] text-slate-700 hover:bg-slate-200/70'
              }`}
            >
              <ScanLine className={`h-4 w-4 ${evalMode === 'graded_scan' ? 'text-[#00D09C]' : 'text-slate-500'}`} />
              {t.subjects.evalModes.gradedScanTitle}
            </button>
            {isNonLanguageSession && (
              <button
                type="button"
                disabled={batchProcessing || evaluating}
                onClick={() => setEvalMode('manual')}
                className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-extrabold transition ${
                  evalMode === 'manual'
                    ? 'bg-[#111A21] text-white shadow-sm'
                    : 'bg-[#F2F4F7] text-slate-700 hover:bg-slate-200/70'
                }`}
              >
                <ClipboardEdit className={`h-4 w-4 ${evalMode === 'manual' ? 'text-[#00D09C]' : 'text-slate-500'}`} />
                {t.subjects.evalModes.manualTitle}
              </button>
            )}
            <button
              type="button"
              disabled={batchProcessing || evaluating}
              onClick={() => setEvalMode('individual')}
              className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-extrabold transition ${
                evalMode === 'individual'
                  ? 'bg-[#111A21] text-white shadow-sm'
                  : 'bg-[#F2F4F7] text-slate-700 hover:bg-slate-200/70'
              }`}
            >
              <UserPlus className={`h-4 w-4 ${evalMode === 'individual' ? 'text-[#00D09C]' : 'text-slate-500'}`} />
              {t.history.lateModal.individualTab}
            </button>
          </div>

          {evalMode === 'batch' ? (
            <BatchPhotosReviewPanel
              groupStudents={groupStudents}
              activeRubric={activeRubric}
              activeModelId={settings.geminiModel}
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
              onProcessPhotos={handleProcessBatchPhotos}
              onRetryFailedPhotos={handleRetryFailedPhotos}
              onCancelProcessing={() => batchAbortRef.current?.abort()}
              onUpdateBatchItem={handleUpdateBatchItem}
              onSaveAllValidated={handleSaveAllBatchValidated}
              onOpenSettings={onOpenSettings}
              onOpenContinuousCamera={() => setCameraModalTarget('batch')}
              highlightUpload={batchPhotos.length === 0}
              highlightEvaluate={batchPhotos.length > 0 && !batchProcessing && batchItems.length === 0}
              testTitle={session.title}
              onNotify={onNotify}
              t={t}
            />
          ) : evalMode === 'graded_scan' ? (
            <GradedExamScanPanel
              groupStudents={groupStudents}
              userApiKey={settings.geminiApiKey}
              hasApiKey={hasApiKey}
              qualityMode={settings.imageQualityMode || 'economy'}
              evalLanguage={evalLang}
              lang={lang}
              t={t}
              onOpenSettings={onOpenSettings}
              onSaveScannedGrades={handleSaveLateGradedScans}
              onNotify={onNotify}
            />
          ) : evalMode === 'manual' ? (
            <ManualGradeEntryPanel
              groupStudents={groupStudents}
              evaluatedAxes={effectiveEvaluatedAxes}
              lang={lang}
              t={t}
              onSaveManualGrades={handleSaveLateManualGrades}
            />
          ) : (
            <div className="space-y-4">
              {/* 1. Select Missing Student */}
              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-[#111A21]">
                  {t.history.lateModal.selectStudentLabel}
                </label>
                <select
                  value={selectedStudentId}
                  onChange={(e) => {
                    setSelectedStudentId(e.target.value);
                    setDraft(null);
                    setError(null);
                  }}
                  className="w-full rounded-2xl border border-[#E5E9EF] bg-[#F2F4F7] px-4 py-2.5 text-xs font-bold text-[#111A21] focus:border-[#00D09C] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#00D09C]/25"
                >
                  <option value="">{t.history.lateModal.selectStudentPlaceholder}</option>
                  {missingStudents.length > 0 && (
                    <optgroup label={t.history.lateModal.missingStudentsGroup}>
                      {missingStudents.map((st) => (
                        <option key={st.id} value={st.id}>
                          {st.fullName} ({st.code})
                        </option>
                      ))}
                    </optgroup>
                  )}
                  {alreadyEvaluatedStudents.length > 0 && (
                    <optgroup label={t.history.lateModal.alreadyEvaluatedGroup}>
                      {alreadyEvaluatedStudents.map((st) => (
                        <option key={st.id} value={st.id}>
                          {st.fullName} ({st.code}) — ✓
                        </option>
                      ))}
                    </optgroup>
                  )}
                </select>
                {missingStudents.length === 0 && (
                  <p className="text-[11px] text-amber-700 font-medium">{t.history.lateModal.allEvaluatedHint}</p>
                )}
              </div>

              {/* 2. Upload Photo (.jpg) OR Paste Text */}
              <div className="space-y-3">
                <div className="inline-flex rounded-full bg-[#F2F4F7] p-1 gap-1">
                  <button
                    type="button"
                    onClick={() => setInputMode('image')}
                    className={`inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-bold transition ${
                      inputMode === 'image'
                        ? 'bg-[#111A21] text-white shadow-2xs'
                        : 'text-slate-600 hover:text-[#111A21]'
                    }`}
                  >
                    <Camera className={`h-3.5 w-3.5 ${inputMode === 'image' ? 'text-[#00D09C]' : ''}`} />
                    {t.history.lateModal.uploadPhotoTab}
                  </button>
                  <button
                    type="button"
                    onClick={() => setInputMode('text')}
                    className={`inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-bold transition ${
                      inputMode === 'text'
                        ? 'bg-[#111A21] text-white shadow-2xs'
                        : 'text-slate-600 hover:text-[#111A21]'
                    }`}
                  >
                    <FileText className={`h-3.5 w-3.5 ${inputMode === 'text' ? 'text-[#00D09C]' : ''}`} />
                    {t.history.lateModal.pasteTextTab}
                  </button>
                </div>

                {inputMode === 'image' ? (
                  <div className="space-y-3">
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept={STUDENT_UPLOAD_ACCEPT}
                      multiple
                      onChange={(e) => {
                        void handlePhotoFiles(e.target.files);
                        e.target.value = '';
                      }}
                      className="hidden"
                    />
                    <div
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={(e) => {
                        e.preventDefault();
                        void handlePhotoFiles(e.dataTransfer.files);
                      }}
                      onClick={() => fileInputRef.current?.click()}
                      className="cursor-pointer rounded-2xl border-2 border-dashed border-slate-300 bg-[#F2F4F7]/80 px-4 py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 hover:border-[#00D09C] hover:bg-[#00D09C]/8 transition"
                    >
                      <div className="flex items-center gap-3">
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#111A21] text-[#00D09C]">
                          {parsingDocx ? (
                            <Loader2 className="h-5 w-5 animate-spin" />
                          ) : (
                            <Camera className="h-5 w-5" />
                          )}
                        </div>
                        <div>
                          <p className="text-xs font-extrabold text-[#111A21]">
                            {t.evaluate.photoDropTitle}
                          </p>
                          <p className="text-[11px] text-slate-500">{t.evaluate.addPhotoBtn}</p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setCameraModalTarget('individual');
                        }}
                        className="inline-flex items-center justify-center gap-1.5 rounded-full bg-[#00D09C] px-4 py-2 text-xs font-extrabold text-[#0B1F1A] shadow-2xs hover:bg-[#00B588] transition min-h-[38px] shrink-0"
                      >
                        <Camera className="h-3.5 w-3.5" />
                        {t.evaluate.takePhotoBtn}
                      </button>
                    </div>

                    <GoogleDriveLinkInput
                      disabled={evaluating}
                      onImageLoaded={(file) => handlePhotoFiles([file])}
                      t={t}
                      compact
                    />

                    {individualDocx && (
                      <div className="rounded-2xl bg-[#F2F4F7] border border-[#E5E9EF] p-3.5 space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2.5 min-w-0 flex-1">
                            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#111A21] text-[#00D09C]">
                              <FileText className="h-4 w-4" />
                            </div>
                            <div className="min-w-0">
                              <p className="truncate text-xs font-extrabold text-[#111A21]">
                                {individualDocx.fileName}
                              </p>
                              <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                                <span className="rounded-full bg-[#111A21] px-2 py-0.5 font-mono text-[9px] font-bold text-white tabular-nums">
                                  WORD · {t.evaluate.wordCount(individualDocx.wordCount)}
                                </span>
                                {individualDocx.matchedStudentName && (
                                  <span className="rounded-full bg-[#00D09C]/20 px-2 py-0.5 text-[9px] font-extrabold text-[#008663]">
                                    ✓ {t.evaluate.docxAutoLinked(individualDocx.matchedStudentName)}
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => setDocxPreviewOpen((v) => !v)}
                              className="inline-flex items-center gap-1 rounded-full border border-[#E5E9EF] bg-white px-3 py-1 text-[11px] font-bold text-[#111A21] hover:bg-slate-50 transition"
                            >
                              <span>
                                {docxPreviewOpen
                                  ? t.evaluate.docxHidePreview
                                  : t.evaluate.docxShowPreview}
                              </span>
                              {docxPreviewOpen ? (
                                <ChevronUp className="h-3 w-3" />
                              ) : (
                                <ChevronDown className="h-3 w-3" />
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setIndividualDocx(null);
                                setDocxPreviewOpen(false);
                              }}
                              className="rounded-full border border-[#E5E9EF] bg-white p-1.5 text-slate-500 hover:bg-[#E55353]/10 hover:text-[#C93B3B] transition"
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                        {docxPreviewOpen && (
                          <div className="max-h-48 overflow-y-auto rounded-xl border border-[#E5E9EF] bg-white p-3 text-xs leading-relaxed text-[#111A21] whitespace-pre-wrap">
                            {individualDocx.extractedText}
                          </div>
                        )}
                      </div>
                    )}

                    {photos.length > 0 && (
                      <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                        {photos.map((img, idx) => (
                          <div
                            key={img.id}
                            className="relative overflow-hidden rounded-xl border border-[#E5E9EF] bg-[#F2F4F7] aspect-[4/3]"
                          >
                            <img
                              src={img.previewUrl}
                              alt={img.fileName}
                              className="h-full w-full object-cover"
                            />
                            <span className="absolute left-1 top-1 rounded-full bg-[#111A21]/85 px-1.5 text-[9px] font-bold text-white tabular-nums">
                              #{idx + 1}
                            </span>
                            {img.storageAsset.sizeKb !== undefined && (
                              <span className="absolute bottom-1 left-1 rounded-full bg-[#00D09C] px-1.5 py-0.5 font-mono text-[8px] font-extrabold text-[#0B1F1A] tabular-nums">
                                {img.storageAsset.sizeKb} KB
                              </span>
                            )}
                            <button
                              type="button"
                              onClick={() => handleRemovePhoto(img.id)}
                              className="absolute right-1 top-1 rounded-full bg-[#111A21]/80 p-0.5 text-white hover:bg-[#E55353] transition"
                            >
                              <X className="h-3 w-3" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ) : (
                  <textarea
                    value={studentText}
                    onChange={(e) => setStudentText(e.target.value)}
                    rows={5}
                    placeholder={t.evaluate.textAreaPlaceholder}
                    className="w-full rounded-2xl border border-[#E5E9EF] bg-[#F2F4F7] p-3.5 text-sm leading-relaxed text-[#111A21] placeholder:text-slate-400 focus:border-[#00D09C] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#00D09C]/25"
                  />
                )}
              </div>

              {error && (
                <div className="flex items-start gap-2 rounded-2xl border border-[#E55353]/30 bg-[#E55353]/10 px-4 py-3 text-xs font-medium text-[#C93B3B]">
                  <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-[#E55353]" />
                  <span className="break-words">{error}</span>
                </div>
              )}

              {/* Evaluate Button (strictly clean "Ebaluatu" / "Evaluar") */}
              <div className="flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={handleEvaluateIndividual}
                  disabled={evaluating}
                  className="inline-flex items-center gap-2 rounded-full bg-[#00D09C] px-6 py-2.5 text-xs font-extrabold text-[#0B1F1A] shadow-sm hover:bg-[#00B588] transition disabled:opacity-60"
                >
                  {evaluating ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      {t.evaluate.evaluatingBtn}
                    </>
                  ) : (
                    <>
                      <Sparkles className="h-4 w-4" />
                      {t.evaluate.evaluateBtn}
                    </>
                  )}
                </button>
              </div>

              {/* Editable Evaluation Result Draft */}
              {draft && selectedStudent && (
                <div className="space-y-4 border-t border-[#E5E9EF] pt-5">
                  <EvaluationEditorPanel
                    draft={draft}
                    rubric={activeRubric}
                    student={selectedStudent}
                    studentName={selectedStudent.fullName}
                    studentEmail={selectedStudent.email}
                    asignatura={session.asignatura}
                    testTitle={session.title}
                    evalLanguage={evalLang}
                    modelUsed={settings.geminiModel}
                    reasoningLevel="medium"
                    hasNextPending={false}
                    isSaved={false}
                    embedded
                    onChangeDraft={setDraft}
                    onNotify={onNotify}
                    t={t}
                  />

                  <div className="flex items-center justify-end gap-2.5 pt-2">
                    <button
                      type="button"
                      onClick={onClose}
                      className="rounded-full border border-slate-200 bg-white px-4 py-2.5 text-xs font-bold text-slate-600 hover:bg-[#F2F4F7] transition"
                    >
                      {t.history.modalCancel}
                    </button>
                    <button
                      type="button"
                      onClick={handleSaveIndividual}
                      className="inline-flex items-center gap-2 rounded-full bg-[#00D09C] px-6 py-2.5 text-xs font-extrabold text-[#0B1F1A] shadow-sm hover:bg-[#00B588] transition"
                    >
                      <Save className="h-4 w-4" />
                      {t.history.lateModal.saveLateBtn}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Continuous Camera Modal for Student Exam Batch / Individual Submissions */}
      <ContinuousCameraModal
        isOpen={cameraModalTarget !== null}
        title={t.evaluate.cameraModal.studentExamsTitle}
        qualityMode={settings.imageQualityMode || 'economy'}
        t={t}
        onFinish={handleFinishContinuousCamera}
        onFallbackFilesSelected={handleFallbackCameraFiles}
        onClose={() => setCameraModalTarget(null)}
      />
    </div>
  );
};
