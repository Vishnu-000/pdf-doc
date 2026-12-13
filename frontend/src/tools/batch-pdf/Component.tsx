import React from 'react';
import { BatchAction, BatchOptions } from './logic';
import { CompressionLevel } from '../compress/logic';
import { Layers } from 'lucide-react';

interface BatchPdfProps {
  options: BatchOptions;
  setOptions: React.Dispatch<React.SetStateAction<BatchOptions>>;
  disabled?: boolean;
}

const ACTIONS: { id: BatchAction; label: string }[] = [
  { id: 'rotate', label: 'Rotate Pages' },
  { id: 'watermark', label: 'Add Watermark' },
  { id: 'page-numbers', label: 'Add Page Numbers' },
  { id: 'compress', label: 'Compress PDFs' },
  { id: 'protect', label: 'Password Protect' },
];

export const BatchPdfComponent: React.FC<BatchPdfProps> = ({
  options,
  setOptions,
  disabled,
}) => {
  const action = options.action || 'rotate';

  return (
    <div className="space-y-4">
      <div>
        <label className="block text-sm font-semibold text-slate-800 mb-1.5">
          Batch Operation
        </label>
        <select
          value={action}
          onChange={(e) =>
            setOptions((prev) => ({ ...prev, action: e.target.value as BatchAction }))
          }
          disabled={disabled}
          className="w-full px-3 py-2.5 rounded-lg border border-slate-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-brand-500"
        >
          {ACTIONS.map((a) => (
            <option key={a.id} value={a.id}>
              {a.label}
            </option>
          ))}
        </select>
      </div>

      {action === 'rotate' && (
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1.5">
            Rotation Angle
          </label>
          <div className="grid grid-cols-3 gap-2">
            {([90, 180, 270] as const).map((deg) => (
              <button
                key={deg}
                type="button"
                disabled={disabled}
                onClick={() => setOptions((prev) => ({ ...prev, rotationAngle: deg }))}
                className={`py-2 rounded-lg border text-xs font-semibold ${
                  (options.rotationAngle || 90) === deg
                    ? 'border-brand-600 bg-brand-50 text-brand-700'
                    : 'border-slate-200 bg-white text-slate-600'
                }`}
              >
                {deg}°
              </button>
            ))}
          </div>
        </div>
      )}

      {action === 'watermark' && (
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1.5">
            Watermark Text
          </label>
          <input
            type="text"
            value={options.watermarkText ?? 'CONFIDENTIAL'}
            onChange={(e) =>
              setOptions((prev) => ({ ...prev, watermarkText: e.target.value }))
            }
            disabled={disabled}
            placeholder="CONFIDENTIAL"
            className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
          />
        </div>
      )}

      {action === 'compress' && (
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1.5">
            Compression Level
          </label>
          <div className="grid grid-cols-3 gap-2">
            {(['extreme', 'recommended', 'low'] as CompressionLevel[]).map((lvl) => (
              <button
                key={lvl}
                type="button"
                disabled={disabled}
                onClick={() => setOptions((prev) => ({ ...prev, compressionLevel: lvl }))}
                className={`py-2 rounded-lg border text-xs font-semibold capitalize ${
                  (options.compressionLevel || 'recommended') === lvl
                    ? 'border-brand-600 bg-brand-50 text-brand-700'
                    : 'border-slate-200 bg-white text-slate-600'
                }`}
              >
                {lvl}
              </button>
            ))}
          </div>
        </div>
      )}

      {action === 'protect' && (
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1.5">
            Shared Protection Password
          </label>
          <input
            type="password"
            value={options.protectPassword ?? ''}
            onChange={(e) =>
              setOptions((prev) => ({ ...prev, protectPassword: e.target.value }))
            }
            disabled={disabled}
            placeholder="Min 4 characters..."
            className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
          />
        </div>
      )}

      <div className="rounded-xl bg-emerald-50 border border-emerald-200/80 p-3 text-xs text-emerald-900 flex items-start gap-2">
        <Layers size={16} className="text-emerald-600 flex-shrink-0 mt-0.5" />
        <span>
          Processes all queued PDFs locally and bundles the outputs into a single ZIP archive.
        </span>
      </div>
    </div>
  );
};
