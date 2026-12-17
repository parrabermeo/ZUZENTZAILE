import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  X,
  Upload,
  Sparkles,
  Check,
  AlertTriangle,
  FileSpreadsheet,
  Users,
  Tag,
} from 'lucide-react';
import type { ClassGroup, Language, Student } from '../types';
import { PRESET_TAGS, getTagDisplay, type Translations } from '../i18n/translations';
import {
  createStudentRecord,
  parseSmartStudentInput,
  type ParsedImportCandidate,
} from '../utils/studentImporter';

interface SmartImporterModalProps {
  open: boolean;
  groups: ClassGroup[];
  defaultGroupId: string;
  existingStudents: Student[];
  lang: Language;
  onClose: () => void;
  onImport: (newStudents: Student[]) => void;
  t: Translations;
}

export const SmartImporterModal: React.FC<SmartImporterModalProps> = ({
  open,
  groups,
  defaultGroupId,
  existingStudents,
  lang,
  onClose,
  onImport,
  t,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [targetGroupId, setTargetGroupId] = useState(defaultGroupId);
  const [rawText, setRawText] = useState('');
  const [defaultTags, setDefaultTags] = useState<string[]>([]);
  const [uploadedFileName, setUploadedFileName] = useState<string | null>(null);
  const [candidates, setCandidates] = useState<ParsedImportCandidate[]>([]);

  useEffect(() => {
    if (open) {
      setTargetGroupId(defaultGroupId || groups[0]?.id || '');
      setRawText('');
      setDefaultTags([]);
      setUploadedFileName(null);
      setCandidates([]);
    }
  }, [open, defaultGroupId, groups]);

  const targetGroup = useMemo(
    () => groups.find((g) => g.id === targetGroupId) || groups[0],
    [groups, targetGroupId]
  );

  // Re-parse whenever input, group, or default tags change
  useEffect(() => {
    const parsed = parseSmartStudentInput(rawText, targetGroup, existingStudents, defaultTags);
    setCandidates(parsed);
  }, [rawText, targetGroup, existingStudents, defaultTags]);

  if (!open) return null;

  const selectedCandidates = candidates.filter((c) => c.selected && c.fullName.trim().length > 0);

  const handleToggleDefaultTag = (tagId: string) => {
    setDefaultTags((prev) =>
      prev.includes(tagId) ? prev.filter((item) => item !== tagId) : [...prev, tagId]
    );
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      setRawText(text);
      setUploadedFileName(file.name);
    } finally {
      e.target.value = '';
    }
  };

  const handleToggleRow = (tempId: string) => {
    setCandidates((prev) =>
      prev.map((c) => (c.tempId === tempId ? { ...c, selected: !c.selected } : c))
    );
  };

  const handleNameEdit = (tempId: string, fullName: string) => {
    setCandidates((prev) =>
      prev.map((c) => (c.tempId === tempId ? { ...c, fullName } : c))
    );
  };

  const handleEmailEdit = (tempId: string, email: string) => {
    setCandidates((prev) =>
      prev.map((c) => (c.tempId === tempId ? { ...c, email: email.trim() || undefined } : c))
    );
  };

  const handleToggleRowTag = (tempId: string, tagId: string) => {
    setCandidates((prev) =>
      prev.map((c) => {
        if (c.tempId !== tempId) return c;
        const has = c.tags.includes(tagId);
        return {
          ...c,
          tags: has ? c.tags.filter((x) => x !== tagId) : [...c.tags, tagId],
        };
      })
    );
  };

  const handleConfirm = () => {
    if (!targetGroup || selectedCandidates.length === 0) return;

    const newStudents = selectedCandidates.map((cand) =>
      createStudentRecord({
        fullName: cand.fullName,
        email: cand.email,
        groupId: targetGroup.id,
        code: cand.code,
        tags: cand.tags,
      })
    );

    onImport(newStudents);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5">
      <div className="fixed inset-0 bg-[#111A21]/70 backdrop-blur-xs" onClick={onClose} />
      <div className="relative z-10 flex w-full max-w-5xl max-h-[92vh] flex-col rounded-3xl bg-white shadow-2xl border border-[#E5E9EF] overflow-hidden">
        {/* Header */}
        <div className="flex items-start justify-between bg-[#111A21] text-white px-6 py-4">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#00D09C] text-[#0B1F1A]">
              <Sparkles className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-lg font-extrabold text-white">{t.importer.title}</h2>
              <p className="text-xs text-slate-300 mt-0.5 max-w-2xl">{t.importer.subtitle}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-1.5 text-slate-300 hover:bg-white/10 hover:text-white transition"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-[#E5E9EF]">
          {/* Left column: Input */}
          <div className="lg:col-span-5 p-5 space-y-4 bg-[#F4F6F8]">
            {/* Target Group */}
            <div>
              <label className="block text-xs font-bold text-[#111A21] mb-1.5">
                {t.importer.targetGroup}
              </label>
              <select
                value={targetGroup?.id || ''}
                onChange={(e) => setTargetGroupId(e.target.value)}
                className="w-full rounded-2xl border border-[#E5E9EF] bg-white px-4 py-2.5 text-sm font-bold text-[#111A21] focus:border-[#00D09C] focus:outline-none focus:ring-2 focus:ring-[#00D09C]/25"
              >
                {groups.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name} ({g.academicYear})
                  </option>
                ))}
              </select>
            </div>

            {/* File upload dropzone */}
            <div>
              <input
                ref={fileInputRef}
                type="file"
                accept=".csv,.txt,text/csv,text/plain"
                onChange={handleFileUpload}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="flex w-full items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-slate-300 bg-white px-4 py-3 text-xs font-bold text-[#111A21] transition hover:border-[#00D09C] hover:bg-[#00D09C]/8"
              >
                <Upload className="h-4 w-4 text-[#00A87E]" />
                <span>{t.importer.uploadFile}</span>
              </button>
              {uploadedFileName && (
                <p className="mt-1.5 flex items-center gap-1.5 text-[11px] font-bold text-[#008663]">
                  <FileSpreadsheet className="h-3.5 w-3.5" />
                  {t.importer.fileLoaded(uploadedFileName)}
                </p>
              )}
            </div>

            {/* Textarea paste */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-xs font-bold text-[#111A21]">{t.importer.orPaste}</span>
                {rawText && (
                  <button
                    type="button"
                    onClick={() => {
                      setRawText('');
                      setUploadedFileName(null);
                    }}
                    className="text-xs font-bold text-slate-400 hover:text-[#111A21]"
                  >
                    ×
                  </button>
                )}
              </div>
              <textarea
                value={rawText}
                onChange={(e) => setRawText(e.target.value)}
                rows={9}
                placeholder={t.importer.pastePlaceholder}
                className="w-full rounded-2xl border border-[#E5E9EF] bg-white p-3.5 leading-relaxed text-[#111A21] placeholder:text-slate-400 focus:border-[#00D09C] focus:outline-none focus:ring-2 focus:ring-[#00D09C]/25 font-mono text-xs"
              />
              <p className="mt-1.5 text-[11px] text-slate-500">{t.importer.smartHint}</p>
            </div>

            {/* Bulk Default Tags */}
            <div>
              <label className="flex items-center gap-1.5 text-xs font-bold text-[#111A21] mb-2">
                <Tag className="h-3.5 w-3.5 text-[#00A87E]" />
                {t.importer.bulkTags}
              </label>
              <div className="flex flex-wrap gap-1.5">
                {PRESET_TAGS.map((tag) => {
                  const active = defaultTags.includes(tag.id);
                  return (
                    <button
                      key={tag.id}
                      type="button"
                      onClick={() => handleToggleDefaultTag(tag.id)}
                      className={`inline-flex items-center gap-1 rounded-full border px-3 py-1 text-[11px] font-bold transition ${
                        active
                          ? 'border-[#111A21] bg-[#111A21] text-white'
                          : 'border-[#E5E9EF] bg-white text-slate-600 hover:bg-[#F2F4F7]'
                      }`}
                    >
                      {active && <Check className="h-3 w-3 text-[#00D09C]" />}
                      {tag.label[lang]}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Right column: Structured Preview */}
          <div className="lg:col-span-7 flex flex-col bg-white min-h-[340px]">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E5E9EF] px-5 py-3.5">
              <div className="flex items-center gap-2">
                <Users className="h-4 w-4 text-[#00A87E]" />
                <h3 className="text-sm font-extrabold text-[#111A21]">{t.importer.previewTitle}</h3>
              </div>
              {candidates.length > 0 && (
                <div className="flex items-center gap-2 text-xs tabular-nums">
                  <span className="rounded-full bg-[#F2F4F7] px-2.5 py-0.5 font-bold text-slate-600">
                    {t.importer.detectedCount(candidates.length)}
                  </span>
                  <span className="rounded-full bg-[#00D09C]/15 px-2.5 py-0.5 font-extrabold text-[#008663]">
                    {t.importer.selectedToImport(selectedCandidates.length)}
                  </span>
                </div>
              )}
            </div>

            {candidates.length === 0 ? (
              <div className="flex flex-1 flex-col items-center justify-center p-8 text-center">
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#F2F4F7] text-slate-400 mb-3">
                  <FileSpreadsheet className="h-6 w-6" />
                </div>
                <p className="text-xs font-medium text-slate-500 max-w-xs">
                  {rawText.trim() ? t.importer.noValidNames : t.importer.previewEmpty}
                </p>
              </div>
            ) : (
              <div className="flex-1 overflow-x-auto overflow-y-auto">
                <table className="w-full min-w-[500px] text-left border-collapse">
                  <thead className="sticky top-0 bg-[#F4F6F8]/95 backdrop-blur-xs border-b border-[#E5E9EF] text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    <tr>
                      <th className="py-2.5 pl-4 pr-2 w-8"></th>
                      <th className="py-2.5 px-2 w-24">{t.importer.codeCol}</th>
                      <th className="py-2.5 px-2">{t.importer.nameCol}</th>
                      <th className="py-2.5 px-2">{t.importer.tagsCol}</th>
                      <th className="py-2.5 pl-2 pr-4 text-right w-24">{t.importer.statusCol}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F2F4F7] text-xs">
                    {candidates.map((cand) => (
                      <tr
                        key={cand.tempId}
                        className={`transition ${
                          cand.selected ? 'bg-white' : 'bg-[#F4F6F8]/70 opacity-60'
                        }`}
                      >
                        <td className="py-2.5 pl-4 pr-2">
                          <input
                            type="checkbox"
                            checked={cand.selected}
                            onChange={() => handleToggleRow(cand.tempId)}
                            className="h-4 w-4 rounded accent-[#111A21] cursor-pointer"
                          />
                        </td>
                        <td className="py-2.5 px-2">
                          <code className="rounded-lg bg-[#F2F4F7] px-2 py-0.5 text-[11px] font-mono font-bold text-[#111A21] tabular-nums">
                            {cand.code}
                          </code>
                        </td>
                        <td className="py-2.5 px-2 space-y-1">
                          <input
                            type="text"
                            value={cand.fullName}
                            onChange={(e) => handleNameEdit(cand.tempId, e.target.value)}
                            className="w-full rounded-lg border border-transparent bg-transparent px-1.5 py-1 text-xs font-bold text-[#111A21] hover:border-slate-200 focus:border-[#00D09C] focus:bg-white focus:outline-none"
                          />
                          <input
                            type="email"
                            value={cand.email || ''}
                            onChange={(e) => handleEmailEdit(cand.tempId, e.target.value)}
                            placeholder="email@..."
                            className="w-full rounded-lg border border-transparent bg-transparent px-1.5 py-0.5 text-[11px] text-slate-500 placeholder:text-slate-300 hover:border-slate-200 focus:border-[#00D09C] focus:bg-white focus:text-[#111A21] focus:outline-none"
                          />
                        </td>
                        <td className="py-2.5 px-2">
                          <div className="flex flex-wrap gap-1">
                            {PRESET_TAGS.map((pt) => {
                              const active = cand.tags.includes(pt.id);
                              const disp = getTagDisplay(pt.id, lang);
                              return (
                                <button
                                  key={pt.id}
                                  type="button"
                                  onClick={() => handleToggleRowTag(cand.tempId, pt.id)}
                                  className={`rounded-full border px-2 py-0.5 text-[10px] font-bold transition ${
                                    active
                                      ? disp.classes
                                      : 'border-[#E5E9EF] bg-white text-slate-400 hover:text-[#111A21]'
                                  }`}
                                >
                                  {pt.shortLabel[lang]}
                                </button>
                              );
                            })}
                          </div>
                        </td>
                        <td className="py-2.5 pl-2 pr-4 text-right">
                          {cand.isDuplicate ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-[10px] font-bold text-amber-800">
                              <AlertTriangle className="h-3 w-3" />
                              {t.importer.duplicateBadge}
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded-full bg-[#00D09C]/15 px-2.5 py-0.5 text-[10px] font-extrabold text-[#008663]">
                              {t.importer.newBadge}
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E5E9EF] bg-[#F4F6F8] px-6 py-3.5">
          <div className="text-xs text-slate-500">
            {targetGroup && (
              <span>
                {t.importer.targetGroup}:{' '}
                <strong className="text-[#111A21]">{targetGroup.name}</strong>
              </span>
            )}
          </div>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="rounded-full border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-slate-600 hover:bg-[#F2F4F7] transition"
            >
              {t.importer.cancel}
            </button>
            <button
              type="button"
              onClick={handleConfirm}
              disabled={selectedCandidates.length === 0}
              className="inline-flex items-center gap-1.5 rounded-full bg-[#00D09C] px-6 py-2 text-xs font-extrabold text-[#0B1F1A] shadow-sm hover:bg-[#00B588] transition disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Check className="h-4 w-4" />
              {t.importer.confirm(selectedCandidates.length)}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
