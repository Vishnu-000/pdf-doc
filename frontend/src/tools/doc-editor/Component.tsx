import React from 'react';
import { DocEditorOptions } from './logic';
import { Edit3, Search, ShieldCheck } from 'lucide-react';

interface DocEditorProps {
  files: File[];
  options: DocEditorOptions;
  setOptions: React.Dispatch<React.SetStateAction<DocEditorOptions>>;
  disabled?: boolean;
}

export const DocEditorComponent: React.FC<DocEditorProps> = ({
  files,
  options,
  setOptions,
  disabled,
}) => {
  const file = files?.[0];
  const isDocx =
    file &&
    (file.name.toLowerCase().endsWith('.docx') ||
      file.type === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');

  const applyReplaceToBlocks = () => {
    if (!options.findText?.trim()) return;
    const escaped = options.findText.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(escaped, 'g');
    const rep = options.replaceText ?? '';
    setOptions((prev) => ({
      ...prev,
      docxBlocks: (prev.docxBlocks || []).map((b) =>
        b.kind === 'table'
          ? { ...b, rows: b.rows.map((r) => r.map((c) => c.replace(regex, rep))) }
          : { ...b, text: b.text.replace(regex, rep) }
      ),
    }));
  };

  return (
    <div className="space-y-4">
      {/* Find & Replace across document */}
      <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
        <label className="text-xs font-bold uppercase tracking-wider text-slate-600 flex items-center gap-1.5">
          <Search size={13} className="text-brand-600" />
          Find &amp; Replace
        </label>
        <input
          type="text"
          value={options.findText || ''}
          onChange={(e) => setOptions((prev) => ({ ...prev, findText: e.target.value }))}
          disabled={disabled}
          placeholder="Find text..."
          className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs bg-white"
        />
        <input
          type="text"
          value={options.replaceText || ''}
          onChange={(e) => setOptions((prev) => ({ ...prev, replaceText: e.target.value }))}
          disabled={disabled}
          placeholder="Replace with..."
          className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs bg-white"
        />
        {isDocx && (
          <button
            type="button"
            disabled={disabled || !options.findText?.trim()}
            onClick={applyReplaceToBlocks}
            className="w-full py-1.5 rounded-lg bg-slate-800 hover:bg-slate-900 disabled:opacity-40 text-white text-xs font-semibold"
          >
            Preview Replace in Blocks
          </button>
        )}
      </div>

      {isDocx ? (
        <div>
          <label className="block text-sm font-semibold text-slate-800 mb-1.5">
            Export Format
          </label>
          <div className="grid grid-cols-2 gap-2">
            {(
              [
                { id: 'docx', label: 'Word (.docx)' },
                { id: 'pdf', label: 'PDF (.pdf)' },
              ] as const
            ).map((fmt) => (
              <button
                key={fmt.id}
                type="button"
                disabled={disabled}
                onClick={() => setOptions((prev) => ({ ...prev, docxExportFormat: fmt.id }))}
                className={`py-2 px-3 rounded-lg border text-xs font-semibold transition-all ${
                  (options.docxExportFormat || 'docx') === fmt.id
                    ? 'border-brand-600 bg-brand-50 text-brand-700'
                    : 'border-slate-200 bg-white text-slate-600'
                }`}
              >
                {fmt.label}
              </button>
            ))}
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Default Text / Ink Color
            </label>
            <div className="flex items-center gap-2">
              {['#0f172a', '#dc2626', '#2563eb', '#16a34a'].map((clr) => (
                <button
                  key={clr}
                  type="button"
                  onClick={() =>
                    setOptions((prev) => ({ ...prev, defaultTextColor: clr }))
                  }
                  style={{ backgroundColor: clr }}
                  className={`w-7 h-7 rounded-full border-2 ${
                    (options.defaultTextColor || '#0f172a') === clr
                      ? 'border-brand-600 scale-110 ring-2 ring-brand-300'
                      : 'border-white shadow-xs'
                  }`}
                />
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Default Text Size ({options.defaultFontSize || 14} pt)
            </label>
            <input
              type="range"
              min={8}
              max={32}
              value={options.defaultFontSize || 14}
              onChange={(e) =>
                setOptions((prev) => ({
                  ...prev,
                  defaultFontSize: Number(e.target.value),
                }))
              }
              disabled={disabled}
              className="w-full accent-brand-600"
            />
          </div>

          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-600 flex items-center justify-between">
            <span className="flex items-center gap-1.5 font-semibold text-slate-700">
              <Edit3 size={14} className="text-brand-600" />
              Active Edits
            </span>
            <span className="font-bold text-slate-900">
              {(options.overlays || []).length} overlays
            </span>
          </div>
        </div>
      )}

      <div className="rounded-xl bg-emerald-50 border border-emerald-200/80 p-3 text-xs text-emerald-900 flex items-start gap-2">
        <ShieldCheck size={16} className="text-emerald-600 flex-shrink-0 mt-0.5" />
        <span>
          Edit PDF text, annotations, redactions &amp; drawings, or modify Word documents completely in-browser.
        </span>
      </div>
    </div>
  );
};
