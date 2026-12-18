import type {
  EvaluationTermId,
  Language,
  QualitativeFinalLabel,
  QualitativeGradeCode,
} from '../types';

export type TermFilterValue = 'all' | EvaluationTermId;

export const EVALUATION_TERMS: EvaluationTermId[] = ['1eb', '2eb', '3eb'];

/**
 * Classifies a test/evaluation date string into an official school term,
 * ignoring the year so it works across any academic course:
 * - 1. Ebaluazioa ('1eb'): September 1 – December 31 (months 9–12)
 * - 2. Ebaluazioa ('2eb'): January 1 – March 31 (months 1–3)
 * - 3. Ebaluazioa ('3eb'): April 1 – June 30 (months 4–6; July/August fallback to 3eb)
 */
export function getEvaluationTermByDate(dateStr?: string | null): EvaluationTermId {
  if (!dateStr || typeof dateStr !== 'string') {
    return '1eb';
  }

  let month: number | null = null;
  const isoMatch = dateStr.trim().match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (isoMatch) {
    month = Number.parseInt(isoMatch[2], 10);
  } else {
    const slashMatch = dateStr.trim().match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})$/);
    if (slashMatch) {
      month = Number.parseInt(slashMatch[2], 10);
    } else {
      const parsed = new Date(dateStr);
      if (!Number.isNaN(parsed.getTime())) {
        month = parsed.getMonth() + 1;
      }
    }
  }

  if (!month || month < 1 || month > 12) {
    return '1eb';
  }

  if (month >= 9 && month <= 12) return '1eb';
  if (month >= 1 && month <= 3) return '2eb';
  return '3eb';
}

export function getTermLabel(
  term: EvaluationTermId,
  lang: Language,
  short = false,
): string {
  if (short) {
    if (term === '1eb') return lang === 'eu' ? '1. Eb.' : '1ª Ev.';
    if (term === '2eb') return lang === 'eu' ? '2. Eb.' : '2ª Ev.';
    return lang === 'eu' ? '3. Eb.' : '3ª Ev.';
  }
  if (term === '1eb') return lang === 'eu' ? '1. Ebaluazioa' : '1. Ebaluazioa (1ª Ev.)';
  if (term === '2eb') return lang === 'eu' ? '2. Ebaluazioa' : '2. Ebaluazioa (2ª Ev.)';
  return lang === 'eu' ? '3. Ebaluazioa' : '3. Ebaluazioa (3ª Ev.)';
}

export function getTermBadgeClasses(term: EvaluationTermId): string {
  switch (term) {
    case '1eb':
      return 'bg-[#111A21]/10 text-[#111A21] border-[#111A21]/15';
    case '2eb':
      return 'bg-[#00D09C]/15 text-[#007D5E] border-[#00D09C]/35';
    case '3eb':
      return 'bg-sky-50 text-sky-700 border-sky-200';
  }
}

export const QUALITATIVE_CODE_TO_LABEL: Record<QualitativeGradeCode, QualitativeFinalLabel> = {
  BI: 'Bikain',
  OO: 'Oso ongi',
  O: 'Ongi',
  NA: 'Nahikoa',
  GU: 'Gutxiegi',
};

export const QUALITATIVE_FINAL_TO_APPROX_SCORE: Record<QualitativeFinalLabel, number> = {
  Bikain: 9.5,
  'Oso ongi': 8.0,
  Ongi: 6.5,
  Nahikoa: 5.5,
  Gutxiegi: 3.5,
  'Kalifikatu gabe': 0,
};

export function getQualitativeBadgeClasses(
  codeOrLabel?: QualitativeGradeCode | QualitativeFinalLabel | string | null,
): string {
  if (!codeOrLabel || codeOrLabel === 'Kalifikatu gabe') {
    return 'bg-[#F2F4F7] text-[#64748B] border-slate-200';
  }
  switch (codeOrLabel) {
    case 'BI':
    case 'Bikain':
      return 'bg-[#E6FBF5] text-[#008563] border-[#00D09C]/40';
    case 'OO':
    case 'Oso ongi':
      return 'bg-[#ECFDF5] text-[#047857] border-emerald-200';
    case 'O':
    case 'Ongi':
      return 'bg-sky-50 text-sky-700 border-sky-200';
    case 'NA':
    case 'Nahikoa':
      return 'bg-amber-50 text-amber-700 border-amber-200';
    case 'GU':
    case 'Gutxiegi':
      return 'bg-[#FEF2F2] text-[#DC2626] border-[#E55353]/30';
    default:
      return 'bg-[#F2F4F7] text-[#475569] border-slate-200';
  }
}

export function getQualitativeTooltip(
  code?: QualitativeGradeCode | null,
): string {
  if (!code) return 'Kalifikatu gabe';
  return `${code} — ${QUALITATIVE_CODE_TO_LABEL[code]}`;
}
