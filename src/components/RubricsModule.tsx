import React, { useState, useEffect, useMemo } from 'react';
import {
  ClipboardList,
  Sparkles,
  Save,
  CopyPlus,
  RotateCcw,
  Trash2,
  Plus,
  Scale,
  AlertTriangle,
  CheckCircle2,
  Languages,
  Zap,
  Leaf,
  Calculator,
  BookOpen,
} from 'lucide-react';
import type {
  AppSettings,
  InguruneTopicId,
  Language,
  MathAxisId,
  Rubric,
  RubricCriterion,
  SkillMode,
  SubjectId,
  TextTypologyId,
} from '../types';
import type { Translations } from '../i18n/translations';
import {
  getBaseRubric,
  getInguruneBaseRubric,
  getMathBaseRubric,
} from '../data/defaultRubrics';
import { INGURUNE_TOPICS } from '../config/subjects';
import { MATH_AXES } from '../config/mathTopics';
import { isLanguageSubject, subjectToLanguage } from '../utils/subjects';
import { SkillAndTypologySelector } from './SkillAndTypologySelector';
import { AiRubricModal } from './AiRubricModal';

interface RubricsModuleProps {
  savedRubrics: Rubric[];
  settings: AppSettings;
  teacherEmail?: string | null;
  allowedSubjects?: SubjectId[];
  activeSubjectFilter?: SubjectId | 'all';
  lang: Language;
  t: Translations;
  onSaveRubric: (rubric: Rubric) => void;
  onDeleteRubric: (rubricId: string) => void;
  onOpenSettings: () => void;
  onNotify: (message: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
}

const LEVEL_STYLES = [
  {
    level: 1 as const,
    headerBg: 'bg-[#E55353]/10 border-[#E55353]/20 text-[#C93B3B]',
    badgeBg: 'bg-[#E55353]/15 text-[#C93B3B]',
  },
  {
    level: 2 as const,
    headerBg: 'bg-amber-50/90 border-amber-200/80 text-amber-900',
    badgeBg: 'bg-amber-100 text-amber-800',
  },
  {
    level: 3 as const,
    headerBg: 'bg-[#F2F4F7] border-[#111A21]/10 text-[#111A21]',
    badgeBg: 'bg-[#111A21] text-white',
  },
  {
    level: 4 as const,
    headerBg: 'bg-[#00D09C]/12 border-[#00D09C]/25 text-[#0B5A46]',
    badgeBg: 'bg-[#00D09C] text-[#0B1F1A]',
  },
];

function cloneRubric(r: Rubric): Rubric {
  return {
    ...r,
    criteria: r.criteria.map((c) => ({
      ...c,
      levels: { ...c.levels },
    })),
  };
}

export const RubricsModule: React.FC<RubricsModuleProps> = ({
  savedRubrics,
  settings,
  allowedSubjects = ['euskera', 'castellano'],
  activeSubjectFilter = 'all',
  lang,
  t,
  onSaveRubric,
  onDeleteRubric,
  onOpenSettings,
  onNotify,
}) => {
  const [activeSubject, setActiveSubject] = useState<SubjectId>(() =>
    activeSubjectFilter !== 'all' ? activeSubjectFilter : lang === 'es' ? 'castellano' : 'euskera'
  );
  const [skill, setSkill] = useState<SkillMode>('writing');
  const [typology, setTypology] = useState<TextTypologyId>('narrative');
  const [inguruneTopic, setInguruneTopic] = useState<InguruneTopicId>('europa_migrazioak');
  const [mathAxis, setMathAxis] = useState<MathAxisId>('zenbakikuntza');
  const [rubricLang, setRubricLang] = useState<Language>(subjectToLanguage(activeSubject));
  const [selectedRubricId, setSelectedRubricId] = useState<string>('base');
  const [draft, setDraft] = useState<Rubric>(() => getBaseRubric('writing', lang, 'narrative'));
  const [isDirty, setIsDirty] = useState(false);
  const [aiModalOpen, setAiModalOpen] = useState(false);

  // Sync with Sidebar subject filter when changed
  useEffect(() => {
    if (activeSubjectFilter !== 'all' && activeSubjectFilter !== activeSubject) {
      setActiveSubject(activeSubjectFilter);
      setRubricLang(subjectToLanguage(activeSubjectFilter));
      setSelectedRubricId('base');
    }
  }, [activeSubjectFilter, activeSubject]);

  // Sync rubric content language for language subjects when UI language switches (unless dirty)
  useEffect(() => {
    if (!isDirty && isLanguageSubject(activeSubject)) {
      setRubricLang(subjectToLanguage(activeSubject));
    }
  }, [lang, isDirty, activeSubject]);

  const baseRubric = useMemo(() => {
    if (activeSubject === 'ingurune') {
      return getInguruneBaseRubric(inguruneTopic);
    }
    if (activeSubject === 'matematika') {
      return getMathBaseRubric(mathAxis);
    }
    return getBaseRubric(skill, rubricLang, typology);
  }, [activeSubject, inguruneTopic, mathAxis, skill, rubricLang, typology]);

  // Saved custom rubrics matching current subject + topic/axis/skill
  const matchingSavedRubrics = useMemo(() => {
    if (activeSubject === 'ingurune') {
      return savedRubrics.filter(
        (r) => r.asignatura === 'ingurune' && r.inguruneTopicId === inguruneTopic
      );
    }
    if (activeSubject === 'matematika') {
      return savedRubrics.filter(
        (r) => r.asignatura === 'matematika' && r.mathAxis === mathAxis
      );
    }
    return savedRubrics.filter(
      (r) =>
        (!r.asignatura || r.asignatura === activeSubject) &&
        r.skill === skill &&
        r.language === rubricLang &&
        (skill === 'reading' || r.typology === typology)
    );
  }, [savedRubrics, activeSubject, inguruneTopic, mathAxis, skill, rubricLang, typology]);

  // Keep draft synced when selection context changes
  useEffect(() => {
    if (selectedRubricId === 'base') {
      setDraft(cloneRubric(baseRubric));
      setIsDirty(false);
      return;
    }
    const found = matchingSavedRubrics.find((r) => r.id === selectedRubricId);
    if (found) {
      setDraft(cloneRubric(found));
      setIsDirty(false);
    } else {
      setSelectedRubricId('base');
      setDraft(cloneRubric(baseRubric));
      setIsDirty(false);
    }
  }, [baseRubric, selectedRubricId, matchingSavedRubrics]);

  const totalWeight = useMemo(
    () => Number(draft.criteria.reduce((acc, c) => acc + (Number(c.weight) || 0), 0).toFixed(2)),
    [draft.criteria]
  );
  const isWeightValid = Math.abs(totalWeight - 10) < 0.05;

  const isEditingSavedCustom = selectedRubricId !== 'base' && !draft.isBase;

  const handleChangeSkill = (nextSkill: SkillMode) => {
    setSkill(nextSkill);
    setSelectedRubricId('base');
  };

  const handleChangeTypology = (nextTypology: TextTypologyId) => {
    setTypology(nextTypology);
    setSelectedRubricId('base');
  };

  const handleChangeRubricLang = (nextLang: Language) => {
    setRubricLang(nextLang);
    if (isLanguageSubject(activeSubject)) {
      setActiveSubject(nextLang === 'es' ? 'castellano' : 'euskera');
    }
    setSelectedRubricId('base');
  };

  const handleChangeSubject = (nextSubject: SubjectId) => {
    setActiveSubject(nextSubject);
    setRubricLang(subjectToLanguage(nextSubject));
    setSelectedRubricId('base');
  };

  const updateDraft = (updater: (prev: Rubric) => Rubric) => {
    setDraft((prev) => updater(prev));
    setIsDirty(true);
  };

  const handleCriterionFieldChange = (
    criterionId: string,
    field: 'code' | 'name' | 'weight',
    value: string | number
  ) => {
    updateDraft((prev) => ({
      ...prev,
      criteria: prev.criteria.map((c) => (c.id === criterionId ? { ...c, [field]: value } : c)),
    }));
  };

  const handleLevelChange = (criterionId: string, level: 1 | 2 | 3 | 4, value: string) => {
    updateDraft((prev) => ({
      ...prev,
      criteria: prev.criteria.map((c) =>
        c.id === criterionId
          ? {
              ...c,
              levels: {
                ...c.levels,
                [level]: value,
              },
            }
          : c
      ),
    }));
  };

  const handleAddCriterion = () => {
    const idx = draft.criteria.length + 1;
    const newCrit: RubricCriterion = {
      id: `crit-${Date.now()}-${idx}`,
      code: skill === 'writing' ? `CE5.${idx}` : `CE4.${idx}`,
      name: rubricLang === 'eu' ? `Irizpide berria ${idx}` : `Nuevo criterio ${idx}`,
      weight: 1.0,
      levels: { 1: '', 2: '', 3: '', 4: '' },
    };
    updateDraft((prev) => ({
      ...prev,
      criteria: [...prev.criteria, newCrit],
    }));
  };

  const handleRemoveCriterion = (criterionId: string) => {
    if (draft.criteria.length <= 1) return;
    updateDraft((prev) => ({
      ...prev,
      criteria: prev.criteria.filter((c) => c.id !== criterionId),
    }));
  };

  const handleAutoBalanceWeights = () => {
    const count = draft.criteria.length;
    if (count === 0) return;
    const each = Number((10 / count).toFixed(1));
    let running = 0;

    updateDraft((prev) => ({
      ...prev,
      criteria: prev.criteria.map((c, idx) => {
        if (idx === count - 1) {
          return { ...c, weight: Number((10 - running).toFixed(1)) };
        }
        running += each;
        return { ...c, weight: each };
      }),
    }));
  };

  const handleSave = (asNew = false) => {
    const now = new Date().toISOString();
    const shouldCreateNew = asNew || draft.isBase || selectedRubricId === 'base';
    const nextId = shouldCreateNew
      ? typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? `rub-${crypto.randomUUID()}`
        : `rub-${Date.now()}`
      : draft.id;

    const toSave: Rubric = {
      ...cloneRubric(draft),
      id: nextId,
      asignatura: activeSubject,
      inguruneTopicId: activeSubject === 'ingurune' ? inguruneTopic : undefined,
      mathAxis: activeSubject === 'matematika' ? mathAxis : undefined,
      skill: isLanguageSubject(activeSubject) ? skill : baseRubric.skill,
      typology: isLanguageSubject(activeSubject) && skill === 'writing' ? typology : undefined,
      language: rubricLang,
      isBase: false,
      createdAt: shouldCreateNew ? now : draft.createdAt,
      updatedAt: now,
    };

    onSaveRubric(toSave);
    setSelectedRubricId(toSave.id);
    setDraft(toSave);
    setIsDirty(false);
  };

  const handleResetBase = () => {
    setSelectedRubricId('base');
    setDraft(cloneRubric(baseRubric));
    setIsDirty(false);
    onNotify(t.toasts.rubricReset, 'info');
  };

  const handleDeleteCurrent = () => {
    if (!isEditingSavedCustom) return;
    if (!window.confirm(t.rubrics.confirmDeleteRubric(draft.title))) return;
    onDeleteRubric(draft.id);
    setSelectedRubricId('base');
  };

  const handleAiGenerated = (generated: Rubric) => {
    // Load into editor as an editable draft BEFORE saving so teacher can edit any cell manually
    setRubricLang(generated.language);
    setDraft(generated);
    setIsDirty(true);
    onNotify(t.toasts.rubricGenerated, 'success');
  };

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 className="text-2xl font-extrabold tracking-tight text-[#111A21] flex items-center gap-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl bg-[#111A21] text-[#00D09C]">
              <ClipboardList className="h-4.5 w-4.5" />
            </span>
            <span>{t.rubrics.title}</span>
          </h2>
          <p className="text-xs sm:text-sm text-slate-500 mt-1 max-w-3xl">{t.rubrics.subtitle}</p>
        </div>

        {/* Primary AI Generator Button */}
        <button
          type="button"
          onClick={() => setAiModalOpen(true)}
          className="inline-flex shrink-0 items-center gap-2 rounded-full bg-[#00D09C] px-5 py-2.5 text-xs font-extrabold text-[#0B1F1A] shadow-sm shadow-[#00D09C]/25 hover:bg-[#00B588] transition"
        >
          <Sparkles className="h-4 w-4" />
          <span>{t.rubrics.aiGenerateBtn}</span>
        </button>
      </div>

      {/* Prominent Subject Selector (Euskara | Castellano | Ingurune | Matematika) */}
      <div className="rounded-3xl bg-white p-4 sm:p-5 shadow-[0_2px_14px_rgba(17,26,33,0.05)] border border-[#111A21]/[0.05] flex flex-col gap-3.5 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-center gap-3 min-w-0">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#111A21] text-[#00D09C]">
            {activeSubject === 'ingurune' ? (
              <Leaf className="h-4 w-4" />
            ) : activeSubject === 'matematika' ? (
              <Calculator className="h-4 w-4" />
            ) : activeSubject === 'castellano' ? (
              <BookOpen className="h-4 w-4" />
            ) : (
              <Languages className="h-4 w-4" />
            )}
          </span>
          <div className="min-w-0">
            <p className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
              {t.subjects.label}
            </p>
            <p className="text-[11px] text-slate-500">
              {activeSubject === 'euskera'
                ? t.subjects.euskeraCriteriaHint
                : activeSubject === 'castellano'
                  ? t.subjects.castellanoCriteriaHint
                  : activeSubject === 'ingurune'
                    ? t.subjects.inguruneCriteriaHint
                    : t.subjects.matematikaCriteriaHint}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1 rounded-2xl sm:rounded-full bg-[#F2F4F7] p-1 shrink-0">
          {(
            [
              { id: 'euskera' as const, label: t.subjects.euskeraShort, icon: Languages },
              { id: 'castellano' as const, label: t.subjects.castellanoShort, icon: BookOpen },
              { id: 'ingurune' as const, label: t.subjects.inguruneShort, icon: Leaf },
              { id: 'matematika' as const, label: t.subjects.matematikaShort, icon: Calculator },
            ] as const
          )
            .filter((item) => allowedSubjects.includes(item.id))
            .map((item) => {
              const Icon = item.icon;
              const selected = activeSubject === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleChangeSubject(item.id)}
                  className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-extrabold transition ${
                    selected
                      ? item.id === 'castellano'
                        ? 'bg-[#111A21] text-white shadow-2xs'
                        : 'bg-[#00D09C] text-[#0B1F1A] shadow-2xs'
                      : 'text-slate-600 hover:text-[#111A21]'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}
        </div>
      </div>

      {/* Subject-specific Rubric Picker: Languages (Skill+Typology) | Ingurune (4 Topics) | Matematika (3 Axes) */}
      {isLanguageSubject(activeSubject) ? (
        <SkillAndTypologySelector
          skill={skill}
          typology={typology}
          onChangeSkill={handleChangeSkill}
          onChangeTypology={handleChangeTypology}
          lang={lang}
          t={t}
        />
      ) : activeSubject === 'ingurune' ? (
        <div className="rounded-3xl bg-white p-4 sm:p-5 shadow-[0_2px_14px_rgba(17,26,33,0.05)] border border-[#111A21]/[0.05] space-y-3">
          <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-slate-500">
            <Leaf className="h-3.5 w-3.5 text-[#00A87E]" />
            <span>{t.subjects.inguruneTopicLabel}</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            {INGURUNE_TOPICS.map((topic, idx) => {
              const active = inguruneTopic === topic.id;
              return (
                <button
                  key={topic.id}
                  type="button"
                  onClick={() => {
                    setInguruneTopic(topic.id);
                    setSelectedRubricId('base');
                  }}
                  className={`flex flex-col items-start rounded-2xl border p-3.5 text-left transition-all ${
                    active
                      ? 'border-[#111A21] bg-[#111A21] text-white shadow-md'
                      : 'border-[#111A21]/[0.06] bg-[#F2F4F7] text-[#111A21] hover:bg-white hover:border-[#00D09C]/50'
                  }`}
                >
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold tabular-nums ${
                      active ? 'bg-[#00D09C] text-[#0B1F1A]' : 'bg-white text-[#111A21]'
                    }`}
                  >
                    {idx + 1}. Gaia
                  </span>
                  <p className="mt-2 text-xs font-extrabold leading-snug">{topic.title}</p>
                  <p
                    className={`mt-1 text-[11px] leading-relaxed ${
                      active ? 'text-slate-300' : 'text-slate-500'
                    }`}
                  >
                    {topic.description[lang]}
                  </p>
                </button>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="rounded-3xl bg-white p-4 sm:p-5 shadow-[0_2px_14px_rgba(17,26,33,0.05)] border border-[#111A21]/[0.05] space-y-3">
          <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-slate-500">
            <Calculator className="h-3.5 w-3.5 text-[#00A87E]" />
            <span>{t.subjects.mathAxisLabel}</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {MATH_AXES.map((axis) => {
              const active = mathAxis === axis.id;
              return (
                <button
                  key={axis.id}
                  type="button"
                  onClick={() => {
                    setMathAxis(axis.id);
                    setSelectedRubricId('base');
                  }}
                  className={`flex flex-col items-start rounded-2xl border p-4 text-left transition-all ${
                    active
                      ? 'border-[#111A21] bg-[#111A21] text-white shadow-md'
                      : 'border-[#111A21]/[0.06] bg-[#F2F4F7] text-[#111A21] hover:bg-white hover:border-[#00D09C]/50'
                  }`}
                >
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[10px] font-extrabold ${
                      active ? 'bg-[#00D09C] text-[#0B1F1A]' : 'bg-white text-[#111A21]'
                    }`}
                  >
                    {axis.shortTitle[lang]}
                  </span>
                  <p className="mt-2 text-sm font-extrabold leading-snug">{axis.title[lang]}</p>
                  <p
                    className={`mt-1 text-[11px] leading-relaxed ${
                      active ? 'text-slate-300' : 'text-slate-500'
                    }`}
                  >
                    {axis.description[lang]}
                  </p>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Rubric Toolbar & Editor Card */}
      <div className="rounded-3xl bg-white shadow-[0_2px_14px_rgba(17,26,33,0.05)] border border-[#111A21]/[0.05] overflow-hidden">
        {/* Top Controls Bar */}
        <div className="border-b border-slate-100 bg-[#F4F6F8]/70 p-4 sm:px-6 space-y-4">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            {/* Saved Rubric Switcher + Language */}
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-2">
                <label className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  {t.rubrics.savedRubricsLabel}:
                </label>
                <select
                  value={selectedRubricId}
                  onChange={(e) => setSelectedRubricId(e.target.value)}
                  className="rounded-full border border-[#111A21]/10 bg-white px-3.5 py-1.5 text-xs font-bold text-[#111A21] focus:border-[#00D09C] focus:outline-none"
                >
                  <option value="base">{t.rubrics.baseRubricOption}</option>
                  {matchingSavedRubrics.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.generatedByAI ? '✦ ' : ''}
                      {r.title}
                    </option>
                  ))}
                </select>
              </div>

              {/* Rubric Content Language Toggle (EU / ES) */}
              <div className="inline-flex items-center gap-1.5 rounded-full border border-[#111A21]/10 bg-white px-2.5 py-1">
                <Languages className="h-3.5 w-3.5 text-slate-400" />
                <span className="text-[11px] font-semibold text-slate-500">
                  {t.rubrics.rubricLangLabel}:
                </span>
                <button
                  type="button"
                  onClick={() => handleChangeRubricLang('eu')}
                  className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold transition ${
                    rubricLang === 'eu'
                      ? 'bg-[#111A21] text-[#00D09C]'
                      : 'text-slate-600 hover:bg-[#F2F4F7]'
                  }`}
                >
                  EU
                </button>
                <button
                  type="button"
                  onClick={() => handleChangeRubricLang('es')}
                  className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold transition ${
                    rubricLang === 'es'
                      ? 'bg-[#111A21] text-[#00D09C]'
                      : 'text-slate-600 hover:bg-[#F2F4F7]'
                  }`}
                >
                  ES
                </button>
              </div>
            </div>

            {/* Action Buttons */}
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleResetBase}
                className="inline-flex items-center gap-1.5 rounded-full border border-[#111A21]/10 bg-white px-3.5 py-1.5 text-xs font-bold text-slate-700 hover:bg-[#F2F4F7] transition"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                {t.rubrics.resetBaseBtn}
              </button>

              {isEditingSavedCustom && (
                <>
                  <button
                    type="button"
                    onClick={() => handleSave(true)}
                    className="inline-flex items-center gap-1.5 rounded-full border border-[#111A21]/10 bg-white px-3.5 py-1.5 text-xs font-bold text-[#111A21] hover:bg-[#F2F4F7] transition"
                  >
                    <CopyPlus className="h-3.5 w-3.5" />
                    {t.rubrics.saveAsNewBtn}
                  </button>
                  <button
                    type="button"
                    onClick={handleDeleteCurrent}
                    className="inline-flex items-center gap-1.5 rounded-full border border-[#E55353]/30 bg-[#E55353]/10 px-3.5 py-1.5 text-xs font-bold text-[#C93B3B] hover:bg-[#E55353]/20 transition"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    {t.rubrics.deleteRubricBtn}
                  </button>
                </>
              )}

              <button
                type="button"
                onClick={() => handleSave(false)}
                className={`inline-flex items-center gap-1.5 rounded-full px-4.5 py-1.5 text-xs font-extrabold shadow-xs transition ${
                  isDirty
                    ? 'bg-[#00D09C] text-[#0B1F1A] hover:bg-[#00B588]'
                    : 'bg-[#111A21] text-white hover:bg-[#18222B]'
                }`}
              >
                <Save className="h-3.5 w-3.5" />
                {t.rubrics.saveBtn}
              </button>
            </div>
          </div>

          {/* Rubric Title Input + Badges + Weight Meter */}
          <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <div className="flex-1 min-w-0 space-y-1.5">
              <input
                type="text"
                value={draft.title}
                onChange={(e) => updateDraft((prev) => ({ ...prev, title: e.target.value }))}
                placeholder={t.rubrics.rubricTitlePlaceholder}
                className="w-full rounded-2xl border border-[#111A21]/10 bg-white px-4 py-2.5 text-sm font-extrabold text-[#111A21] focus:border-[#00D09C] focus:outline-none"
              />
              <div className="flex flex-wrap items-center gap-2">
                {draft.generatedByAI && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-[#111A21] px-2.5 py-0.5 text-[11px] font-bold text-[#00D09C]">
                    <Zap className="h-3 w-3" />
                    {t.rubrics.aiGeneratedBadge}
                  </span>
                )}
                {draft.topic && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-[#F2F4F7] px-2.5 py-0.5 text-[11px] font-medium text-slate-700">
                    <strong>{t.rubrics.topicBadge}</strong> {draft.topic}
                  </span>
                )}
                {isDirty && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 border border-amber-200 px-2.5 py-0.5 text-[11px] font-bold text-amber-800">
                    {t.rubrics.unsavedBadge}
                  </span>
                )}
              </div>
            </div>

            {/* Live Weight / 10 Points Indicator */}
            <div className="flex items-center gap-2.5 shrink-0">
              <div
                className={`flex items-center gap-2 rounded-full border px-4 py-2 text-xs font-extrabold tabular-nums ${
                  isWeightValid
                    ? 'border-[#00D09C]/35 bg-[#00D09C]/15 text-[#008663]'
                    : 'border-amber-300 bg-amber-50 text-amber-900'
                }`}
              >
                {isWeightValid ? (
                  <CheckCircle2 className="h-4 w-4 text-[#00A87E]" />
                ) : (
                  <AlertTriangle className="h-4 w-4 text-amber-600" />
                )}
                <span>
                  {t.rubrics.totalWeightLabel}: {totalWeight.toFixed(1)} / 10 pt
                </span>
              </div>

              {!isWeightValid && (
                <button
                  type="button"
                  onClick={handleAutoBalanceWeights}
                  className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-white px-3.5 py-2 text-xs font-bold text-amber-800 hover:bg-amber-50 transition"
                >
                  <Scale className="h-3.5 w-3.5" />
                  {t.rubrics.autoBalanceBtn}
                </button>
              )}
            </div>
          </div>

          {!isWeightValid && (
            <p className="text-[11px] font-medium text-amber-700">{t.rubrics.weightWarning}</p>
          )}
        </div>

        {/* Editable 4-Level Rubric Matrix */}
        <div className="overflow-x-auto">
          <table className="w-full min-w-[980px] border-collapse text-left">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/50">
                <th className="w-56 p-3.5 text-[11px] font-bold uppercase tracking-wider text-slate-500 border-r border-slate-100">
                  {t.rubrics.criterionCol}
                </th>
                <th className="w-24 p-3.5 text-center text-[11px] font-bold uppercase tracking-wider text-slate-500 border-r border-slate-100">
                  {t.rubrics.weightCol}
                </th>
                {t.rubrics.levels.map((lvl, idx) => (
                  <th
                    key={lvl.num}
                    className={`p-3 border-r last:border-r-0 border-slate-100 align-top ${LEVEL_STYLES[idx].headerBg}`}
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="text-xs font-extrabold">{lvl.name}</span>
                      <span
                        className={`rounded-md px-1.5 py-0.5 text-[10px] font-extrabold ${LEVEL_STYLES[idx].badgeBg}`}
                      >
                        {lvl.num} / 4
                      </span>
                    </div>
                    <p className="mt-0.5 text-[10px] font-medium opacity-75">{lvl.desc}</p>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/80">
              {draft.criteria.map((crit) => (
                <tr key={crit.id} className="group align-top bg-white hover:bg-slate-50/40">
                  {/* Criterion Name & Competency Code */}
                  <td className="p-3 border-r border-slate-100 space-y-2">
                    <div className="flex items-center justify-between gap-1.5">
                      <input
                        type="text"
                        value={crit.code}
                        onChange={(e) =>
                          handleCriterionFieldChange(crit.id, 'code', e.target.value)
                        }
                        className="w-20 rounded-md border border-teal-200/80 bg-teal-50/70 px-2 py-0.5 font-mono text-[11px] font-bold text-teal-800 focus:border-teal-500 focus:bg-white focus:outline-none"
                      />
                      {draft.criteria.length > 1 && (
                        <button
                          type="button"
                          onClick={() => handleRemoveCriterion(crit.id)}
                          className="rounded-md p-1 text-slate-300 opacity-0 group-hover:opacity-100 hover:bg-rose-50 hover:text-rose-600 transition"
                          title={t.rubrics.deleteRubricBtn}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                    <textarea
                      value={crit.name}
                      onChange={(e) => handleCriterionFieldChange(crit.id, 'name', e.target.value)}
                      rows={3}
                      className="w-full resize-none rounded-lg border border-transparent bg-transparent p-1 text-xs font-bold leading-snug text-slate-900 hover:border-slate-200 focus:border-teal-500 focus:bg-white focus:outline-none"
                    />
                  </td>

                  {/* Weight over 10 pts */}
                  <td className="p-3 border-r border-slate-100 text-center">
                    <div className="inline-flex flex-col items-center gap-1">
                      <input
                        type="number"
                        min={0.5}
                        max={10}
                        step={0.5}
                        value={crit.weight}
                        onChange={(e) =>
                          handleCriterionFieldChange(
                            crit.id,
                            'weight',
                            Math.max(0, parseFloat(e.target.value) || 0)
                          )
                        }
                        className="w-16 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 text-center text-xs font-extrabold text-slate-800 focus:border-teal-500 focus:bg-white focus:outline-none"
                      />
                      <span className="text-[10px] font-semibold text-slate-400">
                        {((crit.weight / 10) * 100).toFixed(0)}%
                      </span>
                    </div>
                  </td>

                  {/* Editable Cells for Levels 1-4 */}
                  {([1, 2, 3, 4] as const).map((lvl) => (
                    <td key={lvl} className="p-2 border-r last:border-r-0 border-slate-100">
                      <textarea
                        value={crit.levels[lvl]}
                        onChange={(e) => handleLevelChange(crit.id, lvl, e.target.value)}
                        rows={5}
                        className="w-full resize-y rounded-xl border border-transparent bg-transparent p-2 text-xs leading-relaxed text-slate-700 hover:border-slate-200 hover:bg-slate-50/70 focus:border-teal-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-teal-500/15"
                      />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Footer: Add Criterion */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 bg-slate-50/60 px-5 py-3.5">
          <button
            type="button"
            onClick={handleAddCriterion}
            className="inline-flex items-center gap-1.5 rounded-xl border border-dashed border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:border-teal-400 hover:bg-teal-50/40 hover:text-teal-800 transition"
          >
            <Plus className="h-3.5 w-3.5" />
            {t.rubrics.addCriterionBtn}
          </button>

          <button
            type="button"
            onClick={() => setAiModalOpen(true)}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-700 hover:text-indigo-900"
          >
            <Sparkles className="h-3.5 w-3.5" />
            {t.rubrics.aiGenerateBtn}
          </button>
        </div>
      </div>

      {/* AI Rubric Generator Modal */}
      <AiRubricModal
        open={aiModalOpen}
        skill={skill}
        typology={typology}
        rubricLanguage={rubricLang}
        baseRubric={baseRubric}
        userApiKey={settings.geminiApiKey}
        activeModel={settings.geminiModel}
        uiLang={lang}
        t={t}
        onClose={() => setAiModalOpen(false)}
        onGenerated={handleAiGenerated}
        onOpenSettings={onOpenSettings}
      />
    </div>
  );
};
