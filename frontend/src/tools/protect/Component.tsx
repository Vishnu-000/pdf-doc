import React, { useState } from 'react';
import { ProtectOptions } from './logic';
import { Eye, EyeOff, ShieldCheck } from 'lucide-react';

interface ProtectProps {
  options: ProtectOptions;
  setOptions: React.Dispatch<React.SetStateAction<ProtectOptions>>;
  disabled?: boolean;
}

export const ProtectComponent: React.FC<ProtectProps> = ({
  options,
  setOptions,
  disabled,
}) => {
  const [showPassword, setShowPassword] = useState(false);

  return (
    <div className="space-y-4">
      <div>
        <label className="block text-sm font-semibold text-slate-800 mb-1.5">
          Document Password
        </label>
        <div className="relative">
          <input
            type={showPassword ? 'text' : 'password'}
            value={options.password || ''}
            onChange={(e) =>
              setOptions((prev) => ({ ...prev, password: e.target.value }))
            }
            placeholder="Enter secure password (min 4 chars)..."
            disabled={disabled}
            className="w-full pl-3.5 pr-10 py-2.5 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-brand-500 focus:border-brand-500 placeholder-slate-400"
          />
          <button
            type="button"
            onClick={() => setShowPassword(!showPassword)}
            className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
          >
            {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
          </button>
        </div>
      </div>

      <div>
        <label className="block text-sm font-semibold text-slate-800 mb-1.5">
          Confirm Password
        </label>
        <input
          type={showPassword ? 'text' : 'password'}
          value={options.confirmPassword || ''}
          onChange={(e) =>
            setOptions((prev) => ({ ...prev, confirmPassword: e.target.value }))
          }
          placeholder="Repeat password..."
          disabled={disabled}
          className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-brand-500 focus:border-brand-500 placeholder-slate-400"
        />
        {options.password &&
          options.confirmPassword &&
          options.password !== options.confirmPassword && (
            <p className="text-xs text-rose-600 mt-1">Passwords do not match.</p>
          )}
      </div>

      {/* Document Permissions */}
      <div className="pt-1 space-y-2">
        <label className="block text-xs font-bold uppercase tracking-wider text-slate-500">
          Permissions
        </label>
        <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
          <input
            type="checkbox"
            checked={options.allowPrinting ?? true}
            onChange={(e) =>
              setOptions((prev) => ({ ...prev, allowPrinting: e.target.checked }))
            }
            disabled={disabled}
            className="rounded border-slate-300 text-brand-600 focus:ring-brand-500"
          />
          <span>Allow printing</span>
        </label>
        <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
          <input
            type="checkbox"
            checked={options.allowCopying ?? true}
            onChange={(e) =>
              setOptions((prev) => ({ ...prev, allowCopying: e.target.checked }))
            }
            disabled={disabled}
            className="rounded border-slate-300 text-brand-600 focus:ring-brand-500"
          />
          <span>Allow copying text &amp; graphics</span>
        </label>
        <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
          <input
            type="checkbox"
            checked={options.allowModifying ?? false}
            onChange={(e) =>
              setOptions((prev) => ({ ...prev, allowModifying: e.target.checked }))
            }
            disabled={disabled}
            className="rounded border-slate-300 text-brand-600 focus:ring-brand-500"
          />
          <span>Allow document modification</span>
        </label>
      </div>

      <div className="rounded-xl bg-emerald-50 border border-emerald-200/80 p-3 text-xs text-emerald-900 flex items-start gap-2">
        <ShieldCheck size={16} className="text-emerald-600 flex-shrink-0 mt-0.5" />
        <span>
          100% In-Browser 128-bit PDF Encryption. Your password and document never leave your device.
        </span>
      </div>
    </div>
  );
};
