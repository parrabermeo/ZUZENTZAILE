import React from 'react';
import { BookOpenCheck, ShieldCheck, AlertCircle, Loader2, Cloud, Smartphone, Globe } from 'lucide-react';
import type { Language } from '../types';
import type { Translations } from '../i18n/translations';

interface LoginScreenProps {
  lang: Language;
  loading: boolean;
  signingIn: boolean;
  errorMessage: string | null;
  onSignInWithGoogle: () => void;
  onChangeLanguage: (lang: Language) => void;
  t: Translations;
}

export const LoginScreen: React.FC<LoginScreenProps> = ({
  lang,
  loading,
  signingIn,
  errorMessage,
  onSignInWithGoogle,
  onChangeLanguage,
  t,
}) => {
  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-[#111A21] px-4 py-8 relative overflow-hidden">
      {/* Subtle mint ambient glow */}
      <div className="pointer-events-none absolute -top-32 left-1/2 -translate-x-1/2 h-80 w-80 rounded-full bg-[#00D09C]/15 blur-3xl" />

      {/* Top-right language toggle */}
      <div className="fixed top-4 right-4 z-10">
        <div
          className="inline-flex items-center rounded-full border border-white/10 bg-[#18222B]/90 backdrop-blur-xs p-1 shadow-sm"
          role="group"
          aria-label={t.sidebar.language}
        >
          <Globe className="ml-2 mr-1 h-3.5 w-3.5 text-slate-400" />
          <button
            type="button"
            onClick={() => onChangeLanguage('eu')}
            className={`rounded-full px-3 py-1 text-xs font-bold transition-all ${
              lang === 'eu'
                ? 'bg-[#00D09C] text-[#0B1F1A] shadow-2xs'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            EU
          </button>
          <button
            type="button"
            onClick={() => onChangeLanguage('es')}
            className={`rounded-full px-3 py-1 text-xs font-bold transition-all ${
              lang === 'es'
                ? 'bg-[#00D09C] text-[#0B1F1A] shadow-2xs'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            ES
          </button>
        </div>
      </div>

      <div className="relative z-10 w-full max-w-md rounded-3xl bg-white p-7 sm:p-9 shadow-2xl shadow-black/30 space-y-6">
        {/* Brand mark */}
        <div className="flex flex-col items-center text-center space-y-3">
          <div className="flex h-15 w-15 items-center justify-center rounded-2xl bg-[#111A21] text-[#00D09C] shadow-lg shadow-[#111A21]/20">
            <BookOpenCheck className="h-7 w-7" />
          </div>
          <div>
            <span className="inline-flex items-center rounded-full bg-[#00D09C]/15 border border-[#00D09C]/30 px-3 py-0.5 text-[11px] font-bold text-[#008663]">
              {t.curriculumBadge}
            </span>
            <h1 className="mt-3 text-xl sm:text-2xl font-extrabold tracking-tight text-[#111A21]">
              {t.appName} LH6
            </h1>
            <p className="mt-1.5 text-xs sm:text-sm leading-relaxed text-slate-500">
              {t.auth.subtitle}
            </p>
          </div>
        </div>

        {/* Cloud sync feature pills */}
        <div className="grid grid-cols-2 gap-2.5">
          <div className="flex items-center gap-2.5 rounded-2xl bg-[#F2F4F7] px-3.5 py-3">
            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-xl bg-[#111A21] text-[#00D09C]">
              <Cloud className="h-3.5 w-3.5" />
            </div>
            <span className="text-[11px] font-bold text-[#111A21] leading-tight">
              {t.auth.cloudSyncFeature}
            </span>
          </div>
          <div className="flex items-center gap-2.5 rounded-2xl bg-[#F2F4F7] px-3.5 py-3">
            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-xl bg-[#00D09C]/20 text-[#008663]">
              <Smartphone className="h-3.5 w-3.5" />
            </div>
            <span className="text-[11px] font-bold text-[#111A21] leading-tight">
              {t.auth.mobileCameraFeature}
            </span>
          </div>
        </div>

        {/* Error banner (unauthorized account or auth failure) */}
        {errorMessage && (
          <div className="flex items-start gap-2.5 rounded-2xl border border-[#E55353]/25 bg-[#E55353]/10 px-4 py-3 text-xs text-[#C93B3B]">
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-[#E55353]" />
            <span className="leading-relaxed font-semibold break-words">{errorMessage}</span>
          </div>
        )}

        {/* Primary Google Sign-In CTA */}
        {loading ? (
          <div className="flex items-center justify-center gap-2.5 py-4 text-xs font-semibold text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin text-[#00A87E]" />
            <span>{t.auth.checkingSession}</span>
          </div>
        ) : (
          <button
            type="button"
            disabled={signingIn}
            onClick={onSignInWithGoogle}
            className="w-full min-h-[50px] inline-flex items-center justify-center gap-3 rounded-full bg-[#111A21] px-6 py-3 text-sm font-bold text-white shadow-md shadow-[#111A21]/15 hover:bg-[#18222B] active:scale-[0.99] transition disabled:opacity-60"
          >
            {signingIn ? (
              <Loader2 className="h-5 w-5 animate-spin text-[#00D09C] shrink-0" />
            ) : (
              <svg className="h-5 w-5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="#4285F4"
                  d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
                />
                <path
                  fill="#34A853"
                  d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"
                />
                <path
                  fill="#EA4335"
                  d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
                />
              </svg>
            )}
            <span>{signingIn ? t.auth.signingIn : t.auth.signInGoogleBtn}</span>
          </button>
        )}

        <div className="flex items-center justify-center gap-1.5 text-[11px] text-slate-400 pt-1">
          <ShieldCheck className="h-3.5 w-3.5 text-[#00A87E] shrink-0" />
          <span>{t.auth.privateAccessNote}</span>
        </div>
      </div>
    </div>
  );
};
