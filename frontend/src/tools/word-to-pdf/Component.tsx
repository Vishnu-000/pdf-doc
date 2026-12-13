import React from 'react';
import { WordToPdfOptions } from './logic';
import { ShieldCheck } from 'lucide-react';

interface WordToPdfProps {
  options: WordToPdfOptions;
  setOptions: React.Dispatch<React.SetStateAction<WordToPdfOptions>>;
  disabled?: boolean;
}

export const WordToPdfComponent: React.FC<WordToPdfProps> = ({
  options,
  setOptions,
  disabled,
}) => {
  return (
    <div className="space-y-4">
      <div>
        <label className="block text-sm font-semibold text-slate-800 mb-1.5">
          Page Size
        </label>
        <div className="grid grid-cols-2 gap-2">
          {(['a4', 'letter'] as const).map((sz) => (
            <button
              key={sz}
              type="button"
              disabled={disabled}
              onClick={() => setOptions((prev) => ({ ...prev, pageSize: sz }))}
              className={`py-2 px-3 rounded-lg border text-xs font-semibold uppercase transition-all ${
                (options.pageSize || 'a4') === sz
                  ? 'border-brand-600 bg-brand-50 text-brand-700'
                  : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'
              }`}
            >
              {sz === 'a4' ? 'A4 (Standard)' : 'US Letter'}
            </button>
          ))}
        </div>
      </div>

      <div>
        <label className="block text-sm font-semibold text-slate-800 mb-1.5">
          Page Margins
        </label>
        <div className="grid grid-cols-3 gap-2">
          {(['narrow', 'normal', 'wide'] as const).map((m) => (
            <button
              key={m}
              type="button"
              disabled={disabled}
              onClick={() => setOptions((prev) => ({ ...prev, margin: m }))}
              className={`py-2 px-2 rounded-lg border text-xs font-semibold capitalize transition-all ${
                (options.margin || 'normal') === m
                  ? 'border-brand-600 bg-brand-50 text-brand-700'
                  : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'
              }`}
            >
              {m}
            </button>
          ))}
        </div>
      </div>

      <div>
        <label className="block text-sm font-semibold text-slate-800 mb-1.5">
          Base Font Size ({options.fontSize || 11} pt)
        </label>
        <input
          type="range"
          min={9}
          max={14}
          step={1}
          value={options.fontSize || 11}
          onChange={(e) =>
            setOptions((prev) => ({ ...prev, fontSize: Number(e.target.value) }))
          }
          disabled={disabled}
          className="w-full accent-brand-600"
        />
      </div>

      <div className="rounded-xl bg-emerald-50 border border-emerald-200/80 p-3 text-xs text-emerald-900 flex items-start gap-2">
        <ShieldCheck size={16} className="text-emerald-600 flex-shrink-0 mt-0.5" />
        <span>
          Converts DOCX headings, paragraphs, lists, tables, and embedded images directly in your browser.
        </span>
      </div>
    </div>
  );
};
