import type { Language, Student } from '../types';

type SortableStudentLike = Pick<Student, 'fullName'> & {
  name?: string;
  lastName?: string;
  surname?: string;
};

/**
 * Extracts a surname sort key for alphabetical ordering:
 * 1. If `lastName` or `surname` is populated on the student object, uses it.
 * 2. If the full name uses "Surname(s), FirstName" format, uses the part before the comma.
 * 3. Otherwise extracts everything after the first word (`name.trim().split(/\s+/).slice(1).join(' ')`),
 *    falling back to the full name when only one word exists.
 */
export function getSurnameSortKey(student: SortableStudentLike): string {
  const explicitSurname = (student.lastName || student.surname || '').trim();
  if (explicitSurname) return explicitSurname;

  const rawName = (student.fullName || student.name || '').trim();
  if (!rawName) return '';

  if (rawName.includes(',')) {
    const beforeComma = rawName.split(',')[0].trim();
    if (beforeComma) return beforeComma;
  }

  const parts = rawName.split(/\s+/).filter(Boolean);
  if (parts.length > 1) {
    return parts.slice(1).join(' ');
  }
  return rawName;
}

function getGivenNameTieBreaker(student: SortableStudentLike): string {
  const rawName = (student.fullName || student.name || '').trim();
  if (!rawName) return '';
  if (rawName.includes(',')) {
    const afterComma = rawName.split(',').slice(1).join(' ').trim();
    if (afterComma) return afterComma;
  }
  return rawName.split(/\s+/)[0] || rawName;
}

/**
 * Compares two students alphabetically by surname (ignoring case and accents via `sensitivity: 'base'`),
 * breaking ties by given name.
 */
export function compareStudentsBySurname(
  a: SortableStudentLike,
  b: SortableStudentLike,
  lang: Language = 'es'
): number {
  const locale = lang === 'eu' ? 'eu' : 'es';
  const surnameCmp = getSurnameSortKey(a).localeCompare(getSurnameSortKey(b), locale, {
    sensitivity: 'base',
  });
  if (surnameCmp !== 0) return surnameCmp;

  return getGivenNameTieBreaker(a).localeCompare(getGivenNameTieBreaker(b), locale, {
    sensitivity: 'base',
  });
}
