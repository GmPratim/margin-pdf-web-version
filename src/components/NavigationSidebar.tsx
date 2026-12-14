import React, { useState } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { Bookmark, X } from 'lucide-react';
import type { Annotation, OutlineItem } from '../types/margin';
import { PageThumbnail } from './PageThumbnail';

interface NavigationSidebarProps {
  pdfDoc: PDFDocumentProxy;
  pageCount: number;
  currentPage: number;
  rotations: Record<number, number>;
  bookmarks: number[];
  outline: OutlineItem[];
  annotations: Annotation[];
  onGoToPage: (page: number) => void;
  onRemoveBookmark: (page: number) => void;
}

export const NavigationSidebar: React.FC<NavigationSidebarProps> = ({
  pdfDoc,
  pageCount,
  currentPage,
  rotations,
  bookmarks,
  outline,
  annotations,
  onGoToPage,
  onRemoveBookmark,
}) => {
  const [tab, setTab] = useState<'pages' | 'bookmarks'>('pages');

  const countByPage = React.useMemo(() => {
    const map: Record<number, number> = {};
    for (const a of annotations) {
      map[a.page] = (map[a.page] ?? 0) + 1;
    }
    return map;
  }, [annotations]);

  return (
    <aside
      aria-label="Document navigation"
      className="flex h-full w-[196px] shrink-0 flex-col border-r border-slate-200 bg-[#FAFAFB] dark:border-white/[0.08] dark:bg-[#1A1D24]"
    >
      {/* Segmented Switch: Pages / Bookmarks */}
      <div className="border-b border-slate-200/80 p-2.5 dark:border-white/[0.07]">
        <div
          role="tablist"
          aria-label="Sidebar view"
          className="grid grid-cols-2 gap-1 rounded-md bg-slate-200/70 p-0.5 dark:bg-white/[0.08]"
        >
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'pages'}
            onClick={() => setTab('pages')}
            className={`h-7 rounded text-xs font-medium transition-colors whitespace-nowrap ${
              tab === 'pages'
                ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-white'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
            }`}
          >
            Pages
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'bookmarks'}
            onClick={() => setTab('bookmarks')}
            className={`h-7 rounded text-xs font-medium transition-colors whitespace-nowrap ${
              tab === 'bookmarks'
                ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-white'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
            }`}
          >
            Bookmarks
          </button>
        </div>
      </div>

      {tab === 'pages' ? (
        <div className="flex-1 space-y-1 overflow-y-auto px-2 py-2.5">
          {Array.from({ length: pageCount }, (_, i) => i + 1).map((pageNum) => (
            <PageThumbnail
              key={pageNum}
              pdfDoc={pdfDoc}
              pageNumber={pageNum}
              rotation={rotations[pageNum] ?? 0}
              active={pageNum === currentPage}
              bookmarked={bookmarks.includes(pageNum)}
              annotationCount={countByPage[pageNum] ?? 0}
              onSelect={onGoToPage}
            />
          ))}
        </div>
      ) : (
        <div className="flex-1 space-y-5 overflow-y-auto p-3 text-xs">
          {/* Saved Page Pins */}
          <div>
            <h3 className="mb-2 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              Saved Pages
            </h3>
            {bookmarks.length === 0 ? (
              <p className="leading-relaxed text-slate-500 dark:text-slate-400">
                Click the bookmark icon in the toolbar to save a page here.
              </p>
            ) : (
              <ul className="space-y-1">
                {bookmarks
                  .filter((p) => p <= pageCount)
                  .sort((a, b) => a - b)
                  .map((p) => (
                    <li
                      key={p}
                      className={`group flex items-center justify-between rounded-md px-2 py-1.5 transition-colors ${
                        p === currentPage
                          ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300'
                          : 'hover:bg-slate-200/60 dark:hover:bg-white/[0.06]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => onGoToPage(p)}
                        className="flex flex-1 items-center gap-2 text-left font-medium"
                      >
                        <Bookmark className="h-3.5 w-3.5 fill-current text-indigo-500" />
                        <span className="font-mono tabular-nums">Page {p}</span>
                      </button>
                      <button
                        type="button"
                        aria-label={`Remove bookmark for page ${p}`}
                        onClick={() => onRemoveBookmark(p)}
                        className="rounded p-0.5 text-slate-400 hover:text-rose-600"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </li>
                  ))}
              </ul>
            )}
          </div>

          {/* Document Outline / TOC */}
          {outline.length > 0 && (
            <div className="border-t border-slate-200/80 pt-4 dark:border-white/[0.07]">
              <h3 className="mb-2 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                Document Outline
              </h3>
              <ul className="space-y-1">
                {outline.map((item) => (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => onGoToPage(item.page)}
                      style={{ paddingLeft: `${8 + item.depth * 10}px` }}
                      className="flex w-full items-center justify-between gap-2 rounded-md py-1.5 pr-2 text-left text-slate-700 hover:bg-slate-200/60 dark:text-slate-300 dark:hover:bg-white/[0.06]"
                    >
                      <span className="line-clamp-2">{item.title}</span>
                      <span className="shrink-0 font-mono text-[11px] tabular-nums text-slate-400">
                        {item.page}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </aside>
  );
};
