import React, { useState, useEffect } from 'react';
import {
  X,
  Sparkles,
  Zap,
  Brain,
  LogOut,
  Cloud,
  Camera,
  Globe,
} from 'lucide-react';
import type {
  AppSettings,
  BackupPayload,
  GeminiModelId,
  ImageQualityMode,
  Language,
  ReasoningEffort,
  StorageMode,
} from '../types';
import type { Translations } from '../i18n/translations';
import { GEMINI_MODELS } from '../services/geminiService';
import type { WorkspaceState } from '../services/storageService';
import type { PcAutoSaveState } from '../services/fileSyncService';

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

export const SettingsModal: React.FC<SettingsModalProps> = ({
  open,
  settings,
  authUserEmail,
  onClose,
  onSave,
  onSignOut,
  t,
}) => {
  const [language, setLanguage] = useState<Language>(settings.language);
  const [model, setModel] = useState<GeminiModelId>(settings.geminiModel);
  const [reasoningLevel, setReasoningLevel] = useState<ReasoningEffort>(
    settings.reasoningLevel === 'medium' ? 'medium' : 'low'
  );
  const [imageQualityMode, setImageQualityMode] = useState<ImageQualityMode>(
    settings.imageQualityMode || 'economy'
  );

  useEffect(() => {
    if (!open) return;
    setLanguage(settings.language);
    setModel(settings.geminiModel);
    setReasoningLevel(settings.reasoningLevel === 'medium' ? 'medium' : 'low');
    setImageQualityMode(settings.imageQualityMode || 'economy');
  }, [open, settings]);

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    // Preserves stored geminiApiKey and firebaseConfig internally without ever exposing them in the UI
    onSave({
      ...settings,
      language,
      geminiModel: model,
      reasoningLevel,
      imageQualityMode,
    });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4">
      <div className="fixed inset-0 bg-[#111A21]/70 backdrop-blur-xs" onClick={onClose} />
      <div className="relative z-10 w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-3xl bg-white shadow-2xl border border-[#E5E9EF]">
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

        <form onSubmit={handleSubmit} className="p-5 sm:p-6 space-y-5">
          {/* Authenticated Google Account & Discreet Sign Out */}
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

          {/* Interface Language Preference */}
          <section className="space-y-2">
            <label className="flex items-center gap-1.5 text-xs font-bold text-[#111A21]">
              <Globe className="h-3.5 w-3.5 text-[#00A87E]" />
              <span>{t.sidebar.language}</span>
            </label>
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  { id: 'eu' as const, label: 'Euskara' },
                  { id: 'es' as const, label: 'Castellano' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setLanguage(opt.id)}
                  className={`rounded-2xl border px-4 py-2.5 text-xs font-extrabold transition ${
                    language === opt.id
                      ? 'border-[#111A21] bg-[#111A21] text-[#00D09C] shadow-xs'
                      : 'border-[#E5E9EF] bg-[#F2F4F7]/70 text-[#111A21] hover:bg-[#F2F4F7]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </section>

          {/* AI Engine Preferences (Gemini 4 Helium + Default Effort low/medium) */}
          <section className="space-y-4">
            <div className="flex items-center gap-2 text-sm font-extrabold text-[#111A21]">
              <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#111A21] text-[#00D09C]">
                <Sparkles className="h-4 w-4" />
              </div>
              <span>{t.settings.aiSection}</span>
            </div>

            {/* Thinking / Reasoning Effort Selector (low default / medium) */}
            <div className="space-y-2">
              <label className="flex items-center gap-1.5 text-xs font-bold text-[#111A21]">
                <Brain className="h-3.5 w-3.5 text-[#00A87E]" />
                <span>
                  {language === 'eu'
                    ? 'Arrazoiketa-maila lehenetsia (Gemini 4 Helium)'
                    : 'Nivel de pensamiento por defecto (Gemini 4 Helium)'}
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
                      {language === 'eu' ? 'Lehenetsia' : 'Por defecto'}
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] text-slate-600">
                    {language === 'eu'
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
                    {language === 'eu'
                      ? 'Analisi sakonagoa testu luze edo konplexuetarako.'
                      : 'Análisis más profundo para textos largos o complejos.'}
                  </p>
                </button>
              </div>
            </div>

            {/* Model Selector */}
            <div className="space-y-2">
              <label className="block text-xs font-bold text-[#111A21]">
                {t.settings.modelLabel}
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                {GEMINI_MODELS.map((opt) => {
                  const selected = model === opt.id;
                  const isHelium = opt.id === 'gemini-4-helium';
                  const isFlash = opt.id === 'gemini-3.8-flash';
                  const Icon = isHelium || isFlash ? Zap : Brain;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setModel(opt.id)}
                      className={`flex flex-col items-start rounded-2xl border p-3 text-left transition-all ${
                        selected
                          ? 'border-[#111A21] bg-[#111A21] text-white shadow-sm'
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
                        className={`mt-1 rounded-md px-1.5 py-0.5 text-[10px] font-mono ${
                          selected ? 'bg-white/10 text-slate-200' : 'bg-white text-slate-600'
                        }`}
                      >
                        {opt.id}
                      </code>
                    </button>
                  );
                })}
              </div>
              <p className="text-[11px] text-slate-500">
                {language === 'eu'
                  ? 'Babes automatikoa: gemini-4-helium → gemini-4-hydrogen → gemini-3.8-flash.'
                  : 'Respaldo automático: gemini-4-helium → gemini-4-hydrogen → gemini-3.8-flash.'}
              </p>
            </div>

            {/* Camera & Document Image Quality Mode */}
            <div className="space-y-2">
              <label className="flex items-center gap-1.5 text-xs font-bold text-[#111A21]">
                <Camera className="h-3.5 w-3.5 text-[#00A87E]" />
                <span>{t.settings.imageQualityLabel}</span>
              </label>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setImageQualityMode('economy')}
                  className={`flex flex-col items-start rounded-2xl border p-3 text-left transition-all ${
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
                  <p className="mt-1 text-[11px] leading-relaxed text-slate-600">
                    {t.settings.imageQualityEconomyDesc}
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => setImageQualityMode('high')}
                  className={`flex flex-col items-start rounded-2xl border p-3 text-left transition-all ${
                    imageQualityMode === 'high'
                      ? 'border-[#111A21] bg-[#111A21] text-white shadow-sm'
                      : 'border-[#E5E9EF] bg-[#F2F4F7]/60 text-[#111A21] hover:bg-[#F2F4F7]'
                  }`}
                >
                  <span className="text-xs font-extrabold">
                    {t.settings.imageQualityHighTitle}
                  </span>
                  <p
                    className={`mt-1 text-[11px] leading-relaxed ${
                      imageQualityMode === 'high' ? 'text-slate-300' : 'text-slate-600'
                    }`}
                  >
                    {t.settings.imageQualityHighDesc}
                  </p>
                </button>
              </div>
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
