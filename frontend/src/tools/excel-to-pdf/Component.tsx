import React from 'react';
import { ExcelToPdfOptions } from './logic';
import { ShieldCheck } from 'lucide-react';

interface ExcelToPdfProps {
  options: ExcelToPdfOptions;
  setOptions: React.Dispatch<React.SetStateAction<ExcelToPdfOptions>>;
  disabled?: boolean;
}

export const ExcelToPdfComponent: React.FC<ExcelToPdfProps> = ({
  options,
  setOptions,
  disabled,
}) => {
  return (
    <div className="space-y-4">
      <div>
        <label className="block text-sm font-semibold text-slate-800 mb-1.5">
          Orientation
        </label>
        <div className="grid grid-cols-2 gap-2">
          {(['landscape', 'portrait'] as const).map((orient) => (
            <button
              key={orient}
              type="button"
              disabled={disabled}
              onClick={() => setOptions((prev) => ({ ...prev, orientation: orient }))}
              className={`py-2 px-3 rounded-lg border text-xs font-semibold capitalize transition-all ${
                (options.orientation || 'landscape') === orient
                  ? 'border-brand-600 bg-brand-50 text-brand-700'
                  : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'
              }`}
            >
              {orient}
            </button>
          ))}
        </div>
      </div>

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
              {sz === 'a4' ? 'A4' : 'Letter'}
            </button>
          ))}
        </div>
      </div>

      <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer pt-1">
        <input
          type="checkbox"
          checked={options.showGridlines ?? true}
          onChange={(e) =>
            setOptions((prev) => ({ ...prev, showGridlines: e.target.checked }))
          }
          disabled={disabled}
          className="rounded border-slate-300 text-brand-600 focus:ring-brand-500"
        />
        <span>Draw table cell gridlines</span>
      </label>

      <div className="rounded-xl bg-emerald-50 border border-emerald-200/80 p-3 text-xs text-emerald-900 flex items-start gap-2">
        <ShieldCheck size={16} className="text-emerald-600 flex-shrink-0 mt-0.5" />
        <span>
          Parses XLSX workbooks and CSV spreadsheets completely in-browser with automatic column sizing.
        </span>
      </div>
    </div>
  );
};
