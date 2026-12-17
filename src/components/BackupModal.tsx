import React, { useEffect, useRef, useState } from 'react';
import { X, Download, Upload, CheckCircle2, AlertCircle, FileJson, Database } from 'lucide-react';
import type { BackupPayload } from '../types';
import type { Translations } from '../i18n/translations';
import { parseAndValidateBackupJson } from '../services/storageService';
import {
  IDB_DB_NAME,
  IDB_DB_VERSION,
  getIndexedDbStorageStats,
  type IdbStorageStats,
} from '../services/indexedDbService';

interface BackupModalProps {
  open: boolean;
  groupCount: number;
  studentCount: number;
  onClose: () => void;
  onExport: () => void;
  onImport: (payload: BackupPayload, mode: 'replace' | 'merge') => void;
  t: Translations;
}

export const BackupModal: React.FC<BackupModalProps> = ({
  open,
  groupCount,
  studentCount,
  onClose,
  onExport,
  onImport,
  t,
}) => {
  const fileRef = useRef<HTMLInputElement>(null);
  const [parsedBackup, setParsedBackup] = useState<BackupPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [mode, setMode] = useState<'replace' | 'merge'>('replace');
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

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    getIndexedDbStorageStats().then((stats) => {
      if (!cancelled) setIdbStats(stats);
    });
    return () => {
      cancelled = true;
    };
  }, [open, groupCount, studentCount]);

  if (!open) return null;

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setParsedBackup(null);

    try {
      const text = await file.text();
      const valid = parseAndValidateBackupJson(text);
      if (!valid) {
        setError(t.backup.invalidFile);
      } else {
        setParsedBackup(valid);
      }
    } catch {
      setError(t.backup.invalidFile);
    } finally {
      e.target.value = '';
    }
  };

  const handleConfirmImport = () => {
    if (!parsedBackup) return;
    onImport(parsedBackup, mode);
    setParsedBackup(null);
    setError(null);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4">
      <div className="fixed inset-0 bg-[#111A21]/70 backdrop-blur-xs" onClick={onClose} />
      <div className="relative z-10 w-full max-w-lg rounded-3xl bg-white shadow-2xl border border-[#E5E9EF] overflow-hidden">
        <div className="flex items-start justify-between bg-[#111A21] text-white px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#00D09C] text-[#0B1F1A]">
              <FileJson className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-extrabold text-white">{t.backup.title}</h2>
              <p className="text-xs text-slate-300">{t.backup.subtitle}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-1.5 text-slate-300 hover:bg-white/10 hover:text-white transition"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          {/* IndexedDB Storage Usage Bar */}
          <div className="rounded-2xl bg-[#F2F4F7] p-4 space-y-2 border border-[#E5E9EF]">
            <div className="flex items-center justify-between text-xs">
              <span className="inline-flex items-center gap-1.5 font-bold text-[#111A21]">
                <Database className="h-3.5 w-3.5 text-[#00A87E]" />
                {t.settings.storageUsageLabel}
              </span>
              <span className="font-mono text-[11px] font-bold text-[#111A21] tabular-nums">
                {idbStats.usedMb.toFixed(2)} MB
                {idbStats.quotaMb ? ` / ${(idbStats.quotaMb / 1024).toFixed(1)} GB` : ''}
              </span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-white">
              <div
                className="h-full rounded-full bg-[#00D09C] transition-all"
                style={{ width: `${Math.max(Math.min(idbStats.percent, 100), 3)}%` }}
              />
            </div>
          </div>

          {/* Export Card */}
          <div className="rounded-2xl bg-[#F4F6F8] border border-[#E5E9EF] p-4 space-y-3">
            <div>
              <h3 className="text-sm font-extrabold text-[#111A21]">{t.backup.exportTitle}</h3>
              <p className="text-xs text-slate-600 mt-0.5">
                {t.backup.exportDesc(groupCount, studentCount)}
              </p>
            </div>
            <button
              type="button"
              onClick={onExport}
              className="inline-flex items-center gap-2 rounded-full bg-[#00D09C] px-5 py-2.5 text-xs font-extrabold text-[#0B1F1A] shadow-sm hover:bg-[#00B588] transition"
            >
              <Download className="h-4 w-4" />
              {t.backup.exportBtn}
            </button>
          </div>

          {/* Import Card */}
          <div className="rounded-2xl border border-[#E5E9EF] p-4 space-y-3">
            <div>
              <h3 className="text-sm font-extrabold text-[#111A21]">{t.backup.importTitle}</h3>
              <p className="text-xs text-slate-600 mt-0.5">{t.backup.importDesc}</p>
            </div>

            <input
              ref={fileRef}
              type="file"
              accept=".json,application/json"
              onChange={handleFileChange}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="flex w-full items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-slate-300 bg-[#F2F4F7]/60 px-4 py-4 text-xs font-bold text-[#111A21] transition hover:border-[#00D09C] hover:bg-[#00D09C]/8"
            >
              <Upload className="h-4 w-4 text-[#00A87E]" />
              {t.backup.selectFile}
            </button>

            {error && (
              <div className="flex items-center gap-2 rounded-2xl border border-[#E55353]/30 bg-[#E55353]/10 px-3.5 py-2 text-xs font-medium text-[#C93B3B]">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{error}</span>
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
                      name="importMode"
                      checked={mode === 'replace'}
                      onChange={() => setMode('replace')}
                      className="accent-[#111A21]"
                    />
                    <span>{t.backup.modeReplace}</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="radio"
                      name="importMode"
                      checked={mode === 'merge'}
                      onChange={() => setMode('merge')}
                      className="accent-[#111A21]"
                    />
                    <span>{t.backup.modeMerge}</span>
                  </label>
                </div>

                <button
                  type="button"
                  onClick={handleConfirmImport}
                  className="w-full rounded-full bg-[#111A21] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#18222B] transition"
                >
                  {t.backup.confirmImport}
                </button>
              </div>
            )}
          </div>
        </div>

        <div className="flex justify-end border-t border-[#E5E9EF] bg-[#F4F6F8] px-6 py-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-full border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-slate-600 hover:bg-[#F2F4F7] transition"
          >
            {t.backup.close}
          </button>
        </div>
      </div>
    </div>
  );
};
