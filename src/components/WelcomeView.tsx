import React, { useState } from 'react';
import {
  ChevronRight,
  Clock,
  FileText,
  FolderOpen,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type { RecentFileRecord } from '../types/margin';
import { formatFileSize, formatRelativeDate } from '../utils/storage';
import { MarginIcon } from './MarginIcon';

interface WelcomeViewProps {
  recentFiles: RecentFileRecord[];
  loadingSample: boolean;
  onChooseFile: () => void;
  onDropFiles: (files: FileList) => void;
  onOpenSample: () => void;
  onOpenRecent: (id: string) => void;
  onRemoveRecent: (id: string) => void;
  onClearRecent: () => void;
}

export const WelcomeView: React.FC<WelcomeViewProps> = ({
  recentFiles,
  loadingSample,
  onChooseFile,
  onDropFiles,
  onOpenSample,
  onOpenRecent,
  onRemoveRecent,
  onClearRecent,
}) => {
  const [dragTargeted, setDragTargeted] = useState(false);
  const [invalidDrop, setInvalidDrop] = useState(false);

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setDragTargeted(true);
    setInvalidDrop(false);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    if (e.currentTarget.contains(e.relatedTarget as Node)) return;
    setDragTargeted(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragTargeted(false);
    const files = e.dataTransfer.files;
    if (!files || files.length === 0) return;
    const hasPdf = Array.from(files).some(
      (f) => f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf')
    );
    if (!hasPdf) {
      setInvalidDrop(true);
      return;
    }
    setInvalidDrop(false);
    onDropFiles(files);
  };

  return (
    <main
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className="relative flex flex-1 flex-col overflow-hidden bg-white dark:bg-[#181A20] lg:flex-row"
    >
      {/* Drag-active dashed indigo frame matching Welcome.swift */}
      {dragTargeted && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-3 z-30 rounded-2xl border-2 border-dashed border-indigo-500 bg-indigo-500/[0.04]"
        />
      )}

      {/* Left Pane: Margin Identity & Primary Upload CTA */}
      <section className="flex w-full shrink-0 flex-col items-center justify-center border-b border-slate-200/80 bg-gradient-to-br from-indigo-500/[0.06] via-slate-50 to-blue-500/[0.06] px-8 py-12 dark:border-white/[0.08] dark:from-[#262B45] dark:via-[#1E2235] dark:to-[#1C2338] lg:w-[416px] lg:border-b-0 lg:border-r lg:py-0">
        <MarginIcon size={96} className="drop-shadow-sm" />
        <h1
          style={{ fontFamily: 'var(--font-display)' }}
          className="mt-4 text-4xl font-bold tracking-tight text-slate-900 dark:text-white"
        >
          Margin
        </h1>
        <p className="mt-1.5 text-[15px] text-slate-600 dark:text-slate-300">
          Read and annotate PDFs
        </p>

        <div className="mt-9 flex w-full max-w-[232px] flex-col gap-3">
          <button
            type="button"
            onClick={onChooseFile}
            className="inline-flex h-11 w-full items-center justify-center gap-2.5 rounded-full bg-indigo-600 px-6 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-indigo-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2 dark:bg-[#5E6DF6] dark:hover:bg-[#505FE8] dark:focus-visible:ring-offset-[#1E2235] whitespace-nowrap"
          >
            <FolderOpen className="h-4 w-4" />
            Choose a PDF
          </button>

          <button
            type="button"
            onClick={onOpenSample}
            disabled={loadingSample}
            className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-full border border-slate-300/90 bg-white/80 px-5 text-sm font-medium text-slate-700 transition-colors hover:border-indigo-300 hover:bg-white hover:text-indigo-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 disabled:opacity-60 dark:border-white/15 dark:bg-white/5 dark:text-slate-200 dark:hover:border-indigo-400/50 dark:hover:bg-white/10 whitespace-nowrap"
          >
            <Sparkles className="h-3.5 w-3.5 text-indigo-500 dark:text-indigo-400" />
            {loadingSample ? 'Preparing Sample...' : 'Try Sample PDF'}
          </button>
        </div>

        <p
          role={invalidDrop ? 'alert' : undefined}
          className={`mt-4 text-xs ${
            dragTargeted
              ? 'font-medium text-indigo-600 dark:text-indigo-300'
              : invalidDrop
              ? 'font-medium text-rose-600 dark:text-rose-400'
              : 'text-slate-500 dark:text-slate-400'
          }`}
        >
          {dragTargeted
            ? 'Drop to open'
            : invalidDrop
            ? 'Choose a file ending in .pdf'
            : 'or drag a PDF here'}
        </p>

        <div className="mt-10 max-w-[300px] border-t border-slate-200/80 pt-5 text-center text-xs leading-relaxed text-slate-500 dark:border-white/10 dark:text-slate-400">
          Private by design. PDFs, markups, and review threads stay locally in your browser.
        </div>
      </section>

      {/* Right Pane: Recent PDFs */}
      <section className="flex flex-1 flex-col overflow-hidden bg-white dark:bg-[#17191E]">
        <div className="flex items-center justify-between border-b border-slate-100 px-8 pb-4 pt-9 dark:border-white/[0.06]">
          <h2
            style={{ fontFamily: 'var(--font-display)' }}
            className="text-[17px] font-semibold text-slate-900 dark:text-slate-100"
          >
            Recent PDFs
          </h2>
          {recentFiles.length > 0 && (
            <button
              type="button"
              onClick={onClearRecent}
              className="text-xs font-medium text-slate-500 transition-colors hover:text-rose-600 focus-visible:outline-none focus-visible:underline dark:text-slate-400 dark:hover:text-rose-400 whitespace-nowrap"
            >
              Clear Recent Files
            </button>
          )}
        </div>

        {recentFiles.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center px-6 pb-16 text-center">
            <Clock className="h-9 w-9 stroke-[1.4] text-slate-300 dark:text-slate-600" />
            <p className="mt-3 text-sm font-semibold text-slate-800 dark:text-slate-200">
              No recent PDFs
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Files you open will appear here.
            </p>
          </div>
        ) : (
          <div className="flex-1 overflow-y-auto px-5 py-4">
            <ul className="space-y-1" aria-label="Recent PDF files">
              {recentFiles.map((file) => (
                <li key={file.id} className="group flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onOpenRecent(file.id)}
                    className="flex min-w-0 flex-1 items-center gap-3.5 rounded-lg px-3 py-3 text-left transition-colors hover:bg-slate-100/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:hover:bg-white/[0.06]"
                  >
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-400">
                      <FileText className="h-4.5 w-4.5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">
                        {file.name}
                      </p>
                      <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                        <span className="font-mono tabular-nums">
                          {file.pageCount} {file.pageCount === 1 ? 'page' : 'pages'}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">
                          {file.annotationCount}{' '}
                          {file.annotationCount === 1 ? 'mark' : 'marks'}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">
                          {formatFileSize(file.sizeBytes)}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{formatRelativeDate(file.lastOpened)}</span>
                      </div>
                    </div>
                    <ChevronRight className="h-4 w-4 shrink-0 text-slate-400 transition-transform group-hover:translate-x-0.5 dark:text-slate-500" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onRemoveRecent(file.id)}
                    aria-label={`Remove ${file.name} from recent files`}
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-slate-400 opacity-0 transition-opacity hover:bg-rose-50 hover:text-rose-600 focus-visible:opacity-100 group-hover:opacity-100 dark:hover:bg-rose-500/15 dark:hover:text-rose-400"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>
    </main>
  );
};
