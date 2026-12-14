import React, { useState } from 'react';
import { Lock } from 'lucide-react';

interface LockDialogProps {
  fileName: string;
  errorMessage?: string;
  onUnlock: (password: string) => void;
  onCancel: () => void;
}

export const LockDialog: React.FC<LockDialogProps> = ({
  fileName,
  errorMessage,
  onUnlock,
  onCancel,
}) => {
  const [password, setPassword] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!password) return;
    onUnlock(password);
    setPassword('');
  };

  return (
    <div className="flex flex-1 flex-col items-center justify-center bg-[#F4F5F7] px-6 dark:bg-[#14161A]">
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-sm rounded-xl border border-slate-200 bg-white p-7 text-center shadow-sm dark:border-white/10 dark:bg-[#1C1F26]"
      >
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-400">
          <Lock className="h-6 w-6" />
        </div>
        <h2 className="mt-4 text-lg font-semibold text-slate-900 dark:text-white">
          This PDF is locked
        </h2>
        <p className="mt-1 truncate text-xs text-slate-500 dark:text-slate-400">{fileName}</p>

        <input
          autoFocus
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="Enter PDF password"
          aria-label="PDF password"
          className="mt-5 h-10 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none dark:border-white/15 dark:bg-slate-900 dark:text-slate-100"
        />

        {errorMessage && (
          <p role="alert" className="mt-2 text-xs font-medium text-rose-600 dark:text-rose-400">
            {errorMessage}
          </p>
        )}

        <div className="mt-5 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="h-9 rounded-lg px-4 text-xs font-medium text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-white/10"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={!password}
            className="h-9 rounded-lg bg-indigo-600 px-5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
          >
            Unlock
          </button>
        </div>
      </form>
    </div>
  );
};
