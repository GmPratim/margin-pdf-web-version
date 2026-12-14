import React from 'react';
import { Keyboard, Moon, ShieldCheck, Sun, X } from 'lucide-react';
import type { MarginPreferences } from '../utils/storage';

interface SettingsModalProps {
  prefs: MarginPreferences;
  onUpdatePrefs: (patch: Partial<MarginPreferences>) => void;
  onClose: () => void;
}

const SHORTCUTS = [
  ['H / U / S / Q', 'Highlight, Underline, Strikethrough, Squiggly'],
  ['I / R', 'Insert Text / Replace Text suggestion'],
  ['P / M / E', 'Pen, Marker, Eraser'],
  ['T / N / C', 'Text Box, Sticky Note, Callout'],
  ['V / A / Space', 'Select Text, Move Annotations, Hold to Pan'],
  ['Delete', 'Remove selected Margin mark'],
  ['Cmd/Ctrl + Z', 'Undo (Shift for Redo)'],
  ['Cmd/Ctrl + F', 'Find text in document'],
  ['Cmd/Ctrl + S', 'Save annotated PDF'],
];

export const SettingsModal: React.FC<SettingsModalProps> = ({
  prefs,
  onUpdatePrefs,
  onClose,
}) => {
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="margin-settings-title"
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 p-4 backdrop-blur-[2px]"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-xl border border-slate-200 bg-white shadow-xl dark:border-white/10 dark:bg-[#1E222B]"
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-white/[0.08]">
          <h2
            id="margin-settings-title"
            style={{ fontFamily: 'var(--font-display)' }}
            className="text-base font-semibold text-slate-900 dark:text-white"
          >
            Margin Preferences
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close preferences"
            className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-white/10 dark:hover:text-slate-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-5 p-5 text-xs">
          {/* Appearance */}
          <div className="flex items-center justify-between">
            <div>
              <p className="font-semibold text-slate-900 dark:text-slate-100">Appearance</p>
              <p className="mt-0.5 text-slate-500 dark:text-slate-400">
                Switch between light paper studio and dark workspace.
              </p>
            </div>
            <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-white/[0.08]">
              <button
                type="button"
                onClick={() => onUpdatePrefs({ theme: 'light' })}
                className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-medium transition-colors ${
                  prefs.theme === 'light'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
                }`}
              >
                <Sun className="h-3.5 w-3.5" />
                Light
              </button>
              <button
                type="button"
                onClick={() => onUpdatePrefs({ theme: 'dark' })}
                className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-medium transition-colors ${
                  prefs.theme === 'dark'
                    ? 'bg-slate-700 text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
                }`}
              >
                <Moon className="h-3.5 w-3.5" />
                Dark
              </button>
            </div>
          </div>

          {/* Author Attribution & Privacy */}
          <div className="space-y-2.5 border-t border-slate-200/80 pt-4 dark:border-white/[0.08]">
            <div className="flex items-center gap-1.5 font-semibold text-slate-900 dark:text-slate-100">
              <ShieldCheck className="h-4 w-4 text-indigo-500" />
              <span>Annotation Privacy</span>
            </div>
            <label className="flex items-center justify-between gap-3">
              <span className="text-slate-600 dark:text-slate-300">
                Include reviewer display name on new comments
              </span>
              <input
                type="checkbox"
                checked={prefs.includeAuthor}
                onChange={(e) => onUpdatePrefs({ includeAuthor: e.target.checked })}
                className="h-4 w-4 accent-indigo-600"
              />
            </label>
            {prefs.includeAuthor && (
              <label className="block">
                <span className="mb-1 block text-slate-600 dark:text-slate-400">Display Name</span>
                <input
                  type="text"
                  value={prefs.authorName}
                  onChange={(e) => onUpdatePrefs({ authorName: e.target.value })}
                  placeholder="Reviewer"
                  className="h-8 w-full rounded-md border border-slate-200 bg-slate-50 px-2.5 text-xs text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none dark:border-white/15 dark:bg-slate-900 dark:text-slate-100"
                />
              </label>
            )}
            <p className="leading-relaxed text-slate-500 dark:text-slate-400">
              Bookmarks, style presets, and recent PDFs remain stored locally in this browser.
            </p>
          </div>

          {/* Keyboard Shortcuts */}
          <div className="space-y-2 border-t border-slate-200/80 pt-4 dark:border-white/[0.08]">
            <div className="flex items-center gap-1.5 font-semibold text-slate-900 dark:text-slate-100">
              <Keyboard className="h-4 w-4 text-indigo-500" />
              <span>Keyboard Shortcuts</span>
            </div>
            <dl className="grid grid-cols-1 gap-1.5">
              {SHORTCUTS.map(([keys, desc]) => (
                <div key={keys} className="flex items-center justify-between gap-3 py-0.5">
                  <dt className="font-mono text-[11px] font-medium text-indigo-600 dark:text-indigo-300 whitespace-nowrap">
                    {keys}
                  </dt>
                  <dd className="text-right text-slate-600 dark:text-slate-400">{desc}</dd>
                </div>
              ))}
            </dl>
          </div>
        </div>
      </div>
    </div>
  );
};
