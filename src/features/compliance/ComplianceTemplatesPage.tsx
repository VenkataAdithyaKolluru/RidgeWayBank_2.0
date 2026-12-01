import React, { useState } from 'react';
import { FileCheck, Lock, Save } from 'lucide-react';
import { useAppStore } from '../../state/useAppStore';

export const ComplianceTemplatesPage: React.FC = () => {
  const { templates, updateLockedTemplate } = useAppStore();
  const [selectedId, setSelectedId] = useState(templates[0]?.id ?? '');
  const selected = templates.find((t) => t.id === selectedId) ?? templates[0];

  const [subject, setSubject] = useState(selected?.subject ?? '');
  const [body, setBody] = useState(selected?.body ?? '');
  const [savedMsg, setSavedMsg] = useState('');

  const handleSelect = (id: string) => {
    setSelectedId(id);
    const t = templates.find((x) => x.id === id);
    if (t) {
      setSubject(t.subject);
      setBody(t.body);
    }
    setSavedMsg('');
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected) return;
    updateLockedTemplate(selected.id, subject, body);
    setSavedMsg(`Published version ${selected.version + 1} of "${selected.name}".`);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[#1E1B3A] flex items-center gap-2">
            <FileCheck className="w-5 h-5 text-[#7C3AED]" />
            Conduct &amp; Compliance — Locked Customer Template Library
          </h1>
          <p className="text-xs text-[#7A7596] mt-1">
            Compliance owns and approves locked templates. Freeform customer text is blocked; operators
            send these templates in one click.
          </p>
        </div>
        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#F5F3FF] text-[#6D28D9] border border-[#DDD6FE] text-xs font-semibold">
          <Lock className="w-3.5 h-3.5" /> {templates.length} Zod-Validated Templates
        </span>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-4 space-y-2.5">
          {templates.map((t) => {
            const isSelected = selected?.id === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => handleSelect(t.id)}
                className={`w-full text-left rounded-2xl border p-4 transition-all ${
                  isSelected
                    ? 'border-[#7C3AED] bg-[#F5F3FF]/70 ring-2 ring-[#7C3AED]/15 shadow-xs'
                    : 'border-[#E4DFFC] bg-white hover:border-[#C4B5FD]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-[#EDE9FE] text-[#6D28D9] text-[11px] font-bold">
                    v{t.version}
                  </span>
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#ECFDF5] text-[#059669] border border-emerald-200 text-[10px] font-semibold">
                    <Lock className="w-2.5 h-2.5" /> Approved
                  </span>
                </div>
                <div className="text-sm font-bold text-[#1E1B3A] mt-2">{t.name}</div>
                <div className="text-[11px] text-[#7A7596] mt-0.5">{t.category}</div>
              </button>
            );
          })}
        </div>

        {selected && (
          <form
            onSubmit={handleSave}
            className="lg:col-span-8 rounded-2xl border border-[#E4DFFC] bg-white p-5 space-y-4 shadow-xs"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EFEAFF] pb-3">
              <div>
                <div className="text-base font-bold text-[#1E1B3A]">{selected.name}</div>
                <div className="text-[11px] text-[#7A7596] mt-0.5">
                  Category: {selected.category} • Version {selected.version}
                </div>
              </div>
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#ECFDF5] text-[#059669] border border-emerald-200 text-[11px] font-semibold">
                Approved by {selected.approvedBy}
              </span>
            </div>

            <div className="rounded-xl bg-[#FAF9FF] border border-[#E4DFFC] p-3">
              <div className="text-[11px] font-semibold text-[#4B4766] mb-1.5">
                Required Zod-Validated Slots
              </div>
              <div className="flex flex-wrap gap-1.5">
                {selected.requiredVariables.map((v) => (
                  <code
                    key={v}
                    className="px-2 py-0.5 rounded-md bg-white text-[#6D28D9] border border-[#DDD6FE] text-[11px] font-mono font-semibold"
                  >
                    {`{{${v}}}`}
                  </code>
                ))}
              </div>
            </div>

            <label className="block text-xs font-semibold text-[#4B4766]">
              Subject Template
              <input
                type="text"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                className="mt-1.5 w-full rounded-xl bg-[#FAF9FF] border border-[#DDD6FE] px-3 py-2 text-sm text-[#1E1B3A] focus:outline-none focus:border-[#7C3AED]"
              />
            </label>

            <label className="block text-xs font-semibold text-[#4B4766]">
              Body Template
              <textarea
                rows={7}
                value={body}
                onChange={(e) => setBody(e.target.value)}
                className="mt-1.5 w-full rounded-xl bg-[#FAF9FF] border border-[#DDD6FE] px-3 py-2 text-sm font-mono text-[#1E1B3A] focus:outline-none focus:border-[#7C3AED]"
              />
            </label>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#EFEAFF]">
              <div>
                {savedMsg && (
                  <span className="text-xs font-semibold text-[#059669]">{savedMsg}</span>
                )}
              </div>
              <button
                type="submit"
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#7C3AED] hover:bg-[#6D28D9] text-xs font-semibold text-white transition-colors shadow-xs"
              >
                <Save className="w-3.5 h-3.5" /> Approve &amp; Publish Template Version
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
