import type {
  ClassGroup,
  EvaluationRecord,
  QualitativeFinalLabel,
  QualitativeGradeCode,
  Student,
} from '../types';
import { normalizeClassKey } from '../config/teacherPermissions';
import { findMatchingStudentEmail, normalizePersonName } from '../data/studentEmailDirectory';
import { QUALITATIVE_FINAL_TO_APPROX_SCORE } from './evaluationTerms';
import { resolveEvaluationSubject } from './subjects';

export const OFFICIAL_TERM_1_DATE = '2026-12-18';

export interface MathOfficialGradeRow {
  student: string;
  ENE: QualitativeGradeCode | null;
  PE: QualitativeGradeCode | null;
  ZE: QualitativeGradeCode | null;
  final: QualitativeFinalLabel;
}

export interface InguruneOfficialGradeRow {
  student: string;
  OJ: QualitativeGradeCode | null;
  OJE: QualitativeGradeCode | null;
  final: QualitativeFinalLabel;
}

/**
 * Official 1. Ebaluazioa grades for LH 6B — Matematika (EXCLUDING JP / attitude).
 * Equivalences: BI = Bikain, OO = Oso ongi, O = Ongi, NA = Nahikoa, GU = Gutxiegi, null = Kalifikatu gabe.
 */
export const LH6B_TERM1_MATEMATIKA_GRADES: MathOfficialGradeRow[] = [
  { student: 'Bejarano Perez, Aimar', ENE: 'BI', PE: 'OO', ZE: 'BI', final: 'Oso ongi' },
  { student: 'Benitez Cuevas, Ander', ENE: 'OO', PE: 'OO', ZE: 'OO', final: 'Oso ongi' },
  { student: 'Bustamante Arauz, Anita Belen', ENE: 'O', PE: 'O', ZE: 'O', final: 'Ongi' },
  { student: 'Callejo López, Paulina', ENE: null, PE: null, ZE: null, final: 'Kalifikatu gabe' },
  { student: 'Casares Lopez, Markel', ENE: 'O', PE: 'O', ZE: 'OO', final: 'Ongi' },
  { student: 'Chirilla Ochoa, Cristian', ENE: 'BI', PE: 'OO', ZE: 'BI', final: 'Oso ongi' },
  { student: 'Fernández Bárcena, Oihan', ENE: 'BI', PE: 'OO', ZE: 'BI', final: 'Oso ongi' },
  { student: 'Garcia Lopez, Leia', ENE: 'BI', PE: 'BI', ZE: 'BI', final: 'Bikain' },
  { student: 'Gonzalez Lopez, Unai', ENE: 'BI', PE: 'BI', ZE: 'BI', final: 'Bikain' },
  { student: 'Laburu Casal, Carlota', ENE: 'BI', PE: 'BI', ZE: 'BI', final: 'Bikain' },
  { student: 'Maestro Bascope, Hector Daniel', ENE: 'BI', PE: 'BI', ZE: 'BI', final: 'Bikain' },
  { student: 'Mardaras Rodriguez, Araien', ENE: 'BI', PE: 'BI', ZE: 'BI', final: 'Bikain' },
  { student: 'Marin Vega, Melany Arianne', ENE: 'O', PE: 'O', ZE: 'NA', final: 'Nahikoa' },
  { student: 'Merino Doblas, Oier', ENE: 'O', PE: 'O', ZE: 'O', final: 'Ongi' },
  { student: 'Mihai, Alexia-María', ENE: 'OO', PE: 'OO', ZE: 'OO', final: 'Oso ongi' },
  { student: 'Molano Angulo, Lucia', ENE: 'OO', PE: 'OO', ZE: 'OO', final: 'Oso ongi' },
  { student: 'Palamidessi Ortega, Izei', ENE: 'O', PE: 'O', ZE: 'O', final: 'Ongi' },
  { student: 'Viña Perez, Nerea', ENE: 'OO', PE: 'O', ZE: 'OO', final: 'Oso ongi' },
  { student: 'Yarvi Casso, Julen', ENE: 'BI', PE: 'BI', ZE: 'OO', final: 'Oso ongi' },
  { student: 'Zehimi Baali, Adam', ENE: 'OO', PE: 'NA', ZE: 'O', final: 'Nahikoa' },
];

/**
 * Official 1. Ebaluazioa grades for LH 6B — Ingurune (EXCLUDING JP / attitude).
 * Indicators: OJ (Oinarrizko Jakintzak) and OJE (Oinarrizko jakintzen erabilera).
 */
export const LH6B_TERM1_INGURUNE_GRADES: InguruneOfficialGradeRow[] = [
  { student: 'Bejarano Perez, Aimar', OJ: 'BI', OJE: 'BI', final: 'Bikain' },
  { student: 'Benitez Cuevas, Ander', OJ: null, OJE: null, final: 'Kalifikatu gabe' },
  { student: 'Bustamante Arauz, Anita Belen', OJ: 'OO', OJE: 'OO', final: 'Oso ongi' },
  { student: 'Callejo López, Paulina', OJ: null, OJE: null, final: 'Kalifikatu gabe' },
  { student: 'Casares Lopez, Markel', OJ: 'O', OJE: 'O', final: 'Nahikoa' },
  { student: 'Chirilla Ochoa, Cristian', OJ: 'OO', OJE: 'OO', final: 'Oso ongi' },
  { student: 'Fernández Bárcena, Oihan', OJ: 'BI', OJE: 'BI', final: 'Bikain' },
  { student: 'Garcia Lopez, Leia', OJ: 'BI', OJE: 'BI', final: 'Bikain' },
  { student: 'Gonzalez Lopez, Unai', OJ: 'BI', OJE: 'BI', final: 'Bikain' },
  { student: 'Laburu Casal, Carlota', OJ: 'BI', OJE: 'BI', final: 'Bikain' },
  { student: 'Maestro Bascope, Hector Daniel', OJ: 'BI', OJE: 'BI', final: 'Bikain' },
  { student: 'Mardaras Rodriguez, Araien', OJ: 'BI', OJE: 'BI', final: 'Bikain' },
  { student: 'Marin Vega, Melany Arianne', OJ: 'O', OJE: 'O', final: 'Ongi' },
  { student: 'Merino Doblas, Oier', OJ: 'GU', OJE: 'GU', final: 'Gutxiegi' },
  { student: 'Mihai, Alexia-María', OJ: 'O', OJE: 'O', final: 'Ongi' },
  { student: 'Molano Angulo, Lucia', OJ: 'OO', OJE: 'OO', final: 'Oso ongi' },
  { student: 'Palamidessi Ortega, Izei', OJ: 'OO', OJE: 'OO', final: 'Oso ongi' },
  { student: 'Viña Perez, Nerea', OJ: 'BI', OJE: 'OO', final: 'Oso ongi' },
  { student: 'Yarvi Casso, Julen', OJ: 'OO', OJE: 'OO', final: 'Oso ongi' },
  { student: 'Zehimi Baali, Adam', OJ: 'OO', OJE: 'OO', final: 'Oso ongi' },
];

function tokenizeName(raw: string): string[] {
  return normalizePersonName(raw.replace(/-/g, ' '))
    .split(' ')
    .filter((tok) => tok.length >= 2);
}

function parseSeedNameParts(seedName: string): {
  surnames: string[];
  firstNames: string[];
  allTokens: string[];
} {
  if (seedName.includes(',')) {
    const [surPart, firstPart] = seedName.split(',', 2);
    const surnames = tokenizeName(surPart);
    const firstNames = tokenizeName(firstPart);
    return { surnames, firstNames, allTokens: [...surnames, ...firstNames] };
  }
  const tokens = tokenizeName(seedName);
  return {
    surnames: tokens.slice(1),
    firstNames: tokens.slice(0, 1),
    allTokens: tokens,
  };
}

function tokensRoughlyMatch(a: string, b: string): boolean {
  if (a === b) return true;
  if (a.length >= 4 && b.length >= 4 && (a.startsWith(b) || b.startsWith(a))) {
    return true;
  }
  return false;
}

/**
 * Resiliently matches a student record from LH 6B against a "Surnames, FirstNames" seed row,
 * handling missing middle names ("Anita" vs "Anita Belen", "Hector" vs "Hector Daniel",
 * "Alexi" vs "Alexia-María"), order differences, accents, and email directory matches.
 */
function findRowForStudent<T extends { student: string }>(
  student: Student,
  rows: T[],
): T | undefined {
  const studentTokens = tokenizeName(student.fullName);
  const studentEmail = (student.email || '').trim().toLowerCase();

  if (studentTokens.length === 0 && !studentEmail) return undefined;

  // Pass 1: exact email match via directory
  if (studentEmail) {
    const byEmail = rows.find((row) => {
      const seedEmail = findMatchingStudentEmail(row.student)?.trim().toLowerCase();
      return Boolean(seedEmail && seedEmail === studentEmail);
    });
    if (byEmail) return byEmail;
  }

  // Pass 2: token-subset match (all tokens of student name exist in seed name or vice versa)
  const subsetMatch = rows.find((row) => {
    const parts = parseSeedNameParts(row.student);
    const allStudentInSeed =
      studentTokens.length >= 2 &&
      studentTokens.every((st) => parts.allTokens.some((pt) => tokensRoughlyMatch(st, pt)));
    const allSeedInStudent =
      parts.allTokens.length >= 2 &&
      parts.allTokens.every((pt) => studentTokens.some((st) => tokensRoughlyMatch(st, pt)));
    return allStudentInSeed || allSeedInStudent;
  });
  if (subsetMatch) return subsetMatch;

  // Pass 3: first surname + first given name match
  return rows.find((row) => {
    const parts = parseSeedNameParts(row.student);
    const primarySurname = parts.surnames[0];
    const primaryFirst = parts.firstNames[0];
    if (!primarySurname || !primaryFirst) return false;
    const hasSurname = studentTokens.some((st) => tokensRoughlyMatch(st, primarySurname));
    const hasFirst = studentTokens.some((st) => tokensRoughlyMatch(st, primaryFirst));
    return hasSurname && hasFirst;
  });
}

function buildMathOfficialEvaluation(
  student: Student,
  row: MathOfficialGradeRow,
): EvaluationRecord {
  const isUngraded = row.final === 'Kalifikatu gabe';
  const summaryParts = [
    `ZE: ${row.ZE ?? '—'}`,
    `ENE: ${row.ENE ?? '—'}`,
    `PE: ${row.PE ?? '—'}`,
    `Azken nota: ${row.final}`,
  ];
  return {
    id: `official-1eb-matematika-${student.id}`,
    studentId: student.id,
    groupId: student.groupId,
    date: OFFICIAL_TERM_1_DATE,
    asignatura: 'matematika',
    modalidad: 'comprension',
    type: 'reading',
    mathAxis: 'zenbakikuntza',
    source: 'official_term_grade',
    inputMode: 'official_term_grade',
    officialIndicators: {
      ZE: row.ZE,
      ENE: row.ENE,
      PE: row.PE,
    },
    qualitativeFinal: row.final,
    isUngraded,
    language: 'eu',
    title: '1. Ebaluazioa · Nota ofiziala (Matematika)',
    overallScore: QUALITATIVE_FINAL_TO_APPROX_SCORE[row.final] ?? 0,
    criteriaScores: {},
    feedbackSummary: summaryParts.join(' · '),
    modelUsed: 'gemini-4-hydrogen',
    createdAt: `${OFFICIAL_TERM_1_DATE}T12:00:00.000Z`,
  };
}

function buildInguruneOfficialEvaluation(
  student: Student,
  row: InguruneOfficialGradeRow,
): EvaluationRecord {
  const isUngraded = row.final === 'Kalifikatu gabe';
  const summaryParts = [
    'Europa eta migrazioak',
    `OJ: ${row.OJ ?? '—'}`,
    `OJE: ${row.OJE ?? '—'}`,
    `Azken nota: ${row.final}`,
  ];
  return {
    id: `official-1eb-ingurune-${student.id}`,
    studentId: student.id,
    groupId: student.groupId,
    date: OFFICIAL_TERM_1_DATE,
    asignatura: 'ingurune',
    modalidad: 'comprension',
    type: 'reading',
    inguruneTopicId: 'europa_migrazioak',
    inguruneTopicTitle: 'Europa eta migrazioak',
    topic: 'Europa eta migrazioak',
    source: 'official_term_grade',
    inputMode: 'official_term_grade',
    officialIndicators: {
      OJ: row.OJ,
      OJE: row.OJE,
    },
    qualitativeFinal: row.final,
    isUngraded,
    language: 'eu',
    title: '1. Ebaluazioa · Europa eta migrazioak (Ingurune)',
    overallScore: QUALITATIVE_FINAL_TO_APPROX_SCORE[row.final] ?? 0,
    criteriaScores: {},
    feedbackSummary: summaryParts.join(' · '),
    modelUsed: 'gemini-4-hydrogen',
    createdAt: `${OFFICIAL_TERM_1_DATE}T12:00:00.000Z`,
  };
}

function officialRecordNeedsSync(
  existing: EvaluationRecord,
  canonical: EvaluationRecord,
): boolean {
  if (existing.qualitativeFinal !== canonical.qualitativeFinal) return true;
  if (existing.overallScore !== canonical.overallScore) return true;
  if (Boolean(existing.isUngraded) !== Boolean(canonical.isUngraded)) return true;
  if (existing.feedbackSummary !== canonical.feedbackSummary) return true;
  if (existing.title !== canonical.title) return true;
  if ((existing.topic ?? undefined) !== (canonical.topic ?? undefined)) return true;
  if ((existing.inguruneTopicId ?? undefined) !== (canonical.inguruneTopicId ?? undefined)) {
    return true;
  }
  if ((existing.inguruneTopicTitle ?? undefined) !== (canonical.inguruneTopicTitle ?? undefined)) {
    return true;
  }
  const exInd = existing.officialIndicators || {};
  const canInd = canonical.officialIndicators || {};
  const keys: Array<keyof NonNullable<EvaluationRecord['officialIndicators']>> = [
    'ZE',
    'ENE',
    'PE',
    'OJ',
    'OJE',
  ];
  for (const k of keys) {
    if ((exInd[k] ?? null) !== (canInd[k] ?? null)) {
      if (exInd[k] !== undefined || canInd[k] !== undefined) return true;
    }
  }
  return false;
}

/**
 * Idempotently preloads & synchronizes official 1. Ebaluazioa qualitative grades for LH 6B
 * (Matematika & Ingurune, date 2026-12-18, source: 'official_term_grade', excluding JP).
 * Never duplicates existing records in Firestore or IndexedDB, and automatically overwrites
 * stale official records when canonical seed values are corrected (e.g. Unai Gonzalez -> Bikain).
 */
export function applyOfficialTermGradesSeed(
  groups: ClassGroup[],
  students: Student[],
): { students: Student[]; addedCount: number } {
  const lh6bGroupIds = new Set(
    groups.filter((g) => normalizeClassKey(g.name) === 'lh6b').map((g) => g.id),
  );
  if (lh6bGroupIds.size === 0 || students.length === 0) {
    return { students, addedCount: 0 };
  }

  let changedCount = 0;
  const nowIso = new Date().toISOString();

  const updatedStudents = students.map((student) => {
    if (!lh6bGroupIds.has(student.groupId)) return student;

    const existingEvals = [...(student.evaluations || [])];
    let studentChanged = false;

    // 1. Matematika official 1. Ebaluazioa record
    const mathRow = findRowForStudent(student, LH6B_TERM1_MATEMATIKA_GRADES);
    if (mathRow) {
      const canonicalMath = buildMathOfficialEvaluation(student, mathRow);
      const mathIdx = existingEvals.findIndex(
        (ev) =>
          ev.id === canonicalMath.id ||
          (ev.source === 'official_term_grade' &&
            ev.date === OFFICIAL_TERM_1_DATE &&
            resolveEvaluationSubject(ev) === 'matematika'),
      );
      if (mathIdx === -1) {
        existingEvals.push(canonicalMath);
        changedCount += 1;
        studentChanged = true;
      } else if (officialRecordNeedsSync(existingEvals[mathIdx], canonicalMath)) {
        existingEvals[mathIdx] = {
          ...existingEvals[mathIdx],
          ...canonicalMath,
          id: existingEvals[mathIdx].id,
        };
        changedCount += 1;
        studentChanged = true;
      }
    }

    // 2. Ingurune official 1. Ebaluazioa record
    const inguruneRow = findRowForStudent(student, LH6B_TERM1_INGURUNE_GRADES);
    if (inguruneRow) {
      const canonicalIng = buildInguruneOfficialEvaluation(student, inguruneRow);
      const ingIdx = existingEvals.findIndex(
        (ev) =>
          ev.id === canonicalIng.id ||
          (ev.source === 'official_term_grade' &&
            ev.date === OFFICIAL_TERM_1_DATE &&
            resolveEvaluationSubject(ev) === 'ingurune'),
      );
      if (ingIdx === -1) {
        existingEvals.push(canonicalIng);
        changedCount += 1;
        studentChanged = true;
      } else if (officialRecordNeedsSync(existingEvals[ingIdx], canonicalIng)) {
        existingEvals[ingIdx] = {
          ...existingEvals[ingIdx],
          ...canonicalIng,
          id: existingEvals[ingIdx].id,
        };
        changedCount += 1;
        studentChanged = true;
      }
    }

    if (!studentChanged) return student;

    return {
      ...student,
      evaluations: existingEvals,
      updatedAt: nowIso,
    };
  });

  return {
    students: changedCount > 0 ? updatedStudents : students,
    addedCount: changedCount,
  };
}
