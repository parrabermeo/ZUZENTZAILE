import React, { useState, useEffect } from 'react';
import { X, UserPlus, Check, Plus, Mail, AlertTriangle } from 'lucide-react';
import type {
  ClassGroup,
  Language,
  PendingCourseLevel,
  PendingSubjects,
  Student,
} from '../types';
import { PRESET_TAGS, getTagDisplay, type Translations } from '../i18n/translations';
import { findMatchingStudentEmail } from '../data/studentEmailDirectory';

export interface StudentFormSaveData {
  fullName: string;
  email?: string;
  pendingSubjects?: PendingSubjects;
  groupId: string;
  tags: string[];
  notes: string;
}

interface StudentFormModalProps {
  open: boolean;
  editingStudent: Student | null;
  groups: ClassGroup[];
  defaultGroupId: string;
  lang: Language;
  onClose: () => void;
  onSave: (data: StudentFormSaveData) => void;
  t: Translations;
}

export const StudentFormModal: React.FC<StudentFormModalProps> = ({
  open,
  editingStudent,
  groups,
  defaultGroupId,
  lang,
  onClose,
  onSave,
  t,
}) => {
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [pendingEuskera, setPendingEuskera] = useState<PendingCourseLevel>(null);
  const [pendingLengua, setPendingLengua] = useState<PendingCourseLevel>(null);
  const [groupId, setGroupId] = useState(defaultGroupId);
  const [tags, setTags] = useState<string[]>([]);
  const [customTag, setCustomTag] = useState('');
  const [notes, setNotes] = useState('');

  useEffect(() => {
    if (open) {
      if (editingStudent) {
        setFullName(editingStudent.fullName);
        setEmail(editingStudent.email || findMatchingStudentEmail(editingStudent.fullName) || '');
        setPendingEuskera(editingStudent.pendingSubjects?.euskera ?? null);
        setPendingLengua(editingStudent.pendingSubjects?.lengua ?? null);
        setGroupId(editingStudent.groupId);
        setTags(editingStudent.tags);
        setNotes(editingStudent.notes);
      } else {
        setFullName('');
        setEmail('');
        setPendingEuskera(null);
        setPendingLengua(null);
        setGroupId(defaultGroupId || groups[0]?.id || '');
        setTags([]);
        setNotes('');
      }
      setCustomTag('');
    }
  }, [open, editingStudent, defaultGroupId, groups]);

  if (!open) return null;

  const presetIds = new Set<string>(PRESET_TAGS.map((p) => p.id));
  const customTags = tags.filter((tag) => !presetIds.has(tag));

  const toggleTag = (tagId: string) => {
    setTags((prev) =>
      prev.includes(tagId) ? prev.filter((item) => item !== tagId) : [...prev, tagId]
    );
  };

  const addCustomTag = () => {
    const cleaned = customTag.trim();
    if (!cleaned) return;
    if (!tags.includes(cleaned)) {
      setTags((prev) => [...prev, cleaned]);
    }
    setCustomTag('');
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName.trim()) return;
    const cleanEmail = email.trim() || undefined;
    const pendingSubjects: PendingSubjects | undefined =
      pendingEuskera || pendingLengua
        ? {
            euskera: pendingEuskera,
            lengua: pendingLengua,
          }
        : undefined;

    onSave({
      fullName: fullName.trim(),
      email: cleanEmail,
      pendingSubjects,
      groupId: groupId || groups[0]?.id || '',
      tags,
      notes: notes.trim(),
    });
    onClose();
  };

  const pendingOptions: Array<{ value: PendingCourseLevel; label: string }> = [
    { value: null, label: t.studentForm.pendingNone },
    { value: 'LH4', label: 'LH4' },
    { value: 'LH5', label: 'LH5' },
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4">
      <div className="fixed inset-0 bg-[#111A21]/70 backdrop-blur-xs" onClick={onClose} />
      <div className="relative z-10 w-full max-w-lg max-h-[92vh] overflow-y-auto rounded-3xl bg-white shadow-2xl border border-[#E5E9EF]">
        <div className="sticky top-0 z-10 flex items-center justify-between bg-[#111A21] text-white px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#00D09C] text-[#0B1F1A]">
              <UserPlus className="h-4 w-4" />
            </div>
            <h2 className="text-base font-extrabold text-white">
              {editingStudent ? t.studentForm.editTitle : t.studentForm.addTitle}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-1.5 text-slate-300 hover:bg-white/10 hover:text-white transition"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 sm:p-6 space-y-4">
          <div>
            <label className="block text-xs font-bold text-[#111A21] mb-1.5">
              {t.studentForm.fullName}
            </label>
            <input
              type="text"
              required
              autoFocus
              value={fullName}
              onChange={(e) => {
                const nextName = e.target.value;
                setFullName(nextName);
                if (!email.trim()) {
                  const matched = findMatchingStudentEmail(nextName);
                  if (matched) setEmail(matched);
                }
              }}
              placeholder={t.studentForm.fullNamePlaceholder}
              className="w-full rounded-2xl border border-[#E5E9EF] bg-[#F2F4F7] px-4 py-2.5 text-sm font-semibold text-[#111A21] placeholder:text-slate-400 focus:border-[#00D09C] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#00D09C]/25"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-[#111A21] mb-1.5">
                {t.studentForm.group}
              </label>
              <select
                value={groupId}
                onChange={(e) => setGroupId(e.target.value)}
                className="w-full rounded-2xl border border-[#E5E9EF] bg-[#F2F4F7] px-4 py-2.5 text-sm font-semibold text-[#111A21] focus:border-[#00D09C] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#00D09C]/25"
              >
                {groups.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name} ({g.academicYear})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="flex items-center gap-1.5 text-xs font-bold text-[#111A21] mb-1.5">
                <Mail className="h-3.5 w-3.5 text-[#00A87E]" />
                {t.studentForm.email}
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder={t.studentForm.emailPlaceholder}
                className="w-full rounded-2xl border border-[#E5E9EF] bg-[#F2F4F7] px-4 py-2.5 text-sm text-[#111A21] placeholder:text-slate-400 focus:border-[#00D09C] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#00D09C]/25"
              />
            </div>
          </div>

          {/* Pending Subjects from Previous Courses (LH4 / LH5) */}
          <div className="rounded-2xl border border-amber-200/80 bg-amber-50/50 p-4 space-y-3">
            <div>
              <p className="flex items-center gap-1.5 text-xs font-extrabold text-amber-950">
                <AlertTriangle className="h-3.5 w-3.5 text-amber-600 shrink-0" />
                {t.studentForm.pendingSubjectsTitle}
              </p>
              <p className="text-[11px] text-amber-900/75 mt-0.5 leading-relaxed">
                {t.studentForm.pendingSubjectsHint}
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {/* Euskera Pending Selector */}
              <div className="space-y-1.5">
                <span className="block text-[11px] font-bold text-[#111A21]">
                  {t.studentForm.pendingEuskeraLabel}
                </span>
                <div className="grid grid-cols-3 gap-1 rounded-full bg-white border border-amber-200/80 p-1">
                  {pendingOptions.map((opt) => {
                    const active = pendingEuskera === opt.value;
                    return (
                      <button
                        key={`eu-${opt.label}`}
                        type="button"
                        onClick={() => setPendingEuskera(opt.value)}
                        className={`rounded-full py-1.5 text-xs font-bold transition ${
                          active
                            ? opt.value
                              ? 'bg-amber-500 text-[#111A21] shadow-2xs'
                              : 'bg-[#111A21] text-white shadow-2xs'
                            : 'text-slate-600 hover:bg-[#F2F4F7]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Lengua Castellana Pending Selector */}
              <div className="space-y-1.5">
                <span className="block text-[11px] font-bold text-[#111A21]">
                  {t.studentForm.pendingLenguaLabel}
                </span>
                <div className="grid grid-cols-3 gap-1 rounded-full bg-white border border-amber-200/80 p-1">
                  {pendingOptions.map((opt) => {
                    const active = pendingLengua === opt.value;
                    return (
                      <button
                        key={`es-${opt.label}`}
                        type="button"
                        onClick={() => setPendingLengua(opt.value)}
                        className={`rounded-full py-1.5 text-xs font-bold transition ${
                          active
                            ? opt.value
                              ? 'bg-amber-500 text-[#111A21] shadow-2xs'
                              : 'bg-[#111A21] text-white shadow-2xs'
                            : 'text-slate-600 hover:bg-[#F2F4F7]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-[#111A21] mb-2">
              {t.studentForm.tags}
            </label>
            <div className="flex flex-wrap gap-2 mb-2.5">
              {PRESET_TAGS.map((tag) => {
                const active = tags.includes(tag.id);
                return (
                  <button
                    key={tag.id}
                    type="button"
                    onClick={() => toggleTag(tag.id)}
                    title={tag.description[lang]}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-bold transition ${
                      active
                        ? 'border-[#111A21] bg-[#111A21] text-white'
                        : 'border-[#E5E9EF] bg-[#F2F4F7] text-slate-700 hover:bg-slate-200/70'
                    }`}
                  >
                    {active && <Check className="h-3 w-3 text-[#00D09C]" />}
                    {tag.label[lang]}
                  </button>
                );
              })}
            </div>

            {/* Custom tags */}
            {customTags.length > 0 && (
              <div className="flex flex-wrap gap-1.5 mb-2.5">
                {customTags.map((ct) => {
                  const disp = getTagDisplay(ct, lang);
                  return (
                    <span
                      key={ct}
                      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${disp.classes}`}
                    >
                      {disp.label}
                      <button
                        type="button"
                        onClick={() => toggleTag(ct)}
                        className="ml-0.5 hover:text-[#E55353]"
                      >
                        ×
                      </button>
                    </span>
                  );
                })}
              </div>
            )}

            <div className="flex gap-2">
              <input
                type="text"
                value={customTag}
                onChange={(e) => setCustomTag(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    addCustomTag();
                  }
                }}
                placeholder={t.studentForm.customTagPlaceholder}
                className="flex-1 rounded-full border border-[#E5E9EF] bg-[#F2F4F7] px-4 py-2 text-xs text-[#111A21] placeholder:text-slate-400 focus:border-[#00D09C] focus:bg-white focus:outline-none"
              />
              <button
                type="button"
                onClick={addCustomTag}
                className="inline-flex items-center gap-1 rounded-full bg-[#111A21] px-4 py-2 text-xs font-bold text-white hover:bg-[#18222B] transition"
              >
                <Plus className="h-3.5 w-3.5 text-[#00D09C]" />
                {t.studentForm.addTagBtn}
              </button>
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-[#111A21] mb-1.5">
              {t.studentForm.notes}
            </label>
            <textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={3}
              placeholder={t.studentForm.notesPlaceholder}
              className="w-full rounded-2xl border border-[#E5E9EF] bg-[#F2F4F7] px-4 py-2.5 text-xs leading-relaxed text-[#111A21] placeholder:text-slate-400 focus:border-[#00D09C] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#00D09C]/25"
            />
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-[#E5E9EF]">
            <button
              type="button"
              onClick={onClose}
              className="rounded-full border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-slate-600 hover:bg-[#F2F4F7] transition"
            >
              {t.studentForm.cancel}
            </button>
            <button
              type="submit"
              className="rounded-full bg-[#00D09C] px-6 py-2 text-xs font-extrabold text-[#0B1F1A] shadow-sm hover:bg-[#00B588] transition"
            >
              {editingStudent ? t.studentForm.save : t.studentForm.create}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
