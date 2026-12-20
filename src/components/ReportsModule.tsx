import React, { useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  Download,
  Printer,
  Search,
  ArrowUpDown,
  ExternalLink,
  Sparkles,
  AlertTriangle,
} from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import type {
  ClassGroup,
  EvaluationRecord,
  Language,
  Student,
  SubjectId,
} from '../types';
import type { Translations } from '../i18n/translations';
import { TEXT_TYPOLOGIES } from '../data/defaultRubrics';
import {
  buildClassMatrix,
  exportClassMatrixToCsv,
  type TrendDirection,
} from '../utils/analytics';
import { getScoreBadgeClasses } from '../utils/scoreStyles';
import {
  getSubjectLabel,
  isLanguageSubject,
  resolveEvaluationSubject,
} from '../utils/subjects';
import { getInguruneTopicTitle } from '../config/subjects';
import {
  getMathAxisLabel,
  getMathBlockShortLabel,
  getMathTopicById,
  resolveMathBlockNumber,
} from '../config/mathTopics';
import {
  EVALUATION_TERMS,
  computeTermIndicatorSummary,
  getEvaluationTermByDate,
  getQualitativeBadgeClasses,
  getQualitativeTooltip,
  getTermLabel,
  scoreToQualitativeCode,
  type IndicatorCellValue,
  type TermFilterValue,
} from '../utils/evaluationTerms';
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
  onOpenStudentDossier: (studentId: string, subject?: SubjectId) => void;
  onNotify: (message: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
}

type SortField = 'name' | 'global' | 'reading' | 'writing' | 'evals';

interface SubjectTestColumn {
  key: string;
  title: string;
  date: string;
  topicSubtitle: string;
  blockLabel?: string;
  axisShort?: string;
  evaluatedAxes?: string[];
  scoresByStudentId: Map<string, number>;
  classAvg: number | null;
}

interface ClassEvolutionPoint {
  key: string;
  date: string;
  displayDate: string;
  xLabel: string;
  title: string;
  topic?: string;
  skill?: 'reading' | 'writing';
  skillLabel?: string;
  termShort: string;
  classAvg: number;
  evaluatedCount: number;
  isEquivalentScale: boolean;
}

function formatIsoToShortDate(iso: string): string {
  const parts = iso.split('-');
  if (parts.length !== 3) return iso;
  return `${parts[2]}/${parts[1]}`;
}

function formatIsoToDisplayDate(iso: string): string {
  const parts = iso.split('-');
  if (parts.length !== 3) return iso;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

interface CustomClassTooltipProps {
  active?: boolean;
  payload?: Array<{ payload: ClassEvolutionPoint }>;
  subjectLabel: string;
  lang: Language;
  t: Translations;
}

const READING_BAR_COLOR = '#38BDF8';
const WRITING_BAR_COLOR = '#00D09C';

const CustomClassEvolutionTooltip: React.FC<CustomClassTooltipProps> = ({
  active,
  payload,
  subjectLabel,
  lang,
  t,
}) => {
  if (!active || !payload || payload.length === 0) return null;
  const point = payload[0].payload;
  const accentColor =
    point.skill === 'reading' ? READING_BAR_COLOR : WRITING_BAR_COLOR;
  return (
    <div className="rounded-2xl bg-[#111A21] p-3 shadow-xl text-xs max-w-xs text-white border border-white/10 space-y-1.5">
      <div className="flex items-center justify-between gap-3">
        <span className="font-mono text-[10px] font-bold tabular-nums" style={{ color: accentColor }}>
          {point.displayDate}
        </span>
        <span className="rounded-full bg-white/10 px-2 py-0.5 text-[9px] font-extrabold text-slate-200">
          {point.termShort}
        </span>
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="rounded-full bg-white/10 px-2 py-0.5 text-[9.5px] font-bold text-slate-200">
          {subjectLabel}
        </span>
        {point.skillLabel && (
          <span
            className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[9.5px] font-extrabold"
            style={{
              backgroundColor:
                point.skill === 'reading'
                  ? 'rgba(56, 189, 248, 0.18)'
                  : 'rgba(0, 208, 156, 0.18)',
              color: accentColor,
            }}
          >
            <span
              className="h-1.5 w-1.5 rounded-full"
              style={{ backgroundColor: accentColor }}
            />
            {point.skillLabel}
          </span>
        )}
      </div>
      <p className="font-extrabold text-white leading-snug">{point.title}</p>
      {point.topic && (
        <span className="inline-block rounded-full bg-[#00D09C]/15 border border-[#00D09C]/30 px-2.5 py-0.5 text-[10px] font-bold text-[#00D09C]">
          {point.topic}
        </span>
      )}
      <div className="pt-1.5 border-t border-white/10 flex items-center justify-between gap-4">
        <span className="text-slate-300 font-semibold">
          {lang === 'eu' ? 'Gelaren batez bestekoa' : 'Media de clase'}
        </span>
        <span className="text-sm font-extrabold tabular-nums" style={{ color: accentColor }}>
          {point.classAvg.toFixed(2)} / 10
        </span>
      </div>
      <div className="flex items-center justify-between gap-3 text-[10px] text-slate-400">
        <span>{t.students.studentCount(point.evaluatedCount)}</span>
        {point.isEquivalentScale && (
          <span>{lang === 'eu' ? 'Eskala baliokidea' : 'Escala equivalente'}</span>
        )}
      </div>
    </div>
  );
};

function formatScoreCell(score: number | null | undefined): string {
  if (score === null || score === undefined) return '—';
  return score.toFixed(1);
}

function escapeCsvCell(val: string | number | null | undefined): string {
  const s = val === null || val === undefined ? '' : String(val);
  if (s.includes(';') || s.includes('"') || s.includes('\n')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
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
  const [termFilter, setTermFilter] = useState<TermFilterValue>('all');

  useEffect(() => {
    if (activeSubjectFilter !== 'all') {
      setSelectedSubject(activeSubjectFilter);
    }
  }, [activeSubjectFilter]);

  const isLangSubj = isLanguageSubject(selectedSubject);
  const isIngurune = selectedSubject === 'ingurune';
  const isMatematika = selectedSubject === 'matematika';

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

  // Reset sort to surname when switching into Ingurune / Matematika
  useEffect(() => {
    if (!isLangSubj) {
      setSortField('name');
      setSortAsc(true);
    }
  }, [isLangSubj]);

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
    () =>
      buildClassMatrix(
        scopedStudents,
        allowedGroupsForSubject,
        effectiveGroupId,
        selectedSubject,
        termFilter
      ),
    [scopedStudents, allowedGroupsForSubject, effectiveGroupId, selectedSubject, termFilter]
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
      if (!isLangSubj || sortField === 'name') {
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
  }, [matrix.rows, searchQuery, sortField, sortAsc, lang, isLangSubj]);

  // Official or proposed term indicator summaries per student for Ingurune (OJ, OJE) & Matematika (ENE, PE, ZE)
  const indicatorByStudentId = useMemo(() => {
    const map = new Map<string, ReturnType<typeof computeTermIndicatorSummary>>();
    if (isLangSubj) return map;
    for (const row of matrix.rows) {
      map.set(
        row.student.id,
        computeTermIndicatorSummary(row.student.evaluations, selectedSubject, termFilter)
      );
    }
    return map;
  }, [matrix.rows, isLangSubj, selectedSubject, termFilter]);

  // Dynamic test columns for Ingurune & Matematika in the selected term (excluding official_term_grade)
  const subjectTestColumns = useMemo<SubjectTestColumn[]>(() => {
    if (isLangSubj) return [];

    const colMap = new Map<
      string,
      {
        key: string;
        title: string;
        date: string;
        topicSubtitle: string;
        blockLabel?: string;
        axisShort?: string;
        evaluatedAxes?: string[];
        scoresByStudentId: Map<string, number>;
      }
    >();

    for (const row of matrix.rows) {
      for (const ev of row.student.evaluations || []) {
        if (resolveEvaluationSubject(ev) !== selectedSubject) continue;
        if (ev.source === 'official_term_grade' || ev.isUngraded) continue;
        if (termFilter !== 'all' && getEvaluationTermByDate(ev.date) !== termFilter) continue;

        const normTitle = ev.title.trim().toLowerCase();
        const key = `${ev.date}::${normTitle}`;
        let col = colMap.get(key);
        if (!col) {
          let topicSubtitle = '';
          let blockLabel: string | undefined;
          let axisShort: string | undefined;

          if (selectedSubject === 'ingurune') {
            topicSubtitle =
              ev.inguruneTopicTitle || getInguruneTopicTitle(ev.inguruneTopicId);
          } else if (selectedSubject === 'matematika') {
            const blockNum = resolveMathBlockNumber(ev);
            blockLabel = getMathBlockShortLabel(blockNum);
            axisShort = getMathAxisLabel(ev.mathAxis, lang, true);
            const topicMeta = getMathTopicById(ev.mathTopicId);
            topicSubtitle =
              topicMeta?.title || ev.mathTopicTitle || blockLabel;
          }

          col = {
            key,
            title: ev.title.trim(),
            date: ev.date,
            topicSubtitle,
            blockLabel,
            axisShort,
            evaluatedAxes: ev.evaluatedAxes ? [...ev.evaluatedAxes] : undefined,
            scoresByStudentId: new Map<string, number>(),
          };
          colMap.set(key, col);
        }

        col.scoresByStudentId.set(row.student.id, Number(ev.overallScore) || 0);
      }
    }

    return Array.from(colMap.values())
      .sort((a, b) => {
        const dateDiff = a.date.localeCompare(b.date);
        return dateDiff !== 0 ? dateDiff : a.title.localeCompare(b.title);
      })
      .map((col) => {
        const vals = Array.from(col.scoresByStudentId.values());
        const classAvg =
          vals.length > 0
            ? Number((vals.reduce((acc, v) => acc + v, 0) / vals.length).toFixed(1))
            : null;
        return {
          ...col,
          classAvg,
        };
      });
  }, [matrix.rows, isLangSubj, selectedSubject, termFilter, lang]);

  const hasAnyProposalInTable = useMemo(() => {
    if (isLangSubj) return false;
    for (const summary of indicatorByStudentId.values()) {
      if (
        summary.OJ.isProposal ||
        summary.OJE.isProposal ||
        summary.ENE.isProposal ||
        summary.PE.isProposal ||
        summary.ZE.isProposal
      ) {
        return true;
      }
    }
    return false;
  }, [isLangSubj, indicatorByStudentId]);

  const ingurunePartialWarningKind = useMemo<'OJ_ONLY' | 'OJE_ONLY' | null>(() => {
    if (!isIngurune) return null;
    for (const summary of indicatorByStudentId.values()) {
      if (summary.partialAxisWarning) return summary.partialAxisWarning;
    }
    return null;
  }, [isIngurune, indicatorByStudentId]);

  // Chronological per-test class average evolution points (sorted oldest -> newest)
  const classEvolutionPoints = useMemo<ClassEvolutionPoint[]>(() => {
    const bucketMap = new Map<
      string,
      {
        key: string;
        date: string;
        title: string;
        topic?: string;
        skill?: 'reading' | 'writing';
        skillLabel?: string;
        scores: number[];
        isEquivalentScale: boolean;
      }
    >();

    for (const row of matrix.rows) {
      for (const ev of row.student.evaluations || []) {
        if (resolveEvaluationSubject(ev) !== selectedSubject) continue;
        if (ev.isUngraded) continue;
        if (termFilter !== 'all' && getEvaluationTermByDate(ev.date) !== termFilter) continue;

        const normTitle = ev.title.trim().toLowerCase();
        const isEvLang = isLanguageSubject(selectedSubject);
        const evSkill: 'reading' | 'writing' | undefined = isEvLang
          ? ev.type === 'reading'
            ? 'reading'
            : 'writing'
          : undefined;
        const key = evSkill
          ? `${ev.date}::${evSkill}::${normTitle}`
          : `${ev.date}::${normTitle}`;
        let bucket = bucketMap.get(key);
        if (!bucket) {
          let topic: string | undefined;
          if (selectedSubject === 'ingurune') {
            topic =
              ev.topic ||
              ev.inguruneTopicTitle ||
              getInguruneTopicTitle(ev.inguruneTopicId);
          } else if (selectedSubject === 'matematika' && ev.source !== 'official_term_grade') {
            const blockLabel = getMathBlockShortLabel(resolveMathBlockNumber(ev));
            const topicMeta = getMathTopicById(ev.mathTopicId);
            const topicName = topicMeta?.title || ev.mathTopicTitle;
            topic = topicName ? `${blockLabel} · ${topicName}` : blockLabel;
          }
          bucket = {
            key,
            date: ev.date,
            title: ev.title.trim(),
            topic,
            skill: evSkill,
            skillLabel:
              evSkill === 'reading'
                ? t.reports.readingSeries
                : evSkill === 'writing'
                  ? t.reports.writingSeries
                  : undefined,
            scores: [],
            isEquivalentScale: ev.source === 'official_term_grade',
          };
          bucketMap.set(key, bucket);
        }

        const score = Number(ev.overallScore);
        if (Number.isFinite(score)) {
          bucket.scores.push(score);
        }
      }
    }

    return Array.from(bucketMap.values())
      .filter((b) => b.scores.length > 0)
      .sort((a, b) => {
        const d = a.date.localeCompare(b.date);
        return d !== 0 ? d : a.title.localeCompare(b.title);
      })
      .map((b) => {
        const avgVal = Number(
          (b.scores.reduce((acc, v) => acc + v, 0) / b.scores.length).toFixed(2)
        );
        const shortTitle = b.title.length > 14 ? `${b.title.slice(0, 13)}…` : b.title;
        const term = getEvaluationTermByDate(b.date);
        return {
          key: b.key,
          date: b.date,
          displayDate: formatIsoToDisplayDate(b.date),
          xLabel: `${formatIsoToShortDate(b.date)} · ${shortTitle}`,
          title: b.title,
          topic: b.topic,
          skill: b.skill,
          skillLabel: b.skillLabel,
          termShort: getTermLabel(term, lang, true),
          classAvg: avgVal,
          evaluatedCount: b.scores.length,
          isEquivalentScale: b.isEquivalentScale,
        };
      });
  }, [matrix.rows, selectedSubject, termFilter, lang, t]);

  const activeGroupLabel =
    effectiveGroupId === 'all'
      ? t.reports.allGroups
      : groups.find((g) => g.id === effectiveGroupId)?.name || t.reports.allGroups;

  const activeTermLabel =
    termFilter === 'all' ? t.subjects.terms.all : getTermLabel(termFilter, lang, false);

  const handleSort = (field: SortField) => {
    if (sortField === field) {
      setSortAsc((v) => !v);
    } else {
      setSortField(field);
      setSortAsc(field === 'name');
    }
  };

  const handleExportCsv = () => {
    if (isLangSubj) {
      exportClassMatrixToCsv(matrix, lang, activeGroupLabel, activeSubjectLabel);
      onNotify(t.toasts.csvExported, 'success');
      return;
    }

    // Subject-specific CSV export for Ingurune (OJ, OJE, Globala + tests) and Matematika (ENE, PE, ZE, Globala + tests) — NO Irakurmena / JP
    const paramHeaders = isIngurune ? ['OJ', 'OJE', 'Globala'] : ['ENE', 'PE', 'ZE', 'Globala'];
    const testHeaders = subjectTestColumns.map((col) =>
      col.blockLabel
        ? `${col.title} (${col.blockLabel} - ${col.topicSubtitle})`
        : `${col.title} (${col.topicSubtitle})`
    );
    const headers = [
      lang === 'eu' ? 'ID Kodea' : 'Código ID',
      lang === 'eu' ? 'Ikaslea' : 'Alumno/a',
      ...paramHeaders,
      ...testHeaders,
    ];

    const dataRows = sortedRows.map((row) => {
      const ind = indicatorByStudentId.get(row.student.id);
      const globalCellText = ind?.finalLabel
        ? ind.globalNumeric !== null && ind.finalIsProposal
          ? `${ind.globalCode || ''} (${ind.globalNumeric.toFixed(1)})`.trim()
          : ind.finalLabel
        : '—';
      const paramCells = isIngurune
        ? [ind?.OJ.code ?? '—', ind?.OJE.code ?? '—', globalCellText]
        : [ind?.ENE.code ?? '—', ind?.PE.code ?? '—', ind?.ZE.code ?? '—', globalCellText];
      const testCells = subjectTestColumns.map((col) => {
        const s = col.scoresByStudentId.get(row.student.id);
        return s !== undefined ? s.toFixed(1).replace('.', ',') : '';
      });
      return [row.student.code, row.student.fullName, ...paramCells, ...testCells];
    });

    const csv = [headers, ...dataRows]
      .map((line) => line.map((cell) => escapeCsvCell(cell)).join(';'))
      .join('\r\n');

    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const safeSubj = selectedSubject;
    const safeGroup = activeGroupLabel.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    a.href = url;
    a.download = `txostena-${safeSubj}-${safeGroup}-${termFilter}-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify(t.toasts.csvExported, 'success');
  };

  const renderTrendBadge = (direction: TrendDirection, delta: number | null) => {
    if (direction === 'none' || delta === null) {
      return <span className="text-[10px] text-slate-300">—</span>;
    }
    const sign = delta > 0 ? `+${delta.toFixed(1)}` : delta.toFixed(1);
    if (direction === 'up') {
      return (
        <span className="inline-flex items-center gap-0.5 rounded-full bg-[#00D09C]/15 border border-[#00D09C]/30 px-2 py-0.5 text-[10px] font-bold text-[#008663] whitespace-nowrap tabular-nums">
          ↗ {t.reports.trendUp} ({sign})
        </span>
      );
    }
    if (direction === 'down') {
      return (
        <span className="inline-flex items-center gap-0.5 rounded-full bg-[#E55353]/12 border border-[#E55353]/25 px-2 py-0.5 text-[10px] font-bold text-[#C93B3B] whitespace-nowrap tabular-nums">
          ↘ {t.reports.trendDown} ({sign})
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-0.5 rounded-full bg-[#F2F4F7] px-2 py-0.5 text-[10px] font-bold text-slate-600 whitespace-nowrap tabular-nums">
        → {t.reports.trendStable} ({sign})
      </span>
    );
  };

  const renderIndicatorCell = (cell?: IndicatorCellValue) => {
    if (!cell || !cell.code) {
      return <span className="text-[11px] font-semibold text-slate-300">—</span>;
    }

    const baseTooltip = getQualitativeTooltip(cell.code);
    const proposalLabel = lang === 'eu' ? 'Proposamena' : 'Propuesta';
    const fullTooltip = cell.isProposal
      ? `${proposalLabel}: ${baseTooltip}${
          cell.numericAvg !== null ? ` (${cell.numericAvg.toFixed(1)} / 10)` : ''
        }`
      : baseTooltip;

    return (
      <div className="inline-flex flex-col items-center gap-0.5" title={fullTooltip}>
        <span
          className={`inline-flex items-center justify-center gap-0.5 rounded-full border px-2 py-0.5 text-[10px] font-extrabold leading-tight ${
            cell.isProposal ? 'border-dashed' : ''
          } ${getQualitativeBadgeClasses(cell.code)}`}
        >
          <span>{cell.code}</span>
          {cell.isProposal && (
            <Sparkles className="h-2.5 w-2.5 shrink-0 opacity-80" aria-hidden="true" />
          )}
        </span>
        {cell.isProposal && (
          <span className="text-[8.5px] font-bold text-slate-500 tabular-nums leading-none">
            {cell.numericAvg !== null ? cell.numericAvg.toFixed(1) : proposalLabel}
          </span>
        )}
      </div>
    );
  };

  // Unused EvaluationRecord type guard to keep clean imports
  const _checkEvalType: EvaluationRecord | null = null;
  void _checkEvalType;

  return (
    <div className="space-y-3">
      {/* Dedicated Formal A4 Print Header for Class Matrix */}
      <div className="hidden print:block border-b-2 border-[#111A21] pb-4 mb-2">
        <div className="flex items-end justify-between gap-4">
          <div className="space-y-1">
            <p className="text-[10px] font-bold uppercase tracking-wider text-[#008663]">
              {t.curriculumBadge}
            </p>
            <h1 className="text-xl font-extrabold text-[#111A21]">
              {t.reports.printMatrixTitle} · {activeSubjectLabel} · {activeGroupLabel} ·{' '}
              {activeTermLabel}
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
        </div>
      </div>

      {/* Compact Page Header */}
      <div className="no-print flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#111A21] text-[#00D09C]">
            <BarChart3 className="h-4 w-4" />
          </span>
          <div className="min-w-0">
            <h2 className="text-lg sm:text-xl font-extrabold tracking-tight text-[#111A21] leading-tight">
              {t.reports.title}
            </h2>
            <p className="text-[11px] text-slate-500 truncate max-w-2xl">{t.reports.subtitle}</p>
          </div>
        </div>

        {/* Compact Export to Excel (.csv) & Print Matrix CTAs */}
        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => window.print()}
            disabled={matrix.rows.length === 0}
            className="inline-flex items-center gap-1.5 rounded-full bg-[#111A21] px-3.5 py-1.5 text-[11px] font-bold text-white shadow-xs hover:bg-[#18222B] transition disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Printer className="h-3.5 w-3.5 text-[#00D09C]" />
            {t.reports.printMatrixBtn}
          </button>

          <button
            type="button"
            onClick={handleExportCsv}
            disabled={matrix.rows.length === 0}
            className="inline-flex items-center gap-1.5 rounded-full bg-[#00D09C] px-3.5 py-1.5 text-[11px] font-extrabold text-[#0B1F1A] shadow-sm shadow-[#00D09C]/25 hover:bg-[#00B588] transition disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5" />
            {t.reports.exportCsvBtn}
          </button>
        </div>
      </div>

      {/* Compact Chart + Integrated Right Controls Card (NO duplicate filter row, NO top 4 KPI cards) */}
      <div className="rounded-2xl bg-white p-3 sm:p-3.5 shadow-[0_1px_10px_rgba(17,26,33,0.04)] border border-[#111A21]/[0.05]">
        <div className="flex flex-col lg:flex-row gap-3 lg:gap-4 items-stretch">
          {/* LEFT: Compact Chronological Chart */}
          <div className="flex-1 min-w-0 flex flex-col">
            <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2 min-w-0">
                <h3 className="text-xs sm:text-sm font-extrabold text-[#111A21] truncate">
                  {lang === 'eu'
                    ? `${activeSubjectLabel} · ${activeGroupLabel}`
                    : `${activeSubjectLabel} · ${activeGroupLabel}`}
                </h3>
                <span className="rounded-full bg-[#111A21] px-2 py-0.5 text-[10px] font-extrabold text-[#00D09C] shrink-0">
                  {activeTermLabel}
                </span>
              </div>

              {/* Compact Top Legend for Language Subjects (Idazmena vs Irakurmena) */}
              {isLangSubj && (
                <div className="flex items-center gap-3 text-[10.5px] font-bold text-slate-600 shrink-0">
                  <span className="inline-flex items-center gap-1.5">
                    <span
                      className="h-2.5 w-2.5 rounded-xs shrink-0"
                      style={{ backgroundColor: WRITING_BAR_COLOR }}
                    />
                    {t.reports.writingSeries}
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span
                      className="h-2.5 w-2.5 rounded-xs shrink-0"
                      style={{ backgroundColor: READING_BAR_COLOR }}
                    />
                    {t.reports.readingSeries}
                  </span>
                </div>
              )}
            </div>

            {classEvolutionPoints.length === 0 ? (
              <div className="flex h-[155px] items-center justify-center rounded-xl bg-[#F2F4F7] text-xs text-slate-500 px-4 text-center">
                {t.reports.chartEmpty}
              </div>
            ) : isLangSubj ? (
              <div className="w-full h-[175px] min-h-[175px] max-h-[175px] overflow-hidden relative">
                <ResponsiveContainer width="100%" height={175}>
                  <BarChart
                    data={classEvolutionPoints}
                    margin={{ top: 6, right: 12, left: -20, bottom: 8 }}
                    barCategoryGap="24%"
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#E7ECF0" vertical={false} />
                    <XAxis
                      dataKey="xLabel"
                      interval={0}
                      angle={classEvolutionPoints.length > 4 ? -16 : 0}
                      textAnchor={classEvolutionPoints.length > 4 ? 'end' : 'middle'}
                      height={classEvolutionPoints.length > 4 ? 42 : 24}
                      tick={{ fontSize: 10, fill: '#64748b', fontWeight: 600 }}
                      axisLine={{ stroke: '#E7ECF0' }}
                      tickLine={false}
                      tickMargin={4}
                    />
                    <YAxis
                      domain={[0, 10]}
                      ticks={[0, 2, 4, 6, 8, 10]}
                      tick={{ fontSize: 10, fill: '#64748b' }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip
                      cursor={{ fill: 'rgba(17, 26, 33, 0.04)' }}
                      content={
                        <CustomClassEvolutionTooltip
                          subjectLabel={activeSubjectLabel}
                          lang={lang}
                          t={t}
                        />
                      }
                    />
                    <Bar
                      dataKey="classAvg"
                      radius={[6, 6, 0, 0]}
                      maxBarSize={36}
                      isAnimationActive={false}
                    >
                      {classEvolutionPoints.map((entry) => (
                        <Cell
                          key={entry.key}
                          fill={
                            entry.skill === 'reading' ? READING_BAR_COLOR : WRITING_BAR_COLOR
                          }
                        />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <div className="w-full h-[175px] min-h-[175px] max-h-[175px] overflow-hidden relative">
                <ResponsiveContainer width="100%" height={175}>
                  <AreaChart
                    data={classEvolutionPoints}
                    margin={{ top: 6, right: 12, left: -20, bottom: 8 }}
                  >
                    <defs>
                      <linearGradient id="reportMintFill" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#00D09C" stopOpacity={0.34} />
                        <stop offset="95%" stopColor="#00D09C" stopOpacity={0.02} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E7ECF0" vertical={false} />
                    <XAxis
                      dataKey="xLabel"
                      interval={0}
                      angle={classEvolutionPoints.length > 4 ? -16 : 0}
                      textAnchor={classEvolutionPoints.length > 4 ? 'end' : 'middle'}
                      height={classEvolutionPoints.length > 4 ? 42 : 24}
                      tick={{ fontSize: 10, fill: '#64748b', fontWeight: 600 }}
                      axisLine={{ stroke: '#E7ECF0' }}
                      tickLine={false}
                      tickMargin={4}
                    />
                    <YAxis
                      domain={[0, 10]}
                      ticks={[0, 2, 4, 6, 8, 10]}
                      tick={{ fontSize: 10, fill: '#64748b' }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip
                      content={
                        <CustomClassEvolutionTooltip
                          subjectLabel={activeSubjectLabel}
                          lang={lang}
                          t={t}
                        />
                      }
                    />
                    <Legend wrapperStyle={{ fontSize: '10.5px', paddingTop: '0px' }} />
                    <Area
                      type="monotone"
                      dataKey="classAvg"
                      name={
                        lang === 'eu'
                          ? `Gelaren batez bestekoa (${activeSubjectLabel})`
                          : `Media de clase (${activeSubjectLabel})`
                      }
                      stroke="#00D09C"
                      strokeWidth={2.5}
                      fill="url(#reportMintFill)"
                      connectNulls
                      isAnimationActive={false}
                      dot={{ r: 4, fill: '#111A21', stroke: '#00D09C', strokeWidth: 2 }}
                      activeDot={{ r: 6, fill: '#00D09C', stroke: '#111A21', strokeWidth: 2 }}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>

          {/* RIGHT: Compact Subject + Term (+ Group) Controls Panel inside the same card */}
          <div className="no-print lg:w-[228px] xl:w-[244px] shrink-0 border-t lg:border-t-0 lg:border-l border-slate-100 pt-2.5 lg:pt-0 lg:pl-3.5 flex flex-col justify-between gap-2.5">
            {/* Subject Switcher */}
            <div className="space-y-1">
              <p className="text-[9.5px] font-extrabold uppercase tracking-wider text-slate-400">
                {t.subjects.label}
              </p>
              <div className="flex flex-wrap gap-1">
                {allowedSubjects.map((subj) => {
                  const active = selectedSubject === subj;
                  return (
                    <button
                      key={subj}
                      type="button"
                      onClick={() => setSelectedSubject(subj)}
                      className={`rounded-full px-2.5 py-1 text-[11px] font-extrabold transition ${
                        active
                          ? subj === 'castellano'
                            ? 'bg-[#111A21] text-white shadow-2xs'
                            : 'bg-[#00D09C] text-[#0B1F1A] shadow-2xs'
                          : 'bg-[#F2F4F7] text-slate-600 hover:bg-[#E5EAF0] hover:text-[#111A21]'
                      }`}
                    >
                      {getSubjectLabel(subj, lang)}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Term Switcher */}
            <div className="space-y-1">
              <p className="text-[9.5px] font-extrabold uppercase tracking-wider text-slate-400">
                {t.subjects.terms.filterLabel}
              </p>
              <div className="flex flex-wrap gap-1">
                {(['all', ...EVALUATION_TERMS] as TermFilterValue[]).map((termVal) => {
                  const active = termFilter === termVal;
                  const label =
                    termVal === 'all' ? t.subjects.terms.all : getTermLabel(termVal, lang, true);
                  return (
                    <button
                      key={termVal}
                      type="button"
                      onClick={() => setTermFilter(termVal)}
                      className={`rounded-full px-2.5 py-1 text-[11px] font-extrabold transition ${
                        active
                          ? 'bg-[#111A21] text-[#00D09C] shadow-2xs'
                          : 'bg-[#F2F4F7] text-slate-600 hover:bg-[#E5EAF0] hover:text-[#111A21]'
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Group Pills (shown compactly when teacher has multiple groups or as group badge) */}
            {allowedGroupsForSubject.length > 0 && (
              <div className="flex flex-wrap items-center gap-1 pt-1 border-t border-slate-100">
                {allowedGroupsForSubject.length > 1 && (
                  <button
                    type="button"
                    onClick={() => setSelectedGroupId('all')}
                    className={`rounded-full px-2 py-0.5 text-[10px] font-bold transition tabular-nums ${
                      effectiveGroupId === 'all'
                        ? 'bg-[#111A21] text-white shadow-2xs'
                        : 'bg-[#F2F4F7] text-slate-600 hover:bg-[#E5EAF0]'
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
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold transition tabular-nums ${
                        active
                          ? 'bg-[#111A21] text-[#00D09C] shadow-2xs'
                          : 'bg-[#F2F4F7] text-[#111A21] hover:bg-[#E5EAF0]'
                      }`}
                    >
                      {grp.name} ({count})
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* COMPACT CLASS PANORAMA MATRIX TABLE */}
      <div className="rounded-2xl bg-white shadow-[0_1px_10px_rgba(17,26,33,0.04)] border border-[#111A21]/[0.05] overflow-hidden">
        <div className="flex flex-col gap-2 border-b border-slate-100 px-3.5 py-3 sm:px-4 md:flex-row md:items-center md:justify-between">
          <div className="space-y-0.5 min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <h3 className="text-sm font-extrabold text-[#111A21]">
                {t.reports.matrixTitle} · {activeSubjectLabel} · {activeGroupLabel}
              </h3>
              <span className="rounded-full bg-[#111A21] px-2 py-0.5 text-[10px] font-extrabold text-[#00D09C]">
                {activeTermLabel}
              </span>
              {hasAnyProposalInTable && (
                <span className="inline-flex items-center gap-1 rounded-full border border-dashed border-[#00D09C]/60 bg-[#00D09C]/10 px-2 py-0.5 text-[10px] font-extrabold text-[#007D5E]">
                  <Sparkles className="h-2.5 w-2.5" />
                  {lang === 'eu'
                    ? 'Proposamen automatikoa (2. / 3. Eb.)'
                    : 'Propuesta automática (2ª / 3ª Ev.)'}
                </span>
              )}
              {ingurunePartialWarningKind && (
                <span className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-[10px] font-extrabold text-amber-800">
                  <AlertTriangle className="h-2.5 w-2.5 shrink-0" />
                  {ingurunePartialWarningKind === 'OJ_ONLY'
                    ? lang === 'eu'
                      ? 'OJ probak bakarrik (OJE falta da)'
                      : 'Solo pruebas de OJ (falta OJE)'
                    : lang === 'eu'
                      ? 'OJE probak bakarrik (OJ falta da)'
                      : 'Solo pruebas de OJE (falta OJ)'}
                </span>
              )}
            </div>
          </div>

          <div className="no-print relative w-full md:w-56 shrink-0">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t.reports.searchPlaceholder}
              className="w-full rounded-full border border-transparent bg-[#F2F4F7] py-1.5 pl-8 pr-3 text-[11px] font-medium text-[#111A21] placeholder:text-slate-400 focus:border-[#00D09C] focus:bg-white focus:outline-none"
            />
          </div>
        </div>

        {sortedRows.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">{t.reports.noStudents}</div>
        ) : isLangSubj ? (
          /* EUSKARA & CASTELLANO COMPACT TABLE */
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead className="bg-[#F2F4F7] text-[9.5px] font-extrabold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="sticky left-0 z-10 bg-[#F2F4F7] py-2 pl-3.5 pr-2.5">
                    <button
                      type="button"
                      onClick={() => handleSort('name')}
                      className="inline-flex items-center gap-1 hover:text-[#111A21]"
                    >
                      {t.reports.colStudent}
                      <ArrowUpDown className="h-2.5 w-2.5" />
                    </button>
                  </th>
                  <th className="py-2 px-2 text-center">
                    <button
                      type="button"
                      onClick={() => handleSort('evals')}
                      className="inline-flex items-center gap-1 hover:text-[#111A21]"
                    >
                      {t.reports.colEvals}
                      <ArrowUpDown className="h-2.5 w-2.5" />
                    </button>
                  </th>
                  <th className="py-2 px-2 text-center">
                    <button
                      type="button"
                      onClick={() => handleSort('global')}
                      className="inline-flex items-center gap-1 hover:text-[#111A21]"
                    >
                      {t.reports.colGlobal}
                      <ArrowUpDown className="h-2.5 w-2.5" />
                    </button>
                  </th>
                  <th className="py-2 px-2 text-center text-[#111A21]">
                    <button
                      type="button"
                      onClick={() => handleSort('reading')}
                      className="inline-flex items-center gap-1 hover:text-[#00A87E]"
                    >
                      {t.reports.colReading}
                      <ArrowUpDown className="h-2.5 w-2.5" />
                    </button>
                  </th>
                  <th className="py-2 px-2 text-center text-[#008663]">
                    <button
                      type="button"
                      onClick={() => handleSort('writing')}
                      className="inline-flex items-center gap-1 hover:text-[#0B5A46]"
                    >
                      {t.reports.colWriting}
                      <ArrowUpDown className="h-2.5 w-2.5" />
                    </button>
                  </th>

                  {/* Dynamic Columns for Each Worked Text Typology */}
                  {matrix.workedTypologies.map((tid) => {
                    const meta = TEXT_TYPOLOGIES.find((item) => item.id === tid);
                    return (
                      <th
                        key={tid}
                        className="py-2 px-2 text-center text-[9.5px] text-slate-500 whitespace-nowrap"
                      >
                        {meta ? meta.title[lang] : tid}
                      </th>
                    );
                  })}

                  <th className="py-2 pl-2 pr-3.5 text-right">{t.reports.colTrend}</th>
                </tr>
              </thead>

              <tbody className="divide-y divide-slate-100 text-[11px]">
                {sortedRows.map((row) => (
                  <tr
                    key={row.student.id}
                    onClick={() => onOpenStudentDossier(row.student.id, selectedSubject)}
                    className="group cursor-pointer hover:bg-[#F2F4F7]/80 transition"
                  >
                    <td className="sticky left-0 z-10 bg-white group-hover:bg-[#F2F4F7] py-1.5 pl-3.5 pr-2.5 transition">
                      <div className="flex items-center gap-2 min-w-[165px]">
                        <code className="rounded-md bg-[#111A21] px-1.5 py-0.5 font-mono text-[9.5px] font-bold text-[#00D09C]">
                          {row.student.code}
                        </code>
                        <span className="font-extrabold text-[#111A21] group-hover:text-[#008663] truncate">
                          {row.student.fullName}
                        </span>
                        <ExternalLink className="h-2.5 w-2.5 shrink-0 text-slate-300 group-hover:text-[#00A87E] transition" />
                      </div>
                    </td>

                    <td className="py-1.5 px-2 text-center font-bold text-slate-600 tabular-nums">
                      {row.totalEvals}
                    </td>

                    <td className="py-1.5 px-2 text-center">
                      {row.globalAvg !== null ? (
                        <span
                          className={`inline-block rounded-full border px-2 py-0.5 text-[10.5px] font-extrabold tabular-nums ${getScoreBadgeClasses(
                            row.globalAvg
                          )}`}
                        >
                          {formatScoreCell(row.globalAvg)}
                        </span>
                      ) : (
                        <span className="text-slate-300">—</span>
                      )}
                    </td>

                    <td className="py-1.5 px-2 text-center font-extrabold text-[#111A21] tabular-nums">
                      {formatScoreCell(row.readingAvg)}
                    </td>

                    <td className="py-1.5 px-2 text-center font-extrabold text-[#008663] tabular-nums">
                      {formatScoreCell(row.writingAvg)}
                    </td>

                    {matrix.workedTypologies.map((tid) => {
                      const val = row.typologyAvgs[tid];
                      return (
                        <td
                          key={tid}
                          className="py-1.5 px-2 text-center font-semibold text-slate-700 tabular-nums"
                        >
                          {formatScoreCell(val)}
                        </td>
                      );
                    })}

                    <td className="py-1.5 pl-2 pr-3.5 text-right">
                      {renderTrendBadge(row.trend.direction, row.trend.delta)}
                    </td>
                  </tr>
                ))}
              </tbody>

              {/* Summary Footer Row: Class Averages */}
              <tfoot className="bg-[#111A21] font-extrabold text-[11px] text-white">
                <tr>
                  <td className="sticky left-0 z-10 bg-[#111A21] py-2 pl-3.5 pr-2.5">
                    {t.reports.groupAvgRow}
                  </td>
                  <td className="py-2 px-2 text-center tabular-nums">
                    {matrix.totalEvaluations}
                  </td>
                  <td className="py-2 px-2 text-center text-[#00D09C] tabular-nums">
                    {formatScoreCell(matrix.classGlobalAvg)}
                  </td>
                  <td className="py-2 px-2 text-center tabular-nums">
                    {formatScoreCell(matrix.classReadingAvg)}
                  </td>
                  <td className="py-2 px-2 text-center text-[#00D09C] tabular-nums">
                    {formatScoreCell(matrix.classWritingAvg)}
                  </td>
                  {matrix.workedTypologies.map((tid) => (
                    <td key={tid} className="py-2 px-2 text-center text-slate-200 tabular-nums">
                      {formatScoreCell(matrix.classTypologyAvgs[tid])}
                    </td>
                  ))}
                  <td className="py-2 pl-2 pr-3.5 text-right text-[10.5px] text-[#00D09C] tabular-nums">
                    ↗ {improvingCount}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        ) : (
          /* INGURUNE (OJ, OJE, Globala + Tests) & MATEMATIKA (ENE, PE, ZE, Globala + Tests) COMPACT TABLE */
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead className="bg-[#F2F4F7] text-[9.5px] font-extrabold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="sticky left-0 z-10 bg-[#F2F4F7] py-2 pl-3.5 pr-3 border-r border-slate-200/70 shadow-[2px_0_6px_-4px_rgba(17,26,33,0.12)]">
                    <button
                      type="button"
                      onClick={() => handleSort('name')}
                      className="inline-flex items-center gap-1 hover:text-[#111A21]"
                    >
                      {t.reports.colStudent}
                      <ArrowUpDown className="h-2.5 w-2.5" />
                    </button>
                  </th>

                  {isIngurune && (
                    <>
                      <th
                        className="py-2 px-2 text-center text-[#111A21] whitespace-nowrap"
                        title={t.subjects.terms.ojFull}
                      >
                        <div>{t.subjects.studentColumns.oj}</div>
                        <div className="text-[8.5px] font-semibold normal-case text-slate-400">
                          50%
                        </div>
                      </th>
                      <th
                        className="py-2 px-2 text-center text-[#008663] whitespace-nowrap"
                        title={t.subjects.terms.ojeFull}
                      >
                        <div>{t.subjects.studentColumns.oje}</div>
                        <div className="text-[8.5px] font-semibold normal-case text-slate-400">
                          50%
                        </div>
                      </th>
                      <th className="py-2 px-2.5 text-center text-[#111A21] whitespace-nowrap border-r border-slate-200/70 bg-[#E6FBF5]/60">
                        <div>{t.reports.colGlobal}</div>
                        <div className="text-[8.5px] font-semibold normal-case text-[#007D5E]">
                          OJ+OJE
                        </div>
                      </th>
                    </>
                  )}

                  {isMatematika && (
                    <>
                      <th
                        className="py-2 px-2 text-center text-[#111A21] whitespace-nowrap"
                        title={t.subjects.terms.eneFull}
                      >
                        <div>{t.subjects.studentColumns.ene}</div>
                        <div className="text-[8.5px] font-semibold normal-case text-slate-400">
                          1/3
                        </div>
                      </th>
                      <th
                        className="py-2 px-2 text-center text-[#008663] whitespace-nowrap"
                        title={t.subjects.terms.peFull}
                      >
                        <div>{t.subjects.studentColumns.problemak}</div>
                        <div className="text-[8.5px] font-semibold normal-case text-slate-400">
                          1/3
                        </div>
                      </th>
                      <th
                        className="py-2 px-2 text-center text-[#111A21] whitespace-nowrap"
                        title={t.subjects.terms.zeFull}
                      >
                        <div>{t.subjects.studentColumns.zenbakikuntza}</div>
                        <div className="text-[8.5px] font-semibold normal-case text-slate-400">
                          1/3
                        </div>
                      </th>
                      <th className="py-2 px-2.5 text-center text-[#111A21] whitespace-nowrap border-r border-slate-200/70 bg-[#E6FBF5]/60">
                        <div>{t.reports.colGlobal}</div>
                        <div className="text-[8.5px] font-semibold normal-case text-[#007D5E]">
                          ZE+ENE+PE
                        </div>
                      </th>
                    </>
                  )}

                  {/* Dynamic Columns: 1 per test performed in this subject & term */}
                  {subjectTestColumns.map((col) => (
                    <th
                      key={col.key}
                      className="py-2 px-2 text-center align-bottom min-w-[115px] max-w-[165px]"
                    >
                      <div className="flex flex-col items-center gap-0.5">
                        <span
                          className="text-[10.5px] font-extrabold normal-case text-[#111A21] leading-tight line-clamp-2"
                          title={col.title}
                        >
                          {col.title}
                        </span>
                        <span
                          className="inline-flex items-center gap-1 rounded-full bg-white border border-[#111A21]/10 px-1.5 py-0.5 text-[8.5px] font-bold normal-case text-slate-600 max-w-[155px] truncate"
                          title={
                            col.blockLabel
                              ? `${col.blockLabel} · ${col.topicSubtitle}`
                              : col.topicSubtitle
                          }
                        >
                          {col.blockLabel && (
                            <span className="text-[#008663] font-extrabold shrink-0">
                              {col.blockLabel}
                            </span>
                          )}
                          <span className="truncate">{col.topicSubtitle}</span>
                        </span>
                        {col.evaluatedAxes && col.evaluatedAxes.length > 0 && (
                          <span className="text-[8.5px] font-extrabold text-[#008663]">
                            {col.evaluatedAxes.join(' · ')}
                          </span>
                        )}
                      </div>
                    </th>
                  ))}
                </tr>
              </thead>

              <tbody className="divide-y divide-slate-100 text-[11px]">
                {sortedRows.map((row) => {
                  const ind = indicatorByStudentId.get(row.student.id);
                  return (
                    <tr
                      key={row.student.id}
                      onClick={() => onOpenStudentDossier(row.student.id, selectedSubject)}
                      className="group cursor-pointer hover:bg-[#F2F4F7]/80 transition"
                    >
                      <td className="sticky left-0 z-10 bg-white group-hover:bg-[#F2F4F7] py-1.5 pl-3.5 pr-3 border-r border-slate-100 shadow-[2px_0_6px_-4px_rgba(17,26,33,0.1)] transition">
                        <div className="flex items-center gap-2 min-w-[165px]">
                          <code className="rounded-md bg-[#111A21] px-1.5 py-0.5 font-mono text-[9.5px] font-bold text-[#00D09C]">
                            {row.student.code}
                          </code>
                          <span className="font-extrabold text-[#111A21] group-hover:text-[#008663] truncate">
                            {row.student.fullName}
                          </span>
                          <ExternalLink className="h-2.5 w-2.5 shrink-0 text-slate-300 group-hover:text-[#00A87E] transition" />
                        </div>
                      </td>

                      {isIngurune && (
                        <>
                          <td className="py-1.5 px-2 text-center">
                            {renderIndicatorCell(ind?.OJ)}
                          </td>
                          <td className="py-1.5 px-2 text-center">
                            {renderIndicatorCell(ind?.OJE)}
                          </td>
                          <td className="py-1.5 px-2.5 text-center border-r border-slate-100 bg-[#E6FBF5]/25">
                            {ind?.finalLabel ? (
                              <div className="inline-flex flex-col items-center gap-0.5">
                                <span
                                  className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-extrabold leading-tight ${
                                    ind.finalIsProposal ? 'border-dashed' : ''
                                  } ${getQualitativeBadgeClasses(ind.globalCode || ind.finalLabel)}`}
                                >
                                  <span>
                                    {ind.finalIsProposal && ind.globalCode
                                      ? ind.globalCode
                                      : ind.finalLabel}
                                  </span>
                                  {ind.partialAxisWarning && (
                                    <AlertTriangle className="h-2.5 w-2.5 text-amber-600" />
                                  )}
                                </span>
                                {ind.globalNumeric !== null && ind.finalIsProposal && (
                                  <span className="text-[8.5px] font-bold text-slate-500 tabular-nums leading-none">
                                    {ind.globalNumeric.toFixed(1)}
                                  </span>
                                )}
                              </div>
                            ) : (
                              <span className="text-slate-300">—</span>
                            )}
                          </td>
                        </>
                      )}

                      {isMatematika && (
                        <>
                          <td className="py-1.5 px-2 text-center">
                            {renderIndicatorCell(ind?.ENE)}
                          </td>
                          <td className="py-1.5 px-2 text-center">
                            {renderIndicatorCell(ind?.PE)}
                          </td>
                          <td className="py-1.5 px-2 text-center">
                            {renderIndicatorCell(ind?.ZE)}
                          </td>
                          <td className="py-1.5 px-2.5 text-center border-r border-slate-100 bg-[#E6FBF5]/25">
                            {ind?.finalLabel ? (
                              <div className="inline-flex flex-col items-center gap-0.5">
                                <span
                                  className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-extrabold leading-tight ${
                                    ind.finalIsProposal ? 'border-dashed' : ''
                                  } ${getQualitativeBadgeClasses(ind.globalCode || ind.finalLabel)}`}
                                >
                                  {ind.finalIsProposal && ind.globalCode
                                    ? ind.globalCode
                                    : ind.finalLabel}
                                </span>
                                {ind.globalNumeric !== null && ind.finalIsProposal && (
                                  <span className="text-[8.5px] font-bold text-slate-500 tabular-nums leading-none">
                                    {ind.globalNumeric.toFixed(1)}
                                  </span>
                                )}
                              </div>
                            ) : (
                              <span className="text-slate-300">—</span>
                            )}
                          </td>
                        </>
                      )}

                      {subjectTestColumns.map((col) => {
                        const score = col.scoresByStudentId.get(row.student.id);
                        const qual = score !== undefined ? scoreToQualitativeCode(score) : null;
                        return (
                          <td key={col.key} className="py-1.5 px-2 text-center tabular-nums">
                            {score !== undefined && qual ? (
                              <div
                                className="inline-flex flex-col items-center gap-0.5"
                                title={`${score.toFixed(1)} / 10 · ${getQualitativeTooltip(qual)}`}
                              >
                                <span
                                  className={`inline-flex items-center justify-center rounded-full border px-2 py-0.5 text-[10.5px] font-extrabold leading-tight ${getScoreBadgeClasses(
                                    score
                                  )}`}
                                >
                                  {score.toFixed(1)}
                                </span>
                                <span className="text-[8.5px] font-extrabold text-slate-500 leading-none">
                                  {qual}
                                </span>
                              </div>
                            ) : (
                              <span className="text-slate-300">—</span>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>

              {subjectTestColumns.length > 0 && (
                <tfoot className="bg-[#111A21] font-extrabold text-[11px] text-white">
                  <tr>
                    <td className="sticky left-0 z-10 bg-[#111A21] py-2 pl-3.5 pr-3 border-r border-white/10">
                      {t.reports.groupAvgRow}
                    </td>
                    {isIngurune && (
                      <>
                        <td className="py-2 px-2 text-center text-slate-400">—</td>
                        <td className="py-2 px-2 text-center text-slate-400">—</td>
                        <td className="py-2 px-2.5 text-center text-[#00D09C] border-r border-white/10">
                          —
                        </td>
                      </>
                    )}
                    {isMatematika && (
                      <>
                        <td className="py-2 px-2 text-center text-slate-400">—</td>
                        <td className="py-2 px-2 text-center text-slate-400">—</td>
                        <td className="py-2 px-2 text-center text-slate-400">—</td>
                        <td className="py-2 px-2.5 text-center text-[#00D09C] border-r border-white/10">
                          —
                        </td>
                      </>
                    )}
                    {subjectTestColumns.map((col) => (
                      <td
                        key={col.key}
                        className="py-2 px-2 text-center text-[#00D09C] tabular-nums"
                      >
                        {formatScoreCell(col.classAvg)}
                      </td>
                    ))}
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
