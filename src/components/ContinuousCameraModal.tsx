import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  Check,
  CheckCircle2,
  FolderOpen,
  Loader2,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  X,
} from 'lucide-react';
import type { ImageQualityMode } from '../types';
import type { Translations } from '../i18n/translations';
import {
  jpegDataUrlToFile,
  optimizeCanvasForGemini,
  resolveImageQualityPreset,
  type OptimizedJpegResult,
} from '../utils/imageOptimizer';

export interface CapturedCameraPhoto {
  id: string;
  file: File;
  name: string;
  optimized: OptimizedJpegResult;
}

interface ContinuousCameraModalProps {
  isOpen: boolean;
  onClose: () => void;
  onFinish: (files: File[], capturedPhotos?: CapturedCameraPhoto[]) => void;
  title?: string;
  qualityMode?: ImageQualityMode;
  t: Translations;
  onFallbackFilesSelected?: (files: FileList | File[]) => void;
}

type CameraViewState = 'loading' | 'live' | 'error';

export const ContinuousCameraModal: React.FC<ContinuousCameraModalProps> = ({
  isOpen,
  onClose,
  onFinish,
  title,
  qualityMode = 'economy',
  t,
  onFallbackFilesSelected,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const captureCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const sessionIdRef = useRef<number>(0);
  const fallbackInputRef = useRef<HTMLInputElement | null>(null);
  const thumbStripRef = useRef<HTMLDivElement | null>(null);
  const shotCounterRef = useRef<number>(0);

  const [cameraState, setCameraState] = useState<CameraViewState>('loading');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [pendingPreviewUrl, setPendingPreviewUrl] = useState<string | null>(null);
  const [capturedPhotos, setCapturedPhotos] = useState<CapturedCameraPhoto[]>([]);
  const [shutterFlash, setShutterFlash] = useState<boolean>(false);
  const [optimizingShot, setOptimizingShot] = useState<boolean>(false);

  const qualityPreset = resolveImageQualityPreset(qualityMode);

  const stopCameraStream = useCallback(() => {
    sessionIdRef.current += 1;
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch {
          // Ignore track stop errors
        }
      });
      streamRef.current = null;
    }
    if (videoRef.current) {
      try {
        videoRef.current.pause();
      } catch {
        // Ignore pause errors
      }
      videoRef.current.srcObject = null;
    }
  }, []);

  const clearPendingCanvas = useCallback(() => {
    setPendingPreviewUrl(null);
    if (captureCanvasRef.current) {
      captureCanvasRef.current.width = 0;
      captureCanvasRef.current.height = 0;
    }
  }, []);

  const startCameraStream = useCallback(async () => {
    stopCameraStream();
    const mySession = sessionIdRef.current;

    setCameraState('loading');
    setErrorMessage(null);

    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.getUserMedia !== 'function'
    ) {
      setCameraState('error');
      setErrorMessage(t.evaluate.cameraModal.unsupportedError);
      return;
    }

    try {
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: 'environment' },
            width: { ideal: 1920 },
            height: { ideal: 1080 },
          },
          audio: false,
        });
      } catch (firstErr) {
        const errName = firstErr instanceof DOMException ? firstErr.name : '';
        if (errName === 'NotAllowedError' || errName === 'PermissionDeniedError') {
          throw firstErr;
        }
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' } },
          audio: false,
        });
      }

      // If modal closed or restarted while awaiting permission, release immediately
      if (sessionIdRef.current !== mySession) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }

      streamRef.current = stream;

      const videoEl = videoRef.current;
      if (videoEl) {
        videoEl.srcObject = stream;
        try {
          await videoEl.play();
        } catch {
          // Some mobile browsers auto-start via autoPlay+playsInline+muted even if play() rejects
        }
      }

      if (sessionIdRef.current !== mySession) {
        stream.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
        return;
      }

      setCameraState('live');
    } catch (err) {
      if (sessionIdRef.current !== mySession) return;

      const errName = err instanceof DOMException ? err.name : '';
      if (errName === 'NotAllowedError' || errName === 'PermissionDeniedError') {
        setErrorMessage(t.evaluate.cameraModal.permissionDeniedError);
      } else if (errName === 'NotFoundError' || errName === 'DevicesNotFoundError') {
        setErrorMessage(t.evaluate.cameraModal.genericCameraError);
      } else {
        setErrorMessage(t.evaluate.cameraModal.genericCameraError);
      }
      setCameraState('error');
    }
  }, [
    stopCameraStream,
    t.evaluate.cameraModal.genericCameraError,
    t.evaluate.cameraModal.permissionDeniedError,
    t.evaluate.cameraModal.unsupportedError,
  ]);

  // Manage camera lifecycle & body scroll lock when modal opens/closes
  useEffect(() => {
    if (!isOpen) {
      stopCameraStream();
      clearPendingCanvas();
      setCapturedPhotos([]);
      shotCounterRef.current = 0;
      return;
    }

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    void startCameraStream();

    return () => {
      document.body.style.overflow = prevOverflow;
      stopCameraStream();
      clearPendingCanvas();
    };
  }, [isOpen, startCameraStream, stopCameraStream, clearPendingCanvas]);

  // Auto-scroll thumbnail strip to newest accepted photo
  useEffect(() => {
    if (thumbStripRef.current && capturedPhotos.length > 0) {
      thumbStripRef.current.scrollTo({
        left: thumbStripRef.current.scrollWidth,
        behavior: 'smooth',
      });
    }
  }, [capturedPhotos.length]);

  const handleCaptureFrame = useCallback(() => {
    const videoEl = videoRef.current;
    if (!videoEl || cameraState !== 'live' || pendingPreviewUrl) return;

    const w = videoEl.videoWidth;
    const h = videoEl.videoHeight;
    if (!w || !h) return;

    let canvas = captureCanvasRef.current;
    if (!canvas) {
      canvas = document.createElement('canvas');
      captureCanvasRef.current = canvas;
    }
    canvas.width = w;
    canvas.height = h;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.drawImage(videoEl, 0, 0, w, h);

    // Freeze preview frame immediately
    const previewUrl = canvas.toDataURL('image/jpeg', 0.86);
    setPendingPreviewUrl(previewUrl);

    setShutterFlash(true);
    window.setTimeout(() => setShutterFlash(false), 140);

    try {
      videoEl.pause();
    } catch {
      // Ignore pause error
    }
  }, [cameraState, pendingPreviewUrl]);

  const handleAcceptFrame = useCallback(() => {
    const canvas = captureCanvasRef.current;
    if (!canvas || !pendingPreviewUrl || optimizingShot) return;

    setOptimizingShot(true);
    try {
      const optimized = optimizeCanvasForGemini(canvas, {
        qualityMode,
        quality: 0.75,
        enhanceDocument: true,
      });

      shotCounterRef.current += 1;
      const num = String(shotCounterRef.current).padStart(2, '0');
      const fileName = `azterketa_${num}_${Date.now().toString(36)}.jpg`;
      const file = jpegDataUrlToFile(optimized.dataUrl, fileName);

      const newPhoto: CapturedCameraPhoto = {
        id: `cam-${Date.now()}-${shotCounterRef.current}-${Math.random().toString(36).slice(2, 6)}`,
        file,
        name: fileName,
        optimized,
      };

      setCapturedPhotos((prev) => [...prev, newPhoto]);
    } finally {
      clearPendingCanvas();
      setOptimizingShot(false);
      if (videoRef.current && streamRef.current) {
        videoRef.current.play().catch(() => {
          // Ignore autoplay resume promise rejection
        });
      }
    }
  }, [clearPendingCanvas, optimizingShot, pendingPreviewUrl, qualityMode]);

  const handleRetakeFrame = useCallback(() => {
    clearPendingCanvas();
    if (videoRef.current && streamRef.current) {
      videoRef.current.play().catch(() => {
        // Ignore resume rejection
      });
    }
  }, [clearPendingCanvas]);

  const handleRemoveCaptured = useCallback((photoId: string) => {
    setCapturedPhotos((prev) => prev.filter((p) => p.id !== photoId));
  }, []);

  const handleCancelAndClose = useCallback(() => {
    stopCameraStream();
    clearPendingCanvas();
    setCapturedPhotos([]);
    onClose();
  }, [clearPendingCanvas, onClose, stopCameraStream]);

  const handleFinishSession = useCallback(() => {
    const photosToDeliver = [...capturedPhotos];
    stopCameraStream();
    clearPendingCanvas();
    setCapturedPhotos([]);
    if (photosToDeliver.length > 0) {
      onFinish(
        photosToDeliver.map((p) => p.file),
        photosToDeliver
      );
    } else {
      onClose();
    }
  }, [capturedPhotos, clearPendingCanvas, onClose, onFinish, stopCameraStream]);

  const handleFallbackInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    const pickedFiles = Array.from(files);
    e.target.value = '';

    const existingCaptured = [...capturedPhotos];
    stopCameraStream();
    clearPendingCanvas();
    setCapturedPhotos([]);

    if (onFallbackFilesSelected) {
      if (existingCaptured.length > 0) {
        onFinish(
          existingCaptured.map((p) => p.file),
          existingCaptured
        );
      }
      onFallbackFilesSelected(pickedFiles);
      if (existingCaptured.length === 0) {
        onClose();
      }
    } else {
      const mergedFiles = [...existingCaptured.map((p) => p.file), ...pickedFiles];
      onFinish(mergedFiles);
    }
  };

  // Keyboard shortcuts for desktop convenience
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        handleCancelAndClose();
      } else if (e.key === ' ' && cameraState === 'live' && !pendingPreviewUrl) {
        e.preventDefault();
        handleCaptureFrame();
      } else if (e.key === 'Enter' && pendingPreviewUrl) {
        e.preventDefault();
        handleAcceptFrame();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    isOpen,
    cameraState,
    pendingPreviewUrl,
    handleCancelAndClose,
    handleCaptureFrame,
    handleAcceptFrame,
  ]);

  if (!isOpen) return null;

  const modalTitle = title || t.evaluate.cameraModal.title;

  return (
    <div
      className="fixed inset-0 z-[80] flex h-[100dvh] w-screen flex-col bg-[#111A21] text-white select-none overflow-hidden"
      role="dialog"
      aria-modal="true"
      aria-label={modalTitle}
    >
      {/* Hidden Classic Multi-Image Fallback Input */}
      <input
        ref={fallbackInputRef}
        type="file"
        accept="image/*"
        multiple
        onChange={handleFallbackInputChange}
        className="hidden"
      />

      {/* Top Overlay Header: Title + Live Photo Counter + Quality Badge + Cancel (×) */}
      <div className="relative z-20 flex items-center justify-between gap-2 bg-[#111A21]/95 px-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-3 border-b border-white/10 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <div className="inline-flex items-center gap-2 rounded-full bg-[#18222B] border border-white/10 px-3 py-1.5 shadow-xs shrink-0">
            <span
              className={`h-2.5 w-2.5 rounded-full shrink-0 ${
                capturedPhotos.length > 0 ? 'bg-[#00D09C]' : 'bg-slate-400'
              }`}
            />
            <span className="text-xs sm:text-sm font-extrabold text-white tabular-nums">
              {t.evaluate.cameraModal.photoCount(capturedPhotos.length)}
            </span>
          </div>

          <span className="truncate text-xs sm:text-sm font-extrabold text-white/95">
            {modalTitle}
          </span>

          <span className="hidden md:inline-flex items-center rounded-full bg-white/8 px-2.5 py-1 text-[10px] font-bold text-slate-300 tabular-nums shrink-0">
            {qualityPreset.maxSidePx}px · JPEG
          </span>
        </div>

        <button
          type="button"
          onClick={handleCancelAndClose}
          aria-label={t.evaluate.cameraModal.cancelLabel}
          title={t.evaluate.cameraModal.cancelLabel}
          className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-[#18222B] border border-white/10 text-slate-200 hover:bg-[#E55353]/25 hover:text-white hover:border-[#E55353]/50 active:scale-95 transition shrink-0"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* Main Full-Screen Camera Viewfinder / Frozen Preview / Fallback Error */}
      <div className="relative flex-1 min-h-0 w-full bg-[#0A1015] flex items-center justify-center overflow-hidden">
        {/* Live Video Stream (kept mounted for instant 0ms resume between shots) */}
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted
          className={`h-full w-full object-contain transition-opacity duration-150 ${
            cameraState === 'live' && !pendingPreviewUrl ? 'opacity-100' : 'opacity-0 pointer-events-none'
          }`}
        />

        {/* Subtle Document Framing Corner Guides during live viewfinder */}
        {cameraState === 'live' && !pendingPreviewUrl && (
          <div className="pointer-events-none absolute inset-4 sm:inset-8 max-w-2xl mx-auto">
            <div className="absolute left-0 top-0 h-7 w-7 border-l-2 border-t-2 border-[#00D09C]/75 rounded-tl-xl" />
            <div className="absolute right-0 top-0 h-7 w-7 border-r-2 border-t-2 border-[#00D09C]/75 rounded-tr-xl" />
            <div className="absolute left-0 bottom-0 h-7 w-7 border-l-2 border-b-2 border-[#00D09C]/75 rounded-bl-xl" />
            <div className="absolute right-0 bottom-0 h-7 w-7 border-r-2 border-b-2 border-[#00D09C]/75 rounded-br-xl" />
            <div className="absolute bottom-2 inset-x-0 flex justify-center">
              <span className="rounded-full bg-[#111A21]/75 backdrop-blur-xs border border-white/10 px-3 py-1 text-[11px] font-semibold text-slate-200 text-center">
                {t.evaluate.cameraModal.liveHint}
              </span>
            </div>
          </div>
        )}

        {/* Frozen Captured Frame Preview */}
        {pendingPreviewUrl && (
          <div className="absolute inset-0 z-10 flex flex-col items-center justify-center bg-[#0A1015] p-3 sm:p-5">
            <div className="relative flex h-full w-full items-center justify-center">
              <img
                src={pendingPreviewUrl}
                alt={t.evaluate.cameraModal.reviewBadge}
                className="max-h-full max-w-full rounded-2xl object-contain ring-2 ring-[#00D09C]/65 shadow-2xl"
              />
              <span className="absolute top-2.5 left-1/2 -translate-x-1/2 inline-flex items-center gap-1.5 rounded-full bg-[#111A21]/90 border border-[#00D09C]/50 px-3.5 py-1 text-xs font-extrabold text-[#00D09C] shadow-lg backdrop-blur-xs">
                <CheckCircle2 className="h-3.5 w-3.5" />
                {t.evaluate.cameraModal.reviewBadge}
              </span>
            </div>
          </div>
        )}

        {/* Brief Tactile Shutter Flash */}
        {shutterFlash && (
          <div className="pointer-events-none absolute inset-0 z-20 bg-white/75 transition-opacity" />
        )}

        {/* Loading Camera State */}
        {cameraState === 'loading' && !pendingPreviewUrl && (
          <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 bg-[#111A21] px-6 text-center">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#18222B] text-[#00D09C]">
              <Loader2 className="h-7 w-7 animate-spin" />
            </div>
            <p className="text-sm font-bold text-white">{t.evaluate.cameraModal.openingCamera}</p>
          </div>
        )}

        {/* Error / Unsupported / Permission Denied Fallback */}
        {cameraState === 'error' && !pendingPreviewUrl && (
          <div className="absolute inset-0 z-10 flex items-center justify-center bg-[#111A21] p-5">
            <div className="w-full max-w-md rounded-3xl bg-[#18222B] border border-white/10 p-6 text-center space-y-4 shadow-2xl">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#E55353]/15 text-[#FF8C8C]">
                <ShieldAlert className="h-7 w-7" />
              </div>
              <p className="text-sm font-bold leading-relaxed text-white">
                {errorMessage || t.evaluate.cameraModal.genericCameraError}
              </p>
              <div className="flex flex-col gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => fallbackInputRef.current?.click()}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-[#00D09C] px-5 py-3 text-xs font-extrabold text-[#0B1F1A] shadow-sm hover:bg-[#00B588] transition"
                >
                  <FolderOpen className="h-4 w-4" />
                  <span>{t.evaluate.cameraModal.switchToClassicBtn}</span>
                </button>
                <button
                  type="button"
                  onClick={() => void startCameraStream()}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-white/10 px-5 py-2.5 text-xs font-bold text-white hover:bg-white/15 transition"
                >
                  <RefreshCw className="h-3.5 w-3.5 text-[#00D09C]" />
                  <span>{t.evaluate.cameraModal.retryCameraBtn}</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Bottom Dock: Accepted Thumbnails Strip + Capture/Review Controls + Finish Button */}
      <div className="relative z-20 bg-[#111A21] border-t border-white/10 px-4 pt-3 pb-[max(0.9rem,env(safe-area-inset-bottom))] space-y-3 shrink-0">
        {/* Mini Thumbnail Strip of Accepted Photos in This Session */}
        {capturedPhotos.length > 0 && (
          <div
            ref={thumbStripRef}
            className="flex items-center gap-2 overflow-x-auto pb-1 max-w-3xl mx-auto"
          >
            {capturedPhotos.map((photo, idx) => (
              <div
                key={photo.id}
                className="relative h-14 w-12 shrink-0 overflow-hidden rounded-xl border border-white/15 bg-[#18222B]"
              >
                <img
                  src={photo.optimized.dataUrl}
                  alt={photo.name}
                  className="h-full w-full object-cover"
                />
                <span className="absolute left-1 top-1 rounded-full bg-[#111A21]/85 px-1.5 text-[9px] font-extrabold text-[#00D09C] tabular-nums">
                  {idx + 1}
                </span>
                <span className="absolute bottom-0.5 inset-x-0.5 truncate rounded bg-[#111A21]/80 px-1 text-center font-mono text-[8px] font-bold text-white tabular-nums">
                  {photo.optimized.sizeKb}KB
                </span>
                <button
                  type="button"
                  onClick={() => handleRemoveCaptured(photo.id)}
                  aria-label={t.evaluate.cameraModal.removeThumbLabel}
                  className="absolute right-0.5 top-0.5 flex h-4.5 w-4.5 items-center justify-center rounded-full bg-[#111A21]/90 text-white hover:bg-[#E55353] transition"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            ))}
          </div>
        )}

        {/* Review Mode Buttons: Retake vs Accept & Continue */}
        {pendingPreviewUrl ? (
          <div className="grid grid-cols-2 gap-3 max-w-lg mx-auto">
            <button
              type="button"
              disabled={optimizingShot}
              onClick={handleRetakeFrame}
              className="inline-flex items-center justify-center gap-2 rounded-full border border-white/15 bg-[#18222B] px-4 py-3.5 text-xs sm:text-sm font-extrabold text-white hover:bg-[#23313D] active:scale-[0.98] transition disabled:opacity-50"
            >
              <RotateCcw className="h-4 w-4 text-slate-300 shrink-0" />
              <span>{t.evaluate.cameraModal.retakeBtn}</span>
            </button>

            <button
              type="button"
              disabled={optimizingShot}
              onClick={handleAcceptFrame}
              className="inline-flex items-center justify-center gap-2 rounded-full bg-[#00D09C] px-4 py-3.5 text-xs sm:text-sm font-extrabold text-[#0B1F1A] shadow-lg shadow-[#00D09C]/30 hover:bg-[#00B588] active:scale-[0.98] transition disabled:opacity-50"
            >
              {optimizingShot ? (
                <Loader2 className="h-4 w-4 animate-spin shrink-0" />
              ) : (
                <Check className="h-4 w-4 stroke-[2.5] shrink-0" />
              )}
              <span>{t.evaluate.cameraModal.acceptAndContinueBtn}</span>
            </button>
          </div>
        ) : (
          /* Live Capture Controls: Gallery Fallback + Big Circular Shutter + Always-Visible Finish Button */
          <div className="max-w-xl mx-auto flex flex-col gap-3">
            <div className="grid grid-cols-3 items-center gap-2">
              {/* Left: Classic Gallery/File Fallback shortcut */}
              <div className="flex justify-start">
                <button
                  type="button"
                  onClick={() => fallbackInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-[#18222B] px-3.5 py-2 text-[11px] font-bold text-slate-200 hover:bg-[#22303C] active:scale-95 transition"
                >
                  <FolderOpen className="h-3.5 w-3.5 text-[#00D09C] shrink-0" />
                  <span>{t.evaluate.cameraModal.galleryFallbackBtn}</span>
                </button>
              </div>

              {/* Center: Big Circular Shutter Trigger */}
              <div className="flex justify-center">
                <button
                  type="button"
                  disabled={cameraState !== 'live'}
                  onClick={handleCaptureFrame}
                  aria-label={t.evaluate.cameraModal.shutterLabel}
                  className="group relative flex h-[72px] w-[72px] items-center justify-center rounded-full border-4 border-white p-1.5 transition active:scale-90 disabled:opacity-35 disabled:cursor-not-allowed"
                >
                  <span className="flex h-full w-full items-center justify-center rounded-full bg-white group-hover:bg-[#00D09C] transition-colors">
                    <Camera className="h-6 w-6 text-[#111A21]" />
                  </span>
                </button>
              </div>

              {/* Right: Spacer to keep shutter perfectly centered */}
              <div className="flex justify-end">
                {capturedPhotos.length > 0 && (
                  <span className="rounded-full bg-[#00D09C]/15 border border-[#00D09C]/35 px-3 py-1 text-xs font-extrabold text-[#00D09C] tabular-nums">
                    +{capturedPhotos.length}
                  </span>
                )}
              </div>
            </div>

            {/* Always-Visible Prominent Finish Batch Button */}
            <button
              type="button"
              onClick={handleFinishSession}
              className={`inline-flex w-full items-center justify-center gap-2 rounded-full px-5 py-3 text-xs sm:text-sm font-extrabold transition active:scale-[0.99] ${
                capturedPhotos.length > 0
                  ? 'bg-[#00D09C] text-[#0B1F1A] shadow-md shadow-[#00D09C]/25 hover:bg-[#00B588]'
                  : 'bg-[#18222B] border border-white/15 text-slate-200 hover:bg-[#23313D]'
              }`}
            >
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>
                {t.evaluate.cameraModal.finishBtn}
                {capturedPhotos.length > 0 ? ` (${capturedPhotos.length})` : ''}
              </span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
