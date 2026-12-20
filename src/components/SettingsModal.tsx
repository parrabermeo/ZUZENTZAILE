import React, { useState, useEffect, useRef } from 'react';
import {
  X,
  Sparkles,
  KeyRound,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Database,
  ChevronDown,
  ChevronUp,
  Download,
  Upload,
  ShieldCheck,
  HardDrive,
  Zap,
  Brain,
  Link2,
  Unlink,
  RefreshCw,
  FolderOpen,
  LogOut,
  Cloud,
  Camera,
} from 'lucide-react';
import type {
  AppSettings,
  BackupPayload,
  FirebaseRuntimeConfig,
  GeminiModelId,
  ImageQualityMode,
  ReasoningEffort,
  StorageMode,
} from '../types';
import type { Translations } from '../i18n/translations';
import {
  GEMINI_MODELS,
  getEnvGeminiApiKey,
  resolveGeminiApiKey,
  testGeminiConnection,
} from '../services/geminiService';
import {
  parseAndValidateBackupJson,
  resolveFirebaseConfig,
  type WorkspaceState,
} from '../services/storageService';
import {
  IDB_DB_NAME,
  IDB_DB_VERSION,
  getIndexedDbStorageStats,
  type IdbStorageStats,
} from '../services/indexedDbService';
import {
  isOpenFilePickerSupported,
  pickMasterFileWithNativePicker,
  type PcAutoSaveState,
} from '../services/fileSyncService';

interface SettingsModalProps {
  open: boolean;
  settings: AppSettings;
  storageMode: StorageMode;
  workspaceState: WorkspaceState;
  pcAutoSave: PcAutoSaveState;
  authUserEmail?: string | null;
  groupCount: number;
  studentCount: number;
  onClose: () => void;
  onSave: (next: AppSettings) => void;
  onExportBackup: () => void;
  onImportBackup: (payload: BackupPayload, mode: 'replace' | 'merge') => void;
  onLinkPcMasterFile: () => Promise<void>;
  onReauthorizeOrSavePcFile: () => Promise<void>;
  onUnlinkPcMasterFile: () => Promise<void>;
  onSignOut?: () => Promise<void>;
  t: Translations;
}

const EMPTY_FB: FirebaseRuntimeConfig = {
  apiKey: '',
  authDomain: '',
  projectId: '',
  storageBucket: '',
  messagingSenderId: '',
  appId: '',
};

export const SettingsModal: React.FC<SettingsModalProps> = ({
  open,
  settings,
  storageMode,
  workspaceState,
  pcAutoSave,
  authUserEmail,
  groupCount,
  studentCount,
  onClose,
  onSave,
  onExportBackup,
  onImportBackup,
  onLinkPcMasterFile,
  onReauthorizeOrSavePcFile,
  onUnlinkPcMasterFile,
  onSignOut,
  t,
}) => {
  const backupFileRef = useRef<HTMLInputElement>(null);

  const [model, setModel] = useState<GeminiModelId>(settings.geminiModel);
  const [reasoningLevel, setReasoningLevel] = useState<ReasoningEffort>(
    settings.reasoningLevel === 'medium' ? 'medium' : 'low'
  );
  const [imageQualityMode, setImageQualityMode] = useState<ImageQualityMode>(
    settings.imageQualityMode || 'economy'
  );
  // Write-only field: NEVER pre-filled with the saved API key
  const [newApiKey, setNewApiKey] = useState('');
  const [showFirebase, setShowFirebase] = useState(false);
  const [fbConfig, setFbConfig] = useState<FirebaseRuntimeConfig>(
    settings.firebaseConfig || EMPTY_FB
  );
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string } | null>(null);
  const [linkingPcFile, setLinkingPcFile] = useState(false);

  // Integrated IndexedDB Storage & Backup State
  const [idbStats, setIdbStats] = useState<IdbStorageStats>({
    engine: 'indexeddb',
    dbName: IDB_DB_NAME,
    schemaVersion: IDB_DB_VERSION,
    usedBytes: 0,
    usedMb: 0,
    quotaMb: null,
    percent: 0,
    persistentGranted: false,
    evaluationCount: 0,
    imageCount: 0,
  });
  const [parsedBackup, setParsedBackup] = useState<BackupPayload | null>(null);
  const [backupError, setBackupError] = useState<string | null>(null);
  const [importMode, setImportMode] = useState<'replace' | 'merge'>('replace');

  useEffect(() => {
    if (!open) {
      setNewApiKey('');
      return;
    }
    let cancelled = false;
    setNewApiKey('');
    setModel(settings.geminiModel);
    setReasoningLevel(settings.reasoningLevel === 'medium' ? 'medium' : 'low');
    setImageQualityMode(settings.imageQualityMode || 'economy');
    setFbConfig(settings.firebaseConfig || EMPTY_FB);
    setTestResult(null);
    setParsedBackup(null);
    setBackupError(null);
    getIndexedDbStorageStats(workspaceState).then((stats) => {
      if (!cancelled) setIdbStats(stats);
    });
    return () => {
      cancelled = true;
    };
  }, [open, settings, workspaceState, groupCount, studentCount]);

  if (!open) return null;

  const hasEnvKey = Boolean(getEnvGeminiApiKey());
  const hasSavedKey = Boolean(resolveGeminiApiKey(settings.geminiApiKey));
  const effectiveKey = newApiKey.trim() || resolveGeminiApiKey(settings.geminiApiKey);
  const hasFirebase = Boolean(resolveFirebaseConfig({ ...settings, firebaseConfig: fbConfig }));

  const isPcLinked =
    pcAutoSave.status === 'saved' ||
    pcAutoSave.status === 'linked-idle' ||
    pcAutoSave.status === 'saving' ||
    pcAutoSave.status === 'needs-permission' ||
    pcAutoSave.status === 'error';

  const formattedLastSavedTime = pcAutoSave.lastSavedAt
    ? new Date(pcAutoSave.lastSavedAt).toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      })
    : null;

  const handleTest = async () => {
    setTesting(true);
    setTestResult(null);
    const res = await testGeminiConnection(effectiveKey, model, reasoningLevel);
    setTesting(false);
    if (res.ok) {
      setTestResult({
        ok: true,
        message: `${t.settings.connectionOk}${res.modelUsed ? ` (${res.modelUsed})` : ''}`,
      });
    } else {
      setTestResult({ ok: false, message: `${t.settings.connectionError} ${res.error}` });
    }
  };

  const handleLinkClick = async () => {
    setLinkingPcFile(true);
    try {
      await onLinkPcMasterFile();
    } finally {
      setLinkingPcFile(false);
    }
  };

  const handleLoadMasterFileClick = async () => {
    setBackupError(null);
    setParsedBackup(null);

    if (isOpenFilePickerSupported()) {
      const picked = await pickMasterFileWithNativePicker();
      if (picked.cancelled) return;
      if (picked.ok && picked.text) {
        const valid = parseAndValidateBackupJson(picked.text);
        if (!valid) {
          setBackupError(t.backup.invalidFile);
        } else {
          setParsedBackup(valid);
        }
        return;
      }
    }

    // Fallback to standard hidden file input
    backupFileRef.current?.click();
  };

  const handleBackupFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBackupError(null);
    setParsedBackup(null);

    try {
      const text = await file.text();
      const valid = parseAndValidateBackupJson(text);
      if (!valid) {
        setBackupError(t.backup.invalidFile);
      } else {
        setParsedBackup(valid);
      }
    } catch {
      setBackupError(t.backup.invalidFile);
    } finally {
      e.target.value = '';
    }
  };

  const handleConfirmRestore = () => {
    if (!parsedBackup) return;
    onImportBackup(parsedBackup, importMode);
    setParsedBackup(null);
    setBackupError(null);
    setTimeout(() => {
      getIndexedDbStorageStats().then(setIdbStats);
    }, 250);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedFb =
      fbConfig.apiKey.trim() && fbConfig.projectId.trim()
        ? {
            apiKey: fbConfig.apiKey.trim(),
            authDomain: fbConfig.authDomain.trim(),
            projectId: fbConfig.projectId.trim(),
            storageBucket: fbConfig.storageBucket.trim(),
            messagingSenderId: fbConfig.messagingSenderId.trim(),
            appId: fbConfig.appId.trim(),
          }
        : undefined;

    const replacementKey = newApiKey.trim();
    const nextGeminiApiKey = replacementKey ? replacementKey : settings.geminiApiKey;

    onSave({
      ...settings,
      geminiModel: model,
      reasoningLevel,
      imageQualityMode,
      geminiApiKey: nextGeminiApiKey,
      firebaseConfig: cleanedFb,
    });
    setNewApiKey('');
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4">
      <div className="fixed inset-0 bg-[#111A21]/70 backdrop-blur-xs" onClick={onClose} />
      <div className="relative z-10 w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-3xl bg-white shadow-2xl border border-[#E5E9EF]">
        {/* Header */}
        <div className="sticky top-0 z-10 flex items-start justify-between bg-[#111A21] text-white px-6 py-4">
          <div className="min-w-0">
            <h2 className="text-lg font-extrabold tracking-tight text-white">{t.settings.title}</h2>
            <p className="text-xs text-slate-300 mt-0.5">{t.settings.subtitle}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-1.5 text-slate-300 hover:bg-white/10 hover:text-white transition"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 sm:p-6 space-y-6">
          {/* 0. Authenticated Google Account & Discreet Sign Out */}
          {authUserEmail && onSignOut && (
            <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[#F2F4F7] px-4 py-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#111A21] text-[#00D09C]">
                  <Cloud className="h-4 w-4" />
                </div>
                <div className="min-w-0">
                  <p className="text-[11px] font-bold text-slate-500">{t.auth.accountSection}</p>
                  <p className="truncate text-xs font-extrabold text-[#111A21]">
                    {t.auth.signedInAs} <span className="text-[#008663]">{authUserEmail}</span>
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={async () => {
                  onClose();
                  await onSignOut();
                }}
                className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-bold text-[#111A21] hover:border-[#E55353]/40 hover:bg-[#E55353]/10 hover:text-[#C93B3B] transition"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>{t.auth.signOutBtn}</span>
              </button>
            </section>
          )}

          {/* 1. Data Shield: IndexedDB (EbaluazioaLH6_DB) + Real-Time PC Auto-Save + Instant Backup */}
          <section className="space-y-4 rounded-3xl bg-[#F4F6F8] p-4 sm:p-5 border border-[#E5E9EF]">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-extrabold text-[#111A21]">
                <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#111A21] text-[#00D09C]">
                  <ShieldCheck className="h-4 w-4 shrink-0" />
                </div>
                <span>{t.settings.securitySection}</span>
              </div>
              <span className="rounded-full bg-[#00D09C]/15 px-2.5 py-0.5 text-[10px] font-extrabold text-[#008663]">
                {t.settings.storageUnlimitedBadge}
              </span>
            </div>

            <p className="text-xs leading-relaxed text-slate-600">{t.settings.securityDesc}</p>

            {/* IndexedDB Unlimited Storage Status Card */}
            <div className="rounded-2xl bg-white p-3.5 space-y-2 shadow-2xs border border-[#E5E9EF]">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="inline-flex items-center gap-1.5 font-bold text-[#111A21]">
                  <Database className="h-3.5 w-3.5 text-[#00A87E]" />
                  {t.settings.storageUsageLabel}
                </span>
                <span className="font-mono text-[11px] font-bold text-[#111A21] tabular-nums">
                  {idbStats.usedMb.toFixed(2)} MB
                  {idbStats.quotaMb ? ` / ${(idbStats.quotaMb / 1024).toFixed(1)} GB` : ''}
                </span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-[#F2F4F7]">
                <div
                  className="h-full rounded-full bg-[#00D09C] transition-all duration-300"
                  style={{ width: `${Math.max(Math.min(idbStats.percent, 100), 3)}%` }}
                />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                <span className="tabular-nums">
                  {t.settings.storageMetaSummary(idbStats.evaluationCount, idbStats.imageCount)}
                </span>
                {idbStats.migratedFromLocalStorageAt && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-[#00D09C]/15 px-2.5 py-0.5 text-[10px] font-bold text-[#008663]">
                    <CheckCircle2 className="h-3 w-3" />
                    {t.settings.storageMigratedBadge}
                  </span>
                )}
              </div>
            </div>

            {/* Real-Time PC Physical File Auto-Save (File System Access API) */}
            <div className="rounded-2xl bg-white p-3.5 space-y-3 border border-[#E5E9EF] shadow-2xs">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-extrabold text-[#111A21]">
                  <HardDrive className="h-4 w-4 text-[#00A87E] shrink-0" />
                  <span>{t.settings.pcAutoSaveTitle}</span>
                </div>
                {isPcLinked && (
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                      pcAutoSave.status === 'needs-permission'
                        ? 'bg-amber-100 text-amber-800'
                        : pcAutoSave.status === 'error'
                          ? 'bg-[#E55353]/15 text-[#C93B3B]'
                          : 'bg-[#00D09C]/15 text-[#008663]'
                    }`}
                  >
                    {pcAutoSave.status === 'saving' ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : (
                      <CheckCircle2 className="h-3 w-3" />
                    )}
                    {pcAutoSave.status === 'needs-permission'
                      ? t.settings.pcFileNeedsPermShort
                      : pcAutoSave.status === 'saving'
                        ? t.settings.pcFileSavingShort
                        : t.settings.pcFileSavedShort}
                  </span>
                )}
              </div>

              <p className="text-[11px] leading-relaxed text-slate-600">
                {t.settings.pcAutoSaveDesc}
              </p>

              {!pcAutoSave.supported ? (
                <div className="rounded-xl bg-amber-50 px-3 py-2 text-[11px] text-amber-900 border border-amber-200/70">
                  {t.settings.pcFileUnsupportedHint}
                </div>
              ) : isPcLinked ? (
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#F2F4F7] px-3 py-2 text-xs">
                    <div className="flex items-center gap-2 min-w-0">
                      <Link2 className="h-3.5 w-3.5 text-[#00A87E] shrink-0" />
                      <span className="font-mono font-bold text-[#111A21] truncate">
                        {pcAutoSave.fileName}
                      </span>
                    </div>
                    {formattedLastSavedTime && (
                      <span className="text-[11px] text-[#008663] font-semibold shrink-0 tabular-nums">
                        {t.settings.pcFileLastSavedAt(formattedLastSavedTime)}
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void onReauthorizeOrSavePcFile()}
                      disabled={pcAutoSave.status === 'saving'}
                      className={`inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-extrabold transition ${
                        pcAutoSave.status === 'needs-permission'
                          ? 'bg-amber-500 text-[#111A21] hover:bg-amber-400'
                          : 'bg-[#00D09C] text-[#0B1F1A] hover:bg-[#00B588]'
                      }`}
                    >
                      <RefreshCw
                        className={`h-3.5 w-3.5 ${pcAutoSave.status === 'saving' ? 'animate-spin' : ''}`}
                      />
                      {pcAutoSave.status === 'needs-permission'
                        ? t.settings.reauthorizePcBtn
                        : t.settings.saveNowPcBtn}
                    </button>

                    <button
                      type="button"
                      onClick={() => void handleLinkClick()}
                      disabled={linkingPcFile}
                      className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-[#F2F4F7] px-3.5 py-2 text-xs font-bold text-[#111A21] hover:bg-slate-200/70 transition"
                    >
                      <FolderOpen className="h-3.5 w-3.5 text-slate-600" />
                      {t.settings.changePcFileBtn}
                    </button>

                    <button
                      type="button"
                      onClick={() => void onUnlinkPcMasterFile()}
                      className="inline-flex items-center gap-1.5 rounded-full border border-[#E55353]/30 bg-white px-3.5 py-2 text-xs font-bold text-[#C93B3B] hover:bg-[#E55353]/10 transition"
                    >
                      <Unlink className="h-3.5 w-3.5" />
                      {t.settings.unlinkPcFileBtn}
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => void handleLinkClick()}
                  disabled={linkingPcFile}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-full bg-[#00D09C] px-4 py-2.5 text-xs font-extrabold text-[#0B1F1A] shadow-sm hover:bg-[#00B588] transition disabled:opacity-60"
                >
                  {linkingPcFile ? (
                    <Loader2 className="h-4 w-4 animate-spin shrink-0" />
                  ) : (
                    <Link2 className="h-4 w-4 shrink-0" />
                  )}
                  {t.settings.linkPcFileBtn}
                </button>
              )}
            </div>

            {/* Instant Manual Backup & Load Master File (.json) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={onExportBackup}
                className="inline-flex items-center justify-center gap-2 rounded-full bg-[#111A21] px-4 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-[#18222B] transition"
              >
                <Download className="h-4 w-4 shrink-0 text-[#00D09C]" />
                {t.settings.downloadBackupBtn}
              </button>

              <input
                ref={backupFileRef}
                type="file"
                accept=".json,application/json"
                onChange={handleBackupFileChange}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => void handleLoadMasterFileClick()}
                className="inline-flex items-center justify-center gap-2 rounded-full border border-slate-200 bg-white px-4 py-2.5 text-xs font-bold text-[#111A21] shadow-2xs hover:bg-[#F2F4F7] transition"
              >
                <Upload className="h-4 w-4 shrink-0 text-[#00A87E]" />
                {t.settings.loadMasterFileBtn}
              </button>
            </div>
            <p className="text-[11px] text-slate-500">
              {t.settings.loadMasterFileHint} {t.settings.manualBackupHint}
            </p>

            {backupError && (
              <div className="flex items-center gap-2 rounded-2xl border border-[#E55353]/30 bg-[#E55353]/10 px-3.5 py-2.5 text-xs font-medium text-[#C93B3B]">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{backupError}</span>
              </div>
            )}

            {parsedBackup && (
              <div className="space-y-3 rounded-2xl border border-[#00D09C]/35 bg-[#00D09C]/10 p-4">
                <div className="flex items-center gap-2 text-xs font-extrabold text-[#0B1F1A]">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-[#00A87E]" />
                  <span>
                    {t.backup.previewLoaded(
                      parsedBackup.groups.length,
                      parsedBackup.students.length,
                      parsedBackup.exportedAt.slice(0, 10)
                    )}
                  </span>
                </div>

                <div className="space-y-1.5 text-xs text-[#111A21]">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="radio"
                      name="settingsImportMode"
                      checked={importMode === 'replace'}
                      onChange={() => setImportMode('replace')}
                      className="accent-[#111A21]"
                    />
                    <span>{t.backup.modeReplace}</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="radio"
                      name="settingsImportMode"
                      checked={importMode === 'merge'}
                      onChange={() => setImportMode('merge')}
                      className="accent-[#111A21]"
                    />
                    <span>{t.backup.modeMerge}</span>
                  </label>
                </div>

                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setParsedBackup(null)}
                    className="rounded-full px-3.5 py-1.5 text-xs font-bold text-slate-600 hover:bg-white/80 transition"
                  >
                    {t.settings.close}
                  </button>
                  <button
                    type="button"
                    onClick={handleConfirmRestore}
                    className="rounded-full bg-[#111A21] px-4 py-2 text-xs font-bold text-white hover:bg-[#18222B] transition"
                  >
                    {t.backup.confirmImport}
                  </button>
                </div>
              </div>
            )}
          </section>

          {/* 2. AI Engine Section */}
          <section className="space-y-4">
            <div className="flex items-center gap-2 text-sm font-extrabold text-[#111A21]">
              <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#111A21] text-[#00D09C]">
                <Sparkles className="h-4 w-4" />
              </div>
              <span>{t.settings.aiSection}</span>
            </div>

            {/* Discreet Model Selector */}
            <div className="space-y-2.5">
              <label className="block text-xs font-bold text-[#111A21]">
                {t.settings.modelLabel}
              </label>

              <select
                value={model}
                onChange={(e) => setModel(e.target.value as GeminiModelId)}
                className="w-full rounded-2xl border border-[#E5E9EF] bg-[#F2F4F7] px-4 py-2.5 text-xs font-bold text-[#111A21] focus:border-[#00D09C] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#00D09C]/25"
              >
                <option value="gemini-4-helium">
                  gemini-4-helium — Gemini 4 Helium ({settings.language === 'eu' ? 'Lehenetsia' : 'Por defecto'})
                </option>
                <option value="gemini-4-hydrogen">
                  gemini-4-hydrogen — Gemini 4 Hydrogen ({settings.language === 'eu' ? 'Ordezkoa 1' : 'Respaldo 1'})
                </option>
                <option value="gemini-3.8-flash">
                  gemini-3.8-flash — Gemini 3.8 Flash ({settings.language === 'eu' ? 'Ordezkoa 2' : 'Respaldo 2'})
                </option>
              </select>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {GEMINI_MODELS.map((opt) => {
                  const selected = model === opt.id;
                  const isHelium = opt.id === 'gemini-4-helium';
                  const isHydrogen = opt.id === 'gemini-4-hydrogen';
                  const isFlash = opt.id === 'gemini-3.8-flash';
                  const Icon = isHelium || isFlash ? Zap : Brain;
                  const description = isHelium
                    ? settings.language === 'eu'
                      ? 'Motor nagusia (low/medium). Emaitza zehatzak eta Batch API eraginkorra.'
                      : 'Motor principal (low/medium). Alta precisión y óptimo con Batch API.'
                    : isHydrogen
                      ? t.settings.hydrogenDesc
                      : t.settings.flashDesc;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setModel(opt.id)}
                      className={`flex flex-col items-start rounded-2xl border p-3.5 text-left transition-all ${
                        selected
                          ? 'border-[#111A21] bg-[#111A21] text-white shadow-md'
                          : 'border-[#E5E9EF] bg-[#F2F4F7]/70 text-[#111A21] hover:bg-[#F2F4F7]'
                      }`}
                    >
                      <span className="flex items-center gap-1.5 text-xs font-extrabold">
                        <Icon
                          className={`h-3.5 w-3.5 shrink-0 ${selected ? 'text-[#00D09C]' : 'text-slate-500'}`}
                        />
                        {opt.name}
                      </span>
                      <code
                        className={`mt-1.5 rounded-md px-1.5 py-0.5 text-[10px] font-mono ${
                          selected ? 'bg-white/10 text-slate-200' : 'bg-white text-slate-600'
                        }`}
                      >
                        {opt.id}
                      </code>
                      {isHelium && (
                        <span
                          className={`mt-1.5 inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-bold ${
                            selected
                              ? 'bg-[#00D09C] text-[#0B1F1A]'
                              : 'bg-[#00D09C]/15 text-[#008663]'
                          }`}
                        >
                          {settings.language === 'eu' ? 'Lehenetsia · low/medium' : 'Por defecto · low/medium'}
                        </span>
                      )}
                      <p
                        className={`mt-1.5 text-[11px] leading-relaxed ${
                          selected ? 'text-slate-300' : 'text-slate-600'
                        }`}
                      >
                        {description}
                      </p>
                    </button>
                  );
                })}
              </div>
              <p className="text-[11px] text-slate-500">
                {settings.language === 'eu'
                  ? 'Babes automatikoa: gemini-4-helium → gemini-4-hydrogen → gemini-3.8-flash.'
                  : 'Respaldo automático: gemini-4-helium → gemini-4-hydrogen → gemini-3.8-flash.'}
              </p>
            </div>

            {/* Thinking / Reasoning Effort Selector (low default / medium) */}
            <div className="space-y-2">
              <label className="flex items-center gap-1.5 text-xs font-bold text-[#111A21]">
                <Brain className="h-3.5 w-3.5 text-[#00A87E]" />
                <span>
                  {settings.language === 'eu'
                    ? 'Arrazoiketa-maila (Gemini 4 Helium)'
                    : 'Nivel de pensamiento / esfuerzo (Gemini 4 Helium)'}
                </span>
              </label>
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setReasoningLevel('low')}
                  className={`flex flex-col items-start rounded-2xl border p-3 text-left transition-all ${
                    reasoningLevel === 'low'
                      ? 'border-[#00D09C] bg-[#00D09C]/12 ring-1 ring-[#00D09C]'
                      : 'border-[#E5E9EF] bg-[#F2F4F7]/60 hover:bg-[#F2F4F7]'
                  }`}
                >
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs font-extrabold text-[#111A21]">Low</span>
                    <span className="rounded-full bg-[#00D09C] px-2 py-0.5 text-[10px] font-extrabold text-[#0B1F1A]">
                      {settings.language === 'eu' ? 'Lehenetsia' : 'Por defecto'}
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] text-slate-600">
                    {settings.language === 'eu'
                      ? 'Azkarra eta ekonomikoa ohiko zuzenketetarako.'
                      : 'Rápido y económico para correcciones diarias.'}
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => setReasoningLevel('medium')}
                  className={`flex flex-col items-start rounded-2xl border p-3 text-left transition-all ${
                    reasoningLevel === 'medium'
                      ? 'border-[#111A21] bg-[#111A21] text-white shadow-sm'
                      : 'border-[#E5E9EF] bg-[#F2F4F7]/60 text-[#111A21] hover:bg-[#F2F4F7]'
                  }`}
                >
                  <span className="text-xs font-extrabold">Medium</span>
                  <p
                    className={`mt-1 text-[11px] ${
                      reasoningLevel === 'medium' ? 'text-slate-300' : 'text-slate-600'
                    }`}
                  >
                    {settings.language === 'eu'
                      ? 'Analisi sakonagoa testu luze edo konplexuetarako.'
                      : 'Análisis más profundo para textos largos o complejos.'}
                  </p>
                </button>
              </div>
            </div>

            {/* Camera & Document Image Quality Mode (Token Optimization) */}
            <div className="space-y-2">
              <label className="flex items-center gap-1.5 text-xs font-bold text-[#111A21]">
                <Camera className="h-3.5 w-3.5 text-[#00A87E]" />
                <span>{t.settings.imageQualityLabel}</span>
              </label>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setImageQualityMode('economy')}
                  className={`flex flex-col items-start rounded-2xl border p-3.5 text-left transition-all ${
                    imageQualityMode === 'economy'
                      ? 'border-[#00D09C] bg-[#00D09C]/12 ring-1 ring-[#00D09C]'
                      : 'border-[#E5E9EF] bg-[#F2F4F7]/60 hover:bg-[#F2F4F7]'
                  }`}
                >
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-xs font-extrabold text-[#111A21]">
                      {t.settings.imageQualityEconomyTitle}
                    </span>
                    <span className="rounded-full bg-[#00D09C] px-2 py-0.5 text-[10px] font-extrabold text-[#0B1F1A]">
                      {t.settings.imageQualityEconomyBadge}
                    </span>
                  </div>
                  <p className="mt-1.5 text-[11px] leading-relaxed text-slate-600">
                    {t.settings.imageQualityEconomyDesc}
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => setImageQualityMode('high')}
                  className={`flex flex-col items-start rounded-2xl border p-3.5 text-left transition-all ${
                    imageQualityMode === 'high'
                      ? 'border-[#111A21] bg-[#111A21] text-white shadow-sm'
                      : 'border-[#E5E9EF] bg-[#F2F4F7]/60 text-[#111A21] hover:bg-[#F2F4F7]'
                  }`}
                >
                  <span className="text-xs font-extrabold">
                    {t.settings.imageQualityHighTitle}
                  </span>
                  <p
                    className={`mt-1.5 text-[11px] leading-relaxed ${
                      imageQualityMode === 'high' ? 'text-slate-300' : 'text-slate-600'
                    }`}
                  >
                    {t.settings.imageQualityHighDesc}
                  </p>
                </button>
              </div>
            </div>

            {/* API Key Input (Write-only: saved key is never displayed or revealable) */}
            <div className="space-y-2.5 rounded-2xl bg-[#F4F6F8] p-4 border border-[#E5E9EF]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="flex items-center gap-1.5 text-xs font-bold text-[#111A21]">
                  <KeyRound className="h-3.5 w-3.5 text-[#00A87E]" />
                  <span>{t.settings.apiKeyLabel}</span>
                </label>

                {hasSavedKey && (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-[#00D09C]/15 px-3 py-0.5 text-[11px] font-extrabold text-[#008663]">
                    <CheckCircle2 className="h-3.5 w-3.5 text-[#00A87E] shrink-0" />
                    <span>{t.settings.apiKeyConfiguredBadge}</span>
                  </span>
                )}
              </div>

              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="password"
                  value={newApiKey}
                  onChange={(e) => setNewApiKey(e.target.value)}
                  autoComplete="new-password"
                  spellCheck={false}
                  placeholder={t.settings.apiKeyPlaceholder}
                  className="flex-1 rounded-full border border-[#E5E9EF] bg-white px-4 py-2.5 text-sm text-[#111A21] placeholder:text-slate-400 focus:border-[#00D09C] focus:outline-none focus:ring-2 focus:ring-[#00D09C]/25"
                />
                <button
                  type="button"
                  onClick={handleTest}
                  disabled={testing || !effectiveKey}
                  className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-full bg-[#111A21] px-4 py-2.5 text-xs font-bold text-white transition hover:bg-[#18222B] disabled:cursor-not-allowed disabled:opacity-45"
                >
                  {testing ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-[#00D09C]" />
                      {t.settings.testing}
                    </>
                  ) : (
                    t.settings.testConnection
                  )}
                </button>
              </div>
              <p className="text-[11px] text-slate-500">
                {settings.geminiApiKey
                  ? t.settings.cloudKeySyncedHint
                  : hasEnvKey
                    ? t.settings.envKeyActive
                    : t.settings.envKeyMissing}
              </p>

              {testResult && (
                <div
                  className={`flex items-start gap-2 rounded-2xl border px-3.5 py-2.5 text-xs font-medium ${
                    testResult.ok
                      ? 'border-[#00D09C]/35 bg-[#00D09C]/12 text-[#0B1F1A]'
                      : 'border-[#E55353]/30 bg-[#E55353]/10 text-[#C93B3B]'
                  }`}
                >
                  {testResult.ok ? (
                    <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5 text-[#00A87E]" />
                  ) : (
                    <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-[#E55353]" />
                  )}
                  <span className="break-words">{testResult.message}</span>
                </div>
              )}
            </div>
          </section>

          {/* 3. Persistence Section */}
          <section className="space-y-3 rounded-2xl bg-[#F4F6F8] p-4 border border-[#E5E9EF]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-extrabold text-[#111A21]">
                <Database className="h-4 w-4 text-[#00A87E]" />
                <span>{t.settings.persistenceSection}</span>
              </div>
              <span className="rounded-full bg-[#111A21] px-3 py-0.5 text-[11px] font-bold text-[#00D09C]">
                {storageMode === 'firestore'
                  ? 'Firestore + IndexedDB'
                  : storageMode === 'indexeddb'
                    ? `IndexedDB (${IDB_DB_NAME} v${IDB_DB_VERSION})`
                    : storageMode === 'local-fallback'
                      ? 'Local Fallback'
                      : 'LocalStorage'}
              </span>
            </div>
            <p className="text-xs leading-relaxed text-slate-500">{t.settings.persistenceDesc}</p>

            {/* Optional Firebase config accordion */}
            <div className="rounded-2xl border border-[#E5E9EF] bg-white overflow-hidden">
              <button
                type="button"
                onClick={() => setShowFirebase((v) => !v)}
                className="flex w-full items-center justify-between bg-[#F2F4F7]/70 px-4 py-2.5 text-left text-xs font-bold text-[#111A21] hover:bg-[#F2F4F7] transition"
              >
                <span>{t.settings.firebaseToggle}</span>
                {showFirebase ? (
                  <ChevronUp className="h-4 w-4 text-slate-500" />
                ) : (
                  <ChevronDown className="h-4 w-4 text-slate-500" />
                )}
              </button>
              {showFirebase && (
                <div className="p-4 bg-white space-y-2.5 border-t border-[#E5E9EF]">
                  <p className="text-[11px] text-slate-500">
                    {hasFirebase
                      ? t.settings.firebaseConfigured
                      : t.settings.firebaseNotConfigured}
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {(
                      [
                        ['projectId', 'Project ID'],
                        ['apiKey', 'Firebase API Key'],
                        ['authDomain', 'Auth Domain'],
                        ['appId', 'App ID'],
                      ] as const
                    ).map(([field, label]) => (
                      <div key={field}>
                        <label className="block text-[11px] font-bold text-slate-600 mb-1">
                          {label}
                        </label>
                        <input
                          type="text"
                          value={fbConfig[field]}
                          onChange={(e) =>
                            setFbConfig((prev) => ({ ...prev, [field]: e.target.value }))
                          }
                          className="w-full rounded-xl border border-[#E5E9EF] bg-[#F2F4F7]/60 px-3 py-1.5 text-xs text-[#111A21] focus:border-[#00D09C] focus:bg-white focus:outline-none"
                        />
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </section>

          {/* Footer actions */}
          <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-[#E5E9EF]">
            <button
              type="button"
              onClick={onClose}
              className="rounded-full border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-slate-600 hover:bg-[#F2F4F7] transition"
            >
              {t.settings.close}
            </button>
            <button
              type="submit"
              className="rounded-full bg-[#00D09C] px-6 py-2 text-xs font-extrabold text-[#0B1F1A] shadow-sm hover:bg-[#00B588] transition"
            >
              {t.settings.save}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
