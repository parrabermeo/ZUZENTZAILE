import React, { useState, useEffect } from 'react';
import { X, FolderPlus } from 'lucide-react';
import type { ClassGroup, GroupColor } from '../types';
import type { Translations } from '../i18n/translations';

interface ClassGroupModalProps {
  open: boolean;
  editingGroup: ClassGroup | null;
  onClose: () => void;
  onSave: (data: { name: string; academicYear: string; color: GroupColor }) => void;
  t: Translations;
}

const COLOR_OPTIONS: Array<{ id: GroupColor; swatch: string }> = [
  { id: 'teal', swatch: 'bg-teal-500' },
  { id: 'indigo', swatch: 'bg-indigo-500' },
  { id: 'emerald', swatch: 'bg-emerald-500' },
  { id: 'amber', swatch: 'bg-amber-500' },
  { id: 'sky', swatch: 'bg-sky-500' },
  { id: 'rose', swatch: 'bg-rose-500' },
];

export const ClassGroupModal: React.FC<ClassGroupModalProps> = ({
  open,
  editingGroup,
  onClose,
  onSave,
  t,
}) => {
  const [name, setName] = useState('');
  const [academicYear, setAcademicYear] = useState('2026-2027');
  const [color, setColor] = useState<GroupColor>('teal');

  useEffect(() => {
    if (open) {
      if (editingGroup) {
        setName(editingGroup.name);
        setAcademicYear(editingGroup.academicYear);
        setColor(editingGroup.color);
      } else {
        setName('');
        setAcademicYear('2026-2027');
        setColor('teal');
      }
    }
  }, [open, editingGroup]);

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    onSave({
      name: name.trim(),
      academicYear: academicYear.trim() || '2026-2027',
      color,
    });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4">
      <div className="fixed inset-0 bg-[#111A21]/70 backdrop-blur-xs" onClick={onClose} />
      <div className="relative z-10 w-full max-w-md rounded-3xl bg-white shadow-2xl border border-[#E5E9EF] overflow-hidden">
        <div className="flex items-center justify-between bg-[#111A21] text-white px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#00D09C] text-[#0B1F1A]">
              <FolderPlus className="h-4 w-4" />
            </div>
            <h2 className="text-base font-extrabold text-white">
              {editingGroup ? t.groupModal.editTitle : t.groupModal.createTitle}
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

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <div>
            <label className="block text-xs font-bold text-[#111A21] mb-1.5">
              {t.groupModal.nameLabel}
            </label>
            <input
              type="text"
              required
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={t.groupModal.namePlaceholder}
              className="w-full rounded-2xl border border-[#E5E9EF] bg-[#F2F4F7] px-4 py-2.5 text-sm font-semibold text-[#111A21] placeholder:text-slate-400 focus:border-[#00D09C] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#00D09C]/25"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-[#111A21] mb-1.5">
              {t.groupModal.yearLabel}
            </label>
            <input
              type="text"
              value={academicYear}
              onChange={(e) => setAcademicYear(e.target.value)}
              placeholder={t.groupModal.yearPlaceholder}
              className="w-full rounded-2xl border border-[#E5E9EF] bg-[#F2F4F7] px-4 py-2.5 text-sm font-semibold text-[#111A21] tabular-nums placeholder:text-slate-400 focus:border-[#00D09C] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#00D09C]/25"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-[#111A21] mb-2">
              {t.groupModal.colorLabel}
            </label>
            <div className="flex items-center gap-2.5">
              {COLOR_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setColor(opt.id)}
                  className={`h-8 w-8 rounded-full ${opt.swatch} transition-transform ${
                    color === opt.id
                      ? 'ring-2 ring-offset-2 ring-[#111A21] scale-110'
                      : 'opacity-70 hover:opacity-100'
                  }`}
                  aria-label={opt.id}
                />
              ))}
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-[#E5E9EF]">
            <button
              type="button"
              onClick={onClose}
              className="rounded-full border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-slate-600 hover:bg-[#F2F4F7] transition"
            >
              {t.groupModal.cancel}
            </button>
            <button
              type="submit"
              className="rounded-full bg-[#00D09C] px-6 py-2 text-xs font-extrabold text-[#0B1F1A] shadow-sm hover:bg-[#00B588] transition"
            >
              {t.groupModal.save}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
