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
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
          <FileCheck className="w-5 h-5 text-blue-800" />
          Conduct &amp; Compliance — Locked Customer Template Library
        </h1>
        <p className="text-xs text-slate-500 mt-1">
          Compliance owns and approves locked templates. Freeform customer text is blocked; analysts
          send these templates in one click. Compliance is not in the per-ticket loop.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="space-y-2">
          {templates.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => handleSelect(t.id)}
              className={`w-full text-left rounded-lg border p-3.5 transition-colors ${
                selected?.id === t.id
                  ? 'border-blue-800 bg-blue-50/60 ring-1 ring-blue-800/20'
                  : 'border-slate-200 bg-white hover:border-slate-300'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-blue-800">v{t.version}</span>
                <Lock className="w-3.5 h-3.5 text-slate-400" />
              </div>
              <div className="text-sm font-semibold text-slate-900 mt-1">{t.name}</div>
              <div className="text-[11px] text-slate-500 mt-0.5">{t.category}</div>
            </button>
          ))}
        </div>

        {selected && (
          <form
            onSubmit={handleSave}
            className="lg:col-span-2 rounded-xl border border-slate-200 bg-white p-5 space-y-4 shadow-xs"
          >
            <div className="flex items-center justify-between">
              <div className="text-sm font-bold text-slate-900">{selected.name}</div>
              <div className="text-xs text-slate-500">Approved by {selected.approvedBy}</div>
            </div>

            <div className="text-xs text-slate-600">
              Required Zod-validated slots:{' '}
              {selected.requiredVariables.map((v) => (
                <code
                  key={v}
                  className="mx-1 px-1.5 py-0.5 rounded bg-slate-100 text-blue-800 border border-slate-200 font-mono"
                >
                  {`{{${v}}}`}
                </code>
              ))}
            </div>

            <label className="block text-xs font-medium text-slate-700">
              Subject Template
              <input
                type="text"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                className="mt-1 w-full rounded-md bg-slate-50 border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:outline-none focus:border-blue-800"
              />
            </label>

            <label className="block text-xs font-medium text-slate-700">
              Body Template
              <textarea
                rows={7}
                value={body}
                onChange={(e) => setBody(e.target.value)}
                className="mt-1 w-full rounded-md bg-slate-50 border border-slate-300 px-3 py-2 text-sm font-mono text-slate-900 focus:outline-none focus:border-blue-800"
              />
            </label>

            {savedMsg && <div className="text-xs font-medium text-emerald-700">{savedMsg}</div>}

            <button
              type="submit"
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-800 hover:bg-blue-900 text-xs font-semibold text-white transition-colors"
            >
              <Save className="w-3.5 h-3.5" /> Approve &amp; Publish Template Version
            </button>
          </form>
        )}
      </div>
    </div>
  );
};
