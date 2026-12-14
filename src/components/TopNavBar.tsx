import React, { useEffect, useState } from 'react';
import {
  Bookmark,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Download,
  Hand,
  Maximize2,
  MessageSquare,
  Minimize2,
  Minus,
  MousePointer2,
  Move,
  PanelLeft,
  Plus,
  Redo2,
  RotateCcw,
  RotateCw,
  Search,
  Undo2,
  BookOpen,
} from 'lucide-react';
import type { InteractionMode, ViewLayout } from '../types/margin';

interface TopNavBarProps {
  sidebarOpen: boolean;
  inspectorOpen: boolean;
  commentsOpen: boolean;
  commentCount: number;
  layout: ViewLayout;
  zoom: number; // 0.25 .. 4.0
  atFitWidth: boolean;
  page: number;
  pageCount: number;
  interactionMode: InteractionMode;
  hasActiveTool: boolean;
  spacePanning: boolean;
  searchVisible: boolean;
  isBookmarked: boolean;
  canUndo: boolean;
  canRedo: boolean;
  exporting: boolean;
  onToggleSidebar: () => void;
  onChangeLayout: (layout: ViewLayout) => void;
  onZoomChange: (zoom: number) => void;
  onToggleFit: () => void;
  onRotatePage: (clockwise: boolean) => void;
  onGoToPage: (page: number) => void;
  onSetInteractionMode: (mode: InteractionMode) => void;
  onToggleSearch: () => void;
  onToggleBookmark: () => void;
  onToggleComments: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onExportPdf: () => void;
}

const ZOOM_PRESETS = [0.5, 0.75, 1, 1.25, 1.5, 2];

export const TopNavBar: React.FC<TopNavBarProps> = ({
  sidebarOpen,
  inspectorOpen,
  commentsOpen,
  commentCount,
  layout,
  zoom,
  atFitWidth,
  page,
  pageCount,
  interactionMode,
  hasActiveTool,
  spacePanning,
  searchVisible,
  isBookmarked,
  canUndo,
  canRedo,
  exporting,
  onToggleSidebar,
  onChangeLayout,
  onZoomChange,
  onToggleFit,
  onRotatePage,
  onGoToPage,
  onSetInteractionMode,
  onToggleSearch,
  onToggleBookmark,
  onToggleComments,
  onUndo,
  onRedo,
  onExportPdf,
}) => {
  const [pageDraft, setPageDraft] = useState(String(page));
  const [zoomMenuOpen, setZoomMenuOpen] = useState(false);
  const [layoutMenuOpen, setLayoutMenuOpen] = useState(false);

  useEffect(() => {
    setPageDraft(String(page));
  }, [page]);

  const iconBtn = (active: boolean) =>
    `inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 disabled:opacity-35 ${
      active
        ? 'bg-indigo-600/12 text-indigo-600 dark:bg-indigo-400/20 dark:text-indigo-300'
        : 'text-slate-600 hover:bg-slate-200/70 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-white/10 dark:hover:text-white'
    }`;

  const submitPage = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = parseInt(pageDraft, 10);
    if (!Number.isNaN(parsed) && parsed >= 1 && parsed <= pageCount) {
      onGoToPage(parsed);
    } else {
      setPageDraft(String(page));
    }
  };

  return (
    <div
      role="toolbar"
      aria-label="Document navigation toolbar"
      className="flex h-[46px] shrink-0 flex-nowrap items-center justify-between gap-2 overflow-x-auto border-b border-slate-200 bg-white px-3 dark:border-white/[0.08] dark:bg-[#1C1F26]"
    >
      {/* Left Zone: Sidebar, View Layout, Zoom */}
      <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={onToggleSidebar}
          aria-label="Toggle navigation sidebar"
          aria-pressed={sidebarOpen && !inspectorOpen}
          title="Toggle Sidebar"
          className={iconBtn(sidebarOpen && !inspectorOpen)}
        >
          <PanelLeft className="h-4 w-4" />
        </button>

        {/* Layout Selector */}
        <div className="relative">
          <button
            type="button"
            onClick={() => {
              setLayoutMenuOpen((v) => !v);
              setZoomMenuOpen(false);
            }}
            aria-label="Page display layout"
            aria-expanded={layoutMenuOpen}
            title="Page Layout"
            className="inline-flex h-8 items-center gap-1 rounded-md px-2 text-xs font-medium text-slate-600 hover:bg-slate-200/70 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-white/10 whitespace-nowrap shrink-0"
          >
            <BookOpen className="h-4 w-4" />
            <ChevronDown className="h-3 w-3 opacity-70" />
          </button>
          {layoutMenuOpen && (
            <div
              role="menu"
              className="absolute left-0 top-9 z-50 w-44 rounded-lg border border-slate-200 bg-white py-1 shadow-lg dark:border-slate-700 dark:bg-[#232732]"
            >
              {(
                [
                  { id: 'continuous', label: 'Continuous Scroll' },
                  { id: 'single', label: 'Single Page' },
                  { id: 'spread', label: 'Two-Page Spread' },
                ] as { id: ViewLayout; label: string }[]
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  role="menuitemradio"
                  aria-checked={layout === opt.id}
                  onClick={() => {
                    onChangeLayout(opt.id);
                    setLayoutMenuOpen(false);
                  }}
                  className={`flex w-full items-center justify-between px-3 py-1.5 text-left text-xs transition-colors hover:bg-slate-100 dark:hover:bg-white/10 ${
                    layout === opt.id
                      ? 'font-semibold text-indigo-600 dark:text-indigo-300'
                      : 'text-slate-700 dark:text-slate-200'
                  }`}
                >
                  <span>{opt.label}</span>
                  {layout === opt.id && <span aria-hidden="true">✓</span>}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="mx-1 h-4 w-px bg-slate-200 dark:bg-white/10" aria-hidden="true" />

        {/* Zoom Controls */}
        <button
          type="button"
          onClick={() => onZoomChange(Math.max(0.4, +(zoom / 1.18).toFixed(2)))}
          aria-label="Zoom out"
          title="Zoom Out (Cmd -)"
          className={iconBtn(false)}
        >
          <Minus className="h-4 w-4" />
        </button>

        <div className="relative">
          <button
            type="button"
            onClick={() => {
              setZoomMenuOpen((v) => !v);
              setLayoutMenuOpen(false);
            }}
            aria-label="Zoom presets"
            aria-expanded={zoomMenuOpen}
            className="inline-flex h-7 min-w-[66px] items-center justify-center gap-1 rounded-md bg-slate-100 px-2 font-mono text-xs tabular-nums text-slate-800 hover:bg-slate-200/80 dark:bg-white/[0.07] dark:text-slate-100 dark:hover:bg-white/15 whitespace-nowrap shrink-0"
          >
            <span>{Math.round(zoom * 100)}%</span>
            <ChevronDown className="h-3 w-3 opacity-60" />
          </button>
          {zoomMenuOpen && (
            <div
              role="menu"
              className="absolute left-0 top-8 z-50 w-28 rounded-lg border border-slate-200 bg-white py-1 shadow-lg dark:border-slate-700 dark:bg-[#232732]"
            >
              {ZOOM_PRESETS.map((z) => (
                <button
                  key={z}
                  type="button"
                  onClick={() => {
                    onZoomChange(z);
                    setZoomMenuOpen(false);
                  }}
                  className={`flex w-full items-center justify-between px-3 py-1.5 font-mono text-xs tabular-nums hover:bg-slate-100 dark:hover:bg-white/10 ${
                    Math.abs(zoom - z) < 0.03
                      ? 'font-semibold text-indigo-600 dark:text-indigo-300'
                      : 'text-slate-700 dark:text-slate-200'
                  }`}
                >
                  <span>{Math.round(z * 100)}%</span>
                </button>
              ))}
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={() => onZoomChange(Math.min(3.5, +(zoom * 1.18).toFixed(2)))}
          aria-label="Zoom in"
          title="Zoom In (Cmd +)"
          className={iconBtn(false)}
        >
          <Plus className="h-4 w-4" />
        </button>

        <button
          type="button"
          onClick={onToggleFit}
          aria-label={atFitWidth ? 'Fit page' : 'Fit width'}
          title={atFitWidth ? 'Fit Page (Cmd 0)' : 'Fit Width'}
          className={iconBtn(false)}
        >
          {atFitWidth ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
        </button>
      </div>

      {/* Center Zone: Rotate & Page Stepper */}
      <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={() => onRotatePage(false)}
          aria-label="Rotate page counter-clockwise"
          title="Rotate Page Left"
          className={iconBtn(false)}
        >
          <RotateCcw className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={() => onRotatePage(true)}
          aria-label="Rotate page clockwise"
          title="Rotate Page Right"
          className={iconBtn(false)}
        >
          <RotateCw className="h-4 w-4" />
        </button>

        <div className="mx-1 h-4 w-px bg-slate-200 dark:bg-white/10" aria-hidden="true" />

        <button
          type="button"
          onClick={() => onGoToPage(Math.max(1, page - 1))}
          disabled={page <= 1}
          aria-label="Previous page"
          title="Previous Page"
          className={iconBtn(false)}
        >
          <ChevronLeft className="h-4 w-4" />
        </button>

        <form onSubmit={submitPage} className="flex items-center gap-1.5">
          <input
            type="text"
            inputMode="numeric"
            aria-label="Current page number"
            value={pageDraft}
            onChange={(e) => setPageDraft(e.target.value)}
            onBlur={submitPage}
            className="h-7 w-11 rounded-md border border-slate-200 bg-slate-50 text-center font-mono text-xs tabular-nums text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none dark:border-white/15 dark:bg-white/[0.06] dark:text-slate-100"
          />
          <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap">
            of {pageCount}
          </span>
        </form>

        <button
          type="button"
          onClick={() => onGoToPage(Math.min(pageCount, page + 1))}
          disabled={page >= pageCount}
          aria-label="Next page"
          title="Next Page"
          className={iconBtn(false)}
        >
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>

      {/* Right Zone: Pointer Modes, Search, Bookmark, Comments, Undo/Redo, Export */}
      <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={() => onSetInteractionMode('pan')}
          aria-label="Pan tool (Space)"
          aria-pressed={interactionMode === 'pan' || spacePanning}
          title="Pan (Space)"
          className={iconBtn(interactionMode === 'pan' || spacePanning)}
        >
          <Hand className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={() => onSetInteractionMode('select')}
          aria-label="Select text tool (V)"
          aria-pressed={interactionMode === 'select' && !hasActiveTool && !spacePanning}
          title="Select Text (V)"
          className={iconBtn(interactionMode === 'select' && !hasActiveTool && !spacePanning)}
        >
          <MousePointer2 className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={() => onSetInteractionMode('move')}
          aria-label="Move annotations tool (A)"
          aria-pressed={interactionMode === 'move' && !hasActiveTool}
          title="Move Annotations (A)"
          className={iconBtn(interactionMode === 'move' && !hasActiveTool)}
        >
          <Move className="h-4 w-4" />
        </button>

        <div className="mx-1 h-4 w-px bg-slate-200 dark:bg-white/10" aria-hidden="true" />

        <button
          type="button"
          onClick={onUndo}
          disabled={!canUndo}
          aria-label="Undo"
          title="Undo (Cmd Z)"
          className={iconBtn(false)}
        >
          <Undo2 className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={onRedo}
          disabled={!canRedo}
          aria-label="Redo"
          title="Redo (Shift Cmd Z)"
          className={iconBtn(false)}
        >
          <Redo2 className="h-4 w-4" />
        </button>

        <div className="mx-1 h-4 w-px bg-slate-200 dark:bg-white/10" aria-hidden="true" />

        <button
          type="button"
          onClick={onToggleSearch}
          aria-label="Find in document (Cmd F)"
          aria-pressed={searchVisible}
          title="Find (Cmd F)"
          className={iconBtn(searchVisible)}
        >
          <Search className="h-4 w-4" />
        </button>

        <button
          type="button"
          onClick={onToggleBookmark}
          aria-label={isBookmarked ? 'Remove bookmark' : 'Bookmark page'}
          aria-pressed={isBookmarked}
          title={isBookmarked ? 'Remove Bookmark' : 'Bookmark Page'}
          className={iconBtn(isBookmarked)}
        >
          <Bookmark className={`h-4 w-4 ${isBookmarked ? 'fill-current' : ''}`} />
        </button>

        <button
          type="button"
          onClick={onToggleComments}
          aria-label="Toggle comments panel"
          aria-pressed={commentsOpen}
          title="Comments (Alt Cmd C)"
          className={`inline-flex h-8 shrink-0 items-center gap-1.5 rounded-md px-2 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 whitespace-nowrap ${
            commentsOpen
              ? 'bg-indigo-600/12 text-indigo-600 dark:bg-indigo-400/20 dark:text-indigo-300'
              : 'text-slate-600 hover:bg-slate-200/70 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-white/10'
          }`}
        >
          <MessageSquare className="h-4 w-4" />
          <span className="font-mono tabular-nums">{commentCount}</span>
        </button>

        <button
          type="button"
          onClick={onExportPdf}
          disabled={exporting}
          className="ml-1 inline-flex h-8 shrink-0 items-center gap-1.5 rounded-md bg-indigo-600 px-3 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-indigo-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 disabled:opacity-60 dark:bg-[#5E6DF6] dark:hover:bg-[#4F5FE8] whitespace-nowrap"
        >
          <Download className="h-3.5 w-3.5" />
          {exporting ? 'Saving...' : 'Save PDF'}
        </button>
      </div>
    </div>
  );
};
