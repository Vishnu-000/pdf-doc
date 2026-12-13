import React from 'react';
import { PdfToWordOptions } from './logic';
import { ShieldCheck } from 'lucide-react';

interface PdfToWordProps {
  options: PdfToWordOptions;
  setOptions: React.Dispatch<React.SetStateAction<PdfToWordOptions>>;
  disabled?: boolean;
}

export const PdfToWordComponent: React.FC<PdfToWordProps> = ({
  options,
  setOptions,
  disabled,
}) => {
  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <label className="block text-sm font-semibold text-slate-800">
          Document Reconstruction
        </label>

        <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
          <input
            type="checkbox"
            checked={options.preservePageBreaks ?? true}
            onChange={(e) =>
              setOptions((prev) => ({ ...prev, preservePageBreaks: e.target.checked }))
            }
            disabled={disabled}
            className="rounded border-slate-300 text-brand-600 focus:ring-brand-500"
          />
          <span>Preserve page breaks between PDF pages</span>
        </label>

        <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
          <input
            type="checkbox"
            checked={options.includePageLabels ?? false}
            onChange={(e) =>
              setOptions((prev) => ({ ...prev, includePageLabels: e.target.checked }))
            }
            disabled={disabled}
            className="rounded border-slate-300 text-brand-600 focus:ring-brand-500"
          />
          <span>Insert page number markers</span>
        </label>
      </div>

      <div className="rounded-xl bg-emerald-50 border border-emerald-200/80 p-3 text-xs text-emerald-900 flex items-start gap-2">
        <ShieldCheck size={16} className="text-emerald-600 flex-shrink-0 mt-0.5" />
        <span>
          Generates an editable Word (.docx) document directly in your browser with automatic heading and paragraph detection.
        </span>
      </div>
    </div>
  );
};
