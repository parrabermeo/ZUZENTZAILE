import React, { useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  Users,
  ClipboardCheck,
  Award,
  TrendingUp,
  Download,
  Printer,
  Search,
  ArrowUpDown,
  ExternalLink,
} from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import type { ClassGroup, Language, Student, SubjectId } from '../types';
import type { Translations } from '../i18n/translations';
import { TEXT_TYPOLOGIES } from '../data/defaultRubrics';
import {
  buildClassMatrix,
  exportClassMatrixToCsv,
  type TrendDirection,
} from '../utils/analytics';
import { getScoreBadgeClasses } from '../utils/scoreStyles';
import { getSubjectLabel } from '../utils/subjects';
import { compareStudentsBySurname } from '../utils/studentSort';
import {
  getAllowedGroupsForSubject,
  getAllowedSubjectsForTeacher,
} from '../config/teacherPermissions';

interface ReportsModuleProps {
  groups: ClassGroup[];
  students: Student[];
  teacherEmail?: string | null;
  activeSubjectFilter?: SubjectId | 'all';
  lang: Language;
  t: Translations;
  onOpenStudentDossier: (studentId: string) => void;
  onNotify: (message: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
}

type SortField = 'name' | 'global' | 'reading' | 'writing' | 'evals';

function formatScoreCell(score: number | null | undefined): string {
  if (score === null || score === undefined) return '—';
  return score.toFixed(1);
}

export const ReportsModule: React.FC<ReportsModuleProps> = ({
  groups,
  students,
  teacherEmail,
  activeSubjectFilter = 'all',
  lang,
  t,
  onOpenStudentDossier,
  onNotify,
}) => {
  const allowedSubjects = useMemo(
    () => getAllowedSubjectsForTeacher(teacherEmail, groups),
    [teacherEmail, groups]
  );
  const [selectedSubject, setSelectedSubject] = useState<SubjectId>(() =>
    activeSubjectFilter !== 'all' ? activeSubjectFilter : 'euskera'
  );

  useEffect(() => {
    if (activeSubjectFilter !== 'all') {
      setSelectedSubject(activeSubjectFilter);
    }
  }, [activeSubjectFilter]);

  const allowedGroupsForSubject = useMemo(
    () => getAllowedGroupsForSubject(teacherEmail, groups, selectedSubject),
    [teacherEmail, groups, selectedSubject]
  );

  const [selectedGroupId, setSelectedGroupId] = useState<string>(
    allowedGroupsForSubject[0]?.id || groups[0]?.id || 'all'
  );
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [sortField, setSortField] = useState<SortField>('name');
  const [sortAsc, setSortAsc] = useState<boolean>(true);

  const effectiveGroupId = useMemo(() => {
    if (
      selectedGroupId !== 'all' &&
      allowedGroupsForSubject.some((g) => g.id === selectedGroupId)
    ) {
      return selectedGroupId;
    }
    return allowedGroupsForSubject.length === 1 ? allowedGroupsForSubject[0].id : 'all';
  }, [selectedGroupId, allowedGroupsForSubject]);

  const allowedGroupIdsSet = useMemo(
    () => new Set(allowedGroupsForSubject.map((g) => g.id)),
    [allowedGroupsForSubject]
  );

  const scopedStudents = useMemo(
    () => students.filter((s) => allowedGroupIdsSet.has(s.groupId)),
    [students, allowedGroupIdsSet]
  );

  const activeSubjectLabel = getSubjectLabel(selectedSubject, lang);

  const matrix = useMemo(
    () => buildClassMatrix(scopedStudents, allowedGroupsForSubject, effectiveGroupId, selectedSubject),
    [scopedStudents, allowedGroupsForSubject, effectiveGroupId, selectedSubject]
  );

  const improvingCount = useMemo(
    () => matrix.rows.filter((r) => r.trend.direction === 'up').length,
    [matrix.rows]
  );

  const sortedRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = q
      ? matrix.rows.filter(
          (r) =>
            r.student.fullName.toLowerCase().includes(q) ||
            r.student.code.toLowerCase().includes(q)
        )
      : matrix.rows;

    return [...filtered].sort((a, b) => {
      let cmp = 0;
      if (sortField === 'name') {
        cmp = compareStudentsBySurname(a.student, b.student, lang);
      } else if (sortField === 'evals') {
        cmp = a.totalEvals - b.totalEvals;
      } else if (sortField === 'global') {
        cmp = (a.globalAvg ?? -1) - (b.globalAvg ?? -1);
      } else if (sortField === 'reading') {
        cmp = (a.readingAvg ?? -1) - (b.readingAvg ?? -1);
      } else if (sortField === 'writing') {
        cmp = (a.writingAvg ?? -1) - (b.writingAvg ?? -1);
      }
      return sortAsc ? cmp : -cmp;
    });
  }, [matrix.rows, searchQuery, sortField, sortAsc, lang]);

  const activeGroupLabel =
    effectiveGroupId === 'all'
      ? t.reports.allGroups
      : groups.find((g) => g.id === effectiveGroupId)?.name || t.reports.allGroups;

  const handleSort = (field: SortField) => {
    if (sortField === field) {
      setSortAsc((v) => !v);
    } else {
      setSortField(field);
      setSortAsc(field === 'name');
    }
  };

  const handleExportCsv = () => {
    exportClassMatrixToCsv(matrix, lang, activeGroupLabel, activeSubjectLabel);
    onNotify(t.toasts.csvExported, 'success');
  };

  const renderTrendBadge = (direction: TrendDirection, delta: number | null) => {
    if (direction === 'none' || delta === null) {
      return <span className="text-[11px] text-slate-300">—</span>;
    }
    const sign = delta > 0 ? `+${delta.toFixed(1)}` : delta.toFixed(1);
    if (direction === 'up') {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-[#00D09C]/15 border border-[#00D09C]/30 px-2.5 py-0.5 text-[11px] font-bold text-[#008663] whitespace-nowrap tabular-nums">
          ↗ {t.reports.trendUp} ({sign})
        </span>
      );
    }
    if (direction === 'down') {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-[#E55353]/12 border border-[#E55353]/25 px-2.5 py-0.5 text-[11px] font-bold text-[#C93B3B] whitespace-nowrap tabular-nums">
          ↘ {t.reports.trendDown} ({sign})
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-[#F2F4F7] px-2.5 py-0.5 text-[11px] font-bold text-slate-600 whitespace-nowrap tabular-nums">
        → {t.reports.trendStable} ({sign})
      </span>
    );
  };

  return (
    <div className="space-y-6">
      {/* Dedicated Formal A4 Print Header for Class Matrix */}
      <div className="hidden print:block border-b-2 border-indigo-600 pb-4 mb-2">
        <div className="flex items-end justify-between gap-4">
          <div className="space-y-1">
            <p className="text-[10px] font-bold uppercase tracking-wider text-indigo-700">
              {t.curriculumBadge}
            </p>
            <h1 className="text-xl font-extrabold text-slate-900">
              {t.reports.printMatrixTitle} · {activeSubjectLabel} · {activeGroupLabel}
            </h1>
            <p className="text-xs text-slate-600">
              {t.dossier.printIssueDateLabel}:{' '}
              {new Date().toLocaleDateString(lang === 'eu' ? 'eu-ES' : 'es-ES', {
                year: 'numeric',
                month: 'long',
                day: 'numeric',
              })}
            </p>
          </div>
          <div className="flex items-center gap-3 text-center shrink-0">
            <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5">
              <p className="text-[9px] font-bold uppercase text-slate-500">{t.reports.enrolledLabel}</p>
              <p className="text-sm font-extrabold text-slate-900">{matrix.rows.length}</p>
            </div>
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 px-3 py-1.5">
              <p className="text-[9px] font-bold uppercase text-emerald-700">
                {t.reports.classGlobalAvgLabel}
              </p>
              <p className="text-sm font-extrabold text-emerald-950">
                {matrix.classGlobalAvg !== null ? `${matrix.classGlobalAvg.toFixed(1)}/10` : '—'}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Page Header */}
      <div className="no-print flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 className="text-2xl font-extrabold tracking-tight text-[#111A21] flex items-center gap-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl bg-[#111A21] text-[#00D09C]">
              <BarChart3 className="h-4.5 w-4.5" />
            </span>
            <span>{t.reports.title}</span>
          </h2>
          <p className="text-xs sm:text-sm text-slate-500 mt-1 max-w-3xl">{t.reports.subtitle}</p>
        </div>

        {/* Export to Excel (.csv) & Print Matrix CTAs */}
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => window.print()}
            disabled={matrix.rows.length === 0}
            className="inline-flex items-center gap-2 rounded-full bg-[#111A21] px-4.5 py-2.5 text-xs font-bold text-white shadow-xs hover:bg-[#18222B] transition disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Printer className="h-4 w-4 text-[#00D09C]" />
            {t.reports.printMatrixBtn}
          </button>

          <button
            type="button"
            onClick={handleExportCsv}
            disabled={matrix.rows.length === 0}
            className="inline-flex items-center gap-2 rounded-full bg-[#00D09C] px-4.5 py-2.5 text-xs font-extrabold text-[#0B1F1A] shadow-sm shadow-[#00D09C]/25 hover:bg-[#00B588] transition disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Download className="h-4 w-4" />
            {t.reports.exportCsvBtn}
          </button>
        </div>
      </div>

      {/* Subject Filter + Group Filter Bar */}
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        {/* Prominent Subject Switcher (Euskera | Castellano | Ingurune | Matematika) */}
        <div className="inline-flex flex-wrap gap-1 rounded-2xl sm:rounded-full border border-[#111A21]/[0.06] bg-white p-1 shadow-[0_1px_8px_rgba(17,26,33,0.04)]">
          {allowedSubjects.map((subj) => {
            const active = selectedSubject === subj;
            return (
              <button
                key={subj}
                type="button"
                onClick={() => setSelectedSubject(subj)}
                className={`rounded-full px-4 py-1.5 text-xs font-extrabold transition ${
                  active
                    ? subj === 'castellano'
                      ? 'bg-[#111A21] text-white shadow-2xs'
                      : 'bg-[#00D09C] text-[#0B1F1A] shadow-2xs'
                    : 'text-slate-600 hover:text-[#111A21]'
                }`}
              >
                {getSubjectLabel(subj, lang)}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {allowedGroupsForSubject.length > 1 && (
            <button
              type="button"
              onClick={() => setSelectedGroupId('all')}
              className={`rounded-full px-4 py-2 text-xs font-bold transition tabular-nums ${
                effectiveGroupId === 'all'
                  ? 'bg-[#111A21] text-white shadow-xs'
                  : 'bg-white border border-[#111A21]/10 text-slate-600 hover:bg-[#F2F4F7]'
              }`}
            >
              {t.reports.allGroups} ({scopedStudents.length})
            </button>
          )}
          {allowedGroupsForSubject.map((grp) => {
            const count = scopedStudents.filter((s) => s.groupId === grp.id).length;
            const active = effectiveGroupId === grp.id;
            return (
              <button
                key={grp.id}
                type="button"
                onClick={() => setSelectedGroupId(grp.id)}
                className={`rounded-full px-4 py-2 text-xs font-bold transition tabular-nums ${
                  active
                    ? 'bg-[#111A21] text-[#00D09C] shadow-xs'
                    : 'bg-white border border-[#111A21]/10 text-[#111A21] hover:bg-[#F2F4F7]'
                }`}
              >
                {grp.name} ({count})
              </button>
            );
          })}
        </div>
      </div>

      {/* 4 Live KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="rounded-3xl bg-[#111A21] p-5 text-white shadow-md shadow-[#111A21]/10">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-400">
            <span>{t.reports.enrolledLabel}</span>
            <Users className="h-4 w-4 text-[#00D09C]" />
          </div>
          <p className="mt-2.5 text-3xl font-extrabold text-white tabular-nums">{matrix.rows.length}</p>
        </div>

        <div className="rounded-3xl bg-white p-5 shadow-[0_2px_14px_rgba(17,26,33,0.05)] border border-[#111A21]/[0.05]">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>{t.reports.completedEvalsLabel}</span>
            <ClipboardCheck className="h-4 w-4 text-[#111A21]" />
          </div>
          <p className="mt-2.5 text-3xl font-extrabold text-[#111A21] tabular-nums">{matrix.totalEvaluations}</p>
        </div>

        <div className="rounded-3xl bg-white p-5 shadow-[0_2px_14px_rgba(17,26,33,0.05)] border border-[#111A21]/[0.05]">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>{t.reports.classGlobalAvgLabel}</span>
            <Award className="h-4 w-4 text-[#00A87E]" />
          </div>
          <p className="mt-2.5 text-3xl font-extrabold text-[#111A21] tabular-nums">
            {matrix.classGlobalAvg !== null ? `${matrix.classGlobalAvg.toFixed(1)} / 10` : '—'}
          </p>
        </div>

        <div className="rounded-3xl bg-[#00D09C] p-5 text-[#0B1F1A] shadow-sm shadow-[#00D09C]/20">
          <div className="flex items-center justify-between text-xs font-extrabold text-[#0B1F1A]/80">
            <span>{t.reports.improvingStudentsLabel}</span>
            <TrendingUp className="h-4 w-4 text-[#0B1F1A]" />
          </div>
          <p className="mt-2.5 text-3xl font-extrabold text-[#0B1F1A] tabular-nums">{improvingCount}</p>
        </div>
      </div>

      {/* Live Chronological Group Evolution Chart */}
      <div className="rounded-3xl bg-white p-5 sm:p-6 shadow-[0_2px_14px_rgba(17,26,33,0.05)] border border-[#111A21]/[0.05]">
        <div className="mb-4">
          <h3 className="text-sm font-extrabold text-[#111A21]">
            {t.reports.chartTitle} · {activeSubjectLabel} · {activeGroupLabel}
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">{t.reports.chartSubtitle}</p>
        </div>

        {matrix.timeline.length === 0 ? (
          <div className="flex h-52 items-center justify-center rounded-2xl bg-[#F2F4F7] text-xs text-slate-500 px-4 text-center">
            {t.reports.chartEmpty}
          </div>
        ) : (
          <div className="w-full h-[300px] min-h-[300px] max-h-[300px] overflow-hidden relative">
            <ResponsiveContainer width="100%" height={300}>
              <AreaChart data={matrix.timeline} margin={{ top: 10, right: 20, left: -14, bottom: 0 }}>
                <defs>
                  <linearGradient id="reportMintFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#00D09C" stopOpacity={0.34} />
                    <stop offset="95%" stopColor="#00D09C" stopOpacity={0.01} />
                  </linearGradient>
                  <linearGradient id="reportCharcoalFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#111A21" stopOpacity={0.14} />
                    <stop offset="95%" stopColor="#111A21" stopOpacity={0.01} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#E7ECF0" vertical={false} />
                <XAxis dataKey="dateLabel" tick={{ fontSize: 12, fill: '#64748b' }} axisLine={{ stroke: '#E7ECF0' }} tickLine={false} />
                <YAxis
                  domain={[0, 10]}
                  ticks={[0, 2, 4, 6, 8, 10]}
                  tick={{ fontSize: 12, fill: '#64748b' }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  formatter={(value: number) => `${Number(value).toFixed(1)} / 10`}
                  contentStyle={{
                    borderRadius: '14px',
                    border: 'none',
                    backgroundColor: '#111A21',
                    color: '#ffffff',
                    fontSize: '12px',
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Area
                  type="monotone"
                  dataKey="readingAvg"
                  name={t.reports.readingSeries}
                  stroke="#111A21"
                  strokeWidth={2.5}
                  fill="url(#reportCharcoalFill)"
                  connectNulls
                  isAnimationActive={false}
                  dot={{ r: 4.5, fill: '#111A21', stroke: '#ffffff', strokeWidth: 2 }}
                />
                <Area
                  type="monotone"
                  dataKey="writingAvg"
                  name={t.reports.writingSeries}
                  stroke="#00D09C"
                  strokeWidth={3}
                  fill="url(#reportMintFill)"
                  connectNulls
                  isAnimationActive={false}
                  dot={{ r: 4.5, fill: '#00D09C', stroke: '#ffffff', strokeWidth: 2 }}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>

      {/* CLASS PANORAMA MATRIX TABLE */}
      <div className="rounded-3xl bg-white shadow-[0_2px_14px_rgba(17,26,33,0.05)] border border-[#111A21]/[0.05] overflow-hidden">
        <div className="flex flex-col gap-3 border-b border-slate-100 p-5 sm:px-6 md:flex-row md:items-center md:justify-between">
          <div>
            <h3 className="text-base font-extrabold text-[#111A21]">
              {t.reports.matrixTitle} · {activeSubjectLabel} · {activeGroupLabel}
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">{t.reports.matrixSubtitle}</p>
          </div>

          <div className="no-print relative w-full md:w-64">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t.reports.searchPlaceholder}
              className="w-full rounded-full border border-transparent bg-[#F2F4F7] py-2 pl-10 pr-4 text-xs font-medium text-[#111A21] placeholder:text-slate-400 focus:border-[#00D09C] focus:bg-white focus:outline-none"
            />
          </div>
        </div>

        {sortedRows.length === 0 ? (
          <div className="p-12 text-center text-xs text-slate-500">{t.reports.noStudents}</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead className="bg-[#F2F4F7] text-[10px] font-extrabold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="py-3.5 pl-5 pr-3">
                    <button
                      type="button"
                      onClick={() => handleSort('name')}
                      className="inline-flex items-center gap-1 hover:text-[#111A21]"
                    >
                      {t.reports.colStudent}
                      <ArrowUpDown className="h-3 w-3" />
                    </button>
                  </th>
                  <th className="py-3.5 px-2.5 text-center">
                    <button
                      type="button"
                      onClick={() => handleSort('evals')}
                      className="inline-flex items-center gap-1 hover:text-[#111A21]"
                    >
                      {t.reports.colEvals}
                      <ArrowUpDown className="h-3 w-3" />
                    </button>
                  </th>
                  <th className="py-3.5 px-2.5 text-center">
                    <button
                      type="button"
                      onClick={() => handleSort('global')}
                      className="inline-flex items-center gap-1 hover:text-[#111A21]"
                    >
                      {t.reports.colGlobal}
                      <ArrowUpDown className="h-3 w-3" />
                    </button>
                  </th>
                  <th className="py-3.5 px-2.5 text-center text-[#111A21]">
                    <button
                      type="button"
                      onClick={() => handleSort('reading')}
                      className="inline-flex items-center gap-1 hover:text-[#00A87E]"
                    >
                      {t.reports.colReading}
                      <ArrowUpDown className="h-3 w-3" />
                    </button>
                  </th>
                  <th className="py-3.5 px-2.5 text-center text-[#008663]">
                    <button
                      type="button"
                      onClick={() => handleSort('writing')}
                      className="inline-flex items-center gap-1 hover:text-[#0B5A46]"
                    >
                      {t.reports.colWriting}
                      <ArrowUpDown className="h-3 w-3" />
                    </button>
                  </th>

                  {/* Dynamic Columns for Each Worked Text Typology */}
                  {matrix.workedTypologies.map((tid) => {
                    const meta = TEXT_TYPOLOGIES.find((item) => item.id === tid);
                    return (
                      <th
                        key={tid}
                        className="py-3.5 px-2.5 text-center text-[10px] text-slate-500 whitespace-nowrap"
                      >
                        {meta ? meta.title[lang] : tid}
                      </th>
                    );
                  })}

                  <th className="py-3.5 pl-2.5 pr-5 text-right">{t.reports.colTrend}</th>
                </tr>
              </thead>

              <tbody className="divide-y divide-slate-100 text-xs">
                {sortedRows.map((row) => (
                  <tr
                    key={row.student.id}
                    onClick={() => onOpenStudentDossier(row.student.id)}
                    className="group cursor-pointer hover:bg-[#F2F4F7]/80 transition"
                  >
                    <td className="py-3.5 pl-5 pr-3">
                      <div className="flex items-center gap-2.5 min-w-[180px]">
                        <code className="rounded-lg bg-[#111A21] px-2 py-0.5 font-mono text-[10px] font-bold text-[#00D09C]">
                          {row.student.code}
                        </code>
                        <span className="font-extrabold text-[#111A21] group-hover:text-[#008663] truncate">
                          {row.student.fullName}
                        </span>
                        <ExternalLink className="h-3 w-3 shrink-0 text-slate-300 group-hover:text-[#00A87E] transition" />
                      </div>
                    </td>

                    <td className="py-3.5 px-2.5 text-center font-bold text-slate-600 tabular-nums">
                      {row.totalEvals}
                    </td>

                    <td className="py-3.5 px-2.5 text-center">
                      {row.globalAvg !== null ? (
                        <span
                          className={`inline-block rounded-full border px-2.5 py-0.5 font-extrabold tabular-nums ${getScoreBadgeClasses(
                            row.globalAvg
                          )}`}
                        >
                          {formatScoreCell(row.globalAvg)}
                        </span>
                      ) : (
                        <span className="text-slate-300">—</span>
                      )}
                    </td>

                    <td className="py-3.5 px-2.5 text-center font-extrabold text-[#111A21] tabular-nums">
                      {formatScoreCell(row.readingAvg)}
                    </td>

                    <td className="py-3.5 px-2.5 text-center font-extrabold text-[#008663] tabular-nums">
                      {formatScoreCell(row.writingAvg)}
                    </td>

                    {matrix.workedTypologies.map((tid) => {
                      const val = row.typologyAvgs[tid];
                      return (
                        <td
                          key={tid}
                          className="py-3.5 px-2.5 text-center font-semibold text-slate-700 tabular-nums"
                        >
                          {formatScoreCell(val)}
                        </td>
                      );
                    })}

                    <td className="py-3.5 pl-2.5 pr-5 text-right">
                      {renderTrendBadge(row.trend.direction, row.trend.delta)}
                    </td>
                  </tr>
                ))}
              </tbody>

              {/* Summary Footer Row: Class Averages */}
              <tfoot className="bg-[#111A21] font-extrabold text-xs text-white">
                <tr>
                  <td className="py-3.5 pl-5 pr-3">{t.reports.groupAvgRow}</td>
                  <td className="py-3.5 px-2.5 text-center tabular-nums">{matrix.totalEvaluations}</td>
                  <td className="py-3.5 px-2.5 text-center text-[#00D09C] tabular-nums">
                    {formatScoreCell(matrix.classGlobalAvg)}
                  </td>
                  <td className="py-3.5 px-2.5 text-center tabular-nums">
                    {formatScoreCell(matrix.classReadingAvg)}
                  </td>
                  <td className="py-3.5 px-2.5 text-center text-[#00D09C] tabular-nums">
                    {formatScoreCell(matrix.classWritingAvg)}
                  </td>
                  {matrix.workedTypologies.map((tid) => (
                    <td key={tid} className="py-3.5 px-2.5 text-center text-slate-200 tabular-nums">
                      {formatScoreCell(matrix.classTypologyAvgs[tid])}
                    </td>
                  ))}
                  <td className="py-3.5 pl-2.5 pr-5 text-right text-[11px] text-[#00D09C] tabular-nums">
                    ↗ {improvingCount}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
