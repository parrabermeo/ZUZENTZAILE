import React, { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  ImagePlus,
  Loader2,
  Save,
  ScanLine,
  Settings,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import type { ImageQualityMode, Language, StoredImageAsset, Student } from '../types';
import type { Translations } from '../i18n/translations';
import { readGradedExamPhoto } from '../services/geminiService';
import { optimizeJpegForGemini, type OptimizedJpegResult } from '../utils/imageOptimizer';
import { compareStudentsBySurname } from '../utils/studentSort';
import { ContinuousCameraModal, type CapturedCameraPhoto } from './ContinuousCameraModal';

interface ScannedPhotoQueueItem {
  id: string;
  name: string;
  optimized: OptimizedJpegResult;
}

export interface GradedScanReviewEntry {
  id: string;
  photoName: string;
  detectedName: string;
  matchedStudentId: string | null;
  matchConfidence: 'high' | 'medium' | 'unmatched';
  scoreText: string;
  shortNote: string;
  selected: boolean;
  studentImage: StoredImageAsset;
  modelUsed: string;
}

export interface GradedScanSavePayload {
  studentId: string;
  score: number;
  note: string;
  studentImage: StoredImageAsset;
  modelUsed: string;
}

interface GradedExamScanPanelProps {
  groupStudents: Student[];
  userApiKey: string;
  hasApiKey: boolean;
  qualityMode: ImageQualityMode;
  evalLanguage: Language;
  lang: Language;
  t: Translations;
  onOpenSettings: () => void;
  onSaveScannedGrades: (items: GradedScanSavePayload[]) => boolean;
  onSaveWithoutPhotos?: () => void;
  onNotify: (message: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
}

function parseScore(raw: string): number | null {
  const cleaned = raw.trim().replace(',', '.');
  if (!cleaned) return null;
  const num = Number(cleaned);
  if (!Number.isFinite(num) || num < 0 || num > 10) return null;
  return Number(num.toFixed(1));
}

export const GradedExamScanPanel: React.FC<GradedExamScanPanelProps> = ({
  groupStudents,
  userApiKey,
  hasApiKey,
  qualityMode,
  evalLanguage,
  lang,
  t,
  onOpenSettings,
  onSaveScannedGrades,
  onSaveWithoutPhotos,
  onNotify,
}) => {
  const galleryInputRef = useRef<HTMLInputElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  const [cameraOpen, setCameraOpen] = useState(false);
  const [photos, setPhotos] = useState<ScannedPhotoQueueItem[]>([]);
  const [processing, setProcessing] = useState(false);
  const [progress, setProgress] = useState<{ current: number; total: number } | null>(null);
  const [scanError, setScanError] = useState<string | null>(null);
  const [reviewItems, setReviewItems] = useState<GradedScanReviewEntry[]>([]);

  const sortedStudents = useMemo(
    () => [...groupStudents].sort((a, b) => compareStudentsBySurname(a, b, lang)),
    [groupStudents, lang]
  );

  const handleAddGalleryFiles = async (fileList: FileList | File[] | null) => {
    if (!fileList || fileList.length === 0) return;
    const files = Array.from(fileList).filter((f) => f.type.startsWith('image/'));
    if (files.length === 0) return;

    const additions: ScannedPhotoQueueItem[] = [];
    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      try {
        const optimized = await optimizeJpegForGemini(f, {
          qualityMode,
          quality: 0.75,
          enhanceDocument: true,
        });
        additions.push({
          id: `gscan-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 6)}`,
          name: f.name,
          optimized,
        });
      } catch {
        // Skip unreadable image
      }
    }

    if (additions.length > 0) {
      setPhotos((prev) => [...prev, ...additions]);
      setScanError(null);
    }
  };

  const handleCameraFinish = (files: File[], captured?: CapturedCameraPhoto[]) => {
    setCameraOpen(false);
    if (captured && captured.length > 0) {
      const additions: ScannedPhotoQueueItem[] = captured.map((c, idx) => ({
        id: `gscan-cam-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
        name: c.name,
        optimized: c.optimized,
      }));
      setPhotos((prev) => [...prev, ...additions]);
      setScanError(null);
      onNotify(t.evaluate.cameraModal.addedToast(additions.length), 'success');
      return;
    }
    if (files.length > 0) {
      void handleAddGalleryFiles(files);
    }
  };

  const handleStartScan = async () => {
    if (photos.length === 0 || !hasApiKey) return;
    const controller = new AbortController();
    abortRef.current = controller;

    setProcessing(true);
    setScanError(null);
    setReviewItems([]);
    setProgress({ current: 0, total: photos.length });

    const results: GradedScanReviewEntry[] = [];
    let failCount = 0;

    try {
      for (let i = 0; i < photos.length; i++) {
        if (controller.signal.aborted) break;
        const item = photos[i];
        setProgress({ current: i + 1, total: photos.length });

        try {
          const res = await readGradedExamPhoto({
            userApiKey,
            base64Data: item.optimized.base64Data,
            mimeType: 'image/jpeg',
            evalLanguage,
            roster: sortedStudents,
            signal: controller.signal,
          });

          const entry: GradedScanReviewEntry = {
            id: `rev-${item.id}`,
            photoName: item.name,
            detectedName: res.detectedName,
            matchedStudentId: res.matchedStudentId,
            matchConfidence: res.matchConfidence,
            scoreText: res.teacherGrade !== null ? String(res.teacherGrade) : '',
            shortNote: res.shortNote,
            selected: Boolean(res.matchedStudentId && res.teacherGrade !== null),
            studentImage: {
              id: `stimg-${item.id}`,
              name: item.name,
              dataUrl: item.optimized.dataUrl,
              sizeKb: item.optimized.sizeKb,
            },
            modelUsed: res.modelUsed,
          };

          results.push(entry);
          setReviewItems([...results]);
        } catch (err) {
          if (err instanceof Error && err.message === 'CANCELLED') break;
          failCount += 1;
          setScanError(err instanceof Error ? err.message : String(err));
        }
      }

      if (results.length > 0 && !controller.signal.aborted) {
        onNotify(t.subjects.evalModes.gradedScanDoneToast(results.length), 'success');
      } else if (failCount > 0 && results.length === 0) {
        onNotify(t.evaluate.batchPhotos.emptyBatchError, 'error');
      }
    } finally {
      abortRef.current = null;
      setProcessing(false);
      setProgress(null);
    }
  };

  const validSelectedToSave = useMemo(() => {
    const out: GradedScanSavePayload[] = [];
    for (const r of reviewItems) {
      if (!r.selected || !r.matchedStudentId) continue;
      const parsed = parseScore(r.scoreText);
      if (parsed === null) continue;
      out.push({
        studentId: r.matchedStudentId,
        score: parsed,
        note: r.shortNote.trim(),
        studentImage: r.studentImage,
        modelUsed: r.modelUsed,
      });
    }
    return out;
  }, [reviewItems]);

  const handleSaveAll = () => {
    if (validSelectedToSave.length === 0) return;
    const ok = onSaveScannedGrades(validSelectedToSave);
    if (ok) {
      setPhotos([]);
      setReviewItems([]);
      setScanError(null);
    }
  };

  return (
    <div className="space-y-4">
      <input
        ref={galleryInputRef}
        type="file"
        accept="image/*"
        multiple
        onChange={(e) => {
          void handleAddGalleryFiles(e.target.files);
          e.target.value = '';
        }}
        className="hidden"
      />

      {!hasApiKey && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
          <span className="font-semibold">{t.evaluate.missingKeyWarning}</span>
          <button
            type="button"
            onClick={onOpenSettings}
            className="inline-flex items-center gap-1.5 rounded-full bg-[#111A21] px-3.5 py-1.5 text-[11px] font-bold text-white"
          >
            <Settings className="h-3.5 w-3.5 text-[#00D09C]" />
            {t.sidebar.settings}
          </button>
        </div>
      )}

      {/* Capture / Upload Bar */}
      <div className="rounded-2xl bg-[#F2F4F7] p-4 space-y-3 border border-[#111A21]/[0.06]">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#111A21] text-[#00D09C]">
              <ScanLine className="h-4.5 w-4.5" />
            </span>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h4 className="text-xs sm:text-sm font-extrabold text-[#111A21]">
                  {t.subjects.evalModes.gradedScanTitle}
                </h4>
                <span className="rounded-full bg-[#00D09C]/20 px-2 py-0.5 text-[10px] font-extrabold text-[#008663]">
                  {t.subjects.evalModes.gradedScanBadge}
                </span>
              </div>
              <p className="text-[11px] text-slate-500 mt-0.5">
                {t.subjects.evalModes.gradedScanEmptyHint}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={processing}
              onClick={() => setCameraOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-full bg-[#111A21] px-4 py-2 text-xs font-bold text-white hover:bg-[#18222B] transition disabled:opacity-50"
            >
              <Camera className="h-3.5 w-3.5 text-[#00D09C]" />
              <span>{t.subjects.evalModes.gradedScanOpenCameraBtn}</span>
            </button>
            <button
              type="button"
              disabled={processing}
              onClick={() => galleryInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#111A21]/10 bg-white px-4 py-2 text-xs font-bold text-[#111A21] hover:bg-slate-50 transition disabled:opacity-50"
            >
              <ImagePlus className="h-3.5 w-3.5 text-[#00A87E]" />
              <span>{t.subjects.evalModes.gradedScanUploadBtn}</span>
            </button>
            {onSaveWithoutPhotos && photos.length === 0 && (
              <button
                type="button"
                disabled={processing}
                onClick={onSaveWithoutPhotos}
                className="inline-flex items-center gap-1.5 rounded-full border border-[#00D09C]/50 bg-[#00D09C]/15 px-3.5 py-2 text-xs font-extrabold text-[#0B5A46] hover:bg-[#00D09C]/25 transition disabled:opacity-50"
              >
                <Save className="h-3.5 w-3.5" />
                <span>
                  {lang === 'eu' ? 'Gorde orain, argazkiak gero igo' : 'Guardar ahora, subir fotos después'}
                </span>
              </button>
            )}
          </div>
        </div>

        {/* Queued Photos Thumbnails */}
        {photos.length > 0 && (
          <div className="space-y-3 pt-1">
            <div className="grid grid-cols-3 sm:grid-cols-6 md:grid-cols-8 gap-2">
              {photos.map((p, idx) => (
                <div
                  key={p.id}
                  className="relative aspect-[4/3] overflow-hidden rounded-xl border border-[#111A21]/10 bg-white"
                >
                  <img
                    src={p.optimized.dataUrl}
                    alt={p.name}
                    className="h-full w-full object-cover"
                  />
                  <span className="absolute left-1 top-1 rounded-full bg-[#111A21]/85 px-1.5 text-[9px] font-bold text-[#00D09C] tabular-nums">
                    #{idx + 1}
                  </span>
                  <span className="absolute bottom-1 left-1 rounded-full bg-white/90 px-1.5 text-[8px] font-mono font-bold text-[#111A21] tabular-nums">
                    {p.optimized.sizeKb}KB
                  </span>
                  {!processing && (
                    <button
                      type="button"
                      onClick={() => setPhotos((prev) => prev.filter((x) => x.id !== p.id))}
                      className="absolute right-1 top-1 rounded-full bg-[#111A21]/80 p-0.5 text-white hover:bg-[#E55353]"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  )}
                </div>
              ))}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                disabled={processing}
                onClick={() => {
                  setPhotos([]);
                  setReviewItems([]);
                  setScanError(null);
                }}
                className="inline-flex items-center gap-1 rounded-full bg-white border border-slate-200 px-3 py-1.5 text-[11px] font-bold text-slate-600 hover:text-[#C93B3B] disabled:opacity-45"
              >
                <Trash2 className="h-3.5 w-3.5" />
                {t.evaluate.batchPhotos.clearAllBtn}
              </button>

              {processing ? (
                <div className="flex items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-[#111A21] px-4 py-2 text-xs font-bold text-[#00D09C] tabular-nums">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    {progress
                      ? t.subjects.evalModes.gradedScanProcessing(progress.current, progress.total)
                      : '...'}
                  </span>
                  <button
                    type="button"
                    onClick={() => abortRef.current?.abort()}
                    className="inline-flex items-center gap-1 rounded-full bg-[#E55353] px-3.5 py-2 text-xs font-bold text-white"
                  >
                    <Square className="h-3 w-3" />
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={!hasApiKey || photos.length === 0}
                  onClick={() => void handleStartScan()}
                  className="inline-flex items-center gap-2 rounded-full bg-[#00D09C] px-5 py-2 text-xs font-extrabold text-[#0B1F1A] shadow-sm hover:bg-[#00B588] transition disabled:opacity-45"
                >
                  <ScanLine className="h-4 w-4" />
                  <span>{t.subjects.evalModes.gradedScanProcessBtn(photos.length)}</span>
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {scanError && (
        <div className="flex items-start gap-2 rounded-2xl border border-[#E55353]/30 bg-[#E55353]/10 px-4 py-3 text-xs font-medium text-[#C93B3B]">
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-[#E55353]" />
          <span className="break-words">{scanError}</span>
        </div>
      )}

      {/* Editable Review Table of Scanned Teacher-Graded Exams */}
      {reviewItems.length > 0 && (
        <div className="rounded-3xl border border-[#111A21]/10 bg-white overflow-hidden shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 bg-[#111A21] px-5 py-3.5 text-white">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-[#00D09C]" />
              <h4 className="text-xs sm:text-sm font-extrabold">
                {t.subjects.evalModes.gradedScanReviewTitle} ({reviewItems.length})
              </h4>
            </div>
            <button
              type="button"
              disabled={processing || validSelectedToSave.length === 0}
              onClick={handleSaveAll}
              className="inline-flex items-center gap-1.5 rounded-full bg-[#00D09C] px-4 py-1.5 text-xs font-extrabold text-[#0B1F1A] hover:bg-[#00B588] transition disabled:opacity-45"
            >
              <Save className="h-3.5 w-3.5" />
              <span>{t.subjects.evalModes.gradedScanSaveAllBtn(validSelectedToSave.length)}</span>
            </button>
          </div>

          <div className="p-3 sm:p-4 space-y-2">
            {reviewItems.map((entry) => {
              const scoreOk = parseScore(entry.scoreText) !== null;
              return (
                <div
                  key={entry.id}
                  className="rounded-2xl bg-[#F2F4F7] p-3 flex flex-col lg:grid lg:grid-cols-12 lg:items-center gap-2.5"
                >
                  <div className="lg:col-span-4 flex items-center gap-2.5 min-w-0">
                    <input
                      type="checkbox"
                      checked={entry.selected}
                      onChange={(e) =>
                        setReviewItems((prev) =>
                          prev.map((x) =>
                            x.id === entry.id ? { ...x, selected: e.target.checked } : x
                          )
                        )
                      }
                      className="h-4 w-4 rounded accent-[#111A21] shrink-0"
                    />
                    <img
                      src={entry.studentImage.dataUrl}
                      alt={entry.photoName}
                      className="h-11 w-11 rounded-xl object-cover border border-white shrink-0"
                    />
                    <div className="min-w-0 flex-1 space-y-1">
                      <select
                        value={entry.matchedStudentId || ''}
                        onChange={(e) =>
                          setReviewItems((prev) =>
                            prev.map((x) =>
                              x.id === entry.id
                                ? {
                                    ...x,
                                    matchedStudentId: e.target.value || null,
                                    selected: Boolean(e.target.value) && scoreOk,
                                  }
                                : x
                            )
                          )
                        }
                        className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-bold text-[#111A21] focus:border-[#00D09C] focus:outline-none"
                      >
                        <option value="">
                          — {entry.detectedName} —
                        </option>
                        {sortedStudents.map((st) => (
                          <option key={st.id} value={st.id}>
                            {st.fullName} ({st.code})
                          </option>
                        ))}
                      </select>
                      <p className="text-[10px] text-slate-500 truncate">
                        OCR: <strong className="text-[#111A21]">{entry.detectedName}</strong>
                      </p>
                    </div>
                  </div>

                  <div className="lg:col-span-2">
                    <input
                      type="number"
                      inputMode="decimal"
                      min={0}
                      max={10}
                      step={0.1}
                      value={entry.scoreText}
                      onChange={(e) =>
                        setReviewItems((prev) =>
                          prev.map((x) =>
                            x.id === entry.id
                              ? {
                                  ...x,
                                  scoreText: e.target.value,
                                  selected:
                                    Boolean(x.matchedStudentId) &&
                                    parseScore(e.target.value) !== null,
                                }
                              : x
                          )
                        )
                      }
                      placeholder="0 - 10"
                      className={`w-full rounded-xl border px-3 py-1.5 text-center text-sm font-extrabold tabular-nums focus:outline-none ${
                        scoreOk
                          ? 'border-[#00D09C] bg-[#00D09C]/10 text-[#0B1F1A]'
                          : 'border-[#E55353] bg-white text-[#C93B3B]'
                      }`}
                    />
                  </div>

                  <div className="lg:col-span-6">
                    <input
                      type="text"
                      value={entry.shortNote}
                      onChange={(e) =>
                        setReviewItems((prev) =>
                          prev.map((x) =>
                            x.id === entry.id ? { ...x, shortNote: e.target.value } : x
                          )
                        )
                      }
                      placeholder={t.subjects.evalModes.gradedScanNoteCol}
                      className="w-full rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs text-[#111A21] placeholder:text-slate-400 focus:border-[#00D09C] focus:outline-none"
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <ContinuousCameraModal
        isOpen={cameraOpen}
        title={t.subjects.evalModes.gradedScanTitle}
        qualityMode={qualityMode}
        t={t}
        onFinish={handleCameraFinish}
        onFallbackFilesSelected={(files) => {
          setCameraOpen(false);
          void handleAddGalleryFiles(files);
        }}
        onClose={() => setCameraOpen(false)}
      />
    </div>
  );
};
