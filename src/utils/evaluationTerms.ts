import type {
  EvaluationRecord,
  EvaluationTermId,
  Language,
  QualitativeFinalLabel,
  QualitativeGradeCode,
  SubjectId,
} from '../types';
import { resolveMathBlockNumber } from '../config/mathTopics';
import { resolveEvaluationSubject } from './subjects';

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

/**
 * Converts a 0–10 numerical average into the official Basque qualitative code:
 * < 5.0 = GU, 5.0–5.9 = NA, 6.0–6.9 = O, 7.0–8.9 = OO, 9.0–10.0 = BI.
 */
export function scoreToQualitativeCode(score: number): QualitativeGradeCode {
  const rounded = Number(score.toFixed(1));
  if (rounded >= 9.0) return 'BI';
  if (rounded >= 7.0) return 'OO';
  if (rounded >= 6.0) return 'O';
  if (rounded >= 5.0) return 'NA';
  return 'GU';
}

export interface IndicatorCellValue {
  code: QualitativeGradeCode | null;
  isProposal: boolean;
  numericAvg: number | null;
}

export interface TermIndicatorSummary {
  OJ: IndicatorCellValue;
  OJE: IndicatorCellValue;
  ENE: IndicatorCellValue;
  PE: IndicatorCellValue;
  ZE: IndicatorCellValue;
  finalLabel: QualitativeFinalLabel | null;
  finalIsProposal: boolean;
  hasOfficialRecord: boolean;
}

const EMPTY_CELL: IndicatorCellValue = {
  code: null,
  isProposal: false,
  numericAvg: null,
};

function meanScore(values: number[]): number | null {
  if (values.length === 0) return null;
  const sum = values.reduce((acc, v) => acc + v, 0);
  return Number((sum / values.length).toFixed(1));
}

function makeProposalCell(avg: number | null): IndicatorCellValue {
  if (avg === null) return EMPTY_CELL;
  return {
    code: scoreToQualitativeCode(avg),
    isProposal: true,
    numericAvg: avg,
  };
}

function makeOfficialCell(code: QualitativeGradeCode | null | undefined): IndicatorCellValue {
  return {
    code: code ?? null,
    isProposal: false,
    numericAvg: null,
  };
}

function computeWeightedCriteriaScoreOutOf10(
  criteria: Array<{ level: number; weight: number }>
): number | null {
  if (criteria.length === 0) return null;
  const totalWeight = criteria.reduce((acc, c) => acc + (Number(c.weight) || 1), 0);
  if (totalWeight <= 0) return null;
  const earned = criteria.reduce(
    (acc, c) => acc + ((Number(c.level) || 1) / 4) * (Number(c.weight) || 1),
    0
  );
  return Number(((earned / totalWeight) * 10).toFixed(2));
}

/**
 * Computes official or automatically proposed qualitative indicators for Ingurune (OJ, OJE)
 * and Matematika (ENE, PE, ZE) — strictly excluding JP.
 *
 * - 1. Ebaluazioa ('1eb'): ALWAYS prioritizes preloaded official records (`source === 'official_term_grade'`),
 *   never overwriting them with proposals.
 * - 2. Ebaluazioa ('2eb') & 3. Ebaluazioa ('3eb'): automatically proposes GU / NA / O / OO / BI
 *   from the student's tests in that term (`isProposal: true`).
 */
export function computeTermIndicatorSummary(
  evaluations: EvaluationRecord[],
  subject: SubjectId,
  termFilter: TermFilterValue
): TermIndicatorSummary {
  const scoped = (evaluations || []).filter((ev) => {
    if (resolveEvaluationSubject(ev) !== subject) return false;
    if (termFilter !== 'all' && getEvaluationTermByDate(ev.date) !== termFilter) return false;
    return true;
  });

  const officialEval =
    scoped
      .filter((ev) => ev.source === 'official_term_grade')
      .sort((a, b) => b.date.localeCompare(a.date))[0] || null;

  // In 1. Ebaluazioa, strictly prioritize preloaded official records without overwriting them
  if (termFilter === '1eb') {
    const ind = officialEval?.officialIndicators;
    return {
      OJ: makeOfficialCell(ind?.OJ),
      OJE: makeOfficialCell(ind?.OJE),
      ENE: makeOfficialCell(ind?.ENE),
      PE: makeOfficialCell(ind?.PE),
      ZE: makeOfficialCell(ind?.ZE),
      finalLabel: officialEval?.qualitativeFinal ?? null,
      finalIsProposal: false,
      hasOfficialRecord: Boolean(officialEval),
    };
  }

  // Compute proposals from regular (non-official) graded exams in the active scope
  const regularGraded = scoped.filter(
    (ev) => ev.source !== 'official_term_grade' && !ev.isUngraded
  );

  // Ingurune proposals (OJ = knowledge criteria IN6.1–IN6.3, OJE = application criterion IN6.4; fallback overallScore)
  const ojScores: number[] = [];
  const ojeScores: number[] = [];
  if (subject === 'ingurune') {
    for (const ev of regularGraded) {
      const crits = ev.criteriaResults || [];
      if (crits.length >= 2) {
        const ojeCrits = crits.filter(
          (c) =>
            /\.4$/i.test(c.code.trim()) ||
            /oje/i.test(c.code) ||
            /mapa|eskema|praktik|argument/i.test(c.name)
        );
        const ojCrits = crits.filter((c) => !ojeCrits.includes(c));
        const ojVal =
          ojCrits.length > 0
            ? computeWeightedCriteriaScoreOutOf10(ojCrits)
            : Number(ev.overallScore) || 0;
        const ojeVal =
          ojeCrits.length > 0
            ? computeWeightedCriteriaScoreOutOf10(ojeCrits)
            : computeWeightedCriteriaScoreOutOf10([crits[crits.length - 1]]) ??
              (Number(ev.overallScore) || 0);
        if (ojVal !== null) ojScores.push(ojVal);
        if (ojeVal !== null) ojeScores.push(ojeVal);
      } else {
        const s = Number(ev.overallScore) || 0;
        ojScores.push(s);
        ojeScores.push(s);
      }
    }
  }

  // Matematika proposals grouped by axis / block (ENE, PE, ZE)
  const eneScores: number[] = [];
  const peScores: number[] = [];
  const zeScores: number[] = [];
  if (subject === 'matematika') {
    for (const ev of regularGraded) {
      const s = Number(ev.overallScore) || 0;
      const axis =
        ev.mathAxis ||
        (resolveMathBlockNumber(ev) === 2
          ? 'ene'
          : resolveMathBlockNumber(ev) === 3
            ? 'problemak'
            : 'zenbakikuntza');
      if (axis === 'ene') eneScores.push(s);
      else if (axis === 'problemak') peScores.push(s);
      else zeScores.push(s);
    }
  }

  const allNumericAvg = meanScore(regularGraded.map((ev) => Number(ev.overallScore) || 0));

  const proposedOJ = makeProposalCell(meanScore(ojScores));
  const proposedOJE = makeProposalCell(meanScore(ojeScores));
  const proposedENE = makeProposalCell(meanScore(eneScores));
  const proposedPE = makeProposalCell(meanScore(peScores));
  const proposedZE = makeProposalCell(meanScore(zeScores));
  const proposedFinal: QualitativeFinalLabel | null =
    allNumericAvg !== null ? QUALITATIVE_CODE_TO_LABEL[scoreToQualitativeCode(allNumericAvg)] : null;

  // For '2eb' / '3eb': use official record only if one exists in that term, otherwise automatic proposals
  if (termFilter === '2eb' || termFilter === '3eb') {
    if (officialEval) {
      const ind = officialEval.officialIndicators;
      return {
        OJ: makeOfficialCell(ind?.OJ),
        OJE: makeOfficialCell(ind?.OJE),
        ENE: makeOfficialCell(ind?.ENE),
        PE: makeOfficialCell(ind?.PE),
        ZE: makeOfficialCell(ind?.ZE),
        finalLabel: officialEval.qualitativeFinal ?? null,
        finalIsProposal: false,
        hasOfficialRecord: true,
      };
    }
    return {
      OJ: proposedOJ,
      OJE: proposedOJE,
      ENE: proposedENE,
      PE: proposedPE,
      ZE: proposedZE,
      finalLabel: proposedFinal,
      finalIsProposal: proposedFinal !== null,
      hasOfficialRecord: false,
    };
  }

  // termFilter === 'all': prefer official record if present (so 1. Ebaluazioa shows cleanly),
  // falling back to automatic proposals for any indicator without an official value.
  if (officialEval) {
    const ind = officialEval.officialIndicators;
    return {
      OJ: ind?.OJ !== undefined ? makeOfficialCell(ind.OJ) : proposedOJ,
      OJE: ind?.OJE !== undefined ? makeOfficialCell(ind.OJE) : proposedOJE,
      ENE: ind?.ENE !== undefined ? makeOfficialCell(ind.ENE) : proposedENE,
      PE: ind?.PE !== undefined ? makeOfficialCell(ind.PE) : proposedPE,
      ZE: ind?.ZE !== undefined ? makeOfficialCell(ind.ZE) : proposedZE,
      finalLabel: officialEval.qualitativeFinal ?? proposedFinal,
      finalIsProposal: !officialEval.qualitativeFinal && proposedFinal !== null,
      hasOfficialRecord: true,
    };
  }

  return {
    OJ: proposedOJ,
    OJE: proposedOJE,
    ENE: proposedENE,
    PE: proposedPE,
    ZE: proposedZE,
    finalLabel: proposedFinal,
    finalIsProposal: proposedFinal !== null,
    hasOfficialRecord: false,
  };
}
