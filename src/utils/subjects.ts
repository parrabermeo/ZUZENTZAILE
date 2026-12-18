import type {
  EvaluationRecord,
  Language,
  ModalityEs,
  SavedTestDefinition,
  SkillMode,
  SubjectId,
} from '../types';

export function isValidSubjectId(value: unknown): value is SubjectId {
  return (
    value === 'euskera' ||
    value === 'castellano' ||
    value === 'ingurune' ||
    value === 'matematika'
  );
}

export function isLanguageSubject(subject: SubjectId): boolean {
  return subject === 'euskera' || subject === 'castellano';
}

export function subjectToLanguage(subject: SubjectId): Language {
  return subject === 'castellano' ? 'es' : 'eu';
}

export function languageToSubject(lang: Language): SubjectId {
  return lang === 'es' ? 'castellano' : 'euskera';
}

export function skillToModalityEs(skill: SkillMode): ModalityEs {
  return skill === 'reading' ? 'comprension' : 'expresion';
}

export function resolveEvaluationSubject(
  ev: Pick<EvaluationRecord, 'asignatura' | 'language'>
): SubjectId {
  if (isValidSubjectId(ev.asignatura)) {
    return ev.asignatura;
  }
  return ev.language === 'es' ? 'castellano' : 'euskera';
}

/**
 * Guarantees that every saved EvaluationRecord has canonical, strictly matching
 * `asignatura`, `language`, `type`, `modalidad`, and `typology` fields so
 * StudentDossierView (Ikasleak) and TestHistoryModule (Proben Historiala)
 * always classify and display it identically.
 */
export function normalizeEvaluationRecord(record: EvaluationRecord): EvaluationRecord {
  const asignatura = resolveEvaluationSubject(record);
  const language = subjectToLanguage(asignatura);
  const type: SkillMode = record.type === 'writing' ? 'writing' : 'reading';
  const modalidad = skillToModalityEs(type);
  const typology =
    isLanguageSubject(asignatura) && type === 'writing'
      ? record.typology || 'narrative'
      : undefined;
  const hasLocalImage = Boolean(
    record.hasLocalImage ||
      (record.pruebaImagenes && record.pruebaImagenes.length > 0) ||
      (record.studentImages && record.studentImages.length > 0)
  );

  return {
    ...record,
    title: record.title.trim(),
    asignatura,
    language,
    type,
    modalidad,
    typology,
    hasLocalImage: hasLocalImage || undefined,
  };
}

export function normalizeSavedTestDefinition(test: SavedTestDefinition): SavedTestDefinition {
  const asignatura: SubjectId = isValidSubjectId(test.asignatura)
    ? test.asignatura
    : languageToSubject(test.language);
  const language = subjectToLanguage(asignatura);
  const type: SkillMode = test.type === 'writing' ? 'writing' : 'reading';
  const modalidad = skillToModalityEs(type);
  const typology =
    isLanguageSubject(asignatura) && type === 'writing'
      ? test.typology || 'narrative'
      : undefined;
  const hasLocalImage = Boolean(
    test.hasLocalImage || (test.pruebaImagenes && test.pruebaImagenes.length > 0)
  );

  return {
    ...test,
    title: test.title.trim(),
    asignatura,
    language,
    type,
    modalidad,
    typology,
    hasLocalImage: hasLocalImage || undefined,
  };
}

export function getSubjectLabel(subject: SubjectId, uiLang: Language): string {
  if (subject === 'euskera') {
    return uiLang === 'eu' ? 'Euskara' : 'Euskera';
  }
  if (subject === 'castellano') {
    return uiLang === 'eu' ? 'Gaztelania' : 'Lengua Castellana';
  }
  if (subject === 'ingurune') {
    return uiLang === 'eu' ? 'Ingurune' : 'Ingurune (CC. Naturaleza)';
  }
  return uiLang === 'eu' ? 'Matematika' : 'Matematika';
}

export function getSubjectBadgeClasses(subject: SubjectId): string {
  if (subject === 'euskera') {
    return 'bg-[#00D09C]/15 text-[#008663] border-[#00D09C]/30';
  }
  if (subject === 'ingurune') {
    return 'bg-emerald-50 text-emerald-800 border-emerald-300/70';
  }
  if (subject === 'matematika') {
    return 'bg-amber-50 text-amber-900 border-amber-300/70';
  }
  return 'bg-[#111A21] text-white border-[#111A21]';
}
