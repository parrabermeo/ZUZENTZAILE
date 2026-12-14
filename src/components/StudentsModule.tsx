import React, { useMemo, useState } from 'react';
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
} from 'lucide-react';
import type { ClassGroup, GroupColor, Language, Student, SubjectId } from '../types';
import { getTagDisplay, type Translations } from '../i18n/translations';
import { computeStudentTrend, type StudentTrendResult } from '../utils/analytics';
import { getScoreBadgeClasses } from '../utils/scoreStyles';
import {
  getSubjectBadgeClasses,
  getSubjectLabel,
  resolveEvaluationSubject,
} from '../utils/subjects';
import { compareStudentsBySurname } from '../utils/studentSort';
import { getAllowedSubjectsForClass } from '../config/teacherPermissions';
import { SmartImporterModal } from './SmartImporterModal';
import { StudentFormModal, type StudentFormSaveData } from './StudentFormModal';
import { ClassGroupModal } from './ClassGroupModal';

interface StudentsModuleProps {
  groups: ClassGroup[];
  students: Student[];
  teacherEmail?: string | null;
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
    'bg-teal-100 text-teal-800',
    'bg-indigo-100 text-indigo-800',
    'bg-emerald-100 text-emerald-800',
    'bg-sky-100 text-sky-800',
    'bg-amber-100 text-amber-800',
    'bg-violet-100 text-violet-800',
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

function computeMetricsForSubject(student: Student, subject: SubjectId): StudentMetricsSummary {
  const evals = (student.evaluations || []).filter(
    (ev) => resolveEvaluationSubject(ev) === subject
  );
  const allScores = evals.map((ev) => Number(ev.overallScore) || 0);
  const readingScores = evals
    .filter((ev) => ev.type === 'reading')
    .map((ev) => Number(ev.overallScore) || 0);
  const writingScores = evals
    .filter((ev) => ev.type === 'writing')
    .map((ev) => Number(ev.overallScore) || 0);

  return {
    totalEvals: evals.length,
    globalAvg: avgScores(allScores),
    readingAvg: avgScores(readingScores),
    writingAvg: avgScores(writingScores),
    trend: computeStudentTrend(evals),
  };
}

export const StudentsModule: React.FC<StudentsModuleProps> = ({
  groups,
  students,
  teacherEmail,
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
  // Active subject filter for the 5 per-student indicators (defaults to Euskera unless only Castellano exists)
  const [activeSubject, setActiveSubject] = useState<SubjectId>(() => {
    let hasEu = false;
    let hasEs = false;
    for (const st of students) {
      for (const ev of st.evaluations || []) {
        if (resolveEvaluationSubject(ev) === 'euskera') hasEu = true;
        else hasEs = true;
      }
    }
    return !hasEu && hasEs ? 'castellano' : 'euskera';
  });

  // Independent per-class accordion state — ALL collapsed initially by default
  const [expandedGroupIds, setExpandedGroupIds] = useState<Record<string, boolean>>({});
  const [searchQuery, setSearchQuery] = useState('');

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
      map.set(g.id, allowed.length === 1 ? allowed[0] : activeSubject);
    }
    return map;
  }, [groups, teacherEmail, activeSubject]);

  const hasAnyMultiSubjectGroup = useMemo(
    () => groups.some((g) => getAllowedSubjectsForClass(teacherEmail, g.name).length > 1),
    [groups, teacherEmail]
  );

  const metricsByStudentId = useMemo(() => {
    const map = new Map<string, StudentMetricsSummary>();
    for (const st of students) {
      const effectiveSubject = subjectByGroupId.get(st.groupId) || activeSubject;
      map.set(st.id, computeMetricsForSubject(st, effectiveSubject));
    }
    return map;
  }, [students, subjectByGroupId, activeSubject]);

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
        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[11px] font-bold text-emerald-800 whitespace-nowrap">
          <TrendingUp className="h-3 w-3 text-emerald-600 shrink-0" />
          <span>{compact ? sign : `${t.reports.trendUp} (${sign})`}</span>
        </span>
      );
    }
    if (trend.direction === 'down') {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 border border-rose-200 px-2 py-0.5 text-[11px] font-bold text-rose-800 whitespace-nowrap">
          <TrendingDown className="h-3 w-3 text-rose-600 shrink-0" />
          <span>{compact ? sign : `${t.reports.trendDown} (${sign})`}</span>
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 border border-slate-200 px-2 py-0.5 text-[11px] font-bold text-slate-700 whitespace-nowrap">
        <Minus className="h-3 w-3 text-slate-500 shrink-0" />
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
        className={`inline-flex items-center justify-center rounded-lg border px-2 py-0.5 text-xs font-extrabold tabular-nums ${getScoreBadgeClasses(
          score
        )}`}
      >
        {score.toFixed(1)}
      </span>
    );
  };

  return (
    <div className="space-y-4">
      {/* Clean Page Header (No Top Summary KPI Cards) */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <h2 className="text-2xl font-extrabold tracking-tight text-slate-900 flex items-center gap-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700">
              <Users className="h-5 w-5" />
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
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 shadow-2xs transition hover:border-emerald-300 hover:bg-emerald-50/40 min-h-[38px]"
          >
            <FolderPlus className="h-4 w-4 text-emerald-600" />
            <span>{t.students.newGroup}</span>
          </button>
          <button
            type="button"
            onClick={() => openAddStudentForGroup()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-white px-3.5 py-2 text-xs font-semibold text-emerald-800 shadow-2xs transition hover:bg-emerald-50 min-h-[38px]"
          >
            <UserPlus className="h-4 w-4 text-emerald-600" />
            <span>{t.students.addStudent}</span>
          </button>
          <button
            type="button"
            onClick={() => setImporterOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white shadow-sm shadow-emerald-600/20 transition hover:bg-emerald-700 min-h-[38px]"
          >
            <Sparkles className="h-4 w-4" />
            <span>{t.students.smartImport}</span>
          </button>
        </div>
      </div>

      {/* Slim Subject Selector (only if any class allows >1 subject) + Quick Search Bar */}
      {students.length > 0 && (
        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
          {hasAnyMultiSubjectGroup ? (
            <div
              className="inline-flex items-center rounded-xl border border-slate-200 bg-white p-1 shadow-2xs self-start"
              role="group"
              aria-label={t.subjects.label}
            >
              <button
                type="button"
                onClick={() => setActiveSubject('euskera')}
                className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                  activeSubject === 'euskera'
                    ? 'bg-emerald-600 text-white shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {t.subjects.euskera}
              </button>
              <button
                type="button"
                onClick={() => setActiveSubject('castellano')}
                className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                  activeSubject === 'castellano'
                    ? 'bg-indigo-600 text-white shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {t.subjects.castellano}
              </button>
            </div>
          ) : (
            <div />
          )}

          <div className="relative w-full sm:max-w-xs">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t.students.searchPlaceholder}
              className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-9 pr-3 text-xs text-slate-800 placeholder:text-slate-400 shadow-2xs focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/15"
            />
          </div>
        </div>
      )}

      {/* Empty Global State (0 students) */}
      {students.length === 0 ? (
        <div className="rounded-2xl border border-slate-200/80 bg-white shadow-2xs flex flex-col items-center justify-center px-6 py-14 text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600 mb-3">
            <Users className="h-7 w-7" />
          </div>
          <h3 className="text-base font-bold text-slate-900">{t.students.emptyTitle}</h3>
          <p className="mt-1 max-w-md text-xs leading-relaxed text-slate-500">
            {t.students.emptyDesc}
          </p>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={() => setImporterOpen(true)}
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-semibold text-white shadow-sm hover:bg-emerald-700 transition"
            >
              <Sparkles className="h-4 w-4" />
              {t.students.smartImport}
            </button>
            <button
              type="button"
              onClick={() => openAddStudentForGroup()}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition"
            >
              <UserPlus className="h-4 w-4" />
              {t.students.addStudent}
            </button>
            <button
              type="button"
              onClick={onLoadSampleClassroom}
              className="inline-flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 px-4 py-2.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100/70 transition"
            >
              <Wand2 className="h-4 w-4" />
              {t.students.loadSample}
            </button>
          </div>
        </div>
      ) : hasActiveFilter && totalFilteredCount === 0 ? (
        <div className="rounded-2xl border border-slate-200/80 bg-white shadow-2xs flex flex-col items-center justify-center px-6 py-12 text-center">
          <p className="text-sm font-bold text-slate-800">{t.students.noResultsTitle}</p>
          <p className="mt-1 text-xs text-slate-500">{t.students.noResultsDesc}</p>
          <button
            type="button"
            onClick={() => setSearchQuery('')}
            className="mt-4 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            {t.students.clearFilters}
          </button>
        </div>
      ) : (
        /* Direct Collapsible Class Accordion List (All Collapsed Initially by Default) */
        <div className="space-y-3">
          {groups.map((group) => {
            const classStudents = filteredStudentsByGroup.get(group.id) || [];
            const totalInClass = totalCountByGroup.get(group.id) || 0;

            if (hasActiveFilter && classStudents.length === 0) {
              return null;
            }

            const isExpanded = hasActiveFilter
              ? true
              : Boolean(expandedGroupIds[group.id]);

            return (
              <section
                key={group.id}
                className={`rounded-2xl border bg-white shadow-2xs overflow-hidden transition-all duration-200 ${
                  isExpanded
                    ? 'border-emerald-300/90 shadow-xs'
                    : 'border-slate-200/90 hover:border-emerald-300/70'
                }`}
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
                  className={`flex flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-5 cursor-pointer select-none transition-colors ${
                    isExpanded
                      ? 'bg-gradient-to-r from-emerald-50/70 via-white to-white border-b border-slate-100'
                      : 'bg-white hover:bg-slate-50/80'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className={`h-3 w-3 shrink-0 rounded-full ${GROUP_DOT_CLASSES[group.color]}`}
                    />
                    <div className="flex flex-wrap items-center gap-2 min-w-0">
                      <h3 className="text-base font-extrabold text-slate-900 truncate">
                        {group.name}
                      </h3>
                      <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600">
                        {group.academicYear}
                      </span>
                      <span className="rounded-full bg-emerald-50 border border-emerald-200/80 px-2.5 py-0.5 text-[11px] font-bold text-emerald-800">
                        {t.students.studentCount(
                          hasActiveFilter ? classStudents.length : totalInClass
                        )}
                      </span>
                      {(() => {
                        const grpSubject = subjectByGroupId.get(group.id) || activeSubject;
                        return (
                          <span
                            className={`rounded-full border px-2.5 py-0.5 text-[11px] font-extrabold ${getSubjectBadgeClasses(
                              grpSubject
                            )}`}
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
                      className="rounded-xl border border-slate-200 bg-white p-2 text-slate-500 hover:border-emerald-300 hover:bg-emerald-50 hover:text-emerald-700 transition"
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
                      className="rounded-xl border border-slate-200 bg-white p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-800 transition"
                    >
                      <Pencil className="h-4 w-4" />
                    </button>
                    {groups.length > 1 && (
                      <button
                        type="button"
                        onClick={() => handleConfirmDeleteGroup(group)}
                        title={t.students.deleteGroup}
                        className="rounded-xl border border-slate-200 bg-white p-2 text-slate-500 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700 transition"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => toggleGroupExpanded(group.id)}
                      aria-label={isExpanded ? 'Collapse class' : 'Expand class'}
                      className={`ml-1 flex h-9 w-9 items-center justify-center rounded-xl border transition ${
                        isExpanded
                          ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                          : 'border-slate-200 bg-slate-50 text-slate-500'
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
                  <div className="panel-slide-down">
                    {classStudents.length === 0 ? (
                      <div className="flex flex-col sm:flex-row items-center justify-between gap-3 px-5 py-6 text-xs text-slate-500">
                        <span>{t.students.noStudentsInClass}</span>
                        <button
                          type="button"
                          onClick={() => openAddStudentForGroup(group.id)}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-emerald-700 transition"
                        >
                          <UserPlus className="h-3.5 w-3.5" />
                          {t.students.addStudent}
                        </button>
                      </div>
                    ) : (
                      <div>
                        {/* Desktop Column Headers (hidden on mobile; mobile cards self-label each metric) */}
                        <div className="hidden lg:grid lg:grid-cols-12 items-center gap-3 bg-slate-50/90 border-b border-slate-100 px-5 py-2.5 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                          <div className="col-span-4">{t.students.columns.student}</div>
                          <div className="col-span-1 text-center">{t.reports.colEvals}</div>
                          <div className="col-span-1 text-center">{t.reports.colGlobal}</div>
                          <div className="col-span-1 text-center">{t.reports.colReading}</div>
                          <div className="col-span-1 text-center">{t.reports.colWriting}</div>
                          <div className="col-span-2 text-center">{t.reports.colTrend}</div>
                          <div className="col-span-2 text-right">{t.students.columns.actions}</div>
                        </div>

                        <div className="divide-y divide-slate-100">
                          {classStudents.map((student) => {
                            const metrics = metricsByStudentId.get(student.id) || {
                              totalEvals: 0,
                              globalAvg: null,
                              readingAvg: null,
                              writingAvg: null,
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
                                className="group cursor-pointer px-4 py-3.5 sm:px-5 transition hover:bg-emerald-50/35 lg:grid lg:grid-cols-12 lg:items-center lg:gap-3"
                              >
                                {/* Student Identity + Pending Badges + Tags (+ Mobile Actions) */}
                                <div className="flex items-start justify-between gap-2 lg:col-span-4 min-w-0">
                                  <div className="flex items-center gap-3 min-w-0 flex-1">
                                    <div
                                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-xs font-bold ${getAvatarBg(
                                        student.fullName
                                      )}`}
                                    >
                                      {getInitials(student.fullName)}
                                    </div>
                                    <div className="min-w-0 space-y-0.5 flex-1">
                                      <div className="flex flex-wrap items-center gap-1.5">
                                        <p className="text-sm font-bold text-slate-900 truncate group-hover:text-emerald-700 transition-colors">
                                          {student.fullName}
                                        </p>
                                        {student.pendingSubjects?.euskera && (
                                          <span className="inline-flex items-center gap-0.5 rounded-full border border-amber-300 bg-amber-50 px-1.5 py-0.5 text-[10px] font-bold text-amber-800 shrink-0">
                                            <AlertTriangle className="h-2.5 w-2.5 text-amber-600" />
                                            {t.studentForm.pendingBadgeEu(
                                              student.pendingSubjects.euskera
                                            )}
                                          </span>
                                        )}
                                        {student.pendingSubjects?.lengua && (
                                          <span className="inline-flex items-center gap-0.5 rounded-full border border-amber-300 bg-amber-50 px-1.5 py-0.5 text-[10px] font-bold text-amber-800 shrink-0">
                                            <AlertTriangle className="h-2.5 w-2.5 text-amber-600" />
                                            {t.studentForm.pendingBadgeEs(
                                              student.pendingSubjects.lengua
                                            )}
                                          </span>
                                        )}
                                      </div>

                                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-400">
                                        {student.email && (
                                          <span className="inline-flex items-center gap-1 text-slate-500 truncate max-w-[200px]">
                                            <Mail className="h-3 w-3 text-indigo-400 shrink-0" />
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
                                    className="flex lg:hidden items-center gap-0.5 shrink-0"
                                    onClick={(e) => e.stopPropagation()}
                                  >
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setEditingStudent(student);
                                        setStudentModalOpen(true);
                                      }}
                                      title={t.students.actions.edit}
                                      className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                                    >
                                      <Pencil className="h-3.5 w-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleConfirmDeleteStudent(student)}
                                      title={t.students.actions.delete}
                                      className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                                    >
                                      <Trash2 className="h-3.5 w-3.5" />
                                    </button>
                                  </div>
                                </div>

                                {/* MOBILE / TABLET (< lg): Clean 5-indicator responsive grid (no overflow) */}
                                <div className="mt-3 grid grid-cols-2 sm:grid-cols-5 gap-2 lg:hidden">
                                  <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 px-2.5 py-1.5 flex items-center justify-between sm:flex-col sm:items-center sm:justify-center gap-0.5">
                                    <span className="text-[10px] font-bold uppercase tracking-wide text-slate-500">
                                      {t.reports.colEvals}
                                    </span>
                                    <span className="text-xs font-extrabold text-slate-800 tabular-nums">
                                      {metrics.totalEvals}
                                    </span>
                                  </div>

                                  <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 px-2.5 py-1.5 flex items-center justify-between sm:flex-col sm:items-center sm:justify-center gap-0.5">
                                    <span className="text-[10px] font-bold uppercase tracking-wide text-slate-500">
                                      {t.reports.colGlobal}
                                    </span>
                                    {renderScorePill(metrics.globalAvg)}
                                  </div>

                                  <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 px-2.5 py-1.5 flex items-center justify-between sm:flex-col sm:items-center sm:justify-center gap-0.5">
                                    <span className="text-[10px] font-bold uppercase tracking-wide text-slate-500">
                                      {t.reports.colReading}
                                    </span>
                                    {renderScorePill(metrics.readingAvg)}
                                  </div>

                                  <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 px-2.5 py-1.5 flex items-center justify-between sm:flex-col sm:items-center sm:justify-center gap-0.5">
                                    <span className="text-[10px] font-bold uppercase tracking-wide text-slate-500">
                                      {t.reports.colWriting}
                                    </span>
                                    {renderScorePill(metrics.writingAvg)}
                                  </div>

                                  <div className="col-span-2 sm:col-span-1 rounded-xl border border-slate-200/80 bg-slate-50/70 px-2.5 py-1.5 flex items-center justify-between sm:flex-col sm:items-center sm:justify-center gap-0.5">
                                    <span className="text-[10px] font-bold uppercase tracking-wide text-slate-500">
                                      {t.reports.colTrend}
                                    </span>
                                    {renderTrendBadge(metrics.trend)}
                                  </div>
                                </div>

                                {/* DESKTOP (lg+): Aligned 5-Indicator Columns + Actions */}
                                <div className="hidden lg:flex lg:col-span-1 justify-center">
                                  <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 border border-slate-200/80 px-2.5 py-0.5 text-xs font-extrabold text-slate-700 tabular-nums">
                                    <span
                                      className={`h-1.5 w-1.5 rounded-full ${
                                        metrics.totalEvals > 0 ? 'bg-emerald-500' : 'bg-slate-300'
                                      }`}
                                    />
                                    {metrics.totalEvals}
                                  </span>
                                </div>

                                <div className="hidden lg:flex lg:col-span-1 justify-center">
                                  {renderScorePill(metrics.globalAvg)}
                                </div>

                                <div className="hidden lg:flex lg:col-span-1 justify-center">
                                  {renderScorePill(metrics.readingAvg)}
                                </div>

                                <div className="hidden lg:flex lg:col-span-1 justify-center">
                                  {renderScorePill(metrics.writingAvg)}
                                </div>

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
                                    className="rounded-lg p-2 text-slate-400 hover:bg-emerald-50 hover:text-emerald-700 transition"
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
                                    className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition"
                                  >
                                    <Pencil className="h-4 w-4" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleConfirmDeleteStudent(student)}
                                    title={t.students.actions.delete}
                                    className="rounded-lg p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600 transition"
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
