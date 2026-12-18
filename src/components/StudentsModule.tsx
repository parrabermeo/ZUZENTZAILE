import React, { useEffect, useMemo, useState } from 'react';
import {
  Users,
  UserPlus,
  Sparkles,
  Search,
  FolderPlus,
  Pencil,
  Trash2,
  Eye,
  Wand2,
  ChevronDown,
  ChevronUp,
  Mail,
  AlertTriangle,
  TrendingUp,
  TrendingDown,
  Minus,
  Leaf,
  Calculator,
  Languages,
  BookOpen,
} from 'lucide-react';
import type {
  ClassGroup,
  GroupColor,
  InguruneTopicId,
  Language,
  OfficialTermIndicators,
  QualitativeFinalLabel,
  QualitativeGradeCode,
  Student,
  SubjectId,
} from '../types';
import { getTagDisplay, type Translations } from '../i18n/translations';
import { computeStudentTrend, type StudentTrendResult } from '../utils/analytics';
import { getScoreBadgeClasses } from '../utils/scoreStyles';
import {
  getSubjectBadgeClasses,
  getSubjectLabel,
  resolveEvaluationSubject,
} from '../utils/subjects';
import { INGURUNE_TOPICS } from '../config/subjects';
import { compareStudentsBySurname } from '../utils/studentSort';
import {
  EVALUATION_TERMS,
  getEvaluationTermByDate,
  getQualitativeBadgeClasses,
  getQualitativeTooltip,
  getTermLabel,
  type TermFilterValue,
} from '../utils/evaluationTerms';
import {
  getAllowedGroupsForSubject,
  getAllowedSubjectsForClass,
  getAllowedSubjectsForTeacher,
} from '../config/teacherPermissions';
import { SmartImporterModal } from './SmartImporterModal';
import { StudentFormModal, type StudentFormSaveData } from './StudentFormModal';
import { ClassGroupModal } from './ClassGroupModal';

interface StudentsModuleProps {
  groups: ClassGroup[];
  students: Student[];
  teacherEmail?: string | null;
  activeSubjectFilter?: SubjectId | 'all';
  lang: Language;
  t: Translations;
  onAddGroup: (data: { name: string; academicYear: string; color: GroupColor }) => void;
  onUpdateGroup: (
    groupId: string,
    data: { name: string; academicYear: string; color: GroupColor }
  ) => void;
  onDeleteGroup: (groupId: string) => void;
  onAddStudent: (data: StudentFormSaveData) => void;
  onUpdateStudent: (studentId: string, data: StudentFormSaveData) => void;
  onDeleteStudent: (studentId: string) => void;
  onImportStudents: (newStudents: Student[]) => void;
  onLoadSampleClassroom: () => void;
  onOpenStudentDossier: (studentId: string) => void;
}

interface StudentMetricsSummary {
  totalEvals: number;
  globalAvg: number | null;
  readingAvg: number | null;
  writingAvg: number | null;
  mathZenbAvg: number | null;
  mathEneAvg: number | null;
  mathProbAvg: number | null;
  officialFinal: QualitativeFinalLabel | null;
  officialIndicators: OfficialTermIndicators | null;
  inguruneTopicAvgs: Array<{
    topicId: InguruneTopicId;
    shortTitle: string;
    avg: number;
  }>;
  trend: StudentTrendResult;
}

const GROUP_DOT_CLASSES: Record<GroupColor, string> = {
  teal: 'bg-teal-500',
  indigo: 'bg-indigo-500',
  emerald: 'bg-emerald-500',
  amber: 'bg-amber-500',
  sky: 'bg-sky-500',
  rose: 'bg-rose-500',
};

function getAvatarBg(name: string): string {
  const palette = [
    'bg-[#111A21] text-[#00D09C]',
    'bg-[#00D09C]/20 text-[#0B5A46]',
    'bg-[#18222B] text-white',
    'bg-[#00A87E]/15 text-[#008663]',
  ];
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = name.charCodeAt(i) + ((hash << 5) - hash);
  }
  return palette[Math.abs(hash) % palette.length];
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

function avgScores(nums: number[]): number | null {
  if (nums.length === 0) return null;
  const sum = nums.reduce((acc, v) => acc + v, 0);
  return Number((sum / nums.length).toFixed(1));
}

function computeMetricsForSubject(
  student: Student,
  subject: SubjectId,
  termFilter: TermFilterValue
): StudentMetricsSummary {
  const evals = (student.evaluations || []).filter((ev) => {
    if (resolveEvaluationSubject(ev) !== subject) return false;
    if (termFilter !== 'all' && getEvaluationTermByDate(ev.date) !== termFilter) return false;
    return true;
  });

  const officialEval =
    evals
      .filter((ev) => ev.source === 'official_term_grade')
      .sort((a, b) => b.date.localeCompare(a.date))[0] || null;

  const numericEvals = evals.filter(
    (ev) => ev.source !== 'official_term_grade' && !ev.isUngraded
  );

  const allScores = numericEvals.map((ev) => Number(ev.overallScore) || 0);
  const readingScores = numericEvals
    .filter((ev) => ev.type === 'reading')
    .map((ev) => Number(ev.overallScore) || 0);
  const writingScores = numericEvals
    .filter((ev) => ev.type === 'writing')
    .map((ev) => Number(ev.overallScore) || 0);

  const mathZenbScores = numericEvals
    .filter((ev) => (ev.mathAxis || 'zenbakikuntza') === 'zenbakikuntza')
    .map((ev) => Number(ev.overallScore) || 0);
  const mathEneScores = numericEvals
    .filter((ev) => ev.mathAxis === 'ene')
    .map((ev) => Number(ev.overallScore) || 0);
  const mathProbScores = numericEvals
    .filter((ev) => ev.mathAxis === 'problemak')
    .map((ev) => Number(ev.overallScore) || 0);

  const inguruneTopicAvgs: StudentMetricsSummary['inguruneTopicAvgs'] = [];
  if (subject === 'ingurune') {
    for (const topic of INGURUNE_TOPICS) {
      const scores = numericEvals
        .filter((ev) => (ev.inguruneTopicId || 'europa_migrazioak') === topic.id)
        .map((ev) => Number(ev.overallScore) || 0);
      const topicAvg = avgScores(scores);
      if (topicAvg !== null) {
        inguruneTopicAvgs.push({
          topicId: topic.id,
          shortTitle: topic.shortTitle,
          avg: topicAvg,
        });
      }
    }
  }

  return {
    totalEvals: evals.length,
    globalAvg: avgScores(allScores),
    readingAvg: avgScores(readingScores),
    writingAvg: avgScores(writingScores),
    mathZenbAvg: subject === 'matematika' ? avgScores(mathZenbScores) : null,
    mathEneAvg: subject === 'matematika' ? avgScores(mathEneScores) : null,
    mathProbAvg: subject === 'matematika' ? avgScores(mathProbScores) : null,
    officialFinal: officialEval?.qualitativeFinal ?? null,
    officialIndicators: officialEval?.officialIndicators ?? null,
    inguruneTopicAvgs,
    trend: computeStudentTrend(numericEvals),
  };
}

export const StudentsModule: React.FC<StudentsModuleProps> = ({
  groups,
  students,
  teacherEmail,
  activeSubjectFilter = 'all',
  lang,
  t,
  onAddGroup,
  onUpdateGroup,
  onDeleteGroup,
  onAddStudent,
  onUpdateStudent,
  onDeleteStudent,
  onImportStudents,
  onLoadSampleClassroom,
  onOpenStudentDossier,
}) => {
  // Active subject filter for multi-subject classes (e.g. LH 6B: Euskara / Ingurune / Matematika)
  const [activeSubject, setActiveSubject] = useState<SubjectId>(() => {
    if (activeSubjectFilter !== 'all') return activeSubjectFilter;
    return 'euskera';
  });

  useEffect(() => {
    if (activeSubjectFilter !== 'all') {
      setActiveSubject(activeSubjectFilter);
    }
  }, [activeSubjectFilter]);

  const allowedSubjects = useMemo(
    () => getAllowedSubjectsForTeacher(teacherEmail, groups),
    [teacherEmail, groups]
  );

  // When Sidebar focuses Ingurune or Matematika (or a specific subject), restrict visible classes automatically
  const visibleGroups = useMemo(() => {
    if (activeSubjectFilter !== 'all') {
      const restricted = getAllowedGroupsForSubject(teacherEmail, groups, activeSubjectFilter);
      return restricted.length > 0 ? restricted : groups;
    }
    return groups;
  }, [groups, teacherEmail, activeSubjectFilter]);

  // Independent per-class accordion state — ALL collapsed initially by default
  const [expandedGroupIds, setExpandedGroupIds] = useState<Record<string, boolean>>({});
  const [searchQuery, setSearchQuery] = useState('');
  const [termFilter, setTermFilter] = useState<TermFilterValue>('all');

  const [importerOpen, setImporterOpen] = useState(false);
  const [studentModalOpen, setStudentModalOpen] = useState(false);
  const [modalDefaultGroupId, setModalDefaultGroupId] = useState<string>('');
  const [editingStudent, setEditingStudent] = useState<Student | null>(null);
  const [groupModalOpen, setGroupModalOpen] = useState(false);
  const [editingGroup, setEditingGroup] = useState<ClassGroup | null>(null);

  const hasActiveFilter = searchQuery.trim().length > 0;

  const filteredStudentsByGroup = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const map = new Map<string, Student[]>();
    for (const g of groups) {
      map.set(g.id, []);
    }

    for (const s of students) {
      if (q) {
        const match =
          s.fullName.toLowerCase().includes(q) ||
          s.code.toLowerCase().includes(q) ||
          (s.email && s.email.toLowerCase().includes(q)) ||
          s.notes.toLowerCase().includes(q);
        if (!match) continue;
      }
      const list = map.get(s.groupId);
      if (list) {
        list.push(s);
      } else {
        map.set(s.groupId, [s]);
      }
    }

    for (const list of map.values()) {
      list.sort((a, b) => compareStudentsBySurname(a, b, lang));
    }

    return map;
  }, [groups, students, searchQuery, lang]);

  // Resolve the active subject per class according to the signed-in teacher's permissions
  const subjectByGroupId = useMemo(() => {
    const map = new Map<string, SubjectId>();
    for (const g of groups) {
      const allowed = getAllowedSubjectsForClass(teacherEmail, g.name);
      if (allowed.length === 1) {
        map.set(g.id, allowed[0]);
      } else if (allowed.includes(activeSubject)) {
        map.set(g.id, activeSubject);
      } else {
        map.set(g.id, allowed[0] || activeSubject);
      }
    }
    return map;
  }, [groups, teacherEmail, activeSubject]);

  const multiSubjectOptions = useMemo(() => {
    const set = new Set<SubjectId>();
    for (const g of visibleGroups) {
      const allowed = getAllowedSubjectsForClass(teacherEmail, g.name);
      if (allowed.length > 1) {
        allowed.forEach((s) => set.add(s));
      }
    }
    return allowedSubjects.filter((s) => set.has(s));
  }, [visibleGroups, teacherEmail, allowedSubjects]);

  const hasAnyMultiSubjectGroup = multiSubjectOptions.length > 1;

  const metricsByStudentId = useMemo(() => {
    const map = new Map<string, StudentMetricsSummary>();
    for (const st of students) {
      const effectiveSubject = subjectByGroupId.get(st.groupId) || activeSubject;
      map.set(st.id, computeMetricsForSubject(st, effectiveSubject, termFilter));
    }
    return map;
  }, [students, subjectByGroupId, activeSubject, termFilter]);

  const totalCountByGroup = useMemo(() => {
    const counts = new Map<string, number>();
    for (const s of students) {
      counts.set(s.groupId, (counts.get(s.groupId) || 0) + 1);
    }
    return counts;
  }, [students]);

  const totalFilteredCount = useMemo(() => {
    let total = 0;
    for (const list of filteredStudentsByGroup.values()) {
      total += list.length;
    }
    return total;
  }, [filteredStudentsByGroup]);

  const toggleGroupExpanded = (groupId: string) => {
    setExpandedGroupIds((prev) => ({
      ...prev,
      [groupId]: !prev[groupId],
    }));
  };

  const handleConfirmDeleteGroup = (group: ClassGroup) => {
    const count = totalCountByGroup.get(group.id) || 0;
    if (window.confirm(t.students.confirmDeleteGroup(group.name, count))) {
      onDeleteGroup(group.id);
    }
  };

  const handleConfirmDeleteStudent = (student: Student) => {
    if (window.confirm(t.students.confirmDeleteStudent(student.fullName))) {
      onDeleteStudent(student.id);
    }
  };

  const openAddStudentForGroup = (groupId?: string) => {
    setEditingStudent(null);
    setModalDefaultGroupId(groupId || groups[0]?.id || '');
    setStudentModalOpen(true);
  };

  const renderTrendBadge = (trend: StudentTrendResult, compact = false) => {
    if (trend.direction === 'none' || trend.delta === null) {
      return <span className="text-xs font-medium text-slate-300">—</span>;
    }
    const sign = trend.delta > 0 ? `+${trend.delta.toFixed(1)}` : trend.delta.toFixed(1);
    if (trend.direction === 'up') {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-[#00D09C]/15 border border-[#00D09C]/30 px-2.5 py-0.5 text-[11px] font-bold text-[#008663] whitespace-nowrap tabular-nums">
          <TrendingUp className="h-3 w-3 text-[#00A87E] shrink-0" />
          <span>{compact ? sign : `${t.reports.trendUp} (${sign})`}</span>
        </span>
      );
    }
    if (trend.direction === 'down') {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-[#E55353]/12 border border-[#E55353]/25 px-2.5 py-0.5 text-[11px] font-bold text-[#C93B3B] whitespace-nowrap tabular-nums">
          <TrendingDown className="h-3 w-3 text-[#E55353] shrink-0" />
          <span>{compact ? sign : `${t.reports.trendDown} (${sign})`}</span>
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-white border border-[#111A21]/10 px-2.5 py-0.5 text-[11px] font-bold text-slate-600 whitespace-nowrap tabular-nums">
        <Minus className="h-3 w-3 text-slate-400 shrink-0" />
        <span>{compact ? sign : `${t.reports.trendStable} (${sign})`}</span>
      </span>
    );
  };

  const renderScorePill = (score: number | null) => {
    if (score === null) {
      return <span className="text-xs font-semibold text-slate-300">—</span>;
    }
    return (
      <span
        className={`inline-flex items-center justify-center rounded-full border px-2.5 py-0.5 text-xs font-extrabold tabular-nums ${getScoreBadgeClasses(
          score
        )}`}
      >
        {score.toFixed(1)}
      </span>
    );
  };

  const renderQualitativePill = (
    code: QualitativeGradeCode | null | undefined,
    fallbackNumeric: number | null = null
  ) => {
    if (termFilter !== '1eb' && fallbackNumeric !== null) {
      return renderScorePill(fallbackNumeric);
    }
    if (code) {
      return (
        <span
          title={getQualitativeTooltip(code)}
          className={`inline-flex items-center justify-center rounded-full border px-2.5 py-0.5 text-[11px] font-extrabold ${getQualitativeBadgeClasses(
            code
          )}`}
        >
          {code}
        </span>
      );
    }
    if (fallbackNumeric !== null) {
      return renderScorePill(fallbackNumeric);
    }
    return <span className="text-xs font-semibold text-slate-300">—</span>;
  };

  const renderGlobalCell = (metrics: StudentMetricsSummary) => {
    const preferOfficial =
      metrics.officialFinal !== null && (termFilter === '1eb' || metrics.globalAvg === null);
    if (preferOfficial && metrics.officialFinal) {
      const isUngraded = metrics.officialFinal === 'Kalifikatu gabe';
      return (
        <span
          title={metrics.officialFinal}
          className={`inline-flex items-center justify-center rounded-full border px-2 py-0.5 text-[10px] font-extrabold leading-tight text-center ${getQualitativeBadgeClasses(
            metrics.officialFinal
          )}`}
        >
          {isUngraded ? 'KG' : metrics.officialFinal}
        </span>
      );
    }
    return renderScorePill(metrics.globalAvg);
  };

  return (
    <div className="space-y-4">
      {/* Clean Page Header (No Top Summary KPI Cards) */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <h2 className="text-2xl font-extrabold tracking-tight text-[#111A21] flex items-center gap-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl bg-[#111A21] text-[#00D09C]">
              <Users className="h-4.5 w-4.5" />
            </span>
            <span className="truncate">{t.nav.students}</span>
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setEditingGroup(null);
              setGroupModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-full border border-[#111A21]/10 bg-white px-3.5 py-2 text-xs font-bold text-[#111A21] shadow-[0_1px_6px_rgba(17,26,33,0.04)] transition hover:bg-[#F2F4F7] min-h-[38px]"
          >
            <FolderPlus className="h-4 w-4 text-[#00A87E]" />
            <span>{t.students.newGroup}</span>
          </button>
          <button
            type="button"
            onClick={() => openAddStudentForGroup()}
            className="inline-flex items-center gap-1.5 rounded-full bg-[#111A21] px-4 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-[#18222B] min-h-[38px]"
          >
            <UserPlus className="h-4 w-4 text-[#00D09C]" />
            <span>{t.students.addStudent}</span>
          </button>
          <button
            type="button"
            onClick={() => setImporterOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-full bg-[#00D09C] px-4 py-2 text-xs font-extrabold text-[#0B1F1A] shadow-sm shadow-[#00D09C]/25 transition hover:bg-[#00B588] min-h-[38px]"
          >
            <Sparkles className="h-4 w-4" />
            <span>{t.students.smartImport}</span>
          </button>
        </div>
      </div>

      {/* Slim Subject Selector + Term Filter + Quick Search Bar */}
      {students.length > 0 && (
        <div className="space-y-2.5">
          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
            {hasAnyMultiSubjectGroup ? (
              <div
                className="inline-flex flex-wrap items-center gap-1 rounded-2xl sm:rounded-full bg-white p-1 shadow-[0_1px_8px_rgba(17,26,33,0.05)] border border-[#111A21]/[0.06] self-start"
                role="group"
                aria-label={t.subjects.label}
              >
                {multiSubjectOptions.map((subj) => {
                  const selected = activeSubject === subj;
                  const Icon =
                    subj === 'ingurune'
                      ? Leaf
                      : subj === 'matematika'
                        ? Calculator
                        : subj === 'castellano'
                          ? BookOpen
                          : Languages;
                  return (
                    <button
                      key={subj}
                      type="button"
                      onClick={() => setActiveSubject(subj)}
                      className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-extrabold transition ${
                        selected
                          ? subj === 'castellano'
                            ? 'bg-[#111A21] text-white shadow-2xs'
                            : 'bg-[#00D09C] text-[#0B1F1A] shadow-2xs'
                          : 'text-slate-600 hover:text-[#111A21]'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5 shrink-0" />
                      <span>{getSubjectLabel(subj, lang)}</span>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div />
            )}

            <div className="relative w-full sm:max-w-xs">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t.students.searchPlaceholder}
                className="w-full rounded-full border border-[#111A21]/[0.06] bg-white py-2.5 pl-10 pr-4 text-xs font-medium text-[#111A21] placeholder:text-slate-400 shadow-[0_1px_8px_rgba(17,26,33,0.04)] focus:border-[#00D09C] focus:outline-none transition"
              />
            </div>
          </div>

          {/* Term Selector (Guztiak / 1. Ebaluazioa / 2. Ebaluazioa / 3. Ebaluazioa) */}
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-400 mr-1">
              {t.subjects.terms.filterLabel}:
            </span>
            {(['all', ...EVALUATION_TERMS] as TermFilterValue[]).map((termVal) => {
              const active = termFilter === termVal;
              const label =
                termVal === 'all' ? t.subjects.terms.all : getTermLabel(termVal, lang, false);
              return (
                <button
                  key={termVal}
                  type="button"
                  onClick={() => setTermFilter(termVal)}
                  className={`rounded-full px-3 py-1.5 text-xs font-extrabold transition ${
                    active
                      ? 'bg-[#111A21] text-[#00D09C] shadow-xs'
                      : 'bg-white border border-[#111A21]/[0.06] text-slate-600 hover:bg-[#F2F4F7] hover:text-[#111A21]'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Empty Global State (0 students) */}
      {students.length === 0 ? (
        <div className="rounded-3xl bg-white shadow-[0_2px_14px_rgba(17,26,33,0.05)] border border-[#111A21]/[0.05] flex flex-col items-center justify-center px-6 py-14 text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#111A21] text-[#00D09C] mb-3">
            <Users className="h-7 w-7" />
          </div>
          <h3 className="text-base font-extrabold text-[#111A21]">{t.students.emptyTitle}</h3>
          <p className="mt-1 max-w-md text-xs leading-relaxed text-slate-500">
            {t.students.emptyDesc}
          </p>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={() => setImporterOpen(true)}
              className="inline-flex items-center gap-2 rounded-full bg-[#00D09C] px-4.5 py-2.5 text-xs font-extrabold text-[#0B1F1A] shadow-sm hover:bg-[#00B588] transition"
            >
              <Sparkles className="h-4 w-4" />
              {t.students.smartImport}
            </button>
            <button
              type="button"
              onClick={() => openAddStudentForGroup()}
              className="inline-flex items-center gap-2 rounded-full bg-[#111A21] px-4.5 py-2.5 text-xs font-bold text-white hover:bg-[#18222B] transition"
            >
              <UserPlus className="h-4 w-4 text-[#00D09C]" />
              {t.students.addStudent}
            </button>
            <button
              type="button"
              onClick={onLoadSampleClassroom}
              className="inline-flex items-center gap-2 rounded-full border border-[#111A21]/10 bg-[#F2F4F7] px-4.5 py-2.5 text-xs font-bold text-[#111A21] hover:bg-[#E7ECF0] transition"
            >
              <Wand2 className="h-4 w-4 text-[#00A87E]" />
              {t.students.loadSample}
            </button>
          </div>
        </div>
      ) : hasActiveFilter && totalFilteredCount === 0 ? (
        <div className="rounded-3xl bg-white shadow-[0_2px_14px_rgba(17,26,33,0.05)] border border-[#111A21]/[0.05] flex flex-col items-center justify-center px-6 py-12 text-center">
          <p className="text-sm font-extrabold text-[#111A21]">{t.students.noResultsTitle}</p>
          <p className="mt-1 text-xs text-slate-500">{t.students.noResultsDesc}</p>
          <button
            type="button"
            onClick={() => setSearchQuery('')}
            className="mt-4 rounded-full bg-[#111A21] px-4 py-2 text-xs font-bold text-white hover:bg-[#18222B]"
          >
            {t.students.clearFilters}
          </button>
        </div>
      ) : (
        /* Direct Collapsible Class Accordion List (All Collapsed Initially by Default) */
        <div className="space-y-3">
          {visibleGroups.map((group) => {
            const classStudents = filteredStudentsByGroup.get(group.id) || [];
            const totalInClass = totalCountByGroup.get(group.id) || 0;
            const grpSubject = subjectByGroupId.get(group.id) || activeSubject;
            const isMathClass = grpSubject === 'matematika';
            const isInguruneClass = grpSubject === 'ingurune';

            if (hasActiveFilter && classStudents.length === 0) {
              return null;
            }

            const isExpanded = hasActiveFilter
              ? true
              : Boolean(expandedGroupIds[group.id]);

            return (
              <section
                key={group.id}
                className="rounded-3xl bg-white shadow-[0_2px_14px_rgba(17,26,33,0.05)] border border-[#111A21]/[0.05] overflow-visible transition-all duration-200"
              >
                {/* Class Accordion Header */}
                <div
                  role="button"
                  tabIndex={0}
                  aria-expanded={isExpanded}
                  onClick={() => toggleGroupExpanded(group.id)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      toggleGroupExpanded(group.id);
                    }
                  }}
                  className={`flex flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-6 cursor-pointer select-none transition-colors ${
                    isExpanded
                      ? 'rounded-t-3xl bg-[#111A21] text-white'
                      : 'rounded-3xl bg-white hover:bg-[#F2F4F7]/65 text-[#111A21]'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                        isExpanded
                          ? 'bg-[#00D09C] text-[#0B1F1A]'
                          : 'bg-[#111A21] text-[#00D09C]'
                      }`}
                    >
                      <Users className="h-4 w-4" />
                    </span>
                    <span
                      className={`h-2.5 w-2.5 shrink-0 rounded-full ${GROUP_DOT_CLASSES[group.color]}`}
                    />
                    <div className="flex flex-wrap items-center gap-2 min-w-0">
                      <h3 className="text-base font-extrabold truncate">{group.name}</h3>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold tabular-nums ${
                          isExpanded
                            ? 'bg-[#18222B] text-slate-300'
                            : 'bg-[#F2F4F7] text-slate-600'
                        }`}
                      >
                        {group.academicYear}
                      </span>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-extrabold tabular-nums ${
                          isExpanded
                            ? 'bg-[#00D09C]/20 text-[#00D09C]'
                            : 'bg-[#00D09C]/15 text-[#008663]'
                        }`}
                      >
                        {t.students.studentCount(
                          hasActiveFilter ? classStudents.length : totalInClass
                        )}
                      </span>
                      {(() => {
                        const grpSubject = subjectByGroupId.get(group.id) || activeSubject;
                        return (
                          <span
                            className={`rounded-full border px-2.5 py-0.5 text-[11px] font-extrabold ${
                              isExpanded
                                ? grpSubject === 'euskera'
                                  ? 'border-[#00D09C]/40 bg-[#00D09C]/15 text-[#00D09C]'
                                  : 'border-white/20 bg-white/10 text-white'
                                : getSubjectBadgeClasses(grpSubject)
                            }`}
                          >
                            {getSubjectLabel(grpSubject, lang)}
                          </span>
                        );
                      })()}
                    </div>
                  </div>

                  <div
                    className="flex items-center gap-1.5 shrink-0"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      onClick={() => openAddStudentForGroup(group.id)}
                      title={t.students.addStudent}
                      className={`rounded-full p-2 transition ${
                        isExpanded
                          ? 'bg-[#18222B] text-slate-200 hover:bg-[#00D09C] hover:text-[#0B1F1A]'
                          : 'bg-[#F2F4F7] text-slate-600 hover:bg-[#111A21] hover:text-[#00D09C]'
                      }`}
                    >
                      <UserPlus className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingGroup(group);
                        setGroupModalOpen(true);
                      }}
                      title={t.students.editGroup}
                      className={`rounded-full p-2 transition ${
                        isExpanded
                          ? 'bg-[#18222B] text-slate-200 hover:bg-white/15 hover:text-white'
                          : 'bg-[#F2F4F7] text-slate-600 hover:bg-[#E5EAF0] hover:text-[#111A21]'
                      }`}
                    >
                      <Pencil className="h-4 w-4" />
                    </button>
                    {groups.length > 1 && (
                      <button
                        type="button"
                        onClick={() => handleConfirmDeleteGroup(group)}
                        title={t.students.deleteGroup}
                        className={`rounded-full p-2 transition ${
                          isExpanded
                            ? 'bg-[#18222B] text-slate-300 hover:bg-[#E55353]/25 hover:text-[#FF8C8C]'
                            : 'bg-[#F2F4F7] text-slate-500 hover:bg-[#E55353]/12 hover:text-[#C93B3B]'
                        }`}
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => toggleGroupExpanded(group.id)}
                      aria-label={isExpanded ? 'Collapse class' : 'Expand class'}
                      className={`ml-1 flex h-9 w-9 items-center justify-center rounded-full transition ${
                        isExpanded
                          ? 'bg-[#18222B] text-[#00D09C]'
                          : 'bg-[#F2F4F7] text-[#111A21]'
                      }`}
                    >
                      {isExpanded ? (
                        <ChevronUp className="h-4 w-4" />
                      ) : (
                        <ChevronDown className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                </div>

                {/* Expanded Student Roster with the 5 Subject Metrics (Responsive PC Row + Mobile Card) */}
                {isExpanded && (
                  <div className="bg-white rounded-b-3xl">
                    {classStudents.length === 0 ? (
                      <div className="flex flex-col sm:flex-row items-center justify-between gap-3 px-5 py-6 text-xs text-slate-500">
                        <span>{t.students.noStudentsInClass}</span>
                        <button
                          type="button"
                          onClick={() => openAddStudentForGroup(group.id)}
                          className="inline-flex items-center gap-1.5 rounded-full bg-[#00D09C] px-4 py-2 text-xs font-extrabold text-[#0B1F1A] hover:bg-[#00B588] transition"
                        >
                          <UserPlus className="h-3.5 w-3.5" />
                          {t.students.addStudent}
                        </button>
                      </div>
                    ) : (
                      <div>
                        {/* Sticky Desktop Column Headers (stays pinned right under the 60px top bar while scrolling the class) */}
                        {isMathClass ? (
                          <div className="hidden lg:grid lg:grid-cols-12 items-center gap-3 sticky top-[60px] z-20 bg-white/95 backdrop-blur-sm border-b border-slate-200 px-8 py-2.5 text-[10px] font-extrabold uppercase tracking-wider text-slate-500 shadow-[0_4px_12px_-6px_rgba(17,26,33,0.12)]">
                            <div className="col-span-3">{t.students.columns.student}</div>
                            <div className="col-span-1 text-center">{t.reports.colEvals}</div>
                            <div className="col-span-1 text-center">{t.reports.colGlobal}</div>
                            <div className="col-span-1 text-center">{t.subjects.studentColumns.zenbakikuntza}</div>
                            <div className="col-span-1 text-center">{t.subjects.studentColumns.ene}</div>
                            <div className="col-span-1 text-center">{t.subjects.studentColumns.problemak}</div>
                            <div className="col-span-2 text-center">{t.reports.colTrend}</div>
                            <div className="col-span-2 text-right">{t.students.columns.actions}</div>
                          </div>
                        ) : isInguruneClass ? (
                          <div className="hidden lg:grid lg:grid-cols-12 items-center gap-3 sticky top-[60px] z-20 bg-white/95 backdrop-blur-sm border-b border-slate-200 px-8 py-2.5 text-[10px] font-extrabold uppercase tracking-wider text-slate-500 shadow-[0_4px_12px_-6px_rgba(17,26,33,0.12)]">
                            <div className="col-span-4">{t.students.columns.student}</div>
                            <div className="col-span-1 text-center">{t.reports.colEvals}</div>
                            <div className="col-span-1 text-center">{t.reports.colGlobal}</div>
                            <div className="col-span-1 text-center" title={t.subjects.terms.ojFull}>
                              {t.subjects.studentColumns.oj}
                            </div>
                            <div className="col-span-1 text-center" title={t.subjects.terms.ojeFull}>
                              {t.subjects.studentColumns.oje}
                            </div>
                            <div className="col-span-2 text-center">{t.reports.colTrend}</div>
                            <div className="col-span-2 text-right">{t.students.columns.actions}</div>
                          </div>
                        ) : (
                          <div className="hidden lg:grid lg:grid-cols-12 items-center gap-3 sticky top-[60px] z-20 bg-white/95 backdrop-blur-sm border-b border-slate-200 px-8 py-2.5 text-[10px] font-extrabold uppercase tracking-wider text-slate-500 shadow-[0_4px_12px_-6px_rgba(17,26,33,0.12)]">
                            <div className="col-span-4">{t.students.columns.student}</div>
                            <div className="col-span-1 text-center">{t.reports.colEvals}</div>
                            <div className="col-span-1 text-center">{t.reports.colGlobal}</div>
                            <div className="col-span-1 text-center">{t.reports.colReading}</div>
                            <div className="col-span-1 text-center">{t.reports.colWriting}</div>
                            <div className="col-span-2 text-center">{t.reports.colTrend}</div>
                            <div className="col-span-2 text-right">{t.students.columns.actions}</div>
                          </div>
                        )}

                        <div className="p-3 sm:p-4 space-y-2">
                          {classStudents.map((student) => {
                            const metrics = metricsByStudentId.get(student.id) || {
                              totalEvals: 0,
                              globalAvg: null,
                              readingAvg: null,
                              writingAvg: null,
                              mathZenbAvg: null,
                              mathEneAvg: null,
                              mathProbAvg: null,
                              officialFinal: null,
                              officialIndicators: null,
                              inguruneTopicAvgs: [],
                              trend: { direction: 'none', delta: null } as StudentTrendResult,
                            };

                            return (
                              <div
                                key={student.id}
                                role="button"
                                tabIndex={0}
                                onClick={() => onOpenStudentDossier(student.id)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter' || e.key === ' ') {
                                    e.preventDefault();
                                    onOpenStudentDossier(student.id);
                                  }
                                }}
                                className="group cursor-pointer rounded-2xl bg-[#F2F4F7] border border-transparent px-3.5 py-3.5 sm:px-4 transition hover:bg-white hover:border-[#00D09C]/40 hover:shadow-[0_2px_12px_rgba(17,26,33,0.06)] lg:grid lg:grid-cols-12 lg:items-center lg:gap-3"
                              >
                                {/* Student Identity + Pending Badges + Tags (+ Mobile Actions) */}
                                <div
                                  className={`flex items-start justify-between gap-2 min-w-0 ${
                                    isMathClass ? 'lg:col-span-3' : 'lg:col-span-4'
                                  }`}
                                >
                                  <div className="flex items-center gap-3 min-w-0 flex-1">
                                    <div
                                      className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-xs font-extrabold ${getAvatarBg(
                                        student.fullName
                                      )}`}
                                    >
                                      {getInitials(student.fullName)}
                                    </div>
                                    <div className="min-w-0 space-y-0.5 flex-1">
                                      <div className="flex flex-wrap items-center gap-1.5">
                                        <p className="text-sm font-extrabold text-[#111A21] truncate group-hover:text-[#008663] transition-colors">
                                          {student.fullName}
                                        </p>
                                        {student.pendingSubjects?.euskera && (
                                          <span className="inline-flex items-center gap-0.5 rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-800 shrink-0">
                                            <AlertTriangle className="h-2.5 w-2.5 text-amber-600" />
                                            {t.studentForm.pendingBadgeEu(
                                              student.pendingSubjects.euskera
                                            )}
                                          </span>
                                        )}
                                        {student.pendingSubjects?.lengua && (
                                          <span className="inline-flex items-center gap-0.5 rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-800 shrink-0">
                                            <AlertTriangle className="h-2.5 w-2.5 text-amber-600" />
                                            {t.studentForm.pendingBadgeEs(
                                              student.pendingSubjects.lengua
                                            )}
                                          </span>
                                        )}
                                      </div>

                                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
                                        {student.email && (
                                          <span className="inline-flex items-center gap-1 truncate max-w-[200px]">
                                            <Mail className="h-3 w-3 text-[#00A87E] shrink-0" />
                                            <span className="truncate">{student.email}</span>
                                          </span>
                                        )}
                                        {student.tags.map((tag) => {
                                          const disp = getTagDisplay(tag, lang);
                                          return (
                                            <span
                                              key={tag}
                                              className={`rounded-full border px-1.5 py-0.5 text-[9px] font-semibold ${disp.classes}`}
                                            >
                                              {disp.label}
                                            </span>
                                          );
                                        })}
                                      </div>
                                    </div>
                                  </div>

                                  {/* Mobile-only compact edit/delete buttons */}
                                  <div
                                    className="flex lg:hidden items-center gap-1 shrink-0"
                                    onClick={(e) => e.stopPropagation()}
                                  >
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setEditingStudent(student);
                                        setStudentModalOpen(true);
                                      }}
                                      title={t.students.actions.edit}
                                      className="rounded-full p-1.5 text-slate-400 hover:bg-white hover:text-[#111A21]"
                                    >
                                      <Pencil className="h-3.5 w-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleConfirmDeleteStudent(student)}
                                      title={t.students.actions.delete}
                                      className="rounded-full p-1.5 text-slate-400 hover:bg-[#E55353]/12 hover:text-[#C93B3B]"
                                    >
                                      <Trash2 className="h-3.5 w-3.5" />
                                    </button>
                                  </div>
                                </div>

                                {/* MOBILE / TABLET (< lg): Clean Subject-Specific Responsive Grid (no overflow) */}
                                {isMathClass ? (
                                  <div className="mt-3 grid grid-cols-2 sm:grid-cols-3 gap-2 lg:hidden">
                                    <div className="rounded-xl bg-white px-2.5 py-2 flex items-center justify-between gap-1">
                                      <span className="text-[10px] font-bold uppercase text-slate-400">
                                        {t.reports.colEvals}
                                      </span>
                                      <span className="text-xs font-extrabold text-[#111A21] tabular-nums">
                                        {metrics.totalEvals}
                                      </span>
                                    </div>
                                    <div className="rounded-xl bg-white px-2.5 py-2 flex items-center justify-between gap-1">
                                      <span className="text-[10px] font-bold uppercase text-slate-400">
                                        {t.reports.colGlobal}
                                      </span>
                                      {renderGlobalCell(metrics)}
                                    </div>
                                    <div className="rounded-xl bg-white px-2.5 py-2 flex items-center justify-between gap-1">
                                      <span className="text-[10px] font-bold uppercase text-slate-400">
                                        {t.subjects.studentColumns.zenbakikuntza}
                                      </span>
                                      {renderQualitativePill(
                                        metrics.officialIndicators?.ZE,
                                        metrics.mathZenbAvg
                                      )}
                                    </div>
                                    <div className="rounded-xl bg-white px-2.5 py-2 flex items-center justify-between gap-1">
                                      <span className="text-[10px] font-bold uppercase text-slate-400">
                                        {t.subjects.studentColumns.ene}
                                      </span>
                                      {renderQualitativePill(
                                        metrics.officialIndicators?.ENE,
                                        metrics.mathEneAvg
                                      )}
                                    </div>
                                    <div className="rounded-xl bg-white px-2.5 py-2 flex items-center justify-between gap-1">
                                      <span className="text-[10px] font-bold uppercase text-slate-400">
                                        {t.subjects.studentColumns.problemak}
                                      </span>
                                      {renderQualitativePill(
                                        metrics.officialIndicators?.PE,
                                        metrics.mathProbAvg
                                      )}
                                    </div>
                                    <div className="rounded-xl bg-white px-2.5 py-2 flex items-center justify-between gap-1">
                                      <span className="text-[10px] font-bold uppercase text-slate-400">
                                        {t.reports.colTrend}
                                      </span>
                                      {renderTrendBadge(metrics.trend)}
                                    </div>
                                  </div>
                                ) : isInguruneClass ? (
                                  <div className="mt-3 space-y-2 lg:hidden">
                                    <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                                      <div className="rounded-xl bg-white px-2.5 py-2 flex items-center justify-between sm:flex-col sm:items-center gap-0.5">
                                        <span className="text-[10px] font-bold uppercase text-slate-400">
                                          {t.reports.colEvals}
                                        </span>
                                        <span className="text-xs font-extrabold text-[#111A21] tabular-nums">
                                          {metrics.totalEvals}
                                        </span>
                                      </div>
                                      <div className="rounded-xl bg-white px-2.5 py-2 flex items-center justify-between sm:flex-col sm:items-center gap-0.5">
                                        <span className="text-[10px] font-bold uppercase text-slate-400">
                                          {t.reports.colGlobal}
                                        </span>
                                        {renderGlobalCell(metrics)}
                                      </div>
                                      <div className="rounded-xl bg-white px-2.5 py-2 flex items-center justify-between sm:flex-col sm:items-center gap-0.5">
                                        <span className="text-[10px] font-bold uppercase text-slate-400">
                                          {t.subjects.studentColumns.oj}
                                        </span>
                                        {renderQualitativePill(metrics.officialIndicators?.OJ)}
                                      </div>
                                      <div className="rounded-xl bg-white px-2.5 py-2 flex items-center justify-between sm:flex-col sm:items-center gap-0.5">
                                        <span className="text-[10px] font-bold uppercase text-slate-400">
                                          {t.subjects.studentColumns.oje}
                                        </span>
                                        {renderQualitativePill(metrics.officialIndicators?.OJE)}
                                      </div>
                                      <div className="col-span-2 sm:col-span-1 rounded-xl bg-white px-2.5 py-2 flex items-center justify-between sm:flex-col sm:items-center gap-0.5">
                                        <span className="text-[10px] font-bold uppercase text-slate-400">
                                          {t.reports.colTrend}
                                        </span>
                                        {renderTrendBadge(metrics.trend)}
                                      </div>
                                    </div>
                                    {metrics.inguruneTopicAvgs.length > 0 && (
                                      <div className="flex flex-wrap gap-1.5">
                                        {metrics.inguruneTopicAvgs.map((tp) => (
                                          <span
                                            key={tp.topicId}
                                            className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10px] font-extrabold tabular-nums ${getScoreBadgeClasses(
                                              tp.avg
                                            )}`}
                                          >
                                            <span>{tp.shortTitle}:</span>
                                            <span>{tp.avg.toFixed(1)}</span>
                                          </span>
                                        ))}
                                      </div>
                                    )}
                                  </div>
                                ) : (
                                  <div className="mt-3 grid grid-cols-2 sm:grid-cols-5 gap-2 lg:hidden">
                                    <div className="rounded-xl bg-white px-2.5 py-2 flex items-center justify-between sm:flex-col sm:items-center sm:justify-center gap-0.5">
                                      <span className="text-[10px] font-bold uppercase tracking-wide text-slate-400">
                                        {t.reports.colEvals}
                                      </span>
                                      <span className="text-xs font-extrabold text-[#111A21] tabular-nums">
                                        {metrics.totalEvals}
                                      </span>
                                    </div>

                                    <div className="rounded-xl bg-white px-2.5 py-2 flex items-center justify-between sm:flex-col sm:items-center sm:justify-center gap-0.5">
                                      <span className="text-[10px] font-bold uppercase tracking-wide text-slate-400">
                                        {t.reports.colGlobal}
                                      </span>
                                      {renderScorePill(metrics.globalAvg)}
                                    </div>

                                    <div className="rounded-xl bg-white px-2.5 py-2 flex items-center justify-between sm:flex-col sm:items-center sm:justify-center gap-0.5">
                                      <span className="text-[10px] font-bold uppercase tracking-wide text-slate-400">
                                        {t.reports.colReading}
                                      </span>
                                      {renderScorePill(metrics.readingAvg)}
                                    </div>

                                    <div className="rounded-xl bg-white px-2.5 py-2 flex items-center justify-between sm:flex-col sm:items-center sm:justify-center gap-0.5">
                                      <span className="text-[10px] font-bold uppercase tracking-wide text-slate-400">
                                        {t.reports.colWriting}
                                      </span>
                                      {renderScorePill(metrics.writingAvg)}
                                    </div>

                                    <div className="col-span-2 sm:col-span-1 rounded-xl bg-white px-2.5 py-2 flex items-center justify-between sm:flex-col sm:items-center sm:justify-center gap-0.5">
                                      <span className="text-[10px] font-bold uppercase tracking-wide text-slate-400">
                                        {t.reports.colTrend}
                                      </span>
                                      {renderTrendBadge(metrics.trend)}
                                    </div>
                                  </div>
                                )}

                                {/* DESKTOP (lg+): Aligned Subject Columns + Actions */}
                                <div className="hidden lg:flex lg:col-span-1 justify-center">
                                  <span className="inline-flex items-center gap-1.5 rounded-full bg-white px-2.5 py-0.5 text-xs font-extrabold text-[#111A21] tabular-nums shadow-2xs">
                                    <span
                                      className={`h-1.5 w-1.5 rounded-full ${
                                        metrics.totalEvals > 0 ? 'bg-[#00D09C]' : 'bg-slate-300'
                                      }`}
                                    />
                                    {metrics.totalEvals}
                                  </span>
                                </div>

                                <div className="hidden lg:flex lg:col-span-1 justify-center">
                                  {renderGlobalCell(metrics)}
                                </div>

                                {isMathClass ? (
                                  <>
                                    <div className="hidden lg:flex lg:col-span-1 justify-center">
                                      {renderQualitativePill(
                                        metrics.officialIndicators?.ZE,
                                        metrics.mathZenbAvg
                                      )}
                                    </div>
                                    <div className="hidden lg:flex lg:col-span-1 justify-center">
                                      {renderQualitativePill(
                                        metrics.officialIndicators?.ENE,
                                        metrics.mathEneAvg
                                      )}
                                    </div>
                                    <div className="hidden lg:flex lg:col-span-1 justify-center">
                                      {renderQualitativePill(
                                        metrics.officialIndicators?.PE,
                                        metrics.mathProbAvg
                                      )}
                                    </div>
                                  </>
                                ) : isInguruneClass ? (
                                  <>
                                    <div className="hidden lg:flex lg:col-span-1 justify-center">
                                      {renderQualitativePill(metrics.officialIndicators?.OJ)}
                                    </div>
                                    <div className="hidden lg:flex lg:col-span-1 justify-center">
                                      {renderQualitativePill(metrics.officialIndicators?.OJE)}
                                    </div>
                                  </>
                                ) : (
                                  <>
                                    <div className="hidden lg:flex lg:col-span-1 justify-center">
                                      {renderScorePill(metrics.readingAvg)}
                                    </div>
                                    <div className="hidden lg:flex lg:col-span-1 justify-center">
                                      {renderScorePill(metrics.writingAvg)}
                                    </div>
                                  </>
                                )}

                                <div className="hidden lg:flex lg:col-span-2 justify-center">
                                  {renderTrendBadge(metrics.trend)}
                                </div>

                                <div
                                  className="hidden lg:flex lg:col-span-2 items-center justify-end gap-1"
                                  onClick={(e) => e.stopPropagation()}
                                >
                                  <button
                                    type="button"
                                    onClick={() => onOpenStudentDossier(student.id)}
                                    title={t.students.actions.viewDossier}
                                    className="rounded-full p-2 text-slate-400 hover:bg-[#00D09C]/15 hover:text-[#008663] transition"
                                  >
                                    <Eye className="h-4 w-4" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingStudent(student);
                                      setStudentModalOpen(true);
                                    }}
                                    title={t.students.actions.edit}
                                    className="rounded-full p-2 text-slate-400 hover:bg-[#111A21]/10 hover:text-[#111A21] transition"
                                  >
                                    <Pencil className="h-4 w-4" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleConfirmDeleteStudent(student)}
                                    title={t.students.actions.delete}
                                    className="rounded-full p-2 text-slate-400 hover:bg-[#E55353]/12 hover:text-[#C93B3B] transition"
                                  >
                                    <Trash2 className="h-4 w-4" />
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      )}

      {/* Modals */}
      <SmartImporterModal
        open={importerOpen}
        groups={groups}
        defaultGroupId={groups[0]?.id || ''}
        existingStudents={students}
        lang={lang}
        onClose={() => setImporterOpen(false)}
        onImport={onImportStudents}
        t={t}
      />

      <StudentFormModal
        open={studentModalOpen}
        editingStudent={editingStudent}
        groups={groups}
        defaultGroupId={modalDefaultGroupId || groups[0]?.id || ''}
        lang={lang}
        onClose={() => {
          setStudentModalOpen(false);
          setEditingStudent(null);
        }}
        onSave={(data) => {
          if (editingStudent) {
            onUpdateStudent(editingStudent.id, data);
          } else {
            onAddStudent(data);
          }
        }}
        t={t}
      />

      <ClassGroupModal
        open={groupModalOpen}
        editingGroup={editingGroup}
        onClose={() => {
          setGroupModalOpen(false);
          setEditingGroup(null);
        }}
        onSave={(data) => {
          if (editingGroup) {
            onUpdateGroup(editingGroup.id, data);
          } else {
            onAddGroup(data);
          }
        }}
        t={t}
      />
    </div>
  );
};
