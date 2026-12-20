import type { ClassGroup, EvaluationRecord, SubjectId } from '../types';
import { resolveEvaluationSubject } from '../utils/subjects';

export const AUTHORIZED_TEACHER_EMAILS = [
  'parra.ander@ignacioaldekoa.net',
  'oguiza.aritz@ignacioaldekoa.net',
] as const;

const ALL_SUBJECTS: SubjectId[] = ['euskera', 'castellano', 'ingurune', 'matematika'];

/**
 * Per-teacher visibility and authoring permissions by normalized class key.
 * Each teacher has a unique class assigned per subject:
 * - parra.ander@ignacioaldekoa.net: LH 6A -> Castellano, LH 6B -> Euskera, Ingurune, Matematika
 * - oguiza.aritz@ignacioaldekoa.net: LH 6A -> Euskera, Ingurune, Matematika, LH 6B -> Castellano
 */
const TEACHER_CLASS_SUBJECT_PERMISSIONS: Record<string, Record<string, SubjectId[]>> = {
  'parra.ander@ignacioaldekoa.net': {
    lh6a: ['castellano'],
    lh6b: ['euskera', 'ingurune', 'matematika'],
  },
  'oguiza.aritz@ignacioaldekoa.net': {
    lh6a: ['euskera', 'ingurune', 'matematika'],
    lh6b: ['castellano'],
  },
};

export function getAuthorizedTeacherEmails(): string[] {
  const envRaw =
    typeof import.meta !== 'undefined' &&
    typeof import.meta.env?.VITE_ALLOWED_EMAIL === 'string'
      ? import.meta.env.VITE_ALLOWED_EMAIL
      : '';

  const envList = envRaw
    .split(/[,;\s]+/)
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);

  return Array.from(
    new Set([
      ...AUTHORIZED_TEACHER_EMAILS.map((e) => e.toLowerCase()),
      ...envList,
    ])
  );
}

export function isAuthorizedTeacherEmail(email: string | null | undefined): boolean {
  const clean = (email || '').trim().toLowerCase();
  if (!clean) return false;
  return getAuthorizedTeacherEmails().includes(clean);
}

/**
 * Normalizes class names like "LH 6A", "LH6A", "6. A", "6ºA", "lh 6 a" -> "lh6a"
 * and "LH 6B", "LH6B", "6. B", "6ºB" -> "lh6b".
 */
export function normalizeClassKey(className: string | null | undefined): string {
  const cleaned = (className || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');

  if (!cleaned) return '';
  if (/(?:lh)?6a$/.test(cleaned) || cleaned.includes('6a')) return 'lh6a';
  if (/(?:lh)?6b$/.test(cleaned) || cleaned.includes('6b')) return 'lh6b';
  return cleaned;
}

/**
 * Returns the subjects allowed for the given teacher in a specific class.
 * If a class is not restricted in the matrix (e.g. a newly created LH 6C), returns both subjects.
 */
export function getAllowedSubjectsForClass(
  teacherEmail: string | null | undefined,
  className: string | null | undefined
): SubjectId[] {
  const cleanEmail = (teacherEmail || '').trim().toLowerCase();
  const teacherRules = TEACHER_CLASS_SUBJECT_PERMISSIONS[cleanEmail];
  if (!teacherRules) return ALL_SUBJECTS;

  const classKey = normalizeClassKey(className);
  if (!classKey) return ALL_SUBJECTS;

  const allowed = teacherRules[classKey];
  if (!allowed || allowed.length === 0) {
    return ALL_SUBJECTS;
  }
  return allowed;
}

/**
 * Checks whether the signed-in teacher can view/manage a specific (class, subject) combination.
 */
export function canTeacherViewClassSubject(
  teacherEmail: string | null | undefined,
  className: string | null | undefined,
  subject: SubjectId
): boolean {
  return getAllowedSubjectsForClass(teacherEmail, className).includes(subject);
}

/**
 * Resolves the group name from a list of ClassGroups and checks whether the signed-in
 * teacher is allowed to view/count the given EvaluationRecord.
 */
export function canTeacherViewEvaluation(
  teacherEmail: string | null | undefined,
  evaluation: Pick<EvaluationRecord, 'asignatura' | 'language' | 'groupId'>,
  groups: ClassGroup[],
  fallbackGroupId?: string
): boolean {
  const effectiveGroupId = evaluation.groupId || fallbackGroupId;
  const grp = effectiveGroupId ? groups.find((g) => g.id === effectiveGroupId) : undefined;
  const subject = resolveEvaluationSubject(evaluation);
  return canTeacherViewClassSubject(teacherEmail, grp?.name, subject);
}

/**
 * Returns the subset of groups where the signed-in teacher is allowed to work in `subject`.
 */
export function getAllowedGroupsForSubject(
  teacherEmail: string | null | undefined,
  groups: ClassGroup[],
  subject: SubjectId
): ClassGroup[] {
  return groups.filter((g) => canTeacherViewClassSubject(teacherEmail, g.name, subject));
}

/**
 * Resolves the single automatically-assigned ClassGroup for a teacher + subject pair:
 * - Ander: LH 6B -> Euskara/Ingurune/Matematika; LH 6A -> Castellano
 * - Aritz: LH 6A -> Euskara/Ingurune/Matematika; LH 6B -> Castellano
 */
export function getAssignedGroupForSubject(
  teacherEmail: string | null | undefined,
  groups: ClassGroup[],
  subject: SubjectId
): ClassGroup | null {
  const allowed = getAllowedGroupsForSubject(teacherEmail, groups, subject);
  if (allowed.length > 0) return allowed[0];
  return groups[0] || null;
}

/**
 * Returns all unique subjects the signed-in teacher is allowed to access across their classes,
 * preserving canonical order (`euskera`, `castellano`, `ingurune`, `matematika`).
 */
export function getAllowedSubjectsForTeacher(
  teacherEmail: string | null | undefined,
  groups: ClassGroup[]
): SubjectId[] {
  const cleanEmail = (teacherEmail || '').trim().toLowerCase();
  const teacherRules = TEACHER_CLASS_SUBJECT_PERMISSIONS[cleanEmail];
  const allowedSet = new Set<SubjectId>();

  if (groups.length > 0) {
    for (const g of groups) {
      for (const s of getAllowedSubjectsForClass(teacherEmail, g.name)) {
        allowedSet.add(s);
      }
    }
  } else if (teacherRules) {
    for (const list of Object.values(teacherRules)) {
      for (const s of list) allowedSet.add(s);
    }
  } else {
    ALL_SUBJECTS.forEach((s) => allowedSet.add(s));
  }

  return ALL_SUBJECTS.filter((s) => allowedSet.has(s));
}
