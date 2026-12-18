import type { InguruneTopicId, Language, SubjectId } from '../types';
export {
  subjectToLanguage,
  languageToSubject,
  skillToModalityEs,
  resolveEvaluationSubject,
  normalizeEvaluationRecord,
  normalizeSavedTestDefinition,
  getSubjectLabel,
  getSubjectBadgeClasses,
  isLanguageSubject,
  isValidSubjectId,
} from '../utils/subjects';

export interface SubjectMeta {
  id: SubjectId;
  icon: 'languages' | 'book-open' | 'leaf' | 'calculator';
  label: Record<Language, string>;
  shortLabel: Record<Language, string>;
  defaultLanguage: Language;
  isLanguage: boolean;
}

export const SUBJECT_LIST: SubjectMeta[] = [
  {
    id: 'euskera',
    icon: 'languages',
    label: { eu: 'Euskara', es: 'Euskera' },
    shortLabel: { eu: 'Euskara', es: 'Euskera' },
    defaultLanguage: 'eu',
    isLanguage: true,
  },
  {
    id: 'castellano',
    icon: 'book-open',
    label: { eu: 'Gaztelania', es: 'Lengua Castellana' },
    shortLabel: { eu: 'Gaztelania', es: 'Castellano' },
    defaultLanguage: 'es',
    isLanguage: true,
  },
  {
    id: 'ingurune',
    icon: 'leaf',
    label: { eu: 'Ingurune', es: 'Ingurune (CC. Naturaleza)' },
    shortLabel: { eu: 'Ingurune', es: 'Ingurune' },
    defaultLanguage: 'eu',
    isLanguage: false,
  },
  {
    id: 'matematika',
    icon: 'calculator',
    label: { eu: 'Matematika', es: 'Matemáticas' },
    shortLabel: { eu: 'Matematika', es: 'Matematika' },
    defaultLanguage: 'eu',
    isLanguage: false,
  },
];

export interface InguruneTopicMeta {
  id: InguruneTopicId;
  title: string;
  shortTitle: string;
  description: Record<Language, string>;
}

export const INGURUNE_TOPICS: InguruneTopicMeta[] = [
  {
    id: 'europa_migrazioak',
    title: 'Europa eta migrazioak',
    shortTitle: 'Europa',
    description: {
      eu: 'Europako geografia politikoa eta fisikoa, Europar Batasuna eta migrazio-mugimenduak.',
      es: 'Geografía política y física de Europa, Unión Europea y movimientos migratorios.',
    },
  },
  {
    id: 'izaki_bizidunak',
    title: 'Izaki bizidunen egitura eta antolaketa',
    shortTitle: 'Izaki bizidunak',
    description: {
      eu: 'Zelula, antolaketa-mailak, 5 erreinuak eta hiru bizi-funtzioak.',
      es: 'La célula, niveles de organización, los 5 reinos y las tres funciones vitales.',
    },
  },
  {
    id: 'energia_elektrizitatea',
    title: 'Energia eta elektrizitatea',
    shortTitle: 'Energia',
    description: {
      eu: 'Energia-iturriak, jasangarritasuna, elektrizitatea, magnetismoa eta zirkuituak.',
      es: 'Fuentes de energía, sostenibilidad, electricidad, magnetismo y circuitos eléctricos.',
    },
  },
  {
    id: 'aro_garaikidea',
    title: 'Aro garaikidea eta Memoria historikoa',
    shortTitle: 'Aro garaikidea',
    description: {
      eu: 'XIX.–XXI. mendeak Euskal Herrian, XX. mendeko aldaketak, memoria historikoa eta bake-kultura.',
      es: 'Siglos XIX–XXI en Euskal Herria, cambios del s. XX, memoria histórica y cultura de paz.',
    },
  },
];

export function getInguruneTopicById(id?: InguruneTopicId | string | null): InguruneTopicMeta | undefined {
  if (!id) return undefined;
  return INGURUNE_TOPICS.find((t) => t.id === id);
}

export function getInguruneTopicTitle(id?: InguruneTopicId | string | null): string {
  return getInguruneTopicById(id)?.title || INGURUNE_TOPICS[0].title;
}

export function getSubjectMeta(id: SubjectId): SubjectMeta {
  return SUBJECT_LIST.find((s) => s.id === id) || SUBJECT_LIST[0];
}
