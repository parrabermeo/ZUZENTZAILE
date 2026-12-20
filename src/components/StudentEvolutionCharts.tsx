import React, { useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  RadarChart,
  PolarGrid,
  PolarAngleAxis,
  PolarRadiusAxis,
  Radar,
} from 'recharts';
import { TrendingUp, Radar as RadarIcon, Filter, Leaf, Calculator } from 'lucide-react';
import type { EvaluationRecord, Language, SubjectId, TextTypologyId } from '../types';
import type { Translations } from '../i18n/translations';
import { TEXT_TYPOLOGIES } from '../data/defaultRubrics';
import { INGURUNE_TOPICS } from '../config/subjects';
import { MATH_TOPIC_BLOCKS, resolveMathBlockNumber } from '../config/mathTopics';
import { isLanguageSubject } from '../utils/subjects';
import { getScoreBadgeClasses } from '../utils/scoreStyles';
import {
  computeStudentRadarData,
  computeStudentTimelineData,
  type TimelinePoint,
} from '../utils/analytics';

interface StudentEvolutionChartsProps {
  evaluations: EvaluationRecord[];
  subject?: SubjectId;
  subjectLabel?: string;
  lang: Language;
  t: Translations;
}

interface CustomLineTooltipProps {
  active?: boolean;
  payload?: Array<{
    name: string;
    value: number;
    color: string;
    payload: TimelinePoint;
  }>;
  lang: Language;
}

const CustomTimelineTooltip: React.FC<CustomLineTooltipProps> = ({ active, payload, lang }) => {
  if (!active || !payload || payload.length === 0) return null;
  const point = payload[0].payload;
  const typMeta = point.typology
    ? TEXT_TYPOLOGIES.find((item) => item.id === point.typology)
    : undefined;

  return (
    <div className="rounded-2xl bg-[#111A21] p-3.5 shadow-xl text-xs max-w-xs text-white border border-white/10">
      <p className="font-mono text-[10px] font-bold text-[#00D09C] tabular-nums">{point.date}</p>
      <p className="mt-0.5 font-extrabold text-white leading-snug">{point.title}</p>
      {typMeta && (
        <span className="mt-1.5 inline-block rounded-full bg-white/10 px-2.5 py-0.5 text-[10px] font-bold text-slate-200">
          {typMeta.title[lang]}
        </span>
      )}
      <div className="mt-2.5 space-y-1.5 border-t border-white/10 pt-2">
        {payload.map((entry) => (
          <div key={entry.name} className="flex items-center justify-between gap-4 font-bold">
            <span className="flex items-center gap-1.5 text-slate-200">
              <span
                className="h-2 w-2 rounded-full"
                style={{ backgroundColor: entry.color }}
              />
              {entry.name}
            </span>
            <span className="text-white tabular-nums">{Number(entry.value).toFixed(1)} / 10</span>
          </div>
        ))}
      </div>
    </div>
  );
};

export const StudentEvolutionCharts: React.FC<StudentEvolutionChartsProps> = ({
  evaluations,
  subject = 'euskera',
  subjectLabel,
  lang,
  t,
}) => {
  const isLang = isLanguageSubject(subject);
  const [modalityFilter, setModalityFilter] = useState<'all' | 'reading' | 'writing'>('all');
  const [typologyFilter, setTypologyFilter] = useState<'all' | TextTypologyId>('all');

  const availableTypologies = useMemo(() => {
    if (!isLang) return [];
    const set = new Set<TextTypologyId>();
    evaluations.forEach((ev) => {
      if (ev.type === 'writing' && ev.typology) set.add(ev.typology);
    });
    return TEXT_TYPOLOGIES.filter((item) => set.has(item.id));
  }, [evaluations, isLang]);

  const timelineData = useMemo(
    () =>
      computeStudentTimelineData(
        evaluations,
        isLang ? modalityFilter : 'all',
        isLang && modalityFilter !== 'reading' ? typologyFilter : 'all'
      ),
    [evaluations, isLang, modalityFilter, typologyFilter]
  );

  const radarResult = useMemo(
    () => (isLang ? computeStudentRadarData(evaluations, lang) : { mode: 'empty' as const, data: [] }),
    [evaluations, lang, isLang]
  );

  // Subject-native breakdown cards for Ingurune (4 topics, including official 1eb Europa eta migrazioak) and Matematika (3 textbook blocks)
  const nonLangBreakdown = useMemo(() => {
    const graded = evaluations.filter((ev) => !ev.isUngraded);
    if (subject === 'ingurune') {
      return INGURUNE_TOPICS.map((topic) => {
        const list = graded.filter(
          (ev) => (ev.inguruneTopicId || 'europa_migrazioak') === topic.id
        );
        const numericOnly = list.filter((ev) => ev.source !== 'official_term_grade');
        const officialOnly = list.find((ev) => ev.source === 'official_term_grade');
        const avg =
          numericOnly.length > 0
            ? Number(
                (
                  numericOnly.reduce((acc, ev) => acc + (Number(ev.overallScore) || 0), 0) /
                  numericOnly.length
                ).toFixed(1)
              )
            : officialOnly
              ? Number((Number(officialOnly.overallScore) || 0).toFixed(1))
              : null;
        return {
          key: topic.id,
          title: topic.title,
          count: list.length,
          avg,
          qualitativeLabel: numericOnly.length === 0 ? officialOnly?.qualitativeFinal : undefined,
        };
      });
    }
    if (subject === 'matematika') {
      const mathRegular = graded.filter((ev) => ev.source !== 'official_term_grade');
      return MATH_TOPIC_BLOCKS.map((block) => {
        const list = mathRegular.filter(
          (ev) => resolveMathBlockNumber(ev) === block.blockNumber
        );
        const avg =
          list.length > 0
            ? Number(
                (
                  list.reduce((acc, ev) => acc + (Number(ev.overallScore) || 0), 0) /
                  list.length
                ).toFixed(1)
              )
            : null;
        return {
          key: `block-${block.blockNumber}`,
          title: block.label,
          count: list.length,
          avg,
          qualitativeLabel: undefined as string | undefined,
        };
      });
    }
    return [];
  }, [evaluations, subject]);

  if (timelineData.length === 0 && nonLangBreakdown.every((b) => b.count === 0)) {
    return (
      <div className="rounded-3xl bg-white p-6 text-center text-xs font-medium text-slate-500 shadow-[0_2px_14px_rgba(17,26,33,0.05)] border border-[#111A21]/[0.05]">
        {t.dossier.noChartsData}
      </div>
    );
  }

  const showReadingLine = isLang && modalityFilter !== 'writing' && typologyFilter === 'all';
  const showWritingLine = isLang && modalityFilter !== 'reading';

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-slate-500">
          <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-[#111A21] text-[#00D09C]">
            <TrendingUp className="h-3.5 w-3.5" />
          </span>
          {t.dossier.evolutionSectionTitle}
          {subjectLabel && (
            <span className="rounded-full bg-[#00D09C]/15 px-2.5 py-0.5 text-[11px] font-extrabold normal-case text-[#008663]">
              {subjectLabel}
            </span>
          )}
        </h3>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* 1. Chronological Area Chart (0-10, smooth charcoal/mint lines with translucent mint gradient fill) */}
        <div className="lg:col-span-7 rounded-3xl bg-white p-5 sm:p-6 shadow-[0_2px_14px_rgba(17,26,33,0.05)] border border-[#111A21]/[0.05]">
          <div className="flex flex-col gap-3 mb-4">
            <div>
              <h4 className="text-sm font-extrabold text-[#111A21]">
                {t.dossier.evolutionLineTitle}
              </h4>
              <p className="text-[11px] text-slate-500 mt-0.5">{t.dossier.evolutionLineSub}</p>
            </div>

            {/* Modality & Typology Filters (ONLY for Euskara / Castellano) */}
            {isLang && (
              <div className="no-print flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex flex-wrap rounded-full bg-[#F2F4F7] p-1 gap-0.5">
                  {(
                    [
                      ['all', t.dossier.filterAllTests],
                      ['reading', t.dossier.filterReadingOnly],
                      ['writing', t.dossier.filterWritingOnly],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => {
                        setModalityFilter(key);
                        if (key === 'reading') setTypologyFilter('all');
                      }}
                      className={`rounded-full px-3 py-1 text-[11px] font-bold transition ${
                        modalityFilter === key
                          ? 'bg-[#111A21] text-white shadow-2xs'
                          : 'text-slate-600 hover:text-[#111A21]'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                {modalityFilter !== 'reading' && availableTypologies.length > 0 && (
                  <div className="inline-flex items-center gap-1.5 shrink-0">
                    <Filter className="h-3.5 w-3.5 text-slate-400" />
                    <select
                      value={typologyFilter}
                      onChange={(e) => setTypologyFilter(e.target.value as 'all' | TextTypologyId)}
                      className="rounded-full border border-transparent bg-[#F2F4F7] px-3 py-1.5 text-xs font-bold text-[#111A21] focus:border-[#00D09C] focus:bg-white focus:outline-none"
                    >
                      <option value="all">{t.dossier.allTypologiesFilter}</option>
                      {availableTypologies.map((typ) => (
                        <option key={typ.id} value={typ.id}>
                          {typ.title[lang]}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="w-full h-[320px] min-h-[320px] max-h-[320px] overflow-hidden relative">
            <ResponsiveContainer width="100%" height={320}>
              <AreaChart data={timelineData} margin={{ top: 12, right: 18, left: -16, bottom: 26 }}>
                <defs>
                  <linearGradient id="mintAreaFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#00D09C" stopOpacity={0.34} />
                    <stop offset="95%" stopColor="#00D09C" stopOpacity={0.01} />
                  </linearGradient>
                  <linearGradient id="charcoalAreaFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#111A21" stopOpacity={0.16} />
                    <stop offset="95%" stopColor="#111A21" stopOpacity={0.01} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#E7ECF0" vertical={false} />
                <XAxis
                  dataKey="xAxisLabel"
                  interval={0}
                  angle={timelineData.length > 4 ? -22 : 0}
                  textAnchor={timelineData.length > 4 ? 'end' : 'middle'}
                  height={timelineData.length > 4 ? 54 : 32}
                  tick={{ fontSize: 10, fill: '#64748b', fontWeight: 600 }}
                  axisLine={{ stroke: '#E7ECF0' }}
                  tickLine={false}
                  tickMargin={8}
                />
                <YAxis
                  domain={[0, 10]}
                  ticks={[0, 2, 4, 6, 8, 10]}
                  tick={{ fontSize: 11, fill: '#64748b' }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip content={<CustomTimelineTooltip lang={lang} />} />
                <Legend wrapperStyle={{ fontSize: '12px', paddingTop: '4px' }} />
                {!isLang && (
                  <Area
                    type="monotone"
                    dataKey="overallScore"
                    name={subjectLabel || t.reports.colGlobal}
                    stroke="#00D09C"
                    strokeWidth={3}
                    fill="url(#mintAreaFill)"
                    connectNulls
                    isAnimationActive={false}
                    dot={{ r: 5, fill: '#111A21', strokeWidth: 2.5, stroke: '#00D09C' }}
                    activeDot={{ r: 7, fill: '#00D09C', stroke: '#111A21', strokeWidth: 2 }}
                  />
                )}
                {showReadingLine && (
                  <Area
                    type="monotone"
                    dataKey="readingScore"
                    name={t.reports.readingSeries}
                    stroke="#111A21"
                    strokeWidth={2.5}
                    fill="url(#charcoalAreaFill)"
                    connectNulls
                    isAnimationActive={false}
                    dot={{ r: 5, fill: '#111A21', strokeWidth: 2.5, stroke: '#ffffff' }}
                    activeDot={{ r: 7, fill: '#111A21', stroke: '#00D09C', strokeWidth: 2 }}
                  />
                )}
                {showWritingLine && (
                  <Area
                    type="monotone"
                    dataKey="writingScore"
                    name={t.reports.writingSeries}
                    stroke="#00D09C"
                    strokeWidth={3}
                    fill="url(#mintAreaFill)"
                    connectNulls
                    isAnimationActive={false}
                    dot={{ r: 5, fill: '#00D09C', strokeWidth: 2.5, stroke: '#ffffff' }}
                    activeDot={{ r: 7, fill: '#00D09C', stroke: '#111A21', strokeWidth: 2 }}
                  />
                )}
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* 2. Right Panel: Language Competency Radar OR Subject-Native Topic/Block Summary */}
        {isLang ? (
          <div className="lg:col-span-5 rounded-3xl bg-white p-5 sm:p-6 shadow-[0_2px_14px_rgba(17,26,33,0.05)] border border-[#111A21]/[0.05]">
            <div className="mb-3">
              <h4 className="flex items-center gap-2 text-sm font-extrabold text-[#111A21]">
                <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-[#00D09C]/15 text-[#00A87E]">
                  <RadarIcon className="h-3.5 w-3.5" />
                </span>
                {t.dossier.radarTitle}
              </h4>
              <p className="text-[11px] text-slate-500 mt-1">
                {radarResult.mode === 'reading'
                  ? t.dossier.radarReadingSub
                  : t.dossier.radarWritingSub}
              </p>
            </div>

            {radarResult.mode === 'empty' ? (
              <div className="flex h-[300px] items-center justify-center text-xs text-slate-400">
                {t.dossier.noChartsData}
              </div>
            ) : (
              <div className="w-full h-[300px] min-h-[300px] max-h-[300px] overflow-hidden relative">
                <ResponsiveContainer width="100%" height={300}>
                  <RadarChart cx="50%" cy="50%" outerRadius="72%" data={radarResult.data}>
                    <PolarGrid stroke="#E5EAEF" />
                    <PolarAngleAxis
                      dataKey="dimension"
                      tick={{ fontSize: 11, fill: '#111A21', fontWeight: 700 }}
                    />
                    <PolarRadiusAxis
                      angle={90}
                      domain={[0, 4]}
                      tickCount={5}
                      tick={{ fontSize: 10, fill: '#94a3b8' }}
                    />
                    <Tooltip
                      formatter={(value: number) => [`${Number(value).toFixed(2)} / 4`, 'Nivel']}
                      contentStyle={{
                        borderRadius: '14px',
                        border: 'none',
                        backgroundColor: '#111A21',
                        color: '#ffffff',
                        fontSize: '12px',
                      }}
                      itemStyle={{ color: '#00D09C', fontWeight: 700 }}
                    />
                    <Radar
                      name={radarResult.mode === 'reading' ? t.reports.readingSeries : t.reports.writingSeries}
                      dataKey="score"
                      stroke={radarResult.mode === 'reading' ? '#111A21' : '#00D09C'}
                      fill={radarResult.mode === 'reading' ? '#111A21' : '#00D09C'}
                      fillOpacity={0.25}
                      strokeWidth={2.5}
                      isAnimationActive={false}
                    />
                  </RadarChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>
        ) : (
          <div className="lg:col-span-5 rounded-3xl bg-white p-5 sm:p-6 shadow-[0_2px_14px_rgba(17,26,33,0.05)] border border-[#111A21]/[0.05] space-y-3.5">
            <div>
              <h4 className="flex items-center gap-2 text-sm font-extrabold text-[#111A21]">
                <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-[#111A21] text-[#00D09C]">
                  {subject === 'ingurune' ? (
                    <Leaf className="h-3.5 w-3.5" />
                  ) : (
                    <Calculator className="h-3.5 w-3.5" />
                  )}
                </span>
                {subject === 'ingurune'
                  ? t.subjects.studentColumns.inguruneTopics
                  : lang === 'eu'
                    ? 'Liburuko 3 blokeen emaitzak'
                    : 'Resultados por bloques del libro'}
              </h4>
              <p className="text-[11px] text-slate-500 mt-1">
                {subject === 'ingurune'
                  ? lang === 'eu'
                    ? 'Inguruneko 4 gai kurrikularren batez bestekoak'
                    : 'Medias por cada tema curricular de Ingurune'
                  : lang === 'eu'
                    ? 'Matematikako 3 blokeen batez bestekoak (0 - 10)'
                    : 'Medias en los 3 bloques del libro de Matematika (0 - 10)'}
              </p>
            </div>

            <div className="space-y-2.5">
              {nonLangBreakdown.map((item) => (
                <div
                  key={item.key}
                  className="rounded-2xl bg-[#F2F4F7] p-3.5 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-extrabold text-[#111A21] truncate">{item.title}</p>
                    <p className="text-[10px] font-semibold text-slate-500 tabular-nums mt-0.5">
                      {t.students.evaluationsCount(item.count)}
                    </p>
                  </div>
                  {item.qualitativeLabel ? (
                    <span
                      className={`shrink-0 rounded-full border px-3 py-1 text-xs font-extrabold ${getScoreBadgeClasses(
                        item.avg ?? 0
                      )}`}
                    >
                      {item.qualitativeLabel}
                    </span>
                  ) : item.avg !== null ? (
                    <span
                      className={`shrink-0 rounded-full border px-3 py-1 text-xs font-extrabold tabular-nums ${getScoreBadgeClasses(
                        item.avg
                      )}`}
                    >
                      {item.avg.toFixed(1)} / 10
                    </span>
                  ) : (
                    <span className="shrink-0 text-xs font-bold text-slate-400">—</span>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </section>
  );
};
