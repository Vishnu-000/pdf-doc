import React from 'react';
import { PptToPdfOptions } from './logic';
import { ShieldCheck } from 'lucide-react';

interface PptToPdfProps {
  options: PptToPdfOptions;
  setOptions: React.Dispatch<React.SetStateAction<PptToPdfOptions>>;
  disabled?: boolean;
}

export const PptToPdfComponent: React.FC<PptToPdfProps> = ({
  options,
  setOptions,
  disabled,
}) => {
  return (
    <div className="space-y-4">
      <div>
        <label className="block text-sm font-semibold text-slate-800 mb-1.5">
          Slide Aspect Ratio
        </label>
        <div className="grid grid-cols-2 gap-2">
          {(['16:9', '4:3'] as const).map((ratio) => (
            <button
              key={ratio}
              type="button"
              disabled={disabled}
              onClick={() => setOptions((prev) => ({ ...prev, aspectRatio: ratio }))}
              className={`py-2 px-3 rounded-lg border text-xs font-semibold transition-all ${
                (options.aspectRatio || '16:9') === ratio
                  ? 'border-brand-600 bg-brand-50 text-brand-700'
                  : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'
              }`}
            >
              {ratio === '16:9' ? '16:9 Widescreen' : '4:3 Classic'}
            </button>
          ))}
        </div>
      </div>

      <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer pt-1">
        <input
          type="checkbox"
          checked={options.includeSlideNumbers ?? true}
          onChange={(e) =>
            setOptions((prev) => ({ ...prev, includeSlideNumbers: e.target.checked }))
          }
          disabled={disabled}
          className="rounded border-slate-300 text-brand-600 focus:ring-brand-500"
        />
        <span>Include slide numbers in footer</span>
      </label>

      <div className="rounded-xl bg-emerald-50 border border-emerald-200/80 p-3 text-xs text-emerald-900 flex items-start gap-2">
        <ShieldCheck size={16} className="text-emerald-600 flex-shrink-0 mt-0.5" />
        <span>
          Extracts PPTX slide titles, bullet lists, and embedded graphics into clean PDF slides locally.
        </span>
      </div>
    </div>
  );
};
