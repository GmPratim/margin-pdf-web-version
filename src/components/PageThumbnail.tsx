import React, { useEffect, useRef, useState } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { Bookmark, MessageSquare } from 'lucide-react';

interface PageThumbnailProps {
  pdfDoc: PDFDocumentProxy;
  pageNumber: number;
  rotation: number;
  active: boolean;
  bookmarked: boolean;
  annotationCount: number;
  onSelect: (page: number) => void;
}

export const PageThumbnail: React.FC<PageThumbnailProps> = ({
  pdfDoc,
  pageNumber,
  rotation,
  active,
  bookmarked,
  annotationCount,
  onSelect,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [aspect, setAspect] = useState(1.294); // Letter default

  useEffect(() => {
    let cancelled = false;
    let renderTask: { cancel: () => void; promise: Promise<void> } | null = null;

    async function renderThumb() {
      try {
        const page = await pdfDoc.getPage(pageNumber);
        if (cancelled) return;
        const totalRotation = (page.rotate + rotation) % 360;
        const baseViewport = page.getViewport({ scale: 1, rotation: totalRotation });
        setAspect(baseViewport.height / Math.max(1, baseViewport.width));

        const targetWidth = 136;
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const scale = (targetWidth / baseViewport.width) * dpr;
        const viewport = page.getViewport({ scale, rotation: totalRotation });

        const canvas = canvasRef.current;
        if (!canvas || cancelled) return;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        canvas.width = Math.floor(viewport.width);
        canvas.height = Math.floor(viewport.height);
        canvas.style.width = `${targetWidth}px`;
        canvas.style.height = `${Math.floor(targetWidth * (viewport.height / viewport.width))}px`;

        renderTask = page.render({ canvasContext: ctx, viewport, canvas });
        await renderTask.promise;
      } catch {
        // Ignore cancelled renders
      }
    }

    renderThumb();
    return () => {
      cancelled = true;
      try {
        renderTask?.cancel();
      } catch {
        // ignore
      }
    };
  }, [pdfDoc, pageNumber, rotation]);

  return (
    <button
      type="button"
      onClick={() => onSelect(pageNumber)}
      aria-label={`Go to page ${pageNumber}`}
      aria-current={active ? 'page' : undefined}
      className={`group flex w-full flex-col items-center rounded-lg px-2 py-2.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
        active
          ? 'bg-indigo-50/90 dark:bg-indigo-500/15'
          : 'hover:bg-slate-100/80 dark:hover:bg-white/5'
      }`}
    >
      <div
        className={`relative overflow-hidden rounded-[4px] bg-white shadow-sm transition-shadow ${
          active
            ? 'ring-2 ring-indigo-600 dark:ring-indigo-400'
            : 'ring-1 ring-slate-200 group-hover:ring-slate-300 dark:ring-slate-700'
        }`}
        style={{ width: 136, minHeight: Math.round(136 * Math.min(1.6, Math.max(0.6, aspect))) }}
      >
        <canvas ref={canvasRef} className="block h-auto w-full" />
        {bookmarked && (
          <span
            aria-label="Bookmarked"
            className="absolute right-1.5 top-1.5 flex h-5 w-5 items-center justify-center rounded bg-indigo-600/90 text-white shadow-sm"
          >
            <Bookmark className="h-3 w-3 fill-current" />
          </span>
        )}
      </div>
      <div className="mt-1.5 flex items-center gap-2 text-xs font-mono tabular-nums text-slate-600 dark:text-slate-400">
        <span className={active ? 'font-semibold text-indigo-700 dark:text-indigo-300' : ''}>
          {pageNumber}
        </span>
        {annotationCount > 0 && (
          <>
            <span aria-hidden="true">·</span>
            <span className="inline-flex items-center gap-0.5 text-slate-500 dark:text-slate-400">
              <MessageSquare className="h-3 w-3" />
              {annotationCount}
            </span>
          </>
        )}
      </div>
    </button>
  );
};
