import React from 'react';
import { CompareMode, CompareOptions, CompareSensitivity } from './logic';
import { GitCompare } from 'lucide-react';

interface ComparePdfProps {
  options: CompareOptions;
  setOptions: React.Dispatch<React.SetStateAction<CompareOptions>>;
  disabled?: boolean;
}

export const ComparePdfComponent: React.FC<ComparePdfProps> = ({
  options,
  setOptions,
  disabled,
}) => {
  return (
    <div className="space-y-4">
      <div>
        <label className="block text-sm font-semibold text-slate-800 mb-1.5">
          Comparison Mode
        </label>
        <div className="space-y-2">
          {(
            [
              { id: 'both', label: 'Visual + Text Diff', desc: 'Highlights pixel & text changes' },
              { id: 'text', label: 'Text Diff Only', desc: 'Fast structural line comparison' },
              { id: 'visual', label: 'Visual Pixel Diff', desc: 'Detects layout & image shifts' },
            ] as { id: CompareMode; label: string; desc: string }[]
          ).map((m) => (
            <button
              key={m.id}
              type="button"
              disabled={disabled}
              onClick={() => setOptions((prev) => ({ ...prev, mode: m.id }))}
              className={`w-full text-left p-2.5 rounded-lg border transition-all ${
                (options.mode || 'both') === m.id
                  ? 'border-brand-600 bg-brand-50 text-brand-900'
                  : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
              }`}
            >
              <div className="text-xs font-bold">{m.label}</div>
              <div className="text-[11px] text-slate-500">{m.desc}</div>
            </button>
          ))}
        </div>
      </div>

      <div>
        <label className="block text-sm font-semibold text-slate-800 mb-1.5">
          Visual Sensitivity
        </label>
        <div className="grid grid-cols-2 gap-2">
          {(['normal', 'strict'] as CompareSensitivity[]).map((sens) => (
            <button
              key={sens}
              type="button"
              disabled={disabled}
              onClick={() => setOptions((prev) => ({ ...prev, sensitivity: sens }))}
              className={`py-2 px-3 rounded-lg border text-xs font-semibold capitalize transition-all ${
                (options.sensitivity || 'normal') === sens
                  ? 'border-brand-600 bg-brand-50 text-brand-700'
                  : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'
              }`}
            >
              {sens}
            </button>
          ))}
        </div>
      </div>

      <div className="rounded-xl bg-indigo-50 border border-indigo-200/80 p-3 text-xs text-indigo-900 flex items-start gap-2">
        <GitCompare size={16} className="text-indigo-600 flex-shrink-0 mt-0.5" />
        <span>
          Upload 2 PDF revisions (Original &amp; Revised) to generate a complete side-by-side diff report.
        </span>
      </div>
    </div>
  );
};
