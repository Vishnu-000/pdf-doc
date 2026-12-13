import React from 'react';
import { OcrLanguage, OcrOptions, OcrOutputFormat } from './logic';
import { Eye, Sparkles } from 'lucide-react';

interface OcrPdfProps {
  options: OcrOptions;
  setOptions: React.Dispatch<React.SetStateAction<OcrOptions>>;
  disabled?: boolean;
}

const LANGUAGES: { value: OcrLanguage; label: string }[] = [
  { value: 'eng', label: 'English' },
  { value: 'spa', label: 'Spanish' },
  { value: 'fra', label: 'French' },
  { value: 'deu', label: 'German' },
  { value: 'por', label: 'Portuguese' },
];

export const OcrPdfComponent: React.FC<OcrPdfProps> = ({
  options,
  setOptions,
  disabled,
}) => {
  return (
    <div className="space-y-4">
      <div>
        <label className="block text-sm font-semibold text-slate-800 mb-1.5">
          Output Format
        </label>
        <div className="grid grid-cols-2 gap-2">
          {(
            [
              { id: 'searchable-pdf', label: 'Searchable PDF' },
              { id: 'text', label: 'Plain Text (.txt)' },
            ] as { id: OcrOutputFormat; label: string }[]
          ).map((fmt) => (
            <button
              key={fmt.id}
              type="button"
              disabled={disabled}
              onClick={() => setOptions((prev) => ({ ...prev, outputFormat: fmt.id }))}
              className={`py-2 px-3 rounded-lg border text-xs font-semibold transition-all ${
                (options.outputFormat || 'searchable-pdf') === fmt.id
                  ? 'border-brand-600 bg-brand-50 text-brand-700'
                  : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'
              }`}
            >
              {fmt.label}
            </button>
          ))}
        </div>
      </div>

      <div>
        <label className="block text-sm font-semibold text-slate-800 mb-1.5">
          Document Language
        </label>
        <select
          value={options.language || 'eng'}
          onChange={(e) =>
            setOptions((prev) => ({ ...prev, language: e.target.value as OcrLanguage }))
          }
          disabled={disabled}
          className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-brand-500"
        >
          {LANGUAGES.map((lang) => (
            <option key={lang.value} value={lang.value}>
              {lang.label}
            </option>
          ))}
        </select>
      </div>

      <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer pt-1">
        <input
          type="checkbox"
          checked={options.enhanceContrast ?? true}
          onChange={(e) =>
            setOptions((prev) => ({ ...prev, enhanceContrast: e.target.checked }))
          }
          disabled={disabled}
          className="rounded border-slate-300 text-brand-600 focus:ring-brand-500"
        />
        <span>Enhance scan contrast before recognition</span>
      </label>

      <div className="rounded-xl bg-indigo-50 border border-indigo-200/80 p-3 text-xs text-indigo-900 flex items-start gap-2">
        <Eye size={16} className="text-indigo-600 flex-shrink-0 mt-0.5" />
        <span>
          Preserves existing text layers automatically and applies in-browser OCR to scanned image pages.
        </span>
      </div>
    </div>
  );
};
